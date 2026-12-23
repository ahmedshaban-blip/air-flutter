#!/usr/bin/env node
/**
 * The whole Air Flutter test suite, one command.
 *
 * Every `test/test-*.js` runs in its own child process, sequentially, with a
 * timeout. That gives three things a hand-written `a && b && c` chain cannot:
 *
 *   - one red suite does not hide the rest: the run continues and reports
 *     every failure, so a single push tells you everything that broke;
 *   - a suite that throws synchronously or calls process.exit() cannot take
 *     the runner down with it, because it is not the runner's process;
 *   - a suite that hangs is killed at the timeout and reported as a failure
 *     instead of stalling CI until the job limit.
 *
 * The TypeScript suites (`test/*.ts`) run from the compiled copy in
 * test-build/, so `npm test` compiles first.
 *
 * Discovery is by name (`test-*.js` / `test-*.ts`), so a new suite is picked up
 * by dropping the file in. The `test/test-regression-*.js` files that ship with
 * each repair package are covered that way, with no entry here: `npm run
 * test:regression` exists for running just those four without the rest.
 *
 * Usage:
 *   node test/run-all.js              run everything not excluded below
 *   node test/run-all.js --list       print what would run, and what is excluded
 *   node test/run-all.js --only=mcp   run only the suites whose name matches
 *   node test/run-all.js --bail       stop at the first failure
 *   node test/run-all.js --shard=1/2  run half the suites (for a slow local box)
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const testDir = __dirname;
const DEFAULT_TIMEOUT_MS = 180000;

/**
 * Suites kept out of the default run, with the reason each one is out. Printed
 * on every run so an exclusion cannot quietly become permanent.
 *
 * A file listed here that no longer exists is reported as a stale entry: that
 * is the signal to delete the entry rather than let it hide a new file with
 * the same name.
 */
const EXCLUDED = [
  {
    file: 'test-icon-splash-artwork-fit.js',
    reason:
      'stale assertions: it demands splashScaleCeiling("android12") cap the slider at the circle\'s inscribed square, but that cap was removed on purpose (media/modules/iconSplashModule.js:3615-3627 keeps the full range and reports a content-aware splashArtworkOverflow warning instead). Either the assertions move to splashArtworkOverflow or the file goes; that call belongs to the icon-splash work, not to this one.'
  },
  {
    file: 'test-mcp-regression.js',
    reason:
      'mutation harness: rewrites src/ and media/, runs the whole MCP suite once per probe (~3 min total) to prove the guards catch injected breakage. Run it deliberately with `npm run test:mutation`.'
  },
  {
    file: 'test-mcp-vsix.js',
    reason: 'needs a packaged *.vsix in the repo root; runs in the workflow after `npm run package`.'
  },
  {
    file: 'test-mcp-loadorder-vsix.js',
    reason: 'needs a packaged *.vsix in the repo root; runs in the workflow after `npm run package`.'
  }
];

/**
 * Suites that live in a subdirectory and so are not picked up by the glob above.
 * Both are hermetic: the fixture project is generated on disk, no Flutter SDK
 * and no network.
 */
const EXTRA = [
  { name: 'native-splash/check-selftest.js', script: path.join(testDir, 'native-splash', 'check-selftest.js') },
  { name: 'native-splash/run.js', script: path.join(testDir, 'native-splash', 'run.js') }
];

function parseArgs(argv) {
  const options = { list: false, bail: false, only: undefined, shard: undefined, timeoutMs: DEFAULT_TIMEOUT_MS };
  for (const arg of argv.slice(2)) {
    if (arg === '--list') options.list = true;
    else if (arg === '--bail') options.bail = true;
    else if (arg.startsWith('--only=')) options.only = arg.slice('--only='.length);
    else if (arg.startsWith('--shard=')) {
      const [index, count] = arg.slice('--shard='.length).split('/').map(Number);
      if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1 || count < 1 || index > count) {
        console.error('--shard expects i/n with 1 <= i <= n, e.g. --shard=1/2');
        process.exit(2);
      }
      options.shard = { index, count };
    }
    else if (arg.startsWith('--timeout-ms=')) options.timeoutMs = Number(arg.slice('--timeout-ms='.length));
    else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return options;
}

