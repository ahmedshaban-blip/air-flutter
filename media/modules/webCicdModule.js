// Air Flutter — Web CI CD pane inside the GitHub Actions Workflow Builder modal.
//
// Owns the second tab of that modal: platform multi-select, triggers, layout,
// the detected build settings, and the instructions modal shown after a run.
window.AirFlutterWebCicdModule = class AirFlutterWebCicdModule {
    initWebCicd() {
        this.initWebCicdTabs();
        const browse = document.getElementById('wccBrowseBtn');
        if (!browse) return;

        browse.addEventListener('click', () => this.sendMessage('selectWebCicdProject', {}));
        document.getElementById('wccSelectAllBtn')?.addEventListener('click', () => this.setAllPlatforms(true));
        document.getElementById('wccClearAllBtn')?.addEventListener('click', () => this.setAllPlatforms(false));
        document.querySelectorAll('input[name="wccPlatform"]').forEach(input => {
            input.addEventListener('change', () => this.refreshWebCicdCount());
        });
        document.getElementById('wccGenerateBtn')?.addEventListener('click', () => this.generateWebCicd());
        document.getElementById('wccCancelBtn')?.addEventListener('click', () => {
            const modal = document.getElementById('workflowModal');
            if (modal) modal.hidden = true;
        });
        document.getElementById('closeWebCicdInstructionsBtn')?.addEventListener('click', () => this.closeWebCicdInstructions());
        document.getElementById('webCicdDoneBtn')?.addEventListener('click', () => this.closeWebCicdInstructions());
        document.getElementById('webCicdCopyInstructionsBtn')?.addEventListener('click', () => {
            const body = document.getElementById('webCicdInstructionsBody');
            this.copyWebCicdText(body ? body.textContent || '' : '');
        });
        this.refreshWebCicdCount();
    }

    /** Two tabs inside the workflow modal: the builder, and this pane. */
    initWebCicdTabs() {
        const tabs = Array.from(document.querySelectorAll('[data-workflow-tab]'));
        if (!tabs.length) return;
        tabs.forEach(tab => {
            tab.addEventListener('click', () => this.selectWebCicdTab(tab.dataset.workflowTab));
        });
    }

    selectWebCicdTab(name) {
        document.querySelectorAll('[data-workflow-tab]').forEach(tab => {
            const active = tab.dataset.workflowTab === name;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('[data-workflow-pane]').forEach(pane => {
            pane.hidden = pane.dataset.workflowPane !== name;
        });
    }

    setAllPlatforms(checked) {
        document.querySelectorAll('input[name="wccPlatform"]').forEach(input => { input.checked = checked; });
        this.refreshWebCicdCount();
    }

    selectedPlatforms() {
        return Array.from(document.querySelectorAll('input[name="wccPlatform"]:checked')).map(input => input.value);
    }

    refreshWebCicdCount() {
        const count = this.selectedPlatforms().length;
        const label = document.getElementById('wccSelectedCount');
        if (label) label.textContent = count === 1 ? '1 selected' : `${count} selected`;
        const button = document.getElementById('wccGenerateLabel');
        if (button) button.textContent = count > 0 ? `Generate ${count > 1 ? count + ' ' : ''}workflow${count > 1 ? 's' : ''}` : 'Generate workflow';
        this.updateWebCicdPaths();
    }

    updateWebCicdPaths() {
        const hint = document.getElementById('wccPreviewPaths');
        if (!hint) return;
        const layout = document.querySelector('input[name="wccLayout"]:checked')?.value;
        const ids = this.selectedPlatforms();
        const names = layout === 'separate' && ids.length
            ? ids.map(id => `deploy-${id}.yml`).join(', ')
            : 'deploy.yml';
        hint.textContent = `Writes ${names} to .github/workflows/ inside the project folder.`;
    }

    readWebCicdOptions() {
        const triggers = [];
        if (document.getElementById('wccTriggerPush')?.checked) triggers.push('push');
        if (document.getElementById('wccTriggerPr')?.checked) triggers.push('pull_request');
        if (document.getElementById('wccTriggerManual')?.checked) triggers.push('workflow_dispatch');
        return {
            projectPath: document.getElementById('wccProjectPathInput')?.value?.trim() || '',
            branch: document.getElementById('wccBranchInput')?.value?.trim() || '',
            triggers,
            platforms: this.selectedPlatforms(),
            layout: document.querySelector('input[name="wccLayout"]:checked')?.value || 'single',
            buildCommand: document.getElementById('wccBuildCommand')?.value?.trim() || '',
            outputDir: document.getElementById('wccOutputDir')?.value?.trim() || '',
            siteUrl: document.getElementById('wccSiteUrl')?.value?.trim() || '',
            siteMarker: document.getElementById('wccSiteMarker')?.value?.trim() || '',
            buildEnv: this.readWebCicdBuildEnv()
        };
    }

    /** "NAME=SECRET" per line; blank lines and # comments are ignored. */
    readWebCicdBuildEnv() {
        const box = document.getElementById('wccBuildEnv');
        if (!box) return [];
        return (box.value || '').split('\n')
            .map(line => line.trim())
            .filter(line => line && line[0] !== '#')
            .map(line => {
                const at = line.indexOf('=');
                if (at === -1) return null;
                return { name: line.slice(0, at).trim(), secret: line.slice(at + 1).trim() };
            })
            .filter(entry => entry && entry.name && entry.secret);
    }

    generateWebCicd() {
        const options = this.readWebCicdOptions();
        if (!options.projectPath) {
            this.showToast('Pick the project folder first.', 'error');
            return;
        }
        if (!options.branch || /\s/.test(options.branch)) {
            const error = document.getElementById('wccBranchError');
            if (error) { error.textContent = 'Enter a branch name without spaces.'; error.hidden = false; }
            return;
        }
        document.getElementById('wccBranchError')?.setAttribute('hidden', 'true');
        if (!options.platforms.length) {
            this.showToast('Pick at least one platform.', 'error');
            return;
        }
        if (!options.triggers.includes('push') && !options.triggers.includes('pull_request')) {
            this.showToast('Pick push, pull_request, or both.', 'error');
            return;
        }
        this.sendMessage('webCicdGenerate', options);
    }

    handleWebCicdMessage(message) {
        if (message.command === 'webCicdProject') {
            const input = document.getElementById('wccProjectPathInput');
            if (input) input.value = message.path || '';
            const detected = document.getElementById('wccDetected');
            if (detected) detected.textContent = message.label || 'No supported project found.';
            const command = document.getElementById('wccBuildCommand');
            if (command && !command.dataset.touched) command.value = message.buildCommand || '';
            const out = document.getElementById('wccOutputDir');
            if (out && !out.dataset.touched) out.value = message.outputDir || '';
            const warnings = document.getElementById('wccWarnings');
            if (warnings) {
                const list = message.warnings || [];
                warnings.hidden = list.length === 0;
                warnings.innerHTML = list.map(text => `<p><i class="fas fa-triangle-exclamation"></i> ${this.escapeHtml(text)}</p>`).join('');
            }
            return;
        }
        if (message.command === 'webCicdGenerated') {
            this.showWebCicdInstructions(message.instructions || '');
            return;
        }
        if (message.command === 'webCicdError') {
            this.showToast(message.message || 'Generating the workflow failed.', 'error');
        }
    }

    showWebCicdInstructions(text) {
        const body = document.getElementById('webCicdInstructionsBody');
        if (body) body.textContent = text;
        const modal = document.getElementById('webCicdInstructionsModal');
        if (modal) modal.hidden = false;
    }

    closeWebCicdInstructions() {
        const modal = document.getElementById('webCicdInstructionsModal');
        if (modal) modal.hidden = true;
    }

    copyWebCicdText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => this.showToast('Instructions copied.', 'success'));
            return;
        }
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
        this.showToast('Instructions copied.', 'success');
    }

    escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]);
    }
};
