import { WebCicdOptions } from './types';
import { getPlatform } from './platforms';

export interface InstructionsInput {
  options: WebCicdOptions;
  /** "owner/repo" when the project has a GitHub remote, otherwise null. */
  repoSlug: string | null;
  fileNames: string[];
}

function secretsUrl(repoSlug: string | null): string {
  return repoSlug
    ? `https://github.com/${repoSlug}/settings/secrets/actions`
    : 'https://github.com/settings/secrets/actions';
}

/** The whole message the modal shows and the Copy button copies. */
export function buildInstructions(input: InstructionsInput): string {
  const { options, repoSlug, fileNames } = input;
  const lines: string[] = [];
  lines.push('Air Flutter — Web CI/CD setup');
  lines.push('');
  lines.push(`Written to .github/workflows/ in ${options.projectPath}`);
  fileNames.forEach(name => lines.push(`- .github/workflows/${name}`));
  lines.push('');
  lines.push(`Deploys on: ${options.triggers.join(', ')}`);
  lines.push(`Push branch: ${options.branch}`);
  lines.push('');

  const withSecrets = options.platforms.filter(id => getPlatform(id).secrets.length > 0);
  if (repoSlug) {
    lines.push(`Add the secrets at: ${secretsUrl(repoSlug)}`);
  } else {
    lines.push('This folder has no GitHub remote yet. Push it to GitHub first, then add the secrets at:');
    lines.push(secretsUrl(null));
  }
  lines.push('');

  withSecrets.forEach(id => {
    const platform = getPlatform(id);
    lines.push(`${platform.label} — ${platform.secrets.length} secret${platform.secrets.length === 1 ? '' : 's'}`);
    platform.secrets.forEach(secret => lines.push(`- ${secret}`));
    lines.push(`  ${platform.manualStep}`);
    lines.push('');
  });

  const withoutSecrets = options.platforms.filter(id => getPlatform(id).secrets.length === 0);
  withoutSecrets.forEach(id => {
    const platform = getPlatform(id);
    lines.push(`${platform.label} — no secrets`);
    lines.push(`  ${platform.manualStep}`);
    lines.push('');
  });

  const buildEnv = options.buildEnv || [];
  if (buildEnv.length > 0) {
    lines.push('Build-time variables (read from secrets, exported to the build step only)');
    buildEnv.forEach(entry => lines.push(`- ${entry.name} <- ${entry.secret}`));
    lines.push('  Add each secret above before the first run; the plan job reports any that are missing by name.');
    lines.push('');
  }

  lines.push('Live check after each deploy');
  if (options.siteUrl) {
    lines.push(`- Requests ${options.siteUrl}, needs a 200${options.siteMarker ? `, and needs the page to contain: ${options.siteMarker}` : ''}.`);
  } else {
    lines.push('- Requests the URL the platform prints and needs a 200. Set SITE_URL in the settings block to pin it.');
  }
  lines.push('- Platforms that never report a URL say so in the run summary instead of passing quietly.');
  lines.push('');

  const skipped = options.platforms.filter(id => !getPlatform(id).preview);
  if (options.triggers.includes('pull_request') && skipped.length > 0) {
    lines.push('Pull requests never touch production. These platforms are skipped on a pull request:');
    skipped.forEach(id => {
      const platform = getPlatform(id);
      lines.push(`- ${platform.label}: ${platform.previewSkipReason || 'no preview support'}`);
    });
    lines.push('');
  }

  lines.push('Docs for each method:');
  options.platforms.forEach(id => {
    const platform = getPlatform(id);
    lines.push(`- ${platform.label}: ${platform.docsUrl}`);
  });
  return lines.join('\n');
}
