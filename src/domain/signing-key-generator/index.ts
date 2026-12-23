import { execFile } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { resolveAppGradleFile } from '../gradle-script'
import { signingWiringLanded, wireReleaseSigning } from './gradleSigning'
import { createDistinguishedName, validate } from './options'
import { writeSigningSetup } from './signingSetup'
import { SigningKeyOptions, SigningKeyResult } from './types'

export type { SigningKeyOptions, SigningKeyResult } from './types'
export { keyPropertiesContent, writeSigningSetup } from './signingSetup'

export class SigningKeyGenerator {
  public static async generate(options: SigningKeyOptions): Promise<SigningKeyResult> {
    const signingOptions = validate(options)
    const appDir = path.join(signingOptions.projectPath, 'android', 'app')
    const keyPath = path.join(appDir, signingOptions.fileName)

    if (fs.existsSync(keyPath)) {
      throw new Error(`A signing key named "${signingOptions.fileName}" already exists in android/app. Choose another file name.`)
    }

    const keytoolPath = this.resolveKeytoolPath()
    const temporaryPath = path.join(
      appDir,
      `.${signingOptions.fileName}.${process.pid}-${Date.now().toString(36)}.tmp`
    )
    const keytoolArgs = [
      '-genkeypair',
      '-v',
      '-keystore', temporaryPath,
      '-storetype', 'JKS',
      '-keyalg', 'RSA',
      '-keysize', String(signingOptions.keySize),
      '-validity', String(signingOptions.validityDays),
      '-alias', signingOptions.alias,
      '-dname', createDistinguishedName(signingOptions),
      '-storepass:env', 'AIR_FLUTTER_STORE_PASSWORD',
      '-keypass:env', 'AIR_FLUTTER_KEY_PASSWORD',
      '-noprompt'
    ]

    try {
      await this.runKeytool(keytoolPath, keytoolArgs, signingOptions.storePassword, signingOptions.keyPassword)
      // keytool writes to a private temporary name, so a failed run can never
      // delete a keystore that a concurrent run has just produced.
      await fs.promises.rename(temporaryPath, keyPath)
    } catch (error) {
      await this.discard(temporaryPath)
      throw error
    }

    const result: SigningKeyResult = {
      keyPath,
      relativeKeyPath: path.join('android', 'app', signingOptions.fileName),
      fileName: signingOptions.fileName,
      alias: signingOptions.alias,
      keyPropertiesWritten: false,
      keyPropertiesExisted: false,
      gitignoreUpdated: false,
      warnings: []
    }

    try {
      const setup = await writeSigningSetup({
        projectPath: signingOptions.projectPath,
        fileName: signingOptions.fileName,
        alias: signingOptions.alias,
        storePassword: signingOptions.storePassword,
        keyPassword: signingOptions.keyPassword
      })
      result.keyPropertiesPath = setup.keyPropertiesPath
      result.keyPropertiesRelativePath = setup.keyPropertiesRelativePath
      result.keyPropertiesWritten = setup.keyPropertiesWritten
      result.keyPropertiesExisted = setup.keyPropertiesExisted
      result.gitignorePath = setup.gitignorePath
      result.gitignoreUpdated = setup.gitignoreUpdated
      result.warnings.push(...setup.warnings)
      const wiring = await this.wireGradleSigning(signingOptions.projectPath)
      result.gradleWiringModified = wiring.modified
      result.gradleBackupPath = wiring.backupPath
      result.warnings.push(...wiring.warnings)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      result.warnings.push(
        `The key was created, but android/key.properties and .gitignore could not be updated (${message}). Add both by hand from the guide.`
      )
    }

    return result
  }

  /**
   * Adds the signingConfigs block that reads android/key.properties, after
   * keeping a copy of the file it changes.
   */
  private static async wireGradleSigning(
    projectPath: string
  ): Promise<{ modified: boolean; backupPath?: string; warnings: string[] }> {
    const gradle = resolveAppGradleFile(projectPath)
    if (!gradle) {
      return { modified: false, warnings: ['No android/app/build.gradle was found, so the release signingConfig was not wired.'] }
    }

    const original = await fs.promises.readFile(gradle.gradlePath, 'utf8')
    const edit = wireReleaseSigning(original, gradle.isKts)
    if (!edit.modified) {
      const warning = edit.reason && !/already reads/.test(edit.reason) ? [`The release signingConfig was not wired: ${edit.reason}.`] : []
      return { modified: false, warnings: warning }
    }

    const backupPath = `${gradle.gradlePath}.bak`
    if (!fs.existsSync(backupPath)) {
      await fs.promises.writeFile(backupPath, original, 'utf8')
    }
    await fs.promises.writeFile(gradle.gradlePath, edit.content, 'utf8')

    const written = await fs.promises.readFile(gradle.gradlePath, 'utf8')
    if (!signingWiringLanded(written)) {
      await fs.promises.writeFile(gradle.gradlePath, original, 'utf8')
      return { modified: false, warnings: ['The signingConfigs block did not land inside android { }, so the Gradle file was restored.'] }
    }

    return { modified: true, backupPath, warnings: [] }
  }

  private static async discard(temporaryPath: string): Promise<void> {
    try {
      await fs.promises.unlink(temporaryPath)
    } catch {
      // Nothing to clean up: keytool never created the temporary keystore.
    }
  }

  private static resolveKeytoolPath(): string {
    const javaHome = process.env.JAVA_HOME
    if (javaHome) {
      const executable = process.platform === 'win32' ? 'keytool.exe' : 'keytool'
      const candidate = path.join(javaHome, 'bin', executable)
      if (fs.existsSync(candidate)) {
        return candidate
      }
    }
    return process.platform === 'win32' ? 'keytool.exe' : 'keytool'
  }

  private static runKeytool(
    executable: string,
    args: string[],
    storePassword: string,
    keyPassword: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      execFile(executable, args, {
        windowsHide: true,
        timeout: 60000,
        maxBuffer: 1024 * 1024,
        env: {
          ...process.env,
          AIR_FLUTTER_STORE_PASSWORD: storePassword,
          AIR_FLUTTER_KEY_PASSWORD: keyPassword
        }
      }, (error, _stdout, stderr) => {
        if (!error) {
          resolve()
          return
        }

        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          reject(new Error('Java keytool was not found. Install JDK 17 or set JAVA_HOME, then try again.'))
          return
        }

        const detail = stderr.trim().split(/\r?\n/).filter(Boolean).pop()
        reject(new Error(detail ? `keytool failed: ${detail}` : `keytool failed: ${error.message}`))
      })
    })
  }
}
