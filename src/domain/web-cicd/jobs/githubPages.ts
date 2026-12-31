import { DEPLOY_PAGES, DOWNLOAD_ARTIFACT, UPLOAD_PAGES_ARTIFACT } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderGithubPagesJob(): string {
  return `  deploy-github-pages:
    name: Deploy to GitHub Pages
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'github-pages') && github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: \${{ steps.pages.outputs.page_url }}
    steps:
      - name: Download the built site
        uses: ${DOWNLOAD_ARTIFACT}
        with:
          name: site
          path: site

      - name: Package the site
        uses: ${UPLOAD_PAGES_ARTIFACT}
        with:
          path: site

      - name: Deploy
        id: pages
        uses: ${DEPLOY_PAGES}

${renderVerifyStep({ label: 'GitHub Pages', platformUrl: '\${{ steps.pages.outputs.page_url }}' })}`;
}
