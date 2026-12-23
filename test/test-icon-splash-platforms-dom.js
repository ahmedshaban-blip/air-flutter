const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing six-platform availability, plan and payload in the panel...');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));

function mixin(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixin(FakeWebview, window.AirFlutterIconSplashModule);

window.HTMLElement.prototype.scrollIntoView = () => {};
const moduleInstance = new FakeWebview();
const sent = [];
moduleInstance.sendMessage = (command, payload) => sent.push({ command, payload });
moduleInstance.showToast = () => {};
moduleInstance.initIconSplash();
const byId = id => window.document.getElementById(id);
/** Arrays built inside the jsdom realm are not reference-equal to Node arrays. */
const plain = value => JSON.parse(JSON.stringify(value));

const FULL_REPORT = {
  targets: { android: true, ios: true, windows: true, macos: true, web: true, linux: true },
  folders: { android: true, ios: true, windows: true, macos: true, web: true, linux: true },
  reasons: {},
  generatable: ['android', 'ios', 'windows', 'macos', 'web', 'linux'],
  summary: 'This project has Android, iOS, Windows, macOS, Web, Linux. The studio can generate icons for Android, iOS, Windows, macOS, Web, Linux.'
};

const fullInfo = (overrides = {}) => ({
  appName: 'sample_app',
  hasAndroidTarget: true,
  hasIosTarget: true,
  hasWindowsTarget: true,
  hasMacosTarget: true,
  hasWebTarget: true,
  hasLinuxTarget: true,
  platformTargets: FULL_REPORT.targets,
  platformReport: FULL_REPORT,
  ...overrides
});

/** Stubs the canvas bakes and records what each mode asked for. */
function stubBakes() {
  const calls = { windows: [], macos: [], web: [], linux: [], android: [], ios: [] };
  moduleInstance.iconStudioState.foreground = {
    image: { width: 1024, height: 1024 },
    dataUrl: 'data:image/png;base64,SOURCE',
    analysis: { bounds: { left: 0.1, right: 0.9, top: 0.1, bottom: 0.9 } }
  };
  moduleInstance.iconStudioState.appearanceSlots = moduleInstance.iconStudioState.appearanceSlots || {};
  moduleInstance.bakePlatformIcon = (size, platform, kind, transform) => {
    const key = platform === 'windows' ? 'windows' : platform === 'web' ? 'web' : platform === 'all' ? 'linux' : platform;
    (calls[key] = calls[key] || []).push({ size, platform, kind, transform: { ...transform } });
    return `data:image/png;base64,BAKED-${platform}-${kind}-${size}`;
  };
  moduleInstance.bakeMacosIcon = size => {
    calls.macos.push({ size, platform: 'macos', kind: 'body' });
    return `data:image/png;base64,BAKED-macos-${size}`;
  };
  moduleInstance.bakeAppearanceIcon = (size, appearance) => `data:image/png;base64,BAKED-${appearance}-${size}`;
  moduleInstance.renderIconExport = (size, kind) => `data:image/png;base64,BAKED-${kind}-${size}`;
  return calls;
}

async function applyAndCapture() {
  sent.length = 0;
  // The host answers an apply with iconStudioApplied, which clears this flag; the
  // harness has no host, so it clears it the same way.
  moduleInstance.iconStudioState.applying = false;
  await moduleInstance.applyIconStudio();
  const apply = sent.find(message => message.command === 'applyIconStudio');
  assert.ok(apply, 'an applyIconStudio message was sent');
  return apply.payload;
}

let failed = false;
const check = (name, fn) => {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed = true;
    console.error(`  ✗ ${name}: ${error.message}`);
  }
};

