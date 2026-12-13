/**
 * Air Flutter - panel modal markup
 * The agent scaffold modal, step 1: target location and scope.
 *
 * Split out of ../agentScaffoldModalHtml.ts on 2026-12-13. The fragment is the original template's
 * own text, so the assembled markup is byte-identical - the template pin checks that.
 */
export const AGENT_SCAFFOLD_STEP_ONE = `
                    <!-- STEP 1: Target Location & Scope -->
                    <div class="stepper-pane is-active" data-step="1">
                        <div class="modal-field">
                            <label>Target Location &amp; Scope</label>
                            <span class="field-desc">Where should the agent specifications be scaffolded?</span>
                            <div class="modal-options-grid" style="grid-template-columns: 1fr; gap: 8px; margin-top: 8px;">
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldLocation" value="workspace" checked />
                                    <span><strong>Current Project Workspace</strong> (Scaffold into <code>./.agents/agents/</code> in the active project)</span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldLocation" value="external" />
                                    <span><strong>External Project Directory</strong> (Specify an absolute path to another project on your machine)</span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldLocation" value="global" />
                                    <span><strong>Global Machine Scope</strong> (Scaffold into <code>~/.gemini/config/agents/</code> for system-wide Antigravity discovery)</span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldLocation" value="custom" />
                                    <span><strong>Custom Target Directory Path</strong></span>
                                </label>
                            </div>
                        </div>

                        <div class="modal-field" id="scaffoldExternalPathRow" hidden>
                            <label>Directory Path</label>
                            <div class="path-picker-row">
                                <input type="text" id="scaffoldExternalPathInput" placeholder="e.g. C:\\Projects\\MyProject or D:\\Workspace" />
                                <button class="btn btn-quiet" id="browseScaffoldProjectBtn" type="button">
                                    <i class="fas fa-folder-open"></i> Browse
                                </button>
                            </div>
                        </div>

                        <div class="stepper-nav">
                            <button class="btn btn-quiet" id="cancelAgentScaffoldModalBtn" type="button">Cancel</button>
                            <button class="btn btn-primary" type="button" data-stepper-next>
                                Next: Roles &amp; Pipeline <i class="fas fa-arrow-right"></i>
                            </button>
                        </div>
                    </div>
`;
