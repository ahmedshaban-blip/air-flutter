export function renderRenderJob(): string {
  return `  deploy-render:
    name: Deploy to Render
    needs: [plan, build, publish-assets]
    if: contains(fromJSON(needs.plan.outputs.enabled), 'render') && github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - name: Trigger the deploy
        run: curl -fsS -X POST "\${{ secrets.RENDER_DEPLOY_HOOK_URL }}"
`;
}
