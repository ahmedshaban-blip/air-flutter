import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { getWorkflowModalHtml } from './modals/workflowModalHtml';
import { getFlavorsModalHtml } from './modals/flavorsModalHtml';
import { getAppIdentityModalHtml } from './modals/appIdentityModalHtml';import { getProxyModalHtml } from './modals/proxyModalHtml';
import { getMirrorSetupModalHtml } from './modals/mirrorSetupModalHtml';
import { getAgentScaffoldModalHtml } from './modals/agentScaffoldModalHtml';
import { getCompatDoctorModalHtml } from './modals/compatDoctorModalHtml';
import { getMcpHubModalHtml } from './modals/mcpHubModalHtml';
import { getSigningKeyModalHtml } from './modals/signingKeyModalHtml';
import { getStorageInspectorModalHtml } from './modals/storageInspectorModalHtml';
import { getDebugOverlaysModalHtml } from './modals/debugOverlaysModalHtml';
import { getMockGpsModalHtml } from './modals/mockGpsModalHtml';
import { getApkSizeModalHtml } from './modals/apkSizeModalHtml';
import { getPubHealthModalHtml } from './modals/pubHealthModalHtml';
import { getActiveDeviceSwitchModalHtml } from './modals/activeDeviceSwitchModalHtml';
import { getBuildRunnerViewHtml } from './tabs/buildRunnerViewHtml';
import { getIconSplashViewHtml } from './tabs/iconSplashViewHtml';
import { getDeviceEnvironmentViewHtml } from './tabs/deviceEnvironmentViewHtml';
import { getLocalizationViewHtml } from './tabs/localizationViewHtml';
import { getSslDoctorViewHtml } from './tabs/sslDoctorViewHtml';
import { LOCALHOST_BRIDGE_PRESETS } from '../../../domain/localhost-bridge';
import { getPanelDocumentHead } from './panel/panelDocumentHead';
import { getPanelLoadingOverlayHtml } from './panel/panelLoadingOverlayHtml';
import { getPanelShellHtml } from './panel/panelShellHtml';
import { getPanelScriptTags } from './panel/panelScriptTags';

/**
 * Generates the full HTML markup for the main Air Flutter panel webview.
 */
