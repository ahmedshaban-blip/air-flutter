const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function makeElement(id) {
  const listeners = {};
  const classSet = new Set();
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    disabled: false,
    dataset: {},
    style: {},
    children: [],
    classList: {
      add: (c) => classSet.add(c),
      remove: (c) => classSet.delete(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classSet.has(c)) classSet.delete(c);
          else classSet.add(c);
        } else if (force) {
          classSet.add(c);
        } else {
          classSet.delete(c);
        }
      },
      contains: (c) => classSet.has(c),
    },
    addEventListener: (ev, fn) => {
      (listeners[ev] = listeners[ev] || []).push(fn);
    },
    dispatchEvent: (evObj) => {
      for (const fn of listeners[evObj.type] || []) {
        fn(evObj);
      }
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild: (child) => {
      this.children && this.children.push(child);
    },
    get firstChild() {
      return null;
    },
  };
}

const elements = {};
const posted = [];
let renameInputStub = null;

const documentStub = {
  getElementById(id) {
    if (!elements[id]) elements[id] = makeElement(id);
    return elements[id];
  },
  createElement(tag) {
    return makeElement(tag);
  },
  querySelector(sel) {
    if (sel === '.device-rename-input') return renameInputStub;
    return null;
  },
  querySelectorAll() {
    return [];
  },
};

function attachInteractiveQueryStubs(containerEl, onRenameBtnCreated) {
  const renameListeners = {};
  const renameBtn = {
    dataset: { identity: 'serial:RK8X5QWSDZ', current: 'My Pixel' },
    addEventListener(ev, fn) {
      (renameListeners[ev] = renameListeners[ev] || []).push(fn);
    },
    click() {
      for (const fn of renameListeners.click || []) {
        fn({ stopPropagation() {} });
      }
    },
  };

  const inputListeners = {};
  const inputStub = {
    dataset: { identity: 'serial:RK8X5QWSDZ' },
    value: 'My Pixel',
    focused: false,
    selected: false,
    focus() {
      this.focused = true;
    },
    select() {
      this.selected = true;
    },
    addEventListener(ev, fn) {
      (inputListeners[ev] = inputListeners[ev] || []).push(fn);
    },
    pressKey(key) {
      for (const fn of inputListeners.keydown || []) {
        fn({
          key,
          preventDefault() {},
          stopPropagation() {},
        });
      }
    },
  };

  containerEl.querySelectorAll = (selector) => {
    if (selector === '[data-action="rename-device"]') {
      if (containerEl.innerHTML.includes('rename-device-btn')) {
        if (onRenameBtnCreated) onRenameBtnCreated(renameBtn);
        return [renameBtn];
      }
      return [];
    }
    return [];
  };

  containerEl.querySelector = (selector) => {
    if (selector === '.device-rename-input' && containerEl.innerHTML.includes('device-rename-input')) {
      renameInputStub = inputStub;
      return inputStub;
    }
    return null;
  };

  return { renameBtn, inputStub };
}

let messageHandler = null;
const windowStub = {
  addEventListener(ev, fn) {
    if (ev === 'message') messageHandler = fn;
  },
  AirFlutterModules: {
    wireHostDispatch({ applyState }) {
      windowStub.addEventListener('message', (event) => {
        if (event && event.data && event.data.type === 'state') {
          applyState(event.data.state);
        }
      });
    },
  },
};

const context = vm.createContext({
  window: windowStub,
  document: documentStub,
  acquireVsCodeApi: () => ({
    postMessage: (msg) => posted.push(msg),
  }),
  console,
  setTimeout,
  clearTimeout,
});

const jsSrc = fs.readFileSync(path.join(__dirname, '..', 'media', 'air-flutter.js'), 'utf8');
vm.runInContext(jsSrc, context);

assert.ok(messageHandler, 'webview must register window message listener');

const devicesList = documentStub.getElementById('devicesList');
const networkDevicesList = documentStub.getElementById('networkDevicesList');
const connectedHooks = attachInteractiveQueryStubs(devicesList);
const networkHooks = attachInteractiveQueryStubs(networkDevicesList);

