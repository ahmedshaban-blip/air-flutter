/**
 * Air Flutter - panel modal markup
 * The agent scaffold modal, step 2: generation mode, role archetype and pipeline ordering.
 *
 * Split out of ../agentScaffoldModalHtml.ts on 2026-12-13. The fragment is the original template's
 * own text, so the assembled markup is byte-identical - the template pin checks that.
 */
export const AGENT_SCAFFOLD_STEP_TWO = `
                    <!-- STEP 2: Generation Mode, Role Archetype & Pipeline Ordering -->
                    <div class="stepper-pane" data-step="2">
                        <!-- Mode Selector: Segmented Control -->
                        <div class="modal-field" style="margin-bottom: 12px;">
                            <label>Generation Architecture</label>
                            <div class="segmented-control" id="genModeSegmentedControl">
                                <button type="button" class="segmented-btn is-active" data-mode="single">
                                    <i class="fas fa-user-ninja"></i> Single Sub-Agent
                                </button>
                                <button type="button" class="segmented-btn" data-mode="team">
                                    <i class="fas fa-users-gear"></i> Multi-Agent Team Pipeline
                                </button>
                            </div>
                            <!-- Hidden input to preserve compatibility -->
                            <input type="hidden" name="scaffoldGenMode" id="scaffoldGenModeInput" value="single" />
                        </div>

                        <!-- SECTION A: Single Role Picker -->
                        <div id="singleRolePickerContainer" class="modal-field">
                            <label>Select Agent Archetype</label>
                            <div class="modal-options-grid" style="grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px;">
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldRole" value="planner" checked />
                                    <span><strong>Planner / Analyst</strong><br/><span style="font-size: 11px; color: var(--muted);">PRDs, scopes, task breakdown</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldRole" value="architect" />
                                    <span><strong>System Architect</strong><br/><span style="font-size: 11px; color: var(--muted);">Schemas, API contracts, seams</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldRole" value="developer" />
                                    <span><strong>Developer / Coder</strong><br/><span style="font-size: 11px; color: var(--muted);">Fullstack &amp; core coding</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldRole" value="qa" />
                                    <span><strong>QA &amp; Code Reviewer</strong><br/><span style="font-size: 11px; color: var(--muted);">Unit/widget tests, edge cases</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldRole" value="flutter_ui" />
                                    <span><strong>Flutter UI Specialist</strong><br/><span style="font-size: 11px; color: var(--muted);">Responsive widgets &amp; RTL</span></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="scaffoldRole" value="flutter_state" />
                                    <span><strong>Flutter Architecture &amp; Bloc</strong><br/><span style="font-size: 11px; color: var(--muted);">Clean Arch, Cubit flow</span></span>
                                </label>
                                <label class="modal-option-card" style="grid-column: 1 / -1;">
                                    <input type="radio" name="scaffoldRole" value="custom" />
                                    <span><strong><i class="fas fa-sliders"></i> Custom Domain Agent</strong><br/><span style="font-size: 11px; color: var(--muted);">Design bespoke agent specifications from scratch</span></span>
                                </label>
                            </div>
                        </div>

                        <!-- SECTION B: Team Mode Role Checklist & Pipeline Ordering -->
                        <div id="teamRolePickerContainer" class="modal-field" hidden>
                            <label><i class="fas fa-users-gear"></i> Include Roles in Team Pipeline</label>
                            <span class="field-desc">Toggle the agents participating in this workflow:</span>
                            <div class="modal-options-grid" style="grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px;">
                                <label class="modal-option-card">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="planner" checked />
                                    <span><strong>Planner / Analyst</strong></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="architect" checked />
                                    <span><strong>System Architect</strong></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="developer" checked />
                                    <span><strong>Developer / Coder</strong></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="qa" checked />
                                    <span><strong>QA &amp; Code Reviewer</strong></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="flutter_ui" />
                                    <span><strong>Flutter UI Specialist</strong></span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="flutter_state" />
                                    <span><strong>Flutter Bloc Specialist</strong></span>
                                </label>
                                <label class="modal-option-card" style="grid-column: 1 / -1;">
                                    <input type="checkbox" name="scaffoldTeamRoles" value="custom" id="scaffoldTeamCustomCheckbox" />
                                    <span><strong>Custom Role Member</strong></span>
                                </label>
                            </div>

                            <!-- Interactive Pipeline Ordering Card -->
                            <div class="pipeline-order-container" style="margin-top: 14px;">
                                <div class="pipeline-header">
                                    <span class="pipeline-title"><i class="fas fa-route"></i> Orchestrator Pipeline Sequence</span>
                                    <span class="pipeline-subtitle">Arrange stage order with Up/Down buttons. Orchestrator executes subagents in this exact sequence:</span>
                                </div>
                                <div id="pipelineOrderList" class="pipeline-list">
                                    <!-- Populated dynamically via JavaScript -->
                                </div>
                                <div class="pipeline-flow-preview" id="pipelineFlowPreview">
                                    <!-- e.g. Planner ➔ Architect ➔ Developer ➔ QA -->
                                </div>
                            </div>
                        </div>

                        <!-- SECTION C: Detailed Custom Agent Builder (Accordion) -->
                        <div id="customAgentBuilderSection" class="custom-builder-container" hidden>
                            <div class="custom-builder-header">
                                <h4><i class="fas fa-wand-magic-sparkles"></i> Custom Agent Specification Builder</h4>
                                <span class="custom-builder-subtitle">Define all parameters and constraints for your custom agent:</span>
                            </div>

                            <!-- Accordion 1: Identity & Model -->
                            <div class="accordion-item is-open" data-acc="1">
                                <button type="button" class="accordion-head">
                                    <span><i class="fas fa-id-badge"></i> 1. Identity &amp; Target Model</span>
                                    <i class="fas fa-chevron-down accordion-icon"></i>
                                </button>
                                <div class="accordion-body">
                                    <div class="form-row">
                                        <div class="form-group" style="flex: 2;">
                                            <label>Agent Title / Name</label>
                                            <input type="text" id="customRoleNameInput" placeholder="e.g. Security Auditor Agent" />
                                        </div>
                                        <div class="form-group" style="flex: 1;">
                                            <label>Target LLM Model</label>
                                            <select id="customRoleModelSelect">
                                                <option value="inherit" selected>inherit (Parent)</option>
                                                <option value="Gemini 1.5 Pro">Gemini 1.5 Pro</option>
                                                <option value="Claude 3.5 Sonnet">Claude 3.5 Sonnet</option>
                                                <option value="GPT-4o">GPT-4o</option>
                                                <option value="flash">flash (Fast Tier)</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div class="form-group" style="margin-top: 6px;">
                                        <label>Core Purpose &amp; Mission</label>
                                        <input type="text" id="customRoleDescInput" placeholder="e.g. Performs security vulnerability scans and audits API authentication." />
                                    </div>
                                </div>
                            </div>

                            <!-- Accordion 2: Operational Loop & Artifacts -->
                            <div class="accordion-item" data-acc="2">
                                <button type="button" class="accordion-head">
                                    <span><i class="fas fa-arrows-spin"></i> 2. Operational Loop &amp; Artifacts</span>
                                    <i class="fas fa-chevron-down accordion-icon"></i>
                                </button>
                                <div class="accordion-body">
                                    <div class="form-group">
                                        <label>System Prompt (Directive Instructions)</label>
                                        <textarea id="customRolePromptInput" rows="3" placeholder="You are the Lead Security Auditor. Inspect source code for OWASP vulnerabilities and unvalidated inputs..."></textarea>
                                    </div>
                                    <div class="form-row" style="margin-top: 6px;">
                                        <div class="form-group" style="flex: 1;">
                                            <label>Input Artifacts / Schemas</label>
                                            <input type="text" id="customRoleInputsInput" placeholder="e.g. Pull request diffs, security policy docs" />
                                        </div>
                                        <div class="form-group" style="flex: 1;">
                                            <label>Handoff Deliverables</label>
                                            <input type="text" id="customRoleHandoffInput" placeholder="e.g. Signed Security Audit Report in markdown" />
                                        </div>
                                    </div>
                                    <div class="form-group" style="margin-top: 6px;">
                                        <label>Processing Steps</label>
                                        <input type="text" id="customRoleProcessingInput" placeholder="e.g. 1. Run SAST audit; 2. Inspect authentication flows; 3. Generate remediation report." />
                                    </div>
                                </div>
                            </div>

                            <!-- Accordion 3: Rules & Verification Gate -->
                            <div class="accordion-item" data-acc="3">
                                <button type="button" class="accordion-head">
                                    <span><i class="fas fa-shield-halved"></i> 3. Rules &amp; Verification Gate</span>
                                    <i class="fas fa-chevron-down accordion-icon"></i>
                                </button>
                                <div class="accordion-body">
                                    <div class="form-group">
                                        <label>Operational Rules &amp; Negative Constraints (One per line)</label>
                                        <textarea id="customRoleRulesInput" rows="2" placeholder="Never expose API secrets or hardcoded tokens.&#10;Flag any unencrypted network endpoints immediately."></textarea>
                                    </div>
                                    <div class="form-group" style="margin-top: 6px;">
                                        <label>Verification Gate (Pre-completion check)</label>
                                        <input type="text" id="customRoleVerificationInput" placeholder="e.g. Verify zero high-severity vulnerabilities before greenlighting handoff." />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="stepper-nav">
                            <button class="btn btn-quiet" type="button" data-stepper-back><i class="fas fa-arrow-left"></i> Back</button>
                            <button class="btn btn-primary" type="button" data-stepper-next>Next: Framework <i class="fas fa-arrow-right"></i></button>
                        </div>
                    </div>
`;
