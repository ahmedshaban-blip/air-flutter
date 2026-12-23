/**
 * Air Flutter - MCP & AI Agent Hub
 * Companion package installer.
 *
 * Some MCP servers only work when the user's own Flutter app cooperates. The
 * clearest example is Marionette: the app must depend on `marionette_flutter`
 * and initialise `MarionetteBinding` inside `main()`.
 *
 * This module:
 *   1. Detects whether the package is already a dependency of the workspace.
 *   2. Runs `flutter pub add <package>` in a visible terminal when it is not.
 *   3. Inspects `lib/main.dart` and, only with explicit confirmation, inserts
 *      the import and adds the binding call as the first statement of the
 *      existing `main()`, keeping every statement the user wrote and the
 *      signature they chose.
 *
 * It never rebuilds `main()` from a template: a shape it cannot edit safely is
 * reported to the user with the exact snippet to paste instead.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { McpCompanionPackage } from './types';

/** Outcome of checking whether a companion package is already present. */
export interface CompanionPackageStatus {
  packageName: string;
  /** True when the package already appears in pubspec.yaml. */
  installed: boolean;
  /** Absolute path to the project's pubspec.yaml, when found. */
  pubspecPath?: string;
  /** Absolute path to lib/main.dart, when found. */
  mainDartPath?: string;
}

/** Result of attempting to wire a `main.dart` file. */
export interface MainDartEditResult {
  /** How the edit resolved. */
  outcome: 'edited' | 'already-configured' | 'unsupported' | 'no-main' | 'declined';
  /** New file contents when an edit was produced. */
  newContent?: string;
  /** Human-readable explanation shown to the user. */
  message: string;
  /** Lines that could not be placed automatically, if any. */
  unplaced?: string[];
  /**
   * The exact text this result was produced from. The write compares it with
   * the file on disk and refuses to write when they differ, so a save that
   * landed while the confirmation was open is never overwritten.
   */
  analysedContent?: string;
}

/** Locate pubspec.yaml and lib/main.dart for a workspace folder. */
export function inspectCompanionProject(
  workspaceRoot: string,
  pkg: McpCompanionPackage
): CompanionPackageStatus {
  const pubspecPath = path.join(workspaceRoot, 'pubspec.yaml');
  const mainDartPath = path.join(workspaceRoot, 'lib', 'main.dart');

  const pubspecExists = fs.existsSync(pubspecPath);
  const mainExists = fs.existsSync(mainDartPath);

  let installed = false;
  if (pubspecExists) {
    const contents = fs.readFileSync(pubspecPath, 'utf8');
    installed = isDependencyDeclared(contents, pkg.packageName);
  }

  return {
    packageName: pkg.packageName,
    installed,
    pubspecPath: pubspecExists ? pubspecPath : undefined,
    mainDartPath: mainExists ? mainDartPath : undefined
  };
}

/**
 * True when `packageName` is declared anywhere in pubspec.yaml.
 *
 * Matches both the modern form (`  marionette_flutter: ^0.7.0`) and the git /
 * path forms that omit a version, while ignoring commented-out lines.
 */
