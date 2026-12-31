import { WebCicdOptions } from './types';
import { getPlatform } from './platforms';

function jobNameFor(platformId: string): string {
  return `deploy-${platformId}`;
}

export function reportNeeds(options: WebCicdOptions): string[] {
  const needs = ['plan', 'build'];
  const publishes = options.platforms.some(id => getPlatform(id).needsPublishBranch);
  if (publishes) needs.push('publish-assets');
  options.platforms.forEach(id => needs.push(jobNameFor(id)));
  return needs;
}

export function renderReportJob(options: WebCicdOptions): string {
  const ids = options.platforms as string[];
  const resultEnv = ids
    .map(id => `          R_${id.replace(/-/g, '_')}: \${{ needs.${jobNameFor(id)}.result }}`)
    .join('\n');
  const rows = ids
    .map(id => `            echo "| ${id} | \${R_${id.replace(/-/g, '_')}} |"`)
    .join('\n');
  const failures = ids
    .map(id => `          [ "\${R_${id.replace(/-/g, '_')}}" = "failure" ] && failed="$failed ${id}"`)
    .join('\n');
  const skipped = ids
    .filter(id => !getPlatform(id).preview)
    .map(id => `              echo "- ${id}: ${getPlatform(id).previewSkipReason || 'no preview on pull requests'}"`)
    .join('\n');
  const secretsRows = ids
    .map(id => {
      const platform = getPlatform(id);
      if (platform.secrets.length === 0) return '';
      return `              echo "- ${platform.label}: ${platform.secrets.join(', ')}"`;
    })
    .filter(Boolean)
    .join('\n');

  return `  report:
    name: Report
    needs: [${reportNeeds(options).join(', ')}]
    if: always()
    runs-on: ubuntu-latest
    steps:
      - name: Write the run summary
        shell: bash
        env:
          MISSING: \${{ needs.plan.outputs.missing }}
${resultEnv}
        run: |
          set -uo pipefail
          failed=""
          {
            echo "## Deploy report"
            echo ""
            echo "| platform | result |"
            echo "| --- | --- |"
${rows}
            if [ "\${GITHUB_EVENT_NAME}" = "pull_request" ]; then
              echo ""
              echo "### Skipped on this pull request"
${skipped || '              echo "- none"'}
            fi
            if [ -n "\${MISSING:-}" ]; then
              echo ""
              echo "### Secrets still missing"
              echo "$MISSING" | tr ';' '\\n' | sed '/^$/d'
            fi
            echo ""
            echo "### Secrets this workflow reads"
${secretsRows || '            echo "- none"'}
            echo ""
            echo "Add them at https://github.com/\${GITHUB_REPOSITORY}/settings/secrets/actions"
          } >> "$GITHUB_STEP_SUMMARY"
${failures}
          if [ -n "$failed" ]; then
            echo "::error title=Deploy failed::$failed"
            exit 1
          fi
`;
}
