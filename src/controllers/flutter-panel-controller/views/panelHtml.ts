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
import { getBuildRunnerViewHtml } from './tabs/buildRunnerViewHtml';
import { getIconSplashViewHtml } from './tabs/iconSplashViewHtml';
import { getDeviceEnvironmentViewHtml } from './tabs/deviceEnvironmentViewHtml';
import { getLocalizationViewHtml } from './tabs/localizationViewHtml';
import { getSslDoctorViewHtml } from './tabs/sslDoctorViewHtml';
import { LOCALHOST_BRIDGE_PRESETS } from '../../../domain/localhost-bridge';
import { buildContentSecurityPolicy, contentSecurityPolicyMeta, createNonce } from './webviewCsp';
import { escapeHtml } from './htmlEscape';
import { readVendorCss } from './vendorCss';

/**
 * Generates the full HTML markup for the main Air Flutter panel webview.
 */
export function getPanelWebviewContent(
  context: vscode.ExtensionContext,
  panel: vscode.WebviewPanel,
  extensionVersion: string
): string {
  // A fresh nonce per render: only the scripts this document was built with
  // may run, so injected markup cannot execute even if something slipped
  // through escaping.
  const nonce = createNonce();
  const csp = buildContentSecurityPolicy({ cspSource: panel.webview.cspSource, nonce });
  const mediaPath = path.join(context.extensionPath, 'media');
  const themeUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'theme.css')));
  const componentsUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'components.css')));
  const modalsUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'modals.css')));
  const stepperUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'stepper.css')));
  const compatUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'compat.css')));
  const signingKeyCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'signing-key.css')));
  const assetAssistantCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'asset-assistant.css')));
  const codeCleanupCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'code-cleanup.css')));
  const permissionManagerCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'permission-manager.css')));
  const appStateCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'app-state.css')));
  const deepLinkCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'deep-link-studio.css')));
  const localhostBridgeCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'localhost-bridge.css')));
  const mcpHubCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'mcp-hub.css')));
  const storageInspectorCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'storage-inspector.css')));
  const debugOverlaysCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'debug-overlays.css')));
  const mockGpsCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'mock-gps.css')));
  const apkSizeCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'apk-size.css')));
  const pubHealthCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'pub-health.css')));
  const buildRunnerCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'build-runner.css')));
  const iconSplashCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'icon-splash.css')));
  const deviceEnvironmentCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'device-environment.css')));
  const localizationCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'localization.css')));
  const sslDoctorCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'ssl-doctor.css')));
  const panelNavCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'panel-nav.css')));
  const appIdentityCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'app-identity.css')));
  const airFlutterCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'air-flutter.css')));
  const workflowModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'workflowModule.js')));
  const flavorsModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'flavorsModule.js')));
  const appIdentityModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'appIdentityModule.js')));
  const proxyModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'proxyModule.js')));
  const recorderModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'recorderModule.js')));
  const agentScaffoldModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'agentScaffoldModule.js')));
  const compatAuditUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'compat', 'compatAuditView.js')));
  const compatConfigUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'compat', 'compatConfigView.js')));
  const compatDoctorModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'compatDoctorModule.js')));
  const signingKeyModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'signingKeyModule.js')));
  const assetAssistantModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'assetAssistantModule.js')));
  const codeCleanupModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'codeCleanupModule.js')));
  const permissionManagerModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'permissionManagerModule.js')));
  const appStateModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'appStateModule.js')));
  const deepLinkModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'deepLinkStudioModule.js')));
  const localhostBridgeModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'localhostBridgeModule.js')));
  const mirrorSetupModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mirrorSetupModule.js')));
  const mcpHubModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mcpHubModule.js')));
  const storageInspectorModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'storageInspectorModule.js')));
  const debugOverlaysModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'debugOverlaysModule.js')));
  const mockGpsModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mockGpsModule.js')));
  const apkSizeModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'apkSizeModule.js')));
  const pubHealthModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'pubHealthModule.js')));
  const buildRunnerModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'buildRunnerModule.js')));
  const iconSplashModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplashModule.js')));
  const deviceEnvironmentModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'deviceEnvironmentModule.js')));
  const localizationModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'localizationModule.js')));
  const sslDoctorModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'sslDoctorModule.js')));
  const panelNavModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'panelNavModule.js')));
  const modalControllerModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'modalControllerModule.js')));
  const scriptUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'air-flutter.js')));
  const localhostPresetButtons = LOCALHOST_BRIDGE_PRESETS
    .map(port => `<button type="button" data-localhost-port="${port}">${port}</button>`)
    .join('');

  const panelCssFiles = [
    'theme.css',
    'components.css',
    'modals.css',
    'stepper.css',
    'compat.css',
    'signing-key.css',
    'asset-assistant.css',
    'code-cleanup.css',
    'permission-manager.css',
    'app-state.css',
    'deep-link-studio.css',
    'localhost-bridge.css',
    'mcp-hub.css',
    'storage-inspector.css',
    'debug-overlays.css',
    'mock-gps.css',
    'apk-size.css',
    'pub-health.css',
    'build-runner.css',
    'icon-splash.css',
    'device-environment.css',
    'localization.css',
    'ssl-doctor.css',
    'panel-nav.css',
    'app-identity.css'
  ];

  let embeddedPanelCss = '';
  for (const fileName of panelCssFiles) {
    try {
      const fullPath = path.join(mediaPath, 'css', fileName);
      if (fs.existsSync(fullPath)) {
        embeddedPanelCss += `/* --- ${fileName} --- */\n` + fs.readFileSync(fullPath, 'utf8') + '\n';
      }
    } catch {}
  }
  try {
    const airCssPath = path.join(mediaPath, 'air-flutter.css');
    if (fs.existsSync(airCssPath)) {
      embeddedPanelCss += `/* --- air-flutter.css --- */\n` + fs.readFileSync(airCssPath, 'utf8') + '\n';
    }
  } catch {}

  // The icon font ships with the extension: inlined here with its font files
  // resolved to this webview's own resource URIs, so nothing is fetched.
  try {
    embeddedPanelCss += '/* --- vendor/fontawesome --- */\n' + readVendorCss(mediaPath, 'fontawesome/css/all.min.css', panel.webview) + '\n';
  } catch {}

  return `<!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        ${contentSecurityPolicyMeta(csp)}
        <title>Air Flutter - Wireless Debug &amp; Run</title>
        <script nonce="${nonce}">
            (function () {
                try {
                    if (localStorage.getItem('airFlutterDarkMode') === 'true') {
                        document.documentElement.classList.add('dark-mode');
                    }
                } catch (e) {}
            })();
        </script>
        <style id="air-flutter-bundled-css">
            /* Anti-FOUC critical styling: match editor theme immediately */
            html {
                background: var(--vscode-editor-background, #0A1013);
                color: var(--vscode-editor-foreground, #E4EDF0);
            }
            body {
                background: var(--paper, var(--vscode-editor-background, #0A1013));
                color: var(--ink, var(--vscode-editor-foreground, #E4EDF0));
                font-family: 'Barlow', 'Segoe UI', system-ui, -apple-system, sans-serif;
            }
            ${embeddedPanelCss}
        </style>
        <link rel="preload" as="style" href="${themeUri}">
        <link href="${themeUri}" rel="stylesheet">
        <link href="${componentsUri}" rel="stylesheet">
        <link href="${modalsUri}" rel="stylesheet">
        <link href="${stepperUri}" rel="stylesheet">
        <link href="${compatUri}" rel="stylesheet">
        <link href="${signingKeyCssUri}" rel="stylesheet">
        <link href="${assetAssistantCssUri}" rel="stylesheet">
        <link href="${codeCleanupCssUri}" rel="stylesheet">
        <link href="${permissionManagerCssUri}" rel="stylesheet">
        <link href="${appStateCssUri}" rel="stylesheet">
        <link href="${deepLinkCssUri}" rel="stylesheet">
        <link href="${localhostBridgeCssUri}" rel="stylesheet">
        <link href="${mcpHubCssUri}" rel="stylesheet">
        <link href="${storageInspectorCssUri}" rel="stylesheet">
        <link href="${debugOverlaysCssUri}" rel="stylesheet">
        <link href="${mockGpsCssUri}" rel="stylesheet">
        <link href="${apkSizeCssUri}" rel="stylesheet">
        <link href="${pubHealthCssUri}" rel="stylesheet">
        <link href="${buildRunnerCssUri}" rel="stylesheet">
        <link href="${iconSplashCssUri}" rel="stylesheet">
        <link href="${deviceEnvironmentCssUri}" rel="stylesheet">
        <link href="${localizationCssUri}" rel="stylesheet">
        <link href="${sslDoctorCssUri}" rel="stylesheet">
        <link href="${panelNavCssUri}" rel="stylesheet">
        <link href="${appIdentityCssUri}" rel="stylesheet">
        <link href="${airFlutterCssUri}" rel="stylesheet">
        <!-- No CDN: the icon font is vendored under media/vendor and inlined
             above, and the prose font falls back to the system stack. -->
    </head>
    <body aria-busy="true">
        <div id="panelInitialLoading" class="panel-initial-loading" role="status" aria-live="polite" aria-label="Loading Air Flutter">
            <div class="panel-initial-loading-mark" aria-hidden="true">
                <span class="panel-initial-loading-spinner"></span>
                <span class="panel-initial-loading-prompt">&gt;_</span>
            </div>
            <strong>Loading Air Flutter</strong>
            <span>Reading workspace and device state…</span>
        </div>
        <div id="panelStartupError" class="panel-startup-error" role="alert" hidden></div>
        <div class="ff-shell" inert>
            <header class="ff-masthead">
                <div class="ff-brand">
                    <svg class="ff-mark" width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
                        <rect x="1" y="1" width="30" height="30" rx="7" fill="currentColor" fill-opacity="0.04" stroke="currentColor" stroke-width="1.25" stroke-opacity="0.25"></rect>
                        <path d="M9.5 9.5 L16 16 L9.5 22.5" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></path>
                        <path d="M19 22.5 H23.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"></path>
                    </svg>
                    <div>
                        <div class="ff-wordmark">Air Flutter</div>
                        <div class="ff-tagline">Wireless debug &amp; run</div>
                    </div>
                </div>
                <div class="ff-masthead-actions">
                    <span class="ff-version" title="Running extension version">v${escapeHtml(extensionVersion)}</span>
                    <button class="btn btn-quiet" id="darkModeToggle" type="button" title="Toggle theme">
                        <i class="fas fa-moon"></i> Dark
                    </button>
                </div>
            </header>

            <nav class="ff-nav" aria-label="Air Flutter tools">
                <div class="ff-nav-bar">
                    <div class="ff-jump">
                        <i class="fas fa-magnifying-glass ff-jump-icon" aria-hidden="true"></i>
                        <input id="panelJumpInput" class="ff-jump-input" type="text" autocomplete="off" spellcheck="false"
                            placeholder="Jump to a tool — devices, icon, localization, ssl…" aria-label="Jump to a tool"
                            aria-expanded="false" aria-controls="panelJumpResults" role="combobox"
                            aria-autocomplete="list" aria-activedescendant="">
                        <kbd class="ff-jump-kbd" aria-hidden="true">/</kbd>
                        <div id="panelJumpResults" class="ff-jump-results" role="listbox" aria-label="Matching tools" hidden></div>
                    </div>
                    <button class="ff-refresh-btn" id="panelRefreshBtn" type="button" aria-label="Refresh Workspace" title="Refresh Workspace">
                        <i class="fas fa-rotate" aria-hidden="true"></i>
                        <span class="ff-refresh-label">Refresh</span>
                    </button>
                </div>

                <div class="ff-tabs" role="tablist" aria-label="Air Flutter tools">
                    <div class="ff-tab-group" role="presentation">
                        <span class="ff-tab-group-label" aria-hidden="true">Device</span>
                        <button class="ff-tab is-active" type="button" role="tab" aria-selected="true" data-panel-tab="workspace">Workspace</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="device-env">Device Sandbox</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="ssl-proxy">SSL &amp; Proxy</button>
                    </div>
                    <div class="ff-tab-group" role="presentation">
                        <span class="ff-tab-group-label" aria-hidden="true">Build</span>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="build-runner">Build Runner</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="icon-splash">Icon &amp; Splash</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="localization">Localization</button>
                    </div>
                    <div class="ff-tab-group" role="presentation">
                        <span class="ff-tab-group-label" aria-hidden="true">Ship</span>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="cleanup">Code Cleanup</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="assets">Assets &amp; Media</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="permissions">Permissions</button>
                        <button class="ff-tab" type="button" role="tab" aria-selected="false" data-panel-tab="deep-links">Deep Links</button>
                    </div>
                </div>
            </nav>

            <div data-panel-view="workspace">
            <div class="ff-grid">
                <!-- Devices -->
                <section class="ff-col" aria-label="Devices">
                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Devices</h2>
                            <button class="link-btn" id="refreshDevicesBtn" type="button">Refresh</button>
                        </div>

                        <div class="ff-group ff-attached">
                            <div class="ff-subhead">
                                <h3>Phones attached</h3>
                                <span class="ff-pill" id="attachedPhonesCount">0</span>
                            </div>
                            <p class="pair-hint">Every tool acts on the phone marked <strong>Using</strong>. Pick another one here to switch, and the choice is remembered.</p>
                            <div class="devices-list attached-list" id="attachedPhonesList" role="radiogroup" aria-label="Phones attached">
                                <p class="empty"><i class="fas fa-mobile-screen"></i><span>No phone connected — connect one above to start</span></p>
                            </div>
                        </div>

                        <div class="ff-group">
                            <div class="ff-subhead">
                                <h3>Over USB</h3>
                                <button class="icon-btn" id="refreshUsbDevicesBtn" type="button" title="Rescan USB" aria-label="Rescan USB">
                                    <i class="fas fa-rotate"></i>
                                </button>
                            </div>
                            <div class="devices-list" id="usbDevicesList">
                                <p class="empty"><i class="fas fa-usb"></i><span>No cable needed for wireless debugging. Plug one in only if you want the cable, or if this network blocks discovery.</span></p>
                            </div>
                        </div>

                        <div class="ff-group" aria-label="Pair without a cable">
                            <div class="ff-subhead">
                                <h3>Pair without a cable</h3>
                                <span class="ff-pill">Android 11+</span>
                            </div>
                            <p class="pair-hint">On the phone: Developer options &gt; Wireless debugging &gt; Pair device with pairing code. It shows an address, a port and a 6-digit code, and both stay valid only while that dialog is open. Those four fields are all this needs: no cable, and no phone has to appear in a list first.</p>
                            <div class="pair-grid">
                                <label class="pair-field" for="pairHostInput">
                                    <span>Phone address</span>
                                    <input id="pairHostInput" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="192.168.1.20">
                                </label>
                                <label class="pair-field" for="pairPortInput">
                                    <span>Pairing port</span>
                                    <input id="pairPortInput" type="text" inputmode="numeric" autocomplete="off" placeholder="37123">
                                </label>
                                <label class="pair-field" for="pairCodeInput">
                                    <span>6-digit code</span>
                                    <input id="pairCodeInput" type="text" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="123456">
                                </label>
                                <label class="pair-field" for="pairConnectPortInput">
                                    <span>Debug port after pairing</span>
                                    <input id="pairConnectPortInput" type="text" inputmode="numeric" autocomplete="off" placeholder="5555">
                                </label>
                            </div>
                            <button class="btn btn-primary btn-block" id="pairDeviceBtn" type="button">
                                <i class="fas fa-link"></i> Pair and connect
                            </button>
                            <div id="pairStatusLine" class="pair-status" role="status" aria-live="polite"></div>
                        </div>

                        <div class="ff-group">
                            <div class="ff-subhead">
                                <h3>On this network</h3>
                            </div>
                            <div class="devices-list" id="networkDevicesList">
                                <p class="empty"><i class="fas fa-wifi"></i><span>Nothing found yet. You do not need a cable: turn on Wireless debugging and pair with the four fields above.</span></p>
                            </div>
                        </div>

                        <div class="ff-group">
                            <div class="ff-subhead">
                                <h3>Connected</h3>
                            </div>
                            <div class="devices-list" id="devicesList">
                                <p class="empty"><i class="fas fa-mobile-screen"></i><span>No phone connected — connect one above to start</span></p>
                            </div>
                        </div>

                        <div class="ff-group">
                            <div class="ff-subhead">
                                <h3>Mirroring</h3>
                            </div>
                            <button class="btn btn-quiet btn-block" id="stopMirrorBtn" type="button" disabled title="No active screen mirroring session">
                                <i class="fas fa-stop"></i> Stop mirroring
                            </button>
                            <button class="btn btn-quiet btn-block" id="setScrcpyPathBtn" type="button">
                                <i class="fas fa-desktop"></i> Locate scrcpy
                            </button>
                            <button class="btn btn-quiet btn-block" type="button" data-air-action="showTroubleshootingGuide">
                                <i class="fas fa-tools"></i> Device setup guide
                            </button>
                        </div>
                    </div>

                    <div class="ff-section localhost-bridge" aria-label="Localhost Bridge">
                        <div class="ff-section-head">
                            <h2>Localhost Bridge</h2>
                            <button class="link-btn" id="refreshLocalhostBridgeBtn" type="button">Refresh</button>
                        </div>
                        <p class="localhost-bridge-help">Give a selected phone access to a port running on this computer — no cable, no manual commands.</p>
                        <label class="localhost-bridge-field" for="localhostBridgeDevice">
                            <span>Target device</span>
                            <select id="localhostBridgeDevice"><option value="">No online device</option></select>
                        </label>
                        <div class="localhost-presets" aria-label="Quick port presets">
                            ${localhostPresetButtons}
                        </div>
                        <form id="localhostBridgeForm" class="localhost-custom-row">
                            <input id="localhostBridgePort" type="number" min="1" max="65535" step="1" inputmode="numeric" placeholder="Custom port" aria-label="Custom localhost port">
                            <button class="btn btn-primary" type="submit">Link</button>
                        </form>
                        <div class="localhost-active-head">
                            <span>Active forwards</span>
                            <button class="link-btn link-danger" id="removeAllLocalhostBridgesBtn" type="button">Remove all</button>
                        </div>
                        <div id="localhostBridgeRules" class="localhost-rules" aria-live="polite"><p class="empty">No active forwards</p></div>
                    </div>
                </section>

                <!-- Commands and activity -->
                <section class="ff-col" aria-label="Flutter commands">
                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Flutter commands</h2>
                            <span class="ff-section-note">workspace</span>
                        </div>

                        <div class="cmd-groups" id="flutterCommandsGrid">
                            <details class="ff-group cmd-group-disclosure" open>
                                <summary class="ff-subhead">
                                    <h3>Run &amp; build</h3>
                                    <i class="fas fa-chevron-down cmd-group-caret"></i>
                                </summary>
                                <div class="cmd-list">
                                    <button class="cmd" type="button" data-command="runApp" data-air-action="executeFlutterCommand" data-air-arg="runApp">
                                        <i class="cmd-icon fas fa-play"></i>
                                        <span><span class="cmd-label">Run app</span><span class="cmd-run">flutter run</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="runFlutterDoctor" data-air-action="executeFlutterCommand" data-air-arg="runFlutterDoctor">
                                        <i class="cmd-icon fas fa-stethoscope"></i>
                                        <span><span class="cmd-label">Flutter doctor</span><span class="cmd-run">flutter doctor</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="getPackages" data-air-action="executeFlutterCommand" data-air-arg="getPackages">
                                        <i class="cmd-icon fas fa-download"></i>
                                        <span><span class="cmd-label">Get packages</span><span class="cmd-run">flutter pub get</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="upgradePackages" data-air-action="executeFlutterCommand" data-air-arg="upgradePackages">
                                        <i class="cmd-icon fas fa-arrow-up"></i>
                                        <span><span class="cmd-label">Upgrade packages</span><span class="cmd-run">flutter pub upgrade</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="buildAPK" data-air-action="executeFlutterCommand" data-air-arg="buildAPK">
                                        <i class="cmd-icon fas fa-box"></i>
                                        <span><span class="cmd-label">Build APK</span><span class="cmd-run">flutter build apk</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="buildAAB" data-air-action="executeFlutterCommand" data-air-arg="buildAAB">
                                        <i class="cmd-icon fas fa-cubes"></i>
                                        <span><span class="cmd-label">Build app bundle</span><span class="cmd-run">flutter build appbundle</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="installApk" data-air-action="executeFlutterCommand" data-air-arg="installApk">
                                        <i class="cmd-icon fas fa-file-arrow-up"></i>
                                        <span><span class="cmd-label">Install APK</span><span class="cmd-run">pm install --user 0 -r</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="cleanProject" data-air-action="executeFlutterCommand" data-air-arg="cleanProject">
                                        <i class="cmd-icon fas fa-broom"></i>
                                        <span><span class="cmd-label">Clean project</span><span class="cmd-run">flutter clean</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                </div>
                            </details>

                            <details class="ff-group cmd-group-disclosure">
                                <summary class="ff-subhead">
                                    <h3>On device</h3>
                                    <i class="fas fa-chevron-down cmd-group-caret"></i>
                                </summary>
                                <div class="cmd-list">
                                    <button class="cmd" type="button" data-command="sendText" data-air-action="executeFlutterCommand" data-air-arg="sendText">
                                        <i class="cmd-icon fas fa-keyboard"></i>
                                        <span><span class="cmd-label">Send text</span><span class="cmd-run">paste to phone</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" id="screenRecordBtn" type="button" data-command="toggleRecording">
                                        <i class="cmd-icon fas fa-video"></i>
                                        <span><span class="cmd-label">Record Screen</span><span class="cmd-run">record phone MP4</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="mockGpsModal" data-air-action="openMockGpsModal">
                                        <i class="cmd-icon fas fa-location-dot"></i>
                                        <span><span class="cmd-label">Mock GPS Studio</span><span class="cmd-run">mock coordinates &amp; routes</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="debugOverlaysModal" data-air-action="openDebugOverlaysModal">
                                        <i class="cmd-icon fas fa-layer-group"></i>
                                        <span><span class="cmd-label">Debug Overlays</span><span class="cmd-run">Debug Paint, Perf &amp; Slow-mo</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                </div>
                            </details>

                            <details class="ff-group cmd-group-disclosure">
                                <summary class="ff-subhead">
                                    <h3>Inspect &amp; automate</h3>
                                    <i class="fas fa-chevron-down cmd-group-caret"></i>
                                </summary>
                                <div class="cmd-list">
                                    <button class="cmd" type="button" data-command="compatDoctorModal" data-air-action="openCompatDoctorModal">
                                        <i class="cmd-icon fas fa-stethoscope"></i>
                                        <span><span class="cmd-label">Compat Doctor</span><span class="cmd-run">Gradle, AGP, Java &amp; iOS</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="proxyModal" data-air-action="openProxyModal">
                                        <i class="cmd-icon fas fa-network-wired"></i>
                                        <span><span class="cmd-label">Proxy &amp; DNS</span><span class="cmd-run">network inspector</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="storageInspectorModal" data-air-action="openStorageInspectorModal">
                                        <i class="cmd-icon fas fa-database"></i>
                                        <span><span class="cmd-label">Storage Inspector</span><span class="cmd-run">SharedPreferences &amp; SQLite</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="mcpHubModal" data-air-action="openMcpHubModal">
                                        <i class="cmd-icon fas fa-plug"></i>
                                        <span><span class="cmd-label">MCP Hub</span><span class="cmd-run">AI agent MCP servers</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="agentScaffoldModal" data-air-action="openAgentScaffoldModal">
                                        <i class="cmd-icon fas fa-robot"></i>
                                        <span><span class="cmd-label">Agent Engine</span><span class="cmd-run">AI sub-agents &amp; teams</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                </div>
                            </details>

                            <details class="ff-group cmd-group-disclosure">
                                <summary class="ff-subhead">
                                    <h3>Release &amp; ship</h3>
                                    <i class="fas fa-chevron-down cmd-group-caret"></i>
                                </summary>
                                <div class="cmd-list">
                                    <button class="cmd" type="button" data-command="generateWorkflow" data-air-action="openWorkflowModal">
                                        <i class="cmd-icon fab fa-github"></i>
                                        <span><span class="cmd-label">GitHub Workflow</span><span class="cmd-run">CI/CD APK Builder</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="signingKey" data-air-action="openSigningKeyModal">
                                        <i class="cmd-icon fas fa-key"></i>
                                        <span><span class="cmd-label">Signing Key Studio</span><span class="cmd-run">create Android upload key</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="flavorsModal" data-air-action="openFlavorsModal">
                                        <i class="cmd-icon fas fa-layer-group"></i>
                                        <span><span class="cmd-label">Flutter Flavors</span><span class="cmd-run">manage, run &amp; build</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="appIdentityModal" data-air-action="openAppIdentityModal">
                                        <i class="cmd-icon fas fa-fingerprint"></i>
                                        <span><span class="cmd-label">App Identity</span><span class="cmd-run">app id &amp; name across platforms</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="apkSizeModal" data-air-action="openApkSizeModal">
                                        <i class="cmd-icon fas fa-boxes-packing"></i>
                                        <span><span class="cmd-label">Size Analyzer</span><span class="cmd-run">APK/AAB binary composition</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                    <button class="cmd" type="button" data-command="pubHealthModal" data-air-action="openPubHealthModal">
                                        <i class="cmd-icon fas fa-stethoscope"></i>
                                        <span><span class="cmd-label">Pub Health</span><span class="cmd-run">dependencies &amp; outdated check</span></span>
                                        <i class="cmd-go fas fa-arrow-right"></i>
                                    </button>
                                </div>
                            </details>
                        </div>
                    </div>

                    <div class="ff-section" aria-label="Reset app state">
                        <div class="ff-section-head">
                            <h2>Reset app state</h2>
                            <button class="link-btn" id="pickAppPackageBtn" type="button">Package</button>
                        </div>
                        <p class="app-state-pkg" id="appStatePackage" data-state="empty">detecting package…</p>
                        <div class="app-state-actions">
                            <button class="btn btn-primary btn-block" id="inspectAppStorageBtn" type="button" data-air-action="openStorageInspectorModal">
                                <i class="fas fa-folder-tree"></i> Explore &amp; Edit Storage
                            </button>
                            <button class="btn btn-quiet btn-block" id="clearAppCacheBtn" type="button">
                                <i class="fas fa-broom"></i> Clear cache
                            </button>
                            <button class="btn btn-quiet btn-block" id="resetAppDatabasesBtn" type="button">
                                <i class="fas fa-database"></i> Reset database
                            </button>
                            <button class="btn btn-danger btn-block" id="factoryResetAppBtn" type="button">
                                <i class="fas fa-triangle-exclamation"></i> Factory reset (pm clear)
                            </button>
                        </div>
                        <p class="app-state-help">Wipes cache, databases or the whole sandbox over ADB — no reinstall needed. A confirmation is required before anything is erased.</p>
                        <p class="app-state-status" id="appStateStatus" role="status" hidden></p>
                    </div>

                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Activity</h2>
                            <button class="link-btn" id="clearStatusBtn" type="button">Clear log</button>
                        </div>
                        <div class="log" id="statusMessages" role="log" aria-live="polite">
                            <p class="log-empty">Waiting for the extension host…</p>
                        </div>
                    </div>
                </section>
            </div>
            </div>

            <section data-panel-view="deep-links" hidden aria-label="Deep Link and Intent Studio">
                <div class="deep-link-layout">
                    <div class="ff-section deep-link-console">
                        <div class="ff-section-head">
                            <div>
                                <h2>Deep Link &amp; Intent Studio</h2>
                                <p class="deep-link-kicker">android.intent.action.VIEW</p>
                            </div>
                            <span class="ff-section-note">ADB · am start -W</span>
                        </div>

                        <form id="deepLinkForm" class="deep-link-form">
                            <label class="deep-link-field deep-link-field-wide" for="deepLinkUriInput">
                                <span>URL / URI</span>
                                <input id="deepLinkUriInput" class="deep-link-input mono" type="text" spellcheck="false" autocomplete="off" placeholder="myapp://products/42" required>
                            </label>

                            <label class="deep-link-field" for="deepLinkSuggestionSelect">
                                <span>Detected in AndroidManifest.xml</span>
                                <select id="deepLinkSuggestionSelect" class="deep-link-input">
                                    <option value="">No detected links yet</option>
                                </select>
                            </label>

                            <label class="deep-link-field" for="deepLinkDeviceSelect">
                                <span>Target device</span>
                                <select id="deepLinkDeviceSelect" class="deep-link-input">
                                    <option value="">Use active device</option>
                                </select>
                            </label>

                            <label class="deep-link-field deep-link-field-wide" for="deepLinkPackageInput">
                                <span>Package <em>optional · limits resolution</em></span>
                                <input id="deepLinkPackageInput" class="deep-link-input mono" type="text" spellcheck="false" autocomplete="off" placeholder="com.example.app">
                            </label>

                            <button class="btn btn-primary deep-link-dispatch" id="deepLinkDispatchBtn" type="submit">
                                <i class="fas fa-paper-plane"></i> Dispatch to Phone
                            </button>
                        </form>

                        <div id="deepLinkResult" class="deep-link-result" role="status" aria-live="polite" data-state="idle">
                            <span class="deep-link-result-mark">READY</span>
                            <span>Enter a URI, then dispatch it to a connected Android device.</span>
                        </div>
                    </div>

                    <aside class="deep-link-library">
                        <div class="ff-section">
                            <div class="ff-section-head"><h2>Recent</h2><span class="ff-section-note">workspace · 10 max</span></div>
                            <div id="deepLinkRecentList" class="deep-link-list"><p class="empty">No links dispatched yet</p></div>
                        </div>
                        <div class="ff-section">
                            <div class="ff-section-head"><h2>Named presets</h2><span class="ff-section-note">global</span></div>
                            <div class="deep-link-save-row">
                                <input id="deepLinkPresetName" class="deep-link-input" type="text" maxlength="80" placeholder="Product Details">
                                <button id="deepLinkSavePresetBtn" class="btn btn-quiet" type="button">Save current</button>
                            </div>
                            <div id="deepLinkPresetList" class="deep-link-list"><p class="empty">No saved presets</p></div>
                        </div>
                    </aside>
                </div>
            </section>

            <section data-panel-view="assets" hidden aria-label="Assets and media">
                <div class="asset-assistant-layout">
                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Assets &amp; Media</h2>
                            <span class="ff-section-note">assets/</span>
                        </div>
                        <div class="asset-actions">
                            <button class="btn btn-primary btn-block" id="scanSyncAssetsBtn" type="button">
                                <i class="fas fa-arrows-rotate"></i> Scan &amp; Sync Pubspec
                            </button>
                            <button class="btn btn-quiet btn-block" id="generateAssetConstantsBtn" type="button">
                                <i class="fas fa-code"></i> Generate Asset Constants
                            </button>
                        </div>

                        <div id="assetDropZone" class="asset-dropzone">
                            <i class="fas fa-cloud-arrow-up asset-dropzone-icon"></i>
                            <div class="asset-dropzone-text">
                                <span>Drop assets here or</span>
                                <label class="btn btn-quiet btn-xs asset-browse-btn">
                                    <input type="file" id="assetFileInput" multiple accept="image/*,.svg,.ttf,.otf,.woff,.woff2" hidden>
                                    <span>Browse</span>
                                </label>
                            </div>
                        </div>

                        <p class="asset-help">Smart Flutter asset manager with 2x/3x resolution awareness, instant WebP optimization, 1-click widget snippet copy, and bulk unused cleanup.</p>
                        <p class="asset-status" id="assetAssistantStatus" role="status">Open this tab to scan the current Flutter project.</p>
                    </div>

                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Asset file tree</h2>
                            <span class="ff-section-note">size audit</span>
                        </div>
                        <div class="asset-summary" id="assetAssistantSummary">
                            <span><strong>0</strong> files</span>
                        </div>

                        <div class="asset-toolbar">
                            <div class="asset-search-row">
                                <div class="asset-search-wrapper">
                                    <i class="fas fa-magnifying-glass"></i>
                                    <input type="text" id="assetSearchInput" class="asset-search-input" placeholder="Search by name or path...">
                                    <button type="button" id="assetSearchClearBtn" class="asset-search-clear" aria-label="Clear asset search" hidden>&times;</button>
                                </div>
                                <div class="asset-sort-wrapper">
                                    <select id="assetSortSelect" class="asset-sort-select" title="Sort assets">
                                        <option value="name-asc">Name (A-Z)</option>
                                        <option value="name-desc">Name (Z-A)</option>
                                        <option value="size-desc">Size (Largest first)</option>
                                        <option value="size-asc">Size (Smallest first)</option>
                                        <option value="usage-desc">Usage (Most used)</option>
                                        <option value="usage-asc">Usage (Least used)</option>
                                    </select>
                                </div>
                            </div>
                            <div class="asset-filter-pills">
                                <button type="button" class="asset-filter-pill is-active" data-asset-filter="all">All</button>
                                <button type="button" class="asset-filter-pill" data-asset-filter="unused">Unused</button>
                                <button type="button" class="asset-filter-pill" data-asset-filter="warnings">Warnings</button>
                                <button type="button" class="asset-filter-pill" data-asset-filter="undeclared">Undeclared</button>
                                <details class="asset-filter-more">
                                    <summary class="asset-filter-pill asset-filter-more-summary">Type <i class="fas fa-chevron-down"></i></summary>
                                    <div class="asset-filter-more-menu">
                                        <button type="button" class="asset-filter-pill" data-asset-filter="image">Images</button>
                                        <button type="button" class="asset-filter-pill" data-asset-filter="svg">SVGs</button>
                                        <button type="button" class="asset-filter-pill" data-asset-filter="font">Fonts</button>
                                    </div>
                                </details>
                            </div>
                        </div>

                        <div id="assetBulkBar" class="asset-bulk-bar" hidden>
                            <div class="asset-bulk-info">
                                <label class="asset-select-all-label">
                                    <input type="checkbox" id="assetSelectAllCheckbox">
                                    <span id="assetSelectedCount">0 selected</span>
                                </label>
                                <span id="assetSelectedSize" class="asset-selected-size"></span>
                            </div>
                            <div class="asset-bulk-actions">
                                <button type="button" id="bulkAddToPubspecBtn" class="btn btn-primary btn-xs" disabled>
                                    <i class="fas fa-plus"></i> Add Selected to pubspec.yaml
                                </button>
                                <button type="button" id="bulkDeleteBtn" class="btn btn-danger btn-xs" disabled>
                                    <i class="fas fa-trash"></i> Delete Selected
                                </button>
                                <button type="button" id="bulkCompressBtn" class="btn btn-quiet btn-xs" disabled>
                                    <i class="fas fa-compress"></i> Convert to WebP
                                </button>
                            </div>
                        </div>

                        <div class="asset-tree" id="assetFileTree">
                            <p class="empty"><i class="fas fa-folder-tree"></i><span>Waiting for asset scan</span></p>
                        </div>
                    </div>
                </div>

                <div id="assetHoverPopover" class="asset-hover-popover" hidden></div>

                <div id="assetImportModal" class="asset-modal-overlay" hidden role="dialog" aria-modal="true" aria-labelledby="assetImportTitle">
                    <div class="asset-modal-content">
                        <div class="asset-modal-head">
                            <h3 id="assetImportTitle"><i class="fas fa-file-import"></i> Import Assets</h3>
                            <button type="button" class="asset-modal-close" id="assetImportCloseBtn" aria-label="Close import dialog">&times;</button>
                        </div>
                        <div class="asset-modal-body">
                            <label class="asset-modal-label">
                                <span>Target Folder:</span>
                                <select id="assetImportFolderSelect" class="deep-link-input">
                                    <option value="assets/images">assets/images</option>
                                    <option value="assets/icons">assets/icons</option>
                                    <option value="assets/fonts">assets/fonts</option>
                                    <option value="assets">assets/</option>
                                </select>
                            </label>
                            <div class="asset-import-select-toolbar" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <label class="asset-select-all-label" style="cursor:pointer; display:flex; align-items:center; gap:6px; font-size:12px;">
                                    <input type="checkbox" id="assetImportSelectAllCheckbox" checked>
                                    <span>Select All</span>
                                </label>
                                <span id="assetImportSelectionSummary" class="ff-section-note" style="font-size:11px;"></span>
                            </div>
                            <div id="assetImportFileList" class="asset-import-file-list"></div>
                        </div>
                        <div class="asset-modal-foot">
                            <button type="button" class="btn btn-quiet" id="assetImportCancelBtn">Cancel</button>
                            <button type="button" class="btn btn-primary" id="assetImportConfirmBtn">Import &amp; Sync</button>
                        </div>
                    </div>
                </div>
            </section>

            <section data-panel-view="cleanup" hidden aria-label="Code cleanup">
                <div class="cleanup-toolbar">
                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Code Cleanup</h2>
                            <span class="ff-section-note">static analysis</span>
                        </div>
                        <button class="btn btn-primary btn-block" id="runCodeCleanupBtn" type="button">
                            <i class="fas fa-magnifying-glass-chart"></i> Scan Code &amp; Packages
                        </button>
                        <p class="asset-help">Uses Dart Analyzer plus project import-graph checks. Package findings are suggestions because some plugins are used from native configuration.</p>
                        <p class="asset-status" id="codeCleanupStatus" role="status">Run a scan to find cleanup candidates.</p>
                    </div>
                    <div class="ff-section cleanup-summary" id="codeCleanupSummary">
                        <span><strong>0</strong> findings</span>
                    </div>
                </div>
                <div class="ff-section cleanup-results" id="codeCleanupResults">
                    <p class="empty"><i class="fas fa-code"></i><span>Waiting for code cleanup scan</span></p>
                </div>
            </section>

            <section data-panel-view="permissions" hidden aria-label="Permissions">
                <!-- Mode Switcher: Manifest vs Live Runtime -->
                <div class="permission-mode-nav" role="tablist">
                    <button class="permission-mode-tab is-active" id="permModeManifestTab" type="button" role="tab" aria-selected="true">
                        <i class="fas fa-file-code"></i> Project Declarations (Manifest / Plist)
                    </button>
                    <button class="permission-mode-tab" id="permModeRuntimeTab" type="button" role="tab" aria-selected="false">
                        <i class="fas fa-toggle-on"></i> Live App (Runtime Permissions)
                    </button>
                </div>

                <!-- 1. Manifest / Plist Declarations View -->
                <div id="permissionManifestView" class="permission-manager-layout">
                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2 id="permissionHeading">Android Permissions</h2>
                            <span class="ff-section-note" id="permissionTargetBadge">AndroidManifest.xml</span>
                        </div>
                        <div class="permission-platform-tabs" role="tablist" aria-label="Platform selection">
                            <button class="permission-platform-tab is-active" id="permPlatformAndroidBtn" type="button" role="tab" aria-selected="true" data-perm-platform="android">
                                <i class="fab fa-android"></i> Android
                            </button>
                            <button class="permission-platform-tab" id="permPlatformIosBtn" type="button" role="tab" aria-selected="false" data-perm-platform="ios">
                                <i class="fab fa-apple"></i> iOS
                            </button>
                        </div>
                        <button class="btn btn-primary btn-block" id="addPermissionsBtn" type="button" disabled>
                            <i class="fas fa-plus"></i> <span id="addPermissionsBtnText">Add to Manifest</span>
                        </button>
                        <p class="permission-help" id="permissionHelpText">Select one or more permissions. Permissions already declared in AndroidManifest.xml cannot be selected again.</p>
                        <p class="permission-status" id="permissionStatus" role="status">Open this tab to inspect permissions.</p>
                    </div>

                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Permission catalog</h2>
                            <span class="ff-section-note" id="permissionSelectedBadge">multi-select</span>
                        </div>
                        <div class="permission-search-wrapper">
                            <i class="fas fa-search permission-search-icon"></i>
                            <input type="search" class="permission-search-input" id="permissionSearchInput" placeholder="Search permissions (e.g. camera, location, storage)..." autocomplete="off" spellcheck="false" />
                        </div>
                        <div class="permission-chips-bar" id="permissionCategoryChips" role="toolbar" aria-label="Category filters">
                            <!-- Populated dynamically: All, Network, Camera, etc. -->
                        </div>
                        <div class="permission-catalog" id="permissionCatalog">
                            <p class="empty"><i class="fas fa-shield-halved"></i><span>Waiting for manifest pre-check</span></p>
                        </div>
                    </div>
                </div>

                <!-- 2. Live App Runtime Permissions View -->
                <div id="permissionRuntimeView" class="permission-runtime-layout" hidden>
                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Live App Target</h2>
                            <span class="ff-section-note" id="runtimeDeviceBadge">Device connected</span>
                        </div>
                        <p class="runtime-intro">
                            Inspect, grant, or revoke permissions on the running application in real-time via ADB.
                        </p>
                        <div class="path-picker-row runtime-query-row">
                            <label class="sr-only" for="runtimePackageIdInput">Application package ID</label>
                            <input type="text" id="runtimePackageIdInput" placeholder="Application Package ID (e.g. com.example.app)" style="flex: 1;" />
                            <button class="btn btn-primary" id="refreshRuntimePermsBtn" type="button">
                                <i class="fas fa-rotate"></i> Query
                            </button>
                        </div>
                        <div class="runtime-toolbar">
                            <span id="runtimePermissionsStatusText" class="runtime-status-text">Click Query to read live permissions.</span>
                            <div class="runtime-bulk-actions">
                                <button class="btn btn-quiet btn-sm" id="grantAllRuntimePermsBtn" type="button" disabled aria-label="Grant all runtime permissions on the target package" title="Grant all runtime permissions">
                                    <i class="fas fa-check-double"></i> Grant All
                                </button>
                                <button class="btn btn-quiet btn-sm" id="revokeAllRuntimePermsBtn" type="button" disabled aria-label="Revoke all runtime permissions on the target package" title="Revoke all runtime permissions">
                                    <i class="fas fa-ban"></i> Revoke All
                                </button>
                            </div>
                        </div>
                    </div>

                    <div class="ff-section">
                        <div class="ff-section-head">
                            <h2>Runtime Permissions</h2>
                            <span class="ff-section-note" id="runtimePermCountBadge">0 found</span>
                        </div>
                        <div class="permission-search-wrapper" style="margin-bottom: 8px;">
                            <i class="fas fa-search permission-search-icon"></i>
                            <input type="search" class="permission-search-input" id="runtimePermSearchInput" placeholder="Filter runtime permissions (e.g. camera, location)..." autocomplete="off" spellcheck="false" />
                        </div>
                        <div class="runtime-permissions-list" id="runtimePermissionsList" style="max-height: 400px; overflow-y: auto;">
                            <p class="empty"><i class="fas fa-toggle-on"></i><span>Enter or query package ID to inspect permissions</span></p>
                        </div>
                    </div>
                </div>
            </section>
${getBuildRunnerViewHtml()}
${getIconSplashViewHtml()}
${getDeviceEnvironmentViewHtml()}
${getLocalizationViewHtml()}
${getSslDoctorViewHtml()}

            <footer class="ff-footer">
                <span>Built by <a href="https://www.linkedin.com/in/ahmed-shaban-front-cross" target="_blank" rel="noreferrer">Ahmed Shaban</a></span>
                <div class="ff-footer-links">
                    <a href="https://www.linkedin.com/in/ahmed-shaban-front-cross" target="_blank" rel="noreferrer"><i class="fab fa-linkedin"></i> LinkedIn</a>
                    <a href="https://ahmed-shaban-dev.vercel.app" target="_blank" rel="noreferrer"><i class="fas fa-globe"></i> Portfolio</a>
                </div>
            </footer>
        </div>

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

        <script nonce="${nonce}">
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

            /**
             * Run one action named by a data-air-action attribute.
             *
             * The panel is served under a Content-Security-Policy that forbids
             * inline event handlers, so markup no longer carries onclick:
             * each button names its action and this one delegated listener
             * resolves it against the real webview instance, then the bridge.
             */
            window.airFlutterRunAction = function (action, arg) {
                const app = window.airFlutterApp;
                const bridge = window.airFlutter;
                if (action === 'executeFlutterCommand') {
                    if (app && typeof app.executeFlutterCommand === 'function') {
                        app.executeFlutterCommand(arg);
                        return;
                    }
                    if (bridge && typeof bridge.executeFlutterCommand === 'function') {
                        bridge.executeFlutterCommand(arg);
                    }
                    return;
                }
                if (app && typeof app[action] === 'function') {
                    app[action](arg);
                    return;
                }
                if (bridge && typeof bridge[action] === 'function') {
                    bridge[action](arg);
                    return;
                }
                if (typeof window[action] === 'function') {
                    window[action](arg);
                }
            };

            document.addEventListener('click', function (event) {
                const target = event.target;
                const el = target && target.closest ? target.closest('[data-air-action]') : null;
                if (!el) {
                    return;
                }
                const arg = el.getAttribute('data-air-arg');
                window.airFlutterRunAction(el.getAttribute('data-air-action'), arg === null ? undefined : arg);
            });

            // Feature modules send hydration requests during construction, before DOMContentLoaded.
            if (typeof acquireVsCodeApi !== 'undefined') {
                window.vscode = acquireVsCodeApi();
            } else {
                // The document was rendered outside VS Code (a harness, or the
                // HTML opened on its own). Keep the bridge wired so a harness
                // that collects messages still sees them, and mark the document
                // when nothing at all is listening.
                window.vscode = {
                    postMessage: function (message) {
                        if (typeof window.__post === 'function') {
                            window.__post(message);
                            return;
                        }
                        document.body.classList.add('no-vscode-api');
                        console.log('Air Flutter (no host):', message && message.command);
                    },
                    getState: function () { return {}; },
                    setState: function () {}
                };
            }

            window.addEventListener('DOMContentLoaded', () => {
                document.body.classList.add('js-loaded');

                const darkModeToggle = document.getElementById('darkModeToggle');
                const isDarkMode = localStorage.getItem('airFlutterDarkMode') === 'true';
                if (isDarkMode) {
                    document.documentElement.classList.add('dark-mode');
                    document.body.classList.add('dark-mode');
                    if (darkModeToggle) {
                        darkModeToggle.innerHTML = '<i class="fas fa-sun"></i> Light';
                    }
                }

                if (darkModeToggle) {
                    const syncToggleLabel = function (isDark) {
                        // The label names the action, which never changes; the
                        // pressed state carries whether dark mode is currently on.
                        darkModeToggle.innerHTML = '<i class="fas fa-moon"></i> Dark mode';
                        darkModeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
                        darkModeToggle.title = isDark ? 'Dark mode on — click to switch to light' : 'Dark mode off — click to switch to dark';
                    };
                    syncToggleLabel(document.documentElement.classList.contains('dark-mode'));
                    darkModeToggle.addEventListener('click', function () {
                        document.documentElement.classList.toggle('dark-mode');
                        document.body.classList.toggle('dark-mode');
                        const isDark = document.documentElement.classList.contains('dark-mode');
                        localStorage.setItem('airFlutterDarkMode', isDark);
                        syncToggleLabel(isDark);
                    });
                }
            });
        </script>

        <script src="${workflowModuleUri}" nonce="${nonce}"></script>
        <script src="${flavorsModuleUri}" nonce="${nonce}"></script>
        <script src="${appIdentityModuleUri}" nonce="${nonce}"></script>
        <script src="${proxyModuleUri}" nonce="${nonce}"></script>
        <script src="${recorderModuleUri}" nonce="${nonce}"></script>
        <script src="${agentScaffoldModuleUri}" nonce="${nonce}"></script>
        <script src="${compatAuditUri}" nonce="${nonce}"></script>
        <script src="${compatConfigUri}" nonce="${nonce}"></script>
        <script src="${compatDoctorModuleUri}" nonce="${nonce}"></script>
        <script src="${signingKeyModuleUri}" nonce="${nonce}"></script>
        <script src="${assetAssistantModuleUri}" nonce="${nonce}"></script>
        <script src="${codeCleanupModuleUri}" nonce="${nonce}"></script>
        <script src="${permissionManagerModuleUri}" nonce="${nonce}"></script>
        <script src="${appStateModuleUri}" nonce="${nonce}"></script>
        <script src="${deepLinkModuleUri}" nonce="${nonce}"></script>
        <script src="${localhostBridgeModuleUri}" nonce="${nonce}"></script>
        <script src="${mcpHubModuleUri}" nonce="${nonce}"></script>
        <script src="${mirrorSetupModuleUri}" nonce="${nonce}"></script>
        <script src="${storageInspectorModuleUri}" nonce="${nonce}"></script>
        <script src="${debugOverlaysModuleUri}" nonce="${nonce}"></script>
        <script src="${mockGpsModuleUri}" nonce="${nonce}"></script>
        <script src="${apkSizeModuleUri}" nonce="${nonce}"></script>
        <script src="${pubHealthModuleUri}" nonce="${nonce}"></script>
        <script src="${buildRunnerModuleUri}" nonce="${nonce}"></script>
        <script src="${iconSplashModuleUri}" nonce="${nonce}"></script>
        <script src="${deviceEnvironmentModuleUri}" nonce="${nonce}"></script>
        <script src="${localizationModuleUri}" nonce="${nonce}"></script>
        <script src="${sslDoctorModuleUri}" nonce="${nonce}"></script>
        <script src="${panelNavModuleUri}" nonce="${nonce}"></script>
        <script src="${modalControllerModuleUri}" nonce="${nonce}"></script>
        <script src="${scriptUri}" nonce="${nonce}"></script>
        <script nonce="${nonce}">
            // A panel whose script never ran used to sit behind its loading cover
            // forever: the guard only added a class no stylesheet read, so the
            // only thing on screen was the masthead and a spinner. Whatever
            // happens, this gets the cover out of the way and says what went
            // wrong, so a blank panel can never be the whole story again.
            (function () {
                var overlay = document.getElementById('panelInitialLoading');
                var shell = document.querySelector('.ff-shell');
                var banner = document.getElementById('panelStartupError');
                var shown = false;

                function reveal(message) {
                    if (overlay && !overlay.hidden) {
                        overlay.hidden = true;
                    }
                    if (shell) {
                        shell.removeAttribute('inert');
                        shell.inert = false;
                    }
                    document.body.setAttribute('aria-busy', 'false');
                    if (banner && message && !shown) {
                        shown = true;
                        banner.hidden = false;
                        banner.textContent = message;
                    }
                }

                window.__airFlutterRevealPanel = reveal;

                if (!window.airFlutterApp) {
                    document.body.classList.add('script-error');
                    var failure = window.__airFlutterStartupError;
                    var detail = failure && (failure.message || String(failure));
                    reveal(
                        'Air Flutter could not start its panel script' +
                        (detail ? ': ' + detail : '') +
                        '. Open Developer Tools (Help > Toggle Developer Tools) and read the first red error in Console.'
                    );
                    return;
                }

                window.addEventListener('error', function (event) {
                    reveal('Air Flutter hit an error while starting: ' + ((event && event.message) || 'unknown error'));
                });
                window.addEventListener('unhandledrejection', function (event) {
                    var reason = event && event.reason;
                    reveal('Air Flutter hit an error while starting: ' + ((reason && (reason.message || reason)) || 'unknown error'));
                });

                // The cover is cleared by the host's first status message. If that
                // message never comes, the panel still has to become usable.
                setTimeout(function () {
                    if (overlay && !overlay.hidden) {
                        reveal('Air Flutter is taking longer than usual to read the workspace and device state. The panel is shown anyway; use Refresh once the phone settles.');
                    }
                }, 15000);
            })();
        </script>
    </body>
    </html>`;
}
