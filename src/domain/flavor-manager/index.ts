import { spawn } from 'child_process'
import * as fs from 'fs'
import { detectFlavors } from './detect'
import { createFlavorEntrypoints, SkippedEntrypoint } from './entrypoints'
import { insertFlavorBlock, isFlavorBlockInsideAndroid, validateFlavorNames } from './gradleBlocks'
import { resolveAppGradleFile } from '../gradle-script'
import { scanGradleFlavors } from './flavorDetection'
import { buildFlavorArgs } from './commands'

export { detectFlavors }
export type { FlavorDetectionResult, FlavorInfo } from './detect'
export { buildFlavorArgs, buildFlavorCommand, quoteShellArg, validateEntrypoint, validateFlavorName } from './commands'
export { formatBatchSummary, runBatchFlavors } from './batch'
export type { FlavorBatchResult } from './batch'

export interface FlavorSetupResult {
  gradleModified: boolean
  alreadyConfigured: boolean
  gradlePath?: string
  addedFlavors: string[]
  createdFiles: string[]
  skippedEntrypoints: SkippedEntrypoint[]
  warnings: string[]
}

export class FlavorManager {
  /** Reads the flavors configured in the project's app Gradle script. */
  public static detectFlavors = detectFlavors

  /**
   * Adds a productFlavors block to `android { }` and writes the matching
   * entrypoints. Reports what actually changed; nothing is written when the
   * project already configures flavors.
   */
  public static async setupFlavors(
    projectPath: string,
    flavorNames: string[] = ['dev', 'staging', 'prod']
  ): Promise<FlavorSetupResult> {
    const names = validateFlavorNames(flavorNames)
    const gradle = resolveAppGradleFile(projectPath)
    if (!gradle) {
      throw new Error('android/app/build.gradle not found in the selected project.')
    }

    const original = await fs.promises.readFile(gradle.gradlePath, 'utf8')
    const scan = scanGradleFlavors(original)
    const result: FlavorSetupResult = {
      gradleModified: false,
      alreadyConfigured: scan.configured,
      gradlePath: gradle.gradlePath,
      addedFlavors: [],
      createdFiles: [],
      skippedEntrypoints: [],
      warnings: []
    }

    if (scan.configured) {
      const missing = names.filter(name => !scan.names.includes(name))
      result.warnings.push(
        scan.dynamic
          ? 'productFlavors builds its flavors in a loop, so the Gradle file was left untouched.'
          : `productFlavors is already configured${missing.length > 0 ? ` (it does not define ${missing.join(', ')})` : ''}; the Gradle file was left untouched.`
      )
    } else {
      const edit = insertFlavorBlock(original, names, gradle.isKts)
      await fs.promises.writeFile(gradle.gradlePath, edit.content, 'utf8')
      const written = await fs.promises.readFile(gradle.gradlePath, 'utf8')
      const landed = isFlavorBlockInsideAndroid(written) && names.every(name => scanGradleFlavors(written).names.includes(name))

      if (!landed) {
        await fs.promises.writeFile(gradle.gradlePath, original, 'utf8')
        throw new Error('The flavors block did not land inside the android { } block, so the Gradle file was restored to its previous content.')
      }

      result.gradleModified = true
      result.addedFlavors = edit.addedFlavors
    }

    const entrypoints = await createFlavorEntrypoints(projectPath, names)
    result.createdFiles = entrypoints.createdFiles
    result.skippedEntrypoints = entrypoints.skipped
    result.warnings.push(...entrypoints.warnings)
    return result
  }

  /** Builds one flavor APK and resolves with its output. */
  public static runBuildFlavor(
    projectPath: string,
    flavor: string,
    targetFile: string | undefined,
    mode: 'release' | 'debug' = 'release'
  ): Promise<{ code: number; stdout: string }> {
    return new Promise((resolve, reject) => {
      let args: string[]
      try {
        args = [...buildFlavorArgs('buildApk', flavor, targetFile), `--${mode}`]
      } catch (error) {
        reject(error)
        return
      }

      const executable = process.platform === 'win32' ? 'flutter.bat' : 'flutter'
      const proc = spawn(executable, args, { cwd: projectPath, windowsHide: true })

      let output = ''
      proc.stdout.on('data', data => {
        output += data.toString()
      })
      proc.stderr.on('data', data => {
        output += data.toString()
      })

      proc.on('error', error => {
        reject(new Error(`Failed to start Flutter build: ${error.message}`))
      })

      proc.on('close', code => {
        if (code === 0) resolve({ code: code ?? 0, stdout: output })
        else reject(new Error(output || `Build failed with exit code ${code}`))
      })
    })
  }
}
