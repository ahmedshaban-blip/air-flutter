import * as fs from 'fs'
import * as path from 'path'

export type WorkflowPlatform = 'android' | 'web' | 'windows' | 'macos' | 'linux' | 'quality'

export type WebDeployTarget = 'artifact' | 'pages'

export interface WorkflowOptions {
  projectPath: string
  workflowFileName?: string
  branch: string
  triggerOnPush: boolean
  triggerOnPr: boolean
  triggerManual: boolean
  /** Defaults to android so existing callers and imported Android files keep working. */
  platform?: WorkflowPlatform
  buildTarget: 'universal_apk' | 'split_apk' | 'appbundle' | 'both'
  workflowLayout?: 'single' | 'separate'
  buildMode: 'release' | 'debug'
  enableSigning: boolean
  enableCache?: boolean
  flutterCache?: boolean
  gradleCacheProvider?: 'setup-gradle' | 'setup-java' | 'none'
  limitGradleMemory?: boolean
  gradleHeapMb?: number
  gradleMetaspaceMb?: number
  gradleWorkers?: number
  disableGradleParallel?: boolean
  disableGradleDaemon?: boolean
  publishToReleases?: boolean
  releaseNameSource?: 'repository' | 'custom' | 'manual'
  releaseCustomName?: string
  releaseVersionSource?: 'pubspec' | 'run_number' | 'custom' | 'manual'
  releaseCustomVersion?: string
  releaseNameTemplate?: string
  releaseTagTemplate?: string
  artifactNameTemplate?: string
  latestReleaseTarget?: 'apk' | 'aab'
  retentionDays?: number
  timeoutMinutes?: number
  javaVersion?: string
  flutterVersion?: string
  usePreinstalledNdk?: boolean
  installAndroidTools?: boolean
  ndkVersion?: string
  cmakeVersion?: string
  // --- Web -------------------------------------------------------------
  webWasm?: boolean
  webBaseHref?: string
  webSelfHostEngine?: boolean
  webSourceMaps?: boolean
  webDeployTarget?: WebDeployTarget
  // --- Desktop ---------------------------------------------------------
  desktopPackageFormat?: 'zip' | 'dmg' | 'pkg'
  /** Windows packaging: portable zip, Inno Setup installer, MSIX, or all three. */
  windowsPackageFormat?: 'zip' | 'inno' | 'msix' | 'all'
  /** Windows: Authenticode-sign the Release bundle with a .pfx from secrets. */
  windowsSign?: boolean
  /** macOS: import the Developer ID .p12 and codesign the .app before packaging. */
  macosSign?: boolean
  /** macOS: submit to Apple's notary service and staple the ticket. Requires macosSign. */
  macosNotarize?: boolean
  // --- Quality gate ----------------------------------------------------
  qualityEnforceFormat?: boolean
  qualityFatalInfos?: boolean
  qualityFatalWarnings?: boolean
  qualityUploadCoverage?: boolean
}

interface ReleaseConfig {
  nameSource: 'repository' | 'custom' | 'manual'
  customName: string
  versionSource: 'pubspec' | 'run_number' | 'custom' | 'manual'
  customVersion: string
  nameTemplate: string
  tagTemplate: string
  artifactTemplate: string
}

export class WorkflowGenerator {
  private static readonly defaultNdkVersion = '27.3.13750724'
  private static readonly defaultInstalledNdkVersion = '28.2.13676358'
  private static readonly defaultCmakeVersion = '3.22.1'

  public static validateProject(projectPath: string): { valid: boolean; error?: string } {
    if (!projectPath || !fs.existsSync(projectPath)) {
      return { valid: false, error: 'Selected path does not exist.' }
    }
    const pubspec = path.join(projectPath, 'pubspec.yaml')
    if (!fs.existsSync(pubspec)) {
      return { valid: false, error: 'Path is not a valid Flutter project (pubspec.yaml not found).' }
    }
    return { valid: true }
  }

  public static generateWorkflowYaml(options: WorkflowOptions): string {
    const platform = this.getPlatform(options)
    // The branch lands in the YAML trigger list verbatim, so it is validated
    // before anything is generated: a name with a space or a leading dash would
    // produce a workflow GitHub refuses to parse.
    const branch = this.getBranchName(options.branch)
    const releaseConfig = this.getReleaseConfig(options)
    const triggers: string[] = []
    // Quoted, because a pattern such as `release/*` would otherwise start a
    // YAML alias. The validator has already removed every character that would
    // need escaping inside the quotes.
    if (options.triggerOnPush) {
      triggers.push(`  push:
    branches:
      - "${branch}"`)
    }
    if (options.triggerOnPr) {
      triggers.push(`  pull_request:
    branches:
      - "${branch}"`)
    }
    if (options.triggerManual || triggers.length === 0) {
      triggers.push(this.generateWorkflowDispatchTrigger(releaseConfig))
    }

    const triggerBlock = triggers.join('\n')
    if (platform !== 'android') {
      return this.generatePlatformWorkflow(platform, options, triggerBlock)
    }

    const javaVer = this.getJavaVersion(options.javaVersion)
    const flutterSdk = this.getFlutterSdkConfig(options.flutterVersion)
    const androidTools = this.getAndroidToolsConfig(options)
    const mode = options.buildMode || 'release'
    const retentionDays = this.getIntegerOption(options.retentionDays, 14, 1, undefined, 'Retention days')
    const timeoutMinutes = this.getIntegerOption(options.timeoutMinutes, 60, 1, 360, 'Timeout minutes')

    let buildSteps = ''
    let artifactSteps = ''

    if (options.buildTarget === 'universal_apk') {
      buildSteps = `      - name: Build Android APK (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-apk-build" flutter build apk --${mode}`
      artifactSteps = `      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-apk
          path: build/app/outputs/flutter-apk/*.apk
          retention-days: ${retentionDays}`
    } else if (options.buildTarget === 'split_apk') {
      buildSteps = `      - name: Build Split-per-ABI APKs (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-split-apk-build" flutter build apk --${mode} --split-per-abi`
      artifactSteps = `      - name: Upload Split APK Artifacts
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-split-apks
          path: build/app/outputs/flutter-apk/*.apk
          retention-days: ${retentionDays}`
    } else if (options.buildTarget === 'appbundle') {
      buildSteps = `      - name: Build Android App Bundle (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-appbundle-build" flutter build appbundle --${mode}`
      artifactSteps = `      - name: Upload App Bundle Artifact
        uses: actions/upload-artifact@v4
        with:
          name: App Bundle
          path: build/app/outputs/bundle/${mode}/*.aab
          retention-days: ${retentionDays}`
    } else {
      buildSteps = `      - name: Build Android APK (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-apk-build" flutter build apk --${mode}

      - name: Build Android App Bundle (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-appbundle-build" flutter build appbundle --${mode}`
      artifactSteps = `      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-apk
          path: build/app/outputs/flutter-apk/*.apk
          retention-days: ${retentionDays}

      - name: Upload App Bundle Artifact
        uses: actions/upload-artifact@v4
        with:
          name: App Bundle
          path: build/app/outputs/bundle/${mode}/*.aab
          retention-days: ${retentionDays}`
    }

    if (options.publishToReleases) {
      artifactSteps = artifactSteps
        .replace(`name: flutter-${mode}-apk`, 'name: \${{ env.ARTIFACT_APK_NAME }}')
        .replace('name: App Bundle', 'name: \${{ env.ARTIFACT_AAB_NAME }}')
        .replace(`name: flutter-${mode}-split-apks`, 'name: \${{ env.ARTIFACT_APK_NAME }}')
    }

    let releaseMetadataStep = ''
    let releaseAssetsStep = ''
    let releaseStep = ''
    if (options.publishToReleases) {
      releaseMetadataStep = this.generateReleaseMetadataStep(options, releaseConfig)
      releaseAssetsStep = this.generateReleaseAssetsStep(options.buildTarget, mode)

      releaseStep = `

      - name: Publish GitHub Release
        if: github.event_name != 'pull_request'
        uses: softprops/action-gh-release@v2
        with:
          tag_name: \${{ env.RELEASE_TAG }}
          name: \${{ env.RELEASE_NAME }}
          prerelease: ${mode === 'debug'}
          make_latest: ${this.shouldMakeLatestRelease(options)}
          generate_release_notes: true
          files: |
            release-assets/*`
    }

    let signingSteps = ''
    if (options.enableSigning) {
      signingSteps = `      - name: Validate and configure Android signing
        env:
          KEYSTORE_BASE64: \${{ secrets.KEYSTORE_BASE64 }}
          KEYSTORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: \${{ secrets.KEY_PASSWORD }}
        run: |
          mkdir -p "$RUNNER_TEMP/air-flutter-logs"
          exec > >(tee "$RUNNER_TEMP/air-flutter-logs/android-signing.log") 2>&1
          for secret_name in KEYSTORE_BASE64 KEYSTORE_PASSWORD KEY_ALIAS KEY_PASSWORD; do
            if [ -z "\${!secret_name}" ]; then
              echo "::error title=Missing signing secret::\${secret_name} is empty. Add it under Repository Settings > Secrets and variables > Actions."
              exit 1
            fi
          done
          if ! printf '%s' "$KEYSTORE_BASE64" | base64 --decode > android/app/upload-keystore.jks; then
            echo "::error title=Invalid keystore::KEYSTORE_BASE64 is not valid Base64 data."
            exit 1
          fi
          cat <<EOF > android/key.properties
          storePassword=$KEYSTORE_PASSWORD
          keyPassword=$KEY_PASSWORD
          keyAlias=$KEY_ALIAS
          storeFile=upload-keystore.jks
          EOF
`
    }

    const gradleCacheProvider = this.getGradleCacheProvider(options)
    let cacheStep = ''
    if (gradleCacheProvider === 'setup-gradle') {
      cacheStep = `      - name: Setup Gradle Cache
        uses: gradle/actions/setup-gradle@v3
`
    }

    const flutterCache = options.flutterCache !== false
    const gradleMemoryStep = this.generateGradleMemoryStep(options)

    const workflowLabel = this.getWorkflowLabel(options.buildTarget)
    const androidToolsEnv = androidTools.ndkVersion
      ? `    env:
      CI_NDK_VERSION: '${androidTools.ndkVersion}'
${androidTools.cmakeVersion ? `      CI_CMAKE_VERSION: '${androidTools.cmakeVersion}'
` : ''}`
      : ''
    const androidToolsStep = androidTools.installAndroidTools
      ? `      - name: Install Android NDK (\${{ env.CI_NDK_VERSION }}) and CMake (\${{ env.CI_CMAKE_VERSION }})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "android-licenses" bash -c 'yes | "$ANDROID_SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" --licenses'
          run_with_diagnostics "android-tools-install" "$ANDROID_SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" --install "ndk;\${CI_NDK_VERSION}" "cmake;\${CI_CMAKE_VERSION}"
          if [ ! -d "$ANDROID_SDK_ROOT/ndk/\${CI_NDK_VERSION}" ] || [ ! -d "$ANDROID_SDK_ROOT/cmake/\${CI_CMAKE_VERSION}" ]; then
            echo "::error title=Android tools installation incomplete::The requested NDK or CMake directory was not created by sdkmanager."
            exit 1
          fi
`
      : androidTools.usePreinstalledNdk
        ? `      - name: Verify preinstalled Android NDK (${androidTools.ndkVersion})
        run: |
          mkdir -p "$RUNNER_TEMP/air-flutter-logs"
          exec > >(tee "$RUNNER_TEMP/air-flutter-logs/ndk-verification.log") 2>&1
          if [ ! -d "$ANDROID_SDK_ROOT/ndk/\${CI_NDK_VERSION}" ]; then
            echo "::error title=NDK not preinstalled::NDK \${CI_NDK_VERSION} is not available on this runner. Select an available version or enable Install NDK and CMake before building."
            echo "Available NDK versions:"
            find "$ANDROID_SDK_ROOT/ndk" -mindepth 1 -maxdepth 1 -type d -printf '%f\\n' 2>/dev/null | sort || true
            exit 1
          fi
`
        : ''
    const diagnosticsSetupStep = this.generateDiagnosticsSetupStep()
    const failureDiagnosticsSteps = this.generateFailureDiagnosticsSteps()

    return `# Generated by Air Flutter
name: Flutter ${workflowLabel} CI (${mode.toUpperCase()})

on:
${triggers.join('\n')}

${options.publishToReleases ? `permissions:
  contents: write

` : ''}jobs:
  build:
    name: Build Android (${mode})
    runs-on: ubuntu-24.04
    timeout-minutes: ${timeoutMinutes}
${androidToolsEnv}

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

${diagnosticsSetupStep}
      - name: Set up Java (${javaVer})
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '${javaVer}'
${gradleCacheProvider === 'setup-java' ? "          cache: 'gradle'\n" : ''}

      - name: Set up Flutter (${flutterSdk.label})
        uses: subosito/flutter-action@v2
        with:
          ${flutterSdk.key}: '${flutterSdk.value}'
          cache: ${flutterCache}
          pub-cache: ${flutterCache}

${androidToolsStep}
${gradleMemoryStep}${cacheStep}${signingSteps}      - name: Install dependencies
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-pub-get" flutter pub get

${releaseMetadataStep}${buildSteps}

${artifactSteps}${releaseAssetsStep}${releaseStep}

${failureDiagnosticsSteps}
`
  }

