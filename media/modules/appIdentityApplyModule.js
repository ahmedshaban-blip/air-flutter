// App Identity Studio — the plan and apply half of the modal.
//
// Split out of appIdentityModule.js on 2026-12-13, unchanged. A second mixin on the same webview
// class, so every method keeps its name and its `this.` call sites.
(function () {
    window.AirFlutterAppIdentityApplyModule = class AirFlutterAppIdentityApplyModule {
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
                displayName,
                platformOverrides: this.collectPlatformOverrides ? this.collectPlatformOverrides() : undefined,
                variants: (() => {
                const out = [];
                document.querySelectorAll('#appIdentityVariantList .app-identity-variant').forEach(row => {
                    const idInput = row.querySelector('input[data-field="appId"]');
                    const nameInput = row.querySelector('input[data-field="displayName"]');
                    const appId = (idInput?.value || '').trim();
                    const displayName = (nameInput?.value || '').trim();
                    if (!appId && !displayName) return;
                    out.push({ platform: row.dataset.platform, name: row.dataset.variant, appId: appId || undefined, displayName: displayName || undefined });
                });
                return out;
            })()
            });
        }

        renderPlan(edits) {
            const container = document.getElementById('appIdentityPlanList');
            const count = document.getElementById('appIdentityPlanCount');
            const summary = document.getElementById('appIdentityPlanSummary');
            if (!container) return;

            const changed = (edits || []).filter(e => !e.noop);
            if (count) count.textContent = String(changed.length);
            if (this.syncPlatformOverrides) this.syncPlatformOverrides(edits);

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
                list.querySelectorAll('.app-identity-chip').forEach(chip => {
                    const on = this.identitySelected.has(chip.dataset.platform);
                    chip.classList.toggle('is-selected', on);
                    chip.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
            }
            this.renderValidation();
            this.requestPlan();
        }

        applyIdentity() {            const appIdInput = document.getElementById('appIdentityAppIdInput');
            const nameInput = document.getElementById('appIdentityNameInput');
            const appId = (appIdInput?.value || '').trim() || undefined;
            const displayName = (nameInput?.value || '').trim() || undefined;

            const variants = (() => {
                const out = [];
                document.querySelectorAll('#appIdentityVariantList .app-identity-variant').forEach(row => {
                    const idInput = row.querySelector('input[data-field="appId"]');
                    const nameInput = row.querySelector('input[data-field="displayName"]');
                    const appId = (idInput?.value || '').trim();
                    const displayName = (nameInput?.value || '').trim();
                    if (!appId && !displayName) return;
                    out.push({ platform: row.dataset.platform, name: row.dataset.variant, appId: appId || undefined, displayName: displayName || undefined });
                });
                return out;
            })();
            if (!appId && !displayName && !variants.length) {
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

            const platformOverrides = this.collectPlatformOverrides();
            this.identityRequest = { appId, displayName, variants, platformOverrides };
            const renameAndroidSource = Boolean(document.getElementById('appIdentityRenameSource')?.checked);
            this.sendMessage('applyAppIdentity', {
                projectPath: document.getElementById('appIdentityProjectPathInput')?.value?.trim(),
                platforms: Array.from(this.identitySelected),
                appId,
                displayName,
                platformOverrides,
                variants,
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
            // An id-only apply is a real change, and the toast has to say what it
            // did not touch instead of reporting a bare success.
            const request = this.identityRequest || {};
            const touchedId = Boolean(request.appId) || (request.variants || []).some(v => v.appId);
            const touchedName = Boolean(request.displayName) || (request.variants || []).some(v => v.displayName);
            const what = touchedId && touchedName ? 'id and display name' : touchedId ? 'application id only' : 'display name';
            const movedText = moved ? ` (${moved} source folder${moved === 1 ? '' : 's'} moved)` : '';
            const nameText = touchedName ? '' : '. Display name left unchanged.';
            this.showToast(`Identity updated: ${what}${movedText}${nameText}`, 'success');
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
    };
})();
