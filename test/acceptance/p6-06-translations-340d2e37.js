#!/usr/bin/env node
'use strict';
/**
 * Package 6, area 6: translations that are not there are not saved as done.
 *
 * Three ways the studio used to lie: a save wrote `""` into the target ARB and
 * the matrix then counted that locale as translated; `l10n.yaml` was read with
 * an unanchored regex, so a commented-out `arb-dir:` won; an ARB that is not
 * valid JSON was dropped from the matrix without a word, so a broken file looked
 * like a complete one.
 *
 * The webview half is the fourth: the table is re-rendered from the host's
 * reply, and the re-render threw away every unsaved cell in the other rows.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { check, acheck, finish, installVscodeStub, out, tempDir, write, renderPanel } = require('./p6-helpers');

installVscodeStub();

const { LocalizationStudioService } = require(out('domain', 'localization-studio'));

function project() {
  const root = tempDir('af-p6-l10n-');
  write(root, 'pubspec.yaml', 'name: fixture_app\nversion: 1.0.0+1\n');
  write(
    root,
    'l10n.yaml',
    [
      '# arb-dir: lib/legacy',
      '# template-arb-file: app_zz.arb',
      'arb-dir: lib/l10n',
      'template-arb-file: app_en.arb',
      'output-localization-file: app_localizations.dart',
      ''
    ].join('\n')
  );
  write(root, 'lib/l10n/app_en.arb', JSON.stringify({ '@@locale': 'en', hello: 'Hello', bye: 'Bye' }, null, 2));
  write(root, 'lib/l10n/app_ar.arb', JSON.stringify({ '@@locale': 'ar', hello: 'مرحبا' }, null, 2));
  write(root, 'lib/l10n/app_es.arb', '{ "hello": "Hola",');
  write(root, 'lib/legacy/app_en.arb', JSON.stringify({ '@@locale': 'en', legacyOnly: 'x' }, null, 2));
  return root;
}

/** Every string in a matrix that names a file, so a reported ARB is findable. */
function stringsIn(value, seen = new Set()) {
  if (typeof value === 'string') return [value];
  if (!value || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  const found = [];
  for (const key of Object.keys(value)) found.push(...stringsIn(value[key], seen));
  return found;
}

(async () => {
  const service = new LocalizationStudioService();

  await check('l10n.yaml: a commented-out arb-dir does not win', () => {
    const root = project();
    const resolved = service.getArbDir(root);
    assert.ok(
      resolved.arbDir.endsWith(path.join('lib', 'l10n')),
      `the studio resolved arb-dir to "${resolved.arbDir}", which is the commented-out value`
    );
    assert.strictEqual(resolved.templateArbFile, 'app_en.arb', 'the template file came from the comment');
  });

  await check('l10n.yaml: a commented-out template file does not win', () => {
    const root = project();
    assert.strictEqual(service.getArbDir(root).templateArbFile, 'app_en.arb');
  });

  await check('an ARB that is not valid JSON is reported, not silently dropped', () => {
    const root = project();
    const matrix = service.getMatrix(root);
    assert.ok(!matrix.locales.includes('es'), 'the broken ARB was parsed as if it were valid');
    const named = stringsIn(matrix).filter(value => value.includes('app_es.arb'));
    assert.ok(
      named.length > 0,
      'the broken ARB file (app_es.arb) is missing from the matrix and nothing reports it - a corrupt file looks like a complete locale'
    );
  });

  await check('a missing translation is not saved as an empty string', () => {
    const root = project();
    service.saveKey(root, 'bye', { en: 'Bye!', ar: '', es: '' });

    const ar = JSON.parse(fs.readFileSync(path.join(root, 'lib/l10n/app_ar.arb'), 'utf8'));
    assert.ok(
      !Object.prototype.hasOwnProperty.call(ar, 'bye') || ar.bye !== '',
      'the missing Arabic translation was written to the ARB as an empty string'
    );
  });

  await check('a key saved with an empty locale is still counted as missing', () => {
    const root = project();
    service.saveKey(root, 'bye', { en: 'Bye!', ar: '' });
    const matrix = service.getMatrix(root);
    const entry = matrix.entries.find(item => item.key === 'bye');
    assert.ok(entry, 'the saved key disappeared from the matrix');
    assert.ok(
      entry.missingInLocales.includes('ar'),
      'after saving an empty Arabic value the key is counted as translated, so the missing count lies'
    );
  });

  await check('saving one locale keeps the other keys in that file', () => {
    const root = project();
    service.saveKey(root, 'bye', { en: 'Bye!', ar: 'وداعا' });
    const ar = JSON.parse(fs.readFileSync(path.join(root, 'lib/l10n/app_ar.arb'), 'utf8'));
    assert.strictEqual(ar.hello, 'مرحبا', 'saving "bye" dropped "hello" from the Arabic file');
    assert.strictEqual(ar.bye, 'وداعا');
  });

  await check('the webview does not post an empty translation for a missing locale', () => {
    const panel = renderPanel();
    const { app, document } = panel;
    assert.ok(app, 'the panel script did not load');

    app.handleLocalizationMatrix({
      projectRoot: '/tmp/project',
      arbDir: 'lib/l10n',
      templateArbFile: 'app_en.arb',
      templateLocale: 'en',
      locales: ['en', 'ar'],
      totalKeys: 1,
      totalMissing: 1,
      hasL10nYaml: true,
      entries: [{ key: 'bye', translations: { en: 'Bye' }, missingInLocales: ['ar'] }]
    });

    document.querySelector('.loc-input[data-key="bye"][data-locale="en"]').value = 'Bye!';
    document.querySelector('.loc-save-row-btn[data-key="bye"]').click();

    const sent = panel.posted.filter(message => message.command === 'saveLocalizationEntry');
    const toasts = panel.posted.filter(message => message.command === 'showToast' || message.command === '__toast');
    for (const message of sent) {
      const translations = message.translations || {};
      const empties = Object.keys(translations).filter(locale => translations[locale] === '');
      assert.strictEqual(
        empties.length,
        0,
        `the save posted an empty value for ${empties.join(', ')}, which the host stores as a finished translation`
      );
    }
    assert.ok(sent.length > 0 || toasts.length > 0, 'the save did nothing and said nothing');
  });

  await check('an unsaved edit in another row survives the save refresh', () => {
    const panel = renderPanel();
    const { app, document } = panel;
    assert.ok(app, 'the panel script did not load');

    const matrix = {
      projectRoot: '/tmp/project',
      arbDir: 'lib/l10n',
      templateArbFile: 'app_en.arb',
      templateLocale: 'en',
      locales: ['en', 'ar'],
      totalKeys: 2,
      totalMissing: 2,
      hasL10nYaml: true,
      entries: [
        { key: 'hello', translations: { en: 'Hello' }, missingInLocales: ['ar'] },
        { key: 'bye', translations: { en: 'Bye' }, missingInLocales: ['ar'] }
      ]
    };
    app.handleLocalizationMatrix(matrix);

    const unsaved = document.querySelector('.loc-input[data-key="bye"][data-locale="ar"]');
    unsaved.value = 'typed but not saved';

    const saveHello = document.querySelector('.loc-save-row-btn[data-key="hello"]');
    document.querySelector('.loc-input[data-key="hello"][data-locale="en"]').value = 'Hello there';
    saveHello.click();

    // The host answers a save with a fresh matrix, which re-renders the table.
    app.handleLocalizationMatrix({
      ...matrix,
      entries: [
        { key: 'hello', translations: { en: 'Hello there', ar: '' }, missingInLocales: ['ar'] },
        { key: 'bye', translations: { en: 'Bye' }, missingInLocales: ['ar'] }
      ]
    });

    const after = document.querySelector('.loc-input[data-key="bye"][data-locale="ar"]');
    assert.ok(after, 'the table lost the row after the refresh');
    assert.strictEqual(
      after.value,
      'typed but not saved',
      'the refresh after a save wiped an unsaved edit in another row'
    );
  });

  finish();
})();
