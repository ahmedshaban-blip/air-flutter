import { DOWNLOAD_ARTIFACT } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderSurgeJob(): string {
  return `  deploy-surge:
    name: Deploy to Surge
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'surge')
    runs-on: ubuntu-latest
    env:
      SURGE_TOKEN: \${{ secrets.SURGE_TOKEN }}
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Check the domain setting
        shell: bash
        run: |
          if [ -z "\${SURGE_DOMAIN:-}" ]; then
            echo "::error title=No Surge domain::Set SURGE_DOMAIN in the settings block at the top of this workflow."
            exit 1
          fi

      - name: Publish a preview
        if: github.event_name == 'pull_request'
        run: npx --yes surge@latest ./site "$SURGE_DOMAIN" --preview

      - name: Publish to production
        if: github.event_name != 'pull_request'
        run: npx --yes surge@latest ./site "$SURGE_DOMAIN"

${renderVerifyStep({ label: 'Surge', platformUrl: 'https://\${{ env.SURGE_DOMAIN }}' })}`;
}