  /**
   * Non-Android workflows share the checkout/setup/diagnostics skeleton and add the
   * platform build steps plus their artifact uploads.
   */
  private static generatePlatformWorkflow(
    platform: Exclude<WorkflowPlatform, 'android'>,
    options: WorkflowOptions,
    triggerBlock: string
  ): string {
    if (platform === 'quality') {
      return this.generateQualityWorkflow(options, triggerBlock)
    }

    const mode = options.buildMode || 'release'
    const timeoutMinutes = this.getIntegerOption(options.timeoutMinutes, 60, 1, 360, 'Timeout minutes')
    const retentionDays = this.getIntegerOption(options.retentionDays, 14, 1, undefined, 'Retention days')
    const flutterSdk = this.getFlutterSdkConfig(options.flutterVersion)
    const flutterCache = options.flutterCache !== false

    const flavors: Record<Exclude<WorkflowPlatform, 'android' | 'quality'>, {
      label: string
      runner: string
      jobName: string
      deployPermissions: boolean
    }> = {
      web: {
        label: 'Web',
        runner: 'ubuntu-24.04',
        jobName: `Build Web (${mode})`,
        deployPermissions: options.webDeployTarget === 'pages'
      },
      windows: {
        label: 'Windows',
        runner: 'windows-latest',
        jobName: `Build Windows (${mode})`,
        deployPermissions: false
      },
      macos: {
        label: 'macOS',
        runner: 'macos-14',
        jobName: `Build macOS (${mode})`,
        deployPermissions: false
      },
      linux: {
        label: 'Linux',
        runner: 'ubuntu-24.04',
        jobName: `Build Linux (${mode})`,
        deployPermissions: false
      }
    }

    const flavor = flavors[platform]
    const build = this.generatePlatformBuildSteps(platform, options, mode)
    const artifact = this.generatePlatformArtifactSteps(platform, options, mode, retentionDays)
    const diagnosticsSetupStep = this.generateDiagnosticsSetupStep(platform)
    const failureDiagnosticsSteps = this.generateFailureDiagnosticsSteps(platform, platform === 'windows' ? 'pwsh' : 'bash')

    const jobs: string[] = [`  build:
    name: ${flavor.jobName}
    runs-on: ${flavor.runner}
    timeout-minutes: ${timeoutMinutes}

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

${diagnosticsSetupStep}      - name: Set up Flutter (${flutterSdk.label})
        uses: subosito/flutter-action@v2
        with:
          ${flutterSdk.key}: '${flutterSdk.value}'
          cache: ${flutterCache}
          pub-cache: ${flutterCache}

      - name: Install dependencies
        run: ${platform === 'windows'
          ? 'flutter pub get'
          : `|
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-pub-get" flutter pub get`}

${build}
${artifact}
${failureDiagnosticsSteps}
`]

    if (platform === 'web' && options.webDeployTarget === 'pages') {
      jobs.push(`  deploy:
    name: Deploy to GitHub Pages
    needs: build
    if: github.event_name != 'pull_request'
    runs-on: ubuntu-24.04
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}

    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`)
    }

    return `# Generated by Air Flutter
name: Flutter ${flavor.label} CI (${mode.toUpperCase()})

on:
${triggerBlock}

${flavor.deployPermissions ? `permissions:
  contents: read
  pages: write
  id-token: write

` : ''}jobs:
${jobs.join('\n')}`
  }

  private static generatePlatformBuildSteps(
    platform: Exclude<WorkflowPlatform, 'android' | 'quality'>,
    options: WorkflowOptions,
    mode: string
  ): string {
    if (platform === 'web') {
      const flags = [`--${mode}`]
      if (options.webWasm) flags.push('--wasm')
      if (options.webSelfHostEngine) flags.push('--no-web-resources-cdn')
      if (options.webSourceMaps) flags.push('--source-maps')
      // Validated to path characters only, so the quoted value cannot close its
      // quote or start a second command: the value is checked, not escaped.
      const baseHref = this.getWebBaseHref(options)
      if (baseHref) flags.push(`--base-href "${baseHref}"`)

      return `      - name: Build Web (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-web-build" flutter build web ${flags.join(' ')}
`
    }

    if (platform === 'linux') {
      // Official Linux desktop packages from docs.flutter.dev/platform-integration/linux/setup
      return `      - name: Install Linux desktop dependencies
        run: |
          sudo apt-get update -y
          sudo apt-get install -y clang cmake ninja-build pkg-config libgtk-3-dev libstdc++-12-dev

      - name: Build Linux (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-linux-build" flutter build linux --${mode}
`
    }

    if (platform === 'windows') {
      // Authenticode signing runs after the build because it signs the produced binaries.
      const signSteps = options.windowsSign ? `\n${this.generateWindowsSigningSteps(mode)}` : ''
      return `      - name: Build Windows (${mode})
        run: flutter build windows --${mode}
${signSteps}`
    }

    // macOS prints its own signing step before the build; Xcode picks up the
    // imported identity while it builds, so the keychain must exist first.
    const macSignSteps = options.macosSign ? this.generateMacosSigningSetupSteps() : ''
    return `${macSignSteps}      - name: Build macOS (${mode})
        run: |
          source "$RUNNER_TEMP/air-flutter-diagnose.sh"
          run_with_diagnostics "flutter-macos-build" flutter build macos --${mode}
`
  }

  /**
   * Decodes the Authenticode .pfx from secrets, imports it, signs every built
   * binary with SHA-256 and a DigiCert timestamp, then verifies the signature.
   */
  private static generateWindowsSigningSteps(mode: string): string {
    return `      - name: Sign Windows binaries
        shell: pwsh
        env:
          WINDOWS_PFX_BASE64: \${{ secrets.WINDOWS_PFX_BASE64 }}
          WINDOWS_PFX_PASSWORD: \${{ secrets.WINDOWS_PFX_PASSWORD }}
        run: |
          if (-not $env:WINDOWS_PFX_BASE64 -or -not $env:WINDOWS_PFX_PASSWORD) {
            throw "WINDOWS_PFX_BASE64 and WINDOWS_PFX_PASSWORD must be set to sign the build."
          }

          # Newest x64 signtool.exe; the SDK version directory changes per runner image.
          $signtool = Get-ChildItem "\${env:ProgramFiles(x86)}\\Windows Kits\\10\\bin" -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -like '*\\x64\\*' } |
            Sort-Object FullName -Descending |
            Select-Object -First 1 -ExpandProperty FullName
          if (-not $signtool) { throw "signtool.exe (x64) was not found on this runner." }

          # The certificate lives in RUNNER_TEMP so it can never ride along in the artifact.
          $pfxPath = Join-Path $env:RUNNER_TEMP "windows-signing.pfx"
          [IO.File]::WriteAllBytes($pfxPath, [Convert]::FromBase64String($env:WINDOWS_PFX_BASE64))
          $password = ConvertTo-SecureString -String $env:WINDOWS_PFX_PASSWORD -Force -AsPlainText
          Import-PfxCertificate -FilePath $pfxPath -CertStoreLocation Cert:\\CurrentUser\\My -Password $password | Out-Null

          $targets = Get-ChildItem "build/windows/x64/runner/${this.capitalize(mode)}" -Recurse -Include *.exe,*.dll |
            Select-Object -ExpandProperty FullName
          if (-not $targets) { throw "No .exe or .dll files were found to sign." }

          foreach ($file in $targets) {
            & $signtool sign /fd SHA256 /td SHA256 /tr http://timestamp.digicert.com /f $pfxPath /p $env:WINDOWS_PFX_PASSWORD $file
            if ($LASTEXITCODE -ne 0) { throw "Signing failed for $file" }
          }

          foreach ($file in $targets) {
            & $signtool verify /pa /v $file
            if ($LASTEXITCODE -ne 0) { throw "Signature verification failed for $file" }
          }

          # Keep the PFX so a later MSIX step can sign the package with the same certificate.
          # The export is removed at the end of the job by the runner anyway.
          "WINDOWS_SIGNING_PFX=$pfxPath" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append
          Write-Host "Signed and verified $($targets.Count) binaries."

`
  }

  /**
   * Windows packaging: portable zip, Inno Setup installer, MSIX, or all three.
   * Inno is not preinstalled on windows-latest since Sept 2025, so it is resolved
   * from the known install paths and installed via Chocolatey only when missing.
   */
  private static generateWindowsPackagingSteps(options: WorkflowOptions, mode: string, retentionDays: number): string {
    const format = options.windowsPackageFormat || 'zip'
    const releaseDir = `build/windows/x64/runner/${this.capitalize(mode)}`
    const wantZip = format === 'zip' || format === 'all'
    const wantInno = format === 'inno' || format === 'all'
    const wantMsix = format === 'msix' || format === 'all'
    const artifacts = [
      wantZip ? `flutter-${mode}-windows.zip` : '',
      wantInno ? 'build/windows/installer/*.exe' : '',
      wantMsix ? `${releaseDir}/*.msix` : ''
    ].filter(Boolean)

    const zipStep = wantZip
      ? `      - name: Package Windows build
        shell: pwsh
        run: Compress-Archive -Path ${releaseDir}/* -DestinationPath flutter-${mode}-windows.zip

`
      : ''

    const innoStep = wantInno
      ? `      - name: Build Windows installer (Inno Setup)
        shell: pwsh
        env:
          SOURCE_DIR: \${{ github.workspace }}/${releaseDir}
          OUTPUT_DIR: \${{ github.workspace }}/build/windows/installer
        run: |
          . "$env:GITHUB_WORKSPACE/.air-flutter/inno-helpers.ps1"

          $match = Select-String -Path "pubspec.yaml" -Pattern '^version:\\s*([0-9]+\\.[0-9]+\\.[0-9]+)'
          $env:APP_VERSION = if ($match) { $match.Matches[0].Groups[1].Value } else { "1.0.0" }

          # The Flutter Windows executable is named after the pubspec package name.
          $nameMatch = Select-String -Path "pubspec.yaml" -Pattern '^name:\\s*(\\S+)'
          if (-not $nameMatch) { throw "Could not read the package name from pubspec.yaml." }
          $env:APP_NAME = $nameMatch.Matches[0].Groups[1].Value
          $env:APP_EXE = "$($env:APP_NAME).exe"

          New-Item -ItemType Directory -Force -Path "$env:OUTPUT_DIR" | Out-Null

          & "$env:ISCC" "windows/installer/air-flutter.iss"
          if ($LASTEXITCODE -ne 0) { throw "Inno Setup compilation failed with $LASTEXITCODE" }

          $installer = Get-ChildItem "$env:OUTPUT_DIR" -Filter *.exe | Select-Object -First 1
          if (-not $installer) { throw "Inno Setup produced no installer .exe" }
          Write-Host "Installer: $($installer.FullName)"

`
      : ''

    // MSIX is unsigned unless Windows signing is on, and the Microsoft Store re-signs
    // every submission anyway, so a missing certificate is not an error.
    const msixSignArgs = options.windowsSign
      ? ` --certificate-path "$env:WINDOWS_SIGNING_PFX" --certificate-password "$env:WINDOWS_PFX_PASSWORD"`
      : ' --sign-msix false'

    const msixStep = wantMsix
      ? `      - name: Build MSIX package
        shell: pwsh
        run: |
          dart pub global list | Out-Null
          # msix:create rebuilds and prompts on stdin by default; both must be disabled in CI.
          dart run msix:create --build-windows false --install-certificate false${msixSignArgs}

`
      : ''

    return `${zipStep}${innoStep}${msixStep}      - name: Upload Windows Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-windows
          path: |
${artifacts.map(a => `            ${a}`).join('\n')}
          if-no-files-found: error
          retention-days: ${retentionDays}
`
  }

  /** Writes the helper script that locates or installs Inno Setup on the runner. */
  private static generateInnoHelperScript(): string {
    return `$isccCandidates = @(
  "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe",
  "C:\\Program Files\\Inno Setup 6\\ISCC.exe"
)
$iscc = $isccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) {
  choco install innosetup --no-progress -y
  $iscc = $isccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $iscc) { throw "ISCC.exe was not found and could not be installed." }
$env:ISCC = $iscc
Write-Host "ISCC=$iscc"
`
  }

  /** Inno Setup script template, driven entirely by environment variables set in the workflow. */
  private static generateInnoScript(): string {
    return `#define AppVersion GetEnv('APP_VERSION')
#define SourceDir GetEnv('SOURCE_DIR')
#define OutputDir GetEnv('OUTPUT_DIR')
#define AppName GetEnv('APP_NAME')
#define AppExe GetEnv('APP_EXE')

[Setup]
AppName={#AppName}
AppVersion={#AppVersion}
DefaultDirName={autopf}\\{#AppName}
DefaultGroupName={#AppName}
OutputDir={#OutputDir}
OutputBaseFilename={#AppName}-{#AppVersion}-setup
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\\{#AppExe}
WizardStyle=modern

[Files]
Source: "{#SourceDir}\\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{group}\\{#AppName}"; Filename: "{app}\\{#AppExe}"
Name: "{autodesktop}\\{#AppName}"; Filename: "{app}\\{#AppExe}"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"

[Run]
Filename: "{app}\\{#AppExe}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent
`
  }

  /** Creates a temporary keychain and imports the Developer ID certificate into it. */
  private static generateMacosSigningSetupSteps(): string {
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
  private static generateMacosPostBuildSigningSteps(options: WorkflowOptions, mode: string): string {
    const releaseDir = `build/macos/Build/Products/${this.capitalize(mode)}`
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
  private static generateMacosNotarizeStep(options: WorkflowOptions, mode: string): string {
    const releaseDir = `build/macos/Build/Products/${this.capitalize(mode)}`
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

  private static generatePlatformArtifactSteps(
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
      return this.generateWindowsPackagingSteps(options, mode, retentionDays)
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
      ? this.generateMacosPostBuildSigningSteps(options, mode)
      : ''
    // Notarization must run after the shipped artifact exists, so it follows packaging.
    const notarizeStep = options.macosSign && options.macosNotarize
      ? this.generateMacosNotarizeStep(options, mode)
      : ''
    if (options.desktopPackageFormat === 'pkg') {
      // shortcut: the .pkg ships unsigned even when the app is signed. Signing a pkg
      // needs a separate "Developer ID Installer" certificate; add productsign when the
      // project owns one.
      return `${signSteps}      - name: Create PKG installer
        run: |
          APP_PATH="$(find build/macos/Build/Products/${this.capitalize(mode)} -maxdepth 1 -name '*.app' -print -quit)"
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
          cp -R build/macos/Build/Products/${this.capitalize(mode)}/*.app build/macos/dmg/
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
          cd build/macos/Build/Products/${this.capitalize(mode)}
          ditto -c -k --sequesterRsrc --keepParent ./*.app "../../../../flutter-${mode}-macos.zip"

${notarizeStep}      - name: Upload macOS Artifact
        uses: actions/upload-artifact@v4
        with:
          name: flutter-${mode}-macos
          path: flutter-${mode}-macos.zip
          retention-days: ${retentionDays}
`
  }

  private static generateQualityWorkflow(options: WorkflowOptions, triggerBlock: string): string {
    const timeoutMinutes = this.getIntegerOption(options.timeoutMinutes, 60, 1, 360, 'Timeout minutes')
    const retentionDays = this.getIntegerOption(options.retentionDays, 14, 1, undefined, 'Retention days')
    const flutterSdk = this.getFlutterSdkConfig(options.flutterVersion)
    const flutterCache = options.flutterCache !== false

    const analyzeFlags = [
      options.qualityFatalInfos !== false ? '--fatal-infos' : '',
      options.qualityFatalWarnings !== false ? '--fatal-warnings' : ''
    ].filter(Boolean)
    const formatStep = options.qualityEnforceFormat === false
      ? ''
      : `      - name: Check formatting
        run: dart format --output=none --set-exit-if-changed .

`
    const coverageStep = options.qualityUploadCoverage
      ? `
      - name: Upload coverage report
        uses: actions/upload-artifact@v4
        with:
          name: flutter-coverage
          path: coverage/lcov.info
          if-no-files-found: warn
          retention-days: ${retentionDays}
`
      : ''

    return `# Generated by Air Flutter
name: Flutter Quality Gate

on:
${triggerBlock}

jobs:
  quality:
    name: Analyze, format and test
    runs-on: ubuntu-24.04
    timeout-minutes: ${timeoutMinutes}

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Flutter (${flutterSdk.label})
        uses: subosito/flutter-action@v2
        with:
          ${flutterSdk.key}: '${flutterSdk.value}'
          cache: ${flutterCache}
          pub-cache: ${flutterCache}

      - name: Install dependencies
        run: flutter pub get

${formatStep}      - name: Analyze project source
        run: flutter analyze${analyzeFlags.length ? ` ${analyzeFlags.join(' ')}` : ''}

      - name: Run tests
        run: flutter test --coverage
${coverageStep}`
  }

  private static capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1)
  }

  /**
   * `--base-href` must start and end with a slash, or Flutter exits with a tool error.
   *
   * The value is written into a `run:` shell block, so it is also held to the
   * characters a URL path can contain: anything a shell would expand (`$`, a
   * backtick, a quote, a semicolon, whitespace) is refused rather than escaped,
   * because escaping shell text correctly across bash and pwsh is where this
   * kind of injection usually survives.
   */
  private static getWebBaseHref(options: WorkflowOptions): string {
    const raw = (options.webBaseHref || '').trim()
    if (!raw) return ''
    const withLeading = raw.startsWith('/') ? raw : `/${raw}`
    const normalized = withLeading.endsWith('/') ? withLeading : `${withLeading}/`
    if (!/^\/[A-Za-z0-9._~\-/]*$/.test(normalized)) {
      throw new Error(
        'The web base href may only contain letters, numbers, dots, dashes, underscores, tildes and slashes.'
      )
    }
    return normalized
  }

  /**
   * Validates the branch that goes into the workflow triggers.
   *
   * The name is emitted as a plain YAML list item, so it has to be a real git
   * ref: no spaces (a YAML list item with a space still parses, but the branch
   * will not exist), no leading dash (a YAML sequence indicator), and none of
   * the sequences git itself refuses.
   */
  public static getBranchName(raw?: string): string {
    const branch = (raw || '').trim()
    if (!branch) {
      throw new Error('Enter the branch that triggers the workflow, for example main.')
    }
    if (branch.startsWith('-')) {
      throw new Error('The branch name cannot start with a dash.')
    }
    if (/\s/.test(branch)) {
      throw new Error('The branch name cannot contain spaces.')
    }
    // Letters, digits and the ref/glob punctuation GitHub accepts in a branch
    // filter. Quotes, dollar signs, backticks and semicolons are not here, so a
    // branch can never turn into shell text or break out of its YAML quotes.
    if (!/^[A-Za-z0-9._\-/*+?!]+$/.test(branch)) {
      throw new Error(
        'The branch name may only contain letters, numbers, dots, dashes, underscores, slashes and the glob characters * ? + !'
      )
    }
    if (branch.includes('..') || branch.includes('//') || branch.includes('@{')) {
      throw new Error('The branch name contains a sequence git does not allow (.., // or @{).')
    }
    if (branch.startsWith('/') || branch.endsWith('/')) {
      throw new Error('The branch name cannot start or end with a slash.')
    }
    if (branch.endsWith('.') || branch.endsWith('.lock')) {
      throw new Error('The branch name cannot end with a dot or .lock.')
    }
    return branch
  }

  private static getPlatform(options: WorkflowOptions): WorkflowPlatform {
    const platform = options.platform || 'android'
    if (!['android', 'web', 'windows', 'macos', 'linux', 'quality'].includes(platform)) {
      throw new Error('Platform must be android, web, windows, macos, linux, or quality.')
    }
    if (platform !== 'android' && options.publishToReleases) {
      throw new Error('Publishing to GitHub Releases is only available for Android targets.')
    }
    // Notarization needs a Developer ID signature, otherwise notarytool rejects the submission.
    if (options.macosNotarize && !options.macosSign) {
      throw new Error('Notarization requires code signing. Enable macOS signing or turn notarization off.')
    }
    if (options.macosNotarize && platform !== 'macos') {
      throw new Error('Notarization is only available for the macOS platform.')
    }
    if (options.windowsSign && platform !== 'windows') {
      throw new Error('Windows signing is only available for the Windows platform.')
    }
    if (options.windowsPackageFormat && platform !== 'windows') {
      throw new Error('Windows packaging options are only available for the Windows platform.')
    }
    if (!['zip', 'inno', 'msix', 'all'].includes(options.windowsPackageFormat || 'zip')) {
      throw new Error('Windows package format must be zip, inno, msix, or all.')
    }
    if (platform === 'macos' && !['zip', 'dmg', 'pkg'].includes(options.desktopPackageFormat || 'zip')) {
      throw new Error('macOS package format must be zip, dmg, or pkg.')
    }
    return platform
  }

  private static getReleaseConfig(options: WorkflowOptions): ReleaseConfig {
    const config: ReleaseConfig = {
      nameSource: options.releaseNameSource || 'repository',
      customName: options.releaseCustomName?.trim() || '',
      versionSource: options.releaseVersionSource || 'pubspec',
      customVersion: options.releaseCustomVersion?.trim() || '',
      nameTemplate: options.releaseNameTemplate?.trim() || '{app} v{version} (Build {run})',
      tagTemplate: options.releaseTagTemplate?.trim() || '{slug}-v{version}-build-{run}-attempt-{attempt}',
      artifactTemplate: options.artifactNameTemplate?.trim() || '{slug}-{target}-v{version}-build-{run}'
    }

    if (!options.publishToReleases) return config

    const validNameSources = ['repository', 'custom', 'manual']
    const validVersionSources = ['pubspec', 'run_number', 'custom', 'manual']
    if (!validNameSources.includes(config.nameSource)) {
      throw new Error('Release name source must be repository, custom, or manual.')
    }
    if (!validVersionSources.includes(config.versionSource)) {
      throw new Error('Release version source must be pubspec, run_number, custom, or manual.')
    }
    if (options.latestReleaseTarget && !['apk', 'aab'].includes(options.latestReleaseTarget)) {
      throw new Error('Latest release target must be apk or aab.')
    }
    if (config.nameSource === 'custom' && !config.customName) {
      throw new Error('A custom release name is required when Custom Name is selected.')
    }
    if (config.versionSource === 'custom' && !config.customVersion) {
      throw new Error('A custom release version is required when Fixed Version is selected.')
    }

    const hasManualTrigger = options.triggerManual || (!options.triggerOnPush && !options.triggerOnPr)
    if ((config.nameSource === 'manual' || config.versionSource === 'manual') && !hasManualTrigger) {
      throw new Error('Manual release name or version input requires the Manual Run trigger.')
    }

    this.validateReleaseTemplate(config.nameTemplate, 'Release name template')
    this.validateReleaseTemplate(config.tagTemplate, 'Tag template')
    this.validateReleaseTemplate(config.artifactTemplate, 'Artifact name template')
    return config
  }

  private static validateReleaseTemplate(template: string, label: string): void {
    if (!template || template.length > 180) {
      throw new Error(`${label} must contain between 1 and 180 characters.`)
    }
    const allowed = new Set([
      'app', 'slug', 'version', 'build', 'fullVersion', 'run', 'attempt', 'target', 'mode', 'branch'
    ])
    const placeholders = template.match(/\{[^{}]+\}/g) || []
    for (const placeholder of placeholders) {
      const name = placeholder.slice(1, -1)
      if (!allowed.has(name)) {
        throw new Error(`${label} contains unknown variable {${name}}.`)
      }
    }
    if (/[{}]/.test(template.replace(/\{[^{}]+\}/g, ''))) {
      throw new Error(`${label} contains an invalid variable expression.`)
    }
  }

  private static generateWorkflowDispatchTrigger(config: ReleaseConfig): string {
    const inputs: string[] = []
    if (config.nameSource === 'manual') {
      inputs.push(`      release_name:
        description: 'Release name (leave blank to use the repository name)'
        required: false
        type: string`)
    }
    if (config.versionSource === 'manual') {
      inputs.push(`      release_version:
        description: 'Release version (leave blank to use pubspec.yaml)'
        required: false
        type: string`)
    }
    return inputs.length > 0
      ? `  workflow_dispatch:
    inputs:
${inputs.join('\n')}`
      : '  workflow_dispatch:'
  }

  private static yamlSingleQuoted(value: string): string {
    return `'${value.replace(/'/g, "''")}'`
  }

  private static shouldMakeLatestRelease(options: WorkflowOptions): boolean {
    if (options.buildMode === 'debug') return false
    if (options.workflowLayout !== 'separate') return true

    const currentTarget = options.buildTarget === 'appbundle' ? 'aab' : 'apk'
    return currentTarget === (options.latestReleaseTarget || 'apk')
  }

  private static generateReleaseMetadataStep(options: WorkflowOptions, config: ReleaseConfig): string {
    const target = options.buildTarget === 'appbundle'
      ? 'aab'
      : options.buildTarget === 'both'
        ? 'android'
        : 'apk'
    const requireTargetInTag = options.workflowLayout === 'separate'

    return `      - name: Prepare release metadata
        env:
          RELEASE_NAME_SOURCE: ${this.yamlSingleQuoted(config.nameSource)}
          RELEASE_CUSTOM_NAME: ${this.yamlSingleQuoted(config.customName)}
          RELEASE_VERSION_SOURCE: ${this.yamlSingleQuoted(config.versionSource)}
          RELEASE_CUSTOM_VERSION: ${this.yamlSingleQuoted(config.customVersion)}
          RELEASE_NAME_TEMPLATE: ${this.yamlSingleQuoted(config.nameTemplate)}
          RELEASE_TAG_TEMPLATE: ${this.yamlSingleQuoted(config.tagTemplate)}
          ARTIFACT_NAME_TEMPLATE: ${this.yamlSingleQuoted(config.artifactTemplate)}
          RELEASE_TARGET: ${this.yamlSingleQuoted(target)}
          RELEASE_MODE: ${this.yamlSingleQuoted(options.buildMode)}
          REQUIRE_TARGET_IN_TAG: ${this.yamlSingleQuoted(String(requireTargetInTag))}
          MANUAL_APP_NAME: \${{ github.event.inputs.release_name || '' }}
          MANUAL_VERSION: \${{ github.event.inputs.release_version || '' }}
          REPOSITORY_NAME: \${{ github.event.repository.name }}
        run: |
          set -euo pipefail

          title_case() {
            printf '%s' "$1" | sed -E 's/[-_]+/ /g' | awk '{ for (i = 1; i <= NF; i++) { $i = toupper(substr($i, 1, 1)) substr($i, 2) } print }'
          }

          slugify() {
            printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9._-]+/-/g; s/-+/-/g; s/^[.-]+//; s/[.-]+$//'
          }

          read_pubspec_version() {
            awk '/^version:[[:space:]]*/ { value=$0; sub(/^version:[[:space:]]*/, "", value); print value; exit }' pubspec.yaml | tr -d '"\\047\\r'
          }

          apply_version() {
            FULL_VERSION="$1"
            VERSION="\${FULL_VERSION%%+*}"
            if [[ "$FULL_VERSION" == *+* ]]; then
              BUILD_NUMBER="\${FULL_VERSION#*+}"
            else
              BUILD_NUMBER="$GITHUB_RUN_NUMBER"
            fi
          }

          render_template() {
            local value="$1"
            local render_target="$2"
            value="\${value//\\{app\\}/$APP_NAME}"
            value="\${value//\\{slug\\}/$APP_SLUG}"
            value="\${value//\\{version\\}/$VERSION}"
            value="\${value//\\{build\\}/$BUILD_NUMBER}"
            value="\${value//\\{fullVersion\\}/$FULL_VERSION}"
            value="\${value//\\{run\\}/$GITHUB_RUN_NUMBER}"
            value="\${value//\\{attempt\\}/$GITHUB_RUN_ATTEMPT}"
            value="\${value//\\{target\\}/$render_target}"
            value="\${value//\\{mode\\}/$RELEASE_MODE}"
            value="\${value//\\{branch\\}/$GITHUB_REF_NAME}"
            printf '%s' "$value"
          }

          REPOSITORY_DISPLAY_NAME="$(title_case "$REPOSITORY_NAME")"
          case "$RELEASE_NAME_SOURCE" in
            repository) APP_NAME="$REPOSITORY_DISPLAY_NAME" ;;
            custom) APP_NAME="$RELEASE_CUSTOM_NAME" ;;
            manual) APP_NAME="\${MANUAL_APP_NAME:-$REPOSITORY_DISPLAY_NAME}" ;;
          esac
          if [[ "$APP_NAME" == *$'\\n'* || "$APP_NAME" == *$'\\r'* ]]; then
            echo "::error title=Invalid release name::Release names must use a single line."
            exit 1
          fi
          APP_SLUG="$(slugify "$APP_NAME")"
          if [ -z "$APP_SLUG" ]; then
            echo "::error title=Invalid release name::The selected app name cannot produce a safe tag."
            exit 1
          fi

          PUBSPEC_VERSION="$(read_pubspec_version)"
          if [ -z "$PUBSPEC_VERSION" ]; then
            echo "::error title=Missing Flutter version::No version field was found in pubspec.yaml."
            exit 1
          fi
          case "$RELEASE_VERSION_SOURCE" in
            pubspec) apply_version "$PUBSPEC_VERSION" ;;
            run_number) apply_version "$GITHUB_RUN_NUMBER" ;;
            custom) apply_version "$RELEASE_CUSTOM_VERSION" ;;
            manual) apply_version "\${MANUAL_VERSION:-$PUBSPEC_VERSION}" ;;
          esac
          if [[ "$FULL_VERSION" == *$'\\n'* || "$FULL_VERSION" == *$'\\r'* ]]; then
            echo "::error title=Invalid release version::Release versions must use a single line."
            exit 1
          fi

          RELEASE_NAME="$(render_template "$RELEASE_NAME_TEMPLATE" "$RELEASE_TARGET")"
          if [ "$REQUIRE_TARGET_IN_TAG" = 'true' ] && [[ "$RELEASE_NAME_TEMPLATE" != *'{target}'* ]]; then
            RELEASE_NAME="$RELEASE_NAME — \${RELEASE_TARGET^^}"
          fi
          RELEASE_TAG="$(render_template "$RELEASE_TAG_TEMPLATE" "$RELEASE_TARGET")"
          if [[ "$RELEASE_TAG_TEMPLATE" != *'{run}'* ]]; then
            RELEASE_TAG="$RELEASE_TAG-build-$GITHUB_RUN_NUMBER"
          fi
          if [[ "$RELEASE_TAG_TEMPLATE" != *'{attempt}'* ]]; then
            RELEASE_TAG="$RELEASE_TAG-attempt-$GITHUB_RUN_ATTEMPT"
          fi
          if [ "$REQUIRE_TARGET_IN_TAG" = 'true' ] && [[ "$RELEASE_TAG_TEMPLATE" != *'{target}'* ]]; then
            RELEASE_TAG="$RELEASE_TAG-$RELEASE_TARGET"
          fi
          RELEASE_TAG="$(slugify "$RELEASE_TAG")"

          ARTIFACT_APK_NAME="$(slugify "$(render_template "$ARTIFACT_NAME_TEMPLATE" 'apk')")"
          ARTIFACT_AAB_NAME="$(slugify "$(render_template "$ARTIFACT_NAME_TEMPLATE" 'aab')")"
          if [ -z "$RELEASE_NAME" ] || [ -z "$RELEASE_TAG" ] || [ -z "$ARTIFACT_APK_NAME" ] || [ -z "$ARTIFACT_AAB_NAME" ]; then
            echo "::error title=Invalid release template::A release template produced an empty value."
            exit 1
          fi
          if [ "\${#RELEASE_TAG}" -gt 240 ]; then
            echo "::error title=Tag too long::The generated tag exceeds 240 characters. Shorten the tag template or app name."
            exit 1
          fi
          if [ "\${#RELEASE_NAME}" -gt 240 ] || [ "\${#ARTIFACT_APK_NAME}" -gt 200 ] || [ "\${#ARTIFACT_AAB_NAME}" -gt 200 ]; then
            echo "::error title=Release name too long::Shorten the release or artifact template."
            exit 1
          fi

          {
            echo "RELEASE_NAME=$RELEASE_NAME"
            echo "RELEASE_TAG=$RELEASE_TAG"
            echo "ARTIFACT_APK_NAME=$ARTIFACT_APK_NAME"
            echo "ARTIFACT_AAB_NAME=$ARTIFACT_AAB_NAME"
          } >> "$GITHUB_ENV"
          echo "Release: $RELEASE_NAME"
          echo "Tag: $RELEASE_TAG"