// Simulate host posting connected + network devices including custom alias + model + ip:port
messageHandler({
  data: {
    type: 'state',
    state: {
      connectedDevices: [
        {
          id: '192.168.1.42:37415',
          name: 'My Pixel',
          alias: 'My Pixel',
          model: 'Pixel 7',
          identity: 'serial:RK8X5QWSDZ',
          endpoint: '192.168.1.42:37415',
          type: 'wireless',
          platform: 'android',
          status: 'device',
          source: 'adb',
          selected: true,
        },
        {
          id: 'emulator-5554',
          name: 'sdk_gphone64_x86_64',
          endpoint: 'emulator-5554',
          type: 'emulator',
          platform: 'android',
          status: 'device',
          source: 'adb',
          selected: false,
        },
      ],
      networkDevices: [
        {
          identity: 'serial:RK8X5QWSDZ',
          name: 'My Pixel',
          alias: 'My Pixel',
          model: 'Pixel 7',
          ip: '192.168.1.42',
          port: 37415,
          endpoint: '192.168.1.42:37415',
          status: 'connected',
          source: 'mdns',
          autoReconnect: true,
          remembered: true,
        },
      ],
      selectedDeviceId: '192.168.1.42:37415',
    },
  },
});

const badge = documentStub.getElementById('deviceCountBadge');
const select = documentStub.getElementById('deviceSelect');

assert.strictEqual(badge.textContent, '2', 'connected count badge should show 2');
assert.ok(devicesList.innerHTML.includes('My Pixel'), 'connected row should render alias');
assert.ok(devicesList.innerHTML.includes('Pixel 7'), 'connected row should render model metadata');
assert.ok(
  devicesList.innerHTML.includes('192.168.1.42:37415'),
  'connected row must keep ip:port visible',
);
assert.ok(devicesList.innerHTML.includes('rename-device-btn'), 'connected row with identity renders Rename button');
assert.ok(devicesList.innerHTML.includes('emulator-5554'), 'emulator row should render');
assert.ok(select.innerHTML.includes('192.168.1.42:37415'), 'device dropdown should include wireless device');

assert.ok(networkDevicesList.innerHTML.includes('My Pixel'), 'network row should render alias');
assert.ok(networkDevicesList.innerHTML.includes('Pixel 7'), 'network row should render model metadata');
assert.ok(
  networkDevicesList.innerHTML.includes('192.168.1.42:37415'),
  'network row must keep ip:port visible',
);
assert.ok(
  networkDevicesList.innerHTML.includes('rename-device-btn'),
  'network row with identity renders Rename button',
);

// Trigger Rename button click -> inline input appears -> Enter submits renameDevice
connectedHooks.renameBtn.click();
assert.ok(
  devicesList.innerHTML.includes('device-rename-input'),
  'clicking Rename should open inline rename input',
);
connectedHooks.inputStub.value = 'Home Samsung';
connectedHooks.inputStub.pressKey('Enter');

const renameMsg = posted.find((m) => m.command === 'renameDevice');
assert.ok(renameMsg, 'pressing Enter in rename input should post renameDevice');
assert.strictEqual(renameMsg.identity, 'serial:RK8X5QWSDZ');
assert.strictEqual(renameMsg.alias, 'Home Samsung');
assert.ok(
  !devicesList.innerHTML.includes('device-rename-input'),
  'inline rename input should close after Enter',
);

// Trigger Rename on network row -> Escape cancels cleanly without posting another renameDevice
const countBeforeEsc = posted.filter((m) => m.command === 'renameDevice').length;
networkHooks.renameBtn.click();
assert.ok(networkDevicesList.innerHTML.includes('device-rename-input'));
networkHooks.inputStub.pressKey('Escape');
assert.ok(!networkDevicesList.innerHTML.includes('device-rename-input'));
assert.strictEqual(
  posted.filter((m) => m.command === 'renameDevice').length,
  countBeforeEsc,
  'pressing Escape must cancel without posting renameDevice',
);

console.log('test-connected-section-render: OK');
