import * as fs from 'fs'
import * as path from 'path'
import { scanGradleFlavors } from './flavorDetection'
import { resolveAppGradleFile } from '../gradle-script'

export interface FlavorInfo {
  name: string
  entrypoint?: string
}

export interface FlavorDetectionResult {
  hasFlavors: boolean
  flavors: FlavorInfo[]
  gradlePath?: string
  /** True when the flavors are built in a loop, so no names can be read statically. */
  dynamic?: boolean
  error?: string
}

function resolveEntrypoint(libDir: string, name: string): string | undefined {
  for (const candidate of [`main_${name}.dart`, `main-${name}.dart`, `${name}.dart`]) {
    if (fs.existsSync(path.join(libDir, candidate))) return `lib/${candidate}`
  }
  if (fs.existsSync(path.join(libDir, 'main.dart'))) return 'lib/main.dart'
  return undefined
}

export async function detectFlavors(projectPath: string): Promise<FlavorDetectionResult> {
  if (!projectPath || !fs.existsSync(projectPath)) {
    return { hasFlavors: false, flavors: [], error: 'Project path does not exist.' }
  }

  if (!fs.existsSync(path.join(projectPath, 'pubspec.yaml'))) {
    return { hasFlavors: false, flavors: [], error: 'Not a Flutter project (pubspec.yaml missing).' }
  }

  const gradle = resolveAppGradleFile(projectPath)
  if (!gradle) {
    return { hasFlavors: false, flavors: [], error: 'No android/app/build.gradle found.' }
  }

  const content = await fs.promises.readFile(gradle.gradlePath, 'utf8')
  const scan = scanGradleFlavors(content)
  const libDir = path.join(projectPath, 'lib')
  const flavors = scan.names.map(name => ({ name, entrypoint: resolveEntrypoint(libDir, name) }))

  return {
    hasFlavors: flavors.length > 0 || scan.dynamic,
    flavors,
    gradlePath: gradle.gradlePath,
    dynamic: scan.dynamic || undefined,
    error:
      scan.dynamic && flavors.length === 0
        ? 'productFlavors builds its flavors in a loop, so their names cannot be listed here. Run or build them by name.'
        : undefined
  }
}