`
  }

  private static generateReleaseAssetsStep(
    buildTarget: WorkflowOptions['buildTarget'],
    mode: WorkflowOptions['buildMode']
  ): string {
    const apkCommands = buildTarget === 'split_apk'
      ? `          for source in build/app/outputs/flutter-apk/*.apk; do
            file_name="$(basename "$source" .apk)"
            abi="\${file_name#app-}"
            abi="\${abi%-${mode}}"
            cp "$source" "release-assets/\${ARTIFACT_APK_NAME}-\${abi}.apk"
          done`
      : `          source="$(find build/app/outputs/flutter-apk -maxdepth 1 -name '*.apk' -print -quit)"
          cp "$source" "release-assets/\${ARTIFACT_APK_NAME}.apk"`
    const aabCommands = `          source="$(find build/app/outputs/bundle/${mode} -maxdepth 1 -name '*.aab' -print -quit)"
          cp "$source" "release-assets/\${ARTIFACT_AAB_NAME}.aab"`
    const commands = buildTarget === 'appbundle'
      ? aabCommands
      : buildTarget === 'both'
        ? `${apkCommands}\n${aabCommands}`
        : apkCommands

    return `

      - name: Prepare named release files
        if: github.event_name != 'pull_request'
        run: |
          set -euo pipefail
          mkdir -p release-assets
${commands}
`
  }

  private static generateGradleMemoryStep(options: WorkflowOptions): string {
    if (!options.limitGradleMemory) return ''

    const heapMb = this.getIntegerOption(options.gradleHeapMb, 2048, 512, 6144, 'Gradle heap')
    const metaspaceMb = this.getIntegerOption(options.gradleMetaspaceMb, 512, 256, 2048, 'Gradle Metaspace')
    const workers = this.getIntegerOption(options.gradleWorkers, 2, 1, 4, 'Gradle workers')
    const parallel = options.disableGradleParallel !== false ? 'false' : 'true'
    const daemon = options.disableGradleDaemon !== false ? 'false' : 'true'

    return `      - name: Apply CI Gradle memory limits
        run: |
          mkdir -p "$RUNNER_TEMP/air-flutter-logs"
          exec > >(tee "$RUNNER_TEMP/air-flutter-logs/gradle-memory-configuration.log") 2>&1
          if [ ! -f android/gradle.properties ]; then
            echo "::error title=Gradle configuration missing::android/gradle.properties was not found."
            exit 1
          fi
          cat <<'EOF' >> android/gradle.properties

          # Air Flutter CI-only resource limits
          org.gradle.jvmargs=-Xmx${heapMb}m -XX:MaxMetaspaceSize=${metaspaceMb}m
          org.gradle.workers.max=${workers}
          org.gradle.parallel=${parallel}
          org.gradle.daemon=${daemon}
          EOF
          echo "Applied CI-only Gradle limits: heap=${heapMb}MB, Metaspace=${metaspaceMb}MB, workers=${workers}, parallel=${parallel}, daemon=${daemon}."

`
  }

  private static generateDiagnosticsSetupStep(platform: WorkflowPlatform = 'android'): string {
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

  private static generateFailureDiagnosticsSteps(platform: WorkflowPlatform = 'android', shell: 'bash' | 'pwsh' = 'bash'): string {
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

  private static getJavaVersion(value?: string): string {
    const javaVersion = (value || '17').trim()
    if (!/^\d+$/.test(javaVersion)) {
      throw new Error('Java version must be a whole number such as 17 or 21.')
    }
    return javaVersion
  }

  private static getFlutterSdkConfig(value?: string): {
    label: string
    key: 'channel' | 'flutter-version'
    value: string
  } {
    const raw = (value || 'stable').trim()
    const channels = ['stable', 'beta', 'dev', 'master']
    const channel = channels.find(candidate => candidate === raw.toLowerCase())
    if (channel) {
      return { label: channel, key: 'channel', value: channel }
    }
    if (!/^[0-9A-Za-z][0-9A-Za-z._+-]*$/.test(raw)) {
      throw new Error('Flutter version must be a release tag such as 3.24.0, or a channel: stable, beta, dev, or master.')
    }
    return { label: raw, key: 'flutter-version', value: raw }
  }

  private static getNdkVersion(value?: string): string {
    const ndkVersion = value || this.defaultNdkVersion
    if (!/^\d+\.\d+\.\d+$/.test(ndkVersion)) {
      throw new Error('NDK version must use the numeric format major.minor.build.')
    }
    return ndkVersion
  }

  private static getCmakeVersion(value?: string): string {
    const cmakeVersion = value || this.defaultCmakeVersion
    if (!/^\d+\.\d+\.\d+$/.test(cmakeVersion)) {
      throw new Error('CMake version must use the numeric format major.minor.patch.')
    }
    return cmakeVersion
  }

  private static getGradleCacheProvider(options: WorkflowOptions): 'setup-gradle' | 'setup-java' | 'none' {
    const provider = options.gradleCacheProvider || (options.enableCache === false ? 'none' : 'setup-gradle')
    if (!['setup-gradle', 'setup-java', 'none'].includes(provider)) {
      throw new Error('Gradle cache provider must be setup-gradle, setup-java, or none.')
    }
    return provider
  }

  private static getAndroidToolsConfig(options: WorkflowOptions): {
    usePreinstalledNdk: boolean
    installAndroidTools: boolean
    ndkVersion?: string
    cmakeVersion?: string
  } {
    const installAndroidTools = options.installAndroidTools === true
    const usePreinstalledNdk = options.usePreinstalledNdk ?? !installAndroidTools
    if (usePreinstalledNdk && installAndroidTools) {
      throw new Error('Choose either a preinstalled NDK or Android tools installation, not both.')
    }
    const ndkVersion = usePreinstalledNdk || installAndroidTools
      ? this.getNdkVersion(options.ndkVersion || (installAndroidTools ? this.defaultInstalledNdkVersion : undefined))
      : undefined
    const cmakeVersion = installAndroidTools ? this.getCmakeVersion(options.cmakeVersion) : undefined
    return { usePreinstalledNdk, installAndroidTools, ndkVersion, cmakeVersion }
  }

  /**
   * The expression already on the `ndkVersion` line, without the leading `=` or
   * the space that separates it from the property name. `flutter.ndkVersion`
   * stays as it is; a pinned version keeps its quotes.
   */
  private static ndkFallbackFrom(restOfLine: string): string {
    const expression = restOfLine.replace(/^\s*=?\s*/, '').trim()
    return expression.length > 0 ? expression : 'flutter.ndkVersion'
  }

  /**
   * Where the pristine copy of an Android build file lives before Air Flutter
   * rewrites it. One fixed name per file, inside the project's own
   * `.air-flutter/` folder, so a later run can put the original back exactly.
   */
  public static getBuildFileBackupPath(projectPath: string, buildFilePath: string): string {
    return path.join(projectPath, '.air-flutter', 'backups', `${path.basename(buildFilePath)}.bak`)
  }

  /**
   * Copies the build file aside the first time it is about to be edited.
   *
   * The copy is raw bytes, not a re-encoded string, so restoring it returns the
   * file to exactly what the user had, line endings included. An existing backup
   * is never overwritten: it holds the original, and a second edit would
   * otherwise save the already-rewritten file over it.
   */
  private static async ensureBuildFileBackup(projectPath: string, buildFilePath: string): Promise<string> {
    const backupPath = this.getBuildFileBackupPath(projectPath, buildFilePath)
    if (fs.existsSync(backupPath)) return backupPath
    const original = await fs.promises.readFile(buildFilePath)
    await fs.promises.mkdir(path.dirname(backupPath), { recursive: true })
    await fs.promises.writeFile(backupPath, original)
    this.ensureBackupIgnored(projectPath)
    return backupPath
  }

  /** Keeps the backup out of the user's commits, the same way the icon studio does. */
  private static ensureBackupIgnored(projectPath: string): void {
    const gitignorePath = path.join(projectPath, '.gitignore')
    const rule = '.air-flutter/backups/'
    const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : ''
    const lines = content.split(/\r?\n/).map(line => line.trim())
    if (lines.includes(rule)) return
    fs.writeFileSync(gitignorePath, `${content.trimEnd()}${content.trim() ? '\n' : ''}${rule}\n`, 'utf8')
  }

  /** Reads the file back and fails loudly when the edit did not land. */
  private static async verifyBuildFileContent(
    buildFilePath: string,
    expectation: { includes: string } | { excludes: RegExp },
    backupPath?: string
  ): Promise<void> {
    const written = await fs.promises.readFile(buildFilePath, 'utf8')
    const landed = 'includes' in expectation
      ? written.includes(expectation.includes)
      : !expectation.excludes.test(written)
    if (landed) return
    if (backupPath && fs.existsSync(backupPath)) {
      await fs.promises.copyFile(backupPath, buildFilePath)
    }
    throw new Error(
      `The Android build file could not be updated, so the original was left in place (${path.basename(buildFilePath)}).`
    )
  }

  private static async configureCiNdkVersion(
    projectPath: string
  ): Promise<{ filePath: string; backupPath: string }> {
    const groovyPath = path.join(projectPath, 'android', 'app', 'build.gradle')
    const kotlinPath = path.join(projectPath, 'android', 'app', 'build.gradle.kts')
    const buildFilePath = fs.existsSync(kotlinPath) ? kotlinPath : groovyPath

    if (!fs.existsSync(buildFilePath)) {
      throw new Error('Android app build file not found (expected android/app/build.gradle or build.gradle.kts).')
    }

    const originalContent = await fs.promises.readFile(buildFilePath, 'utf8')
    const newline = originalContent.includes('\r\n') ? '\r\n' : '\n'
    const existingNdkPattern = /^(\s*)ndkVersion\b([^\r\n]*)$/m
    const existingNdk = existingNdkPattern.exec(originalContent)
    // The version the project already builds with becomes the fallback, so CI
    // uses the NDK it installs while a local build keeps the pinned version.
    // Replacing the line outright is what destroyed a hand-written ndkVersion.
    const fallback = existingNdk ? this.ndkFallbackFrom(existingNdk[2]) : 'flutter.ndkVersion'
    const ndkDeclaration = `ndkVersion = System.getenv("CI_NDK_VERSION") ?: ${fallback}`
    let updatedContent: string

    if (existingNdk && /System\.getenv\(["']CI_NDK_VERSION["']\)/.test(existingNdk[2])) {
      // Already configured by an earlier run: leave the line exactly as it is.
      updatedContent = originalContent
    } else if (existingNdk) {
      updatedContent = originalContent.replace(existingNdkPattern, (_match, indent: string) => `${indent}${ndkDeclaration}`)
    } else {
      const androidBlockPattern = /^(\s*)android\s*\{\s*$/m
      const androidBlockMatch = androidBlockPattern.exec(originalContent)
      if (!androidBlockMatch) {
        throw new Error(`Could not find the android { ... } block in ${path.basename(buildFilePath)}.`)
      }
      const insertionPoint = androidBlockMatch.index + androidBlockMatch[0].length
      const indentation = `${androidBlockMatch[1]}    `
      updatedContent = `${originalContent.slice(0, insertionPoint)}${newline}${indentation}${ndkDeclaration}${originalContent.slice(insertionPoint)}`
    }

    if (updatedContent === originalContent) {
      // Already configured by an earlier run. Keep whatever backup exists (or
      // take one now, from the still-original file) so a revert stays possible.
      const backupPath = await this.ensureBuildFileBackup(projectPath, buildFilePath)
      return { filePath: buildFilePath, backupPath }
    }

    const backupPath = await this.ensureBuildFileBackup(projectPath, buildFilePath)
    await fs.promises.writeFile(buildFilePath, updatedContent, 'utf8')
    await this.verifyBuildFileContent(buildFilePath, { includes: ndkDeclaration }, backupPath)
    return { filePath: buildFilePath, backupPath }
  }

  /**
   * Puts the Android build file back the way it was.
   *
   * When a backup exists it is restored byte-for-byte, which also brings back a
   * hand-written `ndkVersion` value the CI edit had replaced. Without a backup
   * (a project configured before backups existed) the CI declaration is narrowed
   * to Flutter's default instead.
   */
  private static async removeCiNdkVersion(projectPath: string): Promise<string | undefined> {
    const groovyPath = path.join(projectPath, 'android', 'app', 'build.gradle')
    const kotlinPath = path.join(projectPath, 'android', 'app', 'build.gradle.kts')
    const buildFilePath = fs.existsSync(kotlinPath) ? kotlinPath : groovyPath
    if (!fs.existsSync(buildFilePath)) return undefined

    const backupPath = this.getBuildFileBackupPath(projectPath, buildFilePath)
    if (fs.existsSync(backupPath)) {
      const original = await fs.promises.readFile(backupPath)
      await fs.promises.writeFile(buildFilePath, original)
      const restored = await fs.promises.readFile(buildFilePath)
      if (!restored.equals(original)) {
        throw new Error(
          `Could not restore ${path.basename(buildFilePath)} from its backup at ${backupPath}.`
        )
      }
      await fs.promises.unlink(backupPath)
      return backupPath
    }

    const originalContent = await fs.promises.readFile(buildFilePath, 'utf8')
    const ciNdkDeclaration = /ndkVersion\s*=\s*System\.getenv\(["']CI_NDK_VERSION["']\)\s*\?:\s*flutter\.ndkVersion/
    const updatedContent = originalContent.replace(ciNdkDeclaration, 'ndkVersion = flutter.ndkVersion')
    if (updatedContent !== originalContent) {
      await fs.promises.writeFile(buildFilePath, updatedContent, 'utf8')
      await this.verifyBuildFileContent(buildFilePath, { excludes: ciNdkDeclaration })
    }
    return undefined
  }

  private static getIntegerOption(
    value: number | undefined,
    fallback: number,
    min: number,
    max: number | undefined,
    label: string
  ): number {
    const resolvedValue = value ?? fallback
    if (!Number.isInteger(resolvedValue) || resolvedValue < min || (max !== undefined && resolvedValue > max)) {
      const range = max === undefined ? `at least ${min}` : `between ${min} and ${max}`
      throw new Error(`${label} must be an integer ${range}.`)
    }
    return resolvedValue
  }

  public static generateSecretsGuide(): string {
    return `# 🔐 GitHub Secrets Setup Guide for Android App Signing

To build a signed release APK or App Bundle in GitHub Actions, add these **4 Repository Secrets** to your GitHub repository.

---

## 📌 Step 1: Open GitHub Secrets Settings
1. Open your repository on GitHub.
2. Navigate to **Settings** (tab at the top of the repo).
3. In the left sidebar, click **Secrets and variables** ➡️ **Actions**.
4. Click the green button: **New repository secret**.

---

## 🔑 Step 2: Add the 4 Required Secrets

### 1. \`KEYSTORE_BASE64\`
The full binary content of your \`.jks\` or \`.keystore\` file encoded as a Base64 string.

* **On Windows (PowerShell):**
  \`\`\`powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("path\\to\\your-keystore.jks")) | Set-Clipboard
  \`\`\`
  *(The base64 string is now in your clipboard! Paste it directly into the Secret value).*

* **On macOS / Linux (Terminal):**
  \`\`\`bash
  base64 -w 0 path/to/your-keystore.jks | pbcopy
  # or:
  base64 -w 0 path/to/your-keystore.jks
  \`\`\`

---

### 2. \`KEYSTORE_PASSWORD\`
The master password used to protect your keystore file.

---

### 3. \`KEY_ALIAS\`
The alias name given to your key when you generated it (e.g. \`upload\` or \`key0\`).

---

### 4. \`KEY_PASSWORD\`
The private key password (often identical to the keystore password).

---

## 🛠️ Step 3: Ensure your \`android/app/build.gradle\` reads \`key.properties\`
Make sure your \`android/app/build.gradle\` (or \`build.gradle.kts\`) configures release signing from \`key.properties\`:

\`\`\`groovy
def keystoreProperties = new Properties()
def keystorePropertiesFile = rootProject.file('key.properties')
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

android {
    ...
    signingConfigs {
        release {
            keyAlias = keystoreProperties['keyAlias']
            keyPassword = keystoreProperties['keyPassword']
            storeFile = keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null
            storePassword = keystoreProperties['storePassword']
        }
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.release
            ...
        }
    }
}
\`\`\`

> 💡 **Security Tip:** Ensure that \`key.properties\` and \`*.jks\` are listed in your \`.gitignore\` so private keys are never committed to your public/private repo!
`
  }

  public static async writeWorkflowFiles(options: WorkflowOptions): Promise<{
    workflowPath: string
    workflowPaths: string[]
    secretsGuidePath?: string
    androidBuildFilePath?: string
    androidBuildFileBackupPath?: string
  }> {
    const validation = this.validateProject(options.projectPath)
    if (!validation.valid) {
      throw new Error(validation.error)
    }

    const platform = this.getPlatform(options)
    // Refuse an invalid name before touching the project, so a bad name never
    // leaves a half-configured run behind.
    const nameCheck = this.normalizeWorkflowFileName(options.workflowFileName)
    if (!nameCheck.ok) {
      throw new Error(nameCheck.error)
    }
    // The branch and the base href are validated here too, so a rejected value
    // stops the run before android/app/build.gradle has been rewritten.
    this.getBranchName(options.branch)
    if (platform === 'web') {
      this.getWebBaseHref(options)
    }
    const androidTools = platform === 'android'
      ? this.getAndroidToolsConfig(options)
      : { usePreinstalledNdk: false, installAndroidTools: false, ndkVersion: undefined, cmakeVersion: undefined }
    const usesCiNdk = androidTools.usePreinstalledNdk || androidTools.installAndroidTools

    // Everything that can be rejected is built in memory first. A request that
    // fails validation must not leave a workflow file, a secrets guide or an
    // edited build.gradle behind.
    const workflowFiles = this.getWorkflowFileNames(options).map(fileName => ({
      fileName,
      buildTarget: platform === 'android' && options.buildTarget === 'both' && options.workflowLayout === 'separate'
        ? (fileName === 'build_apk.yml' ? 'universal_apk' as const : 'appbundle' as const)
        : options.buildTarget
    }))
    const generatedWorkflows = workflowFiles.map(workflowFile => ({
      fileName: workflowFile.fileName,
      content: this.generateWorkflowYaml({ ...options, buildTarget: workflowFile.buildTarget })
    }))
    const secretsGuide = options.enableSigning && platform === 'android' ? this.generateSecretsGuide() : undefined
    const writesInno = platform === 'windows' && (options.windowsPackageFormat === 'inno' || options.windowsPackageFormat === 'all')

    const workflowsDir = path.join(options.projectPath, '.github', 'workflows')
    const workflowPaths: string[] = []

    // Only an Android target owns android/app/build.gradle. A web, desktop or
    // quality run used to rewrite it anyway (undoing a previous CI setting) and
    // could destroy a hand-written ndkVersion for a build that never reads it.
    let androidBuildFilePath: string | undefined
    let androidBuildFileBackupPath: string | undefined
    const backupPathForBuildFile = platform === 'android' && usesCiNdk
      ? this.getBuildFileBackupPath(options.projectPath, this.findAndroidBuildFile(options.projectPath) ?? '')
      : undefined
    const backupExistedBefore = backupPathForBuildFile ? fs.existsSync(backupPathForBuildFile) : false

    try {
      if (platform === 'android') {
        if (usesCiNdk) {
          const configured = await this.configureCiNdkVersion(options.projectPath)
          androidBuildFilePath = configured.filePath
          androidBuildFileBackupPath = configured.backupPath
        } else {
          await this.removeCiNdkVersion(options.projectPath)
        }
      }

      await fs.promises.mkdir(workflowsDir, { recursive: true })
      for (const generated of generatedWorkflows) {
        const workflowPath = path.join(workflowsDir, generated.fileName)
        await fs.promises.writeFile(workflowPath, generated.content, 'utf8')
        workflowPaths.push(workflowPath)
      }

      let secretsGuidePath: string | undefined
      if (secretsGuide) {
        secretsGuidePath = path.join(options.projectPath, '.github', 'SECRETS_SETUP.md')
        await fs.promises.writeFile(secretsGuidePath, secretsGuide, 'utf8')
      }

      // An Inno Setup build needs its helper script and script template on disk.
      if (writesInno) {
        const helperDir = path.join(options.projectPath, '.air-flutter')
        const installerDir = path.join(options.projectPath, 'windows', 'installer')
        await fs.promises.mkdir(helperDir, { recursive: true })
        await fs.promises.mkdir(installerDir, { recursive: true })
        await fs.promises.writeFile(
          path.join(helperDir, 'inno-helpers.ps1'),
          this.generateInnoHelperScript(),
          'utf8'
        )
        await fs.promises.writeFile(
          path.join(installerDir, 'air-flutter.iss'),
          this.generateInnoScript(),
          'utf8'
        )
      }

      return { workflowPath: workflowPaths[0], workflowPaths, secretsGuidePath, androidBuildFilePath, androidBuildFileBackupPath }
    } catch (error) {
      // A write that failed after the Gradle edit puts the build file back, so a
      // failed run leaves the project exactly as it found it.
      if (androidBuildFileBackupPath && fs.existsSync(androidBuildFileBackupPath)) {
        await fs.promises.copyFile(androidBuildFileBackupPath, androidBuildFilePath as string)
        if (!backupExistedBefore) {
          await fs.promises.unlink(androidBuildFileBackupPath)
        }
      }
      throw error
    }
  }

  /** The Groovy or Kotlin DSL app build file this project uses, if either exists. */
  private static findAndroidBuildFile(projectPath: string): string | undefined {
    const groovyPath = path.join(projectPath, 'android', 'app', 'build.gradle')
    const kotlinPath = path.join(projectPath, 'android', 'app', 'build.gradle.kts')
    if (fs.existsSync(kotlinPath)) return kotlinPath
    if (fs.existsSync(groovyPath)) return groovyPath
    return undefined
  }

  /**
   * Validates a user-supplied workflow file name.
   *
   * Empty means "use the default name", which is what every caller did before the
   * field existed. A supplied name is reduced to a bare file name ending in .yml:
   * a path separator, a parent reference, an absolute path or a hidden file is
   * refused rather than silently rewritten, because writing outside
   * .github/workflows/ would put a file somewhere the user did not ask for.
   */
  public static normalizeWorkflowFileName(raw?: string): { ok: boolean; fileName?: string; error?: string } {
    const trimmed = (raw || '').trim()
    if (!trimmed) return { ok: true, fileName: undefined }
    if (/[\\/]/.test(trimmed)) {
      return { ok: false, error: 'The workflow file name cannot contain a path separator. It is always written inside .github/workflows/.' }
    }
    if (trimmed === '.' || trimmed === '..' || trimmed.startsWith('.')) {
      return { ok: false, error: 'The workflow file name cannot start with a dot.' }
    }
    if (/^[A-Za-z]:/.test(trimmed)) {
      return { ok: false, error: 'The workflow file name cannot be an absolute path.' }
    }
    if (/[\u0000-\u001f<>:"|?*]/.test(trimmed)) {
      return { ok: false, error: 'The workflow file name contains a character that is not allowed in a file name.' }
    }
    const withoutExtension = trimmed.replace(/\.ya?ml$/i, '')
    if (!withoutExtension) {
      return { ok: false, error: 'The workflow file name needs a name before the .yml extension.' }
    }
    if (withoutExtension.includes('.')) {
      return { ok: false, error: 'Use a plain name such as build_release.yml; only the .yml extension is allowed.' }
    }
    return { ok: true, fileName: `${withoutExtension}.yml` }
  }

  /** File names the generator writes for the given options (one file, or two when split). */
  public static getWorkflowFileNames(options: WorkflowOptions): string[] {
    // Validated here as well, because this is the call that decides which files
    // a run would touch: an unsupported platform must fail before the panel asks
    // the user to replace anything.
    const platform = this.getPlatform(options)
    const custom = this.normalizeWorkflowFileName(options.workflowFileName)
    if (!custom.ok) {
      throw new Error(custom.error)
    }
    // A typed name is one file, whatever the layout: a user asking for
    // release.yml does not expect a second file beside it.
    if (custom.fileName) return [custom.fileName]
    if (platform !== 'android') {
      return [this.getDefaultWorkflowFileName(options.buildTarget, platform)]
    }
    return options.buildTarget === 'both' && options.workflowLayout === 'separate'
      ? ['build_apk.yml', 'build_android.yml']
      : [this.getDefaultWorkflowFileName(options.buildTarget, platform)]
  }

  private static getDefaultWorkflowFileName(
    buildTarget: WorkflowOptions['buildTarget'],
    platform: WorkflowPlatform = 'android'
  ): string {
    switch (platform) {
      case 'web': return 'build_web.yml'
      case 'windows': return 'build_windows.yml'
      case 'macos': return 'build_macos.yml'
      case 'linux': return 'build_linux.yml'
      case 'quality': return 'quality.yml'
      default:
        return buildTarget === 'appbundle' || buildTarget === 'both'
          ? 'build_android.yml'
          : 'build_apk.yml'
    }
  }

  private static getWorkflowLabel(
    buildTarget: WorkflowOptions['buildTarget'],
    platform: WorkflowPlatform = 'android'
  ): string {
    if (platform === 'web') return 'Web'
    if (platform === 'windows') return 'Windows'
    if (platform === 'macos') return 'macOS'
    if (platform === 'linux') return 'Linux'
    if (platform === 'quality') return 'Quality Gate'
    if (buildTarget === 'appbundle') return 'AAB'
    if (buildTarget === 'both') return 'Android'
    return 'APK'
  }
}
