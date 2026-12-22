const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 A per-platform artwork pick must survive a reload...');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-artwork-reload-'));
const write = (relativePath, content) => {
  const absolute = path.join(work, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
};

// A project that already has an icon, so a platform can pick it in place.
const PROJECT_ICON = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
write('pubspec.yaml', 'name: reload_demo\n');
write('assets/windows-mark.png', PROJECT_ICON);
write('assets/web-mark.png', PROJECT_ICON);

const service = new IconSplashStudioService();

// The panel sends a Windows pick that came from the project (path, no copy) and a
// Web pick that was uploaded in the session (base64, stored next to the sidecar).
service.saveIconRecord(
  work,
  {
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    backgroundMode: 'color',
    backgroundColorHex: '#FFFFFF',
    gradientStops: [],
    gradientAngle: 180,
    configTarget: 'pubspec'
  },
  {
    foregroundBase64: PROJECT_ICON.toString('base64'),
    platformArtwork: {
      windows: { projectPath: 'assets/windows-mark.png' },
      web: { base64: PROJECT_ICON.toString('base64') }
    }
  }
);

// A fresh service instance stands in for the next panel session: it reads the
// sidecar from disk, not anything left in memory.
const reopened = new IconSplashStudioService();
const state = reopened.readState(work);
assert.ok(state.icon, 'the icon record is stored');
assert.strictEqual(
  state.icon.platformArtwork?.windows?.imagePath,
  'assets/windows-mark.png',
  'a project pick is remembered as its project path, not a copy'
);
const storedWeb = state.icon.platformArtwork?.web?.imagePath;
assert.ok(storedWeb && storedWeb.startsWith('.air-flutter/icon-splash/'), 'an upload is stored next to the sidecar');

// Both must still resolve to bytes the panel can draw after the reload.
for (const target of ['windows', 'web']) {
  const imagePath = state.icon.platformArtwork[target].imagePath;
  const image = reopened.readStateImage(work, imagePath);
  assert.ok(image.base64 && image.bytes > 0, `${target} artwork still resolves to bytes after a reload`);
}
assert.strictEqual(
  reopened.readStateImage(work, state.icon.platformArtwork.windows.imagePath).base64,
  PROJECT_ICON.toString('base64'),
  'the project pick still points at the project file itself'
);

// Linking a platform back to All must clear its stored pick, so the chain means
// what it says across sessions too.
reopened.saveIconRecord(
  work,
  {
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    backgroundMode: 'color',
    backgroundColorHex: '#FFFFFF',
    gradientStops: [],
    gradientAngle: 180,
    configTarget: 'pubspec'
  },
  { platformArtwork: { windows: { linked: true } } }
);
const relinked = new IconSplashStudioService().readState(work);
assert.strictEqual(relinked.icon.platformArtwork?.windows, undefined, 'linking back to All drops the stored Windows pick');
assert.ok(relinked.icon.platformArtwork?.web?.imagePath, 'the untouched Web pick stays');

console.log('✅ per-platform picks persist, resolve after a reload, and clear when relinked');
