const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getWorkflowModalHtml } = require('../out/controllers/flutter-panel-controller/views/modals/workflowModalHtml');

const dom = new JSDOM(`<body>${getWorkflowModalHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'workflowModule.js'), 'utf8'));

const workflow = new window.AirFlutterWorkflowModule();
const messages = [];
const toasts = [];
workflow.sendMessage = (command, payload) => messages.push({ command, payload });
workflow.showToast = (message, type) => toasts.push({ message, type });
workflow.initWorkflowModal();

const byId = id => window.document.getElementById(id);
const change = element => element.dispatchEvent(new window.Event('change', { bubbles: true }));

assert.strictEqual(byId('workflowTroubleshootingSection').open, false);
assert.strictEqual(byId('workflowTroubleshootingBadge').textContent, '3 active');

byId('workflowInstallAndroidTools').checked = true;
change(byId('workflowInstallAndroidTools'));
assert.strictEqual(byId('workflowUsePreinstalledNdk').checked, false);
assert.strictEqual(byId('workflowAndroidToolsInstallFields').hidden, false);
assert.strictEqual(byId('workflowNdkVersionField').hidden, true);

byId('workflowLimitGradleMemory').checked = true;
change(byId('workflowLimitGradleMemory'));
assert.strictEqual(byId('workflowGradleMemoryFields').hidden, false);
assert.strictEqual(byId('workflowTroubleshootingBadge').textContent, '4 active');

byId('workflowProjectPathInput').value = 'C:\\fixture';
byId('workflowGradleHeapMb').value = '7000';
byId('generateWorkflowSubmitBtn').click();
assert.match(toasts.at(-1).message, /512 to 6144/);
assert.strictEqual(messages.some(message => message.command === 'generateWorkflow'), false);

byId('workflowFlutterVersion').value = 'custom';
change(byId('workflowFlutterVersion'));
assert.strictEqual(byId('workflowFlutterVersionCustom').hidden, false);
byId('generateWorkflowSubmitBtn').click();
assert.match(toasts.at(-1).message, /Enter a Flutter release version/);
byId('workflowFlutterVersionCustom').value = '3.24.0';
byId('workflowJavaVersion').value = 'custom';
change(byId('workflowJavaVersion'));
assert.strictEqual(byId('workflowJavaVersionCustom').hidden, false);
byId('generateWorkflowSubmitBtn').click();
assert.match(toasts.at(-1).message, /Java version must be a whole number/);
byId('workflowJavaVersionCustom').value = '21';

byId('workflowGradleHeapMb').value = '2048';
byId('workflowPublishToReleases').checked = true;
change(byId('workflowPublishToReleases'));
assert.strictEqual(byId('workflowReleaseSettings').hidden, false);
assert.strictEqual(byId('workflowLatestReleaseField').hidden, true);
assert.match(byId('workflowReleaseNamePreview').textContent, /v1\.2\.0/);
const bothTarget = window.document.querySelector('input[name="workflowBuildTarget"][value="both"]');
bothTarget.checked = true;
change(bothTarget);
const separateLayout = window.document.querySelector('input[name="workflowLayout"][value="separate"]');
separateLayout.checked = true;
change(separateLayout);
assert.strictEqual(byId('workflowLatestReleaseField').hidden, false);
assert.match(byId('workflowLatestReleaseField').textContent, /Latest badge/);
byId('workflowReleaseNameSource').value = 'custom';
change(byId('workflowReleaseNameSource'));
assert.strictEqual(byId('workflowReleaseCustomNameField').hidden, false);
byId('workflowReleaseCustomName').value = 'Fixture App';
byId('generateWorkflowSubmitBtn').click();
const request = messages.find(message => message.command === 'generateWorkflow');
assert.ok(request);
assert.strictEqual(request.payload.installAndroidTools, true);
assert.strictEqual(request.payload.usePreinstalledNdk, false);
assert.strictEqual(request.payload.gradleCacheProvider, 'setup-gradle');
assert.strictEqual(request.payload.limitGradleMemory, true);
assert.strictEqual(request.payload.gradleHeapMb, 2048);
assert.strictEqual(request.payload.publishToReleases, true);
assert.strictEqual(request.payload.releaseNameSource, 'custom');
assert.strictEqual(request.payload.releaseCustomName, 'Fixture App');
assert.strictEqual(request.payload.releaseVersionSource, 'pubspec');
assert.strictEqual(request.payload.releaseNameTemplate, '{app} v{version} (Build {run})');
assert.strictEqual(request.payload.releaseTagTemplate, '{slug}-v{version}-build-{run}-attempt-{attempt}');
assert.strictEqual(request.payload.latestReleaseTarget, 'apk');
assert.strictEqual(request.payload.flutterVersion, '3.24.0');
assert.strictEqual(request.payload.javaVersion, '21');

// --- Existing workflow import ------------------------------------------
assert.strictEqual(byId('workflowImportBadge').textContent, 'Checking…');
assert.strictEqual(byId('workflowImportPickerField').hidden, true);

workflow.applyWorkflowImport({
  status: 'imported',
  matched: false,
  file: 'ci.yml',
  files: [
    { name: 'build_android.yml', matched: true },
    { name: 'ci.yml', matched: false }
  ],
  settings: {
    branch: 'develop',
    triggerOnPush: true,
    triggerOnPr: true,
    triggerManual: false,
    buildTarget: 'universal_apk',
    buildMode: 'debug',
    flutterVersion: 'beta',
    javaVersion: '21',
    flutterCache: false,
    gradleCacheProvider: 'none',
    usePreinstalledNdk: false,
    installAndroidTools: false,
    limitGradleMemory: true,
    gradleHeapMb: 3072,
    gradleMetaspaceMb: 768,
    gradleWorkers: 3,
    disableGradleParallel: false,
    disableGradleDaemon: true,
    enableSigning: false,
    publishToReleases: false,
    retentionDays: 30,
    timeoutMinutes: 90
  },
  warnings: ['push filters (paths-ignore) are not represented in this form and would be dropped.']
});

assert.strictEqual(byId('workflowImportField').dataset.state, 'partial');
assert.strictEqual(byId('workflowImportBadge').textContent, 'Partial');
assert.strictEqual(byId('workflowImportPickerField').hidden, false);
// The picker starts empty on purpose: it loads another file's settings on
// demand and is not a label for what is already loaded.
assert.strictEqual(byId('workflowImportFileSelect').value, '');
assert.strictEqual(byId('workflowImportFileSelect').options.length, 3);
assert.match(byId('workflowImportFileSelect').options[0].textContent, /Choose a workflow file/);
assert.strictEqual(byId('workflowImportFileSelect').options[1].textContent, 'build_android.yml — Air Flutter');
assert.strictEqual(byId('workflowImportFileSelect').options[2].textContent, 'ci.yml');
assert.strictEqual(byId('workflowImportWarnings').hidden, false);
assert.strictEqual(byId('workflowImportWarnings').children.length, 1);
assert.match(byId('workflowImportStatus').textContent, /ci\.yml/);

assert.strictEqual(byId('workflowBranchInput').value, 'develop');
assert.strictEqual(byId('workflowTriggerManual').checked, false);
assert.strictEqual(byId('workflowTriggerPr').checked, true);
assert.strictEqual(byId('workflowBuildMode')?.value, undefined);
assert.strictEqual(window.document.querySelector('input[name="workflowBuildMode"]:checked').value, 'debug');
assert.strictEqual(byId('workflowFlutterVersion').value, 'beta');
assert.strictEqual(byId('workflowJavaVersion').value, '21');
assert.strictEqual(byId('workflowFlutterCache').checked, false);
assert.strictEqual(byId('workflowLimitGradleMemory').checked, true);
assert.strictEqual(byId('workflowGradleHeapMb').value, '3072');
assert.strictEqual(byId('workflowGradleWorkers').value, '3');
assert.strictEqual(byId('workflowDisableGradleParallel').checked, false);
assert.strictEqual(byId('workflowDisableGradleDaemon').checked, true);
assert.strictEqual(byId('workflowEnableSigning').checked, false);
assert.strictEqual(byId('workflowRetentionDays').value, '30');
assert.strictEqual(byId('workflowTimeoutMinutes').value, '90');
assert.strictEqual(byId('workflowReleaseSettings').hidden, true);
assert.strictEqual(byId('workflowUsePreinstalledNdk').checked, false);
assert.strictEqual(byId('workflowTroubleshootingBadge').textContent, '1 active');

// The earlier successful submit disabled the button; the host re-enables it after workflowGenerated.
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const importedRequest = messages.filter(message => message.command === 'generateWorkflow').at(-1);
assert.strictEqual(importedRequest.payload.branch, 'develop');
assert.strictEqual(importedRequest.payload.buildMode, 'debug');
assert.strictEqual(importedRequest.payload.flutterVersion, 'beta');
assert.strictEqual(importedRequest.payload.javaVersion, '21');
assert.strictEqual(importedRequest.payload.gradleCacheProvider, 'none');
assert.strictEqual(importedRequest.payload.enableCache, false);
assert.strictEqual(importedRequest.payload.triggerManual, false);

// Unreadable source keeps the form values.
workflow.applyWorkflowImport({ status: 'invalid', matched: false, file: 'broken.yml', files: [{ name: 'broken.yml', matched: false }], settings: {}, warnings: ['The file is not valid YAML: bad indentation.'] });
assert.strictEqual(byId('workflowImportField').dataset.state, 'unreadable');
assert.strictEqual(byId('workflowImportBadge').textContent, 'Unreadable');
assert.strictEqual(byId('workflowBranchInput').value, 'develop');

// No workflow at all.
workflow.applyWorkflowImport({ status: 'empty', matched: false, files: [], settings: {}, warnings: [] });
assert.strictEqual(byId('workflowImportField').dataset.state, 'empty');
assert.strictEqual(byId('workflowImportBadge').textContent, 'Not found');
assert.strictEqual(byId('workflowImportPickerField').hidden, true);
assert.match(byId('workflowImportStatus').textContent, /starts from defaults/);

assert.strictEqual(messages.filter(message => message.command === 'importWorkflowSettings').length, 0);
workflow.requestWorkflowImport();
const importRequest = messages.filter(message => message.command === 'importWorkflowSettings').at(-1);
assert.strictEqual(importRequest.payload.projectPath, 'C:\\fixture');
assert.strictEqual(importRequest.payload.buildTarget, 'universal_apk');
assert.strictEqual(importRequest.payload.fileName, undefined);

// --- Local machine toolchain -------------------------------------------
assert.strictEqual(byId('localFlutterValue').textContent, 'Checking…');
assert.strictEqual(byId('localJavaValue').textContent, 'Checking…');
assert.strictEqual(byId('localFlutterChannelBtn').hidden, true);
assert.strictEqual(byId('localToolchainNote').hidden, true);

workflow.applyLocalToolchain({
  flutter: { version: '3.35.1', channel: 'stable', source: 'path' },
  java: { version: '17', fullVersion: '17.0.7', source: 'flutter-doctor' }
});

assert.strictEqual(byId('localFlutterValue').textContent, '3.35.1 (stable)');
assert.strictEqual(byId('localJavaValue').textContent, '17 (via Flutter)');

// The imported file tracks the beta channel and JDK 21, so both actions are offered.
assert.strictEqual(byId('localFlutterChannelBtn').hidden, false);
assert.strictEqual(byId('localFlutterChannelBtn').textContent, 'Use stable');
assert.strictEqual(byId('localFlutterChannelBtn').disabled, false);
assert.strictEqual(byId('localFlutterVersionBtn').textContent, 'Use 3.35.1');
assert.strictEqual(byId('localJavaBtn').textContent, 'Use 17');
assert.strictEqual(byId('localJavaBtn').disabled, false);
assert.match(byId('localToolchainNote').textContent, /CI tracks the beta channel; this machine runs stable\./);
assert.match(byId('localToolchainNote').textContent, /CI uses JDK 21; this machine runs 17\./);
assert.strictEqual(byId('localToolchainNote').hidden, false);

byId('localFlutterChannelBtn').click();
assert.strictEqual(byId('workflowFlutterVersion').value, 'stable');
assert.strictEqual(byId('localFlutterChannelBtn').disabled, true);
assert.strictEqual(byId('localToolchainNote').textContent, 'CI uses JDK 21; this machine runs 17.');

byId('localFlutterVersionBtn').click();
assert.strictEqual(byId('workflowFlutterVersion').value, 'custom');
assert.strictEqual(byId('workflowFlutterVersionCustom').value, '3.35.1');
assert.strictEqual(byId('workflowFlutterVersionCustom').hidden, false);
assert.strictEqual(byId('localFlutterVersionBtn').disabled, true);
assert.match(byId('localToolchainNote').textContent, /this machine runs 17\./);

byId('localJavaBtn').click();
assert.strictEqual(byId('workflowJavaVersion').value, '17');
assert.strictEqual(byId('localJavaBtn').disabled, true);
assert.strictEqual(byId('localToolchainNote').hidden, true);

// The pinned version reaches the generated payload.
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const localRequest = messages.filter(message => message.command === 'generateWorkflow').at(-1);
assert.strictEqual(localRequest.payload.flutterVersion, '3.35.1');
assert.strictEqual(localRequest.payload.javaVersion, '17');

// Nothing installed: values read as prose, no actions, no claims about mismatches.
byId('localToolchainRefreshBtn').click();
const refreshRequest = messages.filter(message => message.command === 'detectLocalToolchain').at(-1);
assert.strictEqual(refreshRequest.payload.force, true);
assert.strictEqual(refreshRequest.payload.projectPath, 'C:\\fixture');
assert.strictEqual(byId('localFlutterValue').textContent, 'Checking…');
assert.strictEqual(byId('localToolchainNote').hidden, true);

workflow.applyLocalToolchain({
  flutter: { version: null, channel: null, source: null },
  java: { version: null, fullVersion: null, source: null },
  notes: []
});
assert.strictEqual(byId('localFlutterValue').textContent, 'not found');
assert.strictEqual(byId('localJavaValue').textContent, 'not found');
assert.strictEqual(byId('localFlutterValue').classList.contains('is-missing'), true);
assert.strictEqual(byId('localFlutterChannelBtn').hidden, true);
assert.strictEqual(byId('localFlutterVersionBtn').hidden, true);
assert.strictEqual(byId('localJavaBtn').hidden, true);
assert.strictEqual(byId('localToolchainNote').hidden, true);

// An FVM-pinned project reports the pinned release, not a channel.
workflow.applyLocalToolchain({
  flutter: { version: '3.29.3', channel: null, source: 'fvm' },
  java: { version: '21', fullVersion: '21.0.1', source: 'java-home' }
});
assert.strictEqual(byId('localFlutterValue').textContent, '3.29.3 (FVM)');
assert.strictEqual(byId('localJavaValue').textContent, '21 (via JAVA_HOME)');
assert.strictEqual(byId('localFlutterChannelBtn').hidden, true);
assert.strictEqual(byId('localFlutterVersionBtn').disabled, false);

// --- Platform switching -------------------------------------------------
const platformRadio = value => window.document.querySelector(`input[name="workflowPlatform"][value="${value}"]`);
const selectPlatform = value => {
    const radio = platformRadio(value);
    radio.checked = true;
    change(radio);
};

// Android is the default: Android cards visible, platform cards hidden.
assert.strictEqual(byId('workflowAndroidTargetField').hidden, false);
assert.strictEqual(byId('workflowAndroidOnlyFields').hidden, false);
assert.strictEqual(byId('workflowWebFields').hidden, true);
assert.strictEqual(byId('workflowMacosFields').hidden, true);
assert.strictEqual(byId('workflowQualityFields').hidden, true);

selectPlatform('web');
assert.strictEqual(byId('workflowAndroidTargetField').hidden, true);
assert.strictEqual(byId('workflowAndroidOnlyFields').hidden, true);
assert.strictEqual(byId('workflowWebFields').hidden, false);
assert.strictEqual(byId('workflowMacosFields').hidden, true);
assert.strictEqual(byId('workflowLayoutField').hidden, true);

selectPlatform('macos');
assert.strictEqual(byId('workflowMacosFields').hidden, false);
assert.strictEqual(byId('workflowWebFields').hidden, true);

selectPlatform('quality');
assert.strictEqual(byId('workflowQualityFields').hidden, false);
assert.strictEqual(byId('workflowMacosFields').hidden, true);

// A web workflow submits its own payload and no Android build target.
selectPlatform('web');
byId('workflowWebWasm').checked = true;
byId('workflowWebBaseHref').value = '/my-app/';
window.document.querySelector('input[name="workflowWebDeployTarget"][value="pages"]').checked = true;
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const webRequest = messages.filter(message => message.command === 'generateWorkflow').at(-1);
assert.strictEqual(webRequest.payload.platform, 'web');
assert.strictEqual(webRequest.payload.webWasm, true);
assert.strictEqual(webRequest.payload.webBaseHref, '/my-app/');
assert.strictEqual(webRequest.payload.webDeployTarget, 'pages');
assert.strictEqual(webRequest.payload.buildMode, window.document.querySelector('input[name="workflowBuildMode"]:checked').value);

// Publishing to releases is refused for non-Android platforms.
byId('workflowPublishToReleases').checked = true;
change(byId('workflowPublishToReleases'));
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
assert.match(toasts.at(-1).message, /only available for Android/);
byId('workflowPublishToReleases').checked = false;
change(byId('workflowPublishToReleases'));

// The quality gate payload carries its strictness flags.
selectPlatform('quality');
byId('workflowQualityUploadCoverage').checked = true;
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const qualityRequest = messages.filter(message => message.command === 'generateWorkflow').at(-1);
assert.strictEqual(qualityRequest.payload.platform, 'quality');
assert.strictEqual(qualityRequest.payload.qualityEnforceFormat, true);
assert.strictEqual(qualityRequest.payload.qualityFatalInfos, true);
assert.strictEqual(qualityRequest.payload.qualityFatalWarnings, true);
assert.strictEqual(qualityRequest.payload.qualityUploadCoverage, true);

// Importing a web workflow switches the form to the web platform.
workflow.applyWorkflowImport({
    status: 'imported',
    matched: true,
    file: 'build_web.yml',
    files: [{ name: 'build_web.yml', matched: true }],
    settings: { platform: 'web', buildMode: 'release', webWasm: true, webBaseHref: '/repo/', webDeployTarget: 'pages' },
    warnings: []
});
assert.strictEqual(platformRadio('web').checked, true);
assert.strictEqual(byId('workflowWebFields').hidden, false);
assert.strictEqual(byId('workflowAndroidOnlyFields').hidden, true);
assert.strictEqual(byId('workflowWebWasm').checked, true);
assert.strictEqual(byId('workflowWebBaseHref').value, '/repo/');
assert.strictEqual(window.document.querySelector('input[name="workflowWebDeployTarget"]:checked').value, 'pages');

// The import request carries the selected platform so the right file is picked.
workflow.requestWorkflowImport();
assert.strictEqual(messages.filter(message => message.command === 'importWorkflowSettings').at(-1).payload.platform, 'web');

// Back to Android: the Android cards return.
selectPlatform('android');
assert.strictEqual(byId('workflowAndroidOnlyFields').hidden, false);
assert.strictEqual(byId('workflowAndroidTargetField').hidden, false);
assert.strictEqual(byId('workflowWebFields').hidden, true);

// --- Optional desktop code signing --------------------------------------
selectPlatform('windows');
assert.strictEqual(byId('workflowWindowsSignFields').hidden, false);
assert.strictEqual(byId('workflowWindowsSecretsBox').hidden, true);

byId('workflowWindowsSign').checked = true;
change(byId('workflowWindowsSign'));
assert.strictEqual(byId('workflowWindowsSecretsBox').hidden, false);
assert.match(byId('workflowWindowsSecretsBox').textContent, /WINDOWS_PFX_BASE64/);
assert.match(byId('workflowWindowsSecretsBox').textContent, /WINDOWS_PFX_PASSWORD/);

byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
assert.strictEqual(messages.filter(message => message.command === 'generateWorkflow').at(-1).payload.windowsSign, true);

// macOS: notarization is unavailable until signing is enabled.
selectPlatform('macos');
assert.strictEqual(byId('workflowMacosFields').hidden, false);
assert.strictEqual(byId('workflowMacosSecretsBox').hidden, true);
assert.strictEqual(byId('workflowMacosNotarizeToggle').hidden, true);

byId('workflowMacosSign').checked = true;
change(byId('workflowMacosSign'));
assert.strictEqual(byId('workflowMacosSecretsBox').hidden, false);
assert.strictEqual(byId('workflowMacosNotarizeToggle').hidden, false);
assert.match(byId('workflowMacosSecretsBox').textContent, /MACOS_CERTIFICATE_BASE64/);
assert.strictEqual(byId('workflowMacosNotarizeSecrets').hidden, true);

byId('workflowMacosNotarize').checked = true;
change(byId('workflowMacosNotarize'));
assert.strictEqual(byId('workflowMacosNotarizeSecrets').hidden, false);
assert.match(byId('workflowMacosSecretsBox').textContent, /APPLE_APP_SPECIFIC_PASSWORD/);

byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const macSignRequest = messages.filter(message => message.command === 'generateWorkflow').at(-1);
assert.strictEqual(macSignRequest.payload.macosSign, true);
assert.strictEqual(macSignRequest.payload.macosNotarize, true);

// Turning signing off clears notarization and hides both blocks.
byId('workflowMacosSign').checked = false;
change(byId('workflowMacosSign'));
assert.strictEqual(byId('workflowMacosNotarizeToggle').hidden, true);
assert.strictEqual(byId('workflowMacosNotarize').checked, false);
assert.strictEqual(byId('workflowMacosSecretsBox').hidden, true);
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const macUnsignedRequest = messages.filter(message => message.command === 'generateWorkflow').at(-1);
assert.strictEqual(macUnsignedRequest.payload.macosSign, false);
assert.strictEqual(macUnsignedRequest.payload.macosNotarize, false);

// Signing options survive an import.
workflow.applyWorkflowImport({
    status: 'imported',
    matched: true,
    file: 'build_windows.yml',
    files: [{ name: 'build_windows.yml', matched: true }],
    settings: { platform: 'windows', buildMode: 'release', windowsSign: true },
    warnings: []
});
assert.strictEqual(byId('workflowWindowsSign').checked, true);
assert.strictEqual(byId('workflowWindowsSecretsBox').hidden, false);

workflow.applyWorkflowImport({
    status: 'imported',
    matched: true,
    file: 'build_macos.yml',
    files: [{ name: 'build_macos.yml', matched: true }],
    settings: { platform: 'macos', buildMode: 'release', macosSign: true, macosNotarize: true, desktopPackageFormat: 'dmg' },
    warnings: []
});
assert.strictEqual(byId('workflowMacosSign').checked, true);
assert.strictEqual(byId('workflowMacosNotarize').checked, true);
assert.strictEqual(byId('workflowMacosNotarizeToggle').hidden, false);
assert.strictEqual(window.document.querySelector('input[name="workflowDesktopPackageFormat"]:checked').value, 'dmg');

// --- Packaging format selectors -----------------------------------------
selectPlatform('windows');
assert.strictEqual(window.document.querySelector('input[name="workflowWindowsPackageFormat"]:checked').value, 'zip');
window.document.querySelector('input[name="workflowWindowsPackageFormat"][value="all"]').checked = true;
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
assert.strictEqual(messages.filter(message => message.command === 'generateWorkflow').at(-1).payload.windowsPackageFormat, 'all');

selectPlatform('macos');
// The earlier import test set this to dmg, so only assert the control exists and round-trips.
assert.ok(window.document.querySelectorAll('input[name="workflowDesktopPackageFormat"]').length === 3);
window.document.querySelector('input[name="workflowDesktopPackageFormat"][value="pkg"]').checked = true;
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
assert.strictEqual(messages.filter(message => message.command === 'generateWorkflow').at(-1).payload.desktopPackageFormat, 'pkg');

// Packaging formats survive an import.
workflow.applyWorkflowImport({
    status: 'imported',
    matched: true,
    file: 'build_windows.yml',
    files: [{ name: 'build_windows.yml', matched: true }],
    settings: { platform: 'windows', buildMode: 'release', windowsPackageFormat: 'msix' },
    warnings: []
});
assert.strictEqual(window.document.querySelector('input[name="workflowWindowsPackageFormat"]:checked').value, 'msix');

workflow.applyWorkflowImport({
    status: 'imported',
    matched: true,
    file: 'build_macos.yml',
    files: [{ name: 'build_macos.yml', matched: true }],
    settings: { platform: 'macos', buildMode: 'release', desktopPackageFormat: 'pkg' },
    warnings: []
});
assert.strictEqual(window.document.querySelector('input[name="workflowDesktopPackageFormat"]:checked').value, 'pkg');

// --- Workflow file name ---------------------------------------------------
// Empty: the payload leaves the name out, so the generator keeps its default.
byId('workflowFileNameInput').value = '';
byId('workflowProjectPathInput').value = 'C:\\fixture';
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
const emptyNamePayload = messages.filter(message => message.command === 'generateWorkflow').at(-1).payload;
assert.strictEqual(emptyNamePayload.workflowFileName, undefined, 'an empty name sends no name');
assert.strictEqual(byId('workflowFileNameError').hidden, true, 'no error for an empty name');

// Typed: the name is sent as typed and the extension is not forced here (the
// domain does that), so the field keeps exactly what the user typed.
byId('workflowFileNameInput').value = 'release';
byId('generateWorkflowSubmitBtn').disabled = false;
byId('generateWorkflowSubmitBtn').click();
assert.strictEqual(
    messages.filter(message => message.command === 'generateWorkflow').at(-1).payload.workflowFileName,
    'release',
    'a typed name is sent'
);

// Invalid: nothing is sent and the panel says why.
const before = messages.filter(message => message.command === 'generateWorkflow').length;
byId('generateWorkflowSubmitBtn').disabled = false;
byId('workflowFileNameInput').value = 'android/build.yml';
byId('workflowFileNameInput').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.strictEqual(byId('workflowFileNameError').hidden, false, 'the error shows as soon as the name is typed');
assert.match(byId('workflowFileNameError').textContent, /path separator/);
byId('generateWorkflowSubmitBtn').click();
assert.strictEqual(
    messages.filter(message => message.command === 'generateWorkflow').length,
    before,
    'an invalid name sends nothing at all'
);
byId('workflowFileNameInput').value = 'release.yml';
byId('workflowFileNameInput').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.strictEqual(byId('workflowFileNameError').hidden, true, 'a valid name clears the error');

// --- Import picker starts empty and clearing says what happens ------------
workflow.applyWorkflowImport({
    status: 'imported',
    matched: true,
    file: 'build_android.yml',
    files: [{ name: 'build_android.yml', matched: true }, { name: 'build_web.yml', matched: true }],
    settings: { branch: 'main' },
    warnings: []
});
const select = byId('workflowImportFileSelect');
assert.strictEqual(select.value, '', 'the picker does not preselect the imported file');
assert.strictEqual(select.options[0].value, '', 'the first option is the empty choice');
assert.match(select.options[0].textContent, /Choose a workflow file/);
assert.match(byId('workflowImportStatus').textContent, /build_android\.yml/, 'the status line still names the file the values came from');

const importMessagesBefore = messages.filter(message => message.command === 'importWorkflowSettings').length;
select.value = '';
change(select);
assert.strictEqual(
    messages.filter(message => message.command === 'importWorkflowSettings').length,
    importMessagesBefore,
    'clearing the picker does not request an import'
);
assert.match(byId('workflowImportStatus').textContent, /keeps the values it has/, 'clearing says the form keeps its values');
assert.strictEqual(byId('workflowImportBadge').textContent, 'None selected');

select.value = 'build_web.yml';
change(select);
assert.strictEqual(
    messages.filter(message => message.command === 'importWorkflowSettings').at(-1).payload.fileName,
    'build_web.yml',
    'picking a file still imports its settings'
);

console.log('Workflow troubleshooting DOM tests passed.');
