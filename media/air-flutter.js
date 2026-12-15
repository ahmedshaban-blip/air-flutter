/* global acquireVsCodeApi */
(function () {
  const vscode = acquireVsCodeApi();

  let state = {
    project: null,
    projects: [],
    selectedDeviceId: null,
    selectedRunMode: 'debug',
    selectedFlavor: null,
    flavors: [],
    flutterConfig: null,
    appIdentity: null,
    assets: null,
    localization: null,
    pubHealth: null,
    permissions: null,
    runtimePermissions: null,
    codeCleanup: null,
    buildRunnerRunning: false,
    apkAnalysis: null,
    storageData: null,
    deviceEnv: null,
    proxyState: null,
    deepLinks: null,
    screenPower: null,
    workflows: null,
    mcpStatus: null,
    debugOverlays: null,
    mockGpsLocation: null,
    recentGpsLocations: [],
    mirrorProfile: null,
    compatReport: null,
    connectedDevices: [],
    networkDevices: [],
    isDiscovering: false,
    isRunning: false,
    isMirroring: false,
    isRecording: false,
    isPairing: false,
    isConnecting: false,
    isAutoReconnecting: false,
    reconnectAttempts: 0,
    lastManualIp: '',
    lastManualPort: 5555,
    error: null,
    toolchain: null,
  };

  let editingDeviceIdentity = null;
  let editingDeviceDraft = '';

  const $ = (id) => document.getElementById(id);

  const el = {
    projectName: $('projectName'),
    projectBadge: $('projectBadge'),
    projectSelect: $('projectSelect'),
    deviceCountBadge: $('deviceCountBadge'),
    devicesList: $('devicesList'),
    networkDevicesList: $('networkDevicesList'),
    networkCountBadge: $('networkCountBadge'),
    scanNetworkBtn: $('scanNetworkBtn'),
    deviceSelect: $('deviceSelect'),
    runBtn: $('runBtn'),
    stopBtn: $('stopBtn'),
    reloadBtn: $('reloadBtn'),
    restartBtn: $('restartBtn'),
    mirrorBtn: $('mirrorBtn'),
    mirrorBtnLabel: $('mirrorBtnLabel'),
    screenshotBtn: $('screenshotBtn'),
    recordBtn: $('recordBtn'),
    recordBtnLabel: $('recordBtnLabel'),
    wirelessDebugBtn: $('wirelessDebugBtn'),
    pairIp: $('pairIp'),
    pairPort: $('pairPort'),
    pairCode: $('pairCode'),
    pairConnectPort: $('pairConnectPort'),
    pairConnectBtn: $('pairConnectBtn'),
    connectIp: $('connectIp'),
    connectPort: $('connectPort'),
    connectBtn: $('connectBtn'),
    connectUsbBtn: $('connectUsbBtn'),
    disconnectBtn: $('disconnectBtn'),
    refreshBtn: $('refreshBtn'),
    settingsBtn: $('settingsBtn'),
    troubleshootBtn: $('troubleshootBtn'),
    clearLogBtn: $('clearLogBtn'),
    logOutput: $('logOutput'),
    errorBanner: $('errorBanner'),
    statusText: $('statusText'),
    toolchainCard: $('toolchainCard'),
    toolchainBadge: $('toolchainBadge'),
    toolchainList: $('toolchainList'),
    refreshToolchainBtn: $('refreshToolchainBtn'),
    appIdentityCard: $('appIdentityCard'),
    appIdentityBadge: $('appIdentityBadge'),
    appNameInput: $('appNameInput'),
    appPackageInput: $('appPackageInput'),
    appIconPreview: $('appIconPreview'),
    appIconPathLabel: $('appIconPathLabel'),
    pickAppIconBtn: $('pickAppIconBtn'),
    applyAppIdentityBtn: $('applyAppIdentityBtn'),
    refreshAppIdentityBtn: $('refreshAppIdentityBtn'),
    appIdentityStatus: $('appIdentityStatus'),
    assetAssistantCard: $('assetAssistantCard'),
    assetBadge: $('assetBadge'),
    assetStatsRow: $('assetStatsRow'),
    addAssetFilesBtn: $('addAssetFilesBtn'),
    addAssetFolderBtn: $('addAssetFolderBtn'),
    declareAllAssetsBtn: $('declareAllAssetsBtn'),
    cleanUnusedAssetsBtn: $('cleanUnusedAssetsBtn'),
    refreshAssetsBtn: $('refreshAssetsBtn'),
    assetFilterRow: $('assetFilterRow'),
    assetSearchInput: $('assetSearchInput'),
    assetList: $('assetList'),
    assetAssistantStatus: $('assetAssistantStatus'),
    localizationCard: $('localizationCard'),
    localizationBadge: $('localizationBadge'),
    l10nStatsRow: $('l10nStatsRow'),
    l10nLocaleChips: $('l10nLocaleChips'),
    newLocaleInput: $('newLocaleInput'),
    addLocaleBtn: $('addLocaleBtn'),
    generateL10nBtn: $('generateL10nBtn'),
    refreshL10nBtn: $('refreshL10nBtn'),
    newL10nKeyInput: $('newL10nKeyInput'),
    newL10nValueInput: $('newL10nValueInput'),
    addL10nKeyBtn: $('addL10nKeyBtn'),
    l10nFilterRow: $('l10nFilterRow'),
    l10nSearchInput: $('l10nSearchInput'),
    l10nKeysList: $('l10nKeysList'),
    l10nStatus: $('l10nStatus'),
    pubHealthCard: $('pubHealthCard'),
    pubHealthBadge: $('pubHealthBadge'),
    pubStatsRow: $('pubStatsRow'),
    pubGetBtn: $('pubGetBtn'),
    pubUpgradeBtn: $('pubUpgradeBtn'),
    pubOutdatedBtn: $('pubOutdatedBtn'),
    pubCleanGetBtn: $('pubCleanGetBtn'),
    refreshPubBtn: $('refreshPubBtn'),
    newPackageInput: $('newPackageInput'),
    newPackageDevCheck: $('newPackageDevCheck'),
    addPackageBtn: $('addPackageBtn'),
    pubFilterRow: $('pubFilterRow'),
    pubSearchInput: $('pubSearchInput'),
    pubPackagesList: $('pubPackagesList'),
    pubHealthStatus: $('pubHealthStatus'),
    permissionCard: $('permissionCard'),
    permissionBadge: $('permissionBadge'),
    permStatsRow: $('permStatsRow'),
    refreshPermBtn: $('refreshPermBtn'),
    permPresetRow: $('permPresetRow'),
    permPlatformTabs: $('permPlatformTabs'),
    permSearchInput: $('permSearchInput'),
    permCatalogList: $('permCatalogList'),
    runtimePermSection: $('runtimePermSection'),
    runtimePermList: $('runtimePermList'),
    grantAllRuntimeBtn: $('grantAllRuntimeBtn'),
    openAppSettingsBtn: $('openAppSettingsBtn'),
    permissionStatus: $('permissionStatus'),
    codeCleanupCard: $('codeCleanupCard'),
    codeCleanupBadge: $('codeCleanupBadge'),
    cleanupStatsRow: $('cleanupStatsRow'),
    scanCleanupBtn: $('scanCleanupBtn'),
    cleanDartFixesBtn: $('cleanDartFixesBtn'),
    cleanUnusedAssetsCodeBtn: $('cleanUnusedAssetsCodeBtn'),
    cleanUnusedPackagesBtn: $('cleanUnusedPackagesBtn'),
    cleanAllIssuesBtn: $('cleanAllIssuesBtn'),
    cleanupIssuesList: $('cleanupIssuesList'),
    codeCleanupStatus: $('codeCleanupStatus'),
    buildRunnerCard: $('buildRunnerCard'),
    buildRunnerBadge: $('buildRunnerBadge'),
    brBuildBtn: $('brBuildBtn'),
    brWatchBtn: $('brWatchBtn'),
    brCleanBtn: $('brCleanBtn'),
    brStopBtn: $('brStopBtn'),
    gradleCleanBtn: $('gradleCleanBtn'),
    flutterCleanBtn: $('flutterCleanBtn'),
    buildRunnerStatus: $('buildRunnerStatus'),
    apkSizeCard: $('apkSizeCard'),
    apkSizeBadge: $('apkSizeBadge'),
    analyzeApkBtn: $('analyzeApkBtn'),
    buildAnalyzeApkBtn: $('buildAnalyzeApkBtn'),
    apkSizeResults: $('apkSizeResults'),
    storageInspectorCard: $('storageInspectorCard'),
    storageInspectorBadge: $('storageInspectorBadge'),
    refreshStorageBtn: $('refreshStorageBtn'),
    exportStorageJsonBtn: $('exportStorageJsonBtn'),
    clearAppCacheBtn: $('clearAppCacheBtn'),
    clearAppDataBtn: $('clearAppDataBtn'),
    forceStopAppBtn: $('forceStopAppBtn'),
    restartAppDeviceBtn: $('restartAppDeviceBtn'),
    uninstallAppBtn: $('uninstallAppBtn'),
    storageNewKeyInput: $('storageNewKeyInput'),
    storageNewTypeSelect: $('storageNewTypeSelect'),
    storageNewValInput: $('storageNewValInput'),
    storageAddPrefBtn: $('storageAddPrefBtn'),
    storagePrefsList: $('storagePrefsList'),
    storageInspectorStatus: $('storageInspectorStatus'),
    deviceEnvCard: $('deviceEnvCard'),
    deviceEnvBadge: $('deviceEnvBadge'),
    refreshDeviceEnvBtn: $('refreshDeviceEnvBtn'),
    resetDeviceEnvBtn: $('resetDeviceEnvBtn'),
    envThemeLightBtn: $('envThemeLightBtn'),
    envThemeDarkBtn: $('envThemeDarkBtn'),
    envFontScaleGroup: $('envFontScaleGroup'),
    envLocaleGroup: $('envLocaleGroup'),
    envAnimScaleGroup: $('envAnimScaleGroup'),
    envDemoModeCheck: $('envDemoModeCheck'),
    envTalkBackCheck: $('envTalkBackCheck'),
    envLayoutBoundsCheck: $('envLayoutBoundsCheck'),
    deviceEnvStatus: $('deviceEnvStatus'),
    proxyCard: $('proxyCard'),
    proxyBadge: $('proxyBadge'),
    refreshProxyBtn: $('refreshProxyBtn'),
    resetNetworkAllBtn: $('resetNetworkAllBtn'),
    proxyHostInput: $('proxyHostInput'),
    proxyPortInput: $('proxyPortInput'),
    applyProxyBtn: $('applyProxyBtn'),
    clearProxyBtn: $('clearProxyBtn'),
    netWifiCheck: $('netWifiCheck'),
    netMobileDataCheck: $('netMobileDataCheck'),
    netAirplaneCheck: $('netAirplaneCheck'),
    netThrottleGroup: $('netThrottleGroup'),
    proxyStatus: $('proxyStatus'),
    flavorsCard: $('flavorsCard'),
    flavorsBadge: $('flavorsBadge'),
    refreshFlavorsBtn: $('refreshFlavorsBtn'),
    flavorPillsRow: $('flavorPillsRow'),
    flutterConfigRow: $('flutterConfigRow'),
    deepLinkCard: $('deepLinkCard'),
    deepLinkBadge: $('deepLinkBadge'),
    refreshDeepLinksBtn: $('refreshDeepLinksBtn'),
    deepLinkInput: $('deepLinkInput'),
    launchDeepLinkBtn: $('launchDeepLinkBtn'),
    deepLinkSchemesList: $('deepLinkSchemesList'),
    screenPowerCard: $('screenPowerCard'),
    screenPowerBadge: $('screenPowerBadge'),
    wakeScreenBtn: $('wakeScreenBtn'),
    sleepScreenBtn: $('sleepScreenBtn'),
    togglePowerBtn: $('togglePowerBtn'),
    stayAwakeCheck: $('stayAwakeCheck'),
    workflowCard: $('workflowCard'),
    workflowBadge: $('workflowBadge'),
    refreshWorkflowsBtn: $('refreshWorkflowsBtn'),
    wfPresetGroup: $('wfPresetGroup'),
    wfNameInput: $('wfNameInput'),
    wfBranchInput: $('wfBranchInput'),
    wfFlutterVerInput: $('wfFlutterVerInput'),
    wfFlavorInput: $('wfFlavorInput'),
    wfTestCheck: $('wfTestCheck'),
    wfAnalyzeCheck: $('wfAnalyzeCheck'),
    wfApkCheck: $('wfApkCheck'),
    wfAabCheck: $('wfAabCheck'),
    wfIosCheck: $('wfIosCheck'),
    wfWebCheck: $('wfWebCheck'),
    wfDeployTarget: $('wfDeployTarget'),
    generateWorkflowBtn: $('generateWorkflowBtn'),
    importWorkflowBtn: $('importWorkflowBtn'),
    existingWorkflowsList: $('existingWorkflowsList'),
    workflowStatus: $('workflowStatus'),
    mcpHubCard: $('mcpHubCard'),
    mcpHubBadge: $('mcpHubBadge'),
    refreshMcpBtn: $('refreshMcpBtn'),
    mcpBridgeBox: $('mcpBridgeBox'),
    mcpClientsList: $('mcpClientsList'),
    mcpInspectorBox: $('mcpInspectorBox'),
    mcpHubStatus: $('mcpHubStatus'),
    debugOverlaysCard: $('debugOverlaysCard'),
    debugOverlaysBadge: $('debugOverlaysBadge'),
    refreshDebugOverlaysBtn: $('refreshDebugOverlaysBtn'),
    resetDebugOverlaysBtn: $('resetDebugOverlaysBtn'),
    overlayLayoutBounds: $('overlayLayoutBounds'),
    overlayGpuOverdraw: $('overlayGpuOverdraw'),
    overlayGpuProfile: $('overlayGpuProfile'),
    overlayShowTouches: $('overlayShowTouches'),
    overlayPointerLocation: $('overlayPointerLocation'),
    mockGpsCard: $('mockGpsCard'),
    mockGpsBadge: $('mockGpsBadge'),
    refreshMockGpsBtn: $('refreshMockGpsBtn'),
    clearMockGpsBtn: $('clearMockGpsBtn'),
    gpsPresetGroup: $('gpsPresetGroup'),
    gpsLatInput: $('gpsLatInput'),
    gpsLngInput: $('gpsLngInput'),
    setMockGpsBtn: $('setMockGpsBtn'),
    mockGpsStatus: $('mockGpsStatus'),
    mirrorProfileGroup: $('mirrorProfileGroup'),
    compatCard: $('compatCard'),
    compatBadge: $('compatBadge'),
    refreshCompatBtn: $('refreshCompatBtn'),
    copyCompatBtn: $('copyCompatBtn'),
    compatResults: $('compatResults'),
    signingKeyCard: $('signingKeyCard'),
    signingAliasInput: $('signingAliasInput'),
    signingStorePassInput: $('signingStorePassInput'),
    signingKeyPassInput: $('signingKeyPassInput'),
    signingCnInput: $('signingCnInput'),
    signingOrgInput: $('signingOrgInput'),
    generateSigningKeyBtn: $('generateSigningKeyBtn'),
    signingKeyStatus: $('signingKeyStatus'),
    sslDoctorCard: $('sslDoctorCard'),
    sslHostInput: $('sslHostInput'),
    sslPortInput: $('sslPortInput'),
    runSslDoctorBtn: $('runSslDoctorBtn'),
    sslDoctorResults: $('sslDoctorResults'),
    pushNotifCard: $('pushNotifCard'),
    notifTitleInput: $('notifTitleInput'),
    notifBodyInput: $('notifBodyInput'),
    notifChannelInput: $('notifChannelInput'),
    sendNotifBtn: $('sendNotifBtn'),
    pushNotifStatus: $('pushNotifStatus'),
  };

  function post(command, payload = {}) {
    vscode.postMessage({ command, ...payload });
  }

  const mod = window.AirFlutterModules || {};
  const createDeps = (extra = {}) => ({
    state,
    el,
    post,
    escapeHtml,
    formatBytes,
    setBusy,
    ...extra,
  });

  function appendLog(line, isError = false) {
    const empty = el.logOutput.querySelector('.log-empty');
    if (empty) empty.remove();
    const div = document.createElement('div');
    div.className = 'log-line' + (isError ? ' error' : '');
    div.textContent = line;
    el.logOutput.appendChild(div);
    while (el.logOutput.children.length > 250) {
      el.logOutput.removeChild(el.logOutput.firstChild);
    }
    el.logOutput.scrollTop = el.logOutput.scrollHeight;
  }

  function clearLogs() {
    el.logOutput.innerHTML = '<div class="log-empty">Logs cleared.</div>';
  }

  function setBusy(btn, busy, busyLabel) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.origHtml) {
        btn.dataset.origHtml = btn.innerHTML;
      }
      btn.disabled = true;
      btn.classList.add('is-busy');
      if (busyLabel) {
        btn.innerHTML = '<span class="spinner"></span> ' + busyLabel;
      }
    } else {
      btn.disabled = false;
      btn.classList.remove('is-busy');
      if (btn.dataset.origHtml) {
        btn.innerHTML = btn.dataset.origHtml;
      }
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function startDeviceRename(identity, currentName) {
    editingDeviceIdentity = identity;
    editingDeviceDraft = currentName || '';
    renderDevices();
    renderNetworkDevices();
    const input = document.querySelector('.device-rename-input');
    if (input) {
      input.focus();
      input.select();
    }
  }

  function commitDeviceRename(identity, value) {
    editingDeviceIdentity = null;
    editingDeviceDraft = '';
    post('renameDevice', { identity, alias: String(value || '').trim() });
    renderDevices();
    renderNetworkDevices();
  }

  function cancelDeviceRename() {
    editingDeviceIdentity = null;
    editingDeviceDraft = '';
    renderDevices();
    renderNetworkDevices();
  }

  function buildDeviceMeta(d, extraParts = []) {
    const parts = [];
    if (d.alias && d.model && d.model !== d.alias) {
      parts.push(d.model);
    }
    const addr = d.endpoint || (d.ip && d.port ? `${d.ip}:${d.port}` : d.id || '');
    if (addr) {
      parts.push(addr);
    }
    for (const item of extraParts) {
      if (item) {
        parts.push(item);
      }
    }
    return parts.join(' \u00B7 ');
  }

  function renderRenameControl(identity, currentLabel) {
    if (!identity) {
      return '';
    }
    return `<button class="icon-btn rename-device-btn" data-action="rename-device" data-identity="${escapeHtml(
      identity,
    )}" data-current="${escapeHtml(currentLabel)}" title="Rename device" aria-label="Rename device">\u270E</button>`;
  }

  function renderInlineRenameInput(identity, currentValue) {
    return `<input type="text" class="device-rename-input" data-identity="${escapeHtml(
      identity,
    )}" value="${escapeHtml(currentValue)}" placeholder="Device name (empty to reset)" aria-label="Device custom name" />`;
  }

  function wireInlineRenameInput(container) {
    if (!container) return;
    const input = container.querySelector('.device-rename-input');
    if (!input) return;
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        commitDeviceRename(input.dataset.identity, input.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelDeviceRename();
      }
    });
  }

  function renderDevices() {
    const devices = state.connectedDevices || [];
    el.deviceCountBadge.textContent = String(devices.length);

    if (devices.length === 0) {
      el.devicesList.innerHTML =
        '<div class="empty-state">No Android devices connected. Connect over Wi-Fi below or plug in USB.</div>';
    } else {
      el.devicesList.innerHTML = devices
        .map((d) => {
          const isSelected = d.selected;
          const badgeClass =
            d.type === 'wireless'
              ? 'badge-wifi'
              : d.type === 'usb'
              ? 'badge-usb'
              : d.type === 'emulator'
              ? 'badge-emu'
              : 'badge-other';
          const badgeLabel =
            d.type === 'wireless'
              ? 'WI-FI'
              : d.type === 'usb'
              ? 'USB'
              : d.type === 'emulator'
              ? 'EMU'
              : (d.platform || 'DEV').toUpperCase();
          const isEditing = Boolean(d.identity) && editingDeviceIdentity === d.identity;
          const currentLabel = d.alias || d.model || d.name;
          const nameHtml = isEditing
            ? renderInlineRenameInput(d.identity, editingDeviceDraft)
            : `<div class="device-name">${escapeHtml(d.name)}</div>`;
          const metaText = buildDeviceMeta(d);
          return `
            <div class="device-item ${isSelected ? 'selected' : ''}" data-device-id="${escapeHtml(d.id)}">
              <span class="device-dot"></span>
              <div class="device-info">
                ${nameHtml}
                <div class="device-meta">${escapeHtml(metaText)}</div>
              </div>
              ${renderRenameControl(d.identity, currentLabel)}
              <span class="device-type-badge ${badgeClass}">${badgeLabel}</span>
            </div>
          `;
        })
        .join('');

      el.devicesList.querySelectorAll('.device-item').forEach((node) => {
        node.addEventListener('click', () => {
          if (editingDeviceIdentity) return;
          post('selectDevice', { deviceId: node.dataset.deviceId });
        });
      });

      el.devicesList.querySelectorAll('[data-action="rename-device"]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          startDeviceRename(btn.dataset.identity, btn.dataset.current);
        });
      });

      wireInlineRenameInput(el.devicesList);
    }

    const prev = el.deviceSelect.value;
    el.deviceSelect.innerHTML =
      devices.length === 0
        ? '<option value="">No connected devices</option>'
        : devices
            .map(
              (d) =>
                `<option value="${escapeHtml(d.id)}" ${d.selected ? 'selected' : ''}>${escapeHtml(
                  d.name,
                )} (${escapeHtml(d.id)})</option>`,
            )
            .join('');
    if (state.selectedDeviceId) {
      el.deviceSelect.value = state.selectedDeviceId;
    } else if (prev) {
      el.deviceSelect.value = prev;
    }
  }

  function renderNetworkDevices() {
    if (!el.networkDevicesList) return;
    const rows = state.networkDevices || [];
    if (el.networkCountBadge) {
      el.networkCountBadge.textContent = String(rows.length);
    }
    if (el.scanNetworkBtn) {
      setBusy(el.scanNetworkBtn, Boolean(state.isDiscovering));
    }

    if (rows.length === 0) {
      el.networkDevicesList.innerHTML = state.isDiscovering
        ? '<div class="empty-state">Scanning local network for phones...</div>'
        : '<div class="empty-state">No phones discovered yet. Enable Wireless Debugging on your phone or connect once via USB.</div>';
      return;
    }

    el.networkDevicesList.innerHTML = rows
      .map((d) => {
        const isConnected = d.status === 'connected';
        const isOnline = d.status === 'online';
        const dotClass = isConnected
          ? 'dot-connected'
          : isOnline
          ? 'dot-online'
          : 'dot-remembered';
        const statusLabel = isConnected ? 'Connected' : isOnline ? 'Online' : 'Saved';
        const statusClass = isConnected
          ? 'badge-connected'
          : isOnline
          ? 'badge-wifi'
          : 'badge-other';

        const actionBtn = isConnected
          ? `<button class="btn btn-xs btn-secondary" data-action="disconnect" data-endpoint="${escapeHtml(
              d.endpoint,
            )}" title="Disconnect">Disconnect</button>`
          : `<button class="btn btn-xs btn-primary" data-action="connect" data-ip="${escapeHtml(
              d.ip,
            )}" data-port="${d.port}" title="Connect wirelessly">Connect</button>`;

        const autoBtn = d.remembered
          ? `<button class="icon-btn ${d.autoReconnect ? 'is-pinned' : ''}" data-action="toggle-auto" data-identity="${escapeHtml(
              d.identity,
            )}" data-auto="${d.autoReconnect ? '1' : '0'}" title="${
              d.autoReconnect ? 'Auto-reconnect ON (click to disable)' : 'Enable auto-reconnect'
            }">\u26A1</button>`
          : '';

        const forgetBtn = d.remembered
          ? `<button class="icon-btn" data-action="forget" data-identity="${escapeHtml(
              d.identity,
            )}" title="Forget device">\u2715</button>`
          : '';

        const isEditing = Boolean(d.identity) && editingDeviceIdentity === d.identity;
        const currentLabel = d.alias || d.model || d.name;
        const nameHtml = isEditing
          ? renderInlineRenameInput(d.identity, editingDeviceDraft)
          : `<div class="device-name">${escapeHtml(d.name)}</div>`;
        const metaText = buildDeviceMeta(d, [statusLabel]);

        return `
          <div class="device-item network-device-item ${isConnected ? 'selected' : ''}">
            <span class="device-dot ${dotClass}"></span>
            <div class="device-info">
              ${nameHtml}
              <div class="device-meta">${escapeHtml(metaText)}</div>
            </div>
            <div class="network-device-actions">
              ${actionBtn}
              ${renderRenameControl(d.identity, currentLabel)}
              ${autoBtn}
              ${forgetBtn}
            </div>
            <span class="device-type-badge ${statusClass}">${statusLabel.toUpperCase()}</span>
          </div>
        `;
      })
      .join('');

    el.networkDevicesList.querySelectorAll('[data-action="connect"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setBusy(btn, true, 'Connecting...');
        post('connectNetworkDevice', {
          ip: btn.dataset.ip,
          port: Number(btn.dataset.port || 5555),
        });
      });
    });

    el.networkDevicesList.querySelectorAll('[data-action="disconnect"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        post('disconnectDevice', { endpoint: btn.dataset.endpoint });
      });
    });

    el.networkDevicesList.querySelectorAll('[data-action="rename-device"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        startDeviceRename(btn.dataset.identity, btn.dataset.current);
      });
    });

    el.networkDevicesList.querySelectorAll('[data-action="toggle-auto"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = btn.dataset.auto !== '1';
        post('toggleAutoReconnectDevice', {
          identity: btn.dataset.identity,
          autoReconnect: next,
        });
      });
    });

    el.networkDevicesList.querySelectorAll('[data-action="forget"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        post('forgetRememberedDevice', { identity: btn.dataset.identity });
      });
    });

    wireInlineRenameInput(el.networkDevicesList);
  }

  function renderProject() {
    const projects = state.projects || [];
    if (projects.length > 1) {
      el.projectSelect.classList.remove('hidden');
      el.projectSelect.innerHTML = projects
        .map(
          (p) =>
            `<option value="${escapeHtml(p.path)}" ${
              state.project && p.path === state.project.path ? 'selected' : ''
            }>${escapeHtml(p.name)}</option>`,
        )
        .join('');
    } else {
      el.projectSelect.classList.add('hidden');
    }

    if (state.project) {
      el.projectName.textContent = state.project.name;
      el.projectBadge.textContent = 'Flutter';
      el.projectBadge.className = 'badge badge-ok';
    } else {
      el.projectName.textContent = 'No Flutter project';
      el.projectBadge.textContent = 'Not detected';
      el.projectBadge.className = 'badge badge-muted';
    }
  }

  function renderToolchain() {
    const tc = state.toolchain;
    if (!tc) return;

    if (tc.allInstalled) {
      el.toolchainBadge.textContent = 'All Ready';
      el.toolchainBadge.className = 'badge badge-ok';
    } else {
      el.toolchainBadge.textContent = `${tc.missingCount} Missing`;
      el.toolchainBadge.className = 'badge badge-warn';
    }

    el.toolchainList.innerHTML = (tc.tools || [])
      .map((t) => {
        const statusCls = t.installed ? 'tc-ok' : 'tc-missing';
        const statusIcon = t.installed ? '\u2713' : '!';
        const versionStr = t.installed ? escapeHtml(t.version || 'Installed') : 'Not installed';
        const actionHtml = t.installed
          ? ''
          : `<button class="btn btn-xs btn-primary tc-install-btn" data-tool="${escapeHtml(
              t.id,
            )}">${escapeHtml(t.installLabel || 'Install')}</button>`;
        return `
          <div class="tc-item ${statusCls}">
            <span class="tc-icon">${statusIcon}</span>
            <div class="tc-info">
              <div class="tc-name">${escapeHtml(t.name)}</div>
              <div class="tc-meta">${versionStr} &middot; ${escapeHtml(t.description)}</div>
            </div>
            ${actionHtml}
          </div>
        `;
      })
      .join('');

    el.toolchainList.querySelectorAll('.tc-install-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        post('installTool', { toolId: btn.dataset.tool });
      });
    });
  }

  const appIdentityMod = mod.createAppIdentityModule
    ? mod.createAppIdentityModule(createDeps())
    : null;
  const assetAssistantMod = mod.createAssetAssistantModule
    ? mod.createAssetAssistantModule(createDeps())
    : null;
  const localizationMod = mod.createLocalizationModule
    ? mod.createLocalizationModule(createDeps())
    : null;
  const pubHealthMod = mod.createPubHealthModule
    ? mod.createPubHealthModule(createDeps())
    : null;
  const permissionManagerMod = mod.createPermissionManagerModule
    ? mod.createPermissionManagerModule(createDeps())
    : null;
  const codeCleanupMod = mod.createCodeCleanupModule
    ? mod.createCodeCleanupModule(createDeps())
    : null;
  const buildRunnerMod = mod.createBuildRunnerModule
    ? mod.createBuildRunnerModule(createDeps())
    : null;
  const apkSizeMod = mod.createApkSizeModule ? mod.createApkSizeModule(createDeps()) : null;
  const storageInspectorMod = mod.createStorageInspectorModule
    ? mod.createStorageInspectorModule(createDeps())
    : null;
  const deviceEnvironmentMod = mod.createDeviceEnvironmentModule
    ? mod.createDeviceEnvironmentModule(createDeps())
    : null;
  const proxyMod = mod.createProxyModule ? mod.createProxyModule(createDeps()) : null;
  const flavorsMod = mod.createFlavorsModule ? mod.createFlavorsModule(createDeps()) : null;
  const deepLinkStudioMod = mod.createDeepLinkStudioModule
    ? mod.createDeepLinkStudioModule(createDeps())
    : null;
  const screenPowerMod = mod.createScreenPowerModule
    ? mod.createScreenPowerModule(createDeps())
    : null;
  const workflowMod = mod.createWorkflowModule ? mod.createWorkflowModule(createDeps()) : null;
  const mcpHubMod = mod.createMcpHubModule ? mod.createMcpHubModule(createDeps()) : null;
  const debugOverlaysMod = mod.createDebugOverlaysModule
    ? mod.createDebugOverlaysModule(createDeps())
    : null;
  const mockGpsMod = mod.createMockGpsModule ? mod.createMockGpsModule(createDeps()) : null;
  const mirrorSetupMod = mod.createMirrorSetupModule
    ? mod.createMirrorSetupModule(createDeps())
    : null;
  const compatDoctorMod = mod.createCompatDoctorModule
    ? mod.createCompatDoctorModule(createDeps())
    : null;
  const signingKeyMod = mod.createSigningKeyModule
    ? mod.createSigningKeyModule(createDeps())
    : null;
  const sslDoctorMod = mod.createSslDoctorModule
    ? mod.createSslDoctorModule(createDeps())
    : null;

  function renderAppIdentity() {
    if (appIdentityMod) appIdentityMod.render();
  }

  function renderAssets() {
    if (assetAssistantMod) assetAssistantMod.render();
  }

  function renderLocalization() {
    if (localizationMod) localizationMod.render();
  }

  function renderPubHealth() {
    if (pubHealthMod) pubHealthMod.render();
  }

  function renderPermissions() {
    if (permissionManagerMod) permissionManagerMod.render();
  }

  function renderCodeCleanup() {
    if (codeCleanupMod) codeCleanupMod.render();
  }

  function renderBuildRunner() {
    if (buildRunnerMod) buildRunnerMod.render();
  }

  function renderApkSize() {
    if (apkSizeMod) apkSizeMod.render();
  }

  function renderStorageInspector() {
    if (storageInspectorMod) storageInspectorMod.render();
  }

  function renderDeviceEnv() {
    if (deviceEnvironmentMod) deviceEnvironmentMod.render();
  }

  function renderProxyState() {
    if (proxyMod) proxyMod.render();
  }

  function renderFlavors() {
    if (flavorsMod) flavorsMod.render();
  }

  function renderDeepLinks() {
    if (deepLinkStudioMod) deepLinkStudioMod.render();
  }

  function renderScreenPower() {
    if (screenPowerMod) screenPowerMod.render();
  }

  function renderWorkflows() {
    if (workflowMod) workflowMod.render();
  }

  function renderMcpStatus() {
    if (mcpHubMod) mcpHubMod.render();
  }

  function renderDebugOverlays() {
    if (debugOverlaysMod) debugOverlaysMod.render();
  }

  function renderMockGps() {
    if (mockGpsMod) mockGpsMod.render();
  }

  function renderMirrorProfile() {
    if (mirrorSetupMod) mirrorSetupMod.render();
  }

  function renderCompatReport() {
    if (compatDoctorMod) compatDoctorMod.render();
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let val = bytes;
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024;
      i++;
    }
    return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function renderControls() {
    const hasDevice = Boolean(state.selectedDeviceId) || (state.connectedDevices || []).length > 0;
    const hasProject = Boolean(state.project);

    el.runBtn.disabled = !hasDevice || !hasProject || state.isRunning;
    el.stopBtn.disabled = !state.isRunning;
    el.reloadBtn.disabled = !state.isRunning;
    el.restartBtn.disabled = !state.isRunning;

    el.mirrorBtn.disabled = !hasDevice;
    el.screenshotBtn.disabled = !hasDevice;
    el.recordBtn.disabled = !hasDevice;
    if (el.wirelessDebugBtn) {
      el.wirelessDebugBtn.disabled = !hasDevice;
    }

    if (state.isMirroring) {
      el.mirrorBtn.classList.add('is-active');
      el.mirrorBtnLabel.textContent = 'Stop Mirror';
    } else {
      el.mirrorBtn.classList.remove('is-active');
      el.mirrorBtnLabel.textContent = 'Mirror Screen';
    }

    if (state.isRecording) {
      el.recordBtn.classList.add('is-recording');
      el.recordBtnLabel.textContent = 'Stop Rec';
    } else {
      el.recordBtn.classList.remove('is-recording');
      el.recordBtnLabel.textContent = 'Record';
    }

    setBusy(el.pairConnectBtn, state.isPairing, 'Pairing...');
    setBusy(el.connectBtn, state.isConnecting, 'Connecting...');
    setBusy(el.connectUsbBtn, state.isConnecting, 'Enabling...');

    document.querySelectorAll('.seg-btn[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.selectedRunMode);
    });

    if (state.lastManualIp && !el.connectIp.value) {
      el.connectIp.value = state.lastManualIp;
    }
    if (state.lastManualPort && !el.connectPort.value) {
      el.connectPort.value = String(state.lastManualPort);
    }

    if (state.error) {
      el.errorBanner.textContent = state.error;
      el.errorBanner.classList.remove('hidden');
    } else {
      el.errorBanner.classList.add('hidden');
    }

    if (state.isRunning) {
      el.statusText.textContent = 'App Running';
    } else if (state.isAutoReconnecting) {
      el.statusText.textContent = `Reconnecting (${state.reconnectAttempts})...`;
    } else if (hasDevice) {
      el.statusText.textContent = 'Device Ready';
    } else {
      el.statusText.textContent = 'Waiting for Device';
    }
  }

  function applyState(patch) {
    Object.assign(state, patch);
    if (patch.clearLogs) clearLogs();
    if (patch.log) appendLog(patch.log, Boolean(patch.isError));
    renderProject();
    renderToolchain();
    renderAppIdentity();
    renderAssets();
    renderLocalization();
    renderPubHealth();
    renderPermissions();
    renderCodeCleanup();
    renderBuildRunner();
    renderApkSize();
    renderStorageInspector();
    renderDeviceEnv();
    renderProxyState();
    renderFlavors();
    renderDeepLinks();
    renderScreenPower();
    renderWorkflows();
    renderMcpStatus();
    renderDebugOverlays();
    renderMockGps();
    renderMirrorProfile();
    renderCompatReport();
    renderDevices();
    renderNetworkDevices();
    renderControls();
  }

  if (mod.wireHostDispatch) {
    mod.wireHostDispatch({
      el,
      post,
      setBusy,
      applyState,
      modules: {
        appIdentityMod,
        assetAssistantMod,
        localizationMod,
        pubHealthMod,
        permissionManagerMod,
        codeCleanupMod,
        buildRunnerMod,
        apkSizeMod,
        storageInspectorMod,
        deviceEnvironmentMod,
        proxyMod,
        flavorsMod,
        deepLinkStudioMod,
        screenPowerMod,
        workflowMod,
        mcpHubMod,
        debugOverlaysMod,
        mockGpsMod,
        mirrorSetupMod,
        compatDoctorMod,
        signingKeyMod,
        sslDoctorMod,
      },
    });
  }

  post('ready');
})();
