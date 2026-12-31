const assert = require('assert');
const { WEB_CICD_PLATFORMS } = require('../out/domain/web-cicd/platformRegistry');
const { buildInstructions } = require('../out/domain/web-cicd/instructions');

const options = {
  projectPath: '/tmp/project',
  branch: 'main',
  triggers: ['push', 'pull_request'],
  layout: 'single',
  platforms: WEB_CICD_PLATFORMS.map(platform => platform.id),
  generatedAt: '2026-12-31'
};
const text = buildInstructions({ options, repoSlug: 'ahmedshaban-blip/demo', fileNames: ['deploy.yml'] });

console.log('🧪 Web CI/CD instructions');
WEB_CICD_PLATFORMS.forEach(platform => {
  assert.ok(text.includes(platform.label), `${platform.id}: label named`);
  platform.secrets.forEach(secret => assert.ok(text.includes(secret), `${platform.id}: ${secret} named`));
  assert.ok(text.includes(platform.docsUrl), `${platform.id}: doc link present`);
});
assert.ok(text.includes('https://github.com/ahmedshaban-blip/demo/settings/secrets/actions'), 'direct secrets link');
assert.ok(text.includes('.github/workflows/deploy.yml'), 'written path named');
assert.ok(/never touch production/.test(text), 'the pull-request guarantee is stated');

const withoutRemote = buildInstructions({ options, repoSlug: null, fileNames: ['deploy.yml'] });
assert.ok(withoutRemote.includes('Push it to GitHub first'), 'no remote is handled honestly');
console.log('🎉 instructions verified');
