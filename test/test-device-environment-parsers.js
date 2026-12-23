/**
 * The badges read these parsers. Each one used to pick the wrong line, so the
 * UI showed values the device never had: a physical density as an "override",
 * a locale property that is empty on an untouched phone, and a "(Simulated)"
 * marker that could never appear.
 */
const assert = require('assert');
const {
  parseDensityOverride,
  parsePhysicalDensity,
  parseBatteryLevel,
  isBatteryOverridden,
  parseNightMode,
  parseAmGetConfigLocale,
  normalizeLocaleTag,
  localeMatches
} = require('../out/domain/device-environment/adb-output');
const { DeviceEnvironmentService } = require('../out/domain/device-environment');
const {
  parseFontScale,
  parseBatteryLevelInput,
  parseDensityInput,
  parseRotationInput,
  parseLocaleInput,
  parseBooleanInput
} = require('../out/domain/device-environment/validation');

(async () => {
  console.log('🧪 Testing Device Environment parsers and input validation...');

  // --- density: physical only means "Default", never an override ------------
  const physicalOnly = 'Physical density: 440\n';
  assert.strictEqual(parseDensityOverride(physicalOnly), null, 'a physical density is not an override');
  assert.strictEqual(parsePhysicalDensity(physicalOnly), 440);
  assert.strictEqual(parseDensityOverride('Physical density: 440\nOverride density: 480\n'), 480);

  // --- battery --------------------------------------------------------------
  const simulated = [
    'Current Battery Service state:',
    '  status: 3',
    '  level: 12',
    "  UPDATES STOPPED -- use 'reset' to restart"
  ].join('\n');
  assert.strictEqual(parseBatteryLevel(simulated), 12);
  assert.strictEqual(isBatteryOverridden(simulated), true, 'the real dumpsys wording marks a simulated battery');
  assert.strictEqual(isBatteryOverridden('  level: 100\n'), false);
  assert.strictEqual(isBatteryOverridden('  updates: false\n'), true, 'older wording still counts');

  // --- night mode -----------------------------------------------------------
  assert.strictEqual(parseNightMode('Night mode: yes'), true);
  assert.strictEqual(parseNightMode('Night mode: no'), false);
  assert.strictEqual(parseNightMode('something else'), null);

  // --- locale ---------------------------------------------------------------
  assert.strictEqual(parseAmGetConfigLocale('config: en-rUS-ldltr-sw411dp-w411dp-h411dp'), 'en-US');
  assert.strictEqual(parseAmGetConfigLocale('config: ar-rEG-ldltr-sw411dp'), 'ar-EG');
  assert.strictEqual(parseAmGetConfigLocale('config: fr-ldltr-sw411dp'), 'fr');
  assert.strictEqual(parseAmGetConfigLocale('no config here'), null);
  assert.strictEqual(normalizeLocaleTag(' ar_eg '), 'ar-EG');
  assert.strictEqual(normalizeLocaleTag('en'), 'en');
  assert.strictEqual(normalizeLocaleTag('not a tag!'), null);
  assert.strictEqual(localeMatches('en', 'en-US'), true);
  assert.strictEqual(localeMatches('en-GB', 'en-US'), false);
  assert.strictEqual(localeMatches('ar-EG', 'ar-eg'), true);

  // --- getState reads the locale the setter actually changes ----------------
  const calls = [];
  const runner = async (_exe, args) => {
    const command = args.slice(3).join(' ');
    calls.push(command);
    const ok = stdout => ({ stdout, stderr: '', exitCode: 0 });
    if (command === 'settings get system font_scale') return ok('1.15');
    if (command === 'cmd uimode night') return ok('Night mode: yes');
    if (command === 'dumpsys battery') return ok('  status: 2\n  level: 44\n  UPDATES STOPPED');
    if (command === 'cmd locale get') return ok('ar-EG');
    if (command === 'wm density') return ok('Physical density: 440');
    if (command === 'settings get system accelerometer_rotation') return ok('0');
    if (command === 'settings get system user_rotation') return ok('1');
    return { stdout: '', stderr: '', exitCode: 0 };
  };
  const state = await new DeviceEnvironmentService(async () => 'adb', runner).getState('device-1');
  assert.deepStrictEqual(state, {
    fontScale: 1.15,
    isDarkMode: true,
    batteryLevel: 44,
    isBatteryOverridden: true,
    locale: 'ar-EG',
    density: null,
    rotation: 1
  });
  assert.ok(calls.includes('cmd locale get'), 'the locale comes from the locale service, not an empty property');

  // --- a device that answers nothing is an error, not a default state -------
  const deadRunner = async () => ({ stdout: '', stderr: '', errorMessage: 'device offline', exitCode: 1 });
  await assert.rejects(
    () => new DeviceEnvironmentService(async () => 'adb', deadRunner).getState('device-1'),
    /every command failed/
  );

  // --- validation: NaN never reaches the device ----------------------------
  assert.throws(() => parseFontScale('NaN'), /must be a number/);
  assert.throws(() => parseFontScale('abc'), /must be a number/);
  assert.throws(() => parseFontScale(undefined), /must be a number/);
  assert.strictEqual(parseFontScale(1.3), 1.3);
  assert.strictEqual(parseFontScale(0.5), 0.5);
  assert.strictEqual(parseFontScale(3), 3);
  // Out of range is refused, never clamped: a clamped write is a value nobody asked for.
  assert.throws(() => parseFontScale(4), /must be between 0.5 and 3/);
  assert.throws(() => parseFontScale('0.2'), /must be between 0.5 and 3/);

  assert.throws(() => parseBatteryLevelInput(NaN), /must be a number/);
  assert.strictEqual(parseBatteryLevelInput('55'), 55);
  assert.strictEqual(parseBatteryLevelInput(1), 1);
  assert.strictEqual(parseBatteryLevelInput(100), 100);
  assert.throws(() => parseBatteryLevelInput(0), /must be between 1 and 100/);
  assert.throws(() => parseBatteryLevelInput(140), /must be between 1 and 100/);

  assert.throws(() => parseDensityInput('wide'), /must be a number/);
  assert.strictEqual(parseDensityInput('reset'), 'reset');
  assert.strictEqual(parseDensityInput(480), 480);
  assert.strictEqual(parseDensityInput(100), 100);
  assert.strictEqual(parseDensityInput(800), 800);
  assert.throws(() => parseDensityInput(50), /must be between 100 and 800/);
  assert.throws(() => parseDensityInput(900), /must be between 100 and 800/);

  assert.strictEqual(parseRotationInput('auto'), 'auto');
  assert.strictEqual(parseRotationInput(0), 0);
  assert.strictEqual(parseRotationInput(3), 3);
  assert.throws(() => parseRotationInput(4), /must be 0, 1, 2, 3 or auto/);
  assert.throws(() => parseRotationInput('sideways'), /must be a number/);

  assert.strictEqual(parseLocaleInput(' ar-eg '), 'ar-EG');
  assert.throws(() => parseLocaleInput('ar EG; rm -rf /'), /not a locale tag/);

  assert.strictEqual(parseBooleanInput(true, 'Night mode'), true);
  assert.strictEqual(parseBooleanInput('false', 'Night mode'), false);
  assert.throws(() => parseBooleanInput('maybe', 'Night mode'), /must be true or false/);

  console.log('✅ Device Environment parser and validation tests passed!');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
