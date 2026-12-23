'use strict';
/**
 * Shared helpers for the Package 5 acceptance suites.
 *
 * Every suite runs without a device, a network, a Dart/Flutter SDK or a JDK:
 * project fixtures are real-shaped temp directories, the process runner is
 * injected (or a real `node` child is used to prove a command is not routed
 * through a shell), and the extension-host classes are loaded with a `vscode`
 * stub whose WorkspaceEdit applies ranges the way VS Code does.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { tempDir } = require('./helpers');

function writeFiles(root, files) {
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}

/** A temp project directory with the given files. */
function project(files, prefix = 'af-p5-') {
  const root = tempDir(prefix);
  writeFiles(root, files);
  return root;
}

const BASE_PUBSPEC = [
  'name: fixture_app',
  'environment:',
  '  sdk: ">=3.0.0 <4.0.0"',
  'dependencies:',
  '  flutter:',
  '    sdk: flutter',
  ''
].join('\n');

/**
 * A process runner that records every call and answers from `script`.
 * The signature matches the runner `PubHealthService` accepts.
 */
function stubRunner(script) {
  const calls = [];
  const run = async (executable, args, cwd, timeout) => {
    calls.push({ executable, args: [...(args || [])], cwd, timeout });
    const answer = await script(executable, args || [], cwd);
    return { stdout: '', stderr: '', ...(answer || {}) };
  };
  return {
    calls,
    run,
    commands: () => calls.map(call => [call.executable, ...call.args].join(' '))
  };
}

/**
 * Runs `fn` and normalises how a refusal can be reported: a thrown Error or a
 * resolved `{ success: false }`. Both count as "reported as a failure".
 */
async function captureOutcome(fn) {
  try {
    const value = await fn();
    const failed = Boolean(value && typeof value === 'object' && value.success === false);
    const message = String((value && (value.output || value.message || value.error)) || '');
    return { failed, value, message };
  } catch (error) {
    return { failed: true, value: undefined, message: String((error && error.message) || error) };
  }
}

/**
 * `flutter pub add` as pub behaves: it rewrites the pubspec entry for every
 * package it is given, turning a path/git/sdk source into a hosted constraint
 * and adding a package that is not there yet.
 */
function simulatePubAdd(pubspecPath, args) {
  let content = fs.readFileSync(pubspecPath, 'utf8');
  const PUB_SUBCOMMANDS = new Set(['pub', 'add', 'upgrade', 'outdated', 'deps', 'get', 'remove']);
  const specs = args.filter(arg => !arg.startsWith('-') && !PUB_SUBCOMMANDS.has(arg));
  const names = [];
  for (const spec of specs) {
    const name = spec.match(/^([a-zA-Z_][\w]*)/)?.[1];
    if (!name) continue;
    const version = spec.includes(':') ? `^${spec.split(':')[1].replace(/^\^/, '')}` : 'any';
    names.push(name);
    const line = new RegExp(`^(\\s+)${name}:.*$`, 'm');
    if (line.test(content)) {
      content = content.replace(line, `$1${name}: ${version}`);
    } else {
      content = content.replace(/^(dependencies|dev_dependencies):[ \t]*$/m, `$1\n  ${name}: ${version}`);
    }
  }
  fs.writeFileSync(pubspecPath, content);
  return names;
}

function offsetOf(text, line, character) {
  let offset = 0;
  for (let current = 0; current < line; current += 1) {
    const next = text.indexOf('\n', offset);
    if (next === -1) return text.length;
    offset = next + 1;
  }
  return Math.min(offset + character, text.length);
}

/** Accept both a TextRange and a vscode.Range (start/end Positions). */
function normaliseRange(range) {
  if (range && range.start && typeof range.start === 'object') {
    return {
      startLine: range.start.line,
      startChar: range.start.character,
      endLine: range.end.line,
      endChar: range.end.character
    };
  }
  return range;
}

/** Apply a TextRange replacement the way an editor would. */
function replaceRange(text, rawRange, newText) {
  const range = normaliseRange(rawRange);
  const start = offsetOf(text, range.startLine, range.startChar);
  const end = offsetOf(text, range.endLine, range.endChar);
  return text.slice(0, start) + newText + text.slice(end);
}

/** The text a range currently covers. */
function textInRange(text, rawRange) {
  const range = normaliseRange(rawRange);
  const start = offsetOf(text, range.startLine, range.startChar);
  const end = offsetOf(text, range.endLine, range.endChar);
  return text.slice(start, end);
}

/** Replace one substring in a file, keeping every other byte. */
function replaceOnce(filePath, from, to) {
  const text = fs.readFileSync(filePath, 'utf8');
  const index = text.indexOf(from);
  if (index === -1) throw new Error(`fixture is missing "${from}" in ${filePath}`);
  fs.writeFileSync(filePath, text.slice(0, index) + to + text.slice(index + from.length));
}

/**
 * Replace a module with the given object by intercepting Module._load, so the
 * replacement is returned directly: no stub file, no require.cache entry and no
 * global indirection that can go stale between installs. Every require() of
 * `name`, from the test or from a module loaded after the install, gets the
 * same object.
 */
function installModuleStub(name, exportsObject) {
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === name) return exportsObject;
    return originalLoad.apply(this, arguments);
  };
  return () => { Module._load = originalLoad; };
}

/**
 * `applyCustomDiffs` has to report applied vs skipped. Accept the shapes a fix
 * can reasonably use; anything else is a failure of the requirement itself.
 */
function readApplyOutcome(result) {
  const fromObject = value => {
    if (!value || typeof value !== 'object') return undefined;
    const pick = (...keys) => {
      for (const key of keys) {
        if (value[key] !== undefined) return value[key];
      }
      return undefined;
    };
    const applied = pick('applied', 'appliedCount', 'appliedDiffs', 'appliedFiles');
    const skipped = pick('skipped', 'skippedCount', 'skippedDiffs', 'refused');
    if (applied === undefined && skipped === undefined) return undefined;
    const count = entry => (Array.isArray(entry) ? entry.length : Number(entry || 0));
    return { applied: count(applied), skipped: count(skipped), raw: value };
  };
  const direct = fromObject(result);
  if (direct) return direct;
  const nested = fromObject(result && (result.report || result.summary || result.result));
  if (nested) return nested;
  throw new Error(
    `applyCustomDiffs must report applied vs skipped; got ${JSON.stringify(result)}`
  );
}

module.exports = {
  writeFiles,
  project,
  BASE_PUBSPEC,
  stubRunner,
  captureOutcome,
  simulatePubAdd,
  replaceRange,
  textInRange,
  replaceOnce,
  installModuleStub,
  readApplyOutcome
};
