import type { WorkflowOptions, WorkflowPlatform } from './index'
import { capitalize } from './text'
import { WindowsPackagingSteps } from './windowsPackagingSteps'
import { MacosSigningSteps } from './macosSigningSteps'

/**
 * The artifact-upload steps for each platform, including the signing and packaging calls the
 * Windows and macOS runners need before an artifact exists.
 *
 * Split out of WorkflowGenerator; it calls the two step classes directly rather than going
 * back through the generator.
 */
export class PlatformArtifactSteps {
  static generatePlatformArtifactSteps(
    platform: Exclude<WorkflowPlatform, 'android' | 'quality'>,
    options: WorkflowOptions,
    mode: string,
    retentionDays: number
  ): string {
    if (platform === 'web') {
      if (options.webDeployTarget === 'pages') {
        return `      - name: Upload GitHub Pages artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: build/web
`
      }
      return `      - name: Upload Web Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-web
          path: build/web
          retention-days: ${retentionDays}
`
    }

    if (platform === 'windows') {
      return WindowsPackagingSteps.generateWindowsPackagingSteps(options, mode, retentionDays)
    }

    if (platform === 'linux') {
      return `      - name: Package Linux build
        run: tar -czf flutter-${mode}-linux.tar.gz -C build/linux/x64/${mode}/bundle .

      - name: Upload Linux Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-linux
          path: flutter-${mode}-linux.tar.gz
          retention-days: ${retentionDays}
`
    }

    // shortcut: macOS ships a zipped .app only; DMG, code signing and notarization need
    // Apple certificates and notary secrets, add them when publishing outside the App Store.
    const signSteps = options.macosSign
      ? MacosSigningSteps.generateMacosPostBuildSigningSteps(options, mode)
      : ''
    // Notarization must run after the shipped artifact exists, so it follows packaging.
    const notarizeStep = options.macosSign && options.macosNotarize
      ? MacosSigningSteps.generateMacosNotarizeStep(options, mode)
      : ''
    if (options.desktopPackageFormat === 'pkg') {
      // shortcut: the .pkg ships unsigned even when the app is signed. Signing a pkg
      // needs a separate "Developer ID Installer" certificate; add productsign when the
      // project owns one.
      return `${signSteps}      - name: Create PKG installer
        run: |
          APP_PATH="$(find build/macos/Build/Products/${capitalize(mode)} -maxdepth 1 -name '*.app' -print -quit)"
          if [ -z "$APP_PATH" ]; then
            echo "::error title=App bundle missing::No .app was found to package."
            exit 1
          fi
          xcrun pkgbuild \\
            --component "$APP_PATH" \\
            --install-location /Applications \\
            --identifier "air-flutter.$(basename "$APP_PATH" .app)" \\
            --version "$(awk '/^version:/ { v=$2; sub(/\\+.*/, "", v); print v; exit }' pubspec.yaml)" \\
            "flutter-${mode}-macos.pkg"

${notarizeStep}      - name: Upload macOS Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-macos
          path: flutter-${mode}-macos.pkg
          retention-days: ${retentionDays}
`
    }

    if (options.desktopPackageFormat === 'dmg') {
      return `${signSteps}      - name: Create DMG
        run: |
          mkdir -p build/macos/dmg
          cp -R build/macos/Build/Products/${capitalize(mode)}/*.app build/macos/dmg/
          ln -s /Applications build/macos/dmg/Applications
          hdiutil create -volname "App" -srcfolder build/macos/dmg -ov -format UDZO "flutter-${mode}-macos.dmg"

${notarizeStep}      - name: Upload macOS Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-macos
          path: flutter-${mode}-macos.dmg
          retention-days: ${retentionDays}
`
    }

    return `${signSteps}      - name: Package macOS build
        run: |
          cd build/macos/Build/Products/${capitalize(mode)}
          ditto -c -k --sequesterRsrc --keepParent ./*.app "../../../../flutter-${mode}-macos.zip"

${notarizeStep}      - name: Upload macOS Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-macos
          path: flutter-${mode}-macos.zip
          retention-days: ${retentionDays}
`
  }
}
