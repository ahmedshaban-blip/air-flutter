/**
 * Sidebar controller surface - pins the controller's public methods and the messages it handles.
 *
 * Wave 3 splits controllers/sidebar-controller/index.ts (1125 lines). A split may move a method
 * into a base class, but the controller must keep its public entry points and must still answer
 * every command the sidebar webview sends.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = process.cwd();
const sidebarDir = path.join(repoRoot, 'src', 'controllers', 'sidebar-controller');

const EXPECTED_PUBLIC = ['dispose', 'register', 'updateMirroringState', 'updateOfflineState', 'updateRecordingState'];

const EXPECTED_COMMANDS = [
  'agentEngine', 'apkSize', 'applyFilter', 'applyLocalhostBridge', 'clearLog', 'compatDoctor',
  'copyLog', 'debugOverlaysModal', 'fixWifi', 'flavors', 'inspectStorage', 'installApk', 'mcpHub',
  'mirror', 'mirrorKeys', 'mirrorOff', 'mirrorVirtual', 'mockGps', 'open', 'openLogFile',
  'pickWipePackage', 'proxy', 'pubHealth', 'pushTester', 'ready', 'record', 'refreshInfo',
  'refreshLocalhostBridge', 'removeAllLocalhostBridges', 'removeLocalhostBridge',
  'resetNetworkDefaults', 'run', 'screenshot', 'sendText', 'setPriority', 'signingKey',
  'startLogcat', 'startMirror', 'stopLogcat', 'stopMirror', 'toggleDebugPaint', 'toggleOffline',
  'togglePerfOverlay', 'toggleRepaintRainbow', 'toggleScreenPower', 'toggleSlowMotion',
  'toggleSlowNetwork', 'wakeScreen', 'wipeApp', 'workflow',
];

console.log('🧪 Testing the sidebar controller surface...');

const files = fs.readdirSync(sidebarDir)
  .filter((name) => name.endsWith('.ts'))
  .map((name) => path.join(sidebarDir, name))
  .sort();

assert.ok(files.length > 0, 'the sidebar controller must exist');

const source = files.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

const publicMethods = new Set();
for (const match of source.matchAll(/^ {2}(?:public )?(?:async )?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm)) {
  publicMethods.add(match[1]);
}

const missingMethods = EXPECTED_PUBLIC.filter((name) => !publicMethods.has(name));
if (missingMethods.length) {
  console.error('❌ Public methods disappeared from the sidebar controller:', missingMethods.join(', '));
  process.exit(1);
}

const handled = new Set();
for (const match of source.matchAll(/case '([a-zA-Z]+)':/g)) {
  handled.add(match[1]);
}

const missingCommands = EXPECTED_COMMANDS.filter((name) => !handled.has(name));
if (missingCommands.length) {
  console.error('❌ Sidebar commands no longer handled:', missingCommands.join(', '));
  process.exit(1);
}

console.log(`  ✓ ${EXPECTED_PUBLIC.length} public methods and ${EXPECTED_COMMANDS.length} commands still resolve across ${files.length} file(s)`);
console.log('✅ Sidebar controller surface pinned');
