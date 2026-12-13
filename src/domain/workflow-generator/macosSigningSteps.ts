import type { WorkflowOptions } from './index'
import { capitalize } from './text'

/**
 * The macOS signing and notarization steps of the generated workflow.
 *
 * Split out of WorkflowGenerator the same way the Windows packaging steps were: the bodies
 * move verbatim, `this.` becomes the class name, and the generator keeps thin delegates.
 */
export class MacosSigningSteps {

  static generateMacosSigningSetupSteps(): string {
    return `      - name: Import Developer ID certificate
        env:
          MACOS_CERTIFICATE_BASE64: \${{ secrets.MACOS_CERTIFICATE_BASE64 }}
          MACOS_CERTIFICATE_PASSWORD: \${{ secrets.MACOS_CERTIFICATE_PASSWORD }}
        run: |
          set -euo pipefail
          if [ -z "\${MACOS_CERTIFICATE_BASE64:-}" ] || [ -z "\${MACOS_CERTIFICATE_PASSWORD:-}" ]; then
            echo "::error title=Missing signing secret::MACOS_CERTIFICATE_BASE64 and MACOS_CERTIFICATE_PASSWORD must be set to sign the build."
            exit 1
          fi

          CERTIFICATE_PATH="$RUNNER_TEMP/certificate.p12"
          KEYCHAIN_PATH="$RUNNER_TEMP/app-signing.keychain-db"
          KEYCHAIN_PASSWORD="$(openssl rand -hex 16)"
          echo "::add-mask::$KEYCHAIN_PASSWORD"

          printf '%s' "$MACOS_CERTIFICATE_BASE64" | base64 --decode -o "$CERTIFICATE_PATH"

          security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN_PATH"
          security set-keychain-settings -lut 21600 "$KEYCHAIN_PATH"
          security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN_PATH"
          security import "$CERTIFICATE_PATH" -k "$KEYCHAIN_PATH" -P "$MACOS_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
          security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN_PATH" >/dev/null
          security list-keychains -d user -s "$KEYCHAIN_PATH" login.keychain-db

          IDENTITY="$(security find-identity -v -p codesigning "$KEYCHAIN_PATH" | sed -n 's/.*"\\(Developer ID Application:.*\\)"/\\1/p' | head -n 1)"
          if [ -z "$IDENTITY" ]; then
            echo "::error title=No Developer ID identity::The imported certificate exposes no 'Developer ID Application' identity."
            security find-identity -v -p codesigning "$KEYCHAIN_PATH" || true
            exit 1
          fi
          echo "MACOS_SIGNING_IDENTITY=$IDENTITY" >> "$GITHUB_ENV"
          echo "MACOS_KEYCHAIN_PATH=$KEYCHAIN_PATH" >> "$GITHUB_ENV"
          echo "Signing identity: $IDENTITY"

`
  }

  /** Codesigns the built .app. Notarization runs later, once the shipped artifact exists. */
  static generateMacosPostBuildSigningSteps(options: WorkflowOptions, mode: string): string {
    const releaseDir = `build/macos/Build/Products/${capitalize(mode)}`
    return `      - name: Codesign the app
        if: env.MACOS_SIGNING_IDENTITY != ''
        run: |
          set -euo pipefail
          APP_PATH="$(find ${releaseDir} -maxdepth 1 -name '*.app' -print -quit)"
          if [ -z "$APP_PATH" ]; then
            echo "::error title=App bundle missing::No .app was found under ${releaseDir}."
            exit 1
          fi
          xattr -cr "$APP_PATH"
          codesign --force --deep --options runtime --timestamp --sign "$MACOS_SIGNING_IDENTITY" "$APP_PATH"
          codesign --verify --deep --strict --verbose=2 "$APP_PATH"
          echo "Signed $APP_PATH"

`
  }

  /**
   * Submits the shipped artifact to Apple's notary service and staples the ticket.
   * A .zip cannot be stapled, so the .app is stapled and re-zipped in that case.
   */
  static generateMacosNotarizeStep(options: WorkflowOptions, mode: string): string {
    const releaseDir = `build/macos/Build/Products/${capitalize(mode)}`
    const isDmg = options.desktopPackageFormat === 'dmg'
    const isPkg = options.desktopPackageFormat === 'pkg'

    return `      - name: Notarize and staple
        if: env.MACOS_SIGNING_IDENTITY != ''
        env:
          APPLE_ID: \${{ secrets.APPLE_ID }}
          APPLE_APP_SPECIFIC_PASSWORD: \${{ secrets.APPLE_APP_SPECIFIC_PASSWORD }}
          APPLE_TEAM_ID: \${{ secrets.APPLE_TEAM_ID }}
        run: |
          set -euo pipefail
          for secret_name in APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID; do
            if [ -z "\${!secret_name:-}" ]; then
              echo "::error title=Missing notarization secret::\${secret_name} is empty. Add it under Repository Settings > Secrets and variables > Actions."
              exit 1
            fi
          done

          APP_PATH="$(find ${releaseDir} -maxdepth 1 -name '*.app' -print -quit)"
          notarize() {
            xcrun notarytool submit "$1" \\
              --apple-id "$APPLE_ID" \\
              --password "$APPLE_APP_SPECIFIC_PASSWORD" \\
              --team-id "$APPLE_TEAM_ID" \\
              --wait
            xcrun stapler staple "$1"
          }

${isDmg
  ? `          notarize "flutter-${mode}-macos.dmg"`
  : isPkg
    ? `          notarize "flutter-${mode}-macos.pkg"`
    : `          # A .zip cannot carry a stapled ticket, so the .app is stapled and re-zipped.
          ZIP_PATH="$RUNNER_TEMP/notarize-app.zip"
          ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "$ZIP_PATH"
          notarize "$ZIP_PATH"
          rm -f "$ZIP_PATH"
          rm -f "flutter-${mode}-macos.zip"
          ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "flutter-${mode}-macos.zip"`}

          spctl --assess --type execute --verbose=2 "$APP_PATH" || {
            echo "::error title=Gatekeeper rejected the app::The notarized app did not pass Gatekeeper assessment."
            exit 1
          }
          echo "Notarization complete."

`
  }
}
