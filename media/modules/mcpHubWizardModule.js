/**
 * Air Flutter - MCP & AI Agent Hub
 * The modal's wizard: config collection, review, stepper and write.
 *
 * Split out of mcpHubModule.js on 2026-12-13, unchanged. Mixed into the same webview class, so
 * every method keeps its name and its `this.` call sites.
 */
window.AirFlutterMcpWizardModule = class AirFlutterMcpWizardModule {

    /** Read the current configuration forms into flat maps. */
    collectConfig() {
        const parameters = {};
        const instructions = {};
        const host = document.getElementById('mcpConfigList');
        if (!host) return { parameters, instructions };

        host.querySelectorAll('input[data-param-server]').forEach((input) => {
            const serverId = input.getAttribute('data-param-server');
            const key = input.getAttribute('data-param-key');
            if (!parameters[serverId]) parameters[serverId] = {};
            parameters[serverId][key] = input.value;
        });

        host.querySelectorAll('textarea[data-instr-server]').forEach((area) => {
            const serverId = area.getAttribute('data-instr-server');
            const text = (area.value || '').trim();
            if (text.length > 0) instructions[serverId] = text;
        });

        return { parameters, instructions };
    }

    /** Returns the first missing required parameter, or null when complete. */
    validateConfig() {
        const host = document.getElementById('mcpConfigList');
        if (!host) return null;

        const selected = this.servers.filter((s) => this.selectedServers.has(s.id));
        for (const server of selected) {
            for (const param of server.parameters || []) {
                if (!param.required) continue;
                const input = host.querySelector(
                    `input[data-param-server="${server.id}"][data-param-key="${param.key}"]`
                );
                const value = input ? input.value.trim() : '';
                if (value.length === 0) {
                    return `${server.name}: "${param.label}" is required.`;
                }
            }
        }
        return null;
    }

    // -------------------------------------------------------------------------
    // Step 5 — review
    // -------------------------------------------------------------------------
    renderReview() {
        const host = document.getElementById('mcpReview');
        if (!host) return;

        const selectedAgents = this.agents.filter((a) => this.selectedAgents.has(a.id));
        const writtenAdapters = this.effectiveAdapterRecords();
        const selectedServers = this.servers.filter((s) => this.selectedServers.has(s.id));
        const config = this.collectConfig();

        const scopeLabel = this.scope === 'workspace' ? 'Project (workspace)' : 'Global (user / machine)';
        const formatLabel = {
            mcp: 'MCP configuration',
            plugin: 'Plugin',
            both: 'MCP configuration + Plugin'
        }[this.format] || 'MCP configuration';

        const withInstructions = Object.keys(config.instructions);
        const writtenList = writtenAdapters.length > 0
            ? writtenAdapters.map((a) => a.name).join(', ')
            : '—';

        host.innerHTML = `
            <div class="mcp-review-block">
                <p class="mcp-review-label">Agent${selectedAgents.length === 1 ? '' : 's'}</p>
                <ul class="mcp-review-list">
                    ${selectedAgents.map((a) => `<li>${this.escape(a.name)}</li>`).join('')}
                </ul>
            </div>
            <div class="mcp-review-block">
                <p class="mcp-review-label">Integration</p>
                <p class="mcp-review-value">${this.escape(formatLabel)}</p>
                <p class="mcp-review-sub">Written as: ${this.escape(writtenList)}</p>
            </div>
            <div class="mcp-review-block">
                <p class="mcp-review-label">Scope</p>
                <p class="mcp-review-value">${this.escape(scopeLabel)}</p>
            </div>
            <div class="mcp-review-block">
                <p class="mcp-review-label">Servers (${selectedServers.length})</p>
                <ul class="mcp-review-list">
                    ${selectedServers.map((s) =>
                        `<li>${this.escape(s.name)}${withInstructions.includes(s.id) ? ' <span class="mcp-badge">instructions</span>' : ''}</li>`
                    ).join('')}
                </ul>
            </div>
            <p class="mcp-review-note">
                A timestamped backup is created before any existing file is modified.
                Pre-existing servers and unrelated settings are preserved.
            </p>
        `;
    }

    // -------------------------------------------------------------------------
    // Navigation
    // -------------------------------------------------------------------------
    goToStep(step) {
        this.step = step;

        const modal = document.getElementById('mcpHubModal');
        if (!modal) return;

        modal.querySelectorAll('.stepper-step').forEach((el) => {
            const n = Number(el.getAttribute('data-step'));
            el.classList.toggle('is-active', n === step);
            el.classList.toggle('is-completed', n < step);
        });

        modal.querySelectorAll('.stepper-pane').forEach((el) => {
            const n = Number(el.getAttribute('data-step'));
            el.classList.toggle('is-active', n === step);
        });

        const prevBtn = document.getElementById('mcpPrevBtn');
        if (prevBtn) prevBtn.hidden = step === 1;

        this.updateFoot();
    }

    next() {
        if (this.step === 1 && this.selectedAgents.size === 0) {
            this.showToast('Select at least one AI agent.', 'error');
            return;
        }
        if (this.step === 1) {
            // A plugin-only plugin selection with no compatible bundle is a
            // dead end; the format sync already falls back to `mcp`, so only
            // guard the truly empty case.
            this.syncFormatOptions();
            this.goToStep(2);
            return;
        }
        if (this.step === 3 && this.commonScopes().length === 0) {
            this.showToast('Selected agents and plugins do not share a compatible scope.', 'error');
            return;
        }
        if (this.step === 4 && this.selectedServers.size === 0) {
            this.showToast('Select at least one MCP server.', 'error');
            return;
        }
        if (this.step === 5) {
            const problem = this.validateConfig();
            if (problem) {
                this.showToast(problem, 'error');
                return;
            }
            this.goToStep(6);
            this.renderReview();
            return;
        }
        if (this.step === this.totalSteps) {
            this.submit();
            return;
        }

        // Entering step 5 builds the config forms; entering 6 builds the review.
        if (this.step + 1 === 5) {
            this.goToStep(5);
            this.renderConfig();
            return;
        }

        this.goToStep(this.step + 1);
    }

    prev() {
        if (this.step > 1) this.goToStep(this.step - 1);
    }

    updateFoot() {
        const nextBtn = document.getElementById('mcpNextBtn');
        const hint = document.getElementById('mcpStepHint');
        const prereqBtn = document.getElementById('mcpCheckPrereqBtn');

        const hints = {
            1: 'Select one or more AI agents',
            2: 'Choose how the servers are delivered',
            3: 'Choose where to write the configuration',
            4: 'Select the MCP servers to install',
            5: 'Fill in credentials and optional instructions',
            6: 'Review and write the configuration files'
        };

        if (hint) hint.textContent = hints[this.step] || '';

        if (nextBtn) {
            if (this.step === this.totalSteps) {
                nextBtn.innerHTML = '<i class="fas fa-check"></i> Write integration files';
            } else {
                nextBtn.innerHTML = 'Next <i class="fas fa-arrow-right"></i>';
            }
        }

        if (prereqBtn) {
            prereqBtn.hidden = this.step !== 6;
        }
    }

    // -------------------------------------------------------------------------
    // Prerequisites
    // -------------------------------------------------------------------------
    checkPrerequisites() {
        const result = document.getElementById('mcpPrereqResult');
        if (result) {
            result.hidden = false;
            result.innerHTML = '<p class="mcp-loading"><span class="af-spinner af-spinner-sm"></span> Checking prerequisites across tools…</p>';
        }
        this.sendMessage('mcpCheckPrerequisites', {
            serverIds: Array.from(this.selectedServers)
        });
    }

    showPrerequisiteResult(payload) {
        const result = document.getElementById('mcpPrereqResult');
        if (!result) return;

        result.hidden = false;

        const lines = (payload.lines || []).map((line) => {
            const ok = line.indexOf('$(check)') === 0;
            const text = line.replace('$(check) ', '').replace('$(error) ', '');
            return `<li class="${ok ? 'is-ok' : 'is-missing'}">
                <i class="fas ${ok ? 'fa-check-circle' : 'fa-times-circle'}"></i>
                ${this.escape(text)}
            </li>`;
        }).join('');

        const missing = (payload.missing || []).map((m) => `
            <div class="mcp-missing-item">
                <p class="mcp-missing-name">${this.escape(m.name)}</p>
                <p class="mcp-missing-why">${this.escape(m.purpose)}</p>
                <div class="mcp-missing-cmd">
                    <code>${this.escape(m.command)}</code>
                    <button class="link-btn mcp-copy-btn" type="button"
                        data-copy="${this.escape(m.command)}">Copy</button>
                </div>
            </div>
        `).join('');

        result.innerHTML = `
            <p class="mcp-prereq-title">
                ${payload.satisfied
                    ? '<i class="fas fa-check-circle"></i> All prerequisites are installed'
                    : '<i class="fas fa-exclamation-triangle"></i> Missing prerequisites'}
            </p>
            <ul class="mcp-prereq-list">${lines}</ul>
            ${missing ? `<div class="mcp-missing">${missing}</div>` : ''}
        `;

        result.querySelectorAll('.mcp-copy-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const text = btn.getAttribute('data-copy') || '';
                navigator.clipboard.writeText(text).then(() => {
                    this.showToast('Install command copied to clipboard.', 'success');
                });
            });
        });
    }

    // -------------------------------------------------------------------------
    // Submit
    // -------------------------------------------------------------------------
    submit() {
        const config = this.collectConfig();

        this.sendMessage('mcpWrite', {
            agentIds: Array.from(this.effectiveAdapterIds()),
            scope: this.scope,
            serverIds: Array.from(this.selectedServers),
            parameters: config.parameters,
            instructions: config.instructions,
            workspaceRoot: this.workspaceRoot
        });

        const nextBtn = document.getElementById('mcpNextBtn');
        if (nextBtn) {
            nextBtn.disabled = true;
            nextBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Writing…';
        }
    }

    onWriteDone(payload) {
        const nextBtn = document.getElementById('mcpNextBtn');
        if (nextBtn) {
            nextBtn.disabled = false;
            nextBtn.innerHTML = '<i class="fas fa-check"></i> Write integration files';
        }

        if (payload.cancelled) return;

        const modal = document.getElementById('mcpHubModal');
        if (modal) modal.hidden = true;

        if (payload.warnings && payload.warnings.length > 0) {
            this.showToast(`Written with ${payload.warnings.length} warning(s).`, 'error');
        }
    }
};
