'use strict';
/**
 * Shared harness for the Package 6 acceptance suites (injection, containment,
 * inspectors, pairing, mirroring, device tools).
 *
 * Same contract as the Package 4 suites: plain node scripts, one
 * `CHECK|name|PASS` / `CHECK|name|FAIL|message` line per assertion, a final
 * `SUMMARY|suite|passed|total`, non-zero exit on any failure. No device, no
 * network, no Dart/Flutter SDK, no JDK.
 *
 * The three pieces every suite reuses:
 *   - `renderPanel()` runs the real panel HTML (compiled from
 *     src/controllers/flutter-panel-controller/views/panelHtml.ts) with every
 *     webview script inlined and executed in jsdom, the way the webview loads
 *     them, so a suite drives the shipped render path and not a copy of it;
 *   - `loadModal()` runs a single media/modules/*.js class against one modal's
 *     real HTML, for a suite that only needs that module;
 *   - `storageDevice()` is an in-process stand-in for `adb shell run-as` that
 *     keeps a file map, so a prefs write can be read back from the "device".
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');

const repoRoot = path.resolve(__dirname, '..', '..');
const out = (...parts) => path.join(repoRoot, 'out', ...parts);
const mediaFile = name => path.join(repoRoot, 'media', 'modules', name);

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
  if (failed.length > 0) process.exitCode = 1;
}

function tempDir(prefix = 'af-p6-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function write(root, relativePath, contents) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
  return target;
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

/** A `vscode` module stub, installed before the compiled code is required. */
function installVscodeStub() {
  const helpers = require('./helpers');
  return helpers.installVscodeStub();
}

/**
 * The real panel, loaded the way the webview loads it: compiled HTML with every
 * `<script src>` inlined and executed in jsdom.
 */
function renderPanel(options = {}) {
  installVscodeStub();
  const { getPanelWebviewContent } = require(out('controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
  const panel = {
    webview: {
      cspSource: 'vscode-webview://p6',
      asWebviewUri: uri => ({ toString: () => `file:///${uri.fsPath.replace(/\\/g, '/')}` }),
      postMessage: () => undefined
    }
  };
  const context = {
    extensionPath: repoRoot,
    extension: { packageJSON: { version: '3.6.2' } }
  };

  const raw = getPanelWebviewContent(context, panel, '3.6.2');
  let html = raw.replace(/<script\s+src="file:\/\/\/([^"]+)"[^>]*><\/script>/g, (match, filePath) => {
    const absolute = decodeURIComponent(filePath);
    if (!fs.existsSync(absolute)) return '';
    return `<script>${fs.readFileSync(absolute, 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
  });
  if (!options.keepStyles) html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');
  html = html.replace(
    '<script>',
    '<script>window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (window.__post) window.__post(m); }, getState: function () { return {}; }, setState: function () {} }; };</script><script>'
  );

  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/' });
  const window = dom.window;
  const posted = [];
  const errors = [];
  window.__post = message => posted.push(message);
  window.addEventListener('error', event => {
    errors.push(event.message);
    event.preventDefault();
  });

  const app = window.airFlutterApp;
  return { dom, window, document: window.document, app, posted, errors, html: raw };
}

/** One webview module against one modal's real HTML. */
function loadModal(html, moduleFile, className, initMethod) {
  const dom = new JSDOM(`<body>${html}</body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const window = dom.window;
  window.eval(fs.readFileSync(mediaFile(moduleFile), 'utf8'));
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
    document: window.document,
    byId: id => window.document.getElementById(id),
    sent: command => messages.filter(message => message.command === command)
  };
}