/** Every suite file, in a stable order. */
function discoverSuites() {
  const excludedNames = new Set(EXCLUDED.map((entry) => entry.file));
  const files = fs
    .readdirSync(testDir)
    .filter((name) => /^test-.*\.(js|ts)$/.test(name))
    .filter((name) => !name.endsWith('.d.ts'))
    .sort();

  const known = new Set([...files, ...EXTRA.map((extra) => extra.name)]);
  const staleExclusions = EXCLUDED.filter((entry) => !known.has(entry.file)).map((entry) => entry.file);

  const suites = [];
  for (const name of files) {
    if (excludedNames.has(name)) continue;
    const compiled = name.endsWith('.ts');
    const script = compiled ? path.join(repoRoot, 'test-build', 'test', name.replace(/\.ts$/, '.js')) : path.join(testDir, name);
    suites.push({ name, script, compiled });
  }
  for (const extra of EXTRA) {
    if (excludedNames.has(extra.name)) continue;
    suites.push({ ...extra, compiled: false });
  }
  return { suites, staleExclusions };
}

function runSuite(suite, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [suite.script], {
      cwd: repoRoot,
      env: { ...process.env, CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ suite, code: 1, timedOut: false, ms: Date.now() - started, output: `${output}\n${error}` });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        suite,
        code: code === null ? 1 : code,
        signal,
        timedOut,
        ms: Date.now() - started,
        output
      });
    });
  });
}

function indent(text, prefix = '     ') {
  return text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => prefix + line)
    .join('\n');
}

async function main() {
  const options = parseArgs(process.argv);
  const { suites, staleExclusions } = discoverSuites();

  if (staleExclusions.length > 0) {
    console.warn('⚠️  Exclusions that no longer match a test file (delete the entry):');
    for (const name of staleExclusions) console.warn(`     ${name}`);
    console.warn('');
  }

  const missing = suites.filter((suite) => !fs.existsSync(suite.script));
  if (missing.length > 0) {
    console.error('❌ A TypeScript suite has no compiled copy. Run `npm run test:build` first.');
    for (const suite of missing) console.error(`     ${suite.name} -> ${path.relative(repoRoot, suite.script)}`);
    process.exit(1);
  }

  let selected = options.only ? suites.filter((suite) => suite.name.includes(options.only)) : suites;
  if (options.shard) {
    const { index, count } = options.shard;
    selected = selected.filter((_, position) => position % count === index - 1);
  }

  if (options.list) {
    console.log(`${selected.length} suite(s) selected:\n`);
    for (const suite of selected) console.log(`  ${suite.name}`);
    console.log(`\n${EXCLUDED.length} excluded:`);
    for (const entry of EXCLUDED) console.log(`  ${entry.file}\n     ${entry.reason}`);
    return;
  }

  if (selected.length === 0) {
    console.error('❌ No suites matched.');
    process.exit(1);
  }

  console.log(`🧪 Air Flutter test suite: ${selected.length} file(s)\n`);

  const failures = [];
  const started = Date.now();

  for (const suite of selected) {
    const result = await runSuite(suite, options.timeoutMs);
    const seconds = (result.ms / 1000).toFixed(1);
    if (result.code === 0) {
      console.log(`  ✅ ${suite.name} (${seconds}s)`);
      continue;
    }
    const why = result.timedOut ? `timed out after ${options.timeoutMs}ms` : `exit ${result.code}${result.signal ? ` (${result.signal})` : ''}`;
    console.log(`  ❌ ${suite.name} (${seconds}s, ${why})`);
    failures.push({ ...result, why });
    if (options.bail) {
      console.log('\nStopping at the first failure (--bail).');
      break;
    }
  }

  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  const passed = selected.length - failures.length;

  console.log(`\n${'─'.repeat(70)}`);
  console.log(`${passed}/${selected.length} suite(s) passed in ${elapsed}s.`);

  if (EXCLUDED.length > 0) {
    console.log(`\n${EXCLUDED.length} suite(s) not run here:`);
    for (const entry of EXCLUDED) console.log(`  • ${entry.file}: ${entry.reason}`);
  }

  if (failures.length > 0) {
    console.log(`\n${failures.length} failing suite(s):\n`);
    for (const failure of failures) {
      console.log(`── ${failure.suite.name} — ${failure.why}`);
      // The tail is where a thrown assertion and its stack land; the head is
      // usually a banner. Cap it so one noisy suite cannot bury the summary.
      const lines = failure.output.replace(/\r/g, '').split('\n');
      const tail = lines.slice(-60).join('\n');
      console.log(indent(tail));
      console.log('');
    }
    console.error(`❌ ${failures.length} suite(s) failed.`);
    process.exit(1);
  }

  console.log(`\n🎉 All ${passed} suite(s) passed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
