/**
 * The panel shows the phone, not adb's vocabulary.
 *
 * His row read `adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp` as the phone's
 * name. The transport string belongs behind a details line; the row says
 * Wireless or USB, plus the address when the address is the useful part.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const panel = fs.readFileSync(path.join(root, 'media', 'air-flutter.js'), 'utf8');
const sidebar = fs.readFileSync(path.join(root, 'media', 'sidebar.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'media', 'css', 'components.css'), 'utf8');

// The row uses the friendly description, never the raw id.
assert.ok(panel.includes('this.describeDeviceAddress(device)'),
  'the panel row must describe the connection in human terms');
assert.ok(!panel.includes('${this.escapeHtml(device.id)} · ${this.escapeHtml(device.transport)}'),
  'the row must not print the raw serial next to the raw transport string');
assert.ok(panel.includes('renderDeviceDetails(device)'), 'the raw values live behind a details line');
assert.ok(panel.includes('<details class="device-details"><summary>Details</summary>'),
  'the details line is a real disclosure, not a second line of jargon');
assert.ok(css.includes('.device-details'), 'the details line is styled');

// The rule itself: an ip:port address is shown, an mDNS service name is not.
assert.ok(panel.includes('return /^\\d{1,3}(\\.\\d{1,3}){3}:\\d+$/.test(id) ? `Wireless ${id}` : \'Wireless\''),
  'the address is shown only when it is an ip:port, and the row says Wireless otherwise');
assert.ok(panel.includes("return 'Emulator'") && panel.includes("return 'USB'"),
  'USB and emulator connections are named plainly');

// The sidebar picker follows the same rule.
assert.ok(sidebar.includes('isAddress(device.id)'), 'the sidebar picker applies the same rule');

console.log('✅ Device display names verified');
