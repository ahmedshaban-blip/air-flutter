import type { WorkflowPlatform } from './index'

/**
 * The diagnostics scaffolding the generated workflow runs before and after a build: the setup
 * script and the failure-reporting steps.
 *
 * Split out of WorkflowGenerator; both methods are self-contained string builders.
 */
export class DiagnosticsSteps {

  static generateDiagnosticsSetupStep(platform: WorkflowPlatform = 'android'): string {
    // The helper is a Bash function sourced by build steps; windows-latest runs pwsh.
    if (platform === 'windows') return ''
    return `      - name: Prepare CI diagnostics
        run: |
          mkdir -p "$RUNNER_TEMP/air-flutter-logs"
          cat > "$RUNNER_TEMP/air-flutter-diagnose.sh" <<'AIR_FLUTTER_DIAGNOSTICS'
          run_with_diagnostics() {
            local label="$1"
            shift
            local log_file="$RUNNER_TEMP/air-flutter-logs/$label.log"
            set +e
            "$@" 2>&1 | tee "$log_file"
            local status=\${PIPESTATUS[0]}
            set -e
            if [ "$status" -eq 0 ]; then
              return 0
            fi

            if grep -Eqi 'OutOfMemoryError|Java heap space|Metaspace|exit code 137|(^|[^a-z])Killed([^a-z]|$)' "$log_file"; then
              echo "::error title=Runner memory exhausted::Gradle or a native compiler exceeded available memory. Enable Limit Gradle memory usage; start with 2048 MB heap and 2 workers."
            elif grep -Eqi 'requires Android NDK|NDK.*not found|No version of NDK matched|source.properties.*NDK' "$log_file"; then
              echo "::error title=Android NDK mismatch::Copy the required NDK version from this log, then choose a matching preinstalled NDK or install it in Build Troubleshooting."
            elif grep -Eqi 'CMake.*not found|Could not find CMake|CXX[0-9]+' "$log_file"; then
              echo "::error title=CMake configuration failed::Copy the requested CMake version from this log and enable Install NDK and CMake before building."
            elif grep -Eqi 'No space left on device|ENOSPC' "$log_file"; then
              echo "::error title=Runner disk full::The GitHub runner ran out of disk space. Remove unnecessary generated files or use a larger runner."
            elif grep -Eqi 'keystore|signingConfig|key.properties|Failed to read key' "$log_file"; then
              echo "::error title=Android signing failed::Verify the four signing secrets, keystore Base64 content, alias, and passwords."
            elif grep -Eqi 'Could not resolve|Connection timed out|SocketException|pub.dev|Temporary failure in name resolution' "$log_file"; then
              echo "::error title=Dependency or network failure::A dependency could not be resolved. Check package availability, repository configuration, and retry transient network failures."
            else
              echo "::error title=Command failed::$label exited with code $status. Download the flutter-build-diagnostics artifact for the complete log."
            fi
            return "$status"
          }
          AIR_FLUTTER_DIAGNOSTICS
          chmod +x "$RUNNER_TEMP/air-flutter-diagnose.sh"

`
  }

  static generateFailureDiagnosticsSteps(platform: WorkflowPlatform = 'android', shell: 'bash' | 'pwsh' = 'bash'): string {
    // Non-Android runners have no Android SDK, and windows-latest defaults to PowerShell.
    const androidProbes = platform === 'android'
      ? `            echo
            echo "=== Gradle ==="
            (cd android && ./gradlew --version) || true
            echo
            echo "=== Safe Gradle resource settings ==="
            grep -E '^org\.gradle\.(jvmargs|workers\.max|parallel|daemon)=' android/gradle.properties 2>/dev/null || true
            echo
            echo "=== Installed NDK versions ==="
            find "$ANDROID_SDK_ROOT/ndk" -mindepth 1 -maxdepth 1 -type d -printf '%f\\n' 2>/dev/null | sort || true
            echo
            echo "=== Installed CMake versions ==="
            find "$ANDROID_SDK_ROOT/cmake" -mindepth 1 -maxdepth 1 -type d -printf '%f\\n' 2>/dev/null | sort || true
`
      : ''

    if (shell === 'pwsh') {
      return `      - name: Diagnose workflow failure
        if: failure()
        shell: pwsh
        run: |
          New-Item -ItemType Directory -Force -Path "$env:RUNNER_TEMP/air-flutter-logs" | Out-Null
          $log = "$env:RUNNER_TEMP/air-flutter-logs/runner-diagnostics.txt"
          "Air Flutter runner diagnostics" | Out-File -FilePath $log
          "Generated: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))" | Out-File -Append $log
          "=== Disk ===" | Out-File -Append $log
          Get-PSDrive -PSProvider FileSystem | Out-File -Append $log
          "=== Flutter ===" | Out-File -Append $log
          flutter --version 2>&1 | Out-File -Append $log
          Get-Content $log | Write-Host
          echo "::error title=Workflow failed::Review the failing step annotation and download the flutter-build-diagnostics artifact for complete logs."

      - name: Upload failure diagnostics
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: flutter-build-diagnostics-\${{ github.run_number }}-\${{ github.run_attempt }}
          path: \${{ runner.temp }}/air-flutter-logs
          if-no-files-found: warn
          retention-days: 7`
    }

    return `      - name: Diagnose workflow failure
        if: failure()
        run: |
          mkdir -p "$RUNNER_TEMP/air-flutter-logs"
          {
            echo "Air Flutter runner diagnostics"
            echo "Generated: $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
            echo
            echo "=== Memory ==="
            free -h || true
            echo
            echo "=== Disk ==="
            df -h || true
            echo
            echo "=== Java ==="
            java -version || true
            echo
            echo "=== Flutter ==="
            flutter --version || true
${androidProbes}          } | tee "$RUNNER_TEMP/air-flutter-logs/runner-diagnostics.txt"
          echo "::error title=Workflow failed::Review the failing step annotation and download the flutter-build-diagnostics artifact for complete logs."

      - name: Upload failure diagnostics
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: flutter-build-diagnostics-\${{ github.run_number }}-\${{ github.run_attempt }}
          path: \${{ runner.temp }}/air-flutter-logs
          if-no-files-found: warn
          retention-days: 7`
  }
}
