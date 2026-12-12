/**
 * Icon & splash view surface - pins what `getIconSplashViewHtml` emits.
 *
 * Wave 1 splits this 1216-line builder by section. Nothing about the generated
 * markup may change, so this test freezes the element ids and the markup hash.
 */
const assert = require('assert');
const path = require('path');
const crypto = require('crypto');

const outDir = path.join(process.cwd(), 'out');
const { getIconSplashViewHtml } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'tabs', 'iconSplashViewHtml.js'));

const html = getIconSplashViewHtml();
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);

// 262 ids, one of them duplicated (splashOpt_branding_dark) - that duplicate is
// part of today's markup, so the multiset is pinned rather than uniqueness.
assert.strictEqual(ids.length, 262, `element id count changed (${ids.length})`);
assert.strictEqual(
  crypto.createHash('sha256').update([...ids].sort().join('\n')).digest('hex'),
  '05db162458189c6f2c09a98c09e65589357ffcf3b4635642eebea7456d530965',
  'the set of element ids changed - ids are a frozen contract'
);
assert.strictEqual(
  crypto.createHash('sha256').update(html).digest('hex'),
  '6e82d52d0a168d086339f3f090531a46448a60e26621c5c194d5679d8e74f9e7',
  'the generated icon & splash markup changed'
);

console.log(`✅ icon splash view pinned: ${ids.length} ids, ${html.length} bytes`);
