'use strict';
/**
 * Shared helpers for the Package 4 acceptance suites.
 *
 * Every suite is a plain node script: no test framework, no device, no
 * network, no Dart or Flutter SDK, no JDK. Fake `dart`, `flutter` and
 * `keytool` executables are shell scripts written into a temp dir and put
 * first on PATH, so a suite can assert on the exact argv a tool received and
 * on its exit code without any real toolchain.
 *
 * Each suite prints one `CHECK|name|PASS` or `CHECK|name|FAIL|message` line per
 * assertion and a final `SUMMARY|suite|passed|total`, and exits non-zero when
 * any assertion failed.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..');

/** Compiled extension code (`npm run compile` writes it). */
const out = (...parts) => path.join(repoRoot, 'out', ...parts);

const results = [];

function record(name, ok, error) {
  const message = ok ? '' : String((error && error.message) || error || '').replace(/\s+/g, ' ').slice(0, 500);
  results.push({ name, ok, message });
  process.stdout.write(`CHECK|${name}|${ok ? 'PASS' : 'FAIL'}|${message}\n`);
}

function check(name, fn) {
  try {
    const value = fn();
    if (value && typeof value.then === 'function') {
      return value.then(() => record(name, true), error => record(name, false, error));
    }
    record(name, true);
  } catch (error) {
    record(name, false, error);
  }
}

/** Async assertion; always await it so ordering stays readable. */
async function acheck(name, fn) {
  try {
    await fn();
    record(name, true);
  } catch (error) {
    record(name, false, error);
  }
}

