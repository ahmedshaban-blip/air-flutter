/**
 * The app-state card names the project's applicationId as soon as the panel
 * opens, instead of saying "detecting package…" until a device refresh
 * finishes. The read is from disk, so nothing waits on adb.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const panelSource = fs.readFileSync(
  path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'FlutterPanelController.ts'),
  'utf8'
);
const webviewSource = fs.readFileSync(path.join(repoRoot, 'media', 'air-flutter.js'), 'utf8');

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`  PASS  ${name}`);
};

check('panelReady posts the detected package before any device work', () => {
  const readyCase = panelSource.slice(panelSource.indexOf("case 'panelReady':"));
  const body = readyCase.slice(0, readyCase.indexOf('break;'));
  assert.ok(body.includes('pushDetectedAppStatePackage()'), 'panelReady must push the detected package');
});

check('the detection reads the project, not the device', () => {
  const start = panelSource.indexOf('private pushDetectedAppStatePackage(');
  assert.ok(start > -1, 'the helper must exist');
  const body = panelSource.slice(start, panelSource.indexOf('private async pushAppStatePackage('));
  assert.ok(body.includes('AppStateWiper.readApplicationId'), 'it must read the applicationId from the project');
  assert.ok(!/getActiveDeviceSerial|refreshConnectedDevices/.test(body), 'it must not wait on a device');
});

check('the webview renders it without claiming the user chose it', () => {
  const start = webviewSource.indexOf("case 'appStatePackageDetected':");
  assert.ok(start > -1, 'the message must be handled');
  const body = webviewSource.slice(start, webviewSource.indexOf('break;', start));
  assert.ok(body.includes('renderAppStatePackage(message.packageId)'), 'it must render the package');
  assert.ok(!body.includes('setAppStateStatus'), 'it must not post a "target package set" status');
});

console.log(`\n✅ ${checks}/${checks} app-state package detection checks passed.`);
