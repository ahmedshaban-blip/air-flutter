import * as fs from 'fs'
import * as path from 'path'

export interface SigningSetupInput {
  projectPath: string
  fileName: string
  alias: string
  storePassword: string
  keyPassword: string
}

export interface SigningSetupResult {
  keyPropertiesPath: string
  keyPropertiesRelativePath: string
  keyPropertiesWritten: boolean
  keyPropertiesExisted: boolean
  gitignorePath: string
  gitignoreUpdated: boolean
  warnings: string[]
}

export function keyPropertiesContent(input: SigningSetupInput): string {
  return [
    `storePassword=${input.storePassword}`,
    `keyPassword=${input.keyPassword}`,
    `keyAlias=${input.alias}`,
    `storeFile=${input.fileName}`,
    ''
  ].join('\n')
}

/**
 * Writes android/key.properties and keeps it, and the keystore, out of Git.
 *
 * A keystore on its own signs nothing: Gradle needs key.properties to find it.
 * An existing key.properties is never overwritten, because it may already point
 * at a key the project ships with.
 */
export async function writeSigningSetup(input: SigningSetupInput): Promise<SigningSetupResult> {
  const keyPropertiesPath = path.join(input.projectPath, 'android', 'key.properties')
  const gitignorePath = path.join(input.projectPath, '.gitignore')
  const warnings: string[] = []

  const keyPropertiesExisted = fs.existsSync(keyPropertiesPath)
  let keyPropertiesWritten = false

  if (keyPropertiesExisted) {
    const current = await fs.promises.readFile(keyPropertiesPath, 'utf8')
    const storeFile = /^\s*storeFile\s*=\s*(.+)$/m.exec(current)?.[1]?.trim()
    warnings.push(
      storeFile
        ? `android/key.properties already existed and still points at ${storeFile}, so the release build keeps signing with that keystore. Change storeFile only if you mean to switch.`
        : 'android/key.properties already existed, so it was left untouched. Check it points at this key before building a release.'
    )
  } else {
    await fs.promises.writeFile(keyPropertiesPath, keyPropertiesContent(input), { encoding: 'utf8', mode: 0o600 })
    keyPropertiesWritten = true
  }

  const existing = fs.existsSync(gitignorePath) ? await fs.promises.readFile(gitignorePath, 'utf8') : ''
  const entries = ['android/key.properties', `android/app/${input.fileName}`, 'android/app/build.gradle.bak', 'android/app/build.gradle.kts.bak']
  const present = new Set(existing.split(/\r?\n/).map(line => line.trim()))
  const missing = entries.filter(entry => !present.has(entry))
  let gitignoreUpdated = false

  if (missing.length > 0) {
    const separator = existing.length === 0 || existing.endsWith('\n') ? '' : '\n'
    await fs.promises.writeFile(gitignorePath, `${existing}${separator}${missing.join('\n')}\n`, 'utf8')
    gitignoreUpdated = true
  }

  return {
    keyPropertiesPath,
    keyPropertiesRelativePath: path.join('android', 'key.properties'),
    keyPropertiesWritten,
    keyPropertiesExisted,
    gitignorePath,
    gitignoreUpdated,
    warnings
  }
}
