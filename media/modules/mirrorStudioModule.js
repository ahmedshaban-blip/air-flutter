(function () {
  const vscode = acquireVsCodeApi();
  const bootstrap = window.__MIRROR_STUDIO_BOOTSTRAP__ || { skins: [] };

  const skinSelect = document.getElementById('msSkinSelect');
  const popOutBtn = document.getElementById('msPopOutBtn');
  const deviceShell = document.getElementById('msDeviceShell');
  const screenCutout = document.getElementById('msScreenCutout');
  const frameOverlay = document.getElementById('msFrameOverlay');
  const canvas = document.getElementById('msVideoCanvas');
  const placeholder = document.getElementById('msPlaceholder');

  let activeSkinId = bootstrap.initialSkinId;
  let isLandscape = false;

  function findSkin(id) {
    return bootstrap.skins.find((item) => item.id === id) || bootstrap.skins[0];
  }

  function applySkin(id) {
    const skin = findSkin(id);
    if (!skin) {
      return;
    }
    activeSkinId = skin.id;
    const rect = skin.screen;

    screenCutout.style.left = `${rect.leftPct}%`;
    screenCutout.style.top = `${rect.topPct}%`;
    screenCutout.style.width = `${rect.widthPct}%`;
    screenCutout.style.height = `${rect.heightPct}%`;
    screenCutout.style.borderRadius = `${rect.borderRadiusPx}px`;

    const imageUri = isLandscape && skin.landscapeUri ? skin.landscapeUri : skin.portraitUri;
    if (imageUri) {
      deviceShell.classList.remove('is-frameless');
      frameOverlay.src = imageUri;
      frameOverlay.hidden = false;
    } else {
      deviceShell.classList.add('is-frameless');
      frameOverlay.removeAttribute('src');
      frameOverlay.hidden = true;
    }
  }

  skinSelect?.addEventListener('change', (event) => {
    const nextSkinId = event.target.value;
    applySkin(nextSkinId);
    vscode.postMessage({ type: 'selectSkin', skinId: nextSkinId });
  });

  popOutBtn?.addEventListener('click', () => {
    vscode.postMessage({ type: 'popOutWindow' });
  });

  document.querySelectorAll('.ms-rail-btn[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.getAttribute('data-action');
      if (action === 'rotate') {
        isLandscape = !isLandscape;
        applySkin(activeSkinId);
      }
      vscode.postMessage({ type: 'hardwareAction', action });
    });
  });

  canvas?.addEventListener('pointerdown', (event) => {
    const bounds = canvas.getBoundingClientRect();
    const xRatio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const yRatio = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    vscode.postMessage({ type: 'pointerDown', xRatio, yRatio });
  });

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (message?.type === 'streamReady' && placeholder) {
      placeholder.hidden = true;
    }
  });

  applySkin(activeSkinId);
})();
