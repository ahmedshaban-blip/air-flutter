import { DOWNLOAD_ARTIFACT } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderVercelJob(): string {
  return `  deploy-vercel:
    name: Deploy to Vercel
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'vercel')
    runs-on: ubuntu-latest
    env:
      VERCEL_TOKEN: \${{ secrets.VERCEL_TOKEN }}
      VERCEL_ORG_ID: \${{ secrets.VERCEL_ORG_ID }}
      VERCEL_PROJECT_ID: \${{ secrets.VERCEL_PROJECT_ID }}
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Deploy a preview (pull request)
        if: github.event_name == 'pull_request'
        run: npx --yes vercel@latest deploy ./site --yes

      - name: Deploy to production
        if: github.event_name != 'pull_request'
        run: npx --yes vercel@latest deploy ./site --prod --yes 2>&1 | tee -a "$RUNNER_TEMP/deploy.log"

${renderVerifyStep({ label: 'Vercel', fromLog: true })}`;
}
