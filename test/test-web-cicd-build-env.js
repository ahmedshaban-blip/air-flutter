// Build-time env variables and the post-deploy live check.
// Both are optional: with no variables the generated files must be byte-identical
// to what the generator produced before the feature existed.
const assert = require('assert');
const yaml = require('js-yaml');
const { WEB_CICD_PLATFORMS } = require('../out/domain/web-cicd/platformRegistry');
const { generateWebCicdFiles } = require('../out/domain/web-cicd/write');
const { validateBuildEnv, validateOptions } = require('../out/domain/web-cicd/validate');

const base = {
  projectPath: '/tmp/build-env',
  branch: 'main',
  triggers: ['push', 'pull_request', 'workflow_dispatch'],
  layout: 'single',
  generatedAt: '2026-12-31'
};
const ids = ['cloudflare', 'hostinger', 'github-pages', 'netlify'];
const buildEnv = [
  { name: 'VITE_SUPABASE_URL', secret: 'SUPABASE_URL' },
  { name: 'VITE_SUPABASE_KEY', secret: 'SUPABASE_ANON_KEY' }
];

console.log('🧪 Web CI/CD build env and live check');

// 1. An empty list is the same file, byte for byte.
const plain = generateWebCicdFiles({ ...base, platforms: ids })[0];
const empty = generateWebCicdFiles({ ...base, platforms: ids, buildEnv: [] })[0];
assert.strictEqual(empty.content, plain.content, 'an empty buildEnv must not change the file');
assert.ok(!/Build-time variables/.test(empty.content), 'empty buildEnv writes no settings comment');
assert.ok(!/B_0:/.test(empty.content), 'empty buildEnv adds no plan env');
assert.ok(!/secrets\.SUPABASE_URL/.test(empty.content), 'empty buildEnv references no extra secret');
console.log('✅ an empty build-time list changes nothing');

// 2. Populated: the variables land on the build step and nowhere else.
const withEnv = generateWebCicdFiles({ ...base, platforms: ids, buildEnv })[0];
const doc = yaml.load(withEnv.content);
const plainDoc = yaml.load(plain.content);
const buildStep = doc.jobs.build.steps.find(step => step.name === 'Build');
const plainBuildStep = plainDoc.jobs.build.steps.find(step => step.name === 'Build');
assert.strictEqual(doc.jobs.build.steps.length, plainDoc.jobs.build.steps.length, 'no extra build step');
buildEnv.forEach(entry => {
  assert.strictEqual(buildStep.env[entry.name], `\${{ secrets.${entry.secret} }}`, `${entry.name} reads its secret`);
});
assert.deepStrictEqual(Object.keys(buildStep.env).sort(), ['BUILD_COMMAND', ...buildEnv.map(entry => entry.name)].sort(),
  'the build step env is exactly BUILD_COMMAND plus the configured variables');
assert.strictEqual(plainBuildStep.env.VITE_SUPABASE_URL, undefined, 'the plain file has no such variable');
Object.entries(doc.jobs).filter(([name]) => name !== 'build').forEach(([name, job]) => {
  (job.steps || []).forEach(step => {
    buildEnv.forEach(entry => {
      assert.ok(!(step.env || {})[entry.name], `${name}: ${step.name || step.uses} must not receive ${entry.name}`);
    });
  });
});
console.log('✅ build-time variables reach the build step only');

// 3. The plan job checks each variable and names the missing secret.
assert.match(withEnv.content, /B_0: \$\{\{ secrets\.SUPABASE_URL \}\}/, 'plan maps the first variable to its secret');
assert.match(withEnv.content, /B_1: \$\{\{ secrets\.SUPABASE_ANON_KEY \}\}/, 'plan maps the second variable to its secret');
buildEnv.forEach(entry => {
  assert.ok(withEnv.content.includes(`build variable ${entry.name} needs the secret ${entry.secret}`),
    `the run summary names ${entry.name} and ${entry.secret}`);
});
console.log('✅ a missing build variable is reported by name');

// 4. The value is never printed, and the name is only a key.
assert.ok(!/(echo|printf)[^\n]*VITE_SUPABASE/.test(withEnv.content), 'never echoes a build variable');
assert.ok(!/set\s+-x/.test(withEnv.content), 'never enables xtrace');
const mentions = withEnv.content.split('\n').filter(line => line.includes('VITE_SUPABASE_URL'));
assert.strictEqual(mentions.length, 3, `expected the settings comment, the plan check and the build env: ${mentions.join(' | ')}`);
console.log('✅ build variables are never printed');

