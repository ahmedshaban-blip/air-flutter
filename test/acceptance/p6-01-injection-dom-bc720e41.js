#!/usr/bin/env node
'use strict';
/**
 * Package 6, area 1: a hostile name must never become markup.
 *
 * The storage inspector renders file names that come from the device (`ls`
 * output inside `run-as`), and the APK analyzer renders entry names that come
 * from inside a zip the user opened. Both are attacker-influenced: a phone's
 * app data and a downloaded package are not trusted input for the extension
 * host's webview.
 *
 * Each case is fed through the shipped render path (the real panel HTML with
 * every webview script executed) and asserted on the resulting DOM, never on
 * the string that was built.
 */
const assert = require('assert');
const { check, finish, renderPanel } = require('./p6-helpers');

const HOSTILE_NAME = '<img src=x onerror="window.__p6xss=1">prefs.xml';
const HOSTILE_PATH = '"><svg onload="window.__p6xss=1">';

const panel = renderPanel();
const { document, window, app } = panel;

function assertNoMarkup(scope, label) {
  assert.ok(scope, `${label}: the container is missing from the panel HTML`);
  const injected = scope.querySelectorAll('img, svg, script, iframe, object, embed');
  assert.strictEqual(
    injected.length,
    0,
    `${label}: a name became markup - found <${injected[0] && injected[0].tagName.toLowerCase()}> in the rendered view`
  );
  const handlers = scope.querySelectorAll('[onerror], [onload], [onclick]');
  assert.strictEqual(
    handlers.length,
    0,
    `${label}: an inline event handler attribute survived into the rendered view`
  );
}

(async () => {
  await check('the panel webview loads its scripts without a script error', () => {
    assert.deepStrictEqual(panel.errors, []);
    assert.ok(app, 'window.airFlutterApp was never created, so no module ran');
  });

  await check('storage inspector: a hostile file name renders as text, not markup', () => {
    app.handleStorageInspectorState({
      status: 'success',
      result: {
        packageId: 'com.example.app',
        files: [
          {
            name: HOSTILE_NAME,
            relativePath: `${HOSTILE_PATH}/prefs.xml`,
            category: 'shared_prefs',
            sizeBytes: 2048
          }
        ]
      }
    });

    const list = document.getElementById('storageFilesList');
    assertNoMarkup(list, 'storage file list');
    assert.strictEqual(window.__p6xss, undefined, 'the injected handler ran');
    assert.ok(
      list.textContent.includes(HOSTILE_NAME),
      'the file name is not shown at all - escaping must keep the name readable'
    );
  });

  await check('storage inspector: a hostile preference key and value render as text', () => {
    app.handleStorageSharedPrefsLoaded([
      { key: HOSTILE_NAME, value: '<svg onload="window.__p6xss=1">', type: 'string' }
    ]);

    const table = document.getElementById('storagePrefsTableBody');
    assertNoMarkup(table, 'shared preferences table');
    assert.strictEqual(window.__p6xss, undefined, 'the injected handler ran');
    assert.ok(table.textContent.includes(HOSTILE_NAME), 'the key is not shown at all');
  });

  await check('APK analyzer: a hostile entry name from inside the package renders as text', () => {
    app.handleApkSizeState({
      status: 'success',
      report: {
        filePath: '/tmp/app-release.aab',
        fileName: 'app-release.aab',
        fileSizeBytes: 1024 * 1024,
        totalUncompressedBytes: 2 * 1024 * 1024,
        analyzedAt: new Date().toISOString(),
        categories: [
          { category: 'native_lib', label: 'Native C/C++ Libraries', size: 1024 * 1024, percentage: 50 },
          { category: 'assets', label: 'Flutter Assets & Fonts', size: 1024 * 1024, percentage: 50 }
        ],
        abis: [],
        topFiles: [
          {
            path: `${HOSTILE_PATH}/libapp.so`,
            size: 1024,
            compressedSize: 512,
            category: 'native_lib',
            abi: 'arm64-v8a'
          }
        ]
      }
    });

    const table = document.getElementById('apkTopFilesTbody');
    assertNoMarkup(table, 'APK top files table');
    assert.strictEqual(window.__p6xss, undefined, 'the injected handler ran');
    assert.ok(
      table.textContent.includes('<svg onload'),
      'the entry path is not shown at all - escaping must keep the path readable'
    );
  });

  await check('localization studio: a hostile ARB key renders as text', () => {
    app.handleLocalizationMatrix({
      projectRoot: '/tmp/project',
      arbDir: 'lib/l10n',
      templateArbFile: 'app_en.arb',
      templateLocale: 'en',
      locales: ['en'],
      totalKeys: 1,
      totalMissing: 0,
      hasL10nYaml: true,
      entries: [
        {
          key: HOSTILE_NAME,
          translations: { en: '<img src=x onerror="window.__p6xss=1">' },
          missingInLocales: []
        }
      ]
    });

    const container = document.getElementById('locTableContainer');
    assertNoMarkup(container, 'localization table');
    assert.strictEqual(window.__p6xss, undefined, 'the injected handler ran');
  });

  finish();
})();
