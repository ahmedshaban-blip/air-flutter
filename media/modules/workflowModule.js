// Workflow Generator Module
const readWorkflowPlatform = () => document.querySelector('input[name="workflowPlatform"]:checked')?.value || 'android';

/**
 * The generator refuses an option that belongs to another target, and it is
 * right to: sending `windowsPackageFormat` with an Android run is a bug in the
 * caller, not a setting to ignore. So the form sends each target only the keys
 * that target owns. `WORKFLOW_SHARED_OPTIONS` applies everywhere; the rest are
 * per target, and `workflowOptionsForPlatform` is the single place the payload
 * is assembled.
 */
const WORKFLOW_SHARED_OPTIONS = [
    'projectPath',
    'branch',
    'workflowFileName',
    'triggerOnPush',
    'triggerOnPr',
    'triggerManual',
    'platform',
    'buildMode',
    'limitGradleMemory',
    'gradleHeapMb',
    'gradleMetaspaceMb',
    'gradleWorkers',
    'disableGradleParallel',
    'disableGradleDaemon',
    'flutterCache',
    'gradleCacheProvider',
    'enableCache',
    'retentionDays',
    'timeoutMinutes',
    'flutterVersion'
];

const WORKFLOW_PLATFORM_OPTIONS = {
    android: [
        'buildTarget',
        'workflowLayout',
        'javaVersion',
        'usePreinstalledNdk',
        'installAndroidTools',
        'ndkVersion',
        'cmakeVersion',
        'enableSigning',
        'publishToReleases',
        'releaseNameSource',
        'releaseCustomName',
        'releaseVersionSource',
        'releaseCustomVersion',
        'releaseNameTemplate',
        'releaseTagTemplate',
        'artifactNameTemplate',
        'latestReleaseTarget'
    ],
    web: ['webWasm', 'webSelfHostEngine', 'webSourceMaps', 'webBaseHref', 'webDeployTarget'],
    windows: ['windowsPackageFormat', 'windowsSign'],
    macos: ['desktopPackageFormat', 'macosSign', 'macosNotarize'],
    linux: [],
    quality: ['qualityEnforceFormat', 'qualityFatalInfos', 'qualityFatalWarnings', 'qualityUploadCoverage']
};

/** Builds the payload for one target from every value the form collected. */
function workflowOptionsForPlatform(platform, values) {
    const keys = WORKFLOW_SHARED_OPTIONS.concat(WORKFLOW_PLATFORM_OPTIONS[platform] || []);
    const options = {};
    for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(values, key)) {
            options[key] = values[key];
        }
    }
    return options;
}

/**
 * Mirrors the domain's branch check so the form can answer before a round trip.
 * The domain stays the authority; this only gives the same message earlier.
 */
