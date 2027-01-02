/** PKCS12 is what JDK 17+ writes by default; JKS is kept as a choice. */
export type SigningKeyStoreType = 'PKCS12' | 'JKS'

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
  /** Keystore format. Defaults to PKCS12, the JDK 17+ default. */
  storeType?: SigningKeyStoreType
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
  /** How each follow-up step ended, so the result view names the real state. */
  keyPropertiesStatus?: 'created' | 'existed' | 'failed'
  gitignoreStatus?: 'updated' | 'already-ignored' | 'failed'
  gradleWiringStatus?: 'wired' | 'skipped' | 'failed'
  /** Why the Gradle step was skipped or failed, when it was. */
  gradleWiringReason?: string
  warnings: string[]
}

export type ValidatedSigningKeyOptions = Required<SigningKeyOptions>
