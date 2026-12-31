import { DOWNLOAD_ARTIFACT } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderCloudflareJob(): string {
  return `  deploy-cloudflare:
    name: Deploy to Cloudflare Workers
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'cloudflare')
    runs-on: ubuntu-latest
    env:
      CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_ACCOUNT_ID: \${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Upload a preview version
        if: github.event_name == 'pull_request'
        shell: bash
        run: |
          set -euo pipefail
          name="\${CF_WORKER_NAME:-\${GITHUB_REPOSITORY#*/}}"
          if ! npx --yes wrangler@4 versions upload --assets=./site --name="$name" --compatibility-date="$CF_COMPATIBILITY_DATE" --preview-alias="pr-\${{ github.event.pull_request.number }}"; then
            echo "::notice title=Cloudflare preview skipped::The Worker must exist before a version can be uploaded. Run this workflow once from the default branch to create it."
          fi

      - name: Deploy to production
        if: github.event_name != 'pull_request'
        shell: bash
        run: |
          set -euo pipefail
          name="\${CF_WORKER_NAME:-\${GITHUB_REPOSITORY#*/}}"
          npx --yes wrangler@4 deploy --assets=./site --name="$name" --compatibility-date="$CF_COMPATIBILITY_DATE" 2>&1 | tee -a "$RUNNER_TEMP/deploy.log"

${renderVerifyStep({ label: 'Cloudflare Workers', fromLog: true })}`;
}
