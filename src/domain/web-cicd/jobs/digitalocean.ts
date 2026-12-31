import { CHECKOUT, DO_APP_DEPLOY } from '../actions';
import { renderVerifyStep } from '../verifyStep';

export function renderDigitaloceanJob(): string {
  return `  deploy-digitalocean:
    name: Deploy to DigitalOcean App Platform
    needs: [plan, build, publish-assets]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'digitalocean') && github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: ${CHECKOUT}

      - name: Check the app spec
        shell: bash
        run: |
          if [ ! -f .do/app.yaml ]; then
            echo "::error title=No app spec::Add .do/app.yaml to the repository. It must point at the deploy-assets branch with an empty build command."
            exit 1
          fi

      - name: Deploy the app
        id: deploy
        uses: ${DO_APP_DEPLOY}
        with:
          token: \${{ secrets.DIGITALOCEAN_ACCESS_TOKEN }}
          app_spec_location: .do/app.yaml

${renderVerifyStep({ label: 'DigitalOcean App Platform', platformUrl: '\${{ fromJSON(steps.deploy.outputs.app).default_ingress }}' })}`;
}
