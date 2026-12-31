const assert = require('assert');
const { WEB_CICD_PLATFORMS } = require('../out/domain/web-cicd/platformRegistry');
const { generateWebCicdFiles } = require('../out/domain/web-cicd/write');

const options = {
  projectPath: '/tmp/project',
  branch: 'main',
  triggers: ['push', 'pull_request'],
  layout: 'separate',
  generatedAt: '2026-12-31'
};

console.log('🧪 Web CI/CD pull-request safety');

WEB_CICD_PLATFORMS.forEach(platform => {
  const content = generateWebCicdFiles({ ...options, platforms: [platform.id] })[0].content;
  const jobBlock = (content.split(`  deploy-${platform.id}:`)[1] || '').split(/\n  (?=\S)/)[0];
  if (platform.id === 'azure') {
    // Azure decides preview versus production from production_branch, not from a step guard.
    assert.ok(jobBlock.includes('production_branch: "main"'), 'azure: production_branch drives the split');
    assert.ok(jobBlock.includes("github.event.action != 'closed'"), 'azure: the close event is not a deploy');
    console.log('✅ azure previews on pull requests through production_branch');
  } else if (platform.preview) {
    assert.ok(/pull_request/.test(jobBlock), `${platform.id}: has a pull-request path`);
    console.log(`✅ ${platform.id} previews on pull requests`);
  } else {
    assert.ok(/github\.event_name != 'pull_request'/.test(jobBlock), `${platform.id}: cannot run on a pull request`);
    assert.ok(content.includes(platform.previewSkipReason), `${platform.id}: reports why it is skipped`);
    console.log(`✅ ${platform.id} is skipped on pull requests, with a reason`);
  }
});

const azure = generateWebCicdFiles({ ...options, platforms: ['azure'] })[0].content;
assert.ok(azure.includes("github.event.action == 'closed'"), 'azure: preview environment is closed with the PR');
assert.ok(azure.includes('types: [opened, synchronize, reopened, closed]'), 'azure: the closed event is subscribed');

const hostinger = generateWebCicdFiles({ ...options, platforms: ['hostinger'] })[0].content;
assert.ok(!/^\s+run: .*sftp/mi.test(hostinger) || hostinger.includes("github.event_name != 'pull_request'"),
  'hostinger: no SFTP upload on a pull request');
console.log('🎉 pull-request safety verified');
