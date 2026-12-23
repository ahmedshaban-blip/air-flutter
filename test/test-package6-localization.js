/**
 * Package 6 — a missing translation stays missing.
 *
 * A blank value used to be written as `""` and then counted as translated, so
 * the key left the missing list while the app still had no string. l10n.yaml
 * was parsed with unanchored regexes (a commented-out line redirected the whole
 * studio), and an unparseable ARB was dropped without a word.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalizationStudioService, isMissingTranslation } = require('../out/domain/localization-studio');

function makeProject(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'package6-l10n-'));
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  }
  return root;
}

(async () => {
  console.log('🧪 Package 6: localization...');

  const service = new LocalizationStudioService();

  // 1. l10n.yaml is read as YAML: comments and nested keys do not redirect it.
  {
    const yamlWithNoise = [
      '# arb-dir: lib/does-not-exist',
      'arb-dir: lib/i18n',
      'template-arb-file: "app_en.arb"',
      'output-localization-file: app_localizations.dart',
      'synthetic-package: false',
      'required-resource-attributes: true',
      ''
    ].join('\n');
    const parsed = service.parseL10nYaml(yamlWithNoise);
    assert.strictEqual(parsed.arbDir, 'lib/i18n', 'the commented-out arb-dir is ignored');
    assert.strictEqual(parsed.templateArbFile, 'app_en.arb', 'a quoted template file is unquoted');

    const root = makeProject({
      'l10n.yaml': yamlWithNoise,
      'lib/i18n/app_en.arb': JSON.stringify({ '@@locale': 'en', hello: 'Hello' }, null, 2),
      'lib/i18n/app_ar.arb': JSON.stringify({ '@@locale': 'ar', hello: 'مرحبا' }, null, 2)
    });
    try {
      const matrix = service.getMatrix(root);
      assert.strictEqual(matrix.arbDir, path.join(root, 'lib', 'i18n'), 'the studio reads the real arb-dir');
      assert.deepStrictEqual(matrix.locales, ['ar', 'en']);
      assert.strictEqual(matrix.totalMissing, 0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // 2. Invalid YAML falls back to anchored keys and says so.
  {
    const broken = 'arb-dir: [unclosed\ntemplate-arb-file: app_en.arb\n';
    const parsed = service.parseL10nYaml(broken);
    assert.ok(parsed.warnings.length > 0, 'invalid YAML is reported, not swallowed');
    assert.strictEqual(parsed.templateArbFile, 'app_en.arb', 'the anchored fallback still reads the template');
  }

  // 3. An unparseable ARB is reported instead of silently dropped.
  {
    const root = makeProject({
      'l10n.yaml': 'arb-dir: lib/l10n\ntemplate-arb-file: app_en.arb\n',
      'lib/l10n/app_en.arb': JSON.stringify({ '@@locale': 'en', hello: 'Hello', bye: 'Bye' }, null, 2),
      'lib/l10n/app_de.arb': '{ "hello": "Hallo",, }'
    });
    try {
      const matrix = service.getMatrix(root);
      assert.strictEqual(matrix.warnings.length, 1, 'one warning for the broken file');
      assert.match(matrix.warnings[0], /app_de\.arb/, 'the warning names the file');
      assert.deepStrictEqual(matrix.locales, ['en'], 'the readable locale is still in the matrix');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // 4. A blank translation is not written, and is reported as skipped.
  {
    const root = makeProject({
      'l10n.yaml': 'arb-dir: lib/l10n\ntemplate-arb-file: app_en.arb\n',
      'lib/l10n/app_en.arb': JSON.stringify({ '@@locale': 'en', hello: 'Hello' }, null, 2),
      'lib/l10n/app_ar.arb': JSON.stringify({ '@@locale': 'ar' }, null, 2)
    });
    try {
      const before = fs.readFileSync(path.join(root, 'lib/l10n/app_ar.arb'), 'utf8');
      const result = service.saveKey(root, 'hello', { en: 'Hello there', ar: '   ' }, 'Greeting');
      assert.strictEqual(result.ok, true, 'the save succeeds for the locale that has a value');
      assert.deepStrictEqual(result.skippedLocales, ['ar'], 'the blank locale is reported as skipped');
      assert.match(result.message, /left blank \(not written\): ar/, 'the message says the locale was left blank');

      const arabic = JSON.parse(fs.readFileSync(path.join(root, 'lib/l10n/app_ar.arb'), 'utf8'));
      assert.strictEqual(arabic.hello, undefined, 'no empty string was written for the missing translation');
      assert.strictEqual(
        fs.readFileSync(path.join(root, 'lib/l10n/app_ar.arb'), 'utf8').trim(),
        before.trim(),
        'the file that had no value is byte-identical'
      );

      const english = JSON.parse(fs.readFileSync(path.join(root, 'lib/l10n/app_en.arb'), 'utf8'));
      assert.strictEqual(english.hello, 'Hello there', 'the locale with a value is written');
      assert.deepStrictEqual(english['@hello'], { description: 'Greeting' }, 'the description lands on the template locale');

      // The matrix still counts the blank locale as missing.
      const matrix = service.getMatrix(root);
      const entry = matrix.entries.find(item => item.key === 'hello');
      assert.deepStrictEqual(entry.missingInLocales, ['ar'], 'the key is still missing in Arabic');
      assert.strictEqual(matrix.totalMissing, 1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // 5. An all-blank save writes nothing at all.
  {
    const root = makeProject({
      'l10n.yaml': 'arb-dir: lib/l10n\ntemplate-arb-file: app_en.arb\n',
      'lib/l10n/app_en.arb': JSON.stringify({ '@@locale': 'en', hello: 'Hello' }, null, 2)
    });
    try {
      const before = fs.readFileSync(path.join(root, 'lib/l10n/app_en.arb'), 'utf8');
      const result = service.saveKey(root, 'hello', { en: '' });
      assert.strictEqual(result.ok, false, 'a save with no values does not report success');
      assert.strictEqual(
        fs.readFileSync(path.join(root, 'lib/l10n/app_en.arb'), 'utf8'),
        before,
        'nothing was written'
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // 6. An unparseable ARB is never rewritten by a save.
  {
    const root = makeProject({
      'l10n.yaml': 'arb-dir: lib/l10n\ntemplate-arb-file: app_en.arb\n',
      'lib/l10n/app_en.arb': JSON.stringify({ '@@locale': 'en', hello: 'Hello' }, null, 2),
      'lib/l10n/app_fr.arb': '{ broken json'
    });
    try {
      const result = service.saveKey(root, 'hello', { en: 'Hi', fr: 'Salut' });
      assert.ok(result.unreadableFiles.some(file => file.startsWith('app_fr.arb')), 'the unreadable file is reported');
      assert.strictEqual(fs.readFileSync(path.join(root, 'lib/l10n/app_fr.arb'), 'utf8'), '{ broken json', 'it was left alone');
      assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, 'lib/l10n/app_en.arb'), 'utf8')).hello, 'Hi');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // 7. Blank really is missing, and a real value is not.
  assert.strictEqual(isMissingTranslation(undefined), true);
  assert.strictEqual(isMissingTranslation(null), true);
  assert.strictEqual(isMissingTranslation(''), true);
  assert.strictEqual(isMissingTranslation('  '), true);
  assert.strictEqual(isMissingTranslation('0'), false);

  console.log('✅ Package 6 localization passed!');
})().catch(err => {
  console.error('❌', err);
  process.exit(1);
});