// 5. Every deploy job ends with the live check, and a skip is loud.
const deployJobs = Object.entries(doc.jobs).filter(([name]) => name.startsWith('deploy-'));
assert.strictEqual(deployJobs.length, ids.length, 'one deploy job per platform');
deployJobs.forEach(([name, job]) => {
  const last = job.steps[job.steps.length - 1];
  assert.strictEqual(last.name, 'Verify the live site', `${name}: the live check runs last`);
  assert.ok(last.run.includes('curl'), `${name}: the check requests the URL`);
  assert.ok(last.run.includes('%{http_code}'), `${name}: the check reads the status code`);
  assert.ok(last.run.includes('!= "200"'), `${name}: a non-200 fails the job`);
  assert.ok(last.run.includes('grep -qF "$SITE_MARKER"'), `${name}: the marker is required when set`);
  assert.strictEqual(last.env.SITE_URL_SETTING, '${{ env.SITE_URL }}', `${name}: reads SITE_URL from the settings block`);
  assert.strictEqual(last.env.SITE_MARKER, '${{ env.SITE_MARKER }}', `${name}: reads SITE_MARKER from the settings block`);
  assert.ok(last.run.includes('::notice') && last.run.includes('GITHUB_STEP_SUMMARY'),
    `${name}: a run with no URL says so in the summary`);
});
assert.ok(/SITE_URL_SETTING: \$\{\{ env\.SITE_URL \}\}/.test(withEnv.content), 'SITE_URL is wired through');
const hostinger = yaml.load(generateWebCicdFiles({ ...base, platforms: ['hostinger'] })[0].content);
const hostingerVerify = hostinger.jobs['deploy-hostinger'].steps.slice(-1)[0];
assert.ok(hostingerVerify.run.includes('SFTP upload only knows the remote path'),
  'hostinger states why it cannot check the live site');
const render = yaml.load(generateWebCicdFiles({ ...base, platforms: ['render'] })[0].content);
assert.ok(render.jobs['deploy-render'].steps.slice(-1)[0].run.includes('deploy hook does not return the service URL'),
  'render states why it cannot check the live site');
console.log('✅ every deploy job verifies the live site, or says why it cannot');

// 6. The marker and URL from the panel reach the settings block.
const marked = generateWebCicdFiles({
  ...base, platforms: ['cloudflare'], siteUrl: 'https://example.com', siteMarker: '<div id="root">'
})[0];
assert.ok(marked.content.includes(`SITE_URL: 'https://example.com'`), 'SITE_URL is written to the settings block');
assert.ok(marked.content.includes(`SITE_MARKER: '<div id="root">'`), 'SITE_MARKER is written to the settings block');
assert.ok(plain.content.includes(`SITE_MARKER: ''`), 'an unset marker is an empty setting');
console.log('✅ the live URL and marker reach the settings block');

// 7. Validation: plain names only, no duplicates, empty is fine.
assert.strictEqual(validateBuildEnv(undefined), null, 'no list is valid');
assert.strictEqual(validateBuildEnv([]), null, 'an empty list is valid');
assert.strictEqual(validateBuildEnv(buildEnv), null, 'plain names are valid');
assert.match(validateBuildEnv([{ name: 'VITE URL', secret: 'X' }]), /not a valid variable name/);
assert.match(validateBuildEnv([{ name: 'OK', secret: 'a-b' }]), /not a valid secret name/);
assert.match(validateBuildEnv([{ name: 'A', secret: 'B' }, { name: 'A', secret: 'C' }]), /listed twice/);
const valid = { ...base, platforms: ['cloudflare'], triggers: ['push'] };
assert.strictEqual(validateOptions({ ...valid, buildEnv }), null, 'a valid list passes');
assert.match(validateOptions({ ...valid, buildEnv: [{ name: '1BAD', secret: 'X' }] }), /not a valid variable name/);
assert.match(validateOptions({ ...valid, siteMarker: "it's here" }), /cannot contain quotes/);
console.log('✅ invalid build variables are refused before a file is written');

// 8. Every platform still generates with a list configured.
WEB_CICD_PLATFORMS.forEach(platform => {
  const file = generateWebCicdFiles({ ...base, platforms: [platform.id], buildEnv })[0];
  assert.ok(yaml.load(file.content).jobs.build.steps.find(step => step.name === 'Build').env.VITE_SUPABASE_URL,
    `${platform.id}: keeps the build env`);
});
console.log('🎉 build env and live check verified');
