export interface TextRange {
  startLine: number
  startChar: number
  endLine: number
  endChar: number
}

export interface AndroidRecommended {
  agp: string
  gradle: string
  java: number
  kotlin: string
}

export interface AndroidRule {
  agpRange: string
  compatibleGradle: string
  minJava: number
  recommendedGradle: string
  recommendedKotlin?: string
  compatibleKotlin?: string
  description?: string
  migrationUrl?: string
}

export interface IosRecommended {
  minDeploymentTarget: string
}

export interface AvailableVersions {
  agp: string[]
  gradle: string[]
  kotlin: string[]
  java: number[]
  ios: string[]
}

export interface MatrixCoverage {
  matrixVersion: string
  matrixUpdated: string
  /** False when the project runs a stack this matrix has no rule for. */
  covered: boolean
  reason?: string
  /** The AGP range the rules actually describe, for the "not covered" message. */
  agpRange?: string
}

export interface CompatibilityMatrix {
  version: string
  lastUpdated: string
  android: {
    recommended: AndroidRecommended
    rules: AndroidRule[]
  }
  ios: {
    recommended: IosRecommended
    deprecatedTargets: string[]
    description?: string
    migrationUrl?: string
  }
  availableVersions: AvailableVersions
}

export interface ParsedJavaConfig {
  appBuildGradlePath?: string
  sourceCompatibility?: string
  sourceCompatibilityRange?: TextRange
  targetCompatibility?: string
  targetCompatibilityRange?: TextRange
  jvmTarget?: string
  jvmTargetRange?: TextRange
}

export interface ParsedGradleInfo {
  wrapperPath?: string
  gradleVersion?: string
  gradleRange?: TextRange
  buildGradlePath?: string
  agpVersion?: string
  agpRange?: TextRange
  kotlinVersion?: string
  kotlinRange?: TextRange
  kotlinFilePath?: string
  /** True when a build script references a Kotlin plugin at all. */
  kotlinDeclared?: boolean
  javaConfig?: ParsedJavaConfig
  isKotlinDsl: boolean
  /** Set when the version lives in gradle/libs.versions.toml instead of a build script. */
  versionCatalogPath?: string
  /** Where the AGP and Kotlin versions were read from, for the report. */
  agpSource?: 'plugins-block' | 'buildscript-classpath' | 'version-catalog' | 'unknown'
  /** True when android/ exists but no build script could be read at all. */
  androidDirPresent?: boolean
}

export type PodfileTargetSource = 'platform' | 'post-install-build-settings' | 'commented-platform'

export interface ParsedPodfileInfo {
  exists: boolean
  podfilePath?: string
  deploymentTarget?: string
  targetRange?: TextRange
  /** Which line the deployment target came from, so a fix edits the line that matters. */
  targetSource?: PodfileTargetSource
  /** True when the Podfile has a commented platform line (Flutter's default shape). */
  hasCommentedPlatformLine?: boolean
}

export interface EnvironmentInfo {
  javaVersion: number | null
  rawJavaOutput: string
  cocoapodsVersion: string | null
  isWindows: boolean
  notes: string[]
}

/** One replacement inside one file. */
export interface FixEdit {
  filePath: string
  range: TextRange
  newText: string
  /** The text the range held at scan time; the apply step refuses when it differs. */
  expectedText?: string
}

export interface SuggestedFix {
  description: string
  filePath: string
  range: TextRange
  newText: string
  expectedText?: string
  /** Every edit of an atomic fix. When present it wins over filePath/range/newText. */
  edits?: FixEdit[]
}

export type CompatibilityIssueCode =
  | 'AGP_GRADLE_MISMATCH'
  | 'JAVA_AGP_MISMATCH'
  | 'OUTDATED_STACK'
  | 'OUTDATED_IOS_TARGET'
  | 'DEPRECATED_IOS_TARGET'
  | 'MATRIX_OUT_OF_DATE'
  | 'FIELD_UNKNOWN'

export interface CompatibilityIssue {
  type: 'error' | 'warning' | 'info'
  code: CompatibilityIssueCode
  message: string
  filePath?: string
  range?: TextRange
  suggestedFix?: SuggestedFix
  migrationUrl?: string
}

/** A field the scan could not read, so no claim can be made about it. */
export interface UnknownField {
  field: 'gradle' | 'agp' | 'kotlin' | 'java' | 'ios'
  label: string
  reason: string
}

export interface CompatibilityReport {
  projectPath: string
  scannedAt: string
  gradle: ParsedGradleInfo
  podfile: ParsedPodfileInfo
  environment: EnvironmentInfo
  issues: CompatibilityIssue[]
  /** Fields nothing could be read for. isHealthy is false while any exist. */
  unknowns: UnknownField[]
  matrix: MatrixCoverage
  isHealthy: boolean
  canAutoUpgrade: boolean
}

export interface CustomStackConfig {
  agp: string
  gradle: string
  kotlin: string
  java: number
  iosTarget: string
}

export interface StackDiffItem {
  id: string
  title: string
  filePath: string
  currentValue: string
  targetValue: string
  description: string
  range?: TextRange
  selected: boolean
  /** True when the target is older than the current value. */
  isDowngrade?: boolean
  /** The user ticked the downgrade themselves; the apply step needs this. */
  confirmedDowngrade?: boolean
}
