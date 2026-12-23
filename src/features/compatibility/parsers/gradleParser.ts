import * as fs from 'fs'
import * as path from 'path'
import { ParsedGradleInfo, ParsedJavaConfig, TextRange } from '../models/types'

interface CatalogVersion {
  value: string
  filePath: string
  range: TextRange
}

interface CatalogPlugin {
  versionRef?: string
  version?: string
  range?: TextRange
}

interface VersionCatalog {
  filePath: string
  versions: Map<string, CatalogVersion>
  plugins: Map<string, CatalogPlugin>
}

/**
 * Blanks out comments while keeping every character offset where it was.
 *
 * A `classpath` line inside a `/* ... *\/` block is then not read as a version,
 * and the range of a real one still points at the same characters in the file.
 */
export function maskComments(content: string): string[] {
  let out = ''
  let i = 0
  let inBlock = false

  while (i < content.length) {
    const ch = content[i]
    const next = content[i + 1]

    if (inBlock) {
      if (ch === '*' && next === '/') {
        out += '  '
        i += 2
        inBlock = false
        continue
      }
      out += ch === '\n' ? '\n' : ' '
      i += 1
      continue
    }

    if (ch === '/' && next === '*') {
      out += '  '
      i += 2
      inBlock = true
      continue
    }

    if (ch === '/' && next === '/') {
      while (i < content.length && content[i] !== '\n') {
        out += ' '
        i += 1
      }
      continue
    }

    if (ch === '"' || ch === "'") {
      const quote = ch
      out += ch
      i += 1
      while (i < content.length && content[i] !== quote && content[i] !== '\n') {
        out += content[i]
        i += 1
      }
      if (i < content.length && content[i] === quote) {
        out += quote
        i += 1
      }
      continue
    }

    out += ch
    i += 1
  }

  return out.split('\n')
}

function rangeFor(line: number, lineText: string, value: string): TextRange {
  const startChar = lineText.indexOf(value)
  return {
    startLine: line,
    startChar: startChar !== -1 ? startChar : 0,
    endLine: line,
    endChar: startChar !== -1 ? startChar + value.length : lineText.length
  }
}

export class GradleParser {
  /**
   * Parses Gradle wrapper properties, project build scripts and, when the
   * project uses one, the version catalog that holds the real versions.
   */
  public static async parse(projectPath: string): Promise<ParsedGradleInfo> {
    const result: ParsedGradleInfo = {
      isKotlinDsl: false,
      androidDirPresent: false
    }

    // 1. Parse gradle-wrapper.properties
    const wrapperPath = path.join(projectPath, 'android', 'gradle', 'wrapper', 'gradle-wrapper.properties')
    if (fs.existsSync(wrapperPath)) {
      result.wrapperPath = wrapperPath
      const content = await fs.promises.readFile(wrapperPath, 'utf8')
      const lines = content.split(/\r?\n/)

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        // Example: distributionUrl=https\://services.gradle.org/distributions/gradle-8.7-all.zip
        const match = line.match(/gradle-([0-9]+\.[0-9]+(?:\.[0-9]+)?)-(?:all|bin)\.zip/)
        if (match && match[1]) {
          result.gradleVersion = match[1]
          result.gradleRange = rangeFor(i, line, match[1])
          break
        }
      }
    }

    // 2. Parse build.gradle / settings.gradle (Groovy & Kotlin DSL) and the catalog
    const androidDir = path.join(projectPath, 'android')
    if (fs.existsSync(androidDir)) {
      result.androidDirPresent = true
      const catalog = await this.readVersionCatalog(projectPath, androidDir)
      if (catalog) {
        result.versionCatalogPath = catalog.filePath
      }
      await this.parseBuildScripts(androidDir, result, catalog)
      await this.parseAppBuildGradle(androidDir, result)
    }

