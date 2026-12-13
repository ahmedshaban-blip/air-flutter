/**
 * Air Flutter - panel modal markup
 * The agent scaffold modal, step 3: target framework.
 *
 * Split out of ../agentScaffoldModalHtml.ts on 2026-12-13. The fragment is the original template's
 * own text, so the assembled markup is byte-identical - the template pin checks that.
 */
export const AGENT_SCAFFOLD_STEP_THREE = `
                    <!-- STEP 3: Target Framework -->
                    <div class="stepper-pane" data-step="3">
                        <div class="modal-field">
                            <label>Target Agent Framework</label>
                            <span class="field-desc">Select orchestrator format compatibility:</span>
                            <div class="modal-options-grid" style="grid-template-columns: 1fr; gap: 8px; margin-top: 8px;">
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldFramework" value="antigravity" checked />
                                    <span><strong>Antigravity Markdown (.agent.md)</strong> [Default]<br/><span style="font-size: 11px; color: var(--muted);">Directly compatible with Antigravity CLI, IDE Subagents, and AI coding assistants</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldFramework" value="herdr" />
                                    <span><strong>Herdr Framework (YAML &amp; Sequential Pipeline)</strong><br/><span style="font-size: 11px; color: var(--muted);">Includes <code>herdr.yaml</code> orchestration file with handoff stages</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldFramework" value="crewai" />
                                    <span><strong>CrewAI (Python Agents &amp; Sequential Process)</strong><br/><span style="font-size: 11px; color: var(--muted);">Generates runnable <code>crew.py</code> with Agent, Task, and Process definitions</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldFramework" value="generic" />
                                    <span><strong>Generic Custom Agent Loop</strong><br/><span style="font-size: 11px; color: var(--muted);">Standardized markdown specifications for custom autonomous agent loops</span></span>
                                </label>
                            </div>
                        </div>

                        <div class="stepper-nav">
                            <button class="btn btn-quiet" type="button" data-stepper-back><i class="fas fa-arrow-left"></i> Back</button>
                            <button class="btn btn-primary" type="button" data-stepper-next>Next: Tools <i class="fas fa-arrow-right"></i></button>
                        </div>
                    </div>
`;
