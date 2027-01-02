export function getSigningKeyModalHtml(): string {
  return `
        <div class="modal-backdrop" id="signingKeyModal" hidden>
            <div class="modal-card signing-key-modal-card" role="dialog" aria-modal="true" aria-labelledby="signingKeyModalTitle">
                <div class="modal-head signing-key-head">
                    <div>
                        <h2 id="signingKeyModalTitle"><i class="fas fa-key"></i> Android Signing Key Studio</h2>
                        <p>Create the upload key only after every required value is ready.</p>
                    </div>
                    <button class="modal-close" id="closeSigningKeyModalBtn" type="button" aria-label="Close">&times;</button>
                </div>

                <div class="modal-body signing-key-body">
                    <div id="signingKeyFormView">
                        <div class="signing-key-intro">
                            <i class="fas fa-shield-halved" aria-hidden="true"></i>
                            <div>
                                <strong>Your passwords stay local.</strong>
                                <span>They are sent directly to Java keytool through temporary environment variables and are never written to the activity log.</span>
                            </div>
                        </div>

                        <div class="signing-key-keytool-badge" id="signingKeyKeytoolBadge" role="status" hidden></div>

                        <div class="signing-key-view-switch" role="group" aria-label="Signing key studio view">
                            <button class="signing-key-text-action is-active" id="showSigningCreateBtn" type="button" aria-pressed="true"><i class="fas fa-key" aria-hidden="true"></i> Create a key</button>
                            <button class="signing-key-text-action" id="showSigningInspectBtn" type="button" aria-pressed="false"><i class="fas fa-magnifying-glass" aria-hidden="true"></i> Inspect an existing keystore</button>
                        </div>

                        <div id="signingKeyInspectView" hidden>
                            <section class="signing-key-section" aria-labelledby="signingInspectHeading">
                                <div class="signing-key-section-head">
                                    <h3 id="signingInspectHeading">Inspect an existing keystore</h3>
                                    <span>Read only, nothing is changed</span>
                                </div>
                                <div class="modal-field">
                                    <label for="signingInspectPath">Keystore File</label>
                                    <div class="path-picker-row">
                                        <input type="text" id="signingInspectPath" placeholder="android/app/upload-keystore.jks" autocomplete="off" aria-describedby="signingInspectPathError" />
                                        <button class="btn btn-quiet" id="browseSigningInspectPathBtn" type="button" aria-label="Choose a keystore file"><i class="fas fa-folder-open" aria-hidden="true"></i> Browse</button>
                                    </div>
                                    <span class="field-error" id="signingInspectPathError" role="alert" hidden></span>
                                </div>
                                <div class="modal-field">
                                    <label for="signingInspectPassword">Keystore Password</label>
                                    <input type="password" id="signingInspectPassword" autocomplete="current-password" aria-describedby="signingInspectPasswordHint signingInspectPasswordError" />
                                    <span class="field-desc" id="signingInspectPasswordHint">Sent to keytool through a temporary environment variable, never on the command line.</span>
                                    <span class="field-error" id="signingInspectPasswordError" role="alert" hidden></span>
                                </div>
                                <button class="btn btn-primary" id="inspectSigningKeyBtn" type="button"><i class="fas fa-magnifying-glass" aria-hidden="true"></i> Inspect key</button>
                            </section>
                            <div class="signing-key-inspect-result" id="signingInspectResult" hidden>
                                <p class="signing-key-setup-line" id="signingInspectSummary"></p>
                                <ul class="signing-key-inspect-aliases" id="signingInspectAliases"></ul>
                            </div>
                        </div>

                        <div class="signing-key-mode" role="group" aria-label="Configuration level">
                            <button class="signing-key-mode-btn is-active" type="button" data-signing-mode="basic">
                                <i class="fas fa-bolt"></i>
                                <span><strong>Basic</strong><small>Safe defaults, fewer fields</small></span>
                            </button>
                            <button class="signing-key-mode-btn" type="button" data-signing-mode="advanced">
                                <i class="fas fa-sliders"></i>
                                <span><strong>Advanced</strong><small>Identity and cryptography controls</small></span>
                            </button>
                        </div>

                        <section class="signing-key-section" aria-labelledby="signingProjectHeading">
                            <div class="signing-key-section-head">
                                <h3 id="signingProjectHeading">Project &amp; key identity</h3>
                                <span>Saved to android/app</span>
                            </div>
                            <div class="modal-field">
                                <label for="signingKeyProjectPath">Flutter Project</label>
                                <div class="path-picker-row">
                                    <input type="text" id="signingKeyProjectPath" placeholder="Select a Flutter project…" aria-describedby="signingKeyProjectPathError" />
                                    <button class="btn btn-quiet" id="browseSigningKeyProjectBtn" type="button"><i class="fas fa-folder-open"></i> Browse</button>
                                </div>
                                <span class="field-error" id="signingKeyProjectPathError" role="alert" hidden></span>
                            </div>
                            <div class="signing-key-grid">
                                <div class="modal-field">
                                    <label for="signingKeyFileName">Key File Name</label>
                                    <input type="text" id="signingKeyFileName" value="upload-keystore.jks" autocomplete="off" aria-describedby="signingKeyFileNameHint signingKeyFileNameError" />
                                    <span class="field-desc" id="signingKeyFileNameHint">The .jks extension is added automatically if you leave it off</span>
                                    <span class="field-error" id="signingKeyFileNameError" role="alert" hidden></span>
                                    <span class="field-error" id="signingKeyFileNameConflict" role="status" hidden></span>
                                </div>
                                <div class="modal-field">
                                    <label for="signingKeyAlias">Key Alias</label>
                                    <input type="text" id="signingKeyAlias" value="upload" autocomplete="off" aria-describedby="signingKeyAliasHint signingKeyAliasError" />
                                    <span class="field-desc" id="signingKeyAliasHint">Used by Gradle and GitHub Secrets</span>
                                    <span class="field-error" id="signingKeyAliasError" role="alert" hidden></span>
                                </div>
                                <div class="modal-field signing-key-grid-wide">
                                    <label for="signingKeyFullName">Certificate Owner Name</label>
                                    <input type="text" id="signingKeyFullName" placeholder="Your name or app owner" autocomplete="name" aria-describedby="signingKeyFullNameError" />
                                    <span class="field-error" id="signingKeyFullNameError" role="alert" hidden></span>
                                </div>
                            </div>
                        </section>

                        <section class="signing-key-section" aria-labelledby="signingPasswordsHeading">
                            <div class="signing-key-section-head">
                                <h3 id="signingPasswordsHeading">Passwords</h3>
                                <div class="signing-key-section-actions">
                                    <button class="signing-key-text-action" id="generateSigningPasswordBtn" type="button" aria-label="Generate a strong password for the keystore and key"><i class="fas fa-wand-magic-sparkles"></i> Generate strong password</button>
                                    <button class="signing-key-text-action" id="toggleSigningPasswordsBtn" type="button"><i class="fas fa-eye"></i> Show</button>
                                </div>
                            </div>
                            <div class="signing-key-grid">
                                <div class="modal-field">
                                    <label for="signingStorePassword">Keystore Password</label>
                                    <input type="password" id="signingStorePassword" minlength="6" autocomplete="new-password" aria-describedby="signingStorePasswordError" />
                                    <span class="field-error" id="signingStorePasswordError" role="alert" hidden></span>
                                </div>
                                <div class="modal-field">
                                    <label for="signingStorePasswordConfirm">Confirm Keystore Password</label>
                                    <input type="password" id="signingStorePasswordConfirm" minlength="6" autocomplete="new-password" aria-describedby="signingStorePasswordConfirmError" />
                                    <span class="field-error" id="signingStorePasswordConfirmError" role="alert" hidden></span>
                                </div>
                            </div>
                            <label class="signing-key-check">
                                <input type="checkbox" id="signingUseSamePassword" checked />
                                <span>Use the keystore password for the key alias too</span>
                            </label>
                            <div class="signing-key-grid" id="signingKeyPasswordFields" hidden>
                                <div class="modal-field">
                                    <label for="signingAliasPassword">Key Password</label>
                                    <input type="password" id="signingAliasPassword" minlength="6" autocomplete="new-password" aria-describedby="signingAliasPasswordError" />
                                    <span class="field-error" id="signingAliasPasswordError" role="alert" hidden></span>
                                </div>
                                <div class="modal-field">
                                    <label for="signingAliasPasswordConfirm">Confirm Key Password</label>
                                    <input type="password" id="signingAliasPasswordConfirm" minlength="6" autocomplete="new-password" aria-describedby="signingAliasPasswordConfirmError" />
                                    <span class="field-error" id="signingAliasPasswordConfirmError" role="alert" hidden></span>
                                </div>
                            </div>
                        </section>

                        <section class="signing-key-section signing-key-advanced" id="signingKeyAdvancedFields" hidden aria-labelledby="signingAdvancedHeading">
                            <div class="signing-key-section-head">
                                <h3 id="signingAdvancedHeading">Certificate details</h3>
                                <span>Optional identity fields</span>
                            </div>
                            <div class="signing-key-grid">
                                <div class="modal-field"><label for="signingOrganization">Organization</label><input type="text" id="signingOrganization" autocomplete="organization" /></div>
                                <div class="modal-field"><label for="signingOrgUnit">Organizational Unit</label><input type="text" id="signingOrgUnit" placeholder="Mobile, Engineering…" /></div>
                                <div class="modal-field"><label for="signingCity">City / Locality</label><input type="text" id="signingCity" autocomplete="address-level2" /></div>
                                <div class="modal-field"><label for="signingState">State / Province</label><input type="text" id="signingState" autocomplete="address-level1" /></div>
                                <div class="modal-field"><label for="signingCountry">Country Code</label><input type="text" id="signingCountry" maxlength="2" placeholder="EG" autocomplete="country" aria-describedby="signingCountryHint signingCountryError" /><span class="field-desc" id="signingCountryHint">Two ISO 3166-1 letters, e.g. EG or US</span><span class="field-error" id="signingCountryError" role="alert" hidden></span></div>
                                <div class="modal-field"><label for="signingValidityDays">Validity (Days)</label><input type="number" id="signingValidityDays" value="10000" min="1" step="1" aria-describedby="signingValidityDaysError" /><span class="field-error" id="signingValidityDaysError" role="alert" hidden></span></div>
                                <div class="modal-field signing-key-grid-wide">
                                    <label for="signingKeySize">RSA Key Size</label>
                                    <select id="signingKeySize"><option value="2048" selected>2048-bit — recommended</option><option value="4096">4096-bit — stronger, slower</option></select>
                                </div>
                                <div class="modal-field signing-key-grid-wide">
                                    <label for="signingKeyStoreType">Keystore Format</label>
                                    <select id="signingKeyStoreType" aria-describedby="signingKeyStoreTypeHint">
                                        <option value="PKCS12" selected>PKCS12 — recommended on JDK 17 and newer</option>
                                        <option value="JKS">JKS — legacy Java keystore</option>
                                    </select>
                                    <span class="field-desc" id="signingKeyStoreTypeHint">PKCS12 avoids the JKS deprecation warning on JDK 17 and newer</span>
                                </div>
                            </div>
                        </section>

                        <div class="signing-key-final-check">
                            <i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
                            <span>The key cannot be recovered if it is lost. Back it up securely and never commit the file or passwords to Git.</span>
                        </div>
                    </div>

                    <div id="signingKeyResultView" class="signing-key-result" hidden>
                        <div class="signing-key-success-mark"><i class="fas fa-check"></i></div>
                        <div class="signing-key-result-title"><h3>Signing key created</h3><p id="signingKeyResultPath"></p></div>
                        <p class="signing-key-setup-line" id="signingKeySetupSummary"></p>
                        <ul class="signing-key-status-list" id="signingKeyStatusList"></ul>
                        <div class="signing-key-password-recall" id="signingKeyPasswordRecall" hidden>
                            <div class="signing-key-section-head">
                                <h3>Save these passwords now</h3>
                                <span>Cleared automatically after two minutes</span>
                            </div>
                            <p>The key cannot be recovered without them. Put both in your password manager, then press the button below.</p>
                            <dl>
                                <dt>Keystore password</dt>
                                <dd><code id="signingKeyStorePasswordEcho"></code><button class="signing-key-copy" id="copySigningStorePasswordBtn" type="button" aria-label="Copy the keystore password"><i class="fas fa-copy" aria-hidden="true"></i></button></dd>
                                <dt>Key password</dt>
                                <dd><code id="signingKeyAliasPasswordEcho"></code><button class="signing-key-copy" id="copySigningKeyPasswordBtn" type="button" aria-label="Copy the key password"><i class="fas fa-copy" aria-hidden="true"></i></button></dd>
                            </dl>
                            <button class="btn btn-quiet" id="clearSigningPasswordsBtn" type="button"><i class="fas fa-check"></i> I saved them, clear the passwords</button>
                        </div>
                        <div class="signing-key-result-actions">
                            <button class="btn btn-primary" id="copySigningGuideBtn" type="button"><i class="fas fa-copy"></i> Copy complete guide</button>
                            <button class="btn btn-quiet" id="copySigningKeyBase64Btn" type="button" aria-label="Copy the keystore as Base64 for GitHub Secrets"><i class="fas fa-file-export"></i> Copy Base64</button>
                            <button class="btn btn-quiet" id="createAnotherSigningKeyBtn" type="button">Create another</button>
                        </div>
                        <ol class="signing-key-steps" id="signingKeyResultSteps"></ol>
                    </div>
                </div>

                <div class="modal-foot" id="signingKeyModalFoot">
                    <button class="btn btn-quiet" id="cancelSigningKeyBtn" type="button">Cancel</button>
                    <button class="btn btn-primary" id="createSigningKeyBtn" type="button"><i class="fas fa-key"></i> Create Signing Key</button>
                </div>
            </div>
        </div>`
}
