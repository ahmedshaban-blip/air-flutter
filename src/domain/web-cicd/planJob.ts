import { WebCicdOptions } from './types';
import { getPlatform } from './platforms';

function secretEnvVar(platformId: string, index: number): string {
  return `P_${platformId.replace(/-/g, '_')}_${index}`;
}

/** Env block that maps each selected platform's secrets to a shell variable. */
export function planEnvBlock(platforms: string[], buildEnv: { name: string; secret: string }[] = []): string {
  const lines: string[] = [];
  buildEnv.forEach((entry, index) => {
    lines.push(`      B_${index}: \${{ secrets.${entry.secret} }}`);
  });
  platforms.forEach(id => {
    getPlatform(id).secrets.forEach((name, index) => {
      lines.push(`      ${secretEnvVar(id, index)}: \${{ secrets.${name} }}`);
    });
  });
  return lines.length ? `    env:\n${lines.join('\n')}\n` : '';
}

function detectionBlocks(platforms: string[]): string {
  return platforms
    .map(id => {
      const platform = getPlatform(id);
      if (platform.secrets.length === 0) {
        return `          enabled="$enabled ${id}"`;
      }
      const checks = platform.secrets
        .map((_, index) => `[ -n "\${${secretEnvVar(id, index)}:-}" ]`)
        .join(' && ');
      const names = platform.secrets.join(', ');
      return `          if ${checks}; then\n            enabled="$enabled ${id}"\n          else\n            missing="$missing; ${id} needs ${names}"\n          fi`;
    })
    .join('\n');
}

function buildEnvChecks(buildEnv: { name: string; secret: string }[]): string {
  if (buildEnv.length === 0) return '';
  return buildEnv
    .map((entry, index) =>
      `          if [ -z "\${B_${index}:-}" ]; then\n            missing="$missing; build variable ${entry.name} needs the secret ${entry.secret}"\n          fi`)
    .join('\n');
}

export function renderPlanJob(options: WebCicdOptions, withPlatformsInput = true): string {
  const platforms = options.platforms as string[];
  const buildEnv = options.buildEnv || [];
  return `  plan:
    name: Plan
    runs-on: ubuntu-latest
    if: github.event.action != 'closed'
    outputs:
      enabled: \${{ steps.check.outputs.enabled }}
      missing: \${{ steps.check.outputs.missing }}
      build_system: \${{ steps.check.outputs.build_system }}
      build_command: \${{ steps.check.outputs.build_command }}
      output_dir: \${{ steps.check.outputs.output_dir }}
${planEnvBlock(platforms, buildEnv)}    steps:
      - name: Detect the build and the configured platforms
        id: check
        shell: bash
        env:
          REQUESTED: ${withPlatformsInput ? '${{ inputs.platforms }}' : 'auto'}
        run: |
          set -euo pipefail
          if [ -f pubspec.yaml ]; then
            system="flutter"
            command="flutter pub get && flutter build web --release --base-href '\${BASE_HREF:-/}'"
            out="build/web"
          elif [ -f package.json ]; then
            if grep -q '"next"' package.json; then system="next"; else system="node"; fi
            command="npm ci && npm run build"
            if [ -d out ] && [ "$system" = "next" ]; then out="out"; else out="dist"; fi
          elif [ -f index.html ]; then
            system="static"
            command=""
            out="."
          else
            echo "::error title=No web build found::This folder has no package.json or pubspec.yaml. Set BUILD_COMMAND and OUTPUT_DIR in the settings block."
            exit 1
          fi
          if [ -n "\${BUILD_COMMAND:-}" ]; then command="$BUILD_COMMAND"; fi
          if [ -n "\${OUTPUT_DIR:-}" ]; then out="$OUTPUT_DIR"; fi
          enabled=""
          missing=""
${detectionBlocks(platforms)}
${buildEnvChecks(buildEnv)}
          requested="\${REQUESTED:-auto}"
          if [ "$requested" != "auto" ]; then
            filtered=""
            for wanted in $(printf '%s' "$requested" | tr ',' ' '); do
              case " $enabled " in
                *" $wanted "*) filtered="$filtered $wanted" ;;
                *) missing="$missing; $wanted (not configured in this workflow)" ;;
              esac
            done
            enabled="$filtered"
          fi
          if [ -z "\${enabled// /}" ]; then
            json="[]"
            echo "::warning title=Nothing to deploy::No selected platform has its secrets set. Add them under Settings > Secrets and variables > Actions; this run only reports what is missing."
          else
            json=$(printf '%s' "$enabled" | tr ' ' '\\n' | sed '/^$/d' | jq -R . | jq -s -c .)
          fi
          {
            echo "enabled=$json"
            echo "missing=$missing"
            echo "build_system=$system"
            echo "build_command=$command"
            echo "output_dir=$out"
          } >> "$GITHUB_OUTPUT"
      - name: Plan summary
        shell: bash
        env:
          ENABLED: \${{ steps.check.outputs.enabled }}
          MISSING: \${{ steps.check.outputs.missing }}
          SYSTEM: \${{ steps.check.outputs.build_system }}
          COMMAND: \${{ steps.check.outputs.build_command }}
          OUT: \${{ steps.check.outputs.output_dir }}
        run: |
          {
            echo "## Web CI/CD plan"
            echo ""
            echo "- build system: $SYSTEM"
            echo "- build command: $COMMAND"
            echo "- output folder: $OUT"
            echo "- platforms: $ENABLED"
            if [ -n "$MISSING" ]; then
              echo ""
              echo "### Missing secrets"
              echo "$MISSING" | tr ';' '\\n' | sed '/^$/d'
              echo ""
              echo "Add them at https://github.com/\${GITHUB_REPOSITORY}/settings/secrets/actions"
            fi
          } >> "$GITHUB_STEP_SUMMARY"
`;
}
