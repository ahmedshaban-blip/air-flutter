// Conformance: the generated workflows must match the actions and secrets they claim.
// Network is required for the action.yml checks, and a failed fetch fails the suite.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const yaml = require('js-yaml');
const { WEB_CICD_PLATFORMS } = require('../out/domain/web-cicd/platformRegistry');
const { generateWebCicdFiles } = require('../out/domain/web-cicd/write');

// The source of truth this suite enforces, with the page each name came from.
const SECRETS = {
  'cloudflare': { names: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'], doc: 'https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/' },
  'github-pages': { names: [], doc: 'https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages' },
  'surge': { names: ['SURGE_TOKEN'], doc: 'https://surge.sh/docs/cli/automation' },
  'railway': { names: ['RAILWAY_TOKEN'], doc: 'https://railway.com/guides/github-actions' },
  'netlify': { names: ['NETLIFY_AUTH_TOKEN', 'NETLIFY_SITE_ID'], doc: 'https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/' },
  'vercel': { names: ['VERCEL_TOKEN', 'VERCEL_ORG_ID', 'VERCEL_PROJECT_ID'], doc: 'https://vercel.com/guides/how-can-i-use-github-actions-with-vercel' },
  'azure': { names: ['AZURE_STATIC_WEB_APPS_API_TOKEN'], doc: 'https://learn.microsoft.com/en-us/azure/static-web-apps/github-actions-workflow' },
  'hostinger': { names: ['HOSTINGER_HOST', 'HOSTINGER_USERNAME', 'HOSTINGER_PASSWORD', 'HOSTINGER_PORT'], doc: 'https://docs.hostinger.com/websites/ftp-ssh' },
  'firebase': { names: ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_PROJECT_ID'], doc: 'https://firebase.google.com/docs/hosting/github-integration' },
  'render': { names: ['RENDER_DEPLOY_HOOK_URL'], doc: 'https://render.com/docs/deploy-hooks' },
  'digitalocean': { names: ['DIGITALOCEAN_ACCESS_TOKEN'], doc: 'https://docs.digitalocean.com/products/app-platform/how-to/deploy-from-github-actions/' }
};

const options = {
  projectPath: '/tmp/conformance',
  branch: 'main',
  triggers: ['push', 'pull_request', 'workflow_dispatch'],
  layout: 'single',
  generatedAt: '2026-12-31',
  platforms: WEB_CICD_PLATFORMS.map(platform => platform.id)
};

function fetchText(url) {
  return execFileSync('curl', ['-fsSL', '--max-time', '25', url], { encoding: 'utf8' });
}

const actionCache = new Map();
function actionInputs(spec) {
  if (actionCache.has(spec)) return actionCache.get(spec);
  const [ref, sha] = spec.split('@');
  const parts = ref.split('/');
  const repo = `${parts[0]}/${parts[1]}`;
  const sub = parts.slice(2).join('/');
  const base = `https://raw.githubusercontent.com/${repo}/${sha}${sub ? '/' + sub : ''}`;
  let text;
  try {
    text = fetchText(`${base}/action.yml`);
  } catch (error) {
    text = fetchText(`${base}/action.yaml`);
  }
  const manifest = yaml.load(text);
  const inputs = Object.keys(manifest.inputs || {});
  actionCache.set(spec, inputs);
  return inputs;
}

function stepsOf(doc) {
  return Object.values(doc.jobs || {}).flatMap(job => job.steps || []);
}

console.log('🧪 Web CI/CD conformance');

const single = generateWebCicdFiles(options)[0];
const separate = generateWebCicdFiles({ ...options, layout: 'separate' });
const documents = [single, ...separate].map(file => ({ file, doc: yaml.load(file.content) }));

// 1. Every action pinned to a 40-character SHA.
documents.forEach(({ file, doc }) => {
  stepsOf(doc).filter(step => step.uses).forEach(step => {
    assert.match(step.uses, /^[^@\s]+@[0-9a-f]{40}$/, `${file.fileName}: ${step.uses} is not pinned to a SHA`);
  });
});
console.log('✅ every uses: is a full commit SHA');

// 2. Every with: key exists in that action's action.yml at that SHA.
const used = new Set();
documents.forEach(({ doc }) => stepsOf(doc).filter(step => step.uses).forEach(step => used.add(step.uses)));
used.forEach(spec => {
  const inputs = actionInputs(spec);
  documents.forEach(({ file, doc }) => {
    stepsOf(doc).filter(step => step.uses === spec && step.with).forEach(step => {
      Object.keys(step.with).forEach(key => {
        assert.ok(inputs.includes(key), `${file.fileName}: ${spec} has no input "${key}" (inputs: ${inputs.join(', ')})`);
      });
    });
  });
  console.log(`✅ ${spec.split('@')[0]}: ${inputs.length} inputs checked against its action.yml`);
});

// 3. Secret names equal the table, per platform.
separate.forEach(file => {
  const id = file.fileName.replace(/^deploy-/, '').replace(/\.yml$/, '');
  const found = new Set();
  const regex = /secrets\.([A-Z0-9_]+)/g;
  let match;
  while ((match = regex.exec(file.content)) !== null) found.add(match[1]);
  found.delete('GITHUB_TOKEN');
  const expected = SECRETS[id].names.slice().sort();
  assert.deepStrictEqual(Array.from(found).sort(), expected,
    `${id}: secrets differ from the table at ${SECRETS[id].doc}`);
  console.log(`✅ ${id}: ${expected.length} secret(s) match ${SECRETS[id].doc}`);
});

// 4. No step echoes or prints a secret.
documents.forEach(({ file, content }) => {
  assert.ok(!/(echo|printf)[^\n]*secrets\./.test(content), `${file.fileName}: echoes a secret`);
  assert.ok(!/set\s+-x/.test(content), `${file.fileName}: enables xtrace`);
});
console.log('✅ no step echoes a secret and nothing enables xtrace');

// 4b. Build-time variables are optional, generic, and never printed.
const BUILD_ENV = [
  { name: 'VITE_SUPABASE_URL', secret: 'SUPABASE_URL' },
  { name: 'VITE_SUPABASE_KEY', secret: 'SUPABASE_ANON_KEY' }
];
const envSingle = generateWebCicdFiles({ ...options, buildEnv: BUILD_ENV })[0];
const envSeparate = generateWebCicdFiles({ ...options, layout: 'separate', buildEnv: BUILD_ENV });
const envDocuments = [envSingle, ...envSeparate].map(file => ({ file, doc: yaml.load(file.content) }));

envDocuments.forEach(({ file, doc }) => {
  const buildStep = doc.jobs.build.steps.find(step => step.name === 'Build');
  BUILD_ENV.forEach(entry => {
    assert.strictEqual(buildStep.env[entry.name], `\${{ secrets.${entry.secret} }}`,
      `${file.fileName}: ${entry.name} must read ${entry.secret} on the build step`);
  });
  // A script may name a variable when it reports a missing secret, but it must
  // never expand its value: the value exists only as an env entry.
  Object.values(doc.jobs).forEach(job => {
    (job.steps || []).forEach(step => {
      const script = step.run || '';
      BUILD_ENV.forEach(entry => {
        assert.ok(!script.includes(`$${entry.name}`) && !script.includes(`\${${entry.name}`),
          `${file.fileName}: ${step.name || step.uses} expands ${entry.name}`);
        script.split('\n').forEach(line => {
          if (!/\b(echo|printf)\b/.test(line)) return;
          assert.ok(!line.includes(entry.name), `${file.fileName}: ${step.name || step.uses} prints ${entry.name}`);
        });
      });
    });
  });
  assert.ok(!/(echo|printf)[^\n]*secrets\./.test(file.content), `${file.fileName}: echoes a secret`);
});
console.log(`✅ ${BUILD_ENV.length} build-time variables stay on the build step in ${envDocuments.length} files`);

// 4c. A configured build variable adds exactly one secret to the table's set.
envSeparate.forEach(file => {
  const id = file.fileName.replace(/^deploy-/, '').replace(/\.yml$/, '');
  const found = new Set();
  const regex = /secrets\.([A-Z0-9_]+)/g;
  let match;
  while ((match = regex.exec(file.content)) !== null) found.add(match[1]);
  found.delete('GITHUB_TOKEN');
  const expected = [...SECRETS[id].names, ...BUILD_ENV.map(entry => entry.secret)].sort();
  assert.deepStrictEqual(Array.from(found).sort(), expected,
    `${id}: a build variable must add its secret and nothing else (${SECRETS[id].doc})`);
});
console.log('✅ build-time secrets are the only addition to each platform\'s secret set');

// 5. actionlint over every generated file.
function actionlintBinary() {
  const candidates = [process.env.ACTIONLINT, '/workspace/tools-bin/actionlint'];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  try {
    execFileSync('actionlint', ['--version'], { stdio: 'ignore' });
    return 'actionlint';
  } catch {
    throw new Error('actionlint is not available; the conformance suite refuses to pass without it');
  }
}
const lintDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcc-lint-'));
const lintFiles = [single, ...separate, envSingle, ...envSeparate].map(file => {
  const target = path.join(lintDir, file.fileName);
  fs.writeFileSync(target, file.content);
  return target;
});
const actionlint = actionlintBinary();
const shellcheck = fs.existsSync('/workspace/tools-bin/shellcheck') ? ['-shellcheck=/workspace/tools-bin/shellcheck'] : [];
try {
  execFileSync(actionlint, [...shellcheck, ...lintFiles], { encoding: 'utf8' });
} catch (error) {
  throw new Error(`actionlint found problems:\n${error.stdout || error.message}`);
}
console.log(`✅ actionlint is clean across ${lintFiles.length} generated files`);
console.log('🎉 conformance verified');
