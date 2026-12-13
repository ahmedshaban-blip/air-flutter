/**
 * Air Flutter - panel modal markup
 * The agent scaffold modal, step 4: per-agent tools selection.
 *
 * Split out of ../agentScaffoldModalHtml.ts on 2026-12-13. The fragment is the original template's
 * own text, so the assembled markup is byte-identical - the template pin checks that.
 */
export const AGENT_SCAFFOLD_STEP_FOUR = `
                    <!-- STEP 4: Per-Agent Tools Selection -->
                    <div class="stepper-pane" data-step="4">
                        <div class="modal-field">
                            <div class="tools-step-header">
                                <div>
                                    <label><i class="fas fa-toolbox"></i> Tools &amp; Capabilities Configuration</label>
                                    <span class="field-desc" id="toolsStepSubtitle">Select tools permitted for each agent:</span>
                                </div>
                                <button type="button" class="btn btn-quiet btn-sm" id="resetRoleToolsBtn">
                                    <i class="fas fa-rotate-left"></i> Reset to Recommended
                                </button>
                            </div>

                            <!-- Team Mode Agent Tabs -->
                            <div id="toolsAgentTabBar" class="tool-agent-tabs" hidden>
                                <!-- Injected dynamically: [Planner] [Architect] [Developer] [QA] -->
                            </div>

                            <!-- Granular Categorized Antigravity Tools Checklist -->
                            <div class="tool-groups-container" id="toolGroupsContainer">
                                <!-- File Operations -->
                                <div class="tool-group-card">
                                    <div class="tool-group-title"><i class="fas fa-folder-tree"></i> File Operations</div>
                                    <div class="tool-checkbox-grid">
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="read_file" checked />
                                            <span><code>read_file</code><br/><small>Read file contents</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="write_file" checked />
                                            <span><code>write_file</code><br/><small>Create / overwrite</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="replace_file_content" checked />
                                            <span><code>replace_file_content</code><br/><small>Targeted edit</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="list_dir" checked />
                                            <span><code>list_dir</code><br/><small>List directories</small></span>
                                        </label>
                                    </div>
                                </div>

                                <!-- Search & Discovery -->
                                <div class="tool-group-card">
                                    <div class="tool-group-title"><i class="fas fa-magnifying-glass"></i> Search &amp; Discovery</div>
                                    <div class="tool-checkbox-grid">
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="grep_search" checked />
                                            <span><code>grep_search</code><br/><small>Regex / code search</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="find_by_name" checked />
                                            <span><code>find_by_name</code><br/><small>Find files by pattern</small></span>
                                        </label>
                                    </div>
                                </div>

                                <!-- Execution & Terminal -->
                                <div class="tool-group-card">
                                    <div class="tool-group-title"><i class="fas fa-terminal"></i> Terminal &amp; Execution</div>
                                    <div class="tool-checkbox-grid">
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="run_command" checked />
                                            <span><code>run_command</code><br/><small>Shell, test, build, lint</small></span>
                                        </label>
                                    </div>
                                </div>

                                <!-- Web & Browser -->
                                <div class="tool-group-card">
                                    <div class="tool-group-title"><i class="fas fa-globe"></i> Web &amp; Documentation</div>
                                    <div class="tool-checkbox-grid">
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="search_web" />
                                            <span><code>search_web</code><br/><small>Search live internet</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="read_url_content" />
                                            <span><code>read_url_content</code><br/><small>Fetch online docs</small></span>
                                        </label>
                                    </div>
                                </div>

                                <!-- Subagent Orchestration -->
                                <div class="tool-group-card" id="orchestrationToolGroup" style="opacity: 0.85;">
                                    <div class="tool-group-title"><i class="fas fa-network-wired"></i> Subagent Orchestration <small>(Orchestrators only)</small></div>
                                    <div class="tool-checkbox-grid">
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="invoke_subagent" />
                                            <span><code>invoke_subagent</code><br/><small>Spawn subagents</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="send_message" />
                                            <span><code>send_message</code><br/><small>Inter-agent messaging</small></span>
                                        </label>
                                        <label class="tool-checkbox-item">
                                            <input type="checkbox" data-tool="manage_subagents" />
                                            <span><code>manage_subagents</code><br/><small>Monitor / cancel</small></span>
                                        </label>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Hidden fields to preserve option interface -->
                        <input type="hidden" name="scaffoldToolLevel" value="standard" />
                        <input type="hidden" id="customToolsInput" value="" />

                        <div class="stepper-nav">
                            <button class="btn btn-quiet" type="button" data-stepper-back><i class="fas fa-arrow-left"></i> Back</button>
                            <button class="btn btn-primary" type="button" data-stepper-next>Next: Content Mode <i class="fas fa-arrow-right"></i></button>
                        </div>
                    </div>
`;
