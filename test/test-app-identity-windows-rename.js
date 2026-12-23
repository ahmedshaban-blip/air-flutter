/**
 * Windows rename: the executable, the CMake project and the CI workflow.
 *
 * A Flutter Windows app carries its name in four places that matter to the
 * user: Runner.rc (file properties), main.cpp (window title), CMakeLists.txt
 * (project and BINARY_NAME, which name the exe, the shortcut target and the
 * install folder) and the generated Windows workflow (APP_NAME / APP_EXE for
 * the installer). Renaming only the first two left the app called the old name
 * everywhere the user looks.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AppIdentityStudio } = require('../out/domain/app-identity-studio');

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`  PASS  ${name}`);
};

const CMAKE = `cmake_minimum_required(VERSION 3.14)
project(old_app LANGUAGES CXX)

set(BINARY_NAME "old_app")

set(PLUGIN_NAME "old_app_plugin")
`;

const RUNNER_RC = `#include "winres.h"
VS_VERSION_INFO VERSIONINFO
  VALUE "FileDescription", "Old App" "\\0"
  VALUE "InternalName", "old_app" "\\0"
  VALUE "ProductName", "Old App" "\\0"
  VALUE "OriginalFilename", "old_app.exe" "\\0"
`;

const MAIN_CPP = `int APIENTRY wWinMain(HINSTANCE instance, HINSTANCE previous, wchar_t* command_line, int show_command) {
  Win32Window::Point origin(10, 10);
  Win32Window::Size size(1280, 720);
  if (!window.Create(L"Old App", origin, size)) {
    return EXIT_FAILURE;
  }
}
`;

const WINDOWS_WORKFLOW = `name: Windows release
on:
  push:
    branches: [main]
jobs:
  build:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build Windows installer (Inno Setup)
        shell: pwsh
        env:
          SOURCE_DIR: \${{ github.workspace }}/release
        run: |
          $match = Select-String -Path "pubspec.yaml" -Pattern '^version:\\s*([0-9]+\\.[0-9]+\\.[0-9]+)'
          $env:APP_VERSION = if ($match) { $match.Matches[0].Groups[1].Value } else { "1.0.0" }

          # The Flutter Windows executable is named after the pubspec package name.
          $nameMatch = Select-String -Path "pubspec.yaml" -Pattern '^name:\\s*(\\S+)'
          if (-not $nameMatch) { throw "Could not read the package name from pubspec.yaml." }
          $env:APP_NAME = $nameMatch.Matches[0].Groups[1].Value
          $env:APP_EXE = "$($env:APP_NAME).exe"

          & "$env:ISCC" "windows/installer/air-flutter.iss"
`;

const RELEASE_WORKFLOW = `name: Release
jobs:
  publish:
    steps:
      - run: |
          case "$RELEASE_MODE" in
            repository) APP_NAME="$REPOSITORY_DISPLAY_NAME" ;;
            custom) APP_NAME="$RELEASE_CUSTOM_NAME" ;;
          esac
`;

function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'af-identity-win-'));
  const write = (relative, content) => {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  };
  write('pubspec.yaml', 'name: old_app\nversion: 1.0.0\n');
  write('windows/runner/Runner.rc', RUNNER_RC);
  write('windows/runner/main.cpp', MAIN_CPP);
  write('windows/CMakeLists.txt', CMAKE);
  write('.github/workflows/windows-release.yml', WINDOWS_WORKFLOW);
  write('.github/workflows/release.yml', RELEASE_WORKFLOW);
  return root;
}

const read = (root, relative) => fs.readFileSync(path.join(root, relative), 'utf8');

// --- the sanitiser --------------------------------------------------------

check('the CMake name is lowercase, underscored and never starts with a digit', () => {
  assert.strictEqual(AppIdentityStudio.sanitizeCMakeName('My App'), 'my_app');
  assert.strictEqual(AppIdentityStudio.sanitizeCMakeName('Truck World  Store!'), 'truck_world_store');
  assert.strictEqual(AppIdentityStudio.sanitizeCMakeName('3D Viewer'), 'app_3d_viewer');
  assert.strictEqual(AppIdentityStudio.sanitizeCMakeName('Ünïcode Café'), 'unicode_cafe');
  assert.strictEqual(AppIdentityStudio.sanitizeCMakeName('***'), 'app');
});

// --- CMakeLists -----------------------------------------------------------

check('CMakeLists gets both project() and BINARY_NAME, and nothing else', () => {
  const out = AppIdentityStudio.setWindowsCMakeNames(CMAKE, 'Truck World');
  assert.ok(out.includes('project(truck_world LANGUAGES CXX)'), out);
  assert.ok(out.includes('set(BINARY_NAME "truck_world")'), out);
  assert.ok(out.includes('set(PLUGIN_NAME "old_app_plugin")'), 'unrelated variables must not move');
  assert.strictEqual(AppIdentityStudio.extractCMakeProjectName(out), 'truck_world');
  assert.strictEqual(AppIdentityStudio.extractBinaryName(out), 'truck_world');
});

// --- the workflow ---------------------------------------------------------

check('a Select-String workflow is rewritten to literals, and the pubspec read is dropped', () => {
  const out = AppIdentityStudio.setWorkflowAppNames(WINDOWS_WORKFLOW, 'Truck World', 'Truck World');
  assert.ok(out.includes("$env:APP_NAME = 'Truck World'"), out);
  assert.ok(out.includes("$env:APP_EXE = 'truck_world.exe'"), out);
  assert.ok(!out.includes('$nameMatch'), 'the dead pubspec read must go');
  assert.ok(!out.includes('Could not read the package name'), 'its throw must go too');
  assert.ok(out.includes('$env:APP_VERSION'), 'the version block is untouched');
  assert.ok(out.includes('& "$env:ISCC"'), 'the build step is untouched');
});

check('a workflow that already sets APP_NAME explicitly is rewritten in place', () => {
  const explicit = WINDOWS_WORKFLOW
    .replace(/\s*\$nameMatch = Select-String[^\n]*\n/, '\n')
    .replace(/\s*if \(-not \$nameMatch\)[^\n]*\n/, '\n')
    .replace('$env:APP_NAME = $nameMatch.Matches[0].Groups[1].Value', '$env:APP_NAME = "Old App"')
    .replace('$env:APP_EXE = "$($env:APP_NAME).exe"', '$env:APP_EXE = "old_app.exe"');
  const out = AppIdentityStudio.setWorkflowAppNames(explicit, 'Truck World', 'Truck World');
  assert.ok(out.includes("$env:APP_NAME = 'Truck World'"), out);
  assert.ok(out.includes("$env:APP_EXE = 'truck_world.exe'"), out);
});

check('the YAML env: form is rewritten too', () => {
  const yaml = 'env:\n  APP_NAME: Old App\n  APP_EXE: old_app.exe\n';
  const out = AppIdentityStudio.setWorkflowAppNames(yaml, 'Truck World', 'Truck World');
  assert.ok(out.includes("APP_NAME: 'Truck World'"), out);
  assert.ok(out.includes("APP_EXE: 'truck_world.exe'"), out);
});

check('a release workflow that never sets APP_EXE is not a Windows workflow', () => {
  const root = makeProject();
  assert.deepStrictEqual(AppIdentityStudio.windowsWorkflowFiles(root), ['.github/workflows/windows-release.yml']);
});

// --- the whole rename -----------------------------------------------------

(async () => {
  const root = makeProject();
  const request = { projectPath: root, platforms: ['windows'], displayName: 'Truck World' };
  const first = await AppIdentityStudio.apply(request);
  assert.deepStrictEqual(first.errors, [], first.errors.join('\n'));

  const cmake = read(root, 'windows/CMakeLists.txt');
  assert.ok(cmake.includes('project(truck_world'), cmake);
  assert.ok(cmake.includes('set(BINARY_NAME "truck_world")'), cmake);
  const rc = read(root, 'windows/runner/Runner.rc');
  assert.ok(rc.includes('"ProductName", "Truck World"'), rc);
  const cpp = read(root, 'windows/runner/main.cpp');
  assert.ok(cpp.includes('window.Create(L"Truck World"'), cpp);
  const workflow = read(root, '.github/workflows/windows-release.yml');
  assert.ok(workflow.includes("$env:APP_NAME = 'Truck World'"), workflow);
  assert.ok(workflow.includes("$env:APP_EXE = 'truck_world.exe'"), workflow);
  const release = read(root, '.github/workflows/release.yml');
  assert.strictEqual(release, RELEASE_WORKFLOW, 'the release workflow must not be touched');
  checks += 1;
  console.log('  PASS  one rename covers Runner.rc, main.cpp, CMakeLists and the Windows workflow');

  const exeNote = first.warnings.find(w => w.includes('truck_world.exe'));
  assert.ok(exeNote, 'the executable name must be reported: ' + JSON.stringify(first.warnings));
  checks += 1;
  console.log('  PASS  the executable name is reported to the user');

  // No backup may be left inside the project.
  const strays = [];
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.includes('.airflutter-backup-')) strays.push(full);
    }
  };
  walk(root);
  assert.deepStrictEqual(strays, [], 'backups must not land in the project: ' + strays.join(', '));
  assert.ok(first.backups.length > 0, 'a backup must still be taken somewhere');
  for (const backup of first.backups) {
    assert.ok(fs.existsSync(backup), `the reported backup must exist: ${backup}`);
    assert.ok(path.relative(root, backup).startsWith('..'), `the backup must be outside the project: ${backup}`);
  }
  checks += 1;
  console.log('  PASS  backups are taken outside the project, and none is left inside');

  // Idempotence: a second run changes nothing.
  const second = await AppIdentityStudio.apply(request);
  assert.deepStrictEqual(second.errors, [], second.errors.join('\n'));
  assert.strictEqual(second.applied.length, 0, 'the second run must apply nothing: ' + JSON.stringify(second.applied.map(e => e.relativePath)));
  assert.strictEqual(read(root, 'windows/CMakeLists.txt'), cmake, 'the CMakeLists must not move again');
  assert.strictEqual(read(root, '.github/workflows/windows-release.yml'), workflow, 'the workflow must not move again');
  checks += 1;
  console.log('  PASS  a second run is a no-op');

  console.log(`\n✅ ${checks}/${checks} Windows rename checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
