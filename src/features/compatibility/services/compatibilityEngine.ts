import * as path from 'path'
import * as matrixData from '../data/compatibility-matrix.json'
import {
  AndroidRule,
  AvailableVersions,
  CompatibilityIssue,
  CompatibilityMatrix,
  CompatibilityReport,
  CustomStackConfig,
  EnvironmentInfo,
  FixEdit,
  MatrixCoverage,
  ParsedGradleInfo,
  ParsedPodfileInfo,
  StackDiffItem,
  SuggestedFix,
  UnknownField
} from '../models/types'

/**
 * The Java compile target each supported JDK maps to.
 *
 * One constant per target, so Java 21 is `JavaVersion.VERSION_21` and never
 * falls back to 11 because a ternary only knew two values.
 */
export const JAVA_TARGETS: Record<number, { compat: string; jvm: string }> = {
  8: { compat: 'JavaVersion.VERSION_1_8', jvm: '1.8' },
  11: { compat: 'JavaVersion.VERSION_11', jvm: '11' },
  17: { compat: 'JavaVersion.VERSION_17', jvm: '17' },
  21: { compat: 'JavaVersion.VERSION_21', jvm: '21' }
}

export function javaTargetFor(version: number): { compat: string; jvm: string } | undefined {
  return JAVA_TARGETS[version]
}

export class VersionComparator {
  /**
   * Normalizes version string to [major, minor, patch] numbers.
   */
  public static parse(v: string): number[] {
    const clean = v.replace(/^[^0-9]+/, '').split('-')[0]
    const parts = clean.split('.').map(n => parseInt(n, 10) || 0)
    while (parts.length < 3) {
      parts.push(0)
    }
    return parts.slice(0, 3)
  }

  /**
   * Compares two version strings: -1 if v1 < v2, 0 if equal, 1 if v1 > v2
   */
  public static compare(v1: string, v2: string): number {
    const p1 = this.parse(v1)
    const p2 = this.parse(v2)
    for (let i = 0; i < 3; i++) {
      if (p1[i] < p2[i]) return -1
      if (p1[i] > p2[i]) return 1
    }
    return 0
  }

  /** The higher of two versions; used so a target can never be a downgrade. */
  public static highest(v1: string | undefined, v2: string): string {
    if (!v1) return v2
    return this.compare(v1, v2) >= 0 ? v1 : v2
  }

  /**
   * Evaluates if a version satisfies a range like ">=8.5.0 <8.6.0" or ">=8.7"
   */
  public static satisfies(version: string, rangeExpr: string): boolean {
    const clauses = rangeExpr.trim().split(/\s+/)
    for (const clause of clauses) {
      if (!clause) continue
      const opMatch = clause.match(/^([><=]+)?(.+)$/)
      if (!opMatch) continue
      const op = opMatch[1] || '='
      const targetVersion = opMatch[2]
      const cmp = this.compare(version, targetVersion)

      if (op === '>=' && cmp < 0) return false
      if (op === '>' && cmp <= 0) return false
      if (op === '<=' && cmp > 0) return false
      if (op === '<' && cmp >= 0) return false
      if ((op === '=' || op === '==') && cmp !== 0) return false
    }
    return true
  }
}

interface ProjectedStack {
  agp: string
  gradle: string
  kotlin?: string
}

export class CompatibilityEngine {
  private static matrix: CompatibilityMatrix = matrixData as CompatibilityMatrix

  public static getMatrix(): CompatibilityMatrix {
    return this.matrix
  }

  /** The matrix as the UI shows it: version, date and the range it describes. */
  public static getMatrixMeta(): {
    version: string
    lastUpdated: string
    recommended: CompatibilityMatrix['android']['recommended']
    ios: CompatibilityMatrix['ios']['recommended']
    agpRange: string
  } {
    return {
      version: this.matrix.version,
      lastUpdated: this.matrix.lastUpdated,
      recommended: this.matrix.android.recommended,
      ios: this.matrix.ios.recommended,
      agpRange: this.describeAgpRange()
    }
  }

