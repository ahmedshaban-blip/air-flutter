'use strict';
/**
 * Area 4 - the Compatibility Doctor's version picker and the matrix behind it.
 *
 * Contract under test (defect list, items 6 and 12):
 *   6. a project newer than the matrix is never offered a downgrade: the select
 *      keeps the project's current value and says the matrix does not cover it;
 *   12. the matrix is one source of truth and carries a date that the UI shows.
 *
 * The real modal HTML and the real media module run in jsdom.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { out, repoRoot, check, acheck, finish } = require('./helpers');
const { installModuleStub } = require('./p5-helpers');

const { JSDOM } = require('jsdom');
const { getCompatDoctorModalHtml } = require(out('controllers', 'flutter-panel-controller', 'views', 'modals', 'compatDoctorModalHtml'));
const { CompatibilityEngine } = require(out('features', 'compatibility', 'services', 'compatibilityEngine'));

const MATRIX = CompatibilityEngine.getMatrix();
const VERSIONS = CompatibilityEngine.getAvailableVersions();
const RULES = MATRIX.android.rules;

const CONFIG_VIEW = path.join(repoRoot, 'media', 'modules', 'compat', 'compatConfigView.js');
const AUDIT_VIEW = path.join(repoRoot, 'media', 'modules', 'compat', 'compatAuditView.js');

function loadConfigurator(report) {
  const dom = new JSDOM(`<body>${getCompatDoctorModalHtml()}</body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.eval(fs.readFileSync(CONFIG_VIEW, 'utf8'));
  const instance = new window.AirFlutterCompatConfigModule();
  instance.sendMessage = () => undefined;
  instance.showToast = () => undefined;
  instance.compatAvailableVersions = VERSIONS;
  instance.compatRules = RULES;
  instance.currentCompatReport = report;
  instance.populateVersionConfigurator(report, VERSIONS, RULES);
  const byId = id => window.document.getElementById(id);
  return { window, instance, byId, text: () => window.document.body.textContent || '' };
}

const newerReport = {
  projectPath: '/tmp/fixture',
  scannedAt: new Date().toISOString(),
  gradle: {
    gradleVersion: '9.0.0',
    agpVersion: '9.1.0',
    kotlinVersion: '2.1.0',
    isKotlinDsl: true
  },
  podfile: { exists: true, deploymentTarget: '13.0' },
  environment: { javaVersion: 21, rawJavaOutput: '', cocoapodsVersion: null, isWindows: false, notes: [] },
  issues: [],
  isHealthy: true,
  canAutoUpgrade: false
};

(async () => {
  // --- 6. A newer project is never downgraded ------------------------------
  const ui = loadConfigurator(newerReport);

  await acheck('a project newer than the matrix keeps its AGP version in the select', async () => {
    const select = ui.byId('configAgpSelect');
    assert.ok(select, 'the modal must contain the AGP select');
    assert.strictEqual(
      select.value,
      '9.1.0',
      `the select fell back to a matrix version instead of the project's 9.1.0 (value ${JSON.stringify(select.value)})`
    );
  });

  await acheck('the newer AGP is offered as an option, not silently dropped', async () => {
    const select = ui.byId('configAgpSelect');
    const html = select.innerHTML || '';
    const values = Array.from(html.matchAll(/value="([^"]+)"/g)).map(match => match[1]);
    assert.ok(
      values.includes('9.1.0') || String(select.textContent || '').includes('9.1.0'),
      `9.1.0 is missing from the AGP options: ${JSON.stringify(values)}`
    );
  });

  await acheck('the picker says the matrix does not cover the project', async () => {
    const text = ui.text();
    assert.ok(
      /does not cover|not covered|outside the matrix|not in the matrix|newer than|untracked|not verified/i.test(text),
      `the UI must say the matrix does not cover 9.1.0/9.0.0; banner text: ` +
        JSON.stringify((ui.byId('configStatusText') || {}).textContent || '')
    );
  });

  await acheck('a newer Gradle version is not pre-selected down to the matrix list', async () => {
    const select = ui.byId('configGradleSelect');
    assert.ok(select, 'the modal must contain the Gradle select');
    assert.strictEqual(
      select.value,
      '9.0.0',
      `Gradle fell back to a matrix version instead of the project's 9.0.0 (value ${JSON.stringify(select.value)})`
    );
  });

  // --- 12. One matrix, with a date the UI shows ----------------------------
  await acheck('the matrix carries a real date', async () => {
    assert.ok(MATRIX.lastUpdated, 'the matrix has no lastUpdated field');
    const raw = String(MATRIX.lastUpdated);
    assert.ok(
      /^\d{4}-\d{2}(-\d{2})?$/.test(raw),
      `lastUpdated must be a date (YYYY-MM or YYYY-MM-DD), got ${JSON.stringify(raw)}`
    );
    const parsed = Date.parse(raw.length === 7 ? `${raw}-01` : raw);
    assert.ok(!Number.isNaN(parsed), `lastUpdated does not parse: ${JSON.stringify(raw)}`);
    assert.ok(parsed <= Date.now() + 86400000, 'lastUpdated is in the future');
  });

  await acheck('the media modules carry no second copy of the version lists', async () => {
    for (const file of [CONFIG_VIEW, AUDIT_VIEW]) {
      const source = fs.readFileSync(file, 'utf8');
      const literalLists = source.match(/(agp|gradle|kotlin|java|ios)\s*:\s*\[/g);
      assert.ok(
        !literalLists,
        `${path.basename(file)} hard-codes a version list (${JSON.stringify(literalLists)}); ` +
          'the matrix must be the only source of truth'
      );
    }
  });

  await acheck('the UI shows the matrix date', async () => {
    const text = ui.text();
    const raw = String(MATRIX.lastUpdated);
    const short = raw.slice(0, 7);
    assert.ok(
      text.includes(raw) || text.includes(short),
      `the modal never shows the matrix date ${raw}`
    );
  });

  finish('p5-04-compatibility-ui-and-matrix');
})();
