/**
 * Pairing without a cable has no precondition.
 *
 * Android 11+ pairs with `adb pair <host>:<port> <code>` and nothing else: no
 * USB connection, no device in a list, no discovery result. A user who is told
 * otherwise goes looking for a cable and concludes the feature is broken, which
 * is exactly what happened at 22:58 on a real handset.
 *
 * This test pins the three places a precondition could come back:
 *   1. the pair button must never ship disabled,
 *   2. the pairing handler must not read device or discovery state,
 *   3. no user-facing copy may claim USB is required for wireless debugging.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const shell = read('src/controllers/flutter-panel-controller/views/panel/panelShellHtml.ts');
const ops = read('src/controllers/flutter-panel-controller/FlutterPanelControllerDeviceOps.ts');
const dispatch = read('src/controllers/flutter-panel-controller/FlutterPanelControllerDispatch.ts');
const webview = read('media/air-flutter.js');

console.log('--- 1. the pair button is not gated on a device');

const buttonTag = /<button[^>]*id="pairDeviceBtn"[^>]*>/.exec(shell);
assert.ok(buttonTag, 'FAIL: #pairDeviceBtn is gone from the pairing card.');
assert.ok(
  !/\bdisabled\b/.test(buttonTag[0]),
  'FAIL: #pairDeviceBtn ships with a disabled attribute, so a phone that has not been discovered yet cannot be paired.'
);
// The only place the button may be disabled is the click handler, while adb is
// working. Any other write means something else is gating it on device state.
const bindBody = /bindPairingCard\(\) \{([\s\S]*?)\n    renderPairResult/.exec(webview);
assert.ok(bindBody, 'FAIL: bindPairingCard is gone from the webview.');
assert.strictEqual(
  (bindBody[1].match(/\.disabled = true/g) || []).length,
  1,
  'FAIL: the pairing click handler does not disable the button exactly once.'
);
assert.ok(
  bindBody[1].includes('button.disabled = true;'),
  'FAIL: the one disable is not the pair button itself.'
);
assert.ok(
  /renderPairResult[\s\S]{0,400}button.disabled = false;/.test(webview),
  'FAIL: the pair button is never re-enabled after adb answers.'
);

console.log('--- 2. the handler reads only what the user typed');

const handler = /protected async handlePairDevice\(([\s\S]*?)\n  }\n/.exec(ops);
assert.ok(handler, 'FAIL: handlePairDevice is gone.');
const body = handler[0];
for (const forbidden of ['connectedDevices', 'activeDevice', 'currentDevice', 'discoverNetworkDevices', 'this.devices']) {
  assert.ok(
    !body.includes(forbidden),
    'FAIL: handlePairDevice reads ' + forbidden + ', so pairing depends on device state that Android does not require.'
  );
}
assert.ok(
  /pairDevice\(host, port, code\)/.test(body),
  'FAIL: handlePairDevice no longer calls pairDevice with the typed host, port and code.'
);
assert.ok(
  /case 'pairDevice':[\s\S]{0,200}handlePairDevice\(message\.host, message\.port, message\.code, message\.connectPort\)/.test(dispatch),
  'FAIL: the pairDevice message is not routed straight to handlePairDevice with the four typed values.'
);
assert.ok(
  /host: value\('pairHostInput'\),[\s\S]{0,200}port: value\('pairPortInput'\),[\s\S]{0,200}code: value\('pairCodeInput'\),[\s\S]{0,200}connectPort: value\('pairConnectPortInput'\)/.test(webview),
  'FAIL: the webview no longer sends the four fields the user typed.'
);

console.log('--- 3. no copy claims a cable is required');

const copy = shell + dispatch;
const lies = [
  'pair it once over USB first',
  'to enable wireless ADB',
  'plug the phone in via USB once',
  'USB to enable wireless',
];
for (const lie of lies) {
  assert.ok(
    !copy.includes(lie),
    'FAIL: the panel still tells the user "' + lie + '". Android 11+ wireless debugging needs no cable at any point.'
  );
}
assert.ok(
  /no cable/i.test(shell),
  'FAIL: the pairing card no longer says a cable is not needed, which is the one thing a stuck user has to read.'
);

console.log('--- 4. a pairing attempt can never leave the panel loading');

const manager = read('src/domain/android-device-manager/index.ts');

// A bounded timeout on the adb call itself, and the constant has to be sane.
assert.ok(
  /const PAIR_TIMEOUT_MS = (\d+)/.test(manager),
  'FAIL: the pairing adb call has no named timeout.'
);
const pairTimeout = Number(/const PAIR_TIMEOUT_MS = (\d+)/.exec(manager)[1]);
assert.ok(
  pairTimeout > 0 && pairTimeout <= 30000,
  'FAIL: PAIR_TIMEOUT_MS is ' + pairTimeout + 'ms. A pairing attempt has to end inside half a minute or the person watching the spinner has been told nothing.'
);
assert.ok(
  /runADB\(\s*\['pair',[\s\S]{0,140}?PAIR_TIMEOUT_MS/.test(manager),
  'FAIL: the adb pair call does not use PAIR_TIMEOUT_MS.'
);

// The expiry message has to name the causes, not say "failed".
const expiry = /did not finish pairing[\s\S]{0,600}?pairing dialog closed[\s\S]{0,400}?key-exchange[\s\S]{0,400}?stale connection/.exec(manager);
assert.ok(expiry, 'FAIL: the pairing timeout message does not name the four likely causes.');

// adb's own words reach the user.
assert.ok(
  /adb said: \$\{lastLine\}/.test(manager),
  "FAIL: a failure message drops adb's own last line, so nobody can act on it."
);
assert.ok(
  (manager.match(/\$\{suffix\}/g) || []).length >= 4,
  'FAIL: not every translated pairing failure carries the raw adb line.'
);

// The webview watchdog, and the fact that every result clears it.
assert.ok(
  /this\.pairWatchdog = setTimeout\(\(\) => \{[\s\S]{0,400}?renderPairResult\(\{[\s\S]{0,200}?ok: false/.test(webview),
  'FAIL: the pairing card has no watchdog, so a host that never answers leaves the button spinning for ever.'
);
const watchdogMs = Number(/\}, (\d+)\);\s*this\.sendMessage\('pairDevice'/.exec(webview)?.[1] || 0);
assert.ok(
  watchdogMs >= 60000 && watchdogMs <= 180000,
  'FAIL: the pairing watchdog is ' + watchdogMs + 'ms. It has to be longer than a working pairing (about 80 s worst case) and shorter than a user gives up.'
);
assert.ok(
  /renderPairResult\(message\) \{\s*clearTimeout\(this\.pairWatchdog\)/.test(webview),
  'FAIL: renderPairResult does not clear the watchdog, so a late timer would overwrite a real result.'
);

// Progress between the steps, so the wait is not a blank spinner.
assert.ok(
  /command: 'pairProgress'/.test(read('src/controllers/flutter-panel-controller/FlutterPanelControllerDeviceOps.ts')),
  'FAIL: the host does not post pairing progress between its steps.'
);
assert.ok(
  /command === 'pairProgress'/.test(webview) && /renderPairProgress\(message\) \{/.test(webview),
  'FAIL: the webview does not render pairing progress.'
);

console.log('✅ pairing without a cable: no device precondition, no USB copy, no unbounded wait');