/** Build a zip (APK or AAB shaped) from a {path: contents} map. */
function makeZip(filePath, entries) {
  const AdmZip = require('adm-zip');
  const zip = new AdmZip();
  for (const [entryPath, contents] of Object.entries(entries)) {
    const body = Buffer.isBuffer(contents) ? contents : Buffer.from(contents, 'utf8');
    zip.addFile(entryPath, body);
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  zip.writeZip(filePath);
  return filePath;
}

/**
 * An in-process stand-in for `adb shell run-as <pkg> sh -c "<cmd>"`.
 *
 * It keeps a file map and understands the shapes a prefs editor has to use to
 * write through adb: a heredoc, a base64 pipe, or a quoted printf. A write in a
 * shape this harness cannot read fails the check with the command it saw,
 * rather than passing silently.
 */
function storageDevice(initialFiles = {}, options = {}) {
  const files = new Map(Object.entries(initialFiles));
  const state = {
    files,
    calls: [],
    writes: [],
    lsOutput: options.lsOutput || '',
    error: options.error || null
  };

  state.readFile = filePath => files.get(filePath);
  state.callsMatching = pattern => state.calls.filter(call => pattern.test(call.command));
  state.commands = () => state.calls.map(call => call.command);

  state.run = async (executable, args) => {
    const command = args[args.length - 1] || '';
    state.calls.push({ executable, args, command });
    if (state.error) return { stdout: '', stderr: '', errorMessage: state.error };

    const cat = /^\s*cat\s+"?([^"\s]+)"?\s*(?:2>\/dev\/null)?\s*$/.exec(command);
    if (cat) {
      const content = files.get(cat[1]);
      if (content === undefined) return { stdout: '', stderr: `cat: ${cat[1]}: No such file or directory` };
      return { stdout: content, stderr: '' };
    }

    if (/ls\s+-laR/.test(command)) return { stdout: state.lsOutput, stderr: '' };

    const copy = /^\s*(?:cp|mv)\s+"?([^"\s]+)"?\s+"?([^"\s]+)"?\s*$/.exec(command);
    if (copy) {
      const content = files.get(copy[1]);
      if (content === undefined) return { stdout: '', stderr: `cp: ${copy[1]}: No such file or directory` };
      files.set(copy[2], content);
      state.calls[state.calls.length - 1].copied = { from: copy[1], to: copy[2] };
      return { stdout: '', stderr: '' };
    }

    const written = extractWrittenContent(command);
    if (written !== null) {
      const target = extractTarget(command);
      if (!target) return { stdout: '', stderr: 'write target not recognised' };
      files.set(target, written);
      state.writes.push({ target, content: written, command });
      return { stdout: '', stderr: '' };
    }

    return { stdout: '', stderr: '', errorMessage: `unrecognised device command: ${command.slice(0, 120)}` };
  };

  return state;
}

/** The bytes a shell command writes, from a heredoc, a base64 pipe or printf. */
function extractWrittenContent(command) {
  const heredoc = /<<-?\s*'?([A-Za-z_][A-Za-z0-9_]*)'?[^\n]*\n([\s\S]*?)\n\1(?:\n|$)/.exec(command);
  if (heredoc) return heredoc[2];

  const base64 = /(?:echo|printf)\s+(?:-n\s+)?['"]?([A-Za-z0-9+/=\s]{24,})['"]?\s*\|\s*(?:base64\s+-d|base64\s+--decode)/.exec(command);
  if (base64) {
    try {
      return Buffer.from(base64[1].replace(/\s+/g, ''), 'base64').toString('utf8');
    } catch {
      return null;
    }
  }

  const printf = /printf\s+'%s'\s+'((?:[^'\\]|\\.)*)'/.exec(command);
  if (printf) {
    return printf[1].replace(/\\(.)/g, (match, char) => (char === 'n' ? '\n' : char));
  }

  return null;
}

/** The device path a write command targets. */
function extractTarget(command) {
  const redirect = /(?:>|tee\s+)\s*"?([^"\s;|]+)"?/.exec(command);
  if (redirect && redirect[1] && redirect[1] !== '/dev/null') return redirect[1];
  const absolute = /"(\/[^"]+)"/.exec(command);
  return absolute ? absolute[1] : null;
}

module.exports = {
  repoRoot,
  out,
  mediaFile,
  check,
  acheck,
  finish,
  tempDir,
  write,
  read,
  installVscodeStub,
  renderPanel,
  loadModal,
  makeZip,
  storageDevice,
  extractWrittenContent,
  extractTarget
};
