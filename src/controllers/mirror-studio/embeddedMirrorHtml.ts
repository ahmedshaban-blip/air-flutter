import * as crypto from 'crypto'
import * as vscode from 'vscode'
import { DeviceSkinId } from '../../domain/mirror-profile'
import { listResolvedDeviceSkins, ResolvedDeviceSkin } from '../../domain/mirror-skins'

export interface EmbeddedMirrorHtmlConfig {
  webview: vscode.Webview
  extensionPath: string
  deviceSerial: string
  deviceName: string
  initialSkinId: DeviceSkinId
  initialWidth: number
  initialHeight: number
}

function serializeSkinsForWebview(
  webview: vscode.Webview,
  skins: ResolvedDeviceSkin[]
): string {
  const payload = skins.map(skin => ({
    ...skin,
    imageUri: skin.imagePath ? webview.asWebviewUri(vscode.Uri.file(skin.imagePath)).toString() : ''
  }))
  return JSON.stringify(payload).replace(/</g, '\\u003c')
}

export function getEmbeddedMirrorHtml(config: EmbeddedMirrorHtmlConfig): string {
  const skins = listResolvedDeviceSkins(config.extensionPath)
  const skinsJson = serializeSkinsForWebview(config.webview, skins)
  const cspSource = config.webview.cspSource
  const safeName = config.deviceName.replace(/[<>&"]/g, '')
  // The same per-render nonce the main panel uses: this page draws device names
  // and a live frame stream, so an inline-script allowance here would undo the
  // panel's CSP. Only the script block this file emits carries the nonce.
  const nonce = crypto.randomBytes(16).toString('base64')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data: blob:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Air Flutter Studio — ${safeName}</title>
  <style>
    :root {
      --bg: #0f1115;
      --surface: #171a21;
      --surface-hover: #222733;
      --border: #2a303c;
      --text: #eef1f6;
      --muted: #98a2b3;
      --accent: #38bdf8;
      --danger: #ef4444;
    }
    * { box-sizing: border-box; user-select: none; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 14px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .device-meta { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .status-dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; flex-shrink: 0; }
    .device-title { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .device-sub { font-size: 11px; color: var(--muted); }
    .topbar-actions { display: flex; align-items: center; gap: 8px; }
    select {
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 12px;
      outline: none;
    }
    .top-btn {
      background: var(--surface-hover);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .top-btn:hover { border-color: var(--accent); }
    .top-btn.danger:hover { border-color: var(--danger); color: #fecaca; }
    .stage {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 18px;
      padding: 16px;
      min-height: 0;
    }
    .phone-wrap {
      position: relative;
      height: min(84vh, 780px);
      aspect-ratio: ${config.initialWidth} / ${config.initialHeight};
      display: flex;
      align-items: center;
      justify-content: center;
      transition: aspect-ratio 160ms ease;
    }
    .phone-chassis {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 32px;
      background: #1d1f24;
      padding: 10px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65), inset 0 0 0 2px #525763;
      overflow: hidden;
    }
    .phone-chassis.has-photo {
      background: transparent;
      padding: 0;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
      border-radius: 0;
    }
    .screen-slot {
      position: relative;
      width: 100%;
      height: 100%;
      background: #000;
      overflow: hidden;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .phone-chassis.has-photo .screen-slot {
      position: absolute;
    }
    .screen-canvas,
    .screen-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: fill;
      display: block;
      pointer-events: none;
    }
    .screen-canvas {
      display: none;
      z-index: 2;
    }
    .frame-photo {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: fill;
      pointer-events: none;
      z-index: 3;
      display: none;
    }
    .camera-cutout {
      position: absolute;
      top: 14px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 4;
      pointer-events: none;
      background: #050608;
    }
    .camera-cutout.punch { width: 11px; height: 11px; border-radius: 50%; box-shadow: inset 0 0 0 2px #1c2028; }
    .camera-cutout.island { width: 26%; height: 18px; border-radius: 999px; }
    .loading-badge {
      position: absolute;
      z-index: 5;
      font-size: 12px;
      color: var(--muted);
      background: rgba(15, 17, 21, 0.85);
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
    }
    .controls-dock {
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 8px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
    }
    .ctrl-sep { height: 1px; background: var(--border); margin: 3px 0; }
    .ctrl-btn {
      width: 40px;
      height: 36px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: var(--surface-hover);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .ctrl-btn:hover { border-color: var(--accent); background: #263042; }
    .ctrl-btn:active { transform: scale(0.95); }
    .skin-hint {
      text-align: center;
      font-size: 11px;
      color: var(--muted);
      padding: 4px 12px 8px;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="device-meta">
      <span class="status-dot" id="statusDot"></span>
      <div>
        <div class="device-title">${safeName}</div>
        <div class="device-sub" id="streamStatus">Connecting H.264 stream…</div>
      </div>
    </div>
    <div class="topbar-actions">
      <select id="skinSelect" aria-label="Device frame"></select>
      <button class="top-btn" id="popoutBtn" type="button" title="Move to floating VS Code window">Pop Out ↗</button>
      <button class="top-btn danger" id="stopBtn" type="button">Stop</button>
    </div>
  </header>

  <main class="stage">
    <div class="phone-wrap" id="phoneWrap">
      <div class="phone-chassis" id="phoneChassis">
        <div class="screen-slot" id="screenSlot">
          <div class="loading-badge" id="loadingBadge">Starting phone stream…</div>
          <img class="screen-img" id="screenImg" alt="Mirrored Android screen" />
          <canvas class="screen-canvas" id="screenCanvas"></canvas>
        </div>
        <div class="camera-cutout" id="cameraCutout"></div>
        <img class="frame-photo" id="framePhoto" alt="" />
      </div>
    </div>

    <aside class="controls-dock" aria-label="Hardware controls">
      <button class="ctrl-btn" data-action="volumeUp" title="Volume Up">🔊+</button>
      <button class="ctrl-btn" data-action="volumeDown" title="Volume Down">🔉-</button>
      <button class="ctrl-btn" data-action="mute" title="Mute / Unmute">🔇</button>
      <div class="ctrl-sep"></div>
      <button class="ctrl-btn" data-action="power" title="Power / Sleep">⏻</button>
      <button class="ctrl-btn" data-action="rotate" title="Rotate Screen">↻</button>
      <div class="ctrl-sep"></div>
      <button class="ctrl-btn" data-action="back" title="Back">◀</button>
      <button class="ctrl-btn" data-action="home" title="Home">●</button>
      <button class="ctrl-btn" data-action="recents" title="Recent Apps">■</button>
    </aside>
  </main>

  <div class="skin-hint" id="skinHint"></div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const SKINS = ${skinsJson};
    let activeSkinId = ${JSON.stringify(config.initialSkinId)};
    let deviceWidth = ${config.initialWidth};
    let deviceHeight = ${config.initialHeight};
    let pointerStart = null;

    const skinSelect = document.getElementById('skinSelect');
    const phoneWrap = document.getElementById('phoneWrap');
    const phoneChassis = document.getElementById('phoneChassis');
    const screenSlot = document.getElementById('screenSlot');
    const screenImg = document.getElementById('screenImg');
    const screenCanvas = document.getElementById('screenCanvas');
    const canvasCtx = screenCanvas.getContext('2d');
    const framePhoto = document.getElementById('framePhoto');
    const cameraCutout = document.getElementById('cameraCutout');
    const loadingBadge = document.getElementById('loadingBadge');
    const streamStatus = document.getElementById('streamStatus');
    const skinHint = document.getElementById('skinHint');

    let videoDecoder = null;
    let configuredCodec = '';
    let receivedKeyFrame = false;

    function base64ToUint8Array(b64) {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }

    function ensureVideoDecoder(codec) {
      if (typeof VideoDecoder === 'undefined') {
        return null;
      }
      if (videoDecoder && videoDecoder.state === 'configured' && configuredCodec === codec) {
        return videoDecoder;
      }
      if (videoDecoder) {
        try { videoDecoder.close(); } catch {}
      }
      configuredCodec = codec;
      receivedKeyFrame = false;
      videoDecoder = new VideoDecoder({
        output: frame => {
          if (screenCanvas.width !== frame.displayWidth || screenCanvas.height !== frame.displayHeight) {
            screenCanvas.width = frame.displayWidth;
            screenCanvas.height = frame.displayHeight;
          }
          canvasCtx.drawImage(frame, 0, 0, screenCanvas.width, screenCanvas.height);
          frame.close();
          screenCanvas.style.display = 'block';
          screenImg.style.display = 'none';
          loadingBadge.style.display = 'none';
          streamStatus.textContent = 'Live · Hardware H.264';
        },
        error: () => {
          receivedKeyFrame = false;
        }
      });
      videoDecoder.configure({ codec, optimizeForLatency: true });
      return videoDecoder;
    }

    SKINS.forEach(skin => {
      const opt = document.createElement('option');
      opt.value = skin.id;
      opt.textContent = skin.label + (skin.hasRealImage ? ' (Photo)' : '');
      skinSelect.appendChild(opt);
    });

    function applySkin(skinId) {
      const skin = SKINS.find(s => s.id === skinId) || SKINS[0];
      activeSkinId = skin.id;
      skinSelect.value = skin.id;

      if (skin.hasRealImage && skin.imageUri) {
        phoneWrap.style.aspectRatio = String(skin.aspectRatio);
        phoneChassis.classList.add('has-photo');
        phoneChassis.style.padding = '0';
        screenSlot.style.left = (skin.screenRect.x * 100) + '%';
        screenSlot.style.top = (skin.screenRect.y * 100) + '%';
        screenSlot.style.width = (skin.screenRect.width * 100) + '%';
        screenSlot.style.height = (skin.screenRect.height * 100) + '%';
        screenSlot.style.borderRadius = skin.screenRect.borderRadiusPx + 'px';
        framePhoto.src = skin.imageUri;
        framePhoto.style.display = 'block';
        cameraCutout.style.display = 'none';
        skinHint.textContent = skin.label + ' — Real device frame active';
      } else {
        // Sync chassis aspect ratio directly to the physical phone screen so there are ZERO black bars
        const bezelPad = skin.id === 'frameless' ? 4 : 10;
        phoneWrap.style.aspectRatio = deviceWidth + ' / ' + deviceHeight;
        phoneChassis.classList.remove('has-photo');
        phoneChassis.style.padding = bezelPad + 'px';
        phoneChassis.style.borderRadius = skin.cornerRadiusPx + 'px';
        phoneChassis.style.background = skin.frameColor;
        phoneChassis.style.boxShadow = '0 24px 60px rgba(0,0,0,0.65), inset 0 0 0 2px ' + skin.accentColor;
        screenSlot.style.left = '';
        screenSlot.style.top = '';
        screenSlot.style.width = '100%';
        screenSlot.style.height = '100%';
        screenSlot.style.borderRadius = Math.max(4, skin.cornerRadiusPx - bezelPad + 2) + 'px';
        framePhoto.style.display = 'none';
        if (skin.hasDynamicIsland) {
          cameraCutout.className = 'camera-cutout island';
          cameraCutout.style.display = 'block';
        } else if (skin.hasPunchHole) {
          cameraCutout.className = 'camera-cutout punch';
          cameraCutout.style.display = 'block';
        } else {
          cameraCutout.style.display = 'none';
        }
        skinHint.textContent = skin.id === 'frameless'
          ? 'Frameless Minimal mode'
          : 'Run "npm run fetch:skins" once to load real PNG photo for ' + skin.label;
      }
    }

    skinSelect.addEventListener('change', () => {
      applySkin(skinSelect.value);
      vscode.postMessage({ command: 'changeSkin', skinId: skinSelect.value });
    });

    document.getElementById('popoutBtn').addEventListener('click', () => {
      vscode.postMessage({ command: 'popOut' });
    });

    document.getElementById('stopBtn').addEventListener('click', () => {
      vscode.postMessage({ command: 'stop' });
    });

    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        vscode.postMessage({ command: 'hardwareAction', action: btn.dataset.action });
      });
    });

    function toDeviceCoords(clientX, clientY) {
      const rect = screenSlot.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      return { x: Math.round(nx * deviceWidth), y: Math.round(ny * deviceHeight) };
    }

    screenSlot.addEventListener('pointerdown', e => {
      pointerStart = { ...toDeviceCoords(e.clientX, e.clientY), t: Date.now() };
      screenSlot.setPointerCapture(e.pointerId);
    });

    screenSlot.addEventListener('pointerup', e => {
      if (!pointerStart) return;
      const end = toDeviceCoords(e.clientX, e.clientY);
      const dist = Math.hypot(end.x - pointerStart.x, end.y - pointerStart.y);
      const duration = Date.now() - pointerStart.t;
      if (dist < 18) {
        vscode.postMessage({ command: 'tap', x: end.x, y: end.y });
      } else {
        vscode.postMessage({
          command: 'swipe',
          x1: pointerStart.x,
          y1: pointerStart.y,
          x2: end.x,
          y2: end.y,
          durationMs: Math.max(120, Math.min(800, duration))
        });
      }
      pointerStart = null;
    });

    window.addEventListener('message', event => {
      const msg = event.data;
      if (msg.command === 'h264') {
        const decoder = ensureVideoDecoder(msg.codec || 'avc1.42E01E');
        if (!decoder) return;
        if (!msg.isKey && !receivedKeyFrame) return;
        if (msg.isKey) receivedKeyFrame = true;
        try {
          decoder.decode(
            new EncodedVideoChunk({
              type: msg.isKey ? 'key' : 'delta',
              timestamp: msg.timestampUs || 0,
              data: base64ToUint8Array(msg.data)
            })
          );
        } catch {
          receivedKeyFrame = false;
        }
      } else if (msg.command === 'frame') {
        if (screenCanvas.style.display !== 'block') {
          screenImg.src = 'data:image/png;base64,' + msg.data;
          loadingBadge.style.display = 'none';
          streamStatus.textContent = 'Live · Embedded Studio';
        }
      } else if (msg.command === 'dimensions') {
        deviceWidth = msg.width;
        deviceHeight = msg.height;
        applySkin(activeSkinId);
      } else if (msg.command === 'error') {
        loadingBadge.style.display = 'block';
        loadingBadge.textContent = msg.message;
        streamStatus.textContent = 'Disconnected';
      }
    });

    applySkin(activeSkinId);
  </script>
</body>
</html>`
}
