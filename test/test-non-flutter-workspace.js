const assert = require('assert');
const fs = require('fs');
const path = require('path');

const projectRoot = path.join(__dirname, '..');
// Both handlers are split across a small family of files, so read the whole family.
function readHandlerFamily(prefix) {
  const dir = path.join(projectRoot, 'src', 'controllers', 'flutter-panel-controller', 'handlers');
  return fs.readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.ts'))
    .sort()
    .map((name) => fs.readFileSync(path.join(dir, name), 'utf8'))
    .join('\n');
}

const assetHandler = readHandlerFamily('panelAsset');
const permissionHandler = readHandlerFamily('panelPermission');
// The bridge delegates its dispatch table to this module, so it must load first.
const panelScript = fs.readFileSync(path.join(projectRoot, 'media', 'modules', 'hostDispatchModule.js'), 'utf8') + '\n'
  + fs.readFileSync(path.join(projectRoot, 'media', 'air-flutter.js'), 'utf8');

assert.ok(assetHandler.includes("fs.existsSync(path.join(projectPath, 'pubspec.yaml'))"));
assert.ok(assetHandler.includes("command: 'assetAssistantUnavailable'"));
assert.ok(permissionHandler.includes("command: 'permissionCatalogUnavailable'"));
assert.ok(permissionHandler.includes("'android', 'app', 'src', 'main', 'AndroidManifest.xml'"));
assert.ok(panelScript.includes("case 'assetAssistantUnavailable':"));
assert.ok(panelScript.includes("case 'permissionCatalogUnavailable':"));

console.log('Non-Flutter workspace empty-state tests passed.');
