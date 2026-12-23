'use strict';
/**
 * Area 7 — Clean Cache.
 *
 * Contract under test:
 *   - while a build_runner process is running, Clean Cache is refused;
 *   - a project path that does not exist is reported as an error, not as
 *     "Already clean";
 *   - with no build running and a real cache, the cache is removed.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  out,
  acheck,
  finish,
  tempDir,
  fakeBin,
  withPathFirst
} = require('./helpers');

const { BuildRunnerService } = require(out('domain', 'build-runner'));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function projectWithCache() {
  const dir = tempDir('af-p4-cache-');
  fs.mkdirSync(path.join(dir, '.dart_tool', 'build'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.dart_tool', 'build', 'asset_graph.json'), '{}\n');
  return dir;
}

async function main() {
  const dart = fakeBin('dart', 'i=0\nwhile [ $i -lt 100 ]; do sleep 0.1; i=$((i+1)); done');
  const restore = withPathFirst(dart.dir);

  try {
    await acheck('Clean Cache is refused while a build is running', async () => {
      const project = projectWithCache();
      const service = new BuildRunnerService();
      let running = false;
      service.onStatus(status => { if (status.isRunning) running = true; });
      try {
        await service.start({ cwd: project, watch: false });
        const started = Date.now();
        while (!running && Date.now() - started < 3000) await sleep(50);
        assert.ok(running, 'the fake build never started');

        const result = await service.clearCache(project);
        assert.strictEqual(result.ok, false, `the cache was cleaned mid-build: ${result.message}`);
        assert.ok(
          /running|stop|active|build/i.test(result.message),
          `the refusal does not explain itself: ${result.message}`
        );
        assert.ok(
          fs.existsSync(path.join(project, '.dart_tool', 'build', 'asset_graph.json')),
          'the cache directory was deleted while the build was running'
        );
      } finally {
        service.stop();
      }
    });

    await acheck('a project path that does not exist is an error, not "Already clean"', async () => {
      const service = new BuildRunnerService();
      const missing = path.join(tempDir('af-p4-missing-'), 'no-such-project');
      const result = await service.clearCache(missing);
      assert.strictEqual(result.ok, false, `missing path reported as clean: ${result.message}`);
      assert.ok(!/already clean/i.test(result.message), `message says "Already clean" for a path that does not exist: ${result.message}`);
    });

    await acheck('a real cache is removed when nothing is running', async () => {
      const project = projectWithCache();
      const service = new BuildRunnerService();
      const result = await service.clearCache(project);
      assert.strictEqual(result.ok, true, `cache not cleaned: ${result.message}`);
      assert.ok(!fs.existsSync(path.join(project, '.dart_tool', 'build')), 'the cache directory is still there');
    });
  } finally {
    restore();
  }
}

main().then(() => finish(), error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  finish();
});
