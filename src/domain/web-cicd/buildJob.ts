import { CHECKOUT, SETUP_FLUTTER, SETUP_NODE, UPLOAD_ARTIFACT } from './actions';
import { BuildEnvVar } from './types';

/** Only the variables the user added; an empty list emits no extra env at all. */
function buildEnvLines(buildEnv: BuildEnvVar[]): string {
  if (buildEnv.length === 0) return '';
  return buildEnv.map(entry => `          ${entry.name}: \${{ secrets.${entry.secret} }}`).join('\n') + '\n';
}

/**
 * One build, shared by every platform: the deploy jobs download the artifact, so
 * what lands on each host is byte-identical.
 */
export function renderBuildJob(buildEnv: BuildEnvVar[] = []): string {
  return `  build:
    name: Build web output
    needs: plan
    if: needs.plan.outputs.enabled != '[]'
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: ${CHECKOUT}

      - name: Set up Node
        if: needs.plan.outputs.build_system == 'node' || needs.plan.outputs.build_system == 'next'
        uses: ${SETUP_NODE}
        with:
          node-version: '22'

      - name: Set up Flutter
        if: needs.plan.outputs.build_system == 'flutter'
        uses: ${SETUP_FLUTTER}
        with:
          channel: stable
          cache: true
          pub-cache: true

      - name: Build
        if: needs.plan.outputs.build_command != ''
        shell: bash
        env:
          BUILD_COMMAND: \${{ needs.plan.outputs.build_command }}
${buildEnvLines(buildEnv)}        run: bash -c "$BUILD_COMMAND"

      - name: Verify the build output
        shell: bash
        env:
          OUTPUT_DIR: \${{ needs.plan.outputs.output_dir }}
        run: |
          set -euo pipefail
          if [ ! -d "$OUTPUT_DIR" ]; then
            echo "::error title=Build output missing::$OUTPUT_DIR does not exist after the build."
            exit 1
          fi
          if [ ! -f "$OUTPUT_DIR/index.html" ]; then
            echo "::error title=No index.html::$OUTPUT_DIR has no index.html, so it cannot be served as a site."
            exit 1
          fi
          echo "Files: $(find "$OUTPUT_DIR" -type f | wc -l), size: $(du -sh "$OUTPUT_DIR" | cut -f1)"

      - name: Upload the built site
        uses: ${UPLOAD_ARTIFACT}
        with:
          name: site
          path: \${{ needs.plan.outputs.output_dir }}
          if-no-files-found: error
`;
}
