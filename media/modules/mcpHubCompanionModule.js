/**
 * Air Flutter - MCP & AI Agent Hub
 * The modal's companion-package flow.
 *
 * Split out of mcpHubModule.js on 2026-12-13, unchanged. Mixed into the same webview class, so
 * every method keeps its name and its `this.` call sites.
 */
window.AirFlutterMcpCompanionModule = class AirFlutterMcpCompanionModule {

    /** Render the call-out that appears for servers needing an app package. */
    renderCompanionBanner(server) {
        const pkg = server.companionPackage;
        return `
            <div class="mcp-companion" data-companion="${this.escape(server.id)}">
                <div class="mcp-companion-head">
                    <i class="fas fa-cube"></i>
                    <span>Requires the <code>${this.escape(pkg.packageName)}</code> package in your app</span>
                </div>
                <p class="mcp-companion-status" data-companion-status="${this.escape(server.id)}">
                    Checking project…
                </p>
                <div class="mcp-companion-actions">
                    <button class="btn btn-quiet mcp-companion-btn" type="button"
                        data-companion-guide="${this.escape(server.id)}">
                        <i class="fas fa-book"></i> Setup guide
                    </button>
                    <button class="btn mcp-companion-btn" type="button"
                        data-companion-install="${this.escape(server.id)}">
                        <i class="fas fa-download"></i> Add package
                    </button>
                </div>
            </div>
        `;
    }

    /** Ask the host whether the companion package is already a dependency. */
    requestCompanionStatus(serverId) {
        this.sendMessage('mcpCompanionStatus', {
            serverId,
            workspaceRoot: this.workspaceRoot
        });
    }

    /** Update the banner once the host reports the dependency state. */
    onCompanionStatus(payload) {
        const el = document.querySelector(
            `[data-companion-status="${payload.serverId}"]`
        );
        if (!el) return;

        if (payload.installed) {
            el.innerHTML = '<i class="fas fa-check-circle"></i> Already in your pubspec.yaml';
            el.classList.add('is-ok');
        } else {
            el.innerHTML = '<i class="fas fa-circle-info"></i> Not installed yet in this project';
            el.classList.remove('is-ok');
        }

        // Reflect the real state on the install button.
        const installBtn = document.querySelector(
            `[data-companion-install="${payload.serverId}"]`
        );
        if (installBtn) {
            installBtn.innerHTML = payload.installed
                ? '<i class="fas fa-wand-magic-sparkles"></i> Wire main.dart'
                : '<i class="fas fa-download"></i> Add package';
        }
    }

    /** Open the setup guide with the server's snippet and checklist. */
    openCompanionGuide(serverId) {
        const server = this.servers.find((s) => s.id === serverId);
        if (!server || !server.companionPackage) return;

        this.guideServerId = serverId;
        const pkg = server.companionPackage;

        const title = document.getElementById('mcpGuideTitle');
        if (title) title.textContent = `${server.name} — setup guide`;

        const addCmd = document.getElementById('mcpGuideAddCmd');
        if (addCmd) addCmd.textContent = pkg.addCommand;

        const snippet = document.getElementById('mcpGuideSnippet');
        if (snippet) snippet.textContent = pkg.mainDartSnippet;

        const note = document.getElementById('mcpGuideImportNote');
        if (note) {
            note.textContent =
                'kDebugMode comes from package:flutter/foundation.dart. Add that import if main.dart does not have it yet.';
        }

        const steps = document.getElementById('mcpGuideSteps');
        if (steps) {
            steps.innerHTML = (pkg.setupSteps || [])
                .map((step) => `<li>${this.escape(step)}</li>`)
                .join('');
        }

        const status = document.getElementById('mcpGuideStatus');
        if (status) status.innerHTML = '';

        const guide = document.getElementById('mcpCompanionGuide');
        if (guide) guide.hidden = false;
    }

    closeCompanionGuide() {
        const guide = document.getElementById('mcpCompanionGuide');
        if (guide) guide.hidden = true;
    }

    /** Run the automated install for the server whose guide is open. */
    installCompanionPackage() {
        const serverId = this.guideServerId;
        if (!serverId) return;

        const status = document.getElementById('mcpGuideStatus');
        if (status) {
            status.innerHTML =
                '<p class="mcp-loading"><i class="fas fa-spinner fa-spin"></i> Working… follow the prompts.</p>';
        }

        this.sendMessage('mcpCompanionInstall', {
            serverId,
            workspaceRoot: this.workspaceRoot
        });
    }

    /** Save the guide as a Markdown file via the host. */
    saveCompanionGuideFile() {
        if (!this.guideServerId) return;
        this.sendMessage('mcpCompanionGuideFile', {
            serverId: this.guideServerId,
            workspaceRoot: this.workspaceRoot
        });
    }

    /** Host reports the companion install flow finished. */
    onCompanionDone(payload) {
        const status = document.getElementById('mcpGuideStatus');
        if (status) {
            if (payload.ok) {
                const bits = [];
                if (payload.alreadyWired) bits.push('main.dart was already configured.');
                else if (payload.mainDartEdited) bits.push('main.dart updated.');
                else if (payload.mainDartSkipped) bits.push('Dependency handled; review main.dart manually.');
                status.innerHTML =
                    `<p class="mcp-guide-ok"><i class="fas fa-check-circle"></i> ${this.escape(bits.join(' ') || 'Done.')}</p>`;
            } else if (payload.declined) {
                status.innerHTML =
                    '<p class="mcp-guide-info">Cancelled.</p>';
            } else {
                status.innerHTML =
                    `<p class="mcp-guide-error"><i class="fas fa-times-circle"></i> ${this.escape(payload.error || 'Something went wrong.')}</p>`;
            }
        }

        // Refresh the banner so the button reflects the new state.
        if (payload.serverId) this.requestCompanionStatus(payload.serverId);
    }

};
