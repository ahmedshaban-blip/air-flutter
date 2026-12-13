/**
 * Air Flutter - panel modal markup
 * The agent scaffold modal's shell: backdrop, header, stepper and the body wrapper.
 *
 * Split out of ../agentScaffoldModalHtml.ts on 2026-12-13. The fragment is the original template's
 * own text, so the assembled string is byte-identical - the template pin checks that.
 */
export const AGENT_SCAFFOLD_SHELL_HEAD = `
        <!-- AI Agent Architect & Scaffolding Stepper Modal -->
        <div class="modal-backdrop" id="agentScaffoldModal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="agentScaffoldModalTitle" style="max-width: 760px;">
                <div class="modal-head">
                    <h2 id="agentScaffoldModalTitle"><i class="fas fa-robot"></i> AI Agent Architect &amp; Scaffolding Engine</h2>
                    <button class="modal-close" id="closeAgentScaffoldModalBtn" type="button" aria-label="Close">&times;</button>
                </div>

                <!-- Stepper Progress Bar -->
                <div class="stepper-header">
                    <div class="stepper-step is-active" data-step="1">
                        <span class="stepper-number">1</span>
                        <span class="stepper-title">Scope</span>
                    </div>
                    <div class="stepper-divider"></div>
                    <div class="stepper-step" data-step="2">
                        <span class="stepper-number">2</span>
                        <span class="stepper-title">Roles &amp; Pipeline</span>
                    </div>
                    <div class="stepper-divider"></div>
                    <div class="stepper-step" data-step="3">
                        <span class="stepper-number">3</span>
                        <span class="stepper-title">Framework</span>
                    </div>
                    <div class="stepper-divider"></div>
                    <div class="stepper-step" data-step="4">
                        <span class="stepper-number">4</span>
                        <span class="stepper-title">Tools</span>
                    </div>
                    <div class="stepper-divider"></div>
                    <div class="stepper-step" data-step="5">
                        <span class="stepper-number">5</span>
                        <span class="stepper-title">Mode</span>
                    </div>
                </div>

                <div class="modal-body" style="padding-top: 4px;">`;
