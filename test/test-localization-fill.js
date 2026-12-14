// Localization: filling every missing key from the template in one pass.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalizationStudioService } = require('../out/domain/localization-studio');

console.log('🧪 Testing localization fill-all-missing...');
let passed = 0;
async function okAsync(label, fn) { await fn(); passed += 1; console.log(`  ✓ ${label}`); }

function mkProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-l10n-'));
  const dir = path.join(root, 'lib', 'l10n');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'l10n.yaml'), 'arb-dir: lib/l10n\ntemplate-arb-file: app_en.arb\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'app_en.arb'), JSON.stringify({
    '@@locale': 'en',
    greeting: 'Hello',
    '@greeting': { description: 'Shown on the home screen' },
    farewell: 'Bye'
  }, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, 'app_es.arb'), JSON.stringify({
    '@@locale': 'es',
    greeting: 'Hola'
  }, null, 2), 'utf8');
  return { root, dir };
}

(async () => {
  await okAsync('every missing key lands in the locale, in one pass', async () => {
    const { root, dir } = mkProject();
    const service = new LocalizationStudioService();
    const result = service.fillMissingFromTemplate(root);
    assert.ok(result.ok, result.message);
    assert.strictEqual(result.filled, 1, JSON.stringify(result));
    assert.deepStrictEqual(result.byLocale, { es: 1 });
    const es = JSON.parse(fs.readFileSync(path.join(dir, 'app_es.arb'), 'utf8'));
    assert.strictEqual(es.farewell, 'Bye', 'the missing key was not copied');
    assert.strictEqual(es.greeting, 'Hola', 'an existing translation was overwritten');
    assert.ok(es['@farewell'] === undefined, 'no metadata should be invented');
  });

  await okAsync('the template locale is never rewritten', async () => {
    const { root, dir } = mkProject();
    const before = fs.readFileSync(path.join(dir, 'app_en.arb'), 'utf8');
    new LocalizationStudioService().fillMissingFromTemplate(root);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'app_en.arb'), 'utf8'), before);
  });

  await okAsync('a second run fills nothing and says so', async () => {
    const { root } = mkProject();
    const service = new LocalizationStudioService();
    service.fillMissingFromTemplate(root);
    const second = service.fillMissingFromTemplate(root);
    assert.strictEqual(second.filled, 0);
    assert.ok(/Nothing missing/.test(second.message), second.message);
  });

  console.log(`\n✅ Localization fill: ${passed} checks passed`);
})().catch(error => {
  console.error('\n❌ Localization fill failed:', error && error.message ? error.message : error);
  process.exitCode = 1;
});
