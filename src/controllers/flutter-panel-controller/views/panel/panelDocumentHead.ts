/**
 * The panel document head.
 *
 * Owns the content security policy, the dark-mode bootstrap and the panel's
 * stylesheet. Every font and icon face it references is bundled in media/, so
 * the document issues no network request: no Google Fonts, no CDN.
 *
 * The stylesheet is inlined, not linked. A linked sheet only paints if the
 * host serves it, and a host that answers a .css request with a MIME type the
 * browser refuses to parse (or with 401/404 for the webview resource) makes
 * the panel paint with whatever was inlined and nothing else: no component
 * styles, no icons, and the loading overlay sitting in the text flow instead of
 * over the panel. Inlining the generated bundle (scripts/build-panel-css.js)
 * makes the panel look the same whatever the host does with linked resources.
 *
 * The critical block stays in front of it: it is the small first-paint subset
 * and the safety net for an install whose bundle file is missing.
 */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { getInlinedPanelCss } from './panelCssBundle';

export function getPanelDocumentHead(
  context: vscode.ExtensionContext,
  panel: vscode.WebviewPanel
): string {
  const mediaPath = path.join(context.extensionPath, 'media');

  // The critical block: the subset of the real stylesheets that has to be in the
  // head so the first paint is styled while the bundle is still being parsed.
  // Generated from theme/panel-nav/components by tools/build-critical-css.js, so
  // the values here are the cascade's own and cannot disagree with it.
  let criticalCss = '';
  try {
    criticalCss = fs.readFileSync(path.join(mediaPath, 'css', 'critical.css'), 'utf8');
  } catch {
    criticalCss = '';
  }

  // The whole design, inlined. Empty only if the generated bundle is missing
  // from the install, in which case the panel falls back to linking the sheets.
  const bundleCss = getInlinedPanelCss(context, panel);

  // The sheets the panel links when it has no bundle to inline. They are the
  // fallback path, not the normal one: the panel inlines the bundle above.
  const fallbackSheetPaths = [
    path.join('css', 'fonts.css'),
    path.join('css', 'theme.css'),
    path.join('css', 'components.css'),
    path.join('css', 'modals.css'),
    // Loaded immediately after modals.css so the moved rules keep their place in the cascade.
    path.join('css', 'modals-components.css'),
    path.join('css', 'stepper.css'),
    path.join('css', 'compat.css'),
    path.join('css', 'signing-key.css'),
    path.join('css', 'asset-assistant.css'),
    path.join('css', 'code-cleanup.css'),
    path.join('css', 'permission-manager.css'),
    path.join('css', 'app-state.css'),
    path.join('css', 'deep-link-studio.css'),
    path.join('css', 'localhost-bridge.css'),
    path.join('css', 'mcp-hub.css'),
    path.join('css', 'storage-inspector.css'),
    path.join('css', 'debug-overlays.css'),
    path.join('css', 'mock-gps.css'),
    path.join('css', 'apk-size.css'),
    path.join('css', 'pub-health.css'),
    path.join('css', 'build-runner.css'),
    path.join('css', 'icon-splash.css'),
    // Loaded immediately after icon-splash.css so the moved rules keep their place in the cascade.
    path.join('css', 'icon-splash-assets.css'),
    path.join('css', 'device-environment.css'),
    path.join('css', 'localization.css'),
    path.join('css', 'ssl-doctor.css'),
    path.join('css', 'panel-nav.css'),
    path.join('css', 'app-identity.css'),
    'air-flutter.css',
    // Font Awesome, bundled. The panel head makes no remote request of any kind.
    path.join('vendor', 'fontawesome', 'css', 'all.min.css')
  ];

  const cspSource = panel.webview.cspSource;
  const styleBlock = bundleCss
    ? `${criticalCss}\n${bundleCss}`
    : `${criticalCss}`;

  // Only the fallback path links a stylesheet. The normal path inlines the
  // bundle, so the panel paints the same whether or not the host serves
  // linked resources.
  const linkedStylesheets = bundleCss
    ? ''
    : fallbackSheetPaths
      .map(sheetPath => panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, sheetPath))).toString())
      .map(href => `        <link href="${href}" rel="stylesheet">`)
      .join('\n');

  return `<!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} https: data: blob:; style-src ${cspSource} 'unsafe-inline'; font-src ${cspSource}; script-src ${cspSource} 'unsafe-inline';">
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
${styleBlock}
        </style>
${linkedStylesheets}
    </head>`;
}
