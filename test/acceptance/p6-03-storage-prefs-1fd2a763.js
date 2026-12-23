#!/usr/bin/env node
'use strict';
/**
 * Package 6, area 3: a SharedPreferences edit is a surgical edit.
 *
 * The device's prefs file is the only copy of the app's state. Rewriting the
 * whole file from a partial parse deletes everything the parser did not model:
 * a `<set>` entry, a tag whose attributes are in another order, a key that was
 * added by a newer Flutter version. The same edit must also be recoverable, so
 * a write is only allowed once the original is backed up, and never after a
 * read that failed.
 *
 * `adb` is replaced by an in-process device that keeps a file map, so what the
 * suite asserts is the file that would be left on the phone.
 */
const assert = require('assert');
const { check, acheck, finish, storageDevice, out } = require('./p6-helpers');
const { StorageInspectorService } = require(out('domain', 'storage-inspector'));

const PKG = 'com.example.app';
const PREFS_FILE = 'FlutterSharedPreferences.xml';
const PREFS_PATH = `/data/data/${PKG}/shared_prefs/${PREFS_FILE}`;

const ORIGINAL = `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="theme">dark</string>
    <set name="tags">
        <string>alpha</string>
        <string>beta</string>
    </set>
    <int value="3" name="launch_count" />
    <boolean name="first_run" value="false" />
    <string name="empty_note"></string>
</map>
`;

function service(device) {
  return new StorageInspectorService(async () => 'adb', device.run);
}

function parseItems(xml) {
  return StorageInspectorService.parseSharedPrefsXml(xml);
}

(async () => {
  await check('the parser reads a <set> entry and an int written value-first', () => {
    const items = parseItems(ORIGINAL);
    const byKey = new Map(items.map(item => [item.key, item]));
    assert.ok(byKey.has('tags'), 'the <set name="tags"> entry was not parsed, so it cannot survive an edit');
    assert.strictEqual(byKey.get('tags').type, 'set');
    assert.ok(
      String(byKey.get('tags').value).includes('alpha') && String(byKey.get('tags').value).includes('beta'),
      'the set entry lost its members'
    );
    assert.ok(byKey.has('launch_count'), 'the <int value="3" name="launch_count"/> entry was not parsed');
    assert.ok(byKey.has('first_run'), 'the boolean entry was not parsed');
  });

  await check('parse then rebuild keeps every key it read', () => {
    const rebuilt = StorageInspectorService.buildSharedPrefsXml(parseItems(ORIGINAL));
    for (const needle of ['theme', 'tags', 'alpha', 'beta', 'launch_count', 'first_run', 'empty_note']) {
      assert.ok(rebuilt.includes(needle), `rebuilding the file dropped "${needle}"`);
    }
  });

  await acheck('editing one key preserves the set entry and every other key on the device', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    const inspector = service(device);

    await inspector.setSharedPreference('R58M0001', PKG, PREFS_FILE, 'theme', 'light', 'string');

    const final = device.readFile(PREFS_PATH);
    assert.ok(final, 'nothing was written to the prefs file');
    assert.ok(/<string name="theme">light<\/string>/.test(final), 'the edited key did not change');
    for (const needle of ['tags', 'alpha', 'beta', 'launch_count', 'first_run', 'empty_note']) {
      assert.ok(final.includes(needle), `the write deleted "${needle}" from the prefs file`);
    }
  });

  await acheck('adding a new key keeps the existing file intact', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    const inspector = service(device);

    await inspector.setSharedPreference('R58M0001', PKG, PREFS_FILE, 'new_key', 'v', 'string');

    const final = device.readFile(PREFS_PATH);
    assert.ok(final.includes('new_key'), 'the new key was not written');
    for (const needle of ['theme', 'tags', 'alpha', 'beta', 'launch_count', 'first_run']) {
      assert.ok(final.includes(needle), `adding a key deleted "${needle}"`);
    }
  });

  await acheck('a backup of the original exists before the write', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    const inspector = service(device);

    await inspector.setSharedPreference('R58M0001', PKG, PREFS_FILE, 'theme', 'light', 'string');

    const writeIndex = device.calls.findIndex(call => device.writes.some(write => write.command === call.command));
    assert.ok(writeIndex > 0, 'no write was recorded, so the backup cannot be checked');

    const backupCall = device.calls
      .slice(0, writeIndex)
      .find(call => call.copied && call.copied.from === PREFS_PATH);
    const backupWrite = device.writes.find(write => write.target !== PREFS_PATH && write.content === ORIGINAL);

    assert.ok(
      backupCall || backupWrite,
      'the prefs file is overwritten with no copy of the original taken first (no cp, no backup file)'
    );
    if (backupCall) {
      assert.strictEqual(
        device.readFile(backupCall.copied.to),
        ORIGINAL,
        'the backup copy does not hold the original bytes'
      );
    }
  });

  await acheck('a failed read never becomes a write', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    device.run = async (executable, args) => {
      const command = args[args.length - 1] || '';
      device.calls.push({ executable, args, command });
      return { stdout: '', stderr: 'cat: /data/data/com.example.app/shared_prefs/FlutterSharedPreferences.xml: Permission denied', errorMessage: 'Command failed: adb shell run-as' };
    };
    const inspector = service(device);

    let threw = false;
    try {
      await inspector.setSharedPreference('R58M0001', PKG, PREFS_FILE, 'theme', 'light', 'string');
    } catch {
      threw = true;
    }
    assert.ok(threw, 'a failed read was reported as a successful save');
    assert.strictEqual(device.writes.length, 0, 'the file was overwritten even though it could not be read first');
  });

  await acheck('unparseable prefs content never becomes a write', async () => {
    const device = storageDevice({ [PREFS_PATH]: 'not xml at all' });
    const inspector = service(device);

    let threw = false;
    try {
      await inspector.setSharedPreference('R58M0001', PKG, PREFS_FILE, 'theme', 'light', 'string');
    } catch {
      threw = true;
    }
    assert.ok(threw, 'content that is not SharedPreferences XML was treated as an empty map and saved over');
    assert.strictEqual(device.writes.length, 0, 'the unparseable file was overwritten');
  });

  finish();
})();
