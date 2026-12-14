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

            this.renderRibbon(snapshot.appIds || [], snapshot.displayNames || [], platforms);
            this.renderPlatformList(platforms);
            this.renderValidation();
            this.requestPlan();
        }

        /**
         * The "Identity Ribbon": the current identifiers, large, in mono.
         *
         * A bare list of values joined by a middot said nothing about which
         * platform each one belonged to, so a project whose Android id and iOS
         * bundle id differ read as two values with no owner. Every value now
         * carries the platforms it belongs to, and platforms that share a value
         * are named once instead of repeating it.
         */
        renderRibbon(appIds, names, platforms) {
            const idRow = document.getElementById('appIdentityRibbonId');
            const nameRow = document.getElementById('appIdentityRibbonName');
            this.renderRibbonRow(idRow, platforms, 'currentAppId', appIds, 'No bundle identifier found');
            this.renderRibbonRow(nameRow, platforms, 'currentDisplayName', names, 'No display name found');
        }

        /** value -> [platform labels], in the order the platforms are listed. */
        groupPlatformValues(platforms, field) {
            const groups = new Map();
            (platforms || []).forEach(p => {
                const value = String(p[field] || '').trim();
                if (!value) return;
                const label = PLATFORM_LABELS[p.platform] || p.platform;
                if (!groups.has(value)) groups.set(value, []);
                groups.get(value).push(label);
            });
            return groups;
        }

        renderRibbonRow(row, platforms, field, fallbackValues, emptyText) {
            if (!row) return;
            let groups = this.groupPlatformValues(platforms, field);
            if (!groups.size) {
                // Older snapshots can arrive without per-platform rows: fall back
                // to the bare values rather than claiming there is nothing.
                (fallbackValues || []).forEach(value => {
                    const text = String(value || '').trim();
                    if (!text) return;
                    if (!groups.has(text)) groups.set(text, []);
                });
            }
            if (!groups.size) {
                row.textContent = emptyText;
                row.dataset.state = 'empty';
                return;
            }
            row.dataset.state = 'found';
            const total = Array.from(groups.values()).reduce((n, labels) => n + labels.length, 0);
            if (groups.size === 1) {
                const [value, labels] = Array.from(groups.entries())[0];
                row.innerHTML = `<span class="app-identity-ribbon-plat">${this.escapeHtml(labels.length === total && total > 1 ? 'all platforms' : labels.join(', ') || 'this platform')}</span>`
                    + `<span class="app-identity-ribbon-sep">·</span><span>${this.escapeHtml(value)}</span>`;
                return;
            }
            row.innerHTML = Array.from(groups.entries()).map(([value, labels]) =>
                `<span class="app-identity-ribbon-item">`
                + `<span class="app-identity-ribbon-plat">${this.escapeHtml(labels.join(', '))}</span>`
                + `<span class="app-identity-ribbon-sep">·</span><span>${this.escapeHtml(value)}</span>`
                + `</span>`
            ).join('');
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

            list.querySelectorAll('.app-identity-chip').forEach(chip => {
                const platform = chip.dataset.platform;
                chip.addEventListener('click', () => {
                    if (chip.dataset.available !== 'true') return;
                    if (this.identitySelected.has(platform)) this.identitySelected.delete(platform);
                    else this.identitySelected.add(platform);
                    chip.classList.toggle('is-selected', this.identitySelected.has(platform));
                    chip.setAttribute('aria-pressed', this.identitySelected.has(platform) ? 'true' : 'false');
                    this.renderValidation();
                    this.renderVariantList();
                    this.requestPlan();
                });
            });

            this.renderVariantList();
            this.renderPlatformOverrides();
        }

        /**
         * One row per selected platform, for a value that should differ from the
         * shared pair. Empty means "use the shared value", and the placeholder
         * shows the value that will actually be written for that platform.
         */
        renderPlatformOverrides() {
            const list = document.getElementById('appIdentityPlatformList');
            if (!list || !list.parentElement) return;
            let box = document.getElementById('appIdentityPlatformOverrides');
            if (!box) {
                box = document.createElement('div');
                box.id = 'appIdentityPlatformOverrides';
                box.className = 'app-identity-platform-overrides';
                list.parentElement.insertBefore(box, list.nextSibling);
            }
            const sharedId = (document.getElementById('appIdentityAppIdInput')?.value || '').trim();
            const sharedName = (document.getElementById('appIdentityNameInput')?.value || '').trim();
            const selected = (this.identityPlatforms || []).filter(p => this.identitySelected.has(p.platform));
            if (!selected.length) {
                box.innerHTML = '';
                return;
            }
            const previous = this.collectPlatformOverrides();
            box.innerHTML = `
                <div class="app-identity-overrides-head">
                    <span>Per platform (optional)</span>
                    <span class="app-identity-overrides-hint">Empty uses the shared value</span>
                </div>` + selected.map(p => {
                const label = PLATFORM_LABELS[p.platform] || p.platform;
                const kept = previous[p.platform] || {};
                return `
                    <div class="app-identity-override" data-platform="${p.platform}">
                        <span class="app-identity-override-name">${label}</span>
<label class="app-identity-field">
                            <span class="app-identity-field-label">Application ID</span>
                            <input type="text" class="mono" data-field="appId" spellcheck="false" autocomplete="off"
                                   value="${this.escapeHtml(kept.appId || '')}"
                                   placeholder="${this.escapeHtml(sharedId || p.currentAppId || 'shared app id')}"
                                   aria-label="${label} application id" />
                        </label>
                        <label class="app-identity-field">
                            <span class="app-identity-field-label">Display name</span>
                            <input type="text" data-field="displayName" spellcheck="false" autocomplete="off"
                                   value="${this.escapeHtml(kept.displayName || '')}"
                                   placeholder="${this.escapeHtml(sharedName || p.currentDisplayName || 'shared display name')}"
                                   aria-label="${label} display name" />
                        </label>
                    </div>`;
            }).join('');
            box.querySelectorAll('input').forEach(input => {
                input.addEventListener('input', () => {
                    this.renderValidation();
                    this.requestPlan();
                });
            });
        }

        /** The per-platform values the user actually typed. */
        collectPlatformOverrides() {
            const out = {};
            document.querySelectorAll('#appIdentityPlatformOverrides .app-identity-override').forEach(row => {
                const platform = row.dataset.platform;
                const appId = (row.querySelector('input[data-field="appId"]')?.value || '').trim();
                const displayName = (row.querySelector('input[data-field="displayName"]')?.value || '').trim();
                if (!appId && !displayName) return;
                out[platform] = { appId: appId || undefined, displayName: displayName || undefined };
            });
            return out;
        }

        /** Shows, per platform, the value the current plan will actually write. */
        syncPlatformOverrides(edits) {
            const box = document.getElementById('appIdentityPlatformOverrides');
            if (!box) return;
            const byPlatform = {};
            (edits || []).filter(e => !e.noop).forEach(edit => {
                byPlatform[edit.platform] = byPlatform[edit.platform] || {};
                if (edit.kind === 'appId') byPlatform[edit.platform].appId = edit.after;
                if (edit.kind === 'displayName' && !byPlatform[edit.platform].displayName) {
                    byPlatform[edit.platform].displayName = edit.after;
                }
            });
            box.querySelectorAll('.app-identity-override').forEach(row => {
                const eff = byPlatform[row.dataset.platform] || {};
                const idInput = row.querySelector('input[data-field="appId"]');
                const nameInput = row.querySelector('input[data-field="displayName"]');
                if (idInput && !idInput.value) idInput.placeholder = eff.appId || 'unchanged';
                if (nameInput && !nameInput.value) nameInput.placeholder = eff.displayName || 'unchanged';
            });
        }

        /**
         * One row per flavor (Android) or build configuration (iOS) on the
         * selected platforms. A row with both fields empty is not sent, so the
         * variants the user does not touch are left exactly as they are.
         */
        renderVariantList() {
            const list = document.getElementById('appIdentityVariantList');
            if (!list) return;
            const platforms = (this.identityPlatforms || []).filter(p => this.identitySelected.has(p.platform));
            const rows = [];
            platforms.forEach(p => {
                (p.variants || []).forEach(v => {
                    const label = p.platform === 'android' ? 'flavor' : 'configuration';
                    rows.push(`
                        <div class="app-identity-variant" data-platform="${p.platform}" data-variant="${this.escapeHtml(v.name)}">
                            <span class="app-identity-variant-name">
                                <span class="app-identity-variant-kind">${label}</span>
                                <span class="mono">${this.escapeHtml(v.name)}</span>
                                ${v.notes ? `<span class="app-identity-variant-note">${this.escapeHtml(v.notes)}</span>` : ''}
                            </span>
                            <label class="app-identity-field">
                                <span class="app-identity-field-label">Application ID</span>
                                <input type="text" class="mono" data-field="appId" spellcheck="false" autocomplete="off"
                                       placeholder="${this.escapeHtml(v.currentAppId || 'app id')}" aria-label="${this.escapeHtml(v.name)} application id" />
                            </label>
                            <label class="app-identity-field">
                                <span class="app-identity-field-label">Display name</span>
                                <input type="text" data-field="displayName" spellcheck="false" autocomplete="off"
                                       placeholder="${this.escapeHtml(v.currentDisplayName || 'display name')}" aria-label="${this.escapeHtml(v.name)} display name" />
                            </label>
                        </div>`);
                });
            });
            list.innerHTML = rows.length
                ? rows.join('')
                : '<p class="app-identity-variant-empty">This project has no Android flavors or iOS build configurations to target.</p>';
            list.querySelectorAll('input').forEach(input => {
                input.addEventListener('input', () => {
                    this.renderValidation();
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

            document.querySelectorAll('#appIdentityPlatformOverrides .app-identity-override').forEach(row => {
                const ownIdInput = row.querySelector('input[data-field="appId"]');
                const ownNameInput = row.querySelector('input[data-field="displayName"]');
                const ownId = (ownIdInput?.value || '').trim();
                const ownName = (ownNameInput?.value || '').trim();
                const label = PLATFORM_LABELS[row.dataset.platform] || row.dataset.platform;
                if (ownId) {
                    const problem = this.describeBundleId(ownId);
                    if (problem) { messages.push(`${label}: ${problem}`); invalid = true; }
                }
                if (ownName) {
                    const nameProblem = this.describeName(ownName);
                    if (nameProblem) { messages.push(`${label}: ${nameProblem}`); invalid = true; }
                }
                if (ownIdInput) ownIdInput.classList.toggle('is-invalid', Boolean(ownId && this.describeBundleId(ownId)));
                if (ownNameInput) ownNameInput.classList.toggle('is-invalid', Boolean(ownName && this.describeName(ownName)));
            });

            if (appIdInput) appIdInput.classList.toggle('is-invalid', Boolean(appId && this.describeBundleId(appId)));
            if (nameInput) nameInput.classList.toggle('is-invalid', Boolean(name && this.describeName(name)));

            if (hint) {
                hint.textContent = messages.join(' ');
                hint.hidden = messages.length === 0;
                hint.dataset.state = invalid ? 'error' : 'ok';
            }

            const applyBtn = document.getElementById('applyAppIdentityBtn');
            if (applyBtn) {
                // A per-flavor / per-configuration row is a change too.
                const hasVariantChange = Array.from(document.querySelectorAll('#appIdentityVariantList input'))
                    .some(input => (input.value || '').trim().length > 0);
                const hasChange = Boolean(appId || name || hasVariantChange);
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


        bindClick(id, handler) {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', handler);
        }
    };
})();
