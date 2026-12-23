export interface SigningKeyOptions {
  projectPath: string
  fileName: string
  alias: string
  storePassword: string
  keyPassword: string
  fullName: string
  organizationalUnit?: string
  organization?: string
  city?: string
  state?: string
  countryCode?: string
  validityDays?: number
  keySize?: 2048 | 4096
}

export interface SigningKeyResult {
  keyPath: string
  relativeKeyPath: string
  fileName: string
  alias: string
  /** android/key.properties, written next to the keystore. */
  keyPropertiesPath?: string
  keyPropertiesRelativePath?: string
  keyPropertiesWritten: boolean
  keyPropertiesExisted: boolean
  gitignorePath?: string
  gitignoreUpdated: boolean
  /** True when a signingConfigs block reading key.properties was added. */
  gradleWiringModified?: boolean
  gradleBackupPath?: string
  warnings: string[]
}

export type ValidatedSigningKeyOptions = Required<SigningKeyOptions>