export function isDependencyDeclared(pubspecContents: string, packageName: string): boolean {
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^\\s{2,}${escaped}\\s*:`, 'm');
  const lines = pubspecContents.split(/\r?\n/);

  for (const line of lines) {
    if (/^\s*#/.test(line)) {
      continue; // commented out
    }
    if (pattern.test(line)) {
      return true;
    }
  }
  return false;
}

/**
 * Run `flutter pub add <package>` in a visible terminal so the user watches
 * the real resolver output rather than a silent background process.
 */
export async function addCompanionPackage(
  workspaceRoot: string,
  pkg: McpCompanionPackage
): Promise<void> {
  const terminal = vscode.window.createTerminal({
    name: `Air Flutter: pub add ${pkg.packageName}`,
    cwd: workspaceRoot
  });
  terminal.show(true);
  terminal.sendText(pkg.addCommand, true);
}

/**
 * Analyse `main.dart` and produce the wired version, or explain why it could
 * not be edited automatically.
 *
 * The transform is deliberately conservative:
 *  - already contains the binding call  → nothing to do
 *  - a simple `void main() { ... }`     → insert the import and replace the
 *    binding line, keeping the user's `runApp(...)` argument
 *  - anything more complex              → report 'unsupported' with the snippet
 */
export function wireMainDart(
  source: string,
  pkg: McpCompanionPackage
): MainDartEditResult {
  if (source.includes(pkg.bindingCall)) {
    return {
      outcome: 'already-configured',
      message: `main.dart already initialises ${pkg.bindingCall}.`
    };
  }

  const hasImport = source.includes(pkg.requiredImport);
  const mainMatch = findMainFunction(source);

  if (!mainMatch) {
    return {
      outcome: 'unsupported',
      message:
        'Could not locate a simple `void main()` in main.dart, so it was left untouched. Add the snippet manually.'
    };
  }

  const { body, bodyStart, bodyEnd, arrow, isAsync, declarationStart } = mainMatch;

  // Only handle a body we can reason about: it must call runApp(...). The
  // argument itself is never rewritten, only checked for.
  if (extractRunAppArgument(body) === undefined) {
    return {
      outcome: 'unsupported',
      message:
        'main() does not contain a `runApp(...)` call, so it was left untouched. Add the snippet manually.',
      unplaced: [pkg.mainDartSnippet]
    };
  }

  if (/\bawait\b/.test(body) && !isAsync) {
    return {
      outcome: 'unsupported',
      message:
        'main() awaits without being declared async, so it was left untouched. Add the snippet manually.',
      unplaced: [pkg.mainDartSnippet]
    };
  }

  // Every statement the user wrote stays exactly where it is; the binding is
  // inserted as the first statement of the existing body, and the signature is
  // whatever it already was. An arrow body is moved into a block, keeping its
  // expression as the statement it already was.
  const arrowBody = arrow
    ? `${body.includes('\r\n') ? '\r\n' : '\n'}  ${body.trim()};`
    : body;
  const newBody = insertBindingIntoBody(arrowBody, pkg);

  let updated = arrow
    ? source.slice(0, declarationStart) +
      source.slice(declarationStart, bodyStart - 2) +
      '{' +
      newBody +
      '}' +
      source.slice(bodyEnd + 1)
    : source.slice(0, bodyStart) + newBody + source.slice(bodyEnd);

  if (!hasImport) {
    updated = insertImport(updated, pkg.requiredImport);
  }

  return {
    outcome: 'edited',
    newContent: updated,
    analysedContent: source,
    message: `Updated main.dart: added the ${pkg.packageName} import and initialised ${pkg.bindingCall} in debug mode, keeping the rest of main().`
  };
}

/**
 * Extract the argument text of the first `runApp(...)` call in `body`.
 *
 * Uses balanced-parenthesis scanning rather than a naive character class,
 * because realistic arguments contain nested parentheses such as
 * `runApp(const MyApp(home: Home()))`.
 */
export function extractRunAppArgument(body: string): string | undefined {
  const callIndex = body.search(/\brunApp\s*\(/);
  if (callIndex === -1) {
    return undefined;
  }

  const openIndex = body.indexOf('(', callIndex);
  if (openIndex === -1) {
    return undefined;
  }

  let depth = 0;
  let inString: string | null = null;

  for (let i = openIndex; i < body.length; i++) {
    const char = body[i];

    if (inString) {
      if (char === '\\') {
        i++;
      } else if (char === inString) {
        inString = null;
      }
      continue;
    }

    if (char === "'" || char === '"') {
      inString = char;
      continue;
    }

    if (char === '(') depth++;
    if (char === ')') {
      depth--;
      if (depth === 0) {
        const arg = body.slice(openIndex + 1, i).trim();
        // An empty argument is reported as missing, never invented.
        return arg.length > 0 ? arg : undefined;
      }
    }
  }

  return undefined;
}

/**
 * Find the `main()` function and return the span of its full declaration
 * (signature through the closing brace), plus the body text.
 *
 * Understands `void main() {...}`, `Future<void> main() async {...}` and
 * `void main() => runApp(...);`.
 */
function findMainFunction(
  source: string
):
  | {
      start: number;
      end: number;
      body: string;
      /** Offset of the first character after `{`. */
      bodyStart: number;
      /** Offset of the first character of the declaration. */
      declarationStart: number;
      /** Offset of the closing `}`. */
      bodyEnd: number;
      /** True for `void main() => ...;`. */
      arrow: boolean;
      /** True when the declaration carries an `async` keyword. */
      isAsync: boolean;
    }
  | undefined {
  const signature = /(?:Future\s*<void>|void)\s+main\s*\(\s*\)\s*(?:async\s*)?/g;
  const match = signature.exec(source);
  if (!match) {
    return undefined;
  }

  const start = match.index;
  let cursor = signature.lastIndex;

  // Skip whitespace to find what follows the signature.
  while (cursor < source.length && /\s/.test(source[cursor])) {
    cursor++;
  }

  const isAsync = /\basync\b/.test(match[0]);

  // Arrow form: void main() => runApp(...);
  if (source.startsWith('=>', cursor)) {
    const semi = source.indexOf(';', cursor);
    if (semi === -1) {
      return undefined;
    }
    return {
      start,
      end: semi + 1,
      body: source.slice(cursor + 2, semi),
      bodyStart: cursor + 2,
      declarationStart: start,
      bodyEnd: semi,
      arrow: true,
      isAsync
    };
  }

  // Block form: match the balanced braces.
  if (source[cursor] !== '{') {
    return undefined;
  }

  let depth = 0;
  let index = cursor;
  let inString: string | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (; index < source.length; index++) {
    const char = source[index];
    const next = source[index + 1];

    if (inLineComment) {
      if (char === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        index++;
      }
      continue;
    }
    if (inString) {
      if (char === '\\') {
        index++;
      } else if (char === inString) {
        inString = null;
      }
      continue;
    }

    if (char === '/' && next === '/') {
      inLineComment = true;
      index++;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      index++;
      continue;
    }
    if (char === "'" || char === '"') {
      inString = char;
      continue;
    }

    if (char === '{') depth++;
    if (char === '}') {
      depth--;
      if (depth === 0) {
        return {
          start,
          end: index + 1,
          body: source.slice(cursor + 1, index),
          bodyStart: cursor + 1,
          declarationStart: start,
          bodyEnd: index,
          arrow: false,
          isAsync
        };
      }
    }
  }

  return undefined;
}

/**
 * Insert the guarded binding call as the first statement of an existing body,
 * leaving every other statement byte-for-byte as it was.
 */
function insertBindingIntoBody(body: string, pkg: McpCompanionPackage): string {
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const firstLine = body.split(/\r?\n/).find((line) => line.trim().length > 0);
  const indent = (firstLine?.match(/^\s*/)?.[0]) || '  ';
  const lines = [
    '',
    `${indent}if (kDebugMode) {`,
    `${indent}${indent}${pkg.bindingCall};`,
    `${indent}}`
  ];
  // The debug binding replaces the release initialisation the snippet has
  // always documented. A body that already initialises the binding keeps its
  // own line, so the statement is never duplicated.
  if (!/WidgetsFlutterBinding\.ensureInitialized\s*\(/.test(body)) {
    lines.push(`${indent}else {`, `${indent}${indent}WidgetsFlutterBinding.ensureInitialized();`, `${indent}}`);
  }
  const guard = lines.join(eol);
  const tail = /^\r?\n/.test(body) ? body : `${eol}${indent}${body}`;
  return `${guard}${tail}`;
}

/**
 * Insert an import after the last existing `import` line, preserving the
 * blank line that conventionally separates imports from declarations.
 * Falls back to the top of the file when there are no imports yet.
 */
export function insertImport(source: string, importLine: string): string {
  if (source.includes(importLine)) {
    return source;
  }

  // Keep the file's own line ending: joining a CRLF file with \n turns the
  // whole file into a diff.
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/);
  let lastImport = -1;
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();

    if (inBlockComment) {
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true;
      continue;
    }

    if (/^import\s+['"]/.test(trimmed)) {
      lastImport = i;
    }
  }

  if (lastImport === -1) {
    // Place after any leading comment block, before the first declaration.
    let insertAt = 0;
    while (insertAt < lines.length && lines[insertAt].trim().startsWith('//')) {
      insertAt++;
    }
    lines.splice(insertAt, 0, importLine, '');
    return lines.join(eol);
  }

  lines.splice(lastImport + 1, 0, importLine);
  return lines.join(eol);
}

/** The `kDebugMode` import that the generated snippet depends on. */
export const FLUTTER_FOUNDATION_IMPORT =
  "import 'package:flutter/foundation.dart';";

/**
 * The snippet requires `kDebugMode`, which is declared in
 * `package:flutter/foundation.dart`.
 *
 * Verified against the Flutter SDK: `material.dart` re-exports `widgets.dart`,
 * and `widgets.dart` re-exports only `Brightness` and `UniqueKey` from
 * foundation — **not** `kDebugMode`. So `material.dart` alone is not enough
 * and the foundation import must be added whenever it is absent.
 *
 * Returns the imports still missing from `source`.
 */
export function requiredImports(source: string, pkg: McpCompanionPackage): string[] {
  const missing: string[] = [];

  if (!source.includes(pkg.requiredImport)) {
    missing.push(pkg.requiredImport);
  }
  if (!/package:flutter\/foundation\.dart/.test(source)) {
    missing.push(FLUTTER_FOUNDATION_IMPORT);
  }

  return missing;
}

/**
 * Apply the pending imports and the `main()` rewrite, then write the file.
 *
 * Always backs the original up first, with a name that two writes in the same
 * second cannot share, and refuses to write when the file changed since it was
 * analysed: a save that landed while the confirmation was open wins.
 */
export async function applyMainDartEdit(
  mainDartPath: string,
  result: MainDartEditResult,
  pkg: McpCompanionPackage,
  analysedSource?: string
): Promise<{ backupPath?: string; outcome?: 'edited' | 'stale'; message?: string }> {
  if (result.outcome !== 'edited' || !result.newContent) {
    return {};
  }

  const original = await fs.promises.readFile(mainDartPath, 'utf8');
  const analysed = analysedSource ?? result.analysedContent;
  if (analysed !== undefined && original !== analysed) {
    return {
      outcome: 'stale',
      message:
        'main.dart changed after it was analysed, so nothing was written. Run the companion fix again to work from the saved file.'
    };
  }

  let content = result.newContent;
  for (const importLine of requiredImports(content, pkg)) {
    content = insertImport(content, importLine);
  }

  const stamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 23);
  let backupPath = `${mainDartPath}.airflutter-backup-${stamp}`;
  let suffix = 1;
  while (fs.existsSync(backupPath)) {
    backupPath = `${mainDartPath}.airflutter-backup-${stamp}-${suffix++}`;
  }
  await fs.promises.copyFile(mainDartPath, backupPath);

  await fs.promises.writeFile(mainDartPath, content, 'utf8');

  return { backupPath, outcome: 'edited' };
}