  /**
   * Audits parsed project information and environment against the compatibility matrix.
   */
  public static evaluate(
    projectPath: string,
    gradle: ParsedGradleInfo,
    podfile: ParsedPodfileInfo,
    env: EnvironmentInfo
  ): CompatibilityReport {
    const issues: CompatibilityIssue[] = []
    const unknowns: UnknownField[] = []
    const rec = this.matrix.android.recommended

    // 0. What could not be read at all. A field nobody read is reported as
    //    unknown; it is never folded into "healthy".
    if (!gradle.gradleVersion) {
      unknowns.push({
        field: 'gradle',
        label: 'Gradle wrapper',
        reason: !gradle.androidDirPresent
          ? 'there is no android/ folder in this project.'
          : gradle.wrapperPath
            ? 'gradle-wrapper.properties has no gradle-x.y distributionUrl to read.'
            : 'android/gradle/wrapper/gradle-wrapper.properties was not found.'
      })
    }
    if (!gradle.agpVersion) {
      unknowns.push({
        field: 'agp',
        label: 'Android Gradle Plugin',
        reason: !gradle.androidDirPresent
          ? 'there is no android/ folder in this project.'
          : gradle.versionCatalogPath
            ? 'No AGP version could be resolved from the version catalog or the build scripts.'
            : 'No AGP version found in android/settings.gradle(.kts) or android/build.gradle(.kts).'
      })
    }
    if (gradle.kotlinDeclared && !gradle.kotlinVersion) {
      unknowns.push({
        field: 'kotlin',
        label: 'Kotlin plugin',
        reason: 'A Kotlin plugin is referenced, but its version could not be read.'
      })
    }
    if (env.javaVersion === null) {
      unknowns.push({
        field: 'java',
        label: 'Java runtime (JDK)',
        reason: 'java -version produced no version number, so the JDK could not be checked.'
      })
    }
    if (podfile.exists && !podfile.deploymentTarget) {
      unknowns.push({
        field: 'ios',
        label: 'iOS deployment target',
        reason: 'The Podfile has neither an active platform line nor an IPHONEOS_DEPLOYMENT_TARGET build setting.'
      })
    }

    for (const unknown of unknowns) {
      issues.push({
        type: 'info',
        code: 'FIELD_UNKNOWN',
        message: `${unknown.label} could not be detected: ${unknown.reason} Nothing was checked against it.`
      })
    }

    const coverage = this.assessCoverage(gradle)

    // 1. Android AGP & Gradle Evaluation
    if (gradle.agpVersion && gradle.gradleVersion) {
      const activeRule = this.getRuleForAgp(gradle.agpVersion)

      if (activeRule) {
        // Check Gradle compatibility
        const isGradleCompatible = VersionComparator.satisfies(
          gradle.gradleVersion,
          activeRule.compatibleGradle
        )

        if (!isGradleCompatible) {
          issues.push({
            type: 'error',
            code: 'AGP_GRADLE_MISMATCH',
            message: `AGP ${gradle.agpVersion} requires Gradle ${activeRule.compatibleGradle}, but current Gradle version is ${gradle.gradleVersion}.`,
            filePath: gradle.wrapperPath,
            range: gradle.gradleRange,
            migrationUrl: activeRule.migrationUrl,
            suggestedFix: gradle.wrapperPath && gradle.gradleRange && gradle.gradleVersion
              ? {
                  description: `Upgrade Gradle to ${activeRule.recommendedGradle}`,
                  filePath: gradle.wrapperPath,
                  range: gradle.gradleRange,
                  newText: activeRule.recommendedGradle,
                  expectedText: gradle.gradleVersion
                }
              : undefined
          })
        }

        // Check Java Runtime compatibility
        if (env.javaVersion !== null && env.javaVersion < activeRule.minJava) {
          issues.push({
            type: 'error',
            code: 'JAVA_AGP_MISMATCH',
            message: `AGP ${gradle.agpVersion} requires minimum JDK ${activeRule.minJava}, but local environment runs JDK ${env.javaVersion}.`,
            filePath: gradle.buildGradlePath,
            range: gradle.agpRange,
            migrationUrl: activeRule.migrationUrl
          })
        }
      }

      // Check if build stack is outdated compared to recommended latest stable.
      // Only a stack the matrix actually covers is judged, and only ever upwards.
      const isOutdated =
        VersionComparator.compare(gradle.agpVersion, rec.agp) < 0 ||
        VersionComparator.compare(gradle.gradleVersion, rec.gradle) < 0

      if (isOutdated && coverage.covered && !issues.some(i => i.code === 'AGP_GRADLE_MISMATCH')) {
        const projected: ProjectedStack = {
          agp: VersionComparator.highest(gradle.agpVersion, rec.agp),
          gradle: VersionComparator.highest(gradle.gradleVersion, rec.gradle),
          kotlin: gradle.kotlinVersion
            ? VersionComparator.highest(gradle.kotlinVersion, rec.kotlin)
            : undefined
        }
        const fixes = this.buildStackFixes(gradle, env, projected)

        issues.push({
          type: 'warning',
          code: 'OUTDATED_STACK',
          message: fixes.length > 0
            ? `Project uses AGP ${gradle.agpVersion} and Gradle ${gradle.gradleVersion}. Recommended latest stable is AGP ${rec.agp} + Gradle ${rec.gradle} (JDK ${rec.java}). The fix moves ${this.describeStackMoves(gradle, projected)} together.`
            : `Project uses AGP ${gradle.agpVersion} and Gradle ${gradle.gradleVersion}. Recommended latest stable is AGP ${rec.agp} + Gradle ${rec.gradle} (JDK ${rec.java}). No automatic fix is offered: the upgrade could not be shown to be consistent for this project (see the note below).`,
          filePath: gradle.buildGradlePath,
          range: gradle.agpRange,
          suggestedFix: fixes[0]
        })

        // Every file of the move is listed, so a reader can see that the other
        // half is part of the same change; each fix carries the whole pair.
        for (const companion of fixes.slice(1)) {
          issues.push({
            type: 'info',
            code: 'OUTDATED_STACK',
            message: `${path.basename(companion.filePath)} has to move with it: ${companion.description}. Applying either fix applies both files.`,
            filePath: companion.filePath,
            range: companion.range,
            suggestedFix: companion
          })
        }
      }
    }

    // 2. iOS Deployment Target Evaluation
    if (podfile.exists && podfile.deploymentTarget) {
      const iosRec = this.matrix.ios.recommended.minDeploymentTarget
      const isDeprecated = this.matrix.ios.deprecatedTargets.includes(podfile.deploymentTarget)
      const isOutdatedTarget = VersionComparator.compare(podfile.deploymentTarget, iosRec) < 0

      if (isDeprecated || isOutdatedTarget) {
        const canFix =
          Boolean(podfile.podfilePath && podfile.targetRange) &&
          podfile.targetSource !== 'commented-platform'

        issues.push({
          type: 'warning',
          code: isDeprecated ? 'DEPRECATED_IOS_TARGET' : 'OUTDATED_IOS_TARGET',
          message: podfile.targetSource === 'commented-platform'
            ? `iOS deployment target '${podfile.deploymentTarget}' (from the commented platform line) is ${isDeprecated ? 'deprecated' : 'outdated'}. Flutter and modern plugins require at least iOS ${iosRec}. Uncomment the platform line and raise it, or set IPHONEOS_DEPLOYMENT_TARGET in post_install.`
            : `iOS deployment target '${podfile.deploymentTarget}' is ${isDeprecated ? 'deprecated' : 'outdated'}. Flutter and modern plugins require at least iOS ${iosRec}.`,
          filePath: podfile.podfilePath,
          range: podfile.targetRange,
          migrationUrl: this.matrix.ios.migrationUrl,
          suggestedFix: canFix
            ? {
                description: `Bump iOS deployment target to ${iosRec}`,
                filePath: podfile.podfilePath!,
                range: podfile.targetRange!,
                newText: iosRec,
                expectedText: podfile.deploymentTarget
              }
            : undefined
        })
      }
    }

    // 3. A stack the bundled matrix knows nothing about is reported, not passed.
    if (!coverage.covered) {
      issues.push({
        type: 'info',
        code: 'MATRIX_OUT_OF_DATE',
        message: `The bundled compatibility matrix (v${coverage.matrixVersion}, updated ${coverage.matrixUpdated}) does not cover this project: ${coverage.reason}. Nothing about this stack was verified.`,
        migrationUrl: 'https://developer.android.com/build/releases/gradle-plugin'
      })
    }

    return {
      projectPath,
      scannedAt: new Date().toISOString(),
      gradle,
      podfile,
      environment: env,
      issues,
      unknowns,
      matrix: coverage,
      isHealthy: issues.length === 0 && unknowns.length === 0,
      canAutoUpgrade: issues.some(i => i.suggestedFix !== undefined)
    }
  }