function workflowBranchError(raw) {
    const branch = (raw || '').trim();
    if (!branch) return 'Enter the branch that triggers the workflow, for example main.';
    if (branch.startsWith('-')) return 'The branch name cannot start with a dash.';
    if (/\s/.test(branch)) return 'The branch name cannot contain spaces.';
    if (!/^[A-Za-z0-9._\-/*+?!]+$/.test(branch)) {
        return 'The branch name may only contain letters, numbers, dots, dashes, underscores, slashes and the glob characters * ? + !';
    }
    if (branch.includes('..') || branch.includes('//') || branch.includes('@{')) {
        return 'The branch name contains a sequence git does not allow (.., // or @{).';
    }
    if (branch.startsWith('/') || branch.endsWith('/')) return 'The branch name cannot start or end with a slash.';
    if (branch.endsWith('.') || branch.endsWith('.lock')) return 'The branch name cannot end with a dot or .lock.';
    return '';
}

window.AirFlutterWorkflowOptions = {
    forPlatform: workflowOptionsForPlatform,
    branchError: workflowBranchError,
    shared: WORKFLOW_SHARED_OPTIONS,
    byPlatform: WORKFLOW_PLATFORM_OPTIONS
};

window.AirFlutterWorkflowModule = class AirFlutterWorkflowModule {
    initWorkflowModal() {
        const modal = document.getElementById('workflowModal');
        if (!modal) return;

        const closeBtn = document.getElementById('closeWorkflowModalBtn');
        const cancelBtn = document.getElementById('cancelWorkflowModalBtn');
        const browseBtn = document.getElementById('browseWorkflowProjectBtn');
        const signingToggle = document.getElementById('workflowEnableSigning');
        const secretsBox = document.getElementById('workflowSecretsBox');
        const submitBtn = document.getElementById('generateWorkflowSubmitBtn');
        const layoutField = document.getElementById('workflowLayoutField');
        const androidTargetField = document.getElementById('workflowAndroidTargetField');
        const webFields = document.getElementById('workflowWebFields');
        const macosFields = document.getElementById('workflowMacosFields');
        const windowsSignFields = document.getElementById('workflowWindowsSignFields');
        const qualityFields = document.getElementById('workflowQualityFields');
        const preinstalledNdkToggle = document.getElementById('workflowUsePreinstalledNdk');
        const ndkVersionField = document.getElementById('workflowNdkVersionField');
        const preinstalledNdkInput = document.getElementById('workflowPreinstalledNdkVersion');
        const installAndroidToolsToggle = document.getElementById('workflowInstallAndroidTools');
        const androidToolsInstallFields = document.getElementById('workflowAndroidToolsInstallFields');
        const limitGradleMemoryToggle = document.getElementById('workflowLimitGradleMemory');
        const gradleMemoryFields = document.getElementById('workflowGradleMemoryFields');
        const troubleshootingBadge = document.getElementById('workflowTroubleshootingBadge');
        const flutterCacheToggle = document.getElementById('workflowFlutterCache');
        const publishToReleasesToggle = document.getElementById('workflowPublishToReleases');
        const releaseSettings = document.getElementById('workflowReleaseSettings');
        const releaseNameSource = document.getElementById('workflowReleaseNameSource');
        const releaseVersionSource = document.getElementById('workflowReleaseVersionSource');
        const releaseCustomNameField = document.getElementById('workflowReleaseCustomNameField');
        const releaseCustomVersionField = document.getElementById('workflowReleaseCustomVersionField');
        const releaseNameTemplateSelect = document.getElementById('workflowReleaseNameTemplate');
        const releaseTagTemplateSelect = document.getElementById('workflowReleaseTagTemplate');
        const artifactNameTemplateSelect = document.getElementById('workflowArtifactNameTemplate');
        const manualTriggerToggle = document.getElementById('workflowTriggerManual');
        const latestReleaseField = document.getElementById('workflowLatestReleaseField');
        const flutterVersionSelect = document.getElementById('workflowFlutterVersion');
        const flutterVersionCustomInput = document.getElementById('workflowFlutterVersionCustom');
        const javaVersionSelect = document.getElementById('workflowJavaVersion');
        const javaVersionCustomInput = document.getElementById('workflowJavaVersionCustom');
        const importField = document.getElementById('workflowImportField');
        const importBadge = document.getElementById('workflowImportBadge');
        const importPickerField = document.getElementById('workflowImportPickerField');
        const importFileSelect = document.getElementById('workflowImportFileSelect');
        const importReloadBtn = document.getElementById('workflowImportReloadBtn');
        const importStatus = document.getElementById('workflowImportStatus');
        const importWarnings = document.getElementById('workflowImportWarnings');
        const localToolchainField = document.getElementById('localToolchainField');
        const localFlutterValue = document.getElementById('localFlutterValue');
        const localFlutterChannelBtn = document.getElementById('localFlutterChannelBtn');
        const localFlutterVersionBtn = document.getElementById('localFlutterVersionBtn');
        const localJavaValue = document.getElementById('localJavaValue');
        const localJavaBtn = document.getElementById('localJavaBtn');
        const localToolchainNote = document.getElementById('localToolchainNote');
        const localToolchainRefreshBtn = document.getElementById('localToolchainRefreshBtn');

        const templateValue = (selectId, customInputId) => {
            const select = document.getElementById(selectId);
            const customInput = document.getElementById(customInputId);
            return select?.value === 'custom' ? customInput?.value?.trim() || '' : select?.value || '';
        };

        const slugify = value => value.toLowerCase()
            .replace(/[^a-z0-9._-]+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^[.-]+|[.-]+$/g, '');

        const renderReleaseTemplate = (template, values) => template.replace(/\{(\w+)\}/g, (match, key) => (
            Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
        ));

        const syncReleaseSettings = () => {
            const enabled = publishToReleasesToggle?.checked ?? false;
            const targetValue = document.querySelector('input[name="workflowBuildTarget"]:checked')?.value;
            const layoutValue = document.querySelector('input[name="workflowLayout"]:checked')?.value;
            const modeValue = document.querySelector('input[name="workflowBuildMode"]:checked')?.value || 'release';
            if (releaseSettings) releaseSettings.hidden = !enabled;
            if (latestReleaseField) {
                latestReleaseField.hidden = !(enabled && targetValue === 'both' && layoutValue === 'separate' && modeValue === 'release');
            }
            if (releaseCustomNameField) releaseCustomNameField.hidden = releaseNameSource?.value !== 'custom';
            if (releaseCustomVersionField) releaseCustomVersionField.hidden = releaseVersionSource?.value !== 'custom';

            const manualEnabled = manualTriggerToggle?.checked ?? false;
            [releaseNameSource, releaseVersionSource].forEach(select => {
                const option = select?.querySelector('option[value="manual"]');
                if (option) option.disabled = !manualEnabled;
                if (!manualEnabled && select?.value === 'manual') {
                    select.value = select === releaseNameSource ? 'repository' : 'pubspec';
                }
            });

            [
                [releaseNameTemplateSelect, 'workflowReleaseNameCustomTemplate'],
                [releaseTagTemplateSelect, 'workflowReleaseTagCustomTemplate'],
                [artifactNameTemplateSelect, 'workflowArtifactNameCustomTemplate']
            ].forEach(([select, inputId]) => {
                const input = document.getElementById(inputId);
                if (input) input.hidden = select?.value !== 'custom';
            });

            const projectPath = document.getElementById('workflowProjectPathInput')?.value?.trim() || 'my-app';
            const repositoryName = projectPath.split(/[\\/]/).filter(Boolean).at(-1) || 'my-app';
            const repositoryDisplay = repositoryName.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
            const customName = document.getElementById('workflowReleaseCustomName')?.value?.trim();
            const appName = releaseNameSource?.value === 'custom'
                ? customName || 'My App'
                : releaseNameSource?.value === 'manual' ? 'Manual App' : repositoryDisplay;
            const customVersion = document.getElementById('workflowReleaseCustomVersion')?.value?.trim();
            const version = releaseVersionSource?.value === 'run_number'
                ? '25'
                : releaseVersionSource?.value === 'custom' ? customVersion || '1.2.0' : '1.2.0';
            const target = targetValue === 'appbundle' ? 'aab' : targetValue === 'both' ? 'android' : 'apk';
            const latestTarget = document.querySelector('input[name="workflowLatestReleaseTarget"]:checked')?.value || 'apk';
            const previewTarget = targetValue === 'both' && layoutValue === 'separate' ? latestTarget : target;
            const mode = modeValue;
            const values = {
                app: appName,
                slug: slugify(appName),
                version,
                build: '15',
                fullVersion: `${version}+15`,
                run: '25',
                attempt: '1',
                target: previewTarget,
                mode,
                branch: document.getElementById('workflowBranchInput')?.value?.trim() || 'main'
            };
            const nameTemplate = templateValue('workflowReleaseNameTemplate', 'workflowReleaseNameCustomTemplate');
            const tagTemplate = templateValue('workflowReleaseTagTemplate', 'workflowReleaseTagCustomTemplate');
            const artifactTemplate = templateValue('workflowArtifactNameTemplate', 'workflowArtifactNameCustomTemplate');
            let tagPreview = renderReleaseTemplate(tagTemplate, values);
            if (!tagTemplate.includes('{run}')) tagPreview += '-build-25';
            if (!tagTemplate.includes('{attempt}')) tagPreview += '-attempt-1';
            if (targetValue === 'both' && layoutValue === 'separate' && !tagTemplate.includes('{target}')) tagPreview += `-${previewTarget}`;

            let releaseNamePreview = renderReleaseTemplate(nameTemplate, values);
            if (targetValue === 'both' && layoutValue === 'separate' && !nameTemplate.includes('{target}')) {
                releaseNamePreview += ` — ${previewTarget.toUpperCase()}`;
            }

            const namePreview = document.getElementById('workflowReleaseNamePreview');
            const tagPreviewElement = document.getElementById('workflowReleaseTagPreview');
            const artifactPreview = document.getElementById('workflowArtifactNamePreview');
            if (namePreview) namePreview.textContent = releaseNamePreview;
            if (tagPreviewElement) tagPreviewElement.textContent = slugify(tagPreview);
            if (artifactPreview) artifactPreview.textContent = slugify(renderReleaseTemplate(artifactTemplate, values));
        };

        const syncWorkflowLayoutVisibility = () => {
            const target = document.querySelector('input[name="workflowBuildTarget"]:checked')?.value;
            if (layoutField) layoutField.hidden = target !== 'both';
        };

        const currentPlatform = readWorkflowPlatform;

        const syncPlatformVisibility = () => {
            const platform = currentPlatform();
            const androidOnly = document.getElementById('workflowAndroidOnlyFields');
            if (androidOnly) androidOnly.hidden = platform !== 'android';
            if (androidTargetField) androidTargetField.hidden = platform !== 'android';
            if (webFields) webFields.hidden = platform !== 'web';
            if (macosFields) macosFields.hidden = platform !== 'macos';
            if (windowsSignFields) windowsSignFields.hidden = platform !== 'windows';
            if (qualityFields) qualityFields.hidden = platform !== 'quality';
            syncWorkflowLayoutVisibility();
            syncReleaseSettings();
        };

        /** Notarization needs a Developer ID signature, so it stays disabled without one. */
        const syncSigningVisibility = () => {
            const macosSign = document.getElementById('workflowMacosSign')?.checked ?? false;
            const macosNotarizeToggle = document.getElementById('workflowMacosNotarizeToggle');
            const macosNotarize = document.getElementById('workflowMacosNotarize');
            if (macosNotarizeToggle) macosNotarizeToggle.hidden = !macosSign;
            if (!macosSign && macosNotarize) macosNotarize.checked = false;

            const macosSecretsBox = document.getElementById('workflowMacosSecretsBox');
            if (macosSecretsBox) macosSecretsBox.hidden = !macosSign;
            const notarizeSecrets = document.getElementById('workflowMacosNotarizeSecrets');
            if (notarizeSecrets) notarizeSecrets.hidden = !(macosSign && (macosNotarize?.checked ?? false));

            const windowsSign = document.getElementById('workflowWindowsSign')?.checked ?? false;
            const windowsSecretsBox = document.getElementById('workflowWindowsSecretsBox');
            if (windowsSecretsBox) windowsSecretsBox.hidden = !windowsSign;
        };

        const resolveFlutterVersion = () => {
            const selected = flutterVersionSelect?.value || 'stable';
            return selected === 'custom'
                ? flutterVersionCustomInput?.value?.trim() || ''
                : selected;
        };

        const syncFlutterVersionVisibility = () => {
            if (flutterVersionCustomInput) flutterVersionCustomInput.hidden = flutterVersionSelect?.value !== 'custom';
        };
        if (flutterVersionSelect) {
            flutterVersionSelect.addEventListener('change', syncFlutterVersionVisibility);
        }
        syncFlutterVersionVisibility();

        const resolveJavaVersion = () => {
            const selected = javaVersionSelect?.value || '17';
            return selected === 'custom'
                ? javaVersionCustomInput?.value?.trim() || ''
                : selected;
        };

        const syncJavaVersionVisibility = () => {
            if (javaVersionCustomInput) javaVersionCustomInput.hidden = javaVersionSelect?.value !== 'custom';
        };
        if (javaVersionSelect) {
            javaVersionSelect.addEventListener('change', syncJavaVersionVisibility);
        }
        syncJavaVersionVisibility();

        const closeModal = () => {
            modal.hidden = true;
        };

        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

        document.querySelectorAll('input[name="workflowBuildTarget"]').forEach(input => {
            input.addEventListener('change', () => {
                syncWorkflowLayoutVisibility();
                syncReleaseSettings();
            });
        });
        document.querySelectorAll('input[name="workflowLayout"]').forEach(input => {
            input.addEventListener('change', syncReleaseSettings);
        });
        document.querySelectorAll('input[name="workflowPlatform"]').forEach(input => {
            input.addEventListener('change', syncPlatformVisibility);
        });
        ['workflowMacosSign', 'workflowMacosNotarize', 'workflowWindowsSign'].forEach(id => {
            document.getElementById(id)?.addEventListener('change', syncSigningVisibility);
        });
        syncSigningVisibility();
        syncWorkflowLayoutVisibility();

        const syncAndroidToolsState = () => {
            const usePreinstalledNdk = preinstalledNdkToggle?.checked ?? true;
            const installAndroidTools = installAndroidToolsToggle?.checked ?? false;
            if (ndkVersionField) ndkVersionField.hidden = !usePreinstalledNdk;
            if (preinstalledNdkInput) preinstalledNdkInput.disabled = !usePreinstalledNdk;
            if (androidToolsInstallFields) androidToolsInstallFields.hidden = !installAndroidTools;
            if (gradleMemoryFields) gradleMemoryFields.hidden = !(limitGradleMemoryToggle?.checked ?? false);

            const gradleCacheProvider = document.querySelector('input[name="workflowGradleCacheProvider"]:checked')?.value;
            const activeCount = Number(usePreinstalledNdk || installAndroidTools)
                + Number(limitGradleMemoryToggle?.checked ?? false)
                + Number(flutterCacheToggle?.checked ?? false)
                + Number(gradleCacheProvider !== 'none');
            if (troubleshootingBadge) troubleshootingBadge.textContent = `${activeCount} active`;
        };
        if (preinstalledNdkToggle) {
            preinstalledNdkToggle.addEventListener('change', () => {
                if (preinstalledNdkToggle.checked && installAndroidToolsToggle) {
                    installAndroidToolsToggle.checked = false;
                }
                syncAndroidToolsState();
            });
        }
        if (installAndroidToolsToggle) {
            installAndroidToolsToggle.addEventListener('change', () => {
                if (installAndroidToolsToggle.checked && preinstalledNdkToggle) {
                    preinstalledNdkToggle.checked = false;
                }
                syncAndroidToolsState();
            });
        }
        if (limitGradleMemoryToggle) {
            limitGradleMemoryToggle.addEventListener('change', syncAndroidToolsState);
        }
        if (flutterCacheToggle) {
            flutterCacheToggle.addEventListener('change', syncAndroidToolsState);
        }
        document.querySelectorAll('input[name="workflowGradleCacheProvider"]').forEach(input => {
            input.addEventListener('change', syncAndroidToolsState);
        });
        syncAndroidToolsState();

        // --- Existing workflow import ------------------------------------

        const importState = { file: undefined };

        const setImportSource = parts => {
            if (!importStatus) return;
            importStatus.textContent = '';
            parts.forEach(part => {
                if (typeof part === 'string') {
                    importStatus.append(document.createTextNode(part));
                } else {
                    const code = document.createElement('code');
                    code.textContent = part.code;
                    importStatus.append(code);
                }
            });
        };

        const renderImportFiles = files => {
            if (!importFileSelect) return;
            importFileSelect.textContent = '';
            // Starts empty: the picker is for loading another file's settings on
            // demand, not a label for what is already loaded. The status line
            // below says which file the current values came from.
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.textContent = 'Choose a workflow file…';
            importFileSelect.append(placeholder);
            files.forEach(file => {
                const option = document.createElement('option');
                option.value = file.name;
                option.textContent = file.matched ? `${file.name} — Air Flutter` : file.name;
                importFileSelect.append(option);
            });
            importFileSelect.value = '';
            if (importPickerField) importPickerField.hidden = files.length < 2;
        };

        const setImportCheckbox = (element, value) => {
            if (element && value !== undefined) element.checked = Boolean(value);
        };

        const setImportNumber = (id, value) => {
            const element = document.getElementById(id);
            if (element && value !== undefined) element.value = String(value);
        };

        const setImportRadio = (name, value) => {
            if (!value) return;
            const input = document.querySelector(`input[name="${name}"][value="${value}"]`);
            if (input && !input.disabled) input.checked = true;
        };

        const setImportTemplate = (selectId, customInputId, value) => {
            if (!value) return;
            const select = document.getElementById(selectId);
            if (!select) return;
            const hasOption = Array.from(select.options).some(option => option.value === value);
            if (hasOption) {
                select.value = value;
            } else {
                select.value = 'custom';
                const customInput = document.getElementById(customInputId);
                if (customInput) customInput.value = value;
            }
        };

        const renderImport = result => {
            const resolved = result || {};
            const files = resolved.files || [];
            const file = resolved.file;
            importState.file = file;
            renderImportFiles(files);

            const status = resolved.status || 'empty';
            let state = 'empty';
            if (status === 'invalid') {
                state = 'unreadable';
                if (importBadge) importBadge.textContent = 'Unreadable';
                setImportSource(['Could not read ', { code: file || 'the workflow file' }, '. The form keeps its current values.']);
            } else if (status === 'imported') {
                state = resolved.matched ? 'loaded' : 'partial';
                if (importBadge) importBadge.textContent = resolved.matched ? 'Loaded' : 'Partial';
                setImportSource(resolved.matched
                    ? ['Settings loaded from ', { code: file }, '.']
                    : ['Loaded what could be recognized from ', { code: file }, ' — this file was not generated by Air Flutter.']);
            } else {
                if (importBadge) importBadge.textContent = 'Not found';
                setImportSource(['No workflow in .github/workflows yet — the form starts from defaults.']);
            }
            if (importField) importField.dataset.state = state;

            const warnings = resolved.warnings || [];
            if (importWarnings) {
                importWarnings.textContent = '';
                warnings.forEach(warning => {
                    const item = document.createElement('li');
                    item.textContent = warning;
                    importWarnings.append(item);
                });
                importWarnings.hidden = warnings.length === 0;
            }
        };

        const applyImport = result => {
            renderImport(result);
            const settings = result?.settings || {};

            const branchInput = document.getElementById('workflowBranchInput');
            if (branchInput && settings.branch) branchInput.value = settings.branch;
            setImportCheckbox(document.getElementById('workflowTriggerPush'), settings.triggerOnPush);
            setImportCheckbox(document.getElementById('workflowTriggerPr'), settings.triggerOnPr);
            setImportCheckbox(document.getElementById('workflowTriggerManual'), settings.triggerManual);
            setImportRadio('workflowBuildTarget', settings.buildTarget);
            setImportRadio('workflowBuildMode', settings.buildMode);
            setImportRadio('workflowPlatform', settings.platform);

            if (settings.flutterVersion && flutterVersionSelect) {
                if (['stable', 'beta', 'dev', 'master'].includes(settings.flutterVersion)) {
                    flutterVersionSelect.value = settings.flutterVersion;
                } else {
                    flutterVersionSelect.value = 'custom';
                    if (flutterVersionCustomInput) flutterVersionCustomInput.value = settings.flutterVersion;
                }
            }
            syncFlutterVersionVisibility();

            if (settings.javaVersion && javaVersionSelect) {
                if (['17', '21'].includes(settings.javaVersion)) {
                    javaVersionSelect.value = settings.javaVersion;
                } else {
                    javaVersionSelect.value = 'custom';
                    if (javaVersionCustomInput) javaVersionCustomInput.value = settings.javaVersion;
                }
            }
            syncJavaVersionVisibility();

            setImportCheckbox(preinstalledNdkToggle, settings.usePreinstalledNdk);
            setImportCheckbox(installAndroidToolsToggle, settings.installAndroidTools);
            if (settings.ndkVersion) {
                if (preinstalledNdkInput) preinstalledNdkInput.value = settings.ndkVersion;
                const installedNdkInput = document.getElementById('workflowInstalledNdkVersion');
                if (installedNdkInput) installedNdkInput.value = settings.ndkVersion;
            }
            const cmakeInput = document.getElementById('workflowCmakeVersion');
            if (cmakeInput && settings.cmakeVersion) cmakeInput.value = settings.cmakeVersion;

            setImportCheckbox(limitGradleMemoryToggle, settings.limitGradleMemory);
            setImportNumber('workflowGradleHeapMb', settings.gradleHeapMb);
            setImportNumber('workflowGradleMetaspaceMb', settings.gradleMetaspaceMb);
            setImportNumber('workflowGradleWorkers', settings.gradleWorkers);
            setImportCheckbox(document.getElementById('workflowDisableGradleParallel'), settings.disableGradleParallel);
            setImportCheckbox(document.getElementById('workflowDisableGradleDaemon'), settings.disableGradleDaemon);

            setImportCheckbox(flutterCacheToggle, settings.flutterCache);
            setImportRadio('workflowGradleCacheProvider', settings.gradleCacheProvider);

            setImportCheckbox(signingToggle, settings.enableSigning);
            if (signingToggle && secretsBox) secretsBox.hidden = !signingToggle.checked;

            setImportCheckbox(publishToReleasesToggle, settings.publishToReleases);
            if (releaseNameSource && settings.releaseNameSource) releaseNameSource.value = settings.releaseNameSource;
            if (releaseVersionSource && settings.releaseVersionSource) releaseVersionSource.value = settings.releaseVersionSource;
            const customNameInput = document.getElementById('workflowReleaseCustomName');
            if (customNameInput && settings.releaseCustomName) customNameInput.value = settings.releaseCustomName;
            const customVersionInput = document.getElementById('workflowReleaseCustomVersion');
            if (customVersionInput && settings.releaseCustomVersion) customVersionInput.value = settings.releaseCustomVersion;
            setImportTemplate('workflowReleaseNameTemplate', 'workflowReleaseNameCustomTemplate', settings.releaseNameTemplate);
            setImportTemplate('workflowReleaseTagTemplate', 'workflowReleaseTagCustomTemplate', settings.releaseTagTemplate);
            setImportTemplate('workflowArtifactNameTemplate', 'workflowArtifactNameCustomTemplate', settings.artifactNameTemplate);
            setImportRadio('workflowLatestReleaseTarget', settings.latestReleaseTarget);
            setImportNumber('workflowRetentionDays', settings.retentionDays);
            setImportNumber('workflowTimeoutMinutes', settings.timeoutMinutes);

            setImportCheckbox(document.getElementById('workflowWebWasm'), settings.webWasm);
            setImportCheckbox(document.getElementById('workflowWebSelfHostEngine'), settings.webSelfHostEngine);
            setImportCheckbox(document.getElementById('workflowWebSourceMaps'), settings.webSourceMaps);
            const webBaseHrefInput = document.getElementById('workflowWebBaseHref');
            if (webBaseHrefInput && settings.webBaseHref) webBaseHrefInput.value = settings.webBaseHref;
            setImportRadio('workflowWebDeployTarget', settings.webDeployTarget);
            setImportRadio('workflowDesktopPackageFormat', settings.desktopPackageFormat);
            setImportRadio('workflowWindowsPackageFormat', settings.windowsPackageFormat);
            setImportCheckbox(document.getElementById('workflowWindowsSign'), settings.windowsSign);
            setImportCheckbox(document.getElementById('workflowMacosSign'), settings.macosSign);
            setImportCheckbox(document.getElementById('workflowMacosNotarize'), settings.macosNotarize);
            setImportCheckbox(document.getElementById('workflowQualityEnforceFormat'), settings.qualityEnforceFormat);
            setImportCheckbox(document.getElementById('workflowQualityFatalInfos'), settings.qualityFatalInfos);
            setImportCheckbox(document.getElementById('workflowQualityFatalWarnings'), settings.qualityFatalWarnings);
            setImportCheckbox(document.getElementById('workflowQualityUploadCoverage'), settings.qualityUploadCoverage);

            syncPlatformVisibility();
            syncSigningVisibility();
            syncWorkflowLayoutVisibility();
            syncAndroidToolsState();
            syncReleaseSettings();
        };

        this._renderWorkflowImport = renderImport;
        this._applyWorkflowImport = applyImport;

        if (importFileSelect) {
            importFileSelect.addEventListener('change', () => {
                const chosen = importFileSelect.value;
                if (!chosen) {
                    // Clearing means "nothing is being imported". The form keeps the
                    // values it already has and says so, rather than silently
                    // pretending the file was unloaded.
                    importState.file = null;
                    if (importBadge) importBadge.textContent = 'None selected';
                    if (importField) importField.dataset.state = 'idle';
                    if (importStatus) {
                        importStatus.textContent = 'No workflow selected. The form keeps the values it has; generation still targets the file name it derives (or the one typed above).';
                    }
                    if (importWarnings) {
                        importWarnings.textContent = '';
                        importWarnings.hidden = true;
                    }
                    return;
                }
                this.requestWorkflowImport(chosen);
            });
        }
        if (importReloadBtn) {
            importReloadBtn.addEventListener('click', () => {
                const chosen = importFileSelect?.value;
                if (!chosen) {
                    if (importStatus) {
                        importStatus.textContent = 'Pick a workflow file first, then reload its settings.';
                    }
                    return;
                }
                this.requestWorkflowImport(chosen);
            });
        }
        document.getElementById('workflowProjectPathInput')?.addEventListener('change', () => {
            this.requestWorkflowImport();
            this.requestLocalToolchain(false);
        });

        // --- Local machine toolchain -------------------------------------

        let localToolchain = null;

        const flutterSelection = () => {
            const selected = flutterVersionSelect?.value || 'stable';
            return selected === 'custom'
                ? { channel: null, version: flutterVersionCustomInput?.value?.trim() || null }
                : { channel: selected, version: null };
        };

        const setLocalValue = (element, text, isMissing) => {
            if (!element) return;
            element.textContent = text;
            element.classList.toggle('is-missing', Boolean(isMissing));
        };

        const renderLocalToolchain = result => {
            localToolchain = result || null;

            // Nothing detected yet: stay in the "checking" state rather than claiming
            // the toolchain is missing (a re-render can happen while detection runs).
            if (!localToolchain) {
                setLocalValue(localFlutterValue, 'Checking…', false);
                setLocalValue(localJavaValue, 'Checking…', false);
                [localFlutterChannelBtn, localFlutterVersionBtn, localJavaBtn].forEach(button => {
                    if (button) button.hidden = true;
                });
                if (localToolchainNote) {
                    localToolchainNote.hidden = true;
                    localToolchainNote.textContent = '';
                }
                return;
            }

            const flutter = result?.flutter || {};
            const java = result?.java || {};

            const flutterTags = [];
            if (flutter.channel) flutterTags.push(flutter.channel);
            if (flutter.source === 'fvm') flutterTags.push('FVM');
            else if (flutter.source === 'configured') flutterTags.push('via setting');
            const flutterKnown = Boolean(flutter.version || flutter.channel);
            setLocalValue(
                localFlutterValue,
                flutterKnown
                    ? `${flutter.version || `channel ${flutter.channel}`}${flutterTags.length ? ` (${flutterTags.join(', ')})` : ''}`
                    : 'not found',
                !flutterKnown
            );

            const javaSourceLabels = {
                'flutter-config': 'via Flutter config',
                'flutter-doctor': 'via Flutter',
                'java-home': 'via JAVA_HOME',
                'android-studio': 'via Android Studio',
                'path': 'via PATH'
            };
            const javaKnown = Boolean(java.version);
            setLocalValue(
                localJavaValue,
                javaKnown ? `${java.version}${java.source ? ` (${javaSourceLabels[java.source] || java.source})` : ''}` : 'not found',
                !javaKnown
            );

            if (localFlutterChannelBtn) {
                localFlutterChannelBtn.hidden = !flutter.channel;
                if (flutter.channel) {
                    localFlutterChannelBtn.dataset.value = flutter.channel;
                    localFlutterChannelBtn.textContent = `Use ${flutter.channel}`;
                    localFlutterChannelBtn.disabled = flutterSelection().channel === flutter.channel;
                }
            }
            if (localFlutterVersionBtn) {
                localFlutterVersionBtn.hidden = !flutter.version;
                if (flutter.version) {
                    localFlutterVersionBtn.dataset.value = flutter.version;
                    localFlutterVersionBtn.textContent = `Use ${flutter.version}`;
                    localFlutterVersionBtn.disabled = flutterSelection().version === flutter.version;
                }
            }
            if (localJavaBtn) {
                localJavaBtn.hidden = !java.version;
                if (java.version) {
                    localJavaBtn.dataset.value = java.version;
                    localJavaBtn.textContent = `Use ${java.version}`;
                    localJavaBtn.disabled = resolveJavaVersion() === java.version;
                }
            }

            const notes = [];
            const selection = flutterSelection();
            if (selection.version && flutter.version && selection.version !== flutter.version) {
                notes.push(`CI pins Flutter ${selection.version}; this machine runs ${flutter.version}.`);
            } else if (selection.channel && flutter.channel && selection.channel !== flutter.channel) {
                notes.push(`CI tracks the ${selection.channel} channel; this machine runs ${flutter.channel}.`);
            }
            const javaSelection = resolveJavaVersion();
            if (javaSelection && java.version && javaSelection !== java.version) {
                notes.push(`CI uses JDK ${javaSelection}; this machine runs ${java.version}.`);
            }
            if (localToolchainNote) {
                localToolchainNote.textContent = notes.join(' ');
                localToolchainNote.hidden = notes.length === 0;
            }
        };

        this._renderLocalToolchain = renderLocalToolchain;

        if (localFlutterChannelBtn) {
            localFlutterChannelBtn.addEventListener('click', () => {
                if (!flutterVersionSelect) return;
                flutterVersionSelect.value = localFlutterChannelBtn.dataset.value || 'stable';
                syncFlutterVersionVisibility();
                renderLocalToolchain(localToolchain);
            });
        }
        if (localFlutterVersionBtn) {
            localFlutterVersionBtn.addEventListener('click', () => {
                if (!flutterVersionSelect) return;
                flutterVersionSelect.value = 'custom';
                if (flutterVersionCustomInput) flutterVersionCustomInput.value = localFlutterVersionBtn.dataset.value || '';
                syncFlutterVersionVisibility();
                renderLocalToolchain(localToolchain);
            });
        }
        if (localJavaBtn) {
            localJavaBtn.addEventListener('click', () => {
                if (!javaVersionSelect) return;
                const value = localJavaBtn.dataset.value || '';
                if (value === '17' || value === '21') {
                    javaVersionSelect.value = value;
                } else {
                    javaVersionSelect.value = 'custom';
                    if (javaVersionCustomInput) javaVersionCustomInput.value = value;
                }
                syncJavaVersionVisibility();
                renderLocalToolchain(localToolchain);
            });
        }
        if (localToolchainRefreshBtn) {
            localToolchainRefreshBtn.addEventListener('click', () => {
                renderLocalToolchain(null);
                this.requestLocalToolchain(true);
            });
        }
        [flutterVersionSelect, javaVersionSelect, flutterVersionCustomInput, javaVersionCustomInput]
            .filter(Boolean)
            .forEach(element => {
                element.addEventListener(element.tagName === 'SELECT' ? 'change' : 'input', () => renderLocalToolchain(localToolchain));
            });

        [publishToReleasesToggle, releaseNameSource, releaseVersionSource, manualTriggerToggle,
            releaseNameTemplateSelect, releaseTagTemplateSelect, artifactNameTemplateSelect]
            .filter(Boolean)
            .forEach(input => input.addEventListener('change', syncReleaseSettings));
        document.querySelectorAll('input[name="workflowBuildMode"]').forEach(input => input.addEventListener('change', syncReleaseSettings));
        document.querySelectorAll('input[name="workflowLatestReleaseTarget"]').forEach(input => input.addEventListener('change', syncReleaseSettings));
        [
            'workflowProjectPathInput', 'workflowBranchInput', 'workflowReleaseCustomName', 'workflowReleaseCustomVersion',
            'workflowReleaseNameCustomTemplate', 'workflowReleaseTagCustomTemplate', 'workflowArtifactNameCustomTemplate'
        ].forEach(id => document.getElementById(id)?.addEventListener('input', syncReleaseSettings));
        syncReleaseSettings();
        syncPlatformVisibility();

        if (browseBtn) {
            browseBtn.addEventListener('click', () => {
                this.sendMessage('selectWorkflowProject', {});
            });
        }

        if (signingToggle && secretsBox) {
            signingToggle.addEventListener('change', () => {
                secretsBox.hidden = !signingToggle.checked;
            });
        }

        // Mirrors WorkflowGenerator.normalizeWorkflowFileName so an invalid name is
        // refused in the panel before anything is sent. The host validates again.
        const workflowFileNameError = raw => {
            const value = (raw || '').trim();
            if (!value) return '';
            if (/[\\/]/.test(value)) return 'A workflow file name cannot contain a path separator. It is always written inside .github/workflows/.';
            if (value === '.' || value === '..' || value.startsWith('.')) return 'A workflow file name cannot start with a dot.';
            if (/^[A-Za-z]:/.test(value)) return 'A workflow file name cannot be an absolute path.';
            if (/[\u0000-\u001f<>:"|?*]/.test(value)) return 'That character is not allowed in a file name.';
            const bare = value.replace(/\.ya?ml$/i, '');
            if (!bare) return 'Add a name before the .yml extension.';
            if (bare.includes('.')) return 'Use a plain name such as build_release.yml; only the .yml extension is allowed.';
            return '';
        };
        const fileNameInput = document.getElementById('workflowFileNameInput');
        const fileNameError = document.getElementById('workflowFileNameError');
        const showFileNameError = message => {
            if (!fileNameError) return;
            fileNameError.textContent = message;
            fileNameError.hidden = !message;
        };
        if (fileNameInput) {
            fileNameInput.addEventListener('input', () => showFileNameError(workflowFileNameError(fileNameInput.value)));
        }

        const branchInput = document.getElementById('workflowBranchInput');
        const branchError = document.getElementById('workflowBranchError');
        const showBranchError = message => {
            if (!branchError) return;
            branchError.textContent = message;
            branchError.hidden = !message;
        };
        if (branchInput) {
            branchInput.addEventListener('input', () => showBranchError(workflowBranchError(branchInput.value)));
        }

        if (submitBtn) {
            submitBtn.addEventListener('click', () => {
                const projectPath = document.getElementById('workflowProjectPathInput')?.value?.trim();
                const branch = document.getElementById('workflowBranchInput')?.value?.trim() || 'main';
                const triggerOnPush = document.getElementById('workflowTriggerPush')?.checked ?? true;
                const triggerOnPr = document.getElementById('workflowTriggerPr')?.checked ?? false;
                const triggerManual = document.getElementById('workflowTriggerManual')?.checked ?? true;

                const targetRadio = document.querySelector('input[name="workflowBuildTarget"]:checked');
                const buildTarget = targetRadio ? targetRadio.value : 'universal_apk';
                const layoutRadio = document.querySelector('input[name="workflowLayout"]:checked');
                const workflowLayout = buildTarget === 'both' && layoutRadio ? layoutRadio.value : 'single';
                const platform = currentPlatform();
                const isAndroid = platform === 'android';

                const modeRadio = document.querySelector('input[name="workflowBuildMode"]:checked');
                const buildMode = modeRadio ? modeRadio.value : 'release';
                const usePreinstalledNdk = document.getElementById('workflowUsePreinstalledNdk')?.checked ?? true;
                const installAndroidTools = document.getElementById('workflowInstallAndroidTools')?.checked ?? false;
                const preinstalledNdkVersion = document.getElementById('workflowPreinstalledNdkVersion')?.value?.trim();
                const installedNdkVersion = document.getElementById('workflowInstalledNdkVersion')?.value?.trim();
                const ndkVersion = installAndroidTools
                    ? installedNdkVersion || '28.2.13676358'
                    : preinstalledNdkVersion || '27.3.13750724';
                const cmakeVersion = document.getElementById('workflowCmakeVersion')?.value?.trim() || '3.22.1';
                const limitGradleMemory = document.getElementById('workflowLimitGradleMemory')?.checked ?? false;
                const gradleHeapMb = Number(document.getElementById('workflowGradleHeapMb')?.value ?? 2048);
                const gradleMetaspaceMb = Number(document.getElementById('workflowGradleMetaspaceMb')?.value ?? 512);
                const gradleWorkers = Number(document.getElementById('workflowGradleWorkers')?.value ?? 2);
                const disableGradleParallel = document.getElementById('workflowDisableGradleParallel')?.checked ?? true;
                const disableGradleDaemon = document.getElementById('workflowDisableGradleDaemon')?.checked ?? true;
                const flutterCache = document.getElementById('workflowFlutterCache')?.checked ?? true;
                const gradleCacheProvider = document.querySelector('input[name="workflowGradleCacheProvider"]:checked')?.value || 'setup-gradle';

                const enableSigning = document.getElementById('workflowEnableSigning')?.checked ?? false;
                const publishToReleases = document.getElementById('workflowPublishToReleases')?.checked ?? false;
                const releaseNameSourceValue = releaseNameSource?.value || 'repository';
                const releaseCustomName = document.getElementById('workflowReleaseCustomName')?.value?.trim() || '';
                const releaseVersionSourceValue = releaseVersionSource?.value || 'pubspec';
                const releaseCustomVersion = document.getElementById('workflowReleaseCustomVersion')?.value?.trim() || '';
                const releaseNameTemplate = templateValue('workflowReleaseNameTemplate', 'workflowReleaseNameCustomTemplate');
                const releaseTagTemplate = templateValue('workflowReleaseTagTemplate', 'workflowReleaseTagCustomTemplate');
                const artifactNameTemplate = templateValue('workflowArtifactNameTemplate', 'workflowArtifactNameCustomTemplate');
                const latestReleaseTarget = document.querySelector('input[name="workflowLatestReleaseTarget"]:checked')?.value || 'apk';
                const retentionDays = Number(document.getElementById('workflowRetentionDays')?.value ?? 14);
                const timeoutMinutes = Number(document.getElementById('workflowTimeoutMinutes')?.value ?? 60);
                const flutterVersion = resolveFlutterVersion();
                const javaVersion = resolveJavaVersion();

                if (!projectPath) {
                    this.showToast('Please select a valid project path', 'error');
                    return;
                }

                const branchProblem = workflowBranchError(branch);
                if (branchProblem) {
                    showBranchError(branchProblem);
                    this.showToast(branchProblem, 'error');
                    return;
                }
                showBranchError('');

                if (!flutterVersion) {
                    this.showToast('Enter a Flutter release version or choose a channel', 'error');
                    return;
                }
                if (!/^[0-9A-Za-z][0-9A-Za-z._+-]*$/.test(flutterVersion)) {
                    this.showToast('Flutter version may only contain letters, numbers, dots, dashes, and plus signs', 'error');
                    return;
                }
                if (!javaVersion || !/^\d+$/.test(javaVersion)) {
                    if (isAndroid) {
                        this.showToast('Java version must be a whole number such as 17 or 21', 'error');
                        return;
                    }
                }

                if (publishToReleases && !isAndroid) {
                    this.showToast('Publishing to GitHub Releases is only available for Android targets', 'error');
                    return;
                }

                if (publishToReleases && releaseNameSourceValue === 'custom' && !releaseCustomName) {
                    this.showToast('Enter a custom app name for the release', 'error');
                    return;
                }
                if (publishToReleases && releaseVersionSourceValue === 'custom' && !releaseCustomVersion) {
                    this.showToast('Enter a fixed release version', 'error');
                    return;
                }
                const allowedVariables = new Set(['app', 'slug', 'version', 'build', 'fullVersion', 'run', 'attempt', 'target', 'mode', 'branch']);
                for (const [label, template] of [['Release name', releaseNameTemplate], ['Tag', releaseTagTemplate], ['Artifact name', artifactNameTemplate]]) {
                    const variables = [...template.matchAll(/\{([^{}]+)\}/g)].map(match => match[1]);
                    if (publishToReleases && (!template || variables.some(variable => !allowedVariables.has(variable)))) {
                        this.showToast(`${label} template is empty or contains an unknown variable`, 'error');
                        return;
                    }
                }

                if (!Number.isInteger(retentionDays) || retentionDays < 1) {
                    this.showToast('Artifact retention must be a positive integer', 'error');
                    return;
                }

                if (!Number.isInteger(timeoutMinutes) || timeoutMinutes < 1 || timeoutMinutes > 360) {
                    this.showToast('Job timeout must be an integer between 1 and 360 minutes', 'error');
                    return;
                }

                if (limitGradleMemory && (!Number.isInteger(gradleHeapMb) || gradleHeapMb < 512 || gradleHeapMb > 6144)) {
                    this.showToast('Gradle heap must be an integer from 512 to 6144 MB', 'error');
                    return;
                }
                if (limitGradleMemory && (!Number.isInteger(gradleMetaspaceMb) || gradleMetaspaceMb < 256 || gradleMetaspaceMb > 2048)) {
                    this.showToast('Gradle Metaspace must be an integer from 256 to 2048 MB', 'error');
                    return;
                }
                if (limitGradleMemory && (!Number.isInteger(gradleWorkers) || gradleWorkers < 1 || gradleWorkers > 4)) {
                    this.showToast('Gradle workers must be an integer from 1 to 4', 'error');
                    return;
                }

                submitBtn.disabled = true;
                submitBtn.innerHTML = '<i class="fas fa-rotate fa-spin"></i> Generating…';

                const webWasm = document.getElementById('workflowWebWasm')?.checked ?? false;
                const webSelfHostEngine = document.getElementById('workflowWebSelfHostEngine')?.checked ?? false;
                const webSourceMaps = document.getElementById('workflowWebSourceMaps')?.checked ?? false;
                const webBaseHref = document.getElementById('workflowWebBaseHref')?.value?.trim() || '';
                const webDeployTarget = document.querySelector('input[name="workflowWebDeployTarget"]:checked')?.value || 'artifact';
                const desktopPackageFormat = document.querySelector('input[name="workflowDesktopPackageFormat"]:checked')?.value || 'zip';
                const windowsPackageFormat = document.querySelector('input[name="workflowWindowsPackageFormat"]:checked')?.value || 'zip';
                const windowsSign = document.getElementById('workflowWindowsSign')?.checked ?? false;
                const macosSign = document.getElementById('workflowMacosSign')?.checked ?? false;
                const macosNotarize = document.getElementById('workflowMacosNotarize')?.checked ?? false;
                const qualityEnforceFormat = document.getElementById('workflowQualityEnforceFormat')?.checked ?? true;
                const qualityFatalInfos = document.getElementById('workflowQualityFatalInfos')?.checked ?? true;
                const qualityFatalWarnings = document.getElementById('workflowQualityFatalWarnings')?.checked ?? true;
                const qualityUploadCoverage = document.getElementById('workflowQualityUploadCoverage')?.checked ?? false;

                const rawFileName = document.getElementById('workflowFileNameInput')?.value?.trim() || '';
                const fileNameProblem = workflowFileNameError(rawFileName);
                if (fileNameProblem) {
                    showFileNameError(fileNameProblem);
                    document.getElementById('workflowFileNameInput')?.focus();
                    return;
                }
                showFileNameError('');

                // One place decides what this target sends; see workflowOptionsForPlatform.
                this.sendMessage('generateWorkflow', workflowOptionsForPlatform(platform, {
                    projectPath,
                    branch,
                    workflowFileName: rawFileName || undefined,
                    triggerOnPush,
                    triggerOnPr,
                    triggerManual,
                    platform,
                    buildMode,
                    limitGradleMemory,
                    gradleHeapMb,
                    gradleMetaspaceMb,
                    gradleWorkers,
                    disableGradleParallel,
                    disableGradleDaemon,
                    flutterCache,
                    gradleCacheProvider,
                    enableCache: gradleCacheProvider !== 'none',
                    retentionDays,
                    timeoutMinutes,
                    flutterVersion,
                    javaVersion,
                    // Android
                    buildTarget,
                    workflowLayout,
                    usePreinstalledNdk,
                    installAndroidTools,
                    ndkVersion,
                    cmakeVersion,
                    enableSigning,
                    publishToReleases,
                    releaseNameSource: releaseNameSourceValue,
                    releaseCustomName,
                    releaseVersionSource: releaseVersionSourceValue,
                    releaseCustomVersion,
                    releaseNameTemplate,
                    releaseTagTemplate,
                    artifactNameTemplate,
                    latestReleaseTarget,
                    // Web
                    webWasm,
                    webSelfHostEngine,
                    webSourceMaps,
                    webBaseHref,
                    webDeployTarget,
                    // Windows
                    windowsPackageFormat,
                    windowsSign,
                    // macOS
                    desktopPackageFormat,
                    macosSign,
                    macosNotarize,
                    // Quality gate
                    qualityEnforceFormat,
                    qualityFatalInfos,
                    qualityFatalWarnings,
                    qualityUploadCoverage
                }));
            });
        }
    }

    openWorkflowModal(defaultPath) {
        const modal = document.getElementById('workflowModal');
        if (modal) {
            modal.hidden = false;
            const input = document.getElementById('workflowProjectPathInput');
            if (input && defaultPath) {
                input.value = defaultPath;
                input.dispatchEvent(new Event('input', { bubbles: true }));
            } else if (!input?.value) {
                this.sendMessage('getWorkflowInitialPath', {});
            }
            this.requestWorkflowImport();
            this.requestLocalToolchain(false);
            const submitBtn = document.getElementById('generateWorkflowSubmitBtn');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Workflow';
            }
        }
    }

    /** Asks the extension host for the settings already stored in the project's workflow files. */
    requestWorkflowImport(fileName) {
        const projectPath = document.getElementById('workflowProjectPathInput')?.value?.trim();
        if (!projectPath) {
            if (typeof this._renderWorkflowImport === 'function') {
                this._renderWorkflowImport({ status: 'empty', files: [], matched: false, settings: {}, warnings: [] });
            }
            return;
        }
        const buildTarget = document.querySelector('input[name="workflowBuildTarget"]:checked')?.value || 'universal_apk';
        const platform = readWorkflowPlatform();
        this.sendMessage('importWorkflowSettings', { projectPath, buildTarget, platform, fileName });
    }

    /** Applies an imported workflow to the form. Falls back to a no-op before the modal is initialized. */
    applyWorkflowImport(result) {
        if (typeof this._applyWorkflowImport === 'function') {
            this._applyWorkflowImport(result);
        }
    }

    /** Asks the extension host which Flutter and JDK versions this machine has installed. */
    requestLocalToolchain(force) {
        const projectPath = document.getElementById('workflowProjectPathInput')?.value?.trim();
        this.sendMessage('detectLocalToolchain', { projectPath, force: Boolean(force) });
    }

    /** Renders the local versions. Falls back to a no-op before the modal is initialized. */
    applyLocalToolchain(result) {
        if (typeof this._renderLocalToolchain === 'function') {
            this._renderLocalToolchain(result);
        }
    }

    // --- Flavors Modal -----------------------------------------------------

};
