/**
 * Text that comes from an ARB file, a file name or a host error message is
 * written into the panel as text, never as markup.
 */
function escapeLocalizationText(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

window.AirFlutterLocalizationModule = class AirFlutterLocalizationModule {
    initLocalization() {
        this.currentLocMatrix = null;
        // Values typed into the matrix but not saved yet, keyed "key::locale".
        // A save round-trip re-renders the table, so without this every other
        // row's in-progress edit was thrown away.
        this.locDrafts = {};

        const scanBtn = document.getElementById('locScanBtn');
        const addKeyModalBtn = document.getElementById('locAddKeyModalBtn');
        const copyAiPromptBtn = document.getElementById('locCopyAiPromptBtn');
        const runGenBtn = document.getElementById('locRunGenBtn');
        const initBtn = document.getElementById('locInitBtn');
        const searchInput = document.getElementById('locSearchInput');
        const missingCb = document.getElementById('locMissingOnlyCheckbox');

        if (!scanBtn) return;

        scanBtn.addEventListener('click', () => {
            this.sendMessage('loadLocalizationMatrix', {});
        });

        runGenBtn?.addEventListener('click', () => {
            this.sendMessage('runGenL10n', {});
        });

        initBtn?.addEventListener('click', () => {
            this.sendMessage('initLocalizationWorkspace', {});
        });

        searchInput?.addEventListener('input', () => this.renderLocalizationTable());
        missingCb?.addEventListener('change', () => this.renderLocalizationTable());

        // Add Key Modal
        const addModal = document.getElementById('locAddKeyModal');
        const addCloseBtn = document.getElementById('locAddKeyCloseBtn');
        const addCancelBtn = document.getElementById('locAddKeyCancelBtn');
        const addSaveBtn = document.getElementById('locAddKeySaveBtn');

        addKeyModalBtn?.addEventListener('click', () => {
            if (!this.currentLocMatrix || !this.currentLocMatrix.locales.length) {
                this.showToast('Please scan or initialize ARB files first.', 'warning');
                return;
            }
            const container = document.getElementById('locNewKeyInputsContainer');
            if (container) {
                container.innerHTML = '';
                this.currentLocMatrix.locales.forEach(loc => {
                    const label = document.createElement('label');
                    label.className = 'loc-field-label';
                    const caption = document.createElement('span');
                    caption.textContent = `Translation (${loc}):`;
                    const input = document.createElement('input');
                    input.type = 'text';
                    input.className = 'loc-new-val-input';
                    input.setAttribute('data-locale', loc);
                    input.placeholder = `Value for ${loc}`;
                    label.appendChild(caption);
                    label.appendChild(input);
                    container.appendChild(label);
                });
            }
            if (addModal) addModal.hidden = false;
        });

        const closeAddModal = () => { if (addModal) addModal.hidden = true; };
        addCloseBtn?.addEventListener('click', closeAddModal);
        addCancelBtn?.addEventListener('click', closeAddModal);

        addSaveBtn?.addEventListener('click', () => {
            const key = document.getElementById('locNewKeyInput')?.value?.trim();
            const desc = document.getElementById('locNewKeyDescInput')?.value?.trim();
            if (!key) {
                this.showToast('Please enter a key identifier.', 'error');
                return;
            }

            const translations = {};
            document.querySelectorAll('.loc-new-val-input').forEach(input => {
                // Blank fields are simply not sent: a new key is not translated
                // into a locale until someone types something.
                if (String(input.value || '').trim() === '') return;
                translations[input.getAttribute('data-locale')] = input.value;
            });

            this.sendMessage('saveLocalizationEntry', {
                key,
                translations,
                metadataDescription: desc
            });
            closeAddModal();
        });

        // AI Prompt Modal
        const aiModal = document.getElementById('locAiPromptModal');
        const aiCloseBtn = document.getElementById('locAiPromptCloseBtn');
        const aiDismissBtn = document.getElementById('locAiPromptDismissBtn');
        const aiCopyBtn = document.getElementById('locAiPromptCopyBtn');

        copyAiPromptBtn?.addEventListener('click', () => {
            if (!this.currentLocMatrix || !this.currentLocMatrix.locales.length) {
                this.showToast('Please scan ARB files first.', 'warning');
                return;
            }
            const targetLocale = this.currentLocMatrix.locales.find(l => l !== this.currentLocMatrix.templateLocale) || 'ar';
            this.sendMessage('generateAiTranslatePrompt', { targetLocale });
        });

        const closeAiModal = () => { if (aiModal) aiModal.hidden = true; };
        aiCloseBtn?.addEventListener('click', closeAiModal);
        aiDismissBtn?.addEventListener('click', closeAiModal);

        aiCopyBtn?.addEventListener('click', () => {
            const textarea = document.getElementById('locAiPromptTextarea');
            if (textarea) {
                navigator.clipboard.writeText(textarea.value);
                this.showToast('Copied AI prompt to clipboard!', 'success');
            }
        });
    }

    handleLocalizationMatrix(data, error) {
        const container = document.getElementById('locTableContainer');
        if (error) {
            if (container) {
                container.innerHTML = `<p class="empty"><i class="fas fa-triangle-exclamation"></i><span>${escapeLocalizationText(error)}</span></p>`;
            }
            return;
        }

        this.captureLocalizationDrafts();
        this.currentLocMatrix = data;

        const summary = document.getElementById('locStatsSummary');
        if (summary) {
            summary.innerHTML = `<span><strong>${Number(data.totalKeys) || 0}</strong> keys &middot; <strong>${Number(data.totalMissing) || 0}</strong> missing</span>`;
        }

        this.renderLocalizationWarnings(data.warnings);
        this.renderLocalizationTable();
    }

    renderLocalizationWarnings(warnings) {
        const box = document.getElementById('locWarnings');
        if (!box) return;
        const list = Array.isArray(warnings) ? warnings.filter(Boolean) : [];
        box.innerHTML = '';
        if (list.length === 0) {
            box.hidden = true;
            return;
        }
        const icon = document.createElement('i');
        icon.className = 'fas fa-triangle-exclamation';
        box.appendChild(icon);
        const text = document.createElement('div');
        list.forEach(message => {
            const line = document.createElement('p');
            line.textContent = message;
            text.appendChild(line);
        });
        box.appendChild(text);
        box.hidden = false;
    }

    /** Remember what the user typed so a re-render does not discard it. */
    captureLocalizationDrafts() {
        const container = document.getElementById('locTableContainer');
        if (!container || !this.currentLocMatrix) return;
        const matrix = this.currentLocMatrix;
        container.querySelectorAll('.loc-input[data-key][data-locale]').forEach(input => {
            const key = input.getAttribute('data-key');
            const locale = input.getAttribute('data-locale');
            const entry = (matrix.entries || []).find(item => item.key === key);
            const original = entry?.translations?.[locale] ?? '';
            const id = `${key}::${locale}`;
            if (input.value !== original) {
                this.locDrafts[id] = input.value;
            } else {
                delete this.locDrafts[id];
            }
        });
    }

    renderLocalizationTable() {
        const container = document.getElementById('locTableContainer');
        if (!container || !this.currentLocMatrix) return;

        this.captureLocalizationDrafts();

        const filter = document.getElementById('locSearchInput')?.value?.toLowerCase() || '';
        const missingOnly = document.getElementById('locMissingOnlyCheckbox')?.checked || false;

        const filtered = this.currentLocMatrix.entries.filter(entry => {
            if (missingOnly && entry.missingInLocales.length === 0) return false;
            if (!filter) return true;
            if (entry.key.toLowerCase().includes(filter)) return true;
            return Object.values(entry.translations).some(v => String(v).toLowerCase().includes(filter));
        });

        if (filtered.length === 0) {
            container.innerHTML = '<p class="empty"><i class="fas fa-check"></i><span>No keys match the current filter.</span></p>';
            return;
        }

        const locales = this.currentLocMatrix.locales;

        const table = document.createElement('table');
        table.className = 'loc-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        const keyHead = document.createElement('th');
        keyHead.textContent = 'Key';
        headRow.appendChild(keyHead);
        locales.forEach(loc => {
            const th = document.createElement('th');
            th.textContent = String(loc).toUpperCase();
            headRow.appendChild(th);
        });
        const actionHead = document.createElement('th');
        actionHead.style.textAlign = 'right';
        actionHead.textContent = 'Action';
        headRow.appendChild(actionHead);
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        filtered.forEach(entry => {
            const row = document.createElement('tr');
            row.setAttribute('data-key', entry.key);

            const keyCell = document.createElement('td');
            keyCell.className = 'loc-key-cell';
            keyCell.textContent = entry.key;
            row.appendChild(keyCell);

            locales.forEach(loc => {
                const isMissing = entry.missingInLocales.includes(loc);
                const draftId = `${entry.key}::${loc}`;
                const cell = document.createElement('td');
                const input = document.createElement('input');
                input.type = 'text';
                input.className = isMissing ? 'loc-input is-missing' : 'loc-input';
                input.setAttribute('data-key', entry.key);
                input.setAttribute('data-locale', loc);
                const draft = this.locDrafts[draftId];
                input.value = draft !== undefined ? draft : (entry.translations[loc] || '');
                input.placeholder = isMissing ? 'Missing translation' : '';
                cell.appendChild(input);
                row.appendChild(cell);
            });

            const actionCell = document.createElement('td');
            actionCell.style.textAlign = 'right';
            const saveBtn = document.createElement('button');
            saveBtn.className = 'btn btn-quiet btn-xs loc-save-row-btn';
            saveBtn.type = 'button';
            saveBtn.setAttribute('data-key', entry.key);
            const saveIcon = document.createElement('i');
            saveIcon.className = 'fas fa-save';
            saveBtn.appendChild(saveIcon);
            saveBtn.appendChild(document.createTextNode(' Save'));
            saveBtn.addEventListener('click', () => {
                const translations = {};
                row.querySelectorAll('.loc-input').forEach(input => {
                    // A locale left blank is a missing translation, not a
                    // translation of "": sending it would let the host record
                    // an empty string and count the key as done.
                    if (String(input.value || '').trim() === '') return;
                    translations[input.getAttribute('data-locale')] = input.value;
                });
                Object.keys(this.locDrafts).forEach(id => {
                    if (id.startsWith(`${entry.key}::`)) delete this.locDrafts[id];
                });
                this.sendMessage('saveLocalizationEntry', { key: entry.key, translations });
            });
            actionCell.appendChild(saveBtn);
            row.appendChild(actionCell);

            tbody.appendChild(row);
        });
        table.appendChild(tbody);

        container.innerHTML = '';
        container.appendChild(table);
    }

    handleLocalizationAiPrompt(prompt, targetLocale) {
        const modal = document.getElementById('locAiPromptModal');
        const textarea = document.getElementById('locAiPromptTextarea');
        if (textarea) textarea.value = prompt;
        if (modal) modal.hidden = false;
    }
};