  /**
   * Builds the atomic fix for the projected stack, or none.
   *
   * The projection is re-evaluated with the same rules the audit uses: if the
   * target AGP needs a newer Gradle than the projection reaches, or a newer JDK
   * than this machine has, the fix is withheld instead of writing a stack that
   * is broken in a new way.
   *
   * Every returned fix carries every edit, so applying any one of them applies
   * the whole move. One fix is returned per file, so both files of the move are
   * visible; they are only ever offered together.
   */
  private static buildStackFixes(
    gradle: ParsedGradleInfo,
    env: EnvironmentInfo,
    projected: ProjectedStack
  ): SuggestedFix[] {
    const rule = this.getRuleForAgp(projected.agp)
    if (!rule) return []
    if (!VersionComparator.satisfies(projected.gradle, rule.compatibleGradle)) return []
    if (env.javaVersion !== null && env.javaVersion < rule.minJava) return []
    if (
      projected.kotlin &&
      rule.compatibleKotlin &&
      !VersionComparator.satisfies(projected.kotlin, rule.compatibleKotlin)
    ) {
      return []
    }

    const edits: FixEdit[] = []
    const parts: string[] = []

    if (gradle.agpVersion && projected.agp !== gradle.agpVersion) {
      if (!gradle.buildGradlePath || !gradle.agpRange) return []
      edits.push({
        filePath: gradle.buildGradlePath,
        range: gradle.agpRange,
        newText: projected.agp,
        expectedText: gradle.agpVersion
      })
      parts.push(`AGP ${gradle.agpVersion} → ${projected.agp}`)
    }

    if (gradle.gradleVersion && projected.gradle !== gradle.gradleVersion) {
      if (!gradle.wrapperPath || !gradle.gradleRange) return []
      edits.push({
        filePath: gradle.wrapperPath,
        range: gradle.gradleRange,
        newText: projected.gradle,
        expectedText: gradle.gradleVersion
      })
      parts.push(`Gradle ${gradle.gradleVersion} → ${projected.gradle}`)
    }

    if (projected.kotlin && gradle.kotlinVersion && projected.kotlin !== gradle.kotlinVersion) {
      const kotlinPath = gradle.kotlinFilePath || gradle.buildGradlePath
      if (!kotlinPath || !gradle.kotlinRange) return []
      edits.push({
        filePath: kotlinPath,
        range: gradle.kotlinRange,
        newText: projected.kotlin,
        expectedText: gradle.kotlinVersion
      })
      parts.push(`Kotlin ${gradle.kotlinVersion} → ${projected.kotlin}`)
    }

    if (edits.length === 0) return []

    const description = `${parts.join(', ')} (JDK ${rule.minJava}+)`

    // One fix per file, each carrying the whole atomic set.
    const byFile = new Map<string, FixEdit>()
    for (const edit of edits) {
      if (!byFile.has(edit.filePath)) byFile.set(edit.filePath, edit)
    }

    return Array.from(byFile.values()).map(primary => ({
      description,
      filePath: primary.filePath,
      range: primary.range,
      newText: primary.newText,
      expectedText: primary.expectedText,
      edits
    }))
  }