(async () => {
  // --- A project with all six folders shows six live checkboxes ---
  moduleInstance.handleIconStudioProjectInfo(fullInfo());
  check('a six-platform project shows every checkbox, enabled and selected', () => {
    for (const platform of ['Android', 'Ios', 'Windows', 'Macos', 'Web', 'Linux']) {
      const box = byId(`deploy${platform}Checkbox`);
      const label = byId(`deploy${platform}Label`);
      assert.ok(box, `${platform} checkbox exists`);
      assert.strictEqual(box.disabled, false, `${platform} is enabled`);
      assert.strictEqual(box.checked, true, `${platform} is selected`);
      assert.strictEqual(label.hidden, false, `${platform} is visible`);
    }
  });
  check('the support line says what can be generated', () => {
    const support = byId('deployPlatformSupport');
    assert.strictEqual(support.hidden, false, 'the support line is shown');
    assert.match(support.textContent, /can generate icons for Android, iOS, Windows, macOS, Web, Linux/);
    assert.match(support.textContent, /\.desktop/, 'the Linux note explains where its icon comes from');
  });

  // --- An Android-only project hides the platforms it does not have ---
  const androidOnlyReport = {
    targets: { android: true, ios: false, windows: false, macos: false, web: false, linux: false },
    folders: { android: true, ios: false, windows: false, macos: false, web: false, linux: false },
    reasons: {},
    generatable: ['android'],
    summary: 'This project has Android. The studio can generate icons for Android. Not available: iOS (this project has no ios/ folder); Windows (this project has no windows/ folder).'
  };
  moduleInstance.handleIconStudioProjectInfo({
    appName: 'android_app',
    hasAndroidTarget: true,
    hasIosTarget: false,
    platformTargets: androidOnlyReport.targets,
    platformReport: androidOnlyReport
  });
  check('an Android-only project hides the five platforms it lacks', () => {
    assert.strictEqual(byId('deployAndroidCheckbox').disabled, false, 'Android stays live');
    for (const platform of ['Ios', 'Windows', 'Macos', 'Web', 'Linux']) {
      const box = byId(`deploy${platform}Checkbox`);
      assert.strictEqual(box.disabled, true, `${platform} is disabled`);
      assert.strictEqual(box.checked, false, `${platform} is unchecked`);
      assert.strictEqual(byId(`deploy${platform}Label`).hidden, true, `${platform} is hidden`);
    }
    assert.match(byId('deployPlatformSupport').textContent, /Not available: iOS/);
  });

  // --- A folder without its target path stays visible but disabled, with a reason ---
  const stubReport = {
    targets: { android: true, ios: false, windows: false, macos: false, web: false, linux: false },
    folders: { android: true, ios: false, windows: true, macos: false, web: false, linux: false },
    reasons: { windows: 'the windows/ folder exists but windows/runner/resources is missing' },
    generatable: ['android'],
    summary: 'This project has Android, Windows. The studio can generate icons for Android. Not available: Windows (the windows/ folder exists but windows/runner/resources is missing).'
  };
  moduleInstance.handleIconStudioProjectInfo({
    appName: 'stub_windows',
    hasAndroidTarget: true,
    hasIosTarget: false,
    platformTargets: stubReport.targets,
    platformReport: stubReport
  });
  check('a windows/ folder without runner/resources is visible, disabled, and explained', () => {
    assert.strictEqual(byId('deployWindowsLabel').hidden, false, 'the Windows row is still visible');
    assert.strictEqual(byId('deployWindowsCheckbox').disabled, true, 'the Windows checkbox is disabled');
    assert.strictEqual(byId('deployWindowsCheckbox').checked, false, 'the Windows checkbox is not selected');
    assert.match(byId('deployPlatformSupport').textContent, /windows\/runner\/resources is missing/);
  });

  // --- The native payload carries every selected platform ---
  moduleInstance.handleIconStudioProjectInfo(fullInfo());
  const calls = stubBakes();
  const nativePayload = await applyAndCapture();
  check('the native payload asks for all six platforms', () => {
    assert.strictEqual(nativePayload.mode, 'native');
    assert.strictEqual(nativePayload.applyAndroid, true);
    assert.strictEqual(nativePayload.applyIos, true);
    assert.strictEqual(nativePayload.applyWindows, true);
    assert.strictEqual(nativePayload.applyMacos, true);
    assert.strictEqual(nativePayload.applyWeb, true);
    assert.strictEqual(nativePayload.applyLinux, true);
  });
  check('the Windows payload holds all ten .ico sizes', () => {
    assert.deepStrictEqual(
      plain(nativePayload.windowsIcons.map(icon => icon.size)),
      [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
    );
    for (const icon of nativePayload.windowsIcons) {
      assert.match(icon.base64Png, new RegExp(`BAKED-windows-foreground-${icon.size}$`));
    }
  });
  check('the macOS payload holds the ten slots over seven files', () => {
    assert.strictEqual(nativePayload.macosIcons.length, 10, 'ten slots');
    assert.deepStrictEqual(
      plain([...new Set(nativePayload.macosIcons.map(icon => icon.filename))].sort()),
      ['app_icon_1024.png', 'app_icon_128.png', 'app_icon_16.png', 'app_icon_256.png', 'app_icon_32.png', 'app_icon_512.png', 'app_icon_64.png'],
      'seven distinct files'
    );
    for (const icon of nativePayload.macosIcons) {
      assert.strictEqual(icon.base64Png, `data:image/png;base64,BAKED-macos-${icon.size * icon.scale}`);
    }
  });
  check('the web payload holds five files at the right sizes', () => {
    const web = nativePayload.webIcons;
    assert.deepStrictEqual(plain(Object.keys(web).sort()), ['favicon', 'icon192', 'icon512', 'maskable192', 'maskable512']);
    assert.match(web.icon192, /BAKED-web-foreground-192$/);
    assert.match(web.icon512, /BAKED-web-foreground-512$/);
    assert.match(web.maskable512, /BAKED-web-foreground-512$/);
    assert.match(web.favicon, /BAKED-web-foreground-16$/);
  });
  check('the Linux payload holds eight sizes and the chosen folder', () => {
    assert.deepStrictEqual(plain(nativePayload.linuxIcons.map(icon => icon.size)), [16, 24, 32, 48, 64, 128, 256, 512]);
    assert.strictEqual(nativePayload.linuxIconDir, 'linux/icons');
  });
  check('the macOS bake is the body-bearing one, not a plain foreground', () => {
    assert.ok(calls.macos.some(call => call.size === 1024 && call.kind === 'body'), 'macOS is baked through bakeMacosIcon');
  });

  // --- Unchecking a platform drops it from the payload ---
  byId('deployMacosCheckbox').checked = false;
  byId('deployWindowsCheckbox').checked = false;
  const withoutDesktop = await applyAndCapture();
  check('an unchecked platform is not baked or sent', () => {
    assert.strictEqual(withoutDesktop.applyMacos, false);
    assert.strictEqual(withoutDesktop.applyWindows, false);
    assert.strictEqual(withoutDesktop.macosIcons, undefined);
    assert.strictEqual(withoutDesktop.windowsIcons, undefined);
    assert.strictEqual(withoutDesktop.applyWeb, true, 'the still-checked platform is untouched');
  });
  byId('deployMacosCheckbox').checked = true;
  byId('deployWindowsCheckbox').checked = true;

  // --- A custom Linux folder is passed through ---
  byId('linuxIconDirInput').value = 'assets/linux_icons';
  const customDir = await applyAndCapture();
  check('the Linux folder field reaches the payload', () => {
    assert.strictEqual(customDir.linuxIconDir, 'assets/linux_icons');
  });
  byId('linuxIconDirInput').value = 'linux/icons';

  // --- Package mode: Linux off, the rest configured ---
  window.document.querySelector('input[name="iconDeploymentMode"][value="packages"]').checked = true;
  moduleInstance.syncPlatformCheckboxStates();
  check('package mode turns Linux off and says why', () => {
    const linuxBox = byId('deployLinuxCheckbox');
    assert.strictEqual(linuxBox.disabled, true, 'Linux is disabled in package mode');
    assert.strictEqual(linuxBox.checked, false, 'Linux is unchecked in package mode');
    assert.strictEqual(byId('linuxIconDirRow').hidden, true, 'the Linux folder field hides with it');
  });
  const packagePayload = await applyAndCapture();
  check('package mode sends no Linux payload', () => {
    assert.strictEqual(packagePayload.mode, 'packages');
    assert.strictEqual(packagePayload.applyLinux, false);
    assert.strictEqual(packagePayload.linuxIcons, undefined);
  });
  check('package mode writes the three platform config blocks', () => {
    const config = moduleInstance.collectLauncherIconsConfig();
    assert.strictEqual(config.windows.generate, true);
    assert.strictEqual(config.windows.icon_size, 256);
    assert.strictEqual(config.windows.image_path, 'assets/air_flutter_icon/icon_windows.png');
    assert.strictEqual(config.macos.generate, true);
    assert.strictEqual(config.macos.image_path, 'assets/air_flutter_icon/icon_macos.png');
    assert.strictEqual(config.web.generate, true);
    assert.strictEqual(config.web.image_path, 'assets/air_flutter_icon/icon_web.png');
    assert.strictEqual(config.linux, undefined, 'no linux block is invented');
  });

  // --- Both modes bake each platform with the same transform ---
  check('both modes bake each platform from the same transform', () => {
    const nativeWindows = calls.windows.find(call => call.size === 256);
    const packageWindows = calls.windows.find(call => call.size === 1024);
    assert.ok(nativeWindows && packageWindows, 'both modes baked a Windows master');
    assert.deepStrictEqual(plain(packageWindows.transform), plain(nativeWindows.transform), 'the Windows transform is identical');
    const nativeWeb = calls.web.find(call => call.size === 512);
    const packageWeb = calls.web.find(call => call.size === 1024);
    assert.ok(nativeWeb && packageWeb, 'both modes baked a Web master');
    assert.deepStrictEqual(plain(packageWeb.transform), plain(nativeWeb.transform), 'the Web transform is identical');
    assert.ok(calls.macos.some(call => call.size === 1024), 'both modes bake the macOS body at 1024');
  });

  // --- The review plan lists the new platforms ---
  window.document.querySelector('input[name="iconDeploymentMode"][value="native"]').checked = true;
  moduleInstance.syncPlatformCheckboxStates();
  moduleInstance.openIconReview();
  check('the review plan names Windows, macOS, Web and Linux', () => {
    const items = [...window.document.querySelectorAll('#iconReviewList li')].map(li => li.textContent).join('\n');
    assert.match(items, /app_icon\.ico/);
    assert.match(items, /AppIcon\.appiconset/);
    assert.match(items, /manifest\.json/);
    assert.match(items, /hicolor/);
    const summary = byId('iconReviewSummary').textContent;
    assert.match(summary, /Android, iOS, Windows, macOS, Web and Linux/);
  });

  if (failed) process.exit(1);
  console.log('✅ Panel platform test passed!');
})();
