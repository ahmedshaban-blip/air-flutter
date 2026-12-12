const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('🧪 Testing panel webview listener registration order...');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'controllers', 'flutter-panel-controller', 'FlutterPanelController.ts'),
  'utf8'
);
const openPanelStart = source.indexOf('private async openFlutterPanel()');
const listenerIndex = source.indexOf('this.currentPanel.webview.onDidReceiveMessage(', openPanelStart);
const htmlIndex = source.indexOf('this.currentPanel.webview.html =', openPanelStart);
// The bridge delegates its dispatch table to this module, so it must load first.
const webviewSource = fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'hostDispatchModule.js'), 'utf8') + '\n'
  + fs.readFileSync(path.join(__dirname, '..', 'media', 'air-flutter.js'), 'utf8');
const webviewListenerIndex = webviewSource.indexOf("window.addEventListener('message'");
const webviewConstructorIndex = webviewSource.indexOf('const airFlutter = new AirFlutterWebview()');

assert.ok(openPanelStart >= 0, 'openFlutterPanel should exist');
assert.ok(listenerIndex >= 0, 'webview message listener should be registered');
assert.ok(htmlIndex >= 0, 'webview HTML should be assigned');
assert.ok(
  listenerIndex < htmlIndex,
  'message listener must exist before HTML runs and sends its initial hydration requests'
);
assert.ok(webviewListenerIndex >= 0, 'webview response listener should exist');
assert.ok(webviewConstructorIndex >= 0, 'webview app should be constructed');
assert.ok(
  webviewListenerIndex < webviewConstructorIndex,
  'webview response listener must exist before feature constructors send hydration requests'
);

console.log('✅ Panel listener is registered before webview scripts run!');
