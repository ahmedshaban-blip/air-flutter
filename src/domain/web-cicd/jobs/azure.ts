import { AZURE_SWA_DEPLOY, CHECKOUT, DOWNLOAD_ARTIFACT } from '../actions';
import { renderVerifyStep } from '../verifyStep';

/**
 * Azure decides preview versus production from `production_branch`: a run on any
 * other ref lands in a pre-production environment, which is deleted again by the
 * close job when the pull request closes.
 */
export function renderAzureJob(branch: string): string {
  return `  deploy-azure:
    name: Deploy to Azure Static Web Apps
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'azure') && github.event.action != 'closed'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - name: Checkout repository
        uses: ${CHECKOUT}

      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Deploy
        id: deploy
        uses: ${AZURE_SWA_DEPLOY}
        with:
          azure_static_web_apps_api_token: \${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
          repo_token: \${{ secrets.GITHUB_TOKEN }}
          action: upload
          app_location: site
          skip_app_build: true
          production_branch: "${branch}"

${renderVerifyStep({ label: 'Azure Static Web Apps', platformUrl: '\${{ steps.deploy.outputs.static_web_app_url }}' })}`;
}

export function renderAzureCloseJob(): string {
  return `  azure-close:
    name: Close the Azure preview environment
    if: github.event_name == 'pull_request' && github.event.action == 'closed'
    runs-on: ubuntu-latest
    steps:
      - name: Close the environment
        uses: ${AZURE_SWA_DEPLOY}
        with:
          azure_static_web_apps_api_token: \${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
          action: close
          app_location: "/"
`;
}
