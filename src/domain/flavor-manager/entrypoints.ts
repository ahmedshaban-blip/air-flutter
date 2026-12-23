import * as fs from 'fs'
import * as path from 'path'

export interface SkippedEntrypoint {
  flavor: string
  reason: string
}

export interface EntrypointPlan {
  createdFiles: string[]
  skipped: SkippedEntrypoint[]
  warnings: string[]
}

function delegatingEntrypoint(flavor: string): string {
  return `import 'main.dart' as app;

/// Entrypoint for ${flavor.toUpperCase()} flavor
void main() {
  // Add ${flavor} environment configurations here (e.g. Base URL, API Keys)
  app.main();
}
`
}

/**
 * A standalone entrypoint for a project that has no lib/main.dart yet.
 * It must not import a file that is not there: that entrypoint would be the
 * first thing a `flutter run --flavor` build failed on.
 */
function standaloneEntrypoint(flavor: string): string {
  return `import 'package:flutter/material.dart';

/// Entrypoint for ${flavor.toUpperCase()} flavor.
///
/// lib/main.dart did not exist when this file was generated, so it does not
/// import it. Move your app here, or replace the body with your own runApp.
void main() {
  runApp(const MaterialApp(home: Scaffold(body: Center(child: Text('${flavor}')))));
}
`
}

/**
 * Creates `lib/main_<flavor>.dart` for each flavor.
 *
 * When lib/main.dart exists the entrypoint delegates to it. When it does not,
 * the entrypoint is written standalone and the caller is told, so the generated
 * code still compiles.
 */
export async function createFlavorEntrypoints(projectPath: string, flavorNames: string[]): Promise<EntrypointPlan> {
  const libDir = path.join(projectPath, 'lib')
  const hasMainDart = fs.existsSync(path.join(libDir, 'main.dart'))
  const createdFiles: string[] = []
  const skipped: SkippedEntrypoint[] = []
  const warnings: string[] = []

  await fs.promises.mkdir(libDir, { recursive: true })

  for (const flavor of flavorNames) {
    const entrypointPath = path.join(libDir, `main_${flavor}.dart`)
    if (fs.existsSync(entrypointPath)) {
      skipped.push({ flavor, reason: `lib/main_${flavor}.dart already exists and was left untouched` })
      continue
    }
    await fs.promises.writeFile(
      entrypointPath,
      hasMainDart ? delegatingEntrypoint(flavor) : standaloneEntrypoint(flavor),
      'utf8'
    )
    createdFiles.push(`lib/main_${flavor}.dart`)
  }

  if (!hasMainDart && createdFiles.length > 0) {
    warnings.push(
      'lib/main.dart is missing, so the generated entrypoints are standalone placeholders instead of importing it.'
    )
  }

  return { createdFiles, skipped, warnings }
}
