export interface VerifySpec {
  /** Shown in the skip notice, so a skipped check is never silent. */
  label: string;
  /** An expression that resolves to the live URL, when the deploy knows it. */
  platformUrl?: string;
  /** True when the deploy prints the URL and this job tees its output to a log. */
  fromLog?: boolean;
  /** Why the check cannot run for this platform, when there is no URL at all. */
  skipReason?: string;
}

/**
 * One verification step appended to every deploy job: request the live URL,
 * require 200, and require the configured marker when there is one. A run that
 * could not check the site says so in the summary instead of looking green.
 */
export function renderVerifyStep(spec: VerifySpec): string {
  const platformUrl = spec.platformUrl ? `\n          PLATFORM_URL: ${spec.platformUrl}` : '\n          PLATFORM_URL: \'\'';
  const logBlock = spec.fromLog
    ? `          if [ -z "$url" ] && [ -f "$DEPLOY_LOG" ]; then
            url=$(grep -oE 'https://[A-Za-z0-9._~:/?#@!$&*+,;=%-]+' "$DEPLOY_LOG" | tail -1 || true)
          fi
`
    : '';
  const skipReason = spec.skipReason || `this platform does not report the deployed URL`;
  return `      - name: Verify the live site
        if: github.event_name != 'pull_request'
        shell: bash
        env:
          SITE_URL_SETTING: \${{ env.SITE_URL }}
          SITE_MARKER: \${{ env.SITE_MARKER }}
          DEPLOY_LOG: \${{ runner.temp }}/deploy.log${platformUrl}
        run: |
          set -uo pipefail
          url="\${SITE_URL_SETTING:-}"
          if [ -z "$url" ]; then url="\${PLATFORM_URL:-}"; fi
${logBlock}          if [ -z "$url" ]; then
            echo "::notice title=Live check skipped (${spec.label})::No live URL is known at deploy time: ${skipReason}. Set SITE_URL in the settings block to have this checked."
            {
              echo ""
              echo "- ${spec.label}: live check skipped (${skipReason})"
            } >> "$GITHUB_STEP_SUMMARY"
            exit 0
          fi
          code=$(curl -sS -L -o "$RUNNER_TEMP/live.html" -w '%{http_code}' --max-time 30 "$url" || echo "000")
          echo "GET $url -> $code"
          if [ "$code" != "200" ]; then
            echo "::error title=Live site not OK::$url returned $code"
            exit 1
          fi
          if [ -n "\${SITE_MARKER:-}" ] && ! grep -qF "$SITE_MARKER" "$RUNNER_TEMP/live.html"; then
            echo "::error title=Marker missing::$url served a page that does not contain SITE_MARKER."
            exit 1
          fi
          {
            echo ""
            echo "- ${spec.label}: live check passed ($url)"
          } >> "$GITHUB_STEP_SUMMARY"
`;
}
