/**
 * Icon & splash panel handler surface - pins the handler's public methods.
 *
 * Wave 2 splits handlers/panelIconSplashHandler.ts (794 lines). The split may move a method
 * into a base class, but the handler the controller calls must keep every public entry point.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = process.cwd();
const handlerDir = path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'handlers');

const EXPECTED_PUBLIC = [
  'applyIconStudio', 'applySplashStudio', 'configureLauncherIconsYaml', 'configureNativeSplashYaml',
  'deleteAsset', 'restoreLatestIcons', 'runLauncherIconsCli', 'runNativeSplashCli',
  'saveNativeIcons', 'sendProjectInfo', 'validateIconAsset',
];

console.log('🧪 Testing the icon & splash panel handler surface...');

const files = fs.readdirSync(handlerDir)
  .filter((name) => name.startsWith('panelIconSplashHandler') && name.endsWith('.ts'))
  .map((name) => path.join(handlerDir, name))
  .sort();

assert.ok(files.length > 0, 'the icon & splash handler must exist');

const publicMethods = new Set();
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/^ {2}public (?:async )?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm)) {
    publicMethods.add(match[1]);
  }
}

const missing = EXPECTED_PUBLIC.filter((name) => !publicMethods.has(name));
if (missing.length) {
  console.error('❌ Public methods disappeared from the icon & splash handler:', missing.join(', '));
  process.exit(1);
}

console.log(`  ✓ ${EXPECTED_PUBLIC.length} public methods still resolve across ${files.length} file(s)`);
console.log('✅ Icon & splash panel handler surface pinned');
