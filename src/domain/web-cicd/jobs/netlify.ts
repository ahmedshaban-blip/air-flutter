import { DOWNLOAD_ARTIFACT } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderNetlifyJob(): string {
  return `  deploy-netlify:
    name: Deploy to Netlify
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'netlify')
    runs-on: ubuntu-latest
    env:
      NETLIFY_AUTH_TOKEN: \${{ secrets.NETLIFY_AUTH_TOKEN }}
      NETLIFY_SITE_ID: \${{ secrets.NETLIFY_SITE_ID }}
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Deploy a draft (pull request)
        if: github.event_name == 'pull_request'
        env:
          PR_NUMBER: \${{ github.event.pull_request.number }}
        run: npx --yes netlify-cli@latest deploy --dir=site --message "PR $PR_NUMBER"

      - name: Deploy to production
        if: github.event_name != 'pull_request'
        env:
          COMMIT_SHA: \${{ github.sha }}
        run: npx --yes netlify-cli@latest deploy --prod --dir=site --message "$COMMIT_SHA" 2>&1 | tee -a "$RUNNER_TEMP/deploy.log"

${renderVerifyStep({ label: 'Netlify', fromLog: true })}`;
}
