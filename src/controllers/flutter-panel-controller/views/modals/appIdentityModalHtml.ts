export function getAppIdentityModalHtml(): string {
  return `
        <!-- App Identity Modal: change the application id + display name everywhere -->
        <div class="modal-backdrop" id="appIdentityModal" hidden>
            <div class="modal-card modal-card-wide" role="dialog" aria-modal="true" aria-labelledby="appIdentityModalTitle">
                <div class="modal-head">
                    <h2 id="appIdentityModalTitle"><i class="fas fa-fingerprint"></i> App Identity</h2>
                    <button class="modal-close" id="closeAppIdentityModalBtn" type="button" aria-label="Close">&times;</button>
                </div>
                <div class="modal-body app-identity-body">

                    <div class="modal-field">
                        <label for="appIdentityProjectPathInput">Target Flutter project</label>
                        <div class="path-picker-row">
                            <input type="text" id="appIdentityProjectPathInput" placeholder="Select Flutter project folder..." />
                            <button class="btn btn-quiet" id="browseAppIdentityProjectBtn" type="button">
                                <i class="fas fa-folder-open"></i> Browse
                            </button>
                        </div>
                        <span class="field-desc">The identifier and name apply to every platform this project targets.</span>
                    </div>

                    <!-- Identity ribbon: what the app answers to today -->
                    <div class="app-identity-ribbon" aria-live="polite">
                        <div class="app-identity-ribbon-row">
                            <span class="app-identity-ribbon-label">Application id</span>
                            <span class="app-identity-ribbon-value mono" id="appIdentityRibbonId" data-state="empty">—</span>
                        </div>
                        <div class="app-identity-ribbon-row">
                            <span class="app-identity-ribbon-label">Display name</span>
                            <span class="app-identity-ribbon-value" id="appIdentityRibbonName" data-state="empty">—</span>
                        </div>
                    </div>

                    <div class="app-identity-fields">
                        <div class="modal-field">
                            <label for="appIdentityAppIdInput">New application id</label>
                            <input type="text" id="appIdentityAppIdInput" class="mono" spellcheck="false" autocomplete="off"
                                   placeholder="com.example.app" />
                            <span class="field-desc">Reverse-DNS: letters, digits and underscores, at least two segments.</span>
                        </div>
                        <div class="modal-field">
                            <label for="appIdentityNameInput">New display name</label>
                            <input type="text" id="appIdentityNameInput" spellcheck="false" autocomplete="off"
                                   placeholder="My App" />
                            <span class="field-desc">What users see on the home screen, window title and store listing.</span>
                        </div>
                    </div>

                    <p class="app-identity-validation" id="appIdentityValidation" role="alert" hidden></p>

                    <div class="modal-field">
                        <div class="app-identity-platform-head">
                            <label>Platforms</label>
                            <div class="app-identity-platform-actions">
                                <button class="link-btn" id="appIdentitySelectAllBtn" type="button">All</button>
                                <button class="link-btn" id="appIdentitySelectNoneBtn" type="button">None</button>
                            </div>
                        </div>
                        <div class="app-identity-platform-list" id="appIdentityPlatformList" role="group" aria-label="Target platforms"></div>
                    </div>

                    <div class="app-identity-variant-head">
                        <span class="app-identity-variant-title">Flavors &amp; configurations</span>
                        <span class="app-identity-variant-hint">Set an id or name for one flavor or build configuration. An empty field keeps what is on disk, and any variant you leave alone is not touched.</span>
                    </div>
                    <div id="appIdentityVariantList" class="app-identity-variant-list"></div>

                    <label class="app-identity-option" for="appIdentityRenameSource">
                        <input type="checkbox" id="appIdentityRenameSource" checked />
                        <span>
                            <span class="app-identity-option-title">Rename Android source packages</span>
                            <span class="app-identity-option-desc">Move Kotlin/Java folders to the new package and update their <code>package</code> declarations.</span>
                        </span>
                    </label>

                    <div class="app-identity-plan">
                        <div class="app-identity-plan-head">
                            <span class="app-identity-plan-title">Files to change</span>
                            <span class="app-identity-plan-summary" id="appIdentityPlanSummary" data-state="empty">Nothing to change yet</span>
                        </div>
                        <div class="app-identity-plan-list" id="appIdentityPlanList">
                            <p class="app-identity-empty">Enter a new app id or display name to see the exact files that will change.</p>
                        </div>
                    </div>

                    <p class="app-identity-warn">
                        <i class="fas fa-triangle-exclamation"></i>
                        Changing the application id makes the app a <strong>new install</strong> on any device: existing
                        app data, saved logins and push tokens do not carry over. A timestamped backup of every file is
                        written before this runs.
                    </p>
                </div>
                <div class="modal-foot">
                    <span class="app-identity-plan-count"><strong id="appIdentityPlanCount">0</strong> files</span>
                    <button class="btn btn-quiet" id="cancelAppIdentityModalBtn" type="button">Cancel</button>
                    <button class="btn btn-primary" id="applyAppIdentityBtn" type="button" disabled>
                        <i class="fas fa-check"></i> Apply identity
                    </button>
                </div>
            </div>
        </div>`;
}
