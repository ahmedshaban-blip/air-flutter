import { WebCicdOptions, WEB_CICD_MARKER } from './types';
import { getPlatform } from './platforms';

function triggerBlock(options: WebCicdOptions, withPlatformsInput: boolean): string {
  const branch = `      - "${options.branch}"`;
  const parts: string[] = [];
  const azure = options.platforms.includes('azure');

  if (options.triggers.includes('push')) {
    parts.push(`  push:\n    branches:\n${branch}`);
  }
  if (options.triggers.includes('pull_request')) {
    const types = azure ? '\n    types: [opened, synchronize, reopened, closed]' : '';
    parts.push(`  pull_request:\n    branches:\n${branch}${types}`);
  }
  const inputs: string[] = [];
  if (withPlatformsInput) {
    inputs.push(
      `      platforms:\n        description: 'auto = every platform whose secrets exist, or a comma list of platform ids'\n        type: string\n        default: auto`
    );
  }
  inputs.push(
    `      dry_run:\n        description: 'Plan only: build and check secrets, upload nothing'\n        type: boolean\n        default: false`
  );
  parts.push(`  workflow_dispatch:\n    inputs:\n${inputs.join('\n')}`);
  return parts.join('\n');
}

/** The per-project settings block: the only lines a user is expected to edit. */
function settingsBlock(options: WebCicdOptions): string {
  const lines = [
    `  BUILD_COMMAND: ''`,
    `  OUTPUT_DIR: ''`,
    `  BASE_HREF: '${options.baseHref || '/'}'`,
    `  SITE_URL: '${options.siteUrl || ''}'`,
    `  SITE_MARKER: '${options.siteMarker || ''}'`
  ];
  const ids = options.platforms;
  if (ids.includes('cloudflare')) {
    lines.push(`  CF_WORKER_NAME: '${options.cfWorkerName || ''}'`);
    lines.push(`  CF_COMPATIBILITY_DATE: '${options.generatedAt || '2026-01-01'}'`);
  }
  if (ids.includes('hostinger')) {
    lines.push(`  HOSTINGER_REMOTE_PATH: '${options.hostingRemotePath || ''}'`);
  }
  if (ids.includes('surge')) {
    lines.push(`  SURGE_DOMAIN: '${options.surgeDomain || ''}'`);
  }
  if (ids.includes('railway')) {
    lines.push(`  RAILWAY_SERVICE: '${options.railwayService || ''}'`);
  }
  if (ids.some(id => getPlatform(id).needsPublishBranch)) {
    lines.push(`  DEPLOY_ASSETS_BRANCH: 'deploy-assets'`);
  }
  const buildEnv = options.buildEnv || [];
  if (buildEnv.length > 0) {
    // Documentation only: the wiring lives in the plan and build steps. Values
    // are never written here, only the variable name and the secret it reads.
    lines.push(`  # Build-time variables, exported to the build step only. Regenerate from the panel to change them.`);
    buildEnv.forEach(entry => lines.push(`  #   ${entry.name} <- secret ${entry.secret}`));
  }
  return lines.join('\n');
}

export function renderHeader(options: WebCicdOptions, title: string, withPlatformsInput: boolean): string {
  return `${WEB_CICD_MARKER}
# Regenerate from the Air Flutter panel (Web CI CD tab). Hand edits are lost on regenerate.
name: ${title}
run-name: ${title} · \${{ github.ref_name }}

on:
${triggerBlock(options, withPlatformsInput)}

permissions:
  contents: read

concurrency:
  group: deploy-\${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: \${{ github.event_name == 'pull_request' }}

env:
  # Project settings. Edit these, not the jobs.
${settingsBlock(options)}
`;
}