function finish(label) {
  const name = label || path.basename(process.argv[1] || 'suite', '.js');
  const failed = results.filter(entry => !entry.ok);
  process.stdout.write(`SUMMARY|${name}|${results.length - failed.length}|${results.length}\n`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

function tempDir(prefix = 'af-p4-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const GROOVY_APP_GRADLE = `plugins {
    id "com.android.application"
    id "kotlin-android"
    id "dev.flutter.flutter-gradle-plugin"
}

android {
    namespace = "com.example.fixture"
    compileSdk = flutter.compileSdkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.example.fixture"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutterVersionCode.toInteger()
        versionName = flutterVersionName
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.debug
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.9.0"
}
`;

const KTS_APP_GRADLE = `plugins {
    id("com.android.application")
    id("kotlin-android")
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.example.fixture"
    compileSdk = flutter.compileSdkVersion

    defaultConfig {
        applicationId = "com.example.fixture"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutterVersionCode.toInt()
        versionName = flutterVersionName
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation("org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.9.0")
}
`;

/**
 * A throwaway Flutter project on disk: pubspec.yaml, android/app/build.gradle
 * (or .kts) and whatever extra files the case needs.
 */
function flutterProject(options = {}) {
  const dir = tempDir('af-p4-project-');
  const gradleKind = options.gradle === 'kts' ? 'kts' : 'groovy';
  fs.writeFileSync(path.join(dir, 'pubspec.yaml'), 'name: fixture_app\nversion: 1.0.0+1\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\n');
  fs.mkdirSync(path.join(dir, 'android', 'app'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  const gradlePath = path.join(dir, 'android', 'app', gradleKind === 'kts' ? 'build.gradle.kts' : 'build.gradle');
  const body = options.buildGradle !== undefined
    ? options.buildGradle
    : (gradleKind === 'kts' ? KTS_APP_GRADLE : GROOVY_APP_GRADLE);
  fs.writeFileSync(gradlePath, body);
  if (options.mainDart !== false) {
    fs.writeFileSync(path.join(dir, 'lib', 'main.dart'), "void main() {\n  print('fixture');\n}\n");
  }
  return { dir, gradlePath, gradleKind };
}

/** Write an executable shell script into a fresh temp dir. */
function fakeBin(name, body) {
  const dir = tempDir('af-p4-bin-');
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(file, 0o755);
  return { dir, file };
}

/** Put a directory first on PATH for the duration of `fn`. */
function withPathFirst(dir) {
  const previous = process.env.PATH || '';
  process.env.PATH = `${dir}${path.delimiter}${previous}`;
  return () => { process.env.PATH = previous; };
}

function walk(dir, base = dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(full, base));
    else found.push(path.relative(base, full));
  }
  return found;
}

function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Snapshot every file under `dir` as path -> {content, mtimeMs}. */
function snapshot(dir) {
  const state = new Map();
  for (const relative of walk(dir)) {
    const full = path.join(dir, relative);
    const stat = fs.statSync(full);
    let content = null;
    try { content = fs.readFileSync(full, 'utf8'); } catch { content = null; }
    state.set(relative.split(path.sep).join('/'), { content, mtimeMs: stat.mtimeMs, size: stat.size });
  }
  return state;
}

/** Files present in `after` that were not in `before`, or whose bytes changed. */
function changedFiles(before, after) {
  const changed = [];
  for (const [file, info] of after) {
    const previous = before.get(file);
    if (!previous) { changed.push(file); continue; }
    if (previous.content !== info.content || previous.mtimeMs !== info.mtimeMs) changed.push(file);
  }
  return changed;
}

/**
 * The exact payload the workflow modal posts today, so a suite can replay what
 * the form sends without driving the DOM. `windowsPackageFormat` is part of it
 * on purpose: the form sends it for every platform.
 */
function workflowFormPayload(projectPath, platform, extra = {}) {
  return {
    projectPath,
    branch: 'main',
    workflowFileName: undefined,
    triggerOnPush: true,
    triggerOnPr: false,
    triggerManual: true,
    platform,
    buildTarget: 'universal_apk',
    workflowLayout: 'single',
    buildMode: 'release',
    usePreinstalledNdk: true,
    installAndroidTools: false,
    ndkVersion: '27.3.13750724',
    cmakeVersion: '3.22.1',
    limitGradleMemory: false,
    gradleHeapMb: 2048,
    gradleMetaspaceMb: 512,
    gradleWorkers: 2,
    disableGradleParallel: true,
    disableGradleDaemon: true,
    flutterCache: true,
    gradleCacheProvider: 'setup-gradle',
    enableSigning: false,
    enableCache: true,
    publishToReleases: false,
    releaseNameSource: 'repository',
    releaseCustomName: '',
    releaseVersionSource: 'pubspec',
    releaseCustomVersion: '',
    releaseNameTemplate: '{app} v{version} (Build {run})',
    releaseTagTemplate: '{slug}-v{version}-build-{run}-attempt-{attempt}',
    artifactNameTemplate: '{slug}-{target}-v{version}-build-{run}',
    latestReleaseTarget: 'apk',
    retentionDays: 14,
    timeoutMinutes: 60,
    flutterVersion: '3.24.0',
    javaVersion: '21',
    webWasm: false,
    webSelfHostEngine: false,
    webSourceMaps: false,
    webBaseHref: '',
    webDeployTarget: 'artifact',
    desktopPackageFormat: 'zip',
    windowsPackageFormat: 'zip',
    windowsSign: false,
    macosSign: false,
    macosNotarize: false,
    qualityEnforceFormat: true,
    qualityFatalInfos: true,
    qualityFatalWarnings: true,
    qualityUploadCoverage: false,
    ...extra
  };
}

/**
 * The same payload with Windows-only options removed for a non-Windows target,
 * so a suite about some other area is not stopped by the Windows-option guard
 * before it reaches the code it is testing.
 */
function sanitizedPayload(projectPath, platform, extra = {}) {
  const payload = workflowFormPayload(projectPath, platform, extra);
  if (platform !== 'windows') {
    delete payload.windowsPackageFormat;
    delete payload.windowsSign;
  }
  return payload;
}

/**
 * Replace the `vscode` module with a stub, so an extension-host class can be
 * loaded and its logic called without a VS Code instance. Returns a restore
 * function.
 */
function installVscodeStub() {
  const dir = tempDir('af-p4-vscode-');
  const file = path.join(dir, 'vscode-stub.js');
  fs.writeFileSync(file, VSCODE_STUB_SOURCE);
  const Module = require('module');
  const original = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    if (request === 'vscode') return file;
    return original.call(this, request, ...rest);
  };
  return () => { Module._resolveFilename = original; };
}

const VSCODE_STUB_SOURCE = `
const noop = () => undefined;
class EventEmitter {
  constructor() { this._listeners = []; }
  get event() { return fn => { this._listeners.push(fn); return { dispose: () => {} }; }; }
  fire(value) { for (const fn of this._listeners) { try { fn(value); } catch {} } }
  dispose() { this._listeners = []; }
}
class Uri {
  constructor(value) { this.fsPath = value; this.path = value; this.scheme = 'file'; this.fsPath = value; }
  static file(value) { return new Uri(value); }
  static parse(value) { return new Uri(value); }
  static joinPath(base, ...parts) { return new Uri([base.fsPath, ...parts].join('/')); }
  toString() { return this.fsPath; }
}
class Task { constructor(definition, scope, name, source, execution) { Object.assign(this, { definition, scope, name, source, execution }); } }
class ShellExecution { constructor(commandLine, options) { Object.assign(this, { commandLine, options }); } }
class RelativePattern { constructor(base, pattern) { Object.assign(this, { base, pattern }); } }
class Disposable { dispose() {} }
const window = {
  showErrorMessage: async () => undefined,
  showInformationMessage: async () => undefined,
  showWarningMessage: async () => undefined,
  showQuickPick: async () => undefined,
  showInputBox: async () => undefined,
  showOpenDialog: async () => undefined,
  showSaveDialog: async () => undefined,
  showTextDocument: async () => undefined,
  setStatusBarMessage: () => ({ dispose: () => {} }),
  createTerminal: () => ({ show: noop, sendText: noop, dispose: noop, hide: noop, name: '' }),
  createOutputChannel: () => ({ appendLine: noop, append: noop, show: noop, dispose: noop, clear: noop, replace: noop }),
  createStatusBarItem: () => ({ show: noop, hide: noop, dispose: noop, text: '', tooltip: '', command: undefined }),
  registerWebviewViewProvider: () => new Disposable(),
  createWebviewPanel: () => ({ webview: { postMessage: async () => true, asWebviewUri: uri => uri, onDidReceiveMessage: () => new Disposable() }, onDidDispose: () => new Disposable(), reveal: noop, dispose: noop }),
  withProgress: async (_options, task) => task({ report: noop }, { isCancellationRequested: false, onCancellationRequested: () => new Disposable() }),
  activeTextEditor: undefined
};
const workspace = {
  workspaceFolders: [],
  getConfiguration: () => ({ get: () => undefined, has: () => false, inspect: () => undefined, update: async () => undefined }),
  onDidChangeConfiguration: () => new Disposable(),
  onDidSaveTextDocument: () => new Disposable(),
  onDidChangeWorkspaceFolders: () => new Disposable(),
  fs: { readFile: async () => Buffer.from(''), writeFile: async () => undefined, createDirectory: async () => undefined, stat: async () => ({ type: 1 }) },
  findFiles: async () => [],
  asRelativePath: value => value,
  openTextDocument: async () => ({}),
  getWorkspaceFolder: () => undefined
};
const commands = { registerCommand: () => new Disposable(), executeCommand: async () => undefined, getCommands: async () => [] };
const tasks = { onDidEndTaskProcess: () => new Disposable(), executeTask: async () => ({ terminate: noop }), registerTaskProvider: () => new Disposable() };
const api = {
  EventEmitter, Uri, Task, ShellExecution, RelativePattern, Disposable, window, workspace, commands, tasks,
  TaskScope: { Global: 1, Workspace: 2 }, TaskRevealKind: { Always: 1, Silent: 2, Never: 3 },
  TaskPanelKind: { Shared: 1, Dedicated: 2, New: 3 }, StatusBarAlignment: { Left: 1, Right: 2 },
  ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2 }, ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
  TreeItem: class { constructor(label) { this.label = label; } },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  ThemeIcon: class { constructor(id) { this.id = id; } }, ThemeColor: class { constructor(id) { this.id = id; } },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  ExtensionMode: { Production: 1, Development: 2, Test: 3 },
  env: { openExternal: async () => true, clipboard: { writeText: async () => undefined, readText: async () => '' } },
  l10n: { t: value => value }, version: '1.85.0'
};
// Anything the stub does not name resolves to a generic callable object, so a
// module-level vscode.SomeEnum.Value does not crash the load.
const fallback = new Proxy(function () {}, {
  get(target, property) { if (!(property in target)) target[property] = fallback; return target[property]; },
  apply() { return undefined; },
  construct() { return {}; }
});
module.exports = new Proxy(api, {
  get(target, property) {
    if (property in target) return target[property];
    target[property] = fallback;
    return fallback;
  }
});
`;

/**
 * Load a webview module from media/ into a jsdom document.
 * Returns the instance, the messages it posted, and a byId helper.
 */
function loadWebviewModule(html, moduleFile, className, initMethod) {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(`<body>${html}</body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', moduleFile), 'utf8'));
  const instance = new window[className]();
  const messages = [];
  instance.sendMessage = (command, payload) => messages.push({ command, payload });
  instance.showToast = (message, type) => messages.push({ command: '__toast', payload: { message, type } });
  if (initMethod) instance[initMethod]();
  return {
    dom,
    window,
    instance,
    messages,
    byId: id => window.document.getElementById(id),
    sent: command => messages.filter(message => message.command === command)
  };
}

module.exports = {
  repoRoot,
  out,
  check,
  acheck,
  finish,
  tempDir,
  flutterProject,
  fakeBin,
  withPathFirst,
  walk,
  readJson,
  snapshot,
  changedFiles,
  workflowFormPayload,
  sanitizedPayload,
  loadWebviewModule,
  installVscodeStub,
  GROOVY_APP_GRADLE,
  KTS_APP_GRADLE
};
