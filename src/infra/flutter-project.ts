/**
 * Finding the Flutter project behind the current workspace.
 *
 * The first workspace folder is not necessarily the app: a monorepo opens at
 * the root and the app sits one or two levels down. Every tool that acts on
 * "the project" resolves it here, so they all act on the same folder.
 */
import * as fs from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'

const NESTED_SCAN_DEPTH = 3
const SKIPPED_DIRECTORIES = new Set([
  '.git',
  'node_modules',
  'build',
  '.dart_tool',
  '.vscode',
  'ios',
  'android',
  'windows',
  'linux',
  'macos',
  'web'
])

/** The folder holding pubspec.yaml: the open folder itself, then a nested app. */
export function resolveFlutterProjectPath(): string | undefined {
  const folders = vscode.workspace.workspaceFolders
  if (!folders || folders.length === 0) return undefined

  for (const folder of folders) {
    if (fs.existsSync(path.join(folder.uri.fsPath, 'pubspec.yaml'))) {
      return folder.uri.fsPath
    }
  }

  // Deep scan for nested Flutter projects (e.g., monorepos or nested app folders)
  for (const folder of folders) {
    const nested = findNestedFlutterProject(folder.uri.fsPath, NESTED_SCAN_DEPTH)
    if (nested) return nested
  }

  return folders[0].uri.fsPath
}

/** The nearest folder at or under `dir` that holds a pubspec.yaml. */
export function findNestedFlutterProject(dir: string, depth = NESTED_SCAN_DEPTH): string | undefined {
  if (depth < 0 || !fs.existsSync(dir)) return undefined
  if (fs.existsSync(path.join(dir, 'pubspec.yaml'))) return dir
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIPPED_DIRECTORIES.has(entry.name)) continue
      const nested = findNestedFlutterProject(path.join(dir, entry.name), depth - 1)
      if (nested) return nested
    }
  } catch {
    return undefined
  }
  return undefined
}

/** True when `dir` looks like a Flutter project root. */
export function isFlutterProject(dir: string | undefined): boolean {
  return Boolean(dir) && fs.existsSync(path.join(dir as string, 'pubspec.yaml'))
}
