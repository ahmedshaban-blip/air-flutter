import * as fs from 'fs'
import * as path from 'path'

export interface SigningWiringOptions {
  projectPath: string
  fileName: string
  alias: string
  storePassword: string
  keyPassword: string
}

export interface SigningWiringResult {
  written: string[]
  skipped: { path: string; reason: string }[]
  blocked?: string
}

/**
 * Wires a keystore into the project the way a release build reads it:
 * the .gitignore entry first (so the secrets file is never trackable), then
 * android/key.properties, then the signingConfigs block in the app build
 * script. It never replaces a signingConfigs block the author already wrote.
 */
export class SigningWiring {
  private static readonly GITIGNORE_LINES = [
    'android/key.properties',
    'android/app/*.jks',
    'android/app/*.keystore'
  ]

  public static plan(projectPath: string): {
    gitignore: string
    keyProperties: string
    gradle?: string
    blocked?: string
  } {
    const gradle = SigningWiring.findGradle(projectPath)
    if (!gradle) {
      return { gitignore: '', keyProperties: '', blocked: 'No android/app/build.gradle(.kts) in this project.' }
    }
    const content = fs.readFileSync(gradle.absolute, 'utf8')
    if (/(^|\n)\s*signingConfigs\s*\{/.test(content)) {
      return {
        gitignore: '',
        keyProperties: '',
        blocked: `${gradle.relative} already has a signingConfigs block. Left untouched.`
      }
    }
    return { gitignore: '.gitignore', keyProperties: 'android/key.properties', gradle: gradle.relative }
  }

  public static async apply(options: SigningWiringOptions): Promise<SigningWiringResult> {
    const result: SigningWiringResult = { written: [], skipped: [] }
    const planned = SigningWiring.plan(options.projectPath)
    if (planned.blocked) {
      result.blocked = planned.blocked
      return result
    }

    // 1. The ignore entry goes in before the secrets file exists.
    const gitignorePath = path.join(options.projectPath, '.gitignore')
    const existing = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : ''
    const missing = SigningWiring.GITIGNORE_LINES.filter(line => !new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(existing))
    if (missing.length) {
      const prefix = existing && !existing.endsWith('\n') ? '\n' : ''
      const header = existing.includes('key.properties') ? '' : '\n# Android signing (added by Air Flutter)\n'
      fs.writeFileSync(gitignorePath, `${existing}${prefix}${header}${missing.join('\n')}\n`, 'utf8')
      result.written.push('.gitignore')
    } else {
      result.skipped.push({ path: '.gitignore', reason: 'entries already present' })
    }

    // 2. key.properties, only when there is none to clobber.
    const keyPropertiesPath = path.join(options.projectPath, 'android', 'key.properties')
    if (fs.existsSync(keyPropertiesPath)) {
      result.skipped.push({ path: 'android/key.properties', reason: 'already exists' })
    } else {
      const body = [
        `storePassword=${options.storePassword}`,
        `keyPassword=${options.keyPassword}`,
        `keyAlias=${options.alias}`,
        `storeFile=${options.fileName}`,
        ''
      ].join('\n')
      await fs.promises.mkdir(path.dirname(keyPropertiesPath), { recursive: true })
      fs.writeFileSync(keyPropertiesPath, body, 'utf8')
      result.written.push('android/key.properties')
    }

    // 3. The build script: loading block, signingConfigs, and the release type.
    const gradle = SigningWiring.findGradle(options.projectPath)
    if (!gradle) {
      result.blocked = 'No android/app/build.gradle(.kts) in this project.'
      return result
    }
    const before = fs.readFileSync(gradle.absolute, 'utf8')
    const after = gradle.kotlin
      ? SigningWiring.patchKotlin(before)
      : SigningWiring.patchGroovy(before)
    if (after === before) {
      result.skipped.push({ path: gradle.relative, reason: 'no insertion point found' })
    } else {
      fs.writeFileSync(gradle.absolute, after, 'utf8')
      result.written.push(gradle.relative)
    }
    return result
  }

  public static findGradle(projectPath: string): { absolute: string; relative: string; kotlin: boolean } | undefined {
    for (const relative of ['android/app/build.gradle.kts', 'android/app/build.gradle']) {
      const absolute = path.join(projectPath, relative)
      if (fs.existsSync(absolute)) {
        return { absolute, relative, kotlin: relative.endsWith('.kts') }
      }
    }
    return undefined
  }

  public static patchKotlin(content: string): string {
    let next = content
    if (!/val keystoreProperties\s*=\s*Properties\(\)/.test(next)) {
      const loader = [
        'import java.util.Properties',
        '',
        'val keystoreProperties = Properties()',
        'val keystorePropertiesFile = rootProject.file("key.properties")',
        'if (keystorePropertiesFile.exists()) {',
        '    keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }',
        '}',
        ''
      ].join('\n')
      const androidAt = next.search(/^android\s*\{/m)
      if (androidAt < 0) return content
      next = `${next.slice(0, androidAt)}${loader}${next.slice(androidAt)}`
    }
    if (!/(^|\n)\s*signingConfigs\s*\{/.test(next)) {
      const androidAt = next.search(/^android\s*\{/m)
      const open = next.indexOf('{', androidAt)
      if (open < 0) return content
      const block = [
        '',
        '    signingConfigs {',
        '        create("release") {',
        '            keyAlias = keystoreProperties["keyAlias"] as String',
        '            keyPassword = keystoreProperties["keyPassword"] as String',
        '            storeFile = file(keystoreProperties["storeFile"] as String)',
        '            storePassword = keystoreProperties["storePassword"] as String',
        '        }',
        '    }'
      ].join('\n')
      next = `${next.slice(0, open + 1)}${block}${next.slice(open + 1)}`
    }
    // The Flutter template signs release with the debug key; point it at ours.
    next = next.replace(/signingConfig\s*=\s*signingConfigs\.getByName\("debug"\)/, 'signingConfig = signingConfigs.getByName("release")')
    return next
  }

  public static patchGroovy(content: string): string {
    let next = content
    if (!/def keystoreProperties\s*=\s*new Properties\(\)/.test(next)) {
      const loader = [
        "def keystoreProperties = new Properties()",
        "def keystorePropertiesFile = rootProject.file('key.properties')",
        'if (keystorePropertiesFile.exists()) {',
        '    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))',
        '}',
        ''
      ].join('\n')
      const androidAt = next.search(/^android\s*\{/m)
      if (androidAt < 0) return content
      next = `${next.slice(0, androidAt)}${loader}${next.slice(androidAt)}`
    }
    if (!/(^|\n)\s*signingConfigs\s*\{/.test(next)) {
      const androidAt = next.search(/^android\s*\{/m)
      const open = next.indexOf('{', androidAt)
      if (open < 0) return content
      const block = [
        '',
        '    signingConfigs {',
        '        release {',
        "            keyAlias keystoreProperties['keyAlias']",
        "            keyPassword keystoreProperties['keyPassword']",
        "            storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null",
        "            storePassword keystoreProperties['storePassword']",
        '        }',
        '    }'
      ].join('\n')
      next = `${next.slice(0, open + 1)}${block}${next.slice(open + 1)}`
    }
    next = next.replace(/signingConfig\s+signingConfigs\.debug/, 'signingConfig signingConfigs.release')
    return next
  }
}
