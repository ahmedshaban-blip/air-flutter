/**
 * Render and DigitalOcean build from a git branch on their side, so the built
 * output is committed to a dedicated branch that both services watch. This keeps
 * one build for every platform and makes Flutter web work there too.
 */
export function renderPublishAssetsJob(): string {
  return `  publish-assets:
    name: Publish the build to the deploy branch
    needs: [plan, build]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'render') || contains(fromJSON(needs.plan.outputs.enabled), 'digitalocean')
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - name: Download the built site
        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: site
          path: site

      - name: Commit it to the deploy branch
        shell: bash
        env:
          BRANCH: \${{ env.DEPLOY_ASSETS_BRANCH }}
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
        run: |
          set -euo pipefail
          if [ -z "$BRANCH" ]; then
            echo "::error title=No deploy branch::Set DEPLOY_ASSETS_BRANCH in the settings block."
            exit 1
          fi
          cd site
          git init -q -b "$BRANCH"
          git config user.name "air-flutter-deploy"
          git config user.email "actions@users.noreply.github.com"
          git add -A
          git commit -q -m "build \${GITHUB_SHA:0:7} from \${GITHUB_REF_NAME}"
          git push --force "https://x-access-token:\${GH_TOKEN}@github.com/\${GITHUB_REPOSITORY}.git" "$BRANCH"
          echo "Pushed the build to the $BRANCH branch."
`;
}
