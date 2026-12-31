import { DOWNLOAD_ARTIFACT } from '../actions';

export function renderRailwayJob(): string {
  return `  deploy-railway:
    name: Deploy to Railway
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'railway') && github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    env:
      RAILWAY_TOKEN: \${{ secrets.RAILWAY_TOKEN }}
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Deploy the Website
        shell: bash
        run: |
          set -euo pipefail
          if [ -n "\${RAILWAY_SERVICE:-}" ]; then
            npx --yes @railway/cli up ./site --path-as-root --website --service "$RAILWAY_SERVICE" --ci
          else
            npx --yes @railway/cli up ./site --path-as-root --website --ci
          fi
`;
}
