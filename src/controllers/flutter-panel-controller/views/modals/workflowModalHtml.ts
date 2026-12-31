import { getWebCicdPaneHtml } from './webCicdPaneHtml';

export function getWorkflowModalHtml(): string {
  return `
        <!-- GitHub Actions Workflow Builder Modal -->
        <div class="modal-backdrop" id="workflowModal" hidden>
            <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="workflowModalTitle">
                <div class="modal-head">
                    <h2 id="workflowModalTitle"><i class="fab fa-github"></i> GitHub Actions Workflow Builder</h2>
                    <button class="modal-close" id="closeWorkflowModalBtn" type="button" aria-label="Close">&times;</button>
                </div>
                <div class="wf-tabs" role="tablist" aria-label="Workflow builder mode">
                    <button class="wf-tab is-active" type="button" role="tab" aria-selected="true" data-workflow-tab="builder">Builder</button>
                    <button class="wf-tab" type="button" role="tab" aria-selected="false" data-workflow-tab="web-cicd">Web CI CD</button>
                </div>
                <div data-workflow-pane="builder">
                <div class="modal-body">
                    <!-- Project Path -->
                    <div class="modal-field">
                        <label>Target Flutter Project</label>
                        <div class="path-picker-row">
                            <input type="text" id="workflowProjectPathInput" placeholder="Select Flutter project folder..." />
                            <button class="btn btn-quiet" id="browseWorkflowProjectBtn" type="button">
                                <i class="fas fa-folder-open"></i> Browse
                            </button>
                        </div>
                        <span class="field-desc">Must contain a pubspec.yaml file</span>
                    </div>

                    <!-- Existing workflow import -->
                    <div class="workflow-import" id="workflowImportField" data-state="idle">
                        <div class="workflow-import-head">
                            <span class="workflow-import-title">Existing workflow</span>
                            <span class="workflow-import-badge" id="workflowImportBadge">Checking…</span>
                        </div>
                        <div class="modal-field" id="workflowImportPickerField" hidden>
                            <div class="path-picker-row">
                                <select id="workflowImportFileSelect" aria-label="Workflow file to import settings from"></select>
                                <button class="btn btn-quiet" id="workflowImportReloadBtn" type="button" aria-label="Reload workflow settings">
                                    <i class="fas fa-rotate"></i>
                                </button>
                            </div>
                        </div>
                        <p class="workflow-import-source" id="workflowImportStatus">No workflow checked yet.</p>
                        <ul class="workflow-import-warnings" id="workflowImportWarnings" hidden></ul>
                    </div>

                    <!-- Target Branch & Triggers -->
                    <div class="modal-field">
                        <label>Target Branch</label>
                        <input type="text" id="workflowBranchInput" value="main" placeholder="e.g. main, master, release/*" />
                        <span class="field-error" id="workflowBranchError" role="alert" hidden></span>
                        <span class="field-desc">The branch, or a glob such as release/*, that starts this workflow. Letters, numbers, dots, dashes, underscores, slashes and * ? + ! are allowed.</span>
                    </div>

                    <div class="modal-field">
                        <label>Workflow file name <span class="field-optional">optional</span></label>
                        <input type="text" id="workflowFileNameInput" placeholder="build_release.yml" autocomplete="off" spellcheck="false" />
                        <span class="field-error" id="workflowFileNameError" role="alert" hidden></span>
                        <span class="field-desc" id="workflowFileNameHint">Leave empty to keep the default name for this target. A name you type writes its own file and leaves the default file alone; it always ends in .yml and is written inside .github/workflows/.</span>
                    </div>

                    <div class="modal-field">
                        <label>Triggers</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowTriggerPush" checked />
                                <span>Push to branch</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowTriggerPr" />
                                <span>Pull Request</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowTriggerManual" checked />
                                <span>Manual Run (dispatch)</span>
                            </label>
                        </div>
                    </div>

                    <!-- Platform -->
                    <div class="modal-field">
                        <label>Platform</label>
                        <div class="modal-options-grid" id="workflowPlatformField">
                            <label class="modal-option-card">
                                <input type="radio" name="workflowPlatform" value="android" checked />
                                <span>Android</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowPlatform" value="web" />
                                <span>Web</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowPlatform" value="windows" />
                                <span>Windows Desktop</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowPlatform" value="macos" />
                                <span>macOS Desktop</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowPlatform" value="linux" />
                                <span>Linux Desktop</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowPlatform" value="quality" />
                                <span>Quality Gate (Tests + Analyze)</span>
                            </label>
                        </div>
                        <span class="field-desc">iOS is not supported yet; its builds need Apple certificates and a macOS signing setup.</span>
                    </div>

                    <!-- Build Target -->
                    <div class="modal-field" id="workflowAndroidTargetField">
                        <label>Build Target</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="radio" name="workflowBuildTarget" value="universal_apk" checked />
                                <span>Universal APK</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowBuildTarget" value="split_apk" />
                                <span>Split-per-ABI APKs</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowBuildTarget" value="appbundle" />
                                <span>App Bundle (AAB)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowBuildTarget" value="both" />
                                <span>Both (APK + AAB)</span>
                            </label>
                        </div>
                    </div>

                    <!-- Web options -->
                    <div class="modal-field" id="workflowWebFields" hidden>
                        <label>Web Build Options</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowWebWasm" />
                                <span>Compile to WebAssembly (<code>--wasm</code>)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowWebSelfHostEngine" />
                                <span>Self-host engine (<code>--no-web-resources-cdn</code>)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowWebSourceMaps" />
                                <span>Emit source maps (<code>--source-maps</code>)</span>
                            </label>
                        </div>
                        <div class="modal-options-grid" style="margin-top: 8px;">
                            <div class="modal-field">
                                <label for="workflowWebBaseHref">Base Href</label>
                                <input type="text" id="workflowWebBaseHref" placeholder="e.g. /my-app/" />
                                <span class="field-desc">Required when hosting under a sub-path such as GitHub Pages. Slashes are added automatically.</span>
                            </div>
                            <div class="modal-field">
                                <label>Web Output</label>
                                <label class="modal-option-card">
                                    <input type="radio" name="workflowWebDeployTarget" value="artifact" checked />
                                    <span>Downloadable artifact</span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="workflowWebDeployTarget" value="pages" />
                                    <span>Deploy to GitHub Pages</span>
                                </label>
                                <span class="field-desc">Pages deployment needs Settings &gt; Pages &gt; Source set to <strong>GitHub Actions</strong>.</span>
                            </div>
                        </div>
                    </div>

                    <!-- macOS options -->
                    <div class="modal-field" id="workflowMacosFields" hidden>
                        <label>macOS Package Format</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="radio" name="workflowDesktopPackageFormat" value="zip" checked />
                                <span>Zipped .app</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowDesktopPackageFormat" value="dmg" />
                                <span>DMG installer</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowDesktopPackageFormat" value="pkg" />
                                <span>PKG installer</span>
                            </label>
                        </div>
                        <span class="field-desc">Unsigned builds always succeed. The .pkg installs into <code>/Applications</code>; it ships unsigned even when the app is signed, because signing a .pkg needs a separate <em>Developer ID Installer</em> certificate.</span>

                        <label class="modal-option-card" style="margin-top: 8px;">
                            <input type="checkbox" id="workflowMacosSign" />
                            <strong>Code Sign the App (Developer ID)</strong>
                        </label>
                        <span class="field-desc" style="display: block; margin-top: 2px;">Does <strong>not</strong> create a certificate. You must already own a <strong>Developer ID Application</strong> certificate from your Apple Developer account ($99/year), exported as <code>.p12</code>.</span>
                        <label class="modal-option-card" style="margin-top: 8px;" id="workflowMacosNotarizeToggle">
                            <input type="checkbox" id="workflowMacosNotarize" />
                            <strong>Notarize with Apple (requires signing)</strong>
                        </label>
                        <span class="field-desc" style="display: block; margin-top: 2px;">Submits the build to Apple for review so Gatekeeper stops warning users. Needs a paid Apple Developer account and an app-specific password.</span>

                        <div class="secrets-notice-box" id="workflowMacosSecretsBox" hidden>
                            <h4><i class="fas fa-key"></i> Required GitHub Secrets for macOS:</h4>
                            <p style="margin: 0;">Add these in your GitHub repo: <strong>Settings &gt; Secrets and variables &gt; Actions</strong></p>
                            <ul style="margin: 0; padding-left: 20px;">
                                <li><code>MACOS_CERTIFICATE_BASE64</code>: Base64 of your Developer ID <code>.p12</code>.</li>
                                <li><code>MACOS_CERTIFICATE_PASSWORD</code>: Password set when exporting the <code>.p12</code>.</li>
                            </ul>
                            <div id="workflowMacosNotarizeSecrets" hidden>
                                <div style="font-weight: 600; margin-top: 8px;">Also required for notarization:</div>
                                <ul style="margin: 0; padding-left: 20px;">
                                    <li><code>APPLE_ID</code>: Your Apple Developer account email.</li>
                                    <li><code>APPLE_APP_SPECIFIC_PASSWORD</code>: An app-specific password from appleid.apple.com.</li>
                                    <li><code>APPLE_TEAM_ID</code>: Your 10-character Apple Team ID.</li>
                                </ul>
                            </div>
                            <div style="font-weight: 600; margin-top: 4px;">Export the certificate to Base64 (macOS/Linux):</div>
                            <div class="secrets-code-snippet">base64 -i DeveloperID.p12 | pbcopy</div>
                        </div>
                    </div>

                    <!-- Windows packaging + signing -->
                    <div class="modal-field" id="workflowWindowsSignFields" hidden>
                        <label>Windows Package Format</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="radio" name="workflowWindowsPackageFormat" value="zip" checked />
                                <span>Portable .zip</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowWindowsPackageFormat" value="inno" />
                                <span>Setup .exe (Inno Setup)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowWindowsPackageFormat" value="msix" />
                                <span>.msix package</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowWindowsPackageFormat" value="all" />
                                <span>All three</span>
                            </label>
                        </div>
                        <span class="field-desc">A Setup .exe installs into Program Files with a Start-menu entry and an uninstaller. The .msix package needs the <code>msix</code> dev dependency in your <code>pubspec.yaml</code>.</span>

                        <label class="modal-option-card" style="margin-top: 8px;">
                            <input type="checkbox" id="workflowWindowsSign" />
                            <strong>Code Sign the Build (Authenticode)</strong>
                        </label>
                        <span class="field-desc">Does <strong>not</strong> create a certificate. You must already own a <strong>code-signing certificate</strong> bought from a CA (DigiCert, Sectigo…) and exported as <code>.pfx</code>. Signs the built .exe and .dll files, the installer and the .msix.</span>

                        <div class="secrets-notice-box" id="workflowWindowsSecretsBox" hidden>
                            <h4><i class="fas fa-key"></i> Required GitHub Secrets for Windows Signing:</h4>
                            <p style="margin: 0;">Add these in your GitHub repo: <strong>Settings &gt; Secrets and variables &gt; Actions</strong></p>
                            <ul style="margin: 0; padding-left: 20px;">
                                <li><code>WINDOWS_PFX_BASE64</code>: Base64 of your <code>.pfx</code> code-signing certificate.</li>
                                <li><code>WINDOWS_PFX_PASSWORD</code>: Password protecting the <code>.pfx</code>.</li>
                            </ul>
                            <div style="font-weight: 600; margin-top: 4px;">Convert the certificate to Base64 (Windows PowerShell):</div>
                            <div class="secrets-code-snippet">[Convert]::ToBase64String([IO.File]::ReadAllBytes("path\\to\\certificate.pfx")) | Set-Clipboard</div>
                        </div>
                    </div>

                    <!-- Quality gate options -->
                    <div class="modal-field" id="workflowQualityFields" hidden>
                        <label>Quality Gate Checks</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowQualityEnforceFormat" checked />
                                <span>Enforce formatting (<code>dart format</code>)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowQualityFatalInfos" checked />
                                <span>Fail on infos (<code>--fatal-infos</code>)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowQualityFatalWarnings" checked />
                                <span>Fail on warnings (<code>--fatal-warnings</code>)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="checkbox" id="workflowQualityUploadCoverage" />
                                <span>Upload coverage report (<code>--coverage</code>)</span>
                            </label>
                        </div>
                        <span class="field-desc">Formatting, analysis and tests always run; the checkboxes only control strictness and the coverage artifact.</span>
                    </div>

                    <div class="modal-field workflow-layout-field" id="workflowLayoutField" hidden>
                        <div class="workflow-layout-heading">
                            <label>Workflow File Layout</label>
                            <span class="workflow-layout-badge">Both selected</span>
                        </div>
                        <span class="field-desc">Choose how APK and AAB builds are organized in GitHub Actions.</span>
                        <div class="workflow-layout-options" role="radiogroup" aria-label="Workflow file layout">
                            <label class="workflow-layout-option">
                                <input type="radio" name="workflowLayout" value="single" checked />
                                <span class="workflow-layout-copy">
                                    <strong>One coordinated workflow</strong>
                                    <small>Builds APK and AAB together in one run.</small>
                                    <code>build_android.yml</code>
                                </span>
                                <span class="workflow-layout-recommended">Recommended</span>
                            </label>
                            <label class="workflow-layout-option">
                                <input type="radio" name="workflowLayout" value="separate" />
                                <span class="workflow-layout-copy">
                                    <strong>Separate workflows</strong>
                                    <small>Run and retry APK or AAB independently.</small>
                                    <span class="workflow-file-list"><code>build_apk.yml</code><code>build_android.yml</code></span>
                                </span>
                            </label>
                        </div>
                    </div>

                    <!-- Build Limits -->
                    <div class="modal-options-grid">
                        <div class="modal-field">
                            <label for="workflowRetentionDays">Artifact Retention (Days)</label>
                            <input type="number" id="workflowRetentionDays" value="14" min="1" step="1" />
                            <span class="field-desc">Enter any positive number of days</span>
                        </div>
                        <div class="modal-field">
                            <label for="workflowTimeoutMinutes">Job Timeout (Minutes)</label>
                            <input type="number" id="workflowTimeoutMinutes" value="60" min="1" max="360" step="1" />
                            <span class="field-desc">Cancel the build after 1–360 minutes</span>
                        </div>
                    </div>

                    <div id="workflowAndroidOnlyFields">
                    <!-- Build Mode -->
                    <div class="modal-field">
                        <label>Build Mode</label>
                        <div class="modal-options-grid">
                            <label class="modal-option-card">
                                <input type="radio" name="workflowBuildMode" value="release" checked />
                                <span>Release (Production)</span>
                            </label>
                            <label class="modal-option-card">
                                <input type="radio" name="workflowBuildMode" value="debug" />
                                <span>Debug (Testing)</span>
                            </label>
                        </div>
                    </div>

                    <!-- Toolchain -->
                    <div class="modal-options-grid">
                        <div class="modal-field">
                            <label for="workflowFlutterVersion">Flutter SDK Version</label>
                            <select id="workflowFlutterVersion">
                                <option value="stable" selected>stable — latest stable release (recommended)</option>
                                <option value="beta">beta — preview release</option>
                                <option value="dev">dev — early preview</option>
                                <option value="master">master — bleeding edge</option>
                                <option value="custom">Specific version…</option>
                            </select>
                            <input type="text" id="workflowFlutterVersionCustom" placeholder="e.g. 3.24.0" hidden />
                            <span class="field-desc">Track a channel or pin an exact release. Defaults to <code>stable</code>.</span>
                        </div>
                        <div class="modal-field">
                            <label for="workflowJavaVersion">Java Version</label>
                            <select id="workflowJavaVersion">
                                <option value="17" selected>17 — AGP 8.x default</option>
                                <option value="21">21 — current LTS</option>
                                <option value="custom">Specific version…</option>
                            </select>
                            <input type="text" id="workflowJavaVersionCustom" placeholder="e.g. 17" hidden />
                            <span class="field-desc">Must satisfy your Gradle and Android Gradle Plugin requirements.</span>
                        </div>
                    </div>

                    <!-- Local machine reference -->
                    <div class="local-toolchain" id="localToolchainField">
                        <div class="local-toolchain-items">
                            <span class="local-toolchain-label">Local machine</span>
                            <span class="local-toolchain-item" id="localFlutterItem">
                                <span class="local-toolchain-name">Flutter</span>
                                <span class="local-toolchain-value" id="localFlutterValue">Checking…</span>
                                <button class="btn btn-quiet btn-sm" id="localFlutterChannelBtn" type="button" hidden>Use stable</button>
                                <button class="btn btn-quiet btn-sm" id="localFlutterVersionBtn" type="button" hidden>Use version</button>
                            </span>
                            <span class="local-toolchain-item" id="localJavaItem">
                                <span class="local-toolchain-name">JDK</span>
                                <span class="local-toolchain-value" id="localJavaValue">Checking…</span>
                                <button class="btn btn-quiet btn-sm" id="localJavaBtn" type="button" hidden>Use</button>
                            </span>
                        </div>
                        <button class="btn btn-quiet btn-sm local-toolchain-refresh" id="localToolchainRefreshBtn" type="button" aria-label="Re-read the versions installed on this machine" title="Re-read local versions">
                            <i class="fas fa-rotate"></i>
                        </button>
                        <p class="local-toolchain-note" id="localToolchainNote" hidden></p>
                    </div>

                    <details class="workflow-troubleshooting" id="workflowTroubleshootingSection">
                        <summary>
                            <span><i class="fas fa-screwdriver-wrench"></i> Build Troubleshooting &amp; Resource Controls</span>
                            <span class="workflow-active-badge" id="workflowTroubleshootingBadge">3 active</span>
                        </summary>
                        <div class="workflow-troubleshooting-body">
                            <p class="workflow-troubleshooting-intro">Optional fixes for NDK/CMake errors, runner memory kills, and slow dependency downloads.</p>

                            <div class="workflow-troubleshooting-card">
                                <label class="modal-option-card">
                                    <input type="checkbox" id="workflowUsePreinstalledNdk" checked />
                                    <strong>Use preinstalled Android NDK</strong>
                                </label>
                                <p class="workflow-option-help"><strong>Use when:</strong> GitHub reports <code>requires Android NDK ...</code> and that version already exists on Ubuntu 24.04.</p>
                                <div class="modal-field" id="workflowNdkVersionField">
                                    <label for="workflowPreinstalledNdkVersion">Preinstalled NDK Version</label>
                                    <input type="text" id="workflowPreinstalledNdkVersion" value="27.3.13750724" list="workflowPreinstalledNdkVersions" />
                                    <datalist id="workflowPreinstalledNdkVersions">
                                        <option value="27.3.13750724"></option>
                                        <option value="29.0.14206865"></option>
                                        <option value="30.0.16248370"></option>
                                    </datalist>
                                    <span class="field-desc">Copy the numeric value shown after “requires Android NDK”. On failure, CI lists every NDK installed on the runner.</span>
                                </div>
                            </div>

                            <div class="workflow-troubleshooting-card">
                                <label class="modal-option-card">
                                    <input type="checkbox" id="workflowInstallAndroidTools" />
                                    <strong>Install NDK and CMake before building</strong>
                                </label>
                                <p class="workflow-option-help"><strong>Use when:</strong> the required NDK or <code>CMake 'x.y.z'</code> is not found on the runner.</p>
                                <div class="modal-options-grid" id="workflowAndroidToolsInstallFields" hidden>
                                    <div class="modal-field">
                                        <label for="workflowInstalledNdkVersion">NDK Version</label>
                                        <input type="text" id="workflowInstalledNdkVersion" value="28.2.13676358" placeholder="e.g. 28.2.13676358" />
                                        <span class="field-desc">Copy the required version from the NDK mismatch error.</span>
                                    </div>
                                    <div class="modal-field">
                                        <label for="workflowCmakeVersion">CMake Version</label>
                                        <input type="text" id="workflowCmakeVersion" value="3.22.1" placeholder="e.g. 3.22.1" />
                                        <span class="field-desc">Copy the version quoted by the CMake not-found error.</span>
                                    </div>
                                </div>
                            </div>

                            <div class="workflow-troubleshooting-card">
                                <label class="modal-option-card">
                                    <input type="checkbox" id="workflowLimitGradleMemory" />
                                    <strong>Limit Gradle memory usage</strong>
                                </label>
                                <p class="workflow-option-help"><strong>Use when:</strong> logs show <code>Killed</code>, <code>exit code 137</code>, <code>OutOfMemoryError</code>, Java heap, or Metaspace errors.</p>
                                <div id="workflowGradleMemoryFields" hidden>
                                    <div class="modal-options-grid">
                                        <div class="modal-field">
                                            <label for="workflowGradleHeapMb">Maximum Heap (MB)</label>
                                            <input type="number" id="workflowGradleHeapMb" value="2048" min="512" max="6144" step="128" />
                                            <span class="field-desc">From 512 to 6144 MB</span>
                                        </div>
                                        <div class="modal-field">
                                            <label for="workflowGradleMetaspaceMb">Maximum Metaspace (MB)</label>
                                            <input type="number" id="workflowGradleMetaspaceMb" value="512" min="256" max="2048" step="128" />
                                            <span class="field-desc">From 256 to 2048 MB</span>
                                        </div>
                                        <div class="modal-field">
                                            <label for="workflowGradleWorkers">Maximum Workers</label>
                                            <input type="number" id="workflowGradleWorkers" value="2" min="1" max="4" step="1" />
                                            <span class="field-desc">From 1 to 4 workers</span>
                                        </div>
                                    </div>
                                    <div class="modal-options-grid">
                                        <label class="modal-option-card"><input type="checkbox" id="workflowDisableGradleParallel" checked /><span>Disable parallel execution</span></label>
                                        <label class="modal-option-card"><input type="checkbox" id="workflowDisableGradleDaemon" checked /><span>Disable Gradle daemon</span></label>
                                    </div>
                                </div>
                            </div>

                            <div class="workflow-troubleshooting-card">
                                <strong class="workflow-card-title">Dependency Caching</strong>
                                <label class="modal-option-card">
                                    <input type="checkbox" id="workflowFlutterCache" checked />
                                    <span>Flutter SDK &amp; Pub Cache</span>
                                </label>
                                <div class="modal-field">
                                    <label>Gradle Cache Provider</label>
                                    <label class="modal-option-card"><input type="radio" name="workflowGradleCacheProvider" value="setup-gradle" checked /><span>Gradle Setup Cache — Recommended</span></label>
                                    <label class="modal-option-card"><input type="radio" name="workflowGradleCacheProvider" value="setup-java" /><span>Java Setup Cache</span></label>
                                    <label class="modal-option-card"><input type="radio" name="workflowGradleCacheProvider" value="none" /><span>No Gradle Cache</span></label>
                                </div>
                                <span class="field-desc">Only one Gradle cache provider is generated, preventing cache conflicts.</span>
                            </div>
                        </div>
                    </details>

                    <!-- App Signing (Keystore) -->
                    <div class="modal-field">
                        <label class="modal-option-card" style="margin-top: 4px;">
                            <input type="checkbox" id="workflowEnableSigning" checked />
                            <strong>Configure App Signing (using GitHub Secrets)</strong>
                        </label>
                        <span class="field-desc">Unlike Windows and macOS, you can create the Android keystore yourself with <strong>Air Flutter: Create Android Signing Key</strong> — no purchase required.</span>
                    </div>

                    <!-- Secrets Instructions Notice Box (shown when signing is enabled) -->
                    <div class="secrets-notice-box" id="workflowSecretsBox">
                        <h4><i class="fas fa-key"></i> Required GitHub Secrets for Signing:</h4>
                        <p style="margin: 0;">Add these 4 secrets in your GitHub Repo: <strong>Settings &gt; Secrets and variables &gt; Actions</strong></p>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li><code>KEYSTORE_BASE64</code>: Base64 string of your <code>.jks</code> keystore.</li>
                            <li><code>KEYSTORE_PASSWORD</code>: Master keystore password.</li>
                            <li><code>KEY_ALIAS</code>: Key alias name (e.g. <code>upload</code>).</li>
                            <li><code>KEY_PASSWORD</code>: Private key password.</li>
                        </ul>
                        <div style="font-weight: 600; margin-top: 4px;">Convert Keystore to Base64 (Windows PowerShell):</div>
                        <div class="secrets-code-snippet">[Convert]::ToBase64String([IO.File]::ReadAllBytes("path\\\\to\\\\your-key.jks")) | Set-Clipboard</div>
                        <span style="font-size: 11px; color: var(--muted);">A complete guide (<code>SECRETS_SETUP.md</code>) will be generated inside your <code>.github</code> folder automatically.</span>
                    </div>

                    <div class="modal-field">
                        <label class="modal-option-card">
                            <input type="checkbox" id="workflowPublishToReleases" />
                            <span>Publish builds to GitHub Releases with a unique tag</span>
                        </label>
                        <span class="field-desc">Attaches the APK/AAB files to a tagged release after a successful build.</span>
                    </div>

                    <div class="workflow-release-settings" id="workflowReleaseSettings" hidden>
                        <div class="workflow-layout-heading">
                            <label>Release Naming</label>
                            <span class="workflow-layout-badge">Unique tags enforced</span>
                        </div>
                        <span class="field-desc">Choose where the release name and version come from, then select or customize each template.</span>

                        <div class="modal-options-grid">
                            <div class="modal-field">
                                <label for="workflowReleaseNameSource">App Name Source</label>
                                <select id="workflowReleaseNameSource">
                                    <option value="repository" selected>Repository Name (automatic)</option>
                                    <option value="custom">Custom Name</option>
                                    <option value="manual">Manual Run Input</option>
                                </select>
                            </div>
                            <div class="modal-field" id="workflowReleaseCustomNameField" hidden>
                                <label for="workflowReleaseCustomName">Custom App Name</label>
                                <input type="text" id="workflowReleaseCustomName" placeholder="e.g. My App" />
                            </div>
                            <div class="modal-field">
                                <label for="workflowReleaseVersionSource">Version Source</label>
                                <select id="workflowReleaseVersionSource">
                                    <option value="pubspec" selected>pubspec.yaml</option>
                                    <option value="run_number">GitHub Run Number</option>
                                    <option value="custom">Fixed Version</option>
                                    <option value="manual">Manual Run Input</option>
                                </select>
                            </div>
                            <div class="modal-field" id="workflowReleaseCustomVersionField" hidden>
                                <label for="workflowReleaseCustomVersion">Fixed Version</label>
                                <input type="text" id="workflowReleaseCustomVersion" placeholder="e.g. 1.2.0+15" />
                            </div>
                        </div>

                        <div class="modal-field">
                            <label for="workflowReleaseNameTemplate">Release Name Template</label>
                            <select id="workflowReleaseNameTemplate">
                                <option value="{app} v{version} (Build {run})" selected>{app} v{version} (Build {run})</option>
                                <option value="{app} - {version}">{app} - {version}</option>
                                <option value="{app} v{version}">{app} v{version}</option>
                                <option value="{app} - Build {run}">{app} - Build {run}</option>
                                <option value="{app} - {target} - {version}">{app} - {target} - {version}</option>
                                <option value="custom">Custom Template</option>
                            </select>
                            <input type="text" id="workflowReleaseNameCustomTemplate" value="{app} v{version} (Build {run})" hidden />
                        </div>

                        <div class="modal-field">
                            <label for="workflowReleaseTagTemplate">Tag Template</label>
                            <select id="workflowReleaseTagTemplate">
                                <option value="{slug}-v{version}-build-{run}-attempt-{attempt}" selected>{slug}-v{version}-build-{run}-attempt-{attempt}</option>
                                <option value="{slug}-v{version}">{slug}-v{version}</option>
                                <option value="{slug}-build-{run}">{slug}-build-{run}</option>
                                <option value="v{version}">v{version}</option>
                                <option value="custom">Custom Template</option>
                            </select>
                            <input type="text" id="workflowReleaseTagCustomTemplate" value="{slug}-v{version}-build-{run}-attempt-{attempt}" hidden />
                            <span class="field-desc">Missing {run} and {attempt} values are appended automatically to prevent duplicate tags.</span>
                        </div>

                        <div class="modal-field">
                            <label for="workflowArtifactNameTemplate">Artifact Name Template</label>
                            <select id="workflowArtifactNameTemplate">
                                <option value="{slug}-{target}-v{version}-build-{run}" selected>{slug}-{target}-v{version}-build-{run}</option>
                                <option value="{slug}-{target}-{version}">{slug}-{target}-{version}</option>
                                <option value="{slug}-{mode}-{target}-build-{run}">{slug}-{mode}-{target}-build-{run}</option>
                                <option value="custom">Custom Template</option>
                            </select>
                            <input type="text" id="workflowArtifactNameCustomTemplate" value="{slug}-{target}-v{version}-build-{run}" hidden />
                        </div>

                        <div class="modal-field workflow-latest-release-field" id="workflowLatestReleaseField" hidden>
                            <label>Latest Release Target</label>
                            <span class="field-desc">Controls which separate GitHub Release receives the <strong>Latest</strong> badge. The other release is still published normally.</span>
                            <div class="modal-options-grid" role="radiogroup" aria-label="Latest release target">
                                <label class="modal-option-card">
                                    <input type="radio" name="workflowLatestReleaseTarget" value="apk" checked />
                                    <span><strong>APK</strong> — Default</span>
                                </label>
                                <label class="modal-option-card">
                                    <input type="radio" name="workflowLatestReleaseTarget" value="aab" />
                                    <span><strong>AAB</strong></span>
                                </label>
                            </div>
                            <div class="workflow-latest-release-hint">
                                <i class="fas fa-circle-info"></i>
                                <span>Use APK when users download and install the app directly. Choose AAB when the bundle should represent the primary store release.</span>
                            </div>
                        </div>

                        <div class="workflow-release-preview" aria-live="polite">
                            <strong>Preview</strong>
                            <span>Release: <code id="workflowReleaseNamePreview"></code></span>
                            <span>Tag: <code id="workflowReleaseTagPreview"></code></span>
                            <span>Artifact: <code id="workflowArtifactNamePreview"></code></span>
                        </div>
                        <span class="field-desc">Variables: {app}, {slug}, {version}, {build}, {fullVersion}, {run}, {attempt}, {target}, {mode}, {branch}</span>
                    </div>
                    </div>
                </div>
                <div class="modal-foot">
                    <button class="btn btn-quiet" id="cancelWorkflowModalBtn" type="button">Cancel</button>
                    <button class="btn btn-primary" id="generateWorkflowSubmitBtn" type="button">
                        <i class="fas fa-magic"></i> Generate Workflow
                    </button>
                </div>
                </div>
${getWebCicdPaneHtml()}
            </div>
        </div>`;
}
