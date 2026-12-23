'use strict';
/**
 * Area 3 — The target branch and webBaseHref never reach a shell unsafely.
 *
 * Contract under test:
 *   - a branch name with a space, a leading dash or a shell metacharacter is
 *     refused before anything is written to the project;
 *   - an ordinary branch name still generates;
 *   - a webBaseHref carrying a shell metacharacter can never execute a second
 *     command: either generation refuses it, or the value reaches `flutter`
 *     as one literal argument.
 *
 * The base-href check runs the real generated command line through bash with a
 * fake `flutter` on PATH, so it measures what a runner would do, not what the
 * YAML looks like.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const yaml = require('js-yaml');
const {
  out,
  acheck,
  finish,
  flutterProject,
  sanitizedPayload,
  fakeBin,
  withPathFirst,
  tempDir
} = require('./helpers');

const { WorkflowGenerator } = require(out('domain', 'workflow-generator'));

const workflowDir = projectDir => path.join(projectDir, '.github', 'workflows');

async function expectRefused(label, payload) {
  const project = flutterProject();
  const before = fs.readFileSync(project.gradlePath, 'utf8');
  let error = null;
  try {
    await WorkflowGenerator.writeWorkflowFiles({ ...payload(project.dir) });
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, `${label}: the request was accepted`);
  assert.ok(
    !fs.existsSync(workflowDir(project.dir)) || fs.readdirSync(workflowDir(project.dir)).length === 0,
    `${label}: a workflow file was written before the value was refused`
  );
  assert.strictEqual(fs.readFileSync(project.gradlePath, 'utf8'), before, `${label}: build.gradle was touched`);
  return error;
}

async function main() {
  // --- Branch validation ---------------------------------------------------
  const withBranch = branch => projectPath => sanitizedPayload(projectPath, 'android', { branch });

  for (const branch of ['my branch', '-evil', 'main; touch PWNED', 'feature/x$(touch PWNED)']) {
    await acheck(`branch ${JSON.stringify(branch)} is refused before anything is written`, async () => {
      await expectRefused(`branch ${JSON.stringify(branch)}`, withBranch(branch));
    });
  }

  await acheck('branch feature/ok-name still generates', async () => {
    const project = flutterProject();
    await WorkflowGenerator.writeWorkflowFiles(sanitizedPayload(project.dir, 'android', { branch: 'feature/ok-name' }));
    const yamlText = fs.readFileSync(path.join(workflowDir(project.dir), 'build_apk.yml'), 'utf8');
    const parsed = yaml.load(yamlText);
    assert.deepStrictEqual(parsed.on.push.branches, ['feature/ok-name']);
  });

  // --- webBaseHref shell safety -------------------------------------------
  const NASTY = 'x"; touch PWNED; echo "';

  await acheck('webBaseHref with a shell metacharacter cannot run a second command', async () => {
    const project = flutterProject();
    let generated = null;
    try {
      await WorkflowGenerator.writeWorkflowFiles(sanitizedPayload(project.dir, 'web', { webBaseHref: NASTY }));
      generated = fs.readFileSync(path.join(workflowDir(project.dir), 'build_web.yml'), 'utf8');
    } catch (error) {
      // Refusing the value outright is an acceptable answer, as long as the
      // message points at the field.
      assert.ok(/base.?href|webBaseHref/i.test(error.message), `refused, but the error does not mention the base href: ${error.message}`);
      return;
    }

    const parsed = yaml.load(generated);
    assert.ok(parsed && parsed.jobs && parsed.jobs.build, 'the generated workflow is not valid YAML');

    const runLines = [];
    for (const step of parsed.jobs.build.steps) {
      if (typeof step.run === 'string' && step.run.includes('flutter build web')) runLines.push(step.run);
    }
    assert.strictEqual(runLines.length, 1, 'expected exactly one `flutter build web` step');

    const line = runLines[0].split('\n').find(text => text.includes('flutter build web'));
    const command = line.slice(line.indexOf('flutter build web'));

    const workDir = tempDir('af-p4-web-');
    const argvFile = path.join(workDir, 'argv.txt');
    const flutter = fakeBin('flutter', 'printf "%s\\n" "$@" > "$AF_ARGV"');
    process.env.AF_ARGV = argvFile;
    const restore = withPathFirst(flutter.dir);
    try {
      execFileSync('bash', ['-c', command], { cwd: workDir, env: process.env, stdio: 'pipe' });
    } finally {
      restore();
    }

    assert.ok(!fs.existsSync(path.join(workDir, 'PWNED')), 'the injected command executed (a second command ran)');

    const argv = fs.readFileSync(argvFile, 'utf8').split('\n');
    const index = argv.indexOf('--base-href');
    assert.ok(index !== -1, `flutter received no --base-href (argv: ${argv.join(' ')})`);
    const value = argv[index + 1];
    assert.ok(value !== undefined, '--base-href had no value');
    assert.ok(value.includes('touch PWNED'), `the base href did not arrive as one literal argument; got ${JSON.stringify(value)}`);
    assert.strictEqual(value, `/x"; touch PWNED; echo "/`, `the base href was altered: ${JSON.stringify(value)}`);
  });

  await acheck('a plain webBaseHref still reaches flutter intact', async () => {
    const project = flutterProject();
    await WorkflowGenerator.writeWorkflowFiles(sanitizedPayload(project.dir, 'web', { webBaseHref: 'my-app' }));
    const generated = fs.readFileSync(path.join(workflowDir(project.dir), 'build_web.yml'), 'utf8');
    const line = generated.split('\n').find(text => text.includes('flutter build web'));
    const command = line.slice(line.indexOf('flutter build web'));

    const workDir = tempDir('af-p4-web-');
    const argvFile = path.join(workDir, 'argv.txt');
    const flutter = fakeBin('flutter', 'printf "%s\\n" "$@" > "$AF_ARGV"');
    process.env.AF_ARGV = argvFile;
    const restore = withPathFirst(flutter.dir);
    try {
      execFileSync('bash', ['-c', command], { cwd: workDir, env: process.env, stdio: 'pipe' });
    } finally {
      restore();
    }
    const argv = fs.readFileSync(argvFile, 'utf8').split('\n');
    const index = argv.indexOf('--base-href');
    assert.ok(index !== -1, 'no --base-href argument');
    assert.strictEqual(argv[index + 1], '/my-app/', `base href arrived as ${JSON.stringify(argv[index + 1])}`);
  });
}

main().then(() => finish(), error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  finish();
});