  private static describeStackMoves(gradle: ParsedGradleInfo, projected: ProjectedStack): string {
    const moves: string[] = []
    if (gradle.agpVersion && projected.agp !== gradle.agpVersion) moves.push('AGP')
    if (gradle.gradleVersion && projected.gradle !== gradle.gradleVersion) moves.push('Gradle')
    if (gradle.kotlinVersion && projected.kotlin && projected.kotlin !== gradle.kotlinVersion) moves.push('Kotlin')
    return moves.length > 0 ? moves.join(' and ') : 'the build stack'
  }

  private static assessCoverage(gradle: ParsedGradleInfo): MatrixCoverage {
    const base = {
      matrixVersion: this.matrix.version,
      matrixUpdated: this.matrix.lastUpdated
    }

    if (!gradle.agpVersion) {
      return { ...base, covered: true }
    }
    if (this.getRuleForAgp(gradle.agpVersion)) {
      return { ...base, covered: true, agpRange: this.describeAgpRange() }
    }

    return {
      ...base,
      covered: false,
      agpRange: this.describeAgpRange(),
      reason: `AGP ${gradle.agpVersion} has no rule; the matrix describes ${this.describeAgpRange()}`
    }
  }

  /** The AGP span the rules cover, derived from the rules themselves. */
  private static describeAgpRange(): string {
    let lower: string | undefined
    let upper: string | undefined

    for (const rule of this.matrix.android.rules) {
      for (const clause of rule.agpRange.trim().split(/\s+/)) {
        if (clause.startsWith('>=')) {
          const value = clause.slice(2)
          if (!lower || VersionComparator.compare(value, lower) < 0) lower = value
        } else if (clause.startsWith('<') && !clause.startsWith('<=')) {
          const value = clause.slice(1)
          if (!upper || VersionComparator.compare(value, upper) > 0) upper = value
        }
      }
    }

    if (lower && upper) return `AGP ${lower} to below ${upper}`
    if (lower) return `AGP ${lower} and newer`
    if (upper) return `AGP below ${upper}`
    return 'no AGP range'
  }

