import { findBraceBlock, findKeywordBlock, maskGradleNoise } from '../gradle-script'

export interface SigningWiringResult {
  content: string
  modified: boolean
  reason?: string
}

function loaderBlock(isKts: boolean): string {
  if (isKts) {
    return [
      'val keystoreProperties = java.util.Properties()',
      'val keystorePropertiesFile = rootProject.file("key.properties")',
      'if (keystorePropertiesFile.exists()) {',
      '    keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }',
      '}',
      '',
      ''
    ].join('\n')
  }
  return [
    'def keystoreProperties = new java.util.Properties()',
    "def keystorePropertiesFile = rootProject.file('key.properties')",
    'if (keystorePropertiesFile.exists()) {',
    '    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))',
    '}',
    '',
    ''
  ].join('\n')
}

function signingConfigsBlock(isKts: boolean, indent: string): string {
  const inner = `${indent}    `
  const deeper = `${inner}    `
  if (isKts) {
    return [
      `${indent}signingConfigs {`,
      `${inner}create("release") {`,
      `${deeper}keyAlias = keystoreProperties["keyAlias"] as String`,
      `${deeper}keyPassword = keystoreProperties["keyPassword"] as String`,
      `${deeper}storeFile = file(keystoreProperties["storeFile"] as String)`,
      `${deeper}storePassword = keystoreProperties["storePassword"] as String`,
      `${inner}}`,
      `${indent}}`,
      ''
    ].join('\n')
  }
  return [
    `${indent}signingConfigs {`,
    `${inner}release {`,
    `${deeper}keyAlias keystoreProperties['keyAlias']`,
    `${deeper}keyPassword keystoreProperties['keyPassword']`,
    `${deeper}storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null`,
    `${deeper}storePassword keystoreProperties['storePassword']`,
    `${inner}}`,
    `${indent}}`,
    ''
  ].join('\n')
}

/** Points the release build type at the release signing config instead of debug. */
function repointReleaseBuildType(content: string, isKts: boolean): string {
  const masked = maskGradleNoise(content)
  const buildTypes = findKeywordBlock(masked, 'buildTypes')
  if (!buildTypes) return content

  const region = content.slice(buildTypes.openIndex, buildTypes.closeIndex)
  const pattern = isKts
    ? /(\n[ \t]*)signingConfig\s*=\s*signingConfigs\.(?:getByName\("debug"\)|debug)/
    : /(\n[ \t]*)signingConfig\s*=?\s*signingConfigs\.debug/
  const replacement = isKts
    ? '$1signingConfig = signingConfigs.getByName("release")'
    : '$1signingConfig signingConfigs.release'

  return `${content.slice(0, buildTypes.openIndex)}${region.replace(pattern, replacement)}${content.slice(buildTypes.closeIndex)}`
}

/**
 * Adds a signingConfigs block that reads android/key.properties, the loader it
 * needs, and points the release build type at it.
 *
 * A file that already reads key.properties is left alone: merging a second
 * signingConfigs block into a project that has one would duplicate the config.
 */
export function wireReleaseSigning(content: string, isKts: boolean): SigningWiringResult {
  const masked = maskGradleNoise(content)
  // key.properties lives inside a string literal, so the structure mask blanks
  // it out: read that one from the mask that keeps strings.
  const withStrings = maskGradleNoise(content, false)
  const android = findKeywordBlock(masked, 'android')
  if (!android) {
    return { content, modified: false, reason: 'the file has no android { } block' }
  }
  if (/key\.properties/.test(withStrings) && /signingConfigs\s*\{/.test(masked)) {
    return { content, modified: false, reason: 'this Gradle file already reads key.properties' }
  }

  let next = content

  if (!/keystoreProperties/.test(masked)) {
    const androidLineStart = content.lastIndexOf('\n', android.openIndex) + 1
    const before = content.slice(0, androidLineStart)
    const after = content.slice(androidLineStart)
    next = `${before}${loaderBlock(isKts)}\n${after}`
  }

  const refreshed = maskGradleNoise(next)
  const target = findKeywordBlock(refreshed, 'android')
  if (!target) {
    return { content, modified: false, reason: 'the android { } block could not be re-read after the edit' }
  }

  if (!/signingConfigs\s*\{/.test(refreshed.slice(target.openIndex, target.closeIndex))) {
    const lineEnd = next.indexOf('\n', target.openIndex)
    const insertAt = lineEnd === -1 ? target.closeIndex : lineEnd + 1
    next = `${next.slice(0, insertAt)}${signingConfigsBlock(isKts, '    ')}\n${next.slice(insertAt)}`
  }

  return { content: repointReleaseBuildType(next, isKts), modified: true }
}

/** True when the written file keeps signingConfigs inside android { } and reads key.properties. */
export function signingWiringLanded(content: string): boolean {
  const masked = maskGradleNoise(content)
  const withStrings = maskGradleNoise(content, false)
  const android = findKeywordBlock(masked, 'android')
  if (!android) return false
  if (!findBraceBlock(masked, android.openIndex)) return false
  if (!/key\.properties/.test(withStrings)) return false
  const match = /signingConfigs\s*\{/.exec(masked)
  if (!match) return false
  return match.index > android.openIndex && match.index < android.closeIndex
}
