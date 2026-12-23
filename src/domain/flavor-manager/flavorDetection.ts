import { findBraceBlock, maskGradleNoise } from '../gradle-script'

const NON_FLAVOR_IDENTIFIERS = new Set([
  'create',
  'register',
  'dimension',
  'productFlavors',
  'flavorDimensions',
  'resValue',
  'manifestPlaceholders',
  'buildTypes',
  'signingConfigs',
  'defaultConfig',
  'sourceSets',
  'dependencies',
  'android',
  'proguardFiles',
  'initWith',
  // Groovy / Kotlin DSL constructs that look like a named block but are not flavors.
  'each',
  'forEach',
  'with',
  'apply',
  'configureEach',
  'named',
  'getByName',
  'all'
])

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]*$/

export interface GradleFlavorScan {
  configured: boolean
  names: string[]
  /** True when the block builds flavors in a loop, so the names cannot be read statically. */
  dynamic: boolean
}

function addName(names: Set<string>, raw: string | undefined): void {
  const name = (raw ?? '').trim()
  if (!IDENTIFIER.test(name)) return
  if (NON_FLAVOR_IDENTIFIERS.has(name)) return
  names.add(name)
}

/**
 * Reads the flavors out of `productFlavors { }`.
 *
 * Structure comes from the masked script (comments and strings blanked) so a
 * commented-out block is not "configured", and names come from the
 * comment-free script so quoted Groovy names like `"dev" {` still register.
 */
export function scanGradleFlavors(content: string): GradleFlavorScan {
  const masked = maskGradleNoise(content)
  const header = /(^|[^A-Za-z0-9_.$])productFlavors\s*\{/.exec(masked)
  if (!header) return { configured: false, names: [], dynamic: false }

  const openIndex = masked.indexOf('{', header.index)
  const block = openIndex === -1 ? null : findBraceBlock(masked, openIndex)
  if (!block) return { configured: false, names: [], dynamic: false }

  const structure = masked.slice(block.openIndex + 1, block.closeIndex)
  const withStrings = maskGradleNoise(content, false).slice(block.openIndex + 1, block.closeIndex)

  const names = new Set<string>()
  for (const match of withStrings.matchAll(/(?:create|register)\s*\(\s*["']([^"']+)["']\s*\)/g)) addName(names, match[1])
  for (const match of withStrings.matchAll(/["']([^"']+)["']\s*\{/g)) addName(names, match[1])
  for (const match of structure.matchAll(/([A-Za-z_$][A-Za-z0-9_$]*)\s*\{/g)) addName(names, match[1])

  const dynamic =
    /(?:create|register)\s*\(\s*[A-Za-z_$]/.test(withStrings) || /\beach\b|\bforEach\b|\bfor\s*\(/.test(structure)

  return { configured: true, names: [...names], dynamic }
}