  public static getAvailableVersions(): AvailableVersions {
    return this.matrix.availableVersions
  }

  public static getRuleForAgp(agpVersion: string): AndroidRule | undefined {
    return this.matrix.android.rules.find(r =>
      VersionComparator.satisfies(agpVersion, r.agpRange)
    )
  }

  public static getCompatibleGradlesForAgp(agpVersion: string): string[] {
    const rule = this.getRuleForAgp(agpVersion)
    if (!rule) {
      return this.matrix.availableVersions.gradle
    }
    return this.matrix.availableVersions.gradle.filter(g =>
      VersionComparator.satisfies(g, rule.compatibleGradle)
    )
  }

  /**
   * Generates diff preview items for a target custom configuration against the current report.
   *
   * A diff whose target is older than the project's value is marked as a
   * downgrade and starts unselected: moving a version backwards is never the
   * default and needs the user to tick it.
   */
  public static computeDiffItems(
    report: CompatibilityReport,
    target: CustomStackConfig
  ): StackDiffItem[] {
    const diffs: StackDiffItem[] = []

    const push = (item: Omit<StackDiffItem, 'selected' | 'isDowngrade'>) => {
      const current = item.currentValue
      const isDowngrade =
        current !== 'unknown' && VersionComparator.compare(item.targetValue, current) < 0
      diffs.push({ ...item, isDowngrade, selected: !isDowngrade })
    }

    // 1. Gradle Wrapper
    if (report.gradle.wrapperPath && report.gradle.gradleRange) {
      if (report.gradle.gradleVersion !== target.gradle) {
        push({
          id: 'gradle',
          title: 'Gradle Wrapper',
          filePath: report.gradle.wrapperPath,
          currentValue: report.gradle.gradleVersion || 'unknown',
          targetValue: target.gradle,
          description: `Update distributionUrl in gradle-wrapper.properties to Gradle ${target.gradle}`,
          range: report.gradle.gradleRange
        })
      }
    }

    // 2. Android Gradle Plugin (AGP)
    if (report.gradle.buildGradlePath && report.gradle.agpRange) {
      if (report.gradle.agpVersion !== target.agp) {
        push({
          id: 'agp',
          title: 'Android Gradle Plugin (AGP)',
          filePath: report.gradle.buildGradlePath,
          currentValue: report.gradle.agpVersion || 'unknown',
          targetValue: target.agp,
          description: `Update AGP version in build script to ${target.agp}`,
          range: report.gradle.agpRange
        })
      }
    }

    // 3. Kotlin Version
    if (report.gradle.kotlinRange && target.kotlin) {
      const kotlinPath = report.gradle.kotlinFilePath || report.gradle.buildGradlePath
      if (kotlinPath && report.gradle.kotlinVersion !== target.kotlin) {
        push({
          id: 'kotlin',
          title: 'Kotlin Plugin / Extension',
          filePath: kotlinPath,
          currentValue: report.gradle.kotlinVersion || 'unknown',
          targetValue: target.kotlin,
          description: `Update Kotlin version in build script to ${target.kotlin}`,
          range: report.gradle.kotlinRange
        })
      }
    }

    // 4. Java / CompileOptions in app/build.gradle
    if (report.gradle.javaConfig && report.gradle.javaConfig.appBuildGradlePath) {
      const appBuildGradlePath = report.gradle.javaConfig.appBuildGradlePath
      const jc = report.gradle.javaConfig
      const javaTarget = javaTargetFor(target.java)

      if (javaTarget) {
        if (jc.sourceCompatibilityRange && jc.sourceCompatibility && jc.sourceCompatibility !== javaTarget.compat) {
          push({
            id: 'javaSource',
            title: 'Java sourceCompatibility',
            filePath: appBuildGradlePath,
            currentValue: jc.sourceCompatibility,
            targetValue: javaTarget.compat,
            description: `Update sourceCompatibility in app/build.gradle to ${javaTarget.compat}`,
            range: jc.sourceCompatibilityRange
          })
        }

        if (jc.targetCompatibilityRange && jc.targetCompatibility && jc.targetCompatibility !== javaTarget.compat) {
          push({
            id: 'javaTarget',
            title: 'Java targetCompatibility',
            filePath: appBuildGradlePath,
            currentValue: jc.targetCompatibility,
            targetValue: javaTarget.compat,
            description: `Update targetCompatibility in app/build.gradle to ${javaTarget.compat}`,
            range: jc.targetCompatibilityRange
          })
        }

        if (jc.jvmTargetRange && jc.jvmTarget && jc.jvmTarget !== javaTarget.jvm) {
          push({
            id: 'jvmTarget',
            title: 'Kotlin jvmTarget',
            filePath: appBuildGradlePath,
            currentValue: jc.jvmTarget,
            targetValue: javaTarget.jvm,
            description: `Update jvmTarget in app/build.gradle to "${javaTarget.jvm}"`,
            range: jc.jvmTargetRange
          })
        }
      }
    }

    // 5. iOS Deployment Target
    if (report.podfile.exists && report.podfile.podfilePath && report.podfile.targetRange && target.iosTarget) {
      if (report.podfile.deploymentTarget !== target.iosTarget) {
        push({
          id: 'iosTarget',
          title: 'iOS Deployment Target',
          filePath: report.podfile.podfilePath,
          currentValue: report.podfile.deploymentTarget || 'unknown',
          targetValue: target.iosTarget,
          description: `Update the iOS deployment target in ios/Podfile to '${target.iosTarget}'`,
          range: report.podfile.targetRange
        })
      }
    }

    return diffs
  }
}
