import * as vscode from 'vscode';
import { DeviceSkinManifest } from '../../domain/mirror-skins/types';

export interface MirrorStudioHtmlParams {
  webview: vscode.Webview;
  cssUri: vscode.Uri;
  scriptUri: vscode.Uri;
  deviceName: string;
  deviceSerial: string;
  skins: Array<DeviceSkinManifest & { portraitUri: string | null; landscapeUri: string | null }>;
  initialSkinId: string;
  nonce: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getMirrorStudioHtml(params: MirrorStudioHtmlParams): string {
  const { webview, cssUri, scriptUri, deviceName, deviceSerial, skins, initialSkinId, nonce } =
    params;

  const skinOptions = skins
    .map(
      (skin) =>
        `<option value="${escapeHtml(skin.id)}"${skin.id === initialSkinId ? ' selected' : ''}>${escapeHtml(
          skin.name
        )}</option>`
    )
    .join('');

  const bootstrapJson = JSON.stringify({
    deviceName,
    deviceSerial,
    initialSkinId,
    skins,
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src ws://127.0.0.1:* ws://localhost:*;" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(deviceName)} — Air Flutter Mirror Studio</title>
  <link rel="stylesheet" href="${cssUri}" />
</head>
<body>
  <header class="ms-topbar">
    <div class="ms-device-meta">
      <span class="ms-status-dot" id="msStatusDot"></span>
      <strong class="ms-device-name">${escapeHtml(deviceName)}</strong>
      <span class="ms-device-serial">${escapeHtml(deviceSerial)}</span>
    </div>
    <div class="ms-topbar-actions">
      <label class="ms-skin-picker">
        <span>Frame</span>
        <select id="msSkinSelect" aria-label="Device frame skin">${skinOptions}</select>
      </label>
      <button type="button" class="ms-btn" id="msPopOutBtn" title="Move mirror into a separate floating window">Pop Out</button>
    </div>
  </header>

  <main class="ms-workspace">
    <section class="ms-stage" aria-label="Mirrored phone viewport">
      <div class="ms-device-shell" id="msDeviceShell">
        <div class="ms-screen-cutout" id="msScreenCutout">
          <canvas id="msVideoCanvas" width="1080" height="2340"></canvas>
          <div class="ms-placeholder" id="msPlaceholder">Waiting for video stream…</div>
        </div>
        <img id="msFrameOverlay" class="ms-frame-overlay" alt="" aria-hidden="true" />
      </div>
    </section>

    <aside class="ms-rail" aria-label="Device hardware controls">
      <button type="button" class="ms-rail-btn" data-action="volumeUp" title="Volume Up">Vol +</button>
      <button type="button" class="ms-rail-btn" data-action="volumeDown" title="Volume Down">Vol −</button>
      <button type="button" class="ms-rail-btn" data-action="volumeMute" title="Mute / Unmute">Mute</button>
      <hr class="ms-rail-divider" />
      <button type="button" class="ms-rail-btn" data-action="power" title="Power / Sleep">Power</button>
      <button type="button" class="ms-rail-btn" data-action="rotate" title="Rotate Screen">Rotate</button>
      <hr class="ms-rail-divider" />
      <button type="button" class="ms-rail-btn" data-action="back" title="Back">Back</button>
      <button type="button" class="ms-rail-btn" data-action="home" title="Home">Home</button>
      <button type="button" class="ms-rail-btn" data-action="recents" title="Recents">Apps</button>
    </aside>
  </main>

  <script nonce="${nonce}">window.__MIRROR_STUDIO_BOOTSTRAP__ = ${bootstrapJson};</script>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