    return result
  }

  /**
   * Reads gradle/libs.versions.toml (or a root gradle/libs.versions.toml).
   *
   * Gradle 8 projects routinely keep AGP and Kotlin only here, with the build
   * scripts saying `alias(libs.plugins.android.application)`.
   */
  private static async readVersionCatalog(projectPath: string, androidDir: string): Promise<VersionCatalog | undefined> {
    const candidates = [
      path.join(androidDir, 'gradle', 'libs.versions.toml'),
      path.join(projectPath, 'gradle', 'libs.versions.toml')
    ]
    const filePath = candidates.find(candidate => fs.existsSync(candidate))
    if (!filePath) return undefined

    const content = await fs.promises.readFile(filePath, 'utf8')
    const lines = content.split(/\r?\n/)
    const versions = new Map<string, CatalogVersion>()
    const plugins = new Map<string, CatalogPlugin>()
    let section = ''

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i]
      const line = raw.replace(/(^|\s)#.*$/, '')
      const header = line.match(/^\s*\[([A-Za-z0-9_.-]+)\]\s*$/)
      if (header) {
        section = header[1]
        continue
      }
      const entry = line.match(/^\s*([A-Za-z0-9_.-]+)\s*=\s*(.+?)\s*$/)
      if (!entry) continue

      const key = entry[1]
      const value = entry[2]

      if (section === 'versions') {
        const literal = value.match(/^["']([^"']+)["']/)
        if (literal) {
          versions.set(key, { value: literal[1], filePath, range: rangeFor(i, raw, literal[1]) })
        }
        continue
      }

      if (section === 'plugins') {
        const ref = value.match(/version\.ref\s*=\s*["']([^"']+)["']/)
        const inline = value.match(/version\s*=\s*["']([^"']+)["']/)
        plugins.set(key, {
          versionRef: ref ? ref[1] : undefined,
          version: !ref && inline ? inline[1] : undefined,
          range: !ref && inline ? rangeFor(i, raw, inline[1]) : undefined
        })
      }
    }

    return { filePath, versions, plugins }
  }

  private static catalogVersionForPlugin(
    catalog: VersionCatalog | undefined,
    alias: string
  ): CatalogVersion | undefined {
    if (!catalog) return undefined
    const plugin = catalog.plugins.get(alias)
    if (plugin?.versionRef) return catalog.versions.get(plugin.versionRef)
    if (plugin?.version && plugin.range) {
      return { value: plugin.version, filePath: catalog.filePath, range: plugin.range }
    }
    return undefined
  }

  private static async parseBuildScripts(
    androidDir: string,
    result: ParsedGradleInfo,
    catalog: VersionCatalog | undefined
  ): Promise<void> {
    // Candidates to search for AGP & Kotlin
    const candidateFiles = [
      'settings.gradle',
      'settings.gradle.kts',
      'build.gradle',
      'build.gradle.kts'
    ]

    for (const filename of candidateFiles) {
      const filePath = path.join(androidDir, filename)
      if (!fs.existsSync(filePath)) {
        continue
      }

      if (filename.endsWith('.kts')) {
        result.isKotlinDsl = true
      }

      const content = await fs.promises.readFile(filePath, 'utf8')
      const codeLines = maskComments(content)

      for (let i = 0; i < codeLines.length; i++) {
        const line = codeLines[i]

        if (/org\.jetbrains\.kotlin|libs\.plugins\.kotlin/.test(line)) {
          result.kotlinDeclared = true
        }

        // --- Check AGP in plugins block ---
        // e.g. id "com.android.application" version "8.5.2" apply false
        // or id("com.android.application") version "8.5.2"
        if (!result.agpVersion) {
          const agpPluginMatch = line.match(/id\s*\(?['"]com\.android\.(?:application|library)['"]\)?\s+version\s+['"]([0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?)/)
          if (agpPluginMatch && agpPluginMatch[1]) {
            this.setAgp(result, agpPluginMatch[1], filePath, rangeFor(i, line, agpPluginMatch[1]), 'plugins-block')
          }
        }

        // --- Check AGP through a version catalog alias ---
        // e.g. alias(libs.plugins.android.application)
        if (!result.agpVersion) {
          const aliasMatch = line.match(/alias\s*\(\s*libs\.plugins\.([A-Za-z0-9_.]+)\s*\)/)
          if (aliasMatch && /^android[.\-]/.test(aliasMatch[1])) {
            const alias = aliasMatch[1].replace(/\./g, '-')
            const resolved = this.catalogVersionForPlugin(catalog, alias)
            if (resolved) {
              this.setAgp(result, resolved.value, resolved.filePath, resolved.range, 'version-catalog')
            }
          }
        }

        // --- Check AGP through a catalog version reference ---
        // e.g. id("com.android.application") version libs.versions.agp
        if (!result.agpVersion) {
          const refMatch = line.match(/id\s*\(?['"]com\.android\.(?:application|library)['"]\)?\s+version\s*\(?\s*libs\.versions\.([A-Za-z0-9_.]+)/)
          if (refMatch && catalog) {
            const resolved = catalog.versions.get(refMatch[1])
            if (resolved) {
              this.setAgp(result, resolved.value, resolved.filePath, resolved.range, 'version-catalog')
            }
          }
        }

        // --- Check AGP in buildscript classpath ---
        // e.g. classpath 'com.android.tools.build:gradle:8.5.2'
        if (!result.agpVersion) {
          const agpClasspathMatch = line.match(/classpath\s*\(?['"]com\.android\.tools\.build:gradle:([0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?)/)
          if (agpClasspathMatch && agpClasspathMatch[1]) {
            this.setAgp(result, agpClasspathMatch[1], filePath, rangeFor(i, line, agpClasspathMatch[1]), 'buildscript-classpath')
          }
        }

        // --- Check Kotlin in plugins block ---
        // e.g. id "org.jetbrains.kotlin.android" version "1.9.24" apply false
        if (!result.kotlinVersion) {
          const kotlinPluginMatch = line.match(/id\s*\(?['"]org\.jetbrains\.kotlin\.android['"]\)?\s+version\s+['"]([0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?)/)
          if (kotlinPluginMatch && kotlinPluginMatch[1]) {
            result.kotlinVersion = kotlinPluginMatch[1]
            result.kotlinRange = rangeFor(i, line, kotlinPluginMatch[1])
            result.kotlinFilePath = filePath
          }
        }

        // --- Check Kotlin through a version catalog alias ---
        if (!result.kotlinVersion) {
          const aliasMatch = line.match(/alias\s*\(\s*libs\.plugins\.([A-Za-z0-9_.]+)\s*\)/)
          if (aliasMatch && /^kotlin[.\-]/.test(aliasMatch[1])) {
            const alias = aliasMatch[1].replace(/\./g, '-')
            const resolved = this.catalogVersionForPlugin(catalog, alias)
            if (resolved) {
              result.kotlinVersion = resolved.value
              result.kotlinRange = resolved.range
              result.kotlinFilePath = resolved.filePath
            }
          }
        }

        // --- Check Kotlin in ext.kotlin_version ---
        // e.g. ext.kotlin_version = '1.9.24'
        if (!result.kotlinVersion) {
          const kotlinExtMatch = line.match(/ext\.kotlin_version\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)/)
          if (kotlinExtMatch && kotlinExtMatch[1]) {
            result.kotlinVersion = kotlinExtMatch[1]
            result.kotlinRange = rangeFor(i, line, kotlinExtMatch[1])
            result.kotlinFilePath = filePath
          }
        }
      }
    }
  }

  private static setAgp(
    result: ParsedGradleInfo,
    version: string,
    filePath: string,
    range: TextRange,
    source: NonNullable<ParsedGradleInfo['agpSource']>
  ): void {
    result.agpVersion = version
    result.buildGradlePath = filePath
    result.agpRange = range
    result.agpSource = source
  }

  private static async parseAppBuildGradle(androidDir: string, result: ParsedGradleInfo): Promise<void> {
    const candidates = [
      path.join(androidDir, 'app', 'build.gradle'),
      path.join(androidDir, 'app', 'build.gradle.kts')
    ]

    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue

      const content = await fs.promises.readFile(filePath, 'utf8')
      const codeLines = maskComments(content)
      const javaConfig: ParsedJavaConfig = {
        appBuildGradlePath: filePath
      }

      for (let i = 0; i < codeLines.length; i++) {
        const line = codeLines[i]

        const sourceMatch = line.match(/sourceCompatibility(?:\s*=\s*|\s+)(JavaVersion\.VERSION_[0-9_]+)/)
        if (sourceMatch && sourceMatch[1]) {
          javaConfig.sourceCompatibility = sourceMatch[1]
          javaConfig.sourceCompatibilityRange = rangeFor(i, line, sourceMatch[1])
        }

        const targetMatch = line.match(/targetCompatibility(?:\s*=\s*|\s+)(JavaVersion\.VERSION_[0-9_]+)/)
        if (targetMatch && targetMatch[1]) {
          javaConfig.targetCompatibility = targetMatch[1]
          javaConfig.targetCompatibilityRange = rangeFor(i, line, targetMatch[1])
        }

        const jvmMatch = line.match(/jvmTarget\s*=\s*['"]([0-9.]+)['"]/)
        if (jvmMatch && jvmMatch[1]) {
          javaConfig.jvmTarget = jvmMatch[1]
          javaConfig.jvmTargetRange = rangeFor(i, line, jvmMatch[1])
        }
      }

      if (javaConfig.sourceCompatibility || javaConfig.targetCompatibility || javaConfig.jvmTarget) {
        result.javaConfig = javaConfig
        break
      }
    }
  }
}
