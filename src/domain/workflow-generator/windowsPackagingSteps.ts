import type { WorkflowOptions } from './index'
import { capitalize } from './text'

/**
 * The Windows signing, packaging and Inno Setup steps of the generated workflow.
 *
 * Split out of WorkflowGenerator, which was 1765 lines. These four methods build YAML and
 * PowerShell/Inno fragments and depend on nothing but `capitalize`, so they move verbatim
 * with `this.` turned into the class name.
 */
export class WindowsPackagingSteps {

  /**
   * Decodes the Authenticode .pfx from secrets, imports it, signs every built
   * binary with SHA-256 and a DigiCert timestamp, then verifies the signature.
   */
  static generateWindowsSigningSteps(mode: string): string {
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

          $targets = Get-ChildItem "build/windows/x64/runner/${capitalize(mode)}" -Recurse -Include *.exe,*.dll |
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
  static generateWindowsPackagingSteps(options: WorkflowOptions, mode: string, retentionDays: number): string {
    const format = options.windowsPackageFormat || 'zip'
    const releaseDir = `build/windows/x64/runner/${capitalize(mode)}`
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
  static generateInnoHelperScript(): string {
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
  static generateInnoScript(): string {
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
}
