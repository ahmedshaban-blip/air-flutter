#!/usr/bin/env node
'use strict';
/**
 * Package 4 acceptance suite runner.
 *
 *   node test/acceptance/run.js            run every area
 *   node test/acceptance/run.js --only=09  run the areas whose file name matches
 *   node test/acceptance/run.js --json     machine-readable result on stdout
 *
 * Each area runs in its own process so one crash cannot hide the rest. The
 * exit code is non-zero when any assertion failed.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const onlyArg = process.argv.find(argument => argument.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : null;
const asJson = process.argv.includes('--json');

const files = fs
  .readdirSync(__dirname)
  .filter(name => /^p\d+-\d+-.+\.js$/.test(name))
  .filter(name => !only || name.includes(only))
  .sort();

const areas = [];

for (const file of files) {
  const started = Date.now();
  const run = spawnSync(process.execPath, [path.join(__dirname, file)], {
    encoding: 'utf8',
    timeout: 120000,
    env: process.env
  });
  const output = `${run.stdout || ''}${run.stderr || ''}`;
  const checks = [];
  for (const line of output.split('\n')) {
    if (!line.startsWith('CHECK|')) continue;
    const [, name, verdict, message] = line.split('|');
    checks.push({ name, ok: verdict === 'PASS', message: message || '' });
  }
  const crashed = checks.length === 0;
  if (crashed) {
    checks.push({
      name: 'suite crashed',
      ok: false,
      message: output.split('\n').filter(Boolean).slice(-6).join(' / ').slice(0, 500)
    });
  }
  areas.push({
    file,
    title: file.replace(/^p\d+-\d+-/, '').replace(/\.js$/, '').replace(/-/g, ' '),
    durationMs: Date.now() - started,
    checks
  });
}

const total = areas.reduce((sum, area) => sum + area.checks.length, 0);
const passed = areas.reduce((sum, area) => sum + area.checks.filter(check => check.ok).length, 0);

if (asJson) {
  process.stdout.write(`${JSON.stringify({ total, passed, failed: total - passed, areas }, null, 2)}\n`);
} else {
  for (const area of areas) {
    const areaPassed = area.checks.filter(check => check.ok).length;
    process.stdout.write(`\n${area.file}  (${areaPassed}/${area.checks.length}, ${area.durationMs}ms)\n`);
    for (const check of area.checks) {
      process.stdout.write(`  ${check.ok ? 'PASS' : 'FAIL'}  ${check.name}\n`);
      if (!check.ok && check.message) process.stdout.write(`        ${check.message}\n`);
    }
  }
  process.stdout.write(`\nTOTAL ${passed}/${total} assertions passed\n`);
}

if (passed !== total) process.exitCode = 1;
