/**
 * Shared readers for Gradle build scripts.
 *
 * Every helper works on a masked copy of the script: comments, and optionally
 * string literals, are blanked out while the byte layout is kept, so an index
 * found in the masked text points at the same character in the real file.
 *
 * That is what lets a writer find the `android { }` block without being fooled
 * by a brace inside a comment or a string, and without trusting
 * `lastIndexOf('}')` to mean "end of android".
 */

import * as fs from 'fs'
import * as path from 'path'

export interface Block {
  openIndex: number
  closeIndex: number
}

export interface GradleFile {
  gradlePath: string
  isKts: boolean
}

const OPEN_BRACE = 123
const CLOSE_BRACE = 125

/** The app module's Gradle script: Groovy when both exist, matching Flutter's own precedence. */
export function resolveAppGradleFile(projectPath: string): GradleFile | null {
  const groovyGradle = path.join(projectPath, 'android', 'app', 'build.gradle')
  const ktsGradle = path.join(projectPath, 'android', 'app', 'build.gradle.kts')

  if (fs.existsSync(groovyGradle)) return { gradlePath: groovyGradle, isKts: false }
  if (fs.existsSync(ktsGradle)) return { gradlePath: ktsGradle, isKts: true }
  return null
}

export function maskGradleNoise(source: string, blankStrings = true): string {
  const out = source.split('')
  const blank = (from: number, to: number): void => {
    for (let index = from; index < to && index < out.length; index++) {
      if (out[index] !== '\n' && out[index] !== '\r') out[index] = ' '
    }
  }

  let index = 0
  while (index < source.length) {
    const char = source[index]
    const next = source[index + 1]

    if (char === '/' && next === '/') {
      const lineEnd = source.indexOf('\n', index)
      const stop = lineEnd === -1 ? source.length : lineEnd
      blank(index, stop)
      index = stop
      continue
    }

    if (char === '/' && next === '*') {
      const blockEnd = source.indexOf('*/', index + 2)
      const stop = blockEnd === -1 ? source.length : blockEnd + 2
      blank(index, stop)
      index = stop
      continue
    }

    if (blankStrings && (char === '"' || char === "'")) {
      const quote = char
      let cursor = index + 1
      while (cursor < source.length && source[cursor] !== '\n') {
        if (source[cursor] === '\\') {
          cursor += 2
          continue
        }
        if (source[cursor] === quote) break
        cursor++
      }
      blank(index + 1, cursor)
      index = cursor + 1
      continue
    }

    index++
  }

  return out.join('')
}

export function findBraceBlock(masked: string, openIndex: number): Block | null {
  if (masked.charCodeAt(openIndex) !== OPEN_BRACE) return null
  let depth = 0
  for (let index = openIndex; index < masked.length; index++) {
    const code = masked.charCodeAt(index)
    if (code === OPEN_BRACE) depth++
    else if (code === CLOSE_BRACE) {
      depth--
      if (depth === 0) return { openIndex, closeIndex: index }
    }
  }
  return null
}

/** The first `keyword {` block in the masked script, brace-matched. */
export function findKeywordBlock(masked: string, keyword: string, from = 0): Block | null {
  const pattern = new RegExp(`(^|[^A-Za-z0-9_.$])${keyword}\\s*\\{`, 'g')
  pattern.lastIndex = from
  const match = pattern.exec(masked)
  if (!match) return null
  const openIndex = masked.indexOf('{', match.index)
  if (openIndex === -1) return null
  return findBraceBlock(masked, openIndex)
}

/**
 * Names of the blocks that enclose `index`, outermost first.
 * A bare `{` with no identifier before it is recorded as an empty name.
 */
export function blockStackAt(masked: string, index: number): string[] {
  const stack: string[] = []
  const pattern = /([A-Za-z_$][A-Za-z0-9_$]*)\s*\{|\{|\}/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(masked)) !== null) {
    if (match.index >= index) break
    if (match[0] === '}') stack.pop()
    else stack.push(match[1] ?? '')
  }
  return stack
}

/** True when `keyword` appears as code (not in a comment or a string). */
export function mentionsInCode(masked: string, keyword: string): boolean {
  return new RegExp(`(^|[^A-Za-z0-9_.$])${keyword}([^A-Za-z0-9_$]|$)`).test(masked)
}
