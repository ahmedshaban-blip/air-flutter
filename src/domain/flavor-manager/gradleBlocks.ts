import { blockStackAt, findBraceBlock, findKeywordBlock, maskGradleNoise } from '../gradle-script'

const RESERVED_FLAVOR_NAMES = new Set(['release', 'debug', 'profile', 'main', 'test', 'androidtest'])
const FLAVOR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/

export interface GradleEditResult {
  content: string
  addedFlavors: string[]
}

export function validateFlavorNames(names: string[]): string[] {
  const cleaned: string[] = []
  for (const raw of names) {
    const name = (raw ?? '').trim()
    if (!FLAVOR_NAME_PATTERN.test(name)) {
      throw new Error(`"${raw}" is not a valid Gradle flavor name: use letters, digits and underscores, starting with a letter.`)
    }
    if (RESERVED_FLAVOR_NAMES.has(name.toLowerCase())) {
      throw new Error(`"${name}" is an Android build type, not a flavor. Pick another name.`)
    }
    if (!cleaned.includes(name)) cleaned.push(name)
  }
  if (cleaned.length === 0) {
    throw new Error('Pick at least one flavor name to add.')
  }
  return cleaned
}

function flavorBlockLines(name: string, isKts: boolean, indent: string): string[] {
  const inner = `${indent}    `
  const deeper = `${inner}    `
  const suffix = name === 'prod' ? [] : [isKts ? `${deeper}applicationIdSuffix = ".${name}"` : `${deeper}applicationIdSuffix ".${name}"`]
  const resValue = isKts
    ? `${deeper}resValue("string", "app_name", "App (${name})")`
    : `${deeper}resValue "string", "app_name", "App (${name})"`

  if (isKts) {
    return [`${inner}create("${name}") {`, `${deeper}dimension = "default"`, ...suffix, resValue, `${inner}}`]
  }
  return [`${inner}${name} {`, `${deeper}dimension "default"`, ...suffix, resValue, `${inner}}`]
}

export function buildFlavorSnippet(names: string[], isKts: boolean, indent: string, includeDimensions: boolean): string {
  const lines: string[] = []
  if (includeDimensions) {
    lines.push(`${indent}${isKts ? 'flavorDimensions += "default"' : 'flavorDimensions "default"'}`)
  }
  lines.push(`${indent}productFlavors {`)
  for (const name of names) lines.push(...flavorBlockLines(name, isKts, indent))
  lines.push(`${indent}}`)
  return `${lines.join('\n')}\n`
}

/**
 * Inserts the flavor block before the closing brace of `android { }`.
 *
 * The brace is found by matching braces from `android {` on masked text, so a
 * trailing `dependencies { }` block (the standard Flutter template ends with
 * one) no longer swallows the flavors.
 */
export function insertFlavorBlock(content: string, names: string[], isKts: boolean): GradleEditResult {
  const masked = maskGradleNoise(content)
  const android = findKeywordBlock(masked, 'android')
  if (!android) {
    throw new Error('Could not find the android { } block in the Gradle file, so no flavors were written.')
  }

  const lineStart = content.lastIndexOf('\n', android.closeIndex) + 1
  const beforeBrace = content.slice(lineStart, android.closeIndex)
  const closingBraceOnOwnLine = /^[ \t]*$/.test(beforeBrace)
  const closingIndent = closingBraceOnOwnLine ? beforeBrace : ''
  const indent = `${closingIndent}    `
  const includeDimensions = !/flavorDimensions/.test(masked.slice(android.openIndex, android.closeIndex))
  const snippet = buildFlavorSnippet(names, isKts, indent, includeDimensions)

  if (closingBraceOnOwnLine) {
    return {
      content: `${content.slice(0, lineStart)}${snippet}${content.slice(lineStart)}`,
      addedFlavors: names
    }
  }
  return {
    content: `${content.slice(0, android.closeIndex)}\n${snippet}${content.slice(android.closeIndex)}`,
    addedFlavors: names
  }
}

/** The blocks that enclose the first `productFlavors { }`, or null when absent. */
export function flavorBlockStack(content: string): string[] | null {
  const masked = maskGradleNoise(content)
  const match = /(^|[^A-Za-z0-9_.$])productFlavors\s*\{/.exec(masked)
  if (!match) return null
  const openIndex = masked.indexOf('{', match.index)
  if (openIndex === -1) return null
  if (!findBraceBlock(masked, openIndex)) return null
  return blockStackAt(masked, match.index)
}

/** True when productFlavors sits inside `android { }` and not inside another block such as dependencies. */
export function isFlavorBlockInsideAndroid(content: string): boolean {
  const stack = flavorBlockStack(content)
  if (!stack) return false
  return stack.includes('android') && !stack.includes('dependencies')
}
