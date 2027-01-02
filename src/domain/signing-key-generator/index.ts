import * as fs from 'fs'
import * as path from 'path'
import { inspectKeystore, InspectKeystoreInput, KeystoreInspection } from './inspect'
import { resolveKeytoolPath, runKeytool } from './keytool'
import { createDistinguishedName, validate } from './options'
import { writeSigningSetup } from './signingSetup'
import { SigningKeyOptions, SigningKeyResult } from './types'
import { wireGradleSigning } from './wire'

export type { KeystoreAliasInfo, KeystoreInspection, InspectKeystoreInput } from './inspect'
export { inspectKeystore, parseKeytoolListOutput } from './inspect'
export { keytoolBinaryName, resolveKeytoolPath } from './keytool'
export type { SigningKeyOptions, SigningKeyResult, SigningKeyStoreType } from './types'
export { keyPropertiesContent, writeSigningSetup } from './signingSetup'
export { signingBackupDirectory } from './wire'

export class SigningKeyGenerator {
  public static async generate(options: SigningKeyOptions): Promise<SigningKeyResult> {
    const signingOptions = validate(options)
    const appDir = path.join(signingOptions.projectPath, 'android', 'app')
    const keyPath = path.join(appDir, signingOptions.fileName)

    if (fs.existsSync(keyPath)) {
      throw new Error(
        `A signing key named "${signingOptions.fileName}" already exists in android/app. Choose another file name, or inspect the existing key instead.`
      )
    }

    const keytoolPath = resolveKeytoolPath()
    const temporaryPath = path.join(
      appDir,
      `.${signingOptions.fileName}.${process.pid}-${Date.now().toString(36)}.tmp`
    )
    const keytoolArgs = [
      '-genkeypair',
      '-v',
      '-keystore', temporaryPath,
      '-storetype', signingOptions.storeType,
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
      // keytool writes to a private temporary name, so a failed run can never
      // touch a keystore that a concurrent run has just produced.
      await runKeytool(keytoolPath, keytoolArgs, signingOptions.storePassword, signingOptions.keyPassword)
      await this.finalizeKeystore(temporaryPath, keyPath)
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

    // The key exists now, so each follow-up step is reported on its own: a
    // failure in one must not blame the other, and the user has to know
    // exactly what is still missing.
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
      result.keyPropertiesStatus = setup.keyPropertiesWritten ? 'created' : 'existed'
      result.gitignorePath = setup.gitignorePath
      result.gitignoreUpdated = setup.gitignoreUpdated
      result.gitignoreStatus = setup.gitignoreUpdated ? 'updated' : 'already-ignored'
      result.warnings.push(...setup.warnings)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      result.keyPropertiesStatus = 'failed'
      result.warnings.push(
        `The key was created, but android/key.properties and .gitignore could not be updated (${message}). Add both by hand from the guide.`
      )
    }

    try {
      const wiring = await wireGradleSigning(signingOptions.projectPath)
      result.gradleWiringStatus = wiring.status
      result.gradleWiringReason = wiring.reason
      result.gradleWiringModified = wiring.modified
      result.gradleBackupPath = wiring.backupPath
      result.warnings.push(...wiring.warnings)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      result.gradleWiringStatus = 'failed'
      result.gradleWiringReason = message
      result.warnings.push(
        `The key was created and android/key.properties is in place, but android/app/build.gradle(.kts) could not be updated (${message}). Wire the release signingConfig by hand from the guide.`
      )
    }

    return result
  }

  /** Reads an existing keystore: aliases, algorithm, validity and fingerprints. */
  public static inspect(input: InspectKeystoreInput): Promise<KeystoreInspection> {
    return inspectKeystore(input)
  }

  /**
   * Moves the finished keystore into place without ever replacing one that a
   * concurrent run (or the user) put there in the meantime: rename() would
   * silently overwrite it, an exclusive copy refuses.
   */
  private static async finalizeKeystore(temporaryPath: string, keyPath: string): Promise<void> {
    try {
      await fs.promises.copyFile(temporaryPath, keyPath, fs.constants.COPYFILE_EXCL)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error(
          `A signing key named "${path.basename(keyPath)}" appeared in android/app while this one was being created. Nothing was overwritten. Choose another file name.`
        )
      }
      throw error
    }
    await this.discard(temporaryPath)
  }

  private static async discard(temporaryPath: string): Promise<void> {
    try {
      await fs.promises.unlink(temporaryPath)
    } catch {
      // Nothing to clean up: keytool never created the temporary keystore.
    }
  }
}
