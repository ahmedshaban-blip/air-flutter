window.AirFlutterStorageInspectorModule = class AirFlutterStorageInspectorModule {
    initStorageInspector() {
        const modal = document.getElementById('storageInspectorModal');
        if (!modal) return;

        const close = () => { modal.hidden = true; };
        document.getElementById('closeStorageModalBtn')?.addEventListener('click', close);

        // Mode toggling
        const modeRadios = modal.querySelectorAll('input[name="storageModuleMode"]');
        const presetsPanel = document.getElementById('storagePresetsPanel');
        modeRadios.forEach(radio => {
            radio.addEventListener('change', () => {
                if (presetsPanel) {
                    presetsPanel.hidden = radio.value !== 'presets';
                }
            });
        });

        // Inspect button
        document.getElementById('storageRefreshFilesBtn')?.addEventListener('click', () => {
            this.runStorageInspect();
        });

        // Edit Package ID button
        document.getElementById('storageEditPackageBtn')?.addEventListener('click', () => {
            const input = document.getElementById('storagePackageInput');
            const badge = document.getElementById('storagePkgBadge');
            if (input) {
                input.readOnly = false;
                input.focus();
                input.select();
            }
            if (badge) badge.hidden = true;
        });

        // Retry button
        document.getElementById('storageRetryBtn')?.addEventListener('click', () => {
            this.runStorageInspect();
        });

        // New key in SharedPreferences
        document.getElementById('storagePrefAddKeyBtn')?.addEventListener('click', () => {
            void this.promptNewPreference();
        });

        // Query run button for SQLite
        document.getElementById('storageQueryRunBtn')?.addEventListener('click', () => {
            const table = document.getElementById('storageTableSelect')?.value;
            const pkg = document.getElementById('storagePackageInput')?.value?.trim();
            const dbName = this.activeStorageFile?.name;
            if (pkg && dbName && table) {
                this.sendMessage('storageInspectorQueryTable', {
                    packageId: pkg,
                    dbName,
                    query: `SELECT * FROM ${table} LIMIT 50`
                });
            }
        });

        // Table change in SQLite
        document.getElementById('storageTableSelect')?.addEventListener('change', (e) => {
            const table = e.target.value;
            const pkg = document.getElementById('storagePackageInput')?.value?.trim();
            const dbName = this.activeStorageFile?.name;
            if (pkg && dbName && table) {
                this.sendMessage('storageInspectorQueryTable', {
                    packageId: pkg,
                    dbName,
                    query: `SELECT * FROM ${table} LIMIT 50`
                });
            }
        });

        // Search/filter in SharedPreferences
        document.getElementById('storagePrefFilter')?.addEventListener('input', (e) => {
            const filter = e.target.value.toLowerCase();
            const rows = document.querySelectorAll('#storagePrefsTableBody tr');
            rows.forEach(tr => {
                const key = tr.querySelector('.pref-key')?.textContent?.toLowerCase() || '';
                tr.hidden = filter && !key.includes(filter);
            });
        });
    }

    openStorageInspectorModal(dataOrPkg) {
        const modal = document.getElementById('storageInspectorModal');
        if (!modal) return;
        modal.hidden = false;

        let packageId = typeof dataOrPkg === 'object' ? dataOrPkg?.packageId : dataOrPkg;
        let isAuto = typeof dataOrPkg === 'object' ? Boolean(dataOrPkg?.isAutoDetected) : false;

        if (!packageId && this.appStatePackage) {
            packageId = this.appStatePackage;
            isAuto = true;
        }

        const pkgInput = document.getElementById('storagePackageInput');
        const badge = document.getElementById('storagePkgBadge');

        if (pkgInput && packageId) {
            pkgInput.value = packageId;
            if (isAuto) {
                pkgInput.readOnly = true;
                if (badge) badge.hidden = false;
            } else {
                pkgInput.readOnly = false;
                if (badge) badge.hidden = true;
            }
            this.runStorageInspect();
        } else if (pkgInput) {
            pkgInput.readOnly = false;
            if (badge) badge.hidden = true;
        }

        // Only ask the host for the package id when the modal was opened with no
        // argument at all. An explicit empty id is answered here, not bounced
        // back: the host would reopen the modal and the two would loop.
        if (dataOrPkg === undefined) {
            this.sendMessage('openStorageInspectorModal', { packageId: '' });
        }
    }

    runStorageInspect() {
        const pkgInput = document.getElementById('storagePackageInput');
        const pkg = pkgInput?.value?.trim();
        if (!pkg) {
            this.showToast('Please enter or select a package ID.', 'error');
            return;
        }

        const mode = document.querySelector('input[name="storageModuleMode"]:checked')?.value || 'auto';
        const selectedPresets = [];
        if (mode === 'presets') {
            document.querySelectorAll('#storagePresetsGrid input[type="checkbox"]:checked').forEach(cb => {
                selectedPresets.push(cb.value);
            });
        }

        this.setStorageUiState('loading', 'Scanning package storage container…');

        this.sendMessage('storageInspectorListFiles', {
            packageId: pkg,
            mode,
            selectedPresets
        });
    }

    setStorageUiState(state, message) {
        const initial = document.getElementById('storageInitialView');
        const loading = document.getElementById('storageLoadingView');
        const error = document.getElementById('storageErrorView');
        const content = document.getElementById('storageContentView');

        if (initial) initial.hidden = state !== 'initial';
        if (loading) loading.hidden = state !== 'loading';
        if (error) error.hidden = state !== 'error';
        if (content) content.hidden = state !== 'success';

        if (state === 'loading' && message) {
            const msgEl = document.getElementById('storageLoadingMessage');
            if (msgEl) msgEl.textContent = message;
        }
    }

    handleStorageInspectorState(data) {
        if (data.status === 'loading') {
            this.setStorageUiState('loading', data.message);
        } else if (data.status === 'error') {
            this.setStorageUiState('error');
            const errEl = document.getElementById('storageErrorMessage');
            if (errEl) errEl.textContent = data.error || 'Failed to inspect package';
        } else if (data.status === 'success') {
            this.setStorageUiState('success');
            this.renderStorageFiles(data.result?.files || []);
        }
    }

    renderStorageFiles(files) {
        const listEl = document.getElementById('storageFilesList');
        const countEl = document.getElementById('storageFileCount');
        if (!listEl) return;
        listEl.innerHTML = '';
        if (countEl) countEl.textContent = String(files.length);

        if (files.length === 0) {
            listEl.innerHTML = '<p class="storage-empty-list">No files found matching criteria.</p>';
            return;
        }

        files.forEach(file => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'storage-file-item';
            const icon = file.category === 'shared_prefs' ? 'fa-file-code'
                : file.category === 'sqlite' ? 'fa-database'
                : 'fa-file';

            // A file name comes from the device, so it is written as text: a
            // prefs file named like markup must never run as markup here.
            const iconEl = document.createElement('i');
            iconEl.className = `fas ${icon}`;
            const info = document.createElement('div');
            info.className = 'storage-file-info';
            const nameEl = document.createElement('strong');
            nameEl.textContent = file.name;
            const metaEl = document.createElement('small');
            metaEl.textContent = `${file.relativePath} (${(file.sizeBytes / 1024).toFixed(1)} KB)`;
            info.appendChild(nameEl);
            info.appendChild(metaEl);
            btn.appendChild(iconEl);
            btn.appendChild(info);
            btn.addEventListener('click', () => {
                listEl.querySelectorAll('.storage-file-item').forEach(b => b.classList.remove('is-active'));
                btn.classList.add('is-active');
                this.selectStorageFile(file);
            });
            listEl.appendChild(btn);
        });
    }

    selectStorageFile(file) {
        this.activeStorageFile = file;
        const titleEl = document.getElementById('storageSelectedFileTitle');
        const badgeEl = document.getElementById('storageFileTypeBadge');
        if (titleEl) titleEl.textContent = file.name;
        if (badgeEl) badgeEl.textContent = file.category;

        const emptyDetail = document.getElementById('storageEmptyDetail');
        const prefsEditor = document.getElementById('storagePrefsEditor');
        const sqliteEditor = document.getElementById('storageSqliteEditor');

        if (emptyDetail) emptyDetail.hidden = true;

        const pkg = document.getElementById('storagePackageInput')?.value?.trim();
        if (file.category === 'shared_prefs') {
            if (prefsEditor) prefsEditor.hidden = false;
            if (sqliteEditor) sqliteEditor.hidden = true;
            this.sendMessage('storageInspectorReadPrefs', {
                packageId: pkg,
                fileName: file.name
            });
        } else if (file.category === 'sqlite') {
            if (prefsEditor) prefsEditor.hidden = true;
            if (sqliteEditor) sqliteEditor.hidden = false;
            this.sendMessage('storageInspectorListTables', {
                packageId: pkg,
                dbName: file.name
            });
        } else {
            if (prefsEditor) prefsEditor.hidden = true;
            if (sqliteEditor) sqliteEditor.hidden = true;
            if (emptyDetail) {
                emptyDetail.hidden = false;
                emptyDetail.querySelector('p').textContent = 'Binary/Raw format file preview is not supported.';
            }
        }
    }

    handleStorageSharedPrefsLoaded(items) {
        const tbody = document.getElementById('storagePrefsTableBody');
        if (!tbody) return;
        tbody.innerHTML = '';

        if (!items || items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="storage-empty-table">No preferences recorded.</td></tr>';
            return;
        }

        items.forEach(item => {
            const tr = document.createElement('tr');

            const keyTd = document.createElement('td');
            keyTd.className = 'pref-key';
            const keyCode = document.createElement('code');
            keyCode.textContent = item.key;
            keyTd.appendChild(keyCode);

            const typeTd = document.createElement('td');
            const typeSpan = document.createElement('span');
            typeSpan.className = 'pref-type';
            typeSpan.textContent = item.type;
            typeTd.appendChild(typeSpan);

            const valTd = document.createElement('td');
            valTd.className = 'pref-val';
            const valCode = document.createElement('code');
            valCode.textContent = item.value;
            valTd.appendChild(valCode);

            const actionsTd = document.createElement('td');
            actionsTd.className = 'pref-actions';
            const editBtn = document.createElement('button');
            editBtn.className = 'btn btn-quiet btn-xs pref-edit-btn';
            editBtn.type = 'button';
            editBtn.setAttribute('aria-label', `Edit preference ${item.key}`);
            editBtn.title = 'Edit value';
            editBtn.innerHTML = '<i class="fas fa-pen" aria-hidden="true"></i>';
            const delBtn = document.createElement('button');
            delBtn.className = 'btn btn-danger btn-xs pref-del-btn';
            delBtn.type = 'button';
            delBtn.setAttribute('aria-label', `Delete preference ${item.key}`);
            delBtn.title = 'Delete key';
            delBtn.innerHTML = '<i class="fas fa-trash" aria-hidden="true"></i>';
            actionsTd.appendChild(editBtn);
            actionsTd.appendChild(delBtn);

            tr.appendChild(keyTd);
            tr.appendChild(typeTd);
            tr.appendChild(valTd);
            tr.appendChild(actionsTd);

            editBtn.addEventListener('click', () => {
                void this.editPreference(item);
            });

            delBtn.addEventListener('click', () => {
                void this.deletePreference(item);
            });

            tbody.appendChild(tr);
        });
    }

    async editPreference(item) {
        const newVal = await this.showStorageDialog({
            title: `Edit "${item.key}"`,
            label: 'Value',
            value: item.value ?? '',
            confirmLabel: 'Save value'
        });
        if (newVal === null || newVal === item.value) return;
        const pkg = document.getElementById('storagePackageInput')?.value?.trim();
        this.sendMessage('storageInspectorSavePref', {
            packageId: pkg,
            fileName: this.activeStorageFile.name,
            key: item.key,
            value: newVal,
            type: item.type
        });
    }

    async deletePreference(item) {
        const confirmed = await this.confirmStorageDialog({
            title: 'Delete key',
            message: `Delete "${item.key}"? This cannot be undone.`,
            confirmLabel: 'Delete key'
        });
        if (!confirmed) return;
        const pkg = document.getElementById('storagePackageInput')?.value?.trim();
        this.sendMessage('storageInspectorDeletePref', {
            packageId: pkg,
            fileName: this.activeStorageFile.name,
            key: item.key
        });
    }

    async promptNewPreference() {
        const key = await this.showStorageDialog({
            title: 'New preference',
            label: 'Key',
            confirmLabel: 'Next'
        });
        if (!key) return;
        const val = await this.showStorageDialog({
            title: `Value for "${key}"`,
            label: 'Value',
            confirmLabel: 'Next'
        });
        if (val === null) return;
        const type = await this.showStorageDialog({
            title: `Type for "${key}"`,
            label: 'Type (string, int, long, float, boolean)',
            value: 'string',
            confirmLabel: 'Save'
        });
        if (!type) return;

        const pkg = document.getElementById('storagePackageInput')?.value?.trim();
        const fileName = this.activeStorageFile?.name;
        if (pkg && fileName) {
            this.sendMessage('storageInspectorSavePref', {
                packageId: pkg,
                fileName,
                key,
                value: val,
                type
            });
        }
    }

    showStorageDialog({ title, label, value = '', confirmLabel = 'OK' }) {
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'asset-modal-overlay';
            overlay.innerHTML = `
                <div class="asset-modal-content" role="dialog" aria-modal="true">
                    <div class="asset-modal-head">
                        <h3>${this.escapeHtml(title)}</h3>
                    </div>
                    <div class="asset-modal-body">
                        <label class="asset-modal-label">${this.escapeHtml(label)}
                            <input type="text" class="storage-dialog-input" value="${this.escapeHtml(value)}" />
                        </label>
                    </div>
                    <div class="asset-modal-foot" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
                        <button class="btn btn-quiet" type="button" data-dialog-cancel>Cancel</button>
                        <button class="btn btn-primary" type="button" data-dialog-confirm>${this.escapeHtml(confirmLabel)}</button>
                    </div>
                </div>`;

            const input = overlay.querySelector('.storage-dialog-input');
            const cleanup = result => {
                overlay.remove();
                document.removeEventListener('keydown', onKeydown);
                resolve(result);
            };
            const onKeydown = event => {
                if (event.key === 'Escape') cleanup(null);
                if (event.key === 'Enter' && document.activeElement === input) cleanup(input.value);
            };

            overlay.querySelector('[data-dialog-cancel]')?.addEventListener('click', () => cleanup(null));
            overlay.querySelector('[data-dialog-confirm]')?.addEventListener('click', () => cleanup(input.value));
            document.addEventListener('keydown', onKeydown);
            document.body.appendChild(overlay);
            input?.focus();
            input?.select();
        });
    }

    confirmStorageDialog({ title, message, confirmLabel = 'Confirm' }) {
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'asset-modal-overlay';
            overlay.innerHTML = `
                <div class="asset-modal-content" role="dialog" aria-modal="true">
                    <div class="asset-modal-head">
                        <h3>${this.escapeHtml(title)}</h3>
                    </div>
                    <div class="asset-modal-body">
                        <p>${this.escapeHtml(message)}</p>
                    </div>
                    <div class="asset-modal-foot" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
                        <button class="btn btn-quiet" type="button" data-dialog-cancel>Cancel</button>
                        <button class="btn btn-danger" type="button" data-dialog-confirm>${this.escapeHtml(confirmLabel)}</button>
                    </div>
                </div>`;

            const cleanup = result => {
                overlay.remove();
                document.removeEventListener('keydown', onKeydown);
                resolve(result);
            };
            const onKeydown = event => {
                if (event.key === 'Escape') cleanup(false);
            };

            overlay.querySelector('[data-dialog-cancel]')?.addEventListener('click', () => cleanup(false));
            overlay.querySelector('[data-dialog-confirm]')?.addEventListener('click', () => cleanup(true));
            document.addEventListener('keydown', onKeydown);
            document.body.appendChild(overlay);
            overlay.querySelector('[data-dialog-confirm]')?.focus();
        });
    }

    handleStorageTablesLoaded(tables) {
        const select = document.getElementById('storageTableSelect');
        if (!select) return;
        select.innerHTML = '';

        tables.forEach(table => {
            const opt = document.createElement('option');
            opt.value = table;
            opt.textContent = table;
            select.appendChild(opt);
        });

        if (tables.length > 0) {
            const pkg = document.getElementById('storagePackageInput')?.value?.trim();
            this.sendMessage('storageInspectorQueryTable', {
                packageId: pkg,
                dbName: this.activeStorageFile.name,
                query: `SELECT * FROM ${tables[0]} LIMIT 50`
            });
        }
    }

    handleStorageQueryLoaded(queryResult) {
        const thead = document.getElementById('storageSqliteThead');
        const tbody = document.getElementById('storageSqliteTbody');
        if (!thead || !tbody) return;

        thead.innerHTML = '';
        tbody.innerHTML = '';

        if (!queryResult.columns || queryResult.columns.length === 0) {
            tbody.innerHTML = '<tr><td class="storage-empty-table">No rows returned.</td></tr>';
            return;
        }

        const trHead = document.createElement('tr');
        queryResult.columns.forEach(col => {
            const th = document.createElement('th');
            th.textContent = col;
            trHead.appendChild(th);
        });
        thead.appendChild(trHead);

        queryResult.rows.forEach(row => {
            const tr = document.createElement('tr');
            queryResult.columns.forEach(col => {
                const td = document.createElement('td');
                td.textContent = row[col] || '';
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
    }
};