export function getPanelWebviewContent(
  context: vscode.ExtensionContext,
  panel: vscode.WebviewPanel,
  extensionVersion: string
): string {
  const mediaPath = path.join(context.extensionPath, 'media');
  const localhostPresetButtons = LOCALHOST_BRIDGE_PRESETS
    .map(port => `<button type="button" data-localhost-port="${port}">${port}</button>`)
    .join('');

  return `${getPanelDocumentHead(context, panel)}
    <body aria-busy="true">
${getPanelLoadingOverlayHtml()}
${getPanelShellHtml({ localhostPresetButtons, extensionVersion })}

        <div class="toast-stack">
            <div id="successToast" class="toast is-success" role="status">
                <div class="toast-head">
                    <span>Success</span>
                    <button class="toast-close" type="button" aria-label="Dismiss"><i class="fas fa-xmark"></i></button>
                </div>
                <div class="toast-body" id="successToastBody"></div>
            </div>
            <div id="errorToast" class="toast is-error" role="alert">
                <div class="toast-head">
                    <span>Error</span>
                    <button class="toast-close" type="button" aria-label="Dismiss"><i class="fas fa-xmark"></i></button>
                </div>
                <div class="toast-body" id="errorToastBody"></div>
            </div>
        </div>

        <div id="globalOperationIndicator" class="global-operation-indicator" role="status" aria-live="polite">
            <span class="global-operation-spinner" aria-hidden="true"></span>
            <span id="globalOperationLabel">Loading device state…</span>
        </div>

${getWorkflowModalHtml()}
${getFlavorsModalHtml()}
${getAppIdentityModalHtml()}
${getProxyModalHtml()}
${getAgentScaffoldModalHtml()}
${getCompatDoctorModalHtml()}
${getMcpHubModalHtml()}
${getSigningKeyModalHtml()}
${getMirrorSetupModalHtml()}
${getStorageInspectorModalHtml()}
${getDebugOverlaysModalHtml()}
${getMockGpsModalHtml()}
${getApkSizeModalHtml()}
${getPubHealthModalHtml()}
${getActiveDeviceSwitchModalHtml()}

        <script>
            // Define the bridge IMMEDIATELY, not inside DOMContentLoaded.
            // The inline onclick attributes (e.g. airFlutter.openMcpHubModal())
            // resolve against window.airFlutter, and a deferred definition is
            // not guaranteed to have run before the user can click. Keeping it
            // synchronous removes that race entirely.
            window.airFlutter = {
                // The real webview instance is exposed as window.airFlutterApp
                // by air-flutter.js. Bridge methods delegate to it so the
                // mixed-in module implementations are actually invoked
                // instead of the bridge calling itself.
                executeFlutterCommand: function (commandId) {
                    if (window.vscode) {
                        window.vscode.postMessage({
                            command: 'runFlutterCommand',
                            commandId: commandId
                        });
                    }
                },
                stopMirroring: function () {
                    if (window.vscode) {
                        window.vscode.postMessage({ command: 'stopMirroring' });
                    }
                },
                openWorkflowModal: function () {
                    this.delegate('openWorkflowModal', 'openWorkflowModal');
                },
                openSigningKeyModal: function () {
                    this.delegate('openSigningKeyModal', 'openSigningKeyModal');
                },
                openFlavorsModal: function () {
                    this.delegate('openFlavorsModal', 'openFlavorsModal');
                },
                openAppIdentityModal: function () {
                    this.delegate('openAppIdentityModal', 'openAppIdentityModal');
                },
                openProxyModal: function () {
                    this.delegate('openProxyModal', 'openProxyModal');
                },
                toggleRecording: function () {
                    if (window.vscode) {
                        window.vscode.postMessage({ command: 'toggleScreenRecording' });
                    }
                },
                openAgentScaffoldModal: function () {
                    this.delegate('openAgentScaffoldModal', 'openAgentScaffoldModal');
                },
                openCompatDoctorModal: function () {
                    this.delegate('openCompatDoctorModal', 'openCompatDoctorModal');
                },
                openMcpHubModal: function () {
                    this.delegate('openMcpHub', 'openMcpHubModal');
                },
                openStorageInspectorModal: function (packageId) {
                    const app = window.airFlutterApp;
                    if (app && typeof app.openStorageInspectorModal === 'function') {
                        app.openStorageInspectorModal(packageId);
                        return;
                    }
                    if (window.vscode) {
                        window.vscode.postMessage({ command: 'openStorageInspectorModal', packageId: packageId });
                    }
                },
                openDebugOverlaysModal: function () {
                    this.delegate('openDebugOverlaysModal', 'openDebugOverlaysModal');
                },
                openMockGpsModal: function () {
                    this.delegate('openMockGpsModal', 'openMockGpsModal');
                },
                openApkSizeModal: function () {
                    this.delegate('openApkSizeModal', 'openApkSizeModal');
                },
                openPubHealthModal: function () {
                    this.delegate('openPubHealthModal', 'openPubHealthModal');
                },
                toggleDebugPaint: function () {
                    if (window.vscode) window.vscode.postMessage({ command: 'toggleDebugOverlay', overlay: 'debugPaint' });
                },
                togglePerformanceOverlay: function () {
                    if (window.vscode) window.vscode.postMessage({ command: 'toggleDebugOverlay', overlay: 'performanceOverlay' });
                },
                toggleSlowAnimations: function () {
                    if (window.vscode) window.vscode.postMessage({ command: 'toggleDebugOverlay', overlay: 'slowAnimations' });
                },
                toggleRepaintRainbow: function () {
                    if (window.vscode) window.vscode.postMessage({ command: 'toggleDebugOverlay', overlay: 'repaintRainbow' });
                },
                selectTab: function (tabName) {
                    const app = window.airFlutterApp;
                    if (app && typeof app.selectPanelTab === 'function') {
                        app.selectPanelTab(tabName);
                        return;
                    }
                    if (window.vscode) {
                        window.vscode.postMessage({ command: 'selectTab', tab: tabName });
                    }
                },
                selectPanelTab: function (tabName) {
                    this.selectTab(tabName);
                },
                closeImportModal: function () {
                    const app = window.airFlutterApp;
                    if (app && typeof app.closeImportModal === 'function') {
                        app.closeImportModal();
                        return;
                    }
                    const modal = document.getElementById('assetImportModal');
                    if (modal) modal.hidden = true;
                },

                /**
                 * Call a method on the real webview instance when it exists,
                 * otherwise fall back to asking the extension host to open the
                 * corresponding panel.
                 *
                 * @param method  method name on window.airFlutterApp
                 * @param command fallback host message command
                 */
                delegate: function (method, command) {
                    const app = window.airFlutterApp;
                    if (app && typeof app[method] === 'function') {
                        app[method]();
                        return;
                    }
                    if (window.vscode) {
                        window.vscode.postMessage({ command: command });
                    }
                }
            };

            window.showTroubleshootingGuide = function () {
                if (window.vscode) {
                    window.vscode.postMessage({ command: 'showTroubleshootingGuide' });
                }
            };

            // Feature modules send hydration requests during construction, before DOMContentLoaded.
            if (typeof acquireVsCodeApi !== 'undefined') {
                try {
                    window.vscode = window.vscode || acquireVsCodeApi();
                } catch (error) {
                    console.error('acquireVsCodeApi failed; continuing without the host bridge', error);
                }
            } else {
                document.body.classList.add('no-vscode-api');
            }

            window.addEventListener('DOMContentLoaded', () => {
                document.body.classList.add('js-loaded');

                const darkModeToggle = document.getElementById('darkModeToggle');
                const isDarkMode = localStorage.getItem('airFlutterDarkMode') === 'true';
                if (isDarkMode) {
                    document.documentElement.classList.add('dark-mode');
                    document.body.classList.add('dark-mode');

                }

                if (darkModeToggle) {
                    const syncToggleLabel = function (isDark) {
                        // Rule: the label and the icon both name the mode the panel is
                        // currently in, so they can never disagree with what is on screen.
                        darkModeToggle.innerHTML = isDark
                            ? '<i class="fas fa-moon"></i> Dark mode'
                            : '<i class="fas fa-sun"></i> Light mode';
                        darkModeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
                        darkModeToggle.title = isDark
                            ? 'Dark mode is on — click to switch to light'
                            : 'Light mode is on — click to switch to dark';
                    };
                    syncToggleLabel(document.documentElement.classList.contains('dark-mode'));
                    darkModeToggle.addEventListener('click', function () {
                        // The editor puts vscode-dark / vscode-light on the body, so the
                        // user's choice has to be an explicit override in both directions,
                        // not just the absence of dark-mode.
                        const nextDark = !document.documentElement.classList.contains('dark-mode');
                        [document.documentElement, document.body].forEach(function (el) {
                            el.classList.toggle('dark-mode', nextDark);
                            el.classList.toggle('light-mode', !nextDark);
                        });
                        const isDark = nextDark;
                        localStorage.setItem('airFlutterDarkMode', isDark);
                        syncToggleLabel(isDark);
                    });
                }
            });
        </script>

${getPanelScriptTags(context, panel)}
    </body>
    </html>`;
}
