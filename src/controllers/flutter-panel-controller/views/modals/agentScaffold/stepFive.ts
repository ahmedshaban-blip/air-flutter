/**
 * Air Flutter - panel modal markup
 * The agent scaffold modal, step 5: content scaffolding mode, plus the stepper nav and closing wrappers.
 *
 * Split out of ../agentScaffoldModalHtml.ts on 2026-12-13. The fragment is the original template's
 * own text, so the assembled markup is byte-identical - the template pin checks that.
 */
export const AGENT_SCAFFOLD_STEP_FIVE = `
                    <!-- STEP 5: Content Scaffolding Mode -->
                    <div class="stepper-pane" data-step="5">
                        <div class="modal-field">
                            <label>Content Scaffolding Mode</label>
                            <span class="field-desc">Choose how the files should be populated:</span>
                            <div class="modal-options-grid" style="grid-template-columns: 1fr; gap: 8px; margin-top: 8px;">
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldContentMode" value="fully_populated" checked />
                                    <span><strong>Fully Populated</strong><br/><span style="font-size: 11px; color: var(--muted);">Generate complete, production-ready markdown specs with full system prompts, operational loop, handoff phases, and quality gates.</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldContentMode" value="blank_template" />
                                    <span><strong>Blank Template with Fill Prompts</strong><br/><span style="font-size: 11px; color: var(--muted);">Generate skeletal markdown structures with an embedded, ready-to-execute prompt for an LLM to populate based on project PRD.</span></span>
                                </label>
                            </div>
                        </div>

                        <div class="secrets-notice-box" style="margin-top: 14px;">
                            <h4><i class="fas fa-shield-halved"></i> Non-Destructive Scaffolding</h4>
                            <p style="margin: 0;">Existing files in the destination directory will be safely preserved and merged.</p>
                        </div>

                        <div class="stepper-nav">
                            <button class="btn btn-quiet" type="button" data-stepper-back><i class="fas fa-arrow-left"></i> Back</button>
                            <button class="btn btn-primary" id="scaffoldSubmitBtn" type="button">
                                <i class="fas fa-robot"></i> Generate Agent(s)
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
