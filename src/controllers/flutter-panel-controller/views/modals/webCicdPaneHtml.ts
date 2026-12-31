import { WEB_CICD_PLATFORMS } from '../../../../domain/web-cicd/platformRegistry';

function platformCards(): string {
  return WEB_CICD_PLATFORMS.map(platform => {
    const badge = platform.secrets.length === 0 ? 'no secrets' : `${platform.secrets.length} secret${platform.secrets.length === 1 ? '' : 's'}`;
    const preview = platform.preview ? 'preview on PR' : 'production only';
    return `                            <label class="wcc-card" data-tier="${platform.tier}">
                                <input type="checkbox" name="wccPlatform" value="${platform.id}" />
                                <span class="wcc-card-body">
                                    <span class="wcc-card-title">${platform.label}</span>
                                    <span class="wcc-card-note">${platform.note}</span>
                                    <span class="wcc-card-meta"><em>${badge}</em><em>${preview}</em></span>
                                </span>
                            </label>`;
  }).join('\n');
}

export function getWebCicdPaneHtml(): string {
  return `
                <div data-workflow-pane="web-cicd" hidden>
                    <div class="modal-body">
                        <div class="modal-field">
                            <label for="wccProjectPathInput">Project folder</label>
                            <div class="path-picker-row">
                                <input type="text" id="wccProjectPathInput" placeholder="Select a Flutter, Next.js, npm or plain HTML project..." />
                                <button class="btn btn-quiet" id="wccBrowseBtn" type="button">Browse</button>
                            </div>
                            <span class="field-desc" id="wccDetected">Pick a folder with pubspec.yaml, package.json or index.html.</span>
                        </div>

                        <div class="modal-options-grid">
                            <div class="modal-field">
                                <label for="wccBranchInput">Branch that deploys on push</label>
                                <input type="text" id="wccBranchInput" value="main" />
                                <span class="field-error" id="wccBranchError" role="alert" hidden></span>
                            </div>
                            <div class="modal-field">
                                <label>Triggers</label>
                                <label class="modal-option-card"><input type="checkbox" id="wccTriggerPush" checked /><span>push</span></label>
                                <label class="modal-option-card"><input type="checkbox" id="wccTriggerPr" /><span>pull_request (previews only)</span></label>
                                <label class="modal-option-card"><input type="checkbox" id="wccTriggerManual" checked /><span>manual run</span></label>
                            </div>
                        </div>

                        <div class="modal-field">
                            <label>Platforms <span class="wcc-count" id="wccSelectedCount">0 selected</span></label>
                            <div class="wcc-toolbar">
                                <button class="link-btn" id="wccSelectAllBtn" type="button">Select all</button>
                                <button class="link-btn" id="wccClearAllBtn" type="button">Clear</button>
                            </div>
                            <div class="wcc-grid" id="wccPlatformGrid">
${platformCards()}
                            </div>
                        </div>

                        <div class="modal-options-grid">
                            <div class="modal-field">
                                <label>File layout</label>
                                <label class="modal-option-card"><input type="radio" name="wccLayout" value="single" checked /><span>One combined workflow file</span></label>
                                <label class="modal-option-card"><input type="radio" name="wccLayout" value="separate" /><span>One file per platform</span></label>
                            </div>
                            <div class="modal-field">
                                <label for="wccBuildCommand">Build command</label>
                                <input type="text" id="wccBuildCommand" placeholder="Detected from the project" />
                                <label for="wccOutputDir">Output folder</label>
                                <input type="text" id="wccOutputDir" placeholder="Detected from the project" />
                            </div>
                        </div>

                        <div class="modal-options-grid">
                            <div class="modal-field">
                                <label for="wccSiteUrl">Live site URL (optional)</label>
                                <input type="text" id="wccSiteUrl" placeholder="https://example.com" />
                            </div>
                            <div class="modal-field">
                                <label for="wccSiteMarker">Text the page must contain (optional)</label>
                                <input type="text" id="wccSiteMarker" placeholder="Something only the deployed page shows" />
                            </div>
                        </div>
                        <span class="field-desc">After a deploy the workflow requests the live URL, needs a 200, and needs this text when you set it.</span>

                        <div class="modal-field">
                            <label for="wccBuildEnv">Build-time variables (optional)</label>
                            <textarea id="wccBuildEnv" class="wcc-env-input" rows="3" placeholder="NAME=SECRET_NAME"></textarea>
                            <span class="field-desc">One NAME=SECRET_NAME per line. The value comes from that repository secret and is exported to the build step only. Leave it empty and the build gets no extra variables.</span>
                        </div>

                        <div class="wcc-warnings" id="wccWarnings" hidden></div>
                        <p class="field-desc" id="wccPreviewPaths">Files are written to .github/workflows/ inside the project folder.</p>
                    </div>
                    <div class="modal-foot">
                        <button class="btn btn-quiet" id="wccCancelBtn" type="button">Cancel</button>
                        <button class="btn btn-primary" id="wccGenerateBtn" type="button">
                            <i class="fas fa-magic"></i> <span id="wccGenerateLabel">Generate workflow</span>
                        </button>
                    </div>
                </div>`;
}
