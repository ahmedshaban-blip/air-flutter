/**
 * The panel document head.
 *
 * Owns the anti-FOUC critical styling, the dark-mode bootstrap, the ordered local
 * stylesheets and the deferred remote font/CDN links. Extracted verbatim from
 * panelHtml.ts; the generated document must stay byte-identical.
 */
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export function getPanelDocumentHead(
  context: vscode.ExtensionContext,
  panel: vscode.WebviewPanel
): string {
  const mediaPath = path.join(context.extensionPath, 'media');

  const themeUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'theme.css')));
  const componentsUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'components.css')));
  const modalsUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'modals.css')));
  // Loaded immediately after modals.css so the moved rules keep their place in the cascade.
  const modalsComponentsUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'modals-components.css')));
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
  // Loaded immediately after icon-splash.css so the moved rules keep their place in the cascade.
  const iconSplashAssetsCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'icon-splash-assets.css')));
  const deviceEnvironmentCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'device-environment.css')));
  const localizationCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'localization.css')));
  const sslDoctorCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'ssl-doctor.css')));
  const panelNavCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'panel-nav.css')));
  const appIdentityCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'css', 'app-identity.css')));
  const airFlutterCssUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'air-flutter.css')));

  const panelCssFiles = [
    'theme.css',
    'components.css',
    'modals.css',
    'modals-components.css',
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
    'icon-splash-assets.css',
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

  return `<!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Air Flutter - Wireless Debug &amp; Run</title>
        <script>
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
        <link rel="stylesheet" href="${modalsComponentsUri}">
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
        <link rel="stylesheet" href="${iconSplashAssetsCssUri}">
        <link href="${deviceEnvironmentCssUri}" rel="stylesheet">
        <link href="${localizationCssUri}" rel="stylesheet">
        <link href="${sslDoctorCssUri}" rel="stylesheet">
        <link href="${panelNavCssUri}" rel="stylesheet">
        <link href="${appIdentityCssUri}" rel="stylesheet">
        <link href="${airFlutterCssUri}" rel="stylesheet">
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
        <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet" media="print" onload="this.media='all'">
        <noscript>
            <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
            <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet">
        </noscript>
    </head>`;
}
