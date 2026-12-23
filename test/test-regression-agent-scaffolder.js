'use strict';
/**
 * Regression: the agent scaffolder must never overwrite a user's file, and
 * must not create folders out of a path it did not understand.
 *
 * Defects (todo Package 2e): scaffold wrote every generated file with no
 * existence check and no backup while the UI promised files were preserved;
 * resolveTargetDirectory ran path.resolve() on whatever arrived, so '~/x'
 * created a literal '~' folder, a quoted path created a folder whose name
 * contained quotes, and a missing directory was created silently.
 *
 * Run: node test/test-regression-agent-scaffolder.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const { AgentScaffolder } = require('../out/domain/agent-scaffolder');

function options(overrides) {
  return Object.assign(
    {
      targetLocationType: 'workspace',
      generationMode: 'single',
      role: 'planner',
      framework: 'antigravity',
      toolLevel: 'standard',
      contentMode: 'fully_populated'
    },
    overrides
  );
}

function dirsWithQuote(root) {
  const hits = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name.includes('"') || entry.name.includes("'")) hits.push(full);
      visit(full);
    }
  };
  visit(root);
  return hits;
}

(async () => {
  console.log('Agent scaffolder safety');

  await harnessLib.check('a second run over a hand-written planner.md must not replace it silently', async () => {
    const root = harnessLib.tmpDir('air-flutter-scaffold-workspace');
    const first = await AgentScaffolder.scaffold(options({}), root);
    assert.ok(first.createdFiles.includes('planner.md'), 'fixture: the first run must create planner.md');
    const planner = path.join(root, '.agents', 'agents', 'planner.md');
    fs.writeFileSync(planner, '# MY HAND WRITTEN PLAN\n\nDo not lose this.\n');

    let threw = null;
    let second = null;
    try {
      second = await AgentScaffolder.scaffold(options({}), root);
    } catch (error) {
      threw = error;
    }

    const after = fs.readFileSync(planner, 'utf8');
    const siblings = fs
      .readdirSync(path.dirname(planner))
      .filter((name) => name !== 'planner.md' && name.includes('planner.md'));
    const backedUp = siblings.some((name) =>
      fs.readFileSync(path.join(path.dirname(planner), name), 'utf8').includes('MY HAND WRITTEN PLAN')
    );
    const preserved = after.includes('MY HAND WRITTEN PLAN');
    assert.ok(
      preserved || backedUp,
      'the hand-written planner.md was replaced and no backup of it was kept'
    );
    if (!threw && preserved && !backedUp) {
      assert.ok(
        /exist|preserv|skip|kept|not overwritten/i.test(JSON.stringify(second)),
        'the hand-written planner.md was kept but the result never says so'
      );
    }
  });

  await harnessLib.check("'~/agents' must not create a literal '~' folder", async () => {
    const home = harnessLib.tmpDir('air-flutter-scaffold-home');
    const cwd = harnessLib.tmpDir('air-flutter-scaffold-cwd');
    const previousHome = process.env.HOME;
    const previousCwd = process.cwd();
    process.env.HOME = home;
    process.chdir(cwd);
    try {
      await AgentScaffolder.scaffold(options({ targetLocationType: 'custom', targetPath: '~/agents' }));
      assert.ok(
        !fs.existsSync(path.join(cwd, '~')),
        "a literal '~' folder was created instead of expanding the home shorthand"
      );
      assert.ok(
        fs.existsSync(path.join(home, 'agents', 'planner.md')),
        `~/agents must resolve to the home directory (nothing was written to ${path.join(home, 'agents')})`
      );
    } finally {
      process.chdir(previousCwd);
      process.env.HOME = previousHome;
    }
  });

  await harnessLib.check('a quoted path must not create a folder with quotes in its name', async () => {
    const base = harnessLib.tmpDir('air-flutter-scaffold-quoted');
    const cwd = harnessLib.tmpDir('air-flutter-scaffold-quoted-cwd');
    const target = path.join(base, 'my agents');
    fs.mkdirSync(target, { recursive: true });
    const previousCwd = process.cwd();
    process.chdir(cwd);
    try {
      let threw = null;
      try {
        await AgentScaffolder.scaffold(
          options({ targetLocationType: 'custom', targetPath: `"${target}"` })
        );
      } catch (error) {
        threw = error;
      }
      const quoted = dirsWithQuote(cwd).concat(dirsWithQuote(base));
      assert.deepStrictEqual(
        quoted,
        [],
        `a folder whose name contains quotes was created: ${quoted.join(', ')}`
      );
      if (!threw) {
        assert.ok(
          fs.existsSync(path.join(target, 'planner.md')),
          'the quoted path must resolve to the real folder it names'
        );
      }
    } finally {
      process.chdir(previousCwd);
    }
  });

  await harnessLib.check('a missing target directory is reported, not created silently', async () => {
    const base = harnessLib.tmpDir('air-flutter-scaffold-missing');
    const missing = path.join(base, 'not-there');
    let threw = null;
    let result = null;
    try {
      result = await AgentScaffolder.scaffold(
        options({ targetLocationType: 'custom', targetPath: missing })
      );
    } catch (error) {
      threw = error;
    }
    const created = fs.existsSync(missing);
    assert.ok(
      threw || !created,
      `a missing target directory must be reported, not created silently (${missing} was created)`
    );
    if (!threw) {
      assert.ok(
        /missing|not found|does not exist|created/i.test(JSON.stringify(result)),
        'the missing target directory was never named in the result'
      );
    }
  });

  harnessLib.finish('agent scaffolder');
})();
