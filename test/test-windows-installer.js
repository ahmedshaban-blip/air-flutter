/**
 * Build Windows installer: preflight, the .iss, the values ISCC receives.
 *
 * The installer's three values come from the environment, so the display name
 * typed in App Identity Studio is the single source for the window title, the
 * exe name, the shortcut, the install folder and the setup file's own name.
 * The exe name is the one CMake builds (BINARY_NAME), never the pubspec package
 * name, because a rename changes the former and not the latter.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  buildIssContent,
  findIscc,
  isccMissingMessage,
  readWindowsExeName,
  readPubspecVersion,
  preflightInstaller,
  buildWindowsInstaller,
  readIssRequirements,
  ISCC_MISSING_MESSAGE
} = require('../out/domain/windows-installer');

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`  PASS  ${name}`);
};

const PUBSPEC = 'name: old_package\nversion: 2.5.1+37\n';
const CMAKE = 'project(truck_world LANGUAGES CXX)\n\nset(BINARY_NAME "truck_world")\n';

function makeProject(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'af-installer-'));
  const write = (relative, content) => {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  };
  write('pubspec.yaml', PUBSPEC);
  write('windows/CMakeLists.txt', CMAKE);
  write('windows/runner/Runner.rc', 'VALUE "ProductName", "Truck World" "\\0"\n');
  if (options.iss) write('windows/installer/air-flutter.iss', options.iss);
  return root;
}

// --- the exe and the version ---------------------------------------------

check('the exe name comes from CMakeLists, not from the pubspec package name', () => {
  const root = makeProject();
  assert.strictEqual(readWindowsExeName(root), 'truck_world');
});

check('a project with no Windows CMakeLists falls back to the pubspec name', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'af-installer-bare-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), PUBSPEC, 'utf8');
  assert.strictEqual(readWindowsExeName(root), 'old_package');
});

check('the version drops its build number', () => {
  assert.strictEqual(readPubspecVersion('name: x\nversion: 2.5.1+37\n'), '2.5.1');
  assert.strictEqual(readPubspecVersion('version: 1.0.0\n'), '1.0.0');
  assert.strictEqual(readPubspecVersion('name: x\n'), undefined);
});

// --- the .iss -------------------------------------------------------------

check('the generated .iss reads its three values from the environment', () => {
  const iss = buildIssContent({ appName: 'Truck World', appExe: 'truck_world', appVersion: '2.5.1' });
  assert.ok(iss.includes("#define AppName GetEnv('APP_NAME')"), iss);
  assert.ok(iss.includes("#define AppExe GetEnv('APP_EXE')"), iss);
  assert.ok(iss.includes("#define AppVersion GetEnv('APP_VERSION')"), iss);
  assert.ok(iss.includes('DefaultDirName={autopf}\\{#AppName}'), iss);
  assert.ok(iss.includes('OutputBaseFilename={#AppName}-{#AppVersion}-setup'), iss);
  assert.ok(iss.includes('Name: "{autodesktop}\\{#AppName}"; Filename: "{app}\\{#AppExe}"; Tasks: desktopicon'), iss);
  assert.ok(/Name: "desktopicon";/.test(iss), 'the desktopicon task must gate the shortcut');
});

// --- ISCC discovery -------------------------------------------------------

check('ISCC is found through the setting first', () => {
  const resolution = findIscc({
    platform: 'win32',
    configuredPath: 'D:\\Inno',
    env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)', PATH: '' },
    isDirectory: candidate => candidate === 'D:\\Inno',
    exists: candidate => candidate === 'D:\\Inno\\ISCC.exe' || candidate === 'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe'
  });
  assert.strictEqual(resolution.executable, 'D:\\Inno\\ISCC.exe');
  assert.strictEqual(resolution.source, 'setting');
});

check('ISCC falls back to the install roots, in order, then PATH', () => {
  const rootHit = findIscc({
    platform: 'win32',
    env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramFiles: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local', PATH: '' },
    exists: candidate => candidate === 'C:\\Program Files\\Inno Setup 6\\ISCC.exe'
  });
  assert.strictEqual(rootHit.executable, 'C:\\Program Files\\Inno Setup 6\\ISCC.exe');
  assert.strictEqual(rootHit.source, 'install-root');

  const onPath = findIscc({
    platform: 'win32',
    env: { PATH: 'C:\\tools' },
    exists: candidate => candidate === 'C:\\tools\\ISCC.exe'
  });
  assert.strictEqual(onPath.executable, 'C:\\tools\\ISCC.exe');
  assert.strictEqual(onPath.source, 'path');
});

check('a missing ISCC gives the winget line and names every place it looked', () => {
  const resolution = findIscc({ platform: 'win32', env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)', PATH: 'C:\\Windows' }, exists: () => false });
  const message = isccMissingMessage(resolution);
  assert.ok(message.startsWith(ISCC_MISSING_MESSAGE), message);
  assert.ok(message.includes('winget install -e --id JRSoftware.InnoSetup'), message);
  assert.ok(message.includes('C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe'), message);
  assert.ok(message.includes('PATH (1 entries)'), message);
});

// --- the flow -------------------------------------------------------------

(async () => {
  // A failed Flutter build must stop before ISCC runs.
  const failing = makeProject();
  const calls = [];
  const failed = await buildWindowsInstaller({
    projectPath: failing,
    displayName: 'Truck World',
    iscc: { platform: 'win32', env: { PATH: 'C:\\tools' }, exists: c => c === 'C:\\tools\\ISCC.exe' },
    flutter: { platform: 'win32', configuredPath: 'C:\\src\\flutter', env: { PATH: '' }, isDirectory: c => c === 'C:\\src\\flutter', exists: c => c === 'C:\\src\\flutter\\bin\\flutter.bat' },
    runner: async (command, args) => {
      calls.push({ command, args });
      return { exitCode: 1, stdout: '', stderr: 'Error: windows build failed\n' };
    }
  });
  assert.strictEqual(failed.ok, false);
  assert.ok(failed.errors[0].includes('flutter build windows --release failed'), failed.errors[0]);
  assert.strictEqual(calls.length, 1, 'ISCC must not run after a failed build');
  assert.ok(!calls.some(call => /ISCC/i.test(call.command)), 'no ISCC call at all');
  checks += 1;
  console.log('  PASS  a failed flutter build aborts before ISCC');

  // The happy path: the values ISCC receives, and the installer path.
  const root = makeProject();
  const seen = [];
  const built = await buildWindowsInstaller({
    projectPath: root,
    displayName: 'Truck World',
    iscc: { platform: 'win32', env: { PATH: 'C:\\tools' }, exists: c => c === 'C:\\tools\\ISCC.exe' },
    flutter: { platform: 'win32', configuredPath: 'C:\\src\\flutter', env: { PATH: '' }, isDirectory: c => c === 'C:\\src\\flutter', exists: c => c === 'C:\\src\\flutter\\bin\\flutter.bat' },
    runner: async (command, args, cwd, env) => {
      seen.push({ command, args, env });
      return { exitCode: 0, stdout: 'built', stderr: '' };
    }
  });
  assert.deepStrictEqual(built.errors, [], built.errors.join('\n'));
  assert.strictEqual(built.ok, true);
  assert.strictEqual(seen.length, 2, 'one flutter build, one ISCC run');
  assert.ok(seen[0].args.join(' ').includes('build windows --release'), seen[0].args.join(' '));
  assert.strictEqual(seen[1].env.APP_NAME, 'Truck World', 'the display name is passed exactly as typed');
  assert.strictEqual(seen[1].env.APP_EXE, 'truck_world.exe', 'the exe comes from BINARY_NAME');
  assert.strictEqual(seen[1].env.APP_VERSION, '2.5.1', 'the version comes from pubspec without the build number');
  assert.ok(built.installerPath.endsWith(path.join('Output', 'Truck World-2.5.1-setup.exe')), built.installerPath);
  checks += 1;
  console.log('  PASS  ISCC receives the display name, the CMake exe name and the pubspec version');

  const written = fs.readFileSync(path.join(root, 'windows', 'installer', 'air-flutter.iss'), 'utf8');
  assert.ok(written.includes("GetEnv('APP_NAME')"), 'the .iss is generated when missing');
  checks += 1;
  console.log('  PASS  a missing .iss is generated');

  // An existing .iss is the user's: never rewritten.
  const custom = '; my own installer\n#define AppName GetEnv(\'APP_NAME\')\n[Setup]\nAppName={#AppName}\n';
  const withIss = makeProject({ iss: custom });
  await buildWindowsInstaller({
    projectPath: withIss,
    displayName: 'Truck World',
    iscc: { platform: 'win32', env: { PATH: 'C:\\tools' }, exists: c => c === 'C:\\tools\\ISCC.exe' },
    flutter: { platform: 'win32', configuredPath: 'C:\\src\\flutter', env: { PATH: '' }, isDirectory: c => c === 'C:\\src\\flutter', exists: c => c === 'C:\\src\\flutter\\bin\\flutter.bat' },
    runner: async () => ({ exitCode: 0, stdout: '', stderr: '' })
  });
  assert.strictEqual(fs.readFileSync(path.join(withIss, 'windows', 'installer', 'air-flutter.iss'), 'utf8'), custom, 'an existing .iss must be left alone');
  checks += 1;
  console.log('  PASS  an existing .iss is never rewritten');

  // Preflight reports every piece, and refuses to run when Windows is absent.
  const noWindows = fs.mkdtempSync(path.join(os.tmpdir(), 'af-installer-nowin-'));
  fs.writeFileSync(path.join(noWindows, 'pubspec.yaml'), PUBSPEC, 'utf8');
  const pre = preflightInstaller(noWindows, { iscc: { platform: 'win32', env: { PATH: '' }, exists: () => false } });
  assert.strictEqual(pre.ready, false);
  const platformStep = pre.steps.find(step => step.id === 'platform');
  const isccStep = pre.steps.find(step => step.id === 'iscc');
  assert.strictEqual(platformStep.status, 'error');
  assert.ok(platformStep.detail.includes('flutter create --platforms=windows'), platformStep.detail);
  assert.strictEqual(isccStep.status, 'error');
  assert.ok(isccStep.detail.includes('winget install'), isccStep.detail);
  checks += 1;
  console.log('  PASS  preflight reports the platform and the compiler as ok/added/warn/error');

  // His project's own script: five GetEnv names, not three.
  const fiveVarIss = `#define AppName GetEnv('APP_NAME')
#define AppExe GetEnv('APP_EXE')
#define AppVersion GetEnv('APP_VERSION')
#define SourceDir GetEnv('SOURCE_DIR')
#define OutputDir GetEnv('OUTPUT_DIR')
[Setup]
AppName={#AppName}
OutputBaseFilename={#AppName}-{#AppVersion}-setup
[Files]
Source: "{#SourceDir}\\*"; DestDir: "{app}"
`;
  const fiveRoot = makeProject({ iss: fiveVarIss });
  const fiveCalls = [];
  const five = await buildWindowsInstaller({
    projectPath: fiveRoot,
    displayName: 'Truck World',
    iscc: { platform: 'win32', env: { PATH: 'C:\\tools' }, exists: c => c === 'C:\\tools\\ISCC.exe' },
    flutter: { platform: 'win32', configuredPath: 'C:\\src\\flutter', env: { PATH: '' }, isDirectory: c => c === 'C:\\src\\flutter', exists: c => c === 'C:\\src\\flutter\\bin\\flutter.bat' },
    runner: async (command, args, cwd, env) => {
      fiveCalls.push({ command, args, cwd, env });
      return { exitCode: 0, stdout: '', stderr: '' };
    }
  });
  assert.strictEqual(five.ok, true, JSON.stringify(five.errors));
  const isccCall = fiveCalls.find(call => /ISCC/i.test(call.command));
  assert.strictEqual(isccCall.env.APP_NAME, 'Truck World');
  assert.strictEqual(isccCall.env.APP_EXE, 'truck_world.exe');
  assert.strictEqual(isccCall.env.APP_VERSION, '2.5.1');
  assert.strictEqual(isccCall.env.SOURCE_DIR, path.join(fiveRoot, 'build', 'windows', 'x64', 'runner', 'Release'));
  assert.strictEqual(isccCall.env.OUTPUT_DIR, path.join(fiveRoot, 'build', 'windows', 'installer'));
  checks += 1;
  console.log('  PASS  a script asking for five variables gets all five, including SOURCE_DIR and OUTPUT_DIR');

  // A variable we cannot compute stops the run, with its name in the message.
  const unknownIss = fiveVarIss + "#define SignTool GetEnv('SIGNTOOL_PATH')\n";
  const unknownRoot = makeProject({ iss: unknownIss });
  const unknownCalls = [];
  const unknownResult = await buildWindowsInstaller({
    projectPath: unknownRoot,
    displayName: 'Truck World',
    iscc: { platform: 'win32', env: { PATH: 'C:\\tools' }, exists: c => c === 'C:\\tools\\ISCC.exe' },
    flutter: { platform: 'win32', configuredPath: 'C:\\src\\flutter', env: { PATH: '' }, isDirectory: c => c === 'C:\\src\\flutter', exists: c => c === 'C:\\src\\flutter\\bin\\flutter.bat' },
    runner: async command => {
      unknownCalls.push(command);
      return { exitCode: 0, stdout: '', stderr: '' };
    }
  });
  assert.strictEqual(unknownResult.ok, false);
  assert.ok(unknownResult.errors[0].includes('SIGNTOOL_PATH'), unknownResult.errors[0]);
  assert.strictEqual(unknownCalls.length, 0, 'nothing may run, least of all ISCC');
  const warnStep = unknownResult.steps.filter(step => step.id === 'iss').pop();
  assert.strictEqual(warnStep.status, 'warn');
  checks += 1;
  console.log('  PASS  an unknown GetEnv variable warns by name and stops before ISCC');

  // An explicit OutputDir is honoured for the returned path.
  const outputDirIss = fiveVarIss.replace('[Setup]\n', '[Setup]\nOutputDir=dist\n');
  const requirements = readIssRequirements(outputDirIss, { appName: 'Truck World', appExe: 'truck_world', appVersion: '2.5.1' });
  assert.strictEqual(requirements.outputDir, 'dist');
  const dirRoot = makeProject({ iss: outputDirIss });
  const dirResult = await buildWindowsInstaller({
    projectPath: dirRoot,
    displayName: 'Truck World',
    iscc: { platform: 'win32', env: { PATH: 'C:\\tools' }, exists: c => c === 'C:\\tools\\ISCC.exe' },
    flutter: { platform: 'win32', configuredPath: 'C:\\src\\flutter', env: { PATH: '' }, isDirectory: c => c === 'C:\\src\\flutter', exists: c => c === 'C:\\src\\flutter\\bin\\flutter.bat' },
    runner: async () => ({ exitCode: 0, stdout: '', stderr: '' })
  });
  assert.strictEqual(dirResult.ok, true, JSON.stringify(dirResult.errors));
  assert.strictEqual(
    dirResult.installerPath,
    path.resolve(path.join(dirRoot, 'windows', 'installer'), 'dist', 'Truck World-2.5.1-setup.exe'),
    dirResult.installerPath
  );
  checks += 1;
  console.log('  PASS  an explicit OutputDir is honoured for the produced path');

  console.log(`\n✅ ${checks}/${checks} Windows installer checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
