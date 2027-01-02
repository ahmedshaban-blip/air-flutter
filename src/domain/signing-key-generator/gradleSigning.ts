import { findBraceBlock, findKeywordBlock, maskGradleNoise } from '../gradle-script'

export interface SigningWiringResult {
  content: string
  modified: boolean
  reason?: string
}

const PROPERTIES_IMPORT = 'import java.util.Properties'

/**
 * Puts `import java.util.Properties` above the script's first statement.
 *
 * Inside a Gradle Kotlin script, `java` in the body resolves to Gradle's
 * JavaPluginExtension, not the package, so `java.util.Properties()` fails with
 * "Unresolved reference 'util'". The import binds the plain name; an existing
 * import is never duplicated, and nothing else in the file is reordered.
 */
export function addKtsImport(content: string): string {
  if (/^[ \t]*import[ \t]+java\.util\.Properties[ \t]*$/m.test(content)) {
    return content
  }
  const lines = content.split('\n')
  let index = 0
  while (index < lines.length) {
    const line = lines[index].trim()
    const leadingNoise =
      line === '' ||
      line.startsWith('//') ||
      line.startsWith('/*') ||
      line.startsWith('*') ||
      line.startsWith('@file:')
    if (!leadingNoise) break
    index += 1
  }
  lines.splice(index, 0, PROPERTIES_IMPORT, '')
  return lines.join('\n')
}

function loaderBlock(isKts: boolean): string {
  if (isKts) {
    return [
      'val keystoreProperties = Properties()',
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
      // key.properties is gitignored, so a clean checkout does not have it.
      // Reading it unconditionally makes every Gradle task, debug included,
      // fail at configuration time on a null cast.
      `${deeper}if (keystorePropertiesFile.exists()) {`,
      `${deeper}    keyAlias = keystoreProperties["keyAlias"] as String`,
      `${deeper}    keyPassword = keystoreProperties["keyPassword"] as String`,
      `${deeper}    storeFile = file(keystoreProperties["storeFile"] as String)`,
      `${deeper}    storePassword = keystoreProperties["storePassword"] as String`,
      `${deeper}}`,
      `${inner}}`,
      `${indent}}`,
      ''
    ].join('\n')
  }
  return [
    `${indent}signingConfigs {`,
    `${inner}release {`,
    // Same guard as the Kotlin DSL: without key.properties there is nothing to
    // read, and a debug build must still configure.
    `${deeper}if (keystorePropertiesFile.exists()) {`,
    `${deeper}    keyAlias keystoreProperties['keyAlias']`,
    `${deeper}    keyPassword keystoreProperties['keyPassword']`,
    `${deeper}    storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null`,
    `${deeper}    storePassword keystoreProperties['storePassword']`,
    `${deeper}}`,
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
/**
 * Why this file's signing setup is already the project's own, or undefined when
 * it is safe to add one.
 *
 * A second signingConfigs block next to an existing one, or a release build
 * type repointed at a config that does not exist, breaks the build: when the
 * project already owns its signing setup, the caller must change nothing and
 * say so.
 */
function existingSigningSetup(masked: string, withStrings: string): string | undefined {
  if (/key\.properties/.test(withStrings)) return 'this Gradle file already reads a key.properties file'
  if (/signingConfigs\s*\{/.test(masked)) return 'this Gradle file already has its own signingConfigs block'
  if (/keystoreProperties/.test(masked)) return 'this Gradle file already declares a keystoreProperties loader'

  const buildTypes = findKeywordBlock(masked, 'buildTypes')
  if (buildTypes) {
    // The config name lives in a string literal ("debug"), so read the region
    // from the mask that keeps strings.
    const region = withStrings.slice(buildTypes.openIndex, buildTypes.closeIndex)
    const pointers = region.match(/signingConfig\s*=?\s*signingConfigs\.[^\n;]*/g) ?? []
    const foreign = pointers.find(pointer => !/debug/.test(pointer))
    if (foreign) return 'the release build type already points at its own signingConfig'
  }
  return undefined
}

export function wireReleaseSigning(content: string, isKts: boolean): SigningWiringResult {
  const masked = maskGradleNoise(content)
  // key.properties lives inside a string literal, so the structure mask blanks
  // it out: read that one from the mask that keeps strings.
  const withStrings = maskGradleNoise(content, false)
  const android = findKeywordBlock(masked, 'android')
  if (!android) {
    return { content, modified: false, reason: 'the file has no android { } block' }
  }
  const owned = existingSigningSetup(masked, withStrings)
  if (owned) {
    return { content, modified: false, reason: owned }
  }

  // The Kotlin DSL needs the import before anything else runs; adding it first
  // shifts every index, so the android block is re-read below.
  let next = isKts ? addKtsImport(content) : content

  const androidAfterImport = findKeywordBlock(maskGradleNoise(next), 'android')
  if (!androidAfterImport) {
    return { content, modified: false, reason: 'the android { } block could not be re-read after the edit' }
  }

  if (!/keystoreProperties/.test(maskGradleNoise(next))) {
    const androidLineStart = next.lastIndexOf('\n', androidAfterImport.openIndex) + 1
    next = `${next.slice(0, androidLineStart)}${loaderBlock(isKts)}\n${next.slice(androidLineStart)}`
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
