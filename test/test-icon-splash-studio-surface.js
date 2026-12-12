/**
 * Icon & splash studio domain surface - pins the service's public shape.
 *
 * Wave 1 splits src/domain/icon-splash-studio/index.ts (2182 lines) by concern. The
 * split may move a type or a method into another file, but nothing may disappear or be
 * renamed: the panel handler and eight test suites import these names.
 *
 * The test reads the sources rather than the compiled output, so it keeps passing as the
 * file is divided, and only fails when a name is actually lost.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = process.cwd();
const domainDir = path.join(repoRoot, 'src', 'domain', 'icon-splash-studio');

const EXPECTED_EXPORTS = [
  'Android12Config', 'AndroidDensity', 'ConfigConflict', 'ConfigTarget',
  'DiscoveredProjectAssets', 'DiscoveredProjectIcon', 'DiscoveredProjectSplash',
  'GradientStopRecord', 'IconAppearance', 'IconAppearanceSlotRecord', 'IconAssetRecord',
  'IconBackgroundMode', 'IconDensityData', 'IconSplashState', 'IconSplashStudioService',
  'IconStudioApplyOptions', 'IconStudioApplyResult', 'IosIconData',
  'LauncherIconsConfig', 'LauncherIconsConfigOptions', 'LauncherIconsMacosConfig',
  'LauncherIconsWebConfig', 'LauncherIconsWindowsConfig', 'NativeIconPayload',
  'NativeSplashConfigOptions', 'SplashAssetRecord', 'SplashBackgroundFit',
  'SplashConfig', 'SplashCornerMode', 'SplashCornerRadii', 'SplashStudioApplyOptions',
];

const EXPECTED_MEMBERS = [
  'adaptiveXml', 'androidIconPath', 'applyIconStudio', 'asRecord', 'assertDensitySet',
  'assertPngSize', 'blockEnd', 'buildDefaultSplashConfig', 'clearAssetRecord',
  'collectIconTargetFiles', 'configureFlutterLauncherIcons', 'configureFlutterNativeSplash',
  'configureSplashConfig', 'configuredPath', 'createBackup', 'discoverProjectAssets',
  'discoverProjectIcon', 'discoverProjectSplash', 'ensureBackupIgnored', 'ensureStateIgnored',
  'getPlatformTargets', 'getProjectInfo', 'hasTopLevelBlock', 'imageDataUrl',
  'isMeaningfulNativeSplash', 'listBackups', 'mergeManagedSplashConfig', 'normalizeHexColor',
  'normalizeRelativePath', 'prepareSplashStudio', 'projectRelativePath', 'pruneBackups',
  'readState', 'readStateImage', 'readYamlFile', 'removeConflictingBlock',
  'removeStateImages', 'removeTopLevelBlock', 'replaceTopLevelBlock', 'resolveProjectFile',
  'resolveReusableIconPaths', 'restoreBackup', 'restoreLatestBackup', 'restoreManifest',
  'reuseExistingPath', 'saveIconRecord', 'saveSplashRecord', 'serializeLauncherIconsConfig',
  'serializeSplashConfig', 'stateFilePath', 'stateImageSize', 'storeStateImage',
  'stripBase64Header', 'topLevelBlockStarts', 'updateAndroidBackgroundColor',
  'validateConvertedIcon', 'writeAndroidIcons', 'writeBase64File', 'writeIosIcons',
  'writeNativeAndroid', 'writeNativeIos', 'writePackageIconAssets', 'writePubspecSafely',
  'writeStandaloneConfigFile', 'writeState', 'writeTextFile',
];

function domainFiles() {
  const files = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.ts')) files.push(full);
    }
  };
  walk(domainDir);
  return files.sort();
}

console.log('🧪 Testing the icon & splash studio domain surface...');

const files = domainFiles();
assert.ok(files.length > 0, 'the icon-splash-studio domain must have at least one file');

const exported = new Set();
const members = new Set();
const keywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'else', 'do', 'try', 'function']);

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/^export\s+(?:declare\s+)?(?:type|interface|class|function|const|enum)\s+([A-Za-z0-9_$]+)/gm)) {
    exported.add(match[1]);
  }
  for (const line of source.split('\n')) {
    const m = /^ {2}(?:public\s+|private\s+|protected\s+)?(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(line);
    if (m && !keywords.has(m[1]) && m[1] !== 'constructor') members.add(m[1]);
  }
}

const missingExports = EXPECTED_EXPORTS.filter((name) => !exported.has(name));
const missingMembers = EXPECTED_MEMBERS.filter((name) => !members.has(name));

if (missingExports.length || missingMembers.length) {
  console.error('❌ Names disappeared from the icon & splash studio domain');
  if (missingExports.length) console.error('  missing exports:', missingExports.join(', '));
  if (missingMembers.length) console.error('  missing members:', missingMembers.join(', '));
  process.exit(1);
}

console.log(`  ✓ ${EXPECTED_EXPORTS.length} exported names and ${EXPECTED_MEMBERS.length} service members still resolve`);
console.log(`  ✓ collected from ${files.length} file(s) under src/domain/icon-splash-studio/`);
console.log('✅ Icon & splash studio domain surface pinned');
