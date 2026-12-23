// App Identity Studio — change the application id and display name across all
// platforms from one modal.
//
// The modal reads a snapshot from the host (current app id / name per
// platform), previews the exact before → after edits as the user types, and
// applies the rename. Every disk change happens in the extension host; this
// module only renders and posts intent.
(function () {
    const PLATFORM_ORDER = ['android', 'ios', 'macos', 'windows', 'linux', 'web'];
    const PLATFORM_LABELS = {
        android: 'Android',
        ios: 'iOS',
        macos: 'macOS',
        windows: 'Windows',
        linux: 'Linux',
        web: 'Web'
    };

    window.AirFlutterAppIdentityModule = class AirFlutterAppIdentityModule {
        initAppIdentityModal() {
            const modal = document.getElementById('appIdentityModal');
            if (!modal) return;

            this.identityPlatforms = [];
            this.identitySelected = new Set();
            this.identitySnapshot = null;

            const close = () => { modal.hidden = true; };
            this.bindClick('closeAppIdentityModalBtn', close);
            this.bindClick('cancelAppIdentityModalBtn', close);

            this.bindClick('browseAppIdentityProjectBtn', () => {
                this.sendMessage('selectAppIdentityProject', {});
            });

            const projectInput = document.getElementById('appIdentityProjectPathInput');
            if (projectInput) {
                projectInput.addEventListener('change', () => {
                    this.sendMessage('detectAppIdentity', { projectPath: projectInput.value.trim() });
                });
            }

            // Live preview: every keystroke re-plans against the host so the
            // ribbon and chips reflect exactly what will be written.
            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            if (appIdInput) {
                appIdInput.addEventListener('input', () => {
                    this.renderValidation();
                    this.requestPlan();
                });
            }
            if (nameInput) {
                nameInput.addEventListener('input', () => {
                    this.renderValidation();
                    this.requestPlan();
                });
            }

            this.bindClick('appIdentitySelectAllBtn', () => this.setAllSelected(true));
            this.bindClick('appIdentitySelectNoneBtn', () => this.setAllSelected(false));

            this.bindClick('applyAppIdentityBtn', () => this.applyIdentity());
            // The installer block only exists while Windows is selected, so its
            // two buttons are handled by delegation rather than bound by id.
            const installerModal = document.getElementById('appIdentityModal');
            if (installerModal && !installerModal.dataset.installerBound) {
                installerModal.dataset.installerBound = 'true';
                installerModal.addEventListener('click', event => {
                    const target = event.target instanceof Element ? event.target : null;
                    if (target && target.closest('#buildWindowsInstallerBtn')) {
                        this.buildWindowsInstaller();
                        return;
                    }
                    if (target && target.closest('#openInstallerFolderBtn') && this.installerPath) {
                        this.sendMessage('openInstallerFolder', { path: this.installerPath });
                    }
                });
            }
        }

        openAppIdentityModal(defaultPath) {
            const modal = document.getElementById('appIdentityModal');
            if (!modal) return;
            modal.hidden = false;

            const input = document.getElementById('appIdentityProjectPathInput');
            if (input && defaultPath) input.value = defaultPath;

            // Seed the inputs from the first detected identity so the user sees
            // the current values immediately, not empty boxes.
            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            if (appIdInput) appIdInput.value = '';
            if (nameInput) nameInput.value = '';

            const list = document.getElementById('appIdentityPlatformList');
            if (list) {
                list.innerHTML = '<div class="af-loading-container"><span class="af-spinner af-spinner-lg"></span><span>Reading app identity across platforms…</span></div>';
            }
            this.renderRibbon([], []);
            this.renderPlan([]);

            const path = input?.value?.trim() || defaultPath;
            this.sendMessage('detectAppIdentity', { projectPath: path });
        }

        renderSnapshot(snapshot) {
            if (!snapshot) return;
            this.identitySnapshot = snapshot;

            const pathInput = document.getElementById('appIdentityProjectPathInput');
            if (pathInput && snapshot.projectPath && !pathInput.value) pathInput.value = snapshot.projectPath;

            const platforms = Array.isArray(snapshot.platforms) ? snapshot.platforms : [];
            this.identityPlatforms = platforms;

            // Default selection: every available platform except web (web has
            // no real bundle id, so it is opt-in for the name only).
            this.identitySelected = new Set(
                platforms.filter(p => p.available && p.platform !== 'web').map(p => p.platform)
            );

            // Seed the fields with the most common current values.
            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            if (appIdInput && !appIdInput.dataset.dirty && snapshot.appIds && snapshot.appIds.length) {
                appIdInput.placeholder = `current: ${snapshot.appIds[0]}`;
            }
            if (nameInput && !nameInput.dataset.dirty && snapshot.displayNames && snapshot.displayNames.length) {
                nameInput.placeholder = `current: ${snapshot.displayNames[0]}`;
            }

            this.renderRibbon(snapshot.appIds || [], snapshot.displayNames || []);
            this.renderPlatformList(platforms);
            this.renderValidation();
            this.requestPlan();
        }

        /** The "Identity Ribbon": the current identifiers, large, in mono. */
        renderRibbon(appIds, names) {
            const idRow = document.getElementById('appIdentityRibbonId');
            const nameRow = document.getElementById('appIdentityRibbonName');
            if (idRow) {
                idRow.textContent = appIds.length ? appIds.join('   ·   ') : 'No bundle identifier found';
                idRow.dataset.state = appIds.length ? 'found' : 'empty';
            }
            if (nameRow) {
                nameRow.textContent = names.length ? names.join('   ·   ') : 'No display name found';
                nameRow.dataset.state = names.length ? 'found' : 'empty';
            }
        }

        renderPlatformList(platforms) {
            const list = document.getElementById('appIdentityPlatformList');
            if (!list) return;

            if (!platforms.length) {
                list.innerHTML = '<p class="app-identity-empty">Select a Flutter project to see its platform identities.</p>';
                return;
            }

            const ordered = PLATFORM_ORDER
                .map(key => platforms.find(p => p.platform === key))
                .filter(Boolean);

            list.innerHTML = ordered.map(p => this.platformChip(p)).join('');

            this.renderInstallerSlot();

            list.querySelectorAll('.app-identity-chip').forEach(chip => {
                const platform = chip.dataset.platform;
                chip.addEventListener('click', () => {
                    if (chip.dataset.available !== 'true') return;
                    if (this.identitySelected.has(platform)) this.identitySelected.delete(platform);
                    else this.identitySelected.add(platform);
                    chip.classList.toggle('is-selected', this.identitySelected.has(platform));
                    chip.setAttribute('aria-pressed', this.identitySelected.has(platform) ? 'true' : 'false');
                    this.renderValidation();
                    this.renderInstallerSlot();
                    this.requestPlan();
                });
            });
        }

        platformChip(p) {
            const selected = this.identitySelected.has(p.platform);
            const label = PLATFORM_LABELS[p.platform] || p.platform;
            const idText = p.currentAppId ? this.escapeHtml(p.currentAppId) : '<span class="app-identity-none">no id</span>';
            const nameText = p.currentDisplayName ? this.escapeHtml(p.currentDisplayName) : '<span class="app-identity-none">no name</span>';
            const unavailable = p.available ? '' : ' is-unavailable';
            const ns = p.currentNamespace
                ? `<span class="app-identity-chip-ns">namespace ${this.escapeHtml(p.currentNamespace)}</span>`
                : '';
            return `
                <button type="button" class="app-identity-chip${selected ? ' is-selected' : ''}${unavailable}"
                        data-platform="${p.platform}" data-available="${p.available ? 'true' : 'false'}"
                        aria-pressed="${selected ? 'true' : 'false'}" ${p.available ? '' : 'disabled'}>
                    <span class="app-identity-chip-head">
                        <span class="app-identity-chip-name">${label}</span>
                        ${p.available ? '' : '<span class="app-identity-chip-off">not in project</span>'}
                    </span>
                    <span class="app-identity-chip-values">
                        <span class="app-identity-chip-id mono">${idText}</span>
                        ${ns}
                        <span class="app-identity-chip-display">${nameText}</span>
                    </span>
                    ${p.notes ? `<span class="app-identity-chip-note">${this.escapeHtml(p.notes)}</span>` : ''}
                </button>`;
        }

        /** Inline validation for the two inputs, driven by the host ruleset. */
        renderValidation() {
            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            const hint = document.getElementById('appIdentityValidation');

            const appId = (appIdInput?.value || '').trim();
            const name = (nameInput?.value || '').trim();

            const messages = [];
            let invalid = false;

            if (appId) {
                const problem = this.describeBundleId(appId);
                if (problem) { messages.push(problem); invalid = true; }
            }            if (name) {
                const nameProblem = this.describeName(name);
                if (nameProblem) { messages.push(nameProblem); invalid = true; }
            }

            if (appIdInput) appIdInput.classList.toggle('is-invalid', Boolean(appId && this.describeBundleId(appId)));
            if (nameInput) nameInput.classList.toggle('is-invalid', Boolean(name && this.describeName(name)));

            if (hint) {
                hint.textContent = messages.join(' ');
                hint.hidden = messages.length === 0;
                hint.dataset.state = invalid ? 'error' : 'ok';
            }

            const applyBtn = document.getElementById('applyAppIdentityBtn');
            if (applyBtn) {
                const hasChange = Boolean(appId || name);
                applyBtn.disabled = invalid || !hasChange;
            }
        }

        describeBundleId(value) {
            if (!value) return undefined;
            if (value.length > 255) return 'Identifiers are limited to 255 characters.';
            if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(value)) {
                return 'Use a reverse-DNS identifier such as com.example.app.';
            }
            // iOS and macOS follow Apple's stricter UTI rule: no underscores.
            const needsApple = this.identitySelected.has('ios') || this.identitySelected.has('macos');
            if (needsApple && !/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(value)) {
                return 'For iOS and macOS, use only letters, digits, hyphens and dots (no underscore).';
            }
            return undefined;
        }

        describeName(value) {
            if (!value) return undefined;
            if (value.length > 120) return 'Display name is too long (120 characters max).';
            return undefined;
        }

        requestPlan() {
            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            appIdInput && (appIdInput.dataset.dirty = appIdInput.value ? 'true' : '');
            nameInput && (nameInput.dataset.dirty = nameInput.value ? 'true' : '');

            const appId = (appIdInput?.value || '').trim() || undefined;
            const displayName = (nameInput?.value || '').trim() || undefined;
            this.sendMessage('planAppIdentity', {
                projectPath: document.getElementById('appIdentityProjectPathInput')?.value?.trim(),
                platforms: Array.from(this.identitySelected),
                appId,
                displayName
            });
        }

        renderPlan(edits) {
            const container = document.getElementById('appIdentityPlanList');
            const count = document.getElementById('appIdentityPlanCount');
            const summary = document.getElementById('appIdentityPlanSummary');
            if (!container) return;

            const changed = (edits || []).filter(e => !e.noop);
            if (count) count.textContent = String(changed.length);

            if (summary) {
                if (!changed.length) {
                    summary.textContent = 'Nothing to change yet';
                    summary.dataset.state = 'empty';
                } else {
                    const platforms = new Set(changed.map(e => e.platform));
                    summary.textContent = `${changed.length} file${changed.length === 1 ? '' : 's'} across ${platforms.size} platform${platforms.size === 1 ? '' : 's'}`;
                    summary.dataset.state = 'ready';
                }
            }

            if (!changed.length) {
                container.innerHTML = '<p class="app-identity-empty">Enter a new app id or display name to see the exact files that will change.</p>';
                return;
            }

            container.innerHTML = changed.map(edit => `
                <div class="app-identity-edit" data-kind="${edit.kind}">
                    <span class="app-identity-edit-kind">${edit.kind === 'appId' ? 'id' : 'name'}</span>
                    <span class="app-identity-edit-file mono">${this.escapeHtml(edit.relativePath)}</span>
                    <span class="app-identity-edit-values">
                        <span class="app-identity-before">${this.escapeHtml(edit.before || '—')}</span>
                        <span class="app-identity-arrow" aria-hidden="true">→</span>
                        <span class="app-identity-after">${this.escapeHtml(edit.after)}</span>
                    </span>
                </div>`).join('');
        }

        setAllSelected(selected) {
            this.identitySelected = new Set(
                selected ? this.identityPlatforms.filter(p => p.available).map(p => p.platform) : []
            );
            const list = document.getElementById('appIdentityPlatformList');
            if (list) {
                this.renderInstallerSlot();

            list.querySelectorAll('.app-identity-chip').forEach(chip => {
                    const on = this.identitySelected.has(chip.dataset.platform);
                    chip.classList.toggle('is-selected', on);
                    chip.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
            }
            this.renderValidation();
            this.requestPlan();
        }

        /**
         * The installer block exists only while Windows is selected: not
         * disabled, not hidden - absent, so the panel never offers to build an
         * installer for a platform the user has switched off.
         */
        renderInstallerSlot() {
            const slot = document.getElementById('appIdentityInstallerSlot');
            if (!slot) return;
            if (!this.identitySelected || !this.identitySelected.has('windows')) {
                slot.innerHTML = '';
                return;
            }
            if (slot.querySelector('#buildWindowsInstallerBtn')) return;
            slot.innerHTML = `
                <div class="app-identity-installer" id="appIdentityInstaller">
                    <div class="app-identity-installer-head">
                        <span class="app-identity-plan-title">Windows installer</span>
                        <button class="btn btn-quiet" id="buildWindowsInstallerBtn" type="button">
                            <i class="fab fa-windows"></i> Build Windows installer
                        </button>
                    </div>
                    <p class="app-identity-empty" id="appIdentityInstallerStatus">Builds the release, then wraps it in a setup.exe named after the display name.</p>
                    <ul class="app-identity-installer-steps" id="appIdentityInstallerSteps"></ul>
                    <div class="app-identity-installer-result" id="appIdentityInstallerResult" hidden>
                        <code id="appIdentityInstallerPath"></code>
                        <button class="btn btn-quiet" id="openInstallerFolderBtn" type="button">Open folder</button>
                    </div>
                </div>`;
            // A toggle must not lose what the last build reported.
            (this.installerSteps || []).forEach(step => this.renderInstallerProgress(step, true));
            if (this.installerResult) this.renderInstallerResult(this.installerResult, true);
        }

        /** Runs the Windows build and the Inno Setup step, one click, nothing implicit. */
        buildWindowsInstaller() {
            const input = document.getElementById('appIdentityProjectPathInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            const projectPath = (input?.value || '').trim();
            const displayName = (nameInput?.value || '').trim();
            if (!projectPath) {
                this.renderInstallerResult({ ok: false, errors: ['Choose the project folder first.'], steps: [] });
                return;
            }
            this.installerPath = '';
            this.installerSteps = [];
            this.installerResult = undefined;
            const result = document.getElementById('appIdentityInstallerResult');
            if (result) result.hidden = true;
            const steps = document.getElementById('appIdentityInstallerSteps');
            if (steps) steps.innerHTML = '';
            this.setInstallerStatus('Building… this runs flutter build windows --release, then Inno Setup.', 'busy');
            const button = document.getElementById('buildWindowsInstallerBtn');
            if (button) button.disabled = true;
            this.sendMessage('buildWindowsInstaller', { projectPath, displayName: displayName || undefined });
        }

        setInstallerStatus(message, state) {
            const status = document.getElementById('appIdentityInstallerStatus');
            if (!status) return;
            status.textContent = message;
            if (state) status.setAttribute('data-state', state);
            else status.removeAttribute('data-state');
        }

        renderInstallerProgress(step, replay = false) {
            if (!step) return;
            if (!replay) {
                this.installerSteps = this.installerSteps || [];
                this.installerSteps.push(step);
            }
            const list = document.getElementById('appIdentityInstallerSteps');
            if (!list) return;
            const icon = step.status === 'ok' ? '✓' : step.status === 'added' ? '+' : step.status === 'warn' ? '!' : '✕';
            const item = document.createElement('li');
            item.className = `app-identity-installer-step is-${step.status}`;
            item.textContent = `${icon} ${step.label}: ${step.detail}`;
            list.appendChild(item);
        }

        renderInstallerResult(result, replay = false) {
            if (!replay) this.installerResult = result;
            const button = document.getElementById('buildWindowsInstallerBtn');
            if (button) button.disabled = false;
            const box = document.getElementById('appIdentityInstallerResult');
            const pathLine = document.getElementById('appIdentityInstallerPath');
            const data = result || {};
            if (data.ok && data.installerPath) {
                this.installerPath = data.installerPath;
                this.setInstallerStatus('Installer built.', 'done');
                if (box) box.hidden = false;
                if (pathLine) {
                    pathLine.textContent = data.installerPath;
                    pathLine.title = data.installerPath;
                }
                return;
            }
            this.installerPath = '';
            if (box) box.hidden = true;
            const reason = (data.errors && data.errors[0]) || 'The installer was not built.';
            this.setInstallerStatus(reason, 'error');
        }

        applyIdentity() {            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            const appId = (appIdInput?.value || '').trim() || undefined;
            const displayName = (nameInput?.value || '').trim() || undefined;

            if (!appId && !displayName) {
                this.showToast('Enter a new app id or display name first', 'error');
                return;
            }
            if (this.identitySelected.size === 0) {
                this.showToast('Select at least one platform', 'error');
                return;
            }

            const applyBtn = document.getElementById('applyAppIdentityBtn');
            if (applyBtn) {
                applyBtn.disabled = true;
                applyBtn.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Applying…';
            }

            const renameAndroidSource = Boolean(document.getElementById('appIdentityRenameSource')?.checked);
            this.sendMessage('applyAppIdentity', {
                projectPath: document.getElementById('appIdentityProjectPathInput')?.value?.trim(),
                platforms: Array.from(this.identitySelected),
                appId,
                displayName,
                renameAndroidSource
            });
        }

        renderApplied(result) {
            const applyBtn = document.getElementById('applyAppIdentityBtn');
            if (applyBtn) {
                applyBtn.disabled = false;
                applyBtn.innerHTML = '<i class="fas fa-check"></i> Apply identity';
            }
            if (result && result.errors && result.errors.length) {
                this.showToast(result.errors[0], 'error');
                return;
            }
            const moved = result && result.renamedPaths ? result.renamedPaths.length : 0;
            this.showToast(`Identity updated${moved ? ` (${moved} source folder${moved === 1 ? '' : 's'} moved)` : ''}`, 'success');
            // Clear the fields so the next plan reflects the fresh state.
            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            if (appIdInput) { appIdInput.value = ''; appIdInput.dataset.dirty = ''; }
            if (nameInput) { nameInput.value = ''; nameInput.dataset.dirty = ''; }
        }

        renderEditsError(message) {
            const applyBtn = document.getElementById('applyAppIdentityBtn');
            if (applyBtn) {
                applyBtn.disabled = false;
                applyBtn.innerHTML = '<i class="fas fa-check"></i> Apply identity';
            }
            const hint = document.getElementById('appIdentityValidation');
            if (hint) {
                hint.textContent = message || 'Could not read the project.';
                hint.hidden = false;
                hint.dataset.state = 'error';
            }
        }

        bindClick(id, handler) {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', handler);
        }
    };
})();
