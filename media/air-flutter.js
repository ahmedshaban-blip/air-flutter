// Air Flutter Webview JavaScript
console.log('🔄 Air Flutter JS loading...');

class AirFlutterWebview {
    constructor() {
        this.isExecuting = false; // Prevent duplicate execution
        this.activeOperations = new Map();
        this.mirroringState = { isMirroring: false, displayOff: false, serial: null };
        this.initializeEventListeners();
        this.initializeToasts();
        console.log('✅ Air Flutter Webview initialized');
    }

    initializeEventListeners() {
        try {
            const refreshBtn = document.getElementById('refreshDevicesBtn');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', () => {
                    if (!this.isExecuting) {
                        this.refreshDevices();
                    }
                });
            }

            const refreshUsbBtn = document.getElementById('refreshUsbDevicesBtn');
            if (refreshUsbBtn) {
                refreshUsbBtn.addEventListener('click', () => this.refreshDevices(refreshUsbBtn));
            }

            const setScrcpyPathBtn = document.getElementById('setScrcpyPathBtn');
            if (setScrcpyPathBtn) {
                setScrcpyPathBtn.addEventListener('click', () => {
                    this.sendMessage('setScrcpyPath', {});
                });
            }

            const stopMirrorBtn = document.getElementById('stopMirrorBtn');
            if (stopMirrorBtn) {
                stopMirrorBtn.addEventListener('click', () => {
                    this.stopMirroring();
                });
            }

            this.bindDeviceActions('usbDevicesList');
            this.bindDeviceActions('networkDevicesList');
            this.bindDeviceActions('devicesList');
            this.bindPairingCard();
            this.initWorkflowModal();
            this.initFlavorsModal();
            this.initAppIdentityModal?.();
            this.initProxyModal();
            this.initRecording();
            this.initAgentScaffoldModal();
            this.initCompatDoctorModal();
            this.initSigningKeyModal();
            this.initAssetAssistant();
            this.initCodeCleanup();
            this.initPermissionManager();
            this.initAppStateWiper();
            this.initDeepLinkStudio();
            this.initLocalhostBridge();
            this.initMirrorSetupModal();
            this.initMcpModal();
            this.initStorageInspector?.();
            this.initDebugOverlays?.();
            this.initMockGps?.();
            this.initApkSize?.();
            this.initPubHealth?.();
            this.initBuildRunner?.();
            this.initIconSplash?.();
            this.initDeviceEnvironment?.();
            this.initLocalization?.();
            this.initSslDoctor?.();
            this.initPanelNav?.();
            this.initModalController?.();
            this.bindActiveDeviceSwitch?.();

            const setupGuideBtn = document.querySelector('button[onclick*="showTroubleshootingGuide"]');
            if (setupGuideBtn) {
                setupGuideBtn.removeAttribute('onclick');
                setupGuideBtn.addEventListener('click', () => this.showTroubleshootingGuide());
            }

            // Wire every command row to the extension host.
            const commandButtons = document.querySelectorAll('button[onclick*="airFlutter.executeFlutterCommand"]');
            commandButtons.forEach(button => {
                const onclickAttr = button.getAttribute('onclick');
                if (!onclickAttr) {
                    return;
                }
                const match = onclickAttr.match(/airFlutter\.executeFlutterCommand\('([^']+)'\)/);
                if (!match || !match[1]) {
                    return;
                }
                const commandId = match[1];
                button.dataset.command = commandId;
                button.removeAttribute('onclick');
                button.addEventListener('click', () => this.executeFlutterCommand(commandId));
            });

            const clearStatusBtn = document.getElementById('clearStatusBtn');
            if (clearStatusBtn) {
                clearStatusBtn.addEventListener('click', () => this.clearStatusMessages());
            }
        } catch (error) {
            console.error('❌ Error initializing event listeners:', error);
        }
    }

    refreshDevices(triggerButton) {
        const refreshBtn = triggerButton || document.getElementById('refreshDevicesBtn');
        if (!refreshBtn) {
            return;
        }
        if (!refreshBtn.dataset.idleHtml) refreshBtn.dataset.idleHtml = refreshBtn.innerHTML;
        refreshBtn.innerHTML = '<span class="af-spinner af-spinner-sm"></span>';
        refreshBtn.disabled = true;

        this.sendMessage('refreshDevices', {});
    }

    executeFlutterCommand(commandId) {
        if (this.isExecuting) {
            console.log('Command already executing, skipping:', commandId);
            return;
        }

        this.isExecuting = true;
        console.log('Executing Flutter command:', commandId);

        this.addStatusMessage(`Executing Flutter command: ${commandId}`, 'info');
        this.sendMessage('runFlutterCommand', { commandId });

        let buttons = Array.from(document.querySelectorAll(`[data-command="${commandId}"]`));
        if (buttons.length === 0) {
            buttons = Array.from(document.querySelectorAll('button')).filter(btn => {
                const onclick = btn.getAttribute('onclick');
                return onclick && onclick.includes(`executeFlutterCommand('${commandId}')`);
            });
        }

        buttons.forEach(button => {
            if (!button.dataset.idleHtml) button.dataset.idleHtml = button.innerHTML;
            button.classList.add('is-running');
            button.disabled = true;
        });
    }

    /**
     * Rename in place. The row keeps its shape: the name becomes an input for as long
     * as it takes to type, Enter saves, Escape puts the old name back, and saving an
     * empty field clears the alias so the row falls back to the model adb reported.
     */
    beginRename(button) {
        const row = button.closest('.device');
        const heading = row && row.querySelector('h4');
        const identity = button.dataset.deviceIdentity;
        if (!heading || !identity || row.querySelector('.device-rename-input')) {
            return;
        }
        const current = button.dataset.deviceAlias || '';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'device-rename-input';
        input.value = current;
        input.placeholder = heading.textContent.trim();
        input.setAttribute('aria-label', 'Device name');
        input.maxLength = 48;
        heading.hidden = true;
        heading.parentElement.insertBefore(input, heading.nextSibling);
        input.focus();
        input.select();
        let done = false;
        const finish = save => {
            if (done) {
                return;
            }
            done = true;
            const alias = save ? input.value.trim() : current;
            input.remove();
            heading.hidden = false;
            if (save) {
                this.sendMessage('renameDevice', { identity, alias });
            }
        };
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                finish(true);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                finish(false);
            }
        });
        input.addEventListener('blur', () => finish(false));
    }

    updateDevicesList(devices) {
        const devicesList = document.getElementById('devicesList');
        if (!devicesList) {
            return;
        }

        if (!devices || devices.length === 0) {
            devicesList.innerHTML = `
                <p class="empty"><i class="fas fa-mobile-screen"></i><span>No device connected</span></p>
            `;
            if (this.updateDeepLinkDevices) this.updateDeepLinkDevices([]);
            return;
        }

        devicesList.innerHTML = devices.map(device => {
            const offline = device.status !== 'online' ? 'disabled' : '';
            const controlsActiveMirror = this.mirroringState.isMirroring && this.mirroringState.serial === device.id;
            const shouldTurnDisplayOff = controlsActiveMirror && !this.mirroringState.displayOff;
            const displayAction = controlsActiveMirror ? 'toggle-display' : 'wake';
            const displayTitle = shouldTurnDisplayOff ? 'Turn display off' : 'Wake screen';
            const displayDescription = shouldTurnDisplayOff ? 'Keep mirror running' : 'Turn this display on';
            const isArmed = this.isDisconnectArmed(device.id);
            return `
            <div class="device">
                <div class="device-row">
                    <span class="dot ${device.status}" aria-hidden="true"></span>
                    <div class="device-id">
                        <h4>${this.escapeHtml(device.name)}${device.transport === 'emulator' ? '<span class="device-kind-badge">Emulator</span>' : ''}</h4>
                        <span class="mono">${this.escapeHtml(device.id)} · ${this.escapeHtml(device.transport)}${device.alias && device.model ? ` · ${this.escapeHtml(device.model)}` : ''}</span>
                        <span class="device-state ${device.status}">${device.status}</span>
                    </div>
                    <div class="device-actions">
                        ${device.identity ? `<button class="icon-btn" type="button" data-device-action="rename" data-device-identity="${this.escapeHtml(device.identity)}" data-device-alias="${this.escapeHtml(device.alias || '')}" title="Rename this phone" aria-label="Rename"><i class="fas fa-pen"></i></button>` : ''}
                        <button class="icon-btn icon-btn-danger${isArmed ? ' is-armed' : ''}" data-device-action="disconnect" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(device.name)}" title="${isArmed ? 'Click again to confirm — you will need USB to reconnect' : 'Disconnect'}" aria-label="${isArmed ? 'Confirm disconnect' : 'Disconnect'}" ${device.transport !== 'wireless' ? 'disabled' : ''}>
                            <i class="fas fa-unlink"></i>
                        </button>
                        <button class="btn btn-quiet btn-xs" type="button" data-device-action="disconnect" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(device.name)}" ${device.transport !== 'wireless' ? 'disabled' : ''}>${isArmed ? 'Confirm disconnect' : 'Disconnect'}</button>
                    </div>
                </div>
                <div class="device-mirror">
                    <button class="mirror-btn" data-device-action="mirror" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(device.name)}" title="Standard mirroring: Display on PC & phone" ${offline}>
                        <span class="mirror-btn-title">Mirror</span>
                        <span class="mirror-btn-desc">Display on PC & phone</span>
                    </button>
                    <button class="mirror-btn" data-device-action="mirror-keys" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(device.name)}" title="Eco mode: Phone dark, keyboard active" ${offline}>
                        <span class="mirror-btn-title">Screen Off + Keys</span>
                        <span class="mirror-btn-desc">Phone dark, keyboard active</span>
                    </button>
                    <button class="mirror-btn" data-display-power-control data-device-online="${device.status === 'online'}" data-device-action="${displayAction}" data-device-id="${this.escapeHtml(device.id)}" title="${displayTitle}" ${offline}>
                        <span class="mirror-btn-title">${displayTitle}</span>
                        <span class="mirror-btn-desc">${displayDescription}</span>
                    </button>
                </div>
            </div>
        `;
        }).join('');
        if (this.updateDeepLinkDevices) this.updateDeepLinkDevices(devices);
    }

    updateUsbDevicesList(devices) {
        const devicesList = document.getElementById('usbDevicesList');
        if (!devicesList) {
            return;
        }

        if (!devices || devices.length === 0) {
            devicesList.innerHTML = `
                <p class="empty"><i class="fas fa-usb"></i><span>No USB device attached</span></p>
            `;
            return;
        }

        devicesList.innerHTML = devices.map(device => `
            <div class="device">
                <div class="device-id">
                    <h4>${this.escapeHtml(device.name)}</h4>
                    <span class="mono">${this.escapeHtml(device.id)}</span>
                </div>
                <button class="btn btn-primary btn-block" data-device-action="connect-usb" data-device-id="${this.escapeHtml(device.id)}" ${device.status !== 'online' ? 'disabled' : ''}>
                    <i class="fas fa-wifi"></i> ${device.status === 'unauthorized' ? 'Authorize on phone' : 'Connect wirelessly'}
                </button>
            </div>
        `).join('');
    }

    updateNetworkDevicesList(devices, note, connectedCount = 0) {
        const devicesList = document.getElementById('networkDevicesList');
        if (!devicesList) {
            return;
        }

        // A missing tool is a note in the section, never a dead refresh.
        const noteHtml = note
            ? `<p class="device-note"><i class="fas fa-circle-info"></i><span>${this.escapeHtml(note)}</span>
                 <button class="btn btn-quiet btn-xs" type="button" data-device-action="setup-guide">Setup guide</button></p>`
            : '';

        if (!devices || devices.length === 0) {
            // A connected phone is deliberately not repeated here. Saying where it went
            // matters more than the empty state looking tidy.
            const connectedHint = connectedCount > 0
                ? `<p class="device-hint">${connectedCount === 1 ? 'Your connected device is shown in Connected above.' : `Your ${connectedCount} connected devices are shown in Connected above.`}</p>`
                : '';
            devicesList.innerHTML = noteHtml + `
                <p class="empty"><i class="fas fa-wifi"></i><span>No device found on this network</span></p>
                ${connectedHint}
                <p class="device-hint">Nothing remembered yet. A phone you connect to is kept here for next time.</p>
            `;
            return;
        }

        const stateLabel = (state) => {
            if (state === 'device') { return 'authorised'; }
            if (state === 'unauthorized') { return 'not authorised'; }
            if (state === 'offline') { return 'offline'; }
            return 'adb state unknown';
        };

        devicesList.innerHTML = devices.map(device => {
            const address = device.ip
                ? device.ip + (device.port ? ':' + device.port : '')
                : device.endpoint;
            const facts = [];
            if (device.vendor) { facts.push(this.escapeHtml(device.vendor)); }
            if (device.mac) { facts.push(this.escapeHtml(device.mac)); }
            if (device.adbState) { facts.push(stateLabel(device.adbState)); }
            const badge = device.lastConnected
                ? '<span class="ff-pill ff-pill-accent">Last used</span>'
                : '';
            // A row the network is not advertising right now, kept because we have
            // connected to this phone before. Say so, so it never looks live.
            const rememberedBadge = device.remembered
                ? '<span class="ff-pill">Remembered</span>'
                : '';
            // Forget is offered only on a remembered row, and the host refuses to drop a
            // live connection, so this can never cut off a phone that is working.
            const forgetButton = device.remembered
                ? `<button class="btn btn-quiet btn-xs" type="button" data-device-action="forget" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(device.name)}">Forget</button>`
                : '';
            // A name the user chose hides the model, so the model goes beside the
            // address instead: the row still says which phone this is.
            if (device.alias && device.model && !facts.includes(this.escapeHtml(device.model))) {
                facts.push(this.escapeHtml(device.model));
            }
            const renameButton = device.identity
                ? `<button class="btn btn-quiet btn-xs" type="button" data-device-action="rename" data-device-identity="${this.escapeHtml(device.identity)}" data-device-alias="${this.escapeHtml(device.alias || '')}" title="Rename this phone">Rename</button>`
                : '';
            return `
            <div class="device">
                <div class="device-id">
                    <h4>${this.escapeHtml(device.name)}${badge}${rememberedBadge}</h4>
                    <span class="mono">${this.escapeHtml(address)}</span>
                    ${facts.length ? `<span class="device-facts">${facts.join(' \u00b7 ')}</span>` : ''}
                </div>
                <button class="btn btn-primary btn-block" data-device-action="connect-network" data-device-endpoint="${this.escapeHtml(device.endpoint)}">
                    <i class="fas fa-link"></i> Connect
                </button>
                ${renameButton}
                ${forgetButton}
            </div>
        `;
        }).join('');
    }

    bindDeviceActions(containerId) {
        const container = document.getElementById(containerId);
        if (!container) {
            return;
        }

        container.addEventListener('click', event => {
            const button = event.target.closest('button[data-device-action]');
            if (!button || button.disabled) {
                return;
            }

            const deviceId = button.dataset.deviceId;
            const endpoint = button.dataset.deviceEndpoint;
            const action = button.dataset.deviceAction;

            if (action === 'rename') {
                this.beginRename(button);
            } else if (action === 'forget') {
                this.sendMessage('forgetDevice', { deviceId });
            } else if (action === 'connect-usb') {
                button.disabled = true;
                button.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Connecting…';
                this.sendMessage('connectUsbDevice', { deviceId });
            } else if (action === 'mirror') {
                this.openMirrorSetup(deviceId, button.dataset.deviceName, 'screen');
            } else if (action === 'mirror-off') {
                this.openMirrorSetup(deviceId, button.dataset.deviceName, 'screen-off');
            } else if (action === 'mirror-keys') {
                this.openMirrorSetup(deviceId, button.dataset.deviceName, 'keyboard');
            } else if (action === 'wake') {
                button.disabled = true;
                button.innerHTML = '<span class="af-spinner af-spinner-sm"></span>';
                this.sendMessage('wakeDevice', { deviceId });
                this.addStatusMessage(`Waking screen: ${deviceId}`, 'info');
                setTimeout(() => { button.disabled = false; button.innerHTML = '<span class="mirror-btn-title">Wake screen</span>'; }, 1500);
            } else if (action === 'toggle-display') {
                button.disabled = true;
                button.innerHTML = '<span class="af-spinner af-spinner-sm"></span>';
                this.sendMessage('toggleMirrorDisplay', { deviceId });
                this.addStatusMessage(
                    this.mirroringState.displayOff ? `Waking screen: ${deviceId}` : `Turning display off: ${deviceId}`,
                    'info'
                );
            } else if (action === 'mirror-virtual') {
                this.sendMessage('mirrorDevice', { deviceId, mode: 'virtual-display' });
            } else if (action === 'disconnect') {
                // Losing wireless ADB is the failure this product exists to
                // prevent, so make it a two-click action rather than one. The
                // armed state is keyed by device id and survives the list
                // re-render that device polling performs.
                const deviceName = button.dataset.deviceName || deviceId;
                if (!this.isDisconnectArmed(deviceId)) {
                    this.armDisconnect(deviceId, deviceName);
                    button.innerHTML = '<span class="mirror-btn-title">Confirm</span>';
                    button.classList.add('is-armed');
                    button.setAttribute('aria-label', 'Confirm disconnect');
                    button.setAttribute('title', 'Click again to confirm — you will need USB to reconnect');
                    this.addStatusMessage(`Click again to disconnect ${deviceName} — you'll need USB to reconnect.`, 'warn');
                    return;
                }
                this.disarmDisconnect(deviceId);
                button.disabled = true;
                button.innerHTML = '<span class="af-spinner af-spinner-sm"></span>';
                this.sendMessage('disconnectDevice', { deviceId });
                this.addStatusMessage(`Disconnecting device: ${deviceId}`, 'info');
            } else if (action === 'connect-network') {
                button.disabled = true;
                button.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Connecting…';
                this.sendMessage('connectNetworkDevice', { endpoint });
            } else if (action === 'setup-guide') {
                if (typeof window.showTroubleshootingGuide === 'function') {
                    window.showTroubleshootingGuide();
                }
            }
        });
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    showTroubleshootingGuide() {
        this.sendMessage('showTroubleshootingGuide', {});
        this.addStatusMessage('Opening device setup guide', 'info');
    }

    stopMirroring() {
        const stopMirrorBtn = document.getElementById('stopMirrorBtn');
        if (stopMirrorBtn) {
            stopMirrorBtn.disabled = true;
            stopMirrorBtn.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Stopping…';
        }
        this.sendMessage('stopMirroring', {});
        this.addStatusMessage('Stopping screen mirroring…', 'info');
    }

    updateMirroringState(state) {
        this.mirroringState = {
            isMirroring: Boolean(state && state.isMirroring),
            displayOff: Boolean(state && state.displayOff),
            serial: state && state.serial ? state.serial : null
        };
        this.isMirroring = this.mirroringState.isMirroring;
        const stopMirrorBtn = document.getElementById('stopMirrorBtn');
        if (stopMirrorBtn) {
            if (this.isMirroring) {
                stopMirrorBtn.classList.remove('btn-quiet');
                stopMirrorBtn.classList.add('btn-danger', 'is-active-mirror');
                stopMirrorBtn.innerHTML = '<i class="fas fa-stop"></i> Stop Mirroring (Active)';
                stopMirrorBtn.disabled = false;
                stopMirrorBtn.title = 'Active screen mirroring session. Click to stop.';
            } else {
                stopMirrorBtn.classList.add('btn-quiet');
                stopMirrorBtn.classList.remove('btn-danger', 'is-active-mirror');
                stopMirrorBtn.innerHTML = '<i class="fas fa-stop"></i> Stop mirroring';
                stopMirrorBtn.disabled = true;
                stopMirrorBtn.title = 'No active screen mirroring session';
            }
        }

        document.querySelectorAll('#devicesList button[data-display-power-control]').forEach(button => {
            const title = button.querySelector('.mirror-btn-title');
            const description = button.querySelector('.mirror-btn-desc');
            if (!title || !description) {
                return;
            }
            const controlsActiveMirror = this.mirroringState.isMirroring &&
                button.dataset.deviceId === this.mirroringState.serial;
            const shouldTurnOff = controlsActiveMirror && !this.mirroringState.displayOff;
            button.dataset.deviceAction = controlsActiveMirror ? 'toggle-display' : 'wake';
            button.title = shouldTurnOff ? 'Turn display off' : 'Wake screen';
            title.textContent = shouldTurnOff ? 'Turn display off' : 'Wake screen';
            description.textContent = shouldTurnOff ? 'Keep mirror running' : 'Turn this display on';
            button.disabled = button.dataset.deviceOnline !== 'true';
        });
    }

    // Status log
    addStatusMessage(message, type = 'info') {
        const statusContainer = document.getElementById('statusMessages');
        if (!statusContainer) {
            return;
        }

        const levels = {
            info: { tag: 'INFO', className: 'log-info' },
            success: { tag: 'OK', className: 'log-success' },
            warning: { tag: 'WARN', className: 'log-warning' },
            error: { tag: 'ERR', className: 'log-error' }
        };
        const level = levels[type] || levels.info;
        const timestamp = new Date().toLocaleTimeString([], { hour12: false });
        const text = String(message ?? '').replace(/^[\p{Extended_Pictographic}\u200d\ufe0f]+\s*/u, '');

        const placeholder = statusContainer.querySelector('.log-empty');
        if (placeholder) {
            placeholder.remove();
        }

        const statusLine = document.createElement('div');
        statusLine.className = `log-line ${level.className}`;
        statusLine.innerHTML = `
            <span class="log-time">${this.escapeHtml(timestamp)}</span>
            <span class="log-tag">${level.tag}</span>
            <span class="log-text">${this.escapeHtml(text)}</span>
        `;

        statusContainer.appendChild(statusLine);
        statusContainer.scrollTop = statusContainer.scrollHeight;

        if (statusContainer.children.length > 60) {
            statusContainer.removeChild(statusContainer.firstChild);
        }
    }

    clearStatusMessages() {
        const statusContainer = document.getElementById('statusMessages');
        if (!statusContainer) {
            return;
        }
        statusContainer.innerHTML = '<p class="log-empty">Log cleared</p>';
    }

    sendMessage(command, data) {
        try {
            if (window.vscode) {
                window.vscode.postMessage({
                    command: command,
                    ...data
                });
            } else {
                console.log('VSCode message (FALLBACK):', { command, ...data });
                this.addStatusMessage('Running without the extension host', 'warning');
            }
        } catch (error) {
            console.error('❌ Error sending message to extension:', error);
            this.addStatusMessage(`Failed to send message: ${error.message}`, 'error');
        }
    }

    initializeToasts() {
        document.querySelectorAll('.toast').forEach(toast => {
            const closeButton = toast.querySelector('[data-toast-close], .toast-close');
            if (closeButton) {
                closeButton.addEventListener('click', () => toast.classList.remove('is-visible'));
            }
        });
    }

    showToast(message, type = 'success') {
        const isError = type === 'error';
        const toast = document.getElementById(isError ? 'errorToast' : 'successToast');
        const body = document.getElementById(isError ? 'errorToastBody' : 'successToastBody');
        if (!toast || !body) {
            return;
        }

        body.textContent = message;
        toast.classList.add('is-visible');

        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 4200);
    }

    // Two-click confirmation for a destructive action. The first click arms the
    // button (relabelled with the consequence), the second performs it; the arm
    // expires after a few seconds. Returns true when the action should run now.
    armDestructiveAction(button, armedHtml, idleHtml, windowMs = 4000) {
        if (!button) return false;
        if (button.dataset.armed === 'true') {
            clearTimeout(Number(button.dataset.armTimer));
            delete button.dataset.armed;
            return true;
        }
        button.dataset.armed = 'true';
        const idle = idleHtml || button.innerHTML;
        if (!button.dataset.armIdleLabel) {
            button.dataset.armIdleLabel = button.getAttribute('aria-label') || '';
            button.dataset.armIdleTitle = button.getAttribute('title') || '';
        }
        button.innerHTML = armedHtml;
        button.classList.add('is-armed');
        // The accessible name must carry the consequence at the confirm step,
        // not just the visible label.
        button.setAttribute('aria-label', 'Confirm action');
        button.setAttribute('title', 'Click again to confirm');
        const timer = setTimeout(() => {
            if (button.dataset.armed === 'true') {
                delete button.dataset.armed;
                button.innerHTML = idle;
                button.classList.remove('is-armed');
                if (button.dataset.armIdleLabel) button.setAttribute('aria-label', button.dataset.armIdleLabel);
                if (button.dataset.armIdleTitle) button.setAttribute('title', button.dataset.armIdleTitle);
            }
        }, windowMs);
        button.dataset.armTimer = String(timer);
        return false;
    }

    // Device-keyed arm state for the disconnect control. Keying by device id
    // (not by DOM node) means the arm survives the full list re-render that
    // device polling performs every few seconds.
    isDisconnectArmed(deviceId) {
        return this.armedDisconnect && this.armedDisconnect.id === deviceId && Date.now() < this.armedDisconnect.until;
    }

    armDisconnect(deviceId, deviceName) {
        this.armedDisconnect = { id: deviceId, name: deviceName, until: Date.now() + 5000 };
        clearTimeout(this.armedDisconnectTimer);
        this.armedDisconnectTimer = setTimeout(() => {
            this.armedDisconnect = null;
            // Re-render so the button returns to its idle look if still visible.
            const list = document.getElementById('devicesList');
            const button = list && list.querySelector(`[data-device-action="disconnect"][data-device-id="${deviceId}"]`);
            if (button) {
                button.classList.remove('is-armed');
                button.setAttribute('aria-label', 'Disconnect');
                button.setAttribute('title', 'Disconnect');
            }
        }, 5000);
    }

    disarmDisconnect(deviceId) {
        if (deviceId && this.armedDisconnect && this.armedDisconnect.id !== deviceId) return;
        this.armedDisconnect = null;
        clearTimeout(this.armedDisconnectTimer);
    }

    bindPairingCard() {
        const button = document.getElementById('pairDeviceBtn');
        if (!button || button.dataset.bound === '1') {
            return;
        }
        button.dataset.bound = '1';
        button.addEventListener('click', () => {
            const value = (id) => (document.getElementById(id)?.value || '').trim();
            const line = document.getElementById('pairStatusLine');
            if (line) {
                line.className = 'pair-status is-busy';
                line.textContent = 'Pairing… this can take a few seconds.';
            }
            button.disabled = true;
            button.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Pairing…';
            // The host reports on every path it can see. If it never reports at
            // all - a hung adb, a host that threw before its own catch - this is
            // what gets the button out of the spinner. Nothing on this panel may
            // stay in a loading state because a message never arrived.
            clearTimeout(this.pairWatchdog);
            this.pairWatchdog = setTimeout(() => {
                this.renderPairResult({
                    ok: false,
                    message: 'Nothing came back from the pairing command within 90 seconds. It is either still running or it stopped without reporting. Open Wireless debugging > Pair device with pairing code again for a fresh port and code, then retry; if it keeps happening, run adb kill-server once and try again.'
                });
            }, 90000);
            this.sendMessage('pairDevice', {
                host: value('pairHostInput'),
                port: value('pairPortInput'),
                code: value('pairCodeInput'),
                connectPort: value('pairConnectPortInput')
            });
        });
    }

    // Pairing is two commands and a port hunt, not one call. Without this the
    // line said "Pairing… this can take a few seconds" for the whole 30 to 80
    // seconds, which reads as a hang even when every step is working.
    renderPairProgress(message) {
        const line = document.getElementById('pairStatusLine');
        if (!line || !message || !message.message) {
            return;
        }
        line.className = 'pair-status is-busy';
        line.textContent = message.message;
    }

    renderPairResult(message) {
        clearTimeout(this.pairWatchdog);
        this.pairWatchdog = null;
        const button = document.getElementById('pairDeviceBtn');
        if (button) {
            button.disabled = false;
            button.innerHTML = '<i class="fas fa-link"></i> Pair and connect';
        }
        const line = document.getElementById('pairStatusLine');
        if (!line) {
            return;
        }
        line.className = 'pair-status ' + (message.ok ? 'is-ok' : 'is-error');
        line.textContent = message.message || '';
        // Keep the endpoint on the line so the device-list refresh can retire the
        // sentence the moment that device stops being connected.
        if (message.ok && message.endpoint) {
            line.dataset.endpoint = message.endpoint;
        } else {
            delete line.dataset.endpoint;
        }
    }

    // The status line describes a moment. The device list is the truth, so every
    // refresh tells this line which devices are still connected; when the one it
    // names has gone, the line says so instead of repeating an old success.
    syncPairStatus(connected) {
        const line = document.getElementById('pairStatusLine');
        if (!line || !line.dataset.endpoint) {
            return;
        }
        const endpoint = line.dataset.endpoint;
        const list = Array.isArray(connected) ? connected : [];
        if (list.indexOf(endpoint) !== -1) {
            return;
        }
        delete line.dataset.endpoint;
        line.className = 'pair-status';
        line.textContent = endpoint + ' is not connected any more. Pair it again, or use Connect under On this network.';
    }

    // The active device is the one every command goes to. One chip per connected
    // phone, the chosen one marked, so two phones on one desk are never a guess.
    renderActiveDevice(devices, activeId) {
        if (Array.isArray(devices)) {
            this.lastDeviceList = devices;
        }
        const list = this.lastDeviceList || [];
        const row = document.getElementById('activeDeviceRow');
        const pill = document.getElementById('activeDeviceCount');
        if (pill) {
            pill.textContent = list.length ? list.length + ' connected' : 'None';
        }
        if (!row) {
            return;
        }
        row.textContent = '';
        if (!list.length) {
            const empty = document.createElement('p');
            empty.className = 'empty';
            empty.textContent = 'Connect or pair a phone and it becomes the active device.';
            row.appendChild(empty);
            return;
        }
        list.forEach(device => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'active-device-chip' + (device.id === activeId ? ' is-active' : '');
            chip.dataset.deviceId = device.id;
            chip.textContent = device.name || device.id;
            chip.setAttribute('title', device.id);
            chip.addEventListener('click', () => {
                this.sendMessage('setActiveDevice', { id: device.id });
            });
            row.appendChild(chip);
        });
    }

    // Switching the active phone while a mirror runs is the one switch that needs a
    // word from the user: the mirror would keep showing the old phone.
    showActiveDeviceSwitch(data) {
        const modal = document.getElementById('activeDeviceSwitchModal');
        if (!modal) {
            return;
        }
        this.pendingActiveDevice = data && data.id;
        const text = document.getElementById('activeDeviceSwitchText');
        if (text) {
            text.textContent = (data.name || data.id) + ' is not the phone being mirrored. Switching stops the mirror on ' + data.mirroring + '.';
        }
        modal.hidden = false;
    }

    hideActiveDeviceSwitch() {
        const modal = document.getElementById('activeDeviceSwitchModal');
        if (modal) {
            modal.hidden = true;
        }
        this.pendingActiveDevice = null;
    }

    confirmActiveDeviceSwitch() {
        const id = this.pendingActiveDevice;
        this.hideActiveDeviceSwitch();
        if (id) {
            this.sendMessage('setActiveDevice', { id, force: true });
        }
    }

    bindActiveDeviceSwitch() {
        const modal = document.getElementById('activeDeviceSwitchModal');
        if (!modal || modal.dataset.bound === '1') {
            return;
        }
        modal.dataset.bound = '1';
        document.getElementById('activeDeviceSwitchConfirmBtn')?.addEventListener('click', () => this.confirmActiveDeviceSwitch());
        document.getElementById('activeDeviceSwitchCancelBtn')?.addEventListener('click', () => this.hideActiveDeviceSwitch());
        document.getElementById('activeDeviceSwitchCloseBtn')?.addEventListener('click', () => this.hideActiveDeviceSwitch());
    }

    handleMessage(message) {
        try {
            // Let the per-tab Refresh button release its busy state on the
            // reply that matches the tab it dispatched (if one is pending).
            if (this.refreshBusyTab && typeof this.noteCommandReply === 'function') {
                this.noteCommandReply(message.command);
            }
            this.dispatchHostMessage(message);
        } catch (error) {
            console.error('❌ Error handling message from extension:', error);
        }
    }

    setOperationLoading(message) {
        if (message.operation === 'initialLoad') {
            this.setPanelInitialLoading(message.loading === true);
            return;
        }
        const id = String(message.operationId || message.operation || 'operation');
        if (message.loading) {
            this.activeOperations.set(id, {
                operation: message.operation,
                target: message.target
            });
        } else {
            this.activeOperations.delete(id);
            this.resetOperationControl(message.operation, message.target);
        }

        const indicator = document.getElementById('globalOperationIndicator');
        const label = document.getElementById('globalOperationLabel');
        if (!indicator || !label) return;
        const active = Array.from(this.activeOperations.values()).at(-1);
        indicator.hidden = !active;
        document.body.setAttribute('aria-busy', active ? 'true' : 'false');
        if (active) label.textContent = this.operationLabel(active.operation, active.target);
    }

    setPanelInitialLoading(loading) {
        const overlay = document.getElementById('panelInitialLoading');
        const shell = document.querySelector('.ff-shell');
        if (overlay) overlay.hidden = !loading;
        if (shell) {
            shell.toggleAttribute('inert', loading);
            shell.inert = loading;
        }
        document.body.setAttribute('aria-busy', loading ? 'true' : 'false');
    }

    operationLabel(operation, target) {
        const labels = {
            openWorkflowModal: 'Opening workflow generator…',
            selectWorkflowProject: 'Selecting Flutter project…',
            openSigningKeyModal: 'Opening signing key tool…',
            selectSigningKeyProject: 'Selecting Flutter project…',
            openFlavorsModal: 'Detecting Flutter flavors…',
            selectFlavorsProject: 'Selecting Flutter project…',
            openProxyModal: 'Reading network settings…',
            openAgentScaffoldModal: 'Opening agent scaffolder…',
            selectAgentScaffoldProject: 'Selecting project directory…',
            openCompatDoctorModal: 'Scanning compatibility…',
            selectCompatProject: 'Selecting Flutter project…',
            connectDevice: 'Connecting to device…',
            refreshDevices: 'Refreshing devices…',
            connectUsbDevice: 'Enabling wireless ADB…',
            connectNetworkDevice: 'Connecting wirelessly…',
            disconnectDevice: 'Disconnecting device…',
            mirrorDevice: 'Starting screen mirroring…',
            wakeDevice: 'Updating phone display…',
            stopMirroring: 'Stopping screen mirroring…',
            installApk: 'Installing APK…',
            sendText: 'Sending text to phone…',
            setScrcpyPath: 'Checking scrcpy…',
            generateWorkflow: 'Generating workflow…',
            createSigningKey: 'Creating signing key…',
            detectFlavors: 'Detecting Flutter flavors…',
            setupFlavors: 'Setting up Flutter flavors…',
            runFlavor: 'Running Flutter flavor…',
            buildFlavorApk: 'Building flavor APK…',
            buildAllFlavors: 'Building all flavor APKs…',
            getNetworkState: 'Reading network settings…',
            setProxy: 'Applying HTTP proxy…',
            clearProxy: 'Clearing HTTP proxy…',
            setPrivateDns: 'Applying Private DNS…',
            clearPrivateDns: 'Clearing Private DNS…',
            toggleScreenRecording: 'Updating screen recording…',
            generateAgentScaffold: 'Scaffolding AI agents…',
            runCompatDoctorScan: 'Scanning compatibility…',
            applyCompatUpgrades: 'Applying compatibility upgrades…',
            applyCustomStack: 'Applying custom build stack…',
            scanAssets: 'Scanning assets…',
            scanAndSyncAssets: 'Scanning and syncing assets…',
            generateAssetConstants: 'Generating asset constants…',
            deleteUnusedAsset: 'Deleting asset and rescanning…',
            runCodeCleanupScan: 'Analyzing code and packages…',
            deleteUnusedDartFile: 'Deleting file and rescanning…',
            loadAndroidPermissions: 'Reading Android permissions…',
            addAndroidPermissions: 'Updating Android permissions…',
            loadPermissions: 'Reading permissions…',
            addPermissions: 'Updating permissions…',
            clearAppCache: 'Clearing app cache…',
            resetAppDatabases: 'Resetting app databases…',
            factoryResetApp: 'Resetting app data…',
            clearAllAppData: 'Clearing all app data…',
            pickAppPackage: 'Loading app packages…',
            dispatchDeepLink: 'Dispatching deep link…',
            applyLocalhostBridge: 'Linking localhost port…',
            refreshLocalhostBridge: 'Refreshing localhost ports…',
            removeLocalhostBridge: 'Removing localhost port…',
            removeAllLocalhostBridges: 'Removing localhost ports…'
        };
        if (operation === 'runFlutterCommand') {
            const commands = {
                runFlutterDoctor: 'Running Flutter Doctor…',
                getPackages: 'Getting Flutter packages…',
                upgradePackages: 'Upgrading Flutter packages…',
                cleanProject: 'Cleaning Flutter project…',
                runApp: 'Running Flutter app…',
                buildAPK: 'Building APK…',
                buildAAB: 'Building App Bundle…'
            };
            return commands[target] || 'Running Flutter command…';
        }
        return labels[operation] || 'Working…';
    }

    resetOperationControl(operation, target) {
        if (operation === 'refreshDevices') {
            ['refreshDevicesBtn', 'refreshUsbDevicesBtn'].forEach(id => {
                const button = document.getElementById(id);
                if (!button) return;
                if (button.dataset.idleHtml) button.innerHTML = button.dataset.idleHtml;
                button.disabled = false;
            });
        }
        if (operation === 'runFlutterCommand') {
            document.querySelectorAll(`[data-command="${target}"]`).forEach(button => {
                if (button.dataset.idleHtml) button.innerHTML = button.dataset.idleHtml;
                button.classList.remove('is-running');
                button.disabled = false;
            });
            this.isExecuting = false;
        }

        const controls = {
            generateWorkflow: ['generateWorkflowSubmitBtn', '<i class="fas fa-magic"></i> Generate Workflow'],
            generateAgentScaffold: ['scaffoldSubmitBtn', '<i class="fas fa-robot"></i> Generate Agent(s)'],
            setupFlavors: ['setupFlavorsBtn', '<i class="fas fa-wand-magic-sparkles"></i> Setup Flavors (dev, staging, prod)'],
            buildFlavorApk: ['buildFlavorApkBtn', '<i class="fas fa-box"></i> Build APK'],
            buildAllFlavors: ['buildAllFlavorsBtn', '<i class="fas fa-boxes-stacked"></i> Build All Flavors']
        };
        const control = controls[operation];
        if (control) {
            const button = document.getElementById(control[0]);
            if (button) {
                button.disabled = false;
                button.innerHTML = control[1];
            }
        }
    }

}

// Mix in submodule capabilities
function mixinModule(targetClass, moduleClass) {
    if (!moduleClass) return;
    const proto = moduleClass.prototype || moduleClass;
    for (const prop of Object.getOwnPropertyNames(proto)) {
        if (prop !== 'constructor') {
            targetClass.prototype[prop] = proto[prop];
        }
    }
}

mixinModule(AirFlutterWebview, window.AirFlutterWorkflowModule);
mixinModule(AirFlutterWebview, window.AirFlutterFlavorsModule);
mixinModule(AirFlutterWebview, window.AirFlutterAppIdentityModule);
mixinModule(AirFlutterWebview, window.AirFlutterAppIdentityApplyModule);
mixinModule(AirFlutterWebview, window.AirFlutterProxyModule);
mixinModule(AirFlutterWebview, window.AirFlutterRecorderModule);
mixinModule(AirFlutterWebview, window.AirFlutterAgentScaffoldModule);
mixinModule(AirFlutterWebview, window.AirFlutterCompatDoctorModule);
mixinModule(AirFlutterWebview, window.AirFlutterSigningKeyModule);
mixinModule(AirFlutterWebview, window.AirFlutterAssetAssistantModule);
mixinModule(AirFlutterWebview, window.AirFlutterCodeCleanupModule);
mixinModule(AirFlutterWebview, window.AirFlutterPermissionManagerModule);
mixinModule(AirFlutterWebview, window.AirFlutterAppStateModule);
mixinModule(AirFlutterWebview, window.AirFlutterDeepLinkStudioModule);
mixinModule(AirFlutterWebview, window.AirFlutterLocalhostBridgeModule);
mixinModule(AirFlutterWebview, window.AirFlutterMirrorSetupModule);
mixinModule(AirFlutterWebview, window.AirFlutterMcpModule);
mixinModule(AirFlutterWebview, window.AirFlutterMcpCompanionModule);
mixinModule(AirFlutterWebview, window.AirFlutterMcpWizardModule);
mixinModule(AirFlutterWebview, window.AirFlutterStorageInspectorModule);
mixinModule(AirFlutterWebview, window.AirFlutterDebugOverlaysModule);
mixinModule(AirFlutterWebview, window.AirFlutterMockGpsModule);
mixinModule(AirFlutterWebview, window.AirFlutterApkSizeModule);
mixinModule(AirFlutterWebview, window.AirFlutterPubHealthModule);
mixinModule(AirFlutterWebview, window.AirFlutterBuildRunnerModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashBindModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashConversionModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashPreviewModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashOptionsModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashDarkModeModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashTransformModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashInspectionModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashSourceModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashTransformStageModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashPreviewStageModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashGradientModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashExportModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashRecordModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashStudioModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashPaintModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashApplyModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashSourceStageModule);
mixinModule(AirFlutterWebview, window.AirFlutterDeviceEnvironmentModule);
mixinModule(AirFlutterWebview, window.AirFlutterLocalizationModule);
mixinModule(AirFlutterWebview, window.AirFlutterSslDoctorModule);
mixinModule(AirFlutterWebview, window.AirFlutterPanelNavModule);
mixinModule(AirFlutterWebview, window.AirFlutterModalController);
mixinModule(AirFlutterWebview, window.AirFlutterHostDispatchModule);

// Feature constructors request host data immediately, so receive replies before initialization begins.
window.addEventListener('message', event => {
    window.airFlutterApp?.handleMessage(event.data);
});

// The pairing card's outcome belongs next to the card, not only in the global
// status strip, so a failed pair says what to do right where the fields are.
window.addEventListener('message', event => {
    if (event.data && event.data.command === 'pairResult') {
        window.airFlutterApp?.renderPairResult?.(event.data);
    }
    if (event.data && event.data.command === 'pairProgress') {
        window.airFlutterApp?.renderPairProgress?.(event.data);
    }
    if (event.data && event.data.command === 'pairStatusSync') {
        window.airFlutterApp?.syncPairStatus?.(event.data.connected);
    }
    if (event.data && event.data.command === 'updateDevices') {
        window.airFlutterApp?.renderActiveDevice?.(event.data.devices, event.data.activeId);
    }
    if (event.data && event.data.command === 'activeDeviceChanged') {
        window.airFlutterApp?.renderActiveDevice?.(null, event.data.id);
    }
    if (event.data && event.data.command === 'confirmActiveDeviceSwitch') {
        window.airFlutterApp?.showActiveDeviceSwitch?.(event.data);
    }
});

// Initialize the webview
const airFlutter = new AirFlutterWebview();

// The panel's inline script later replaces `window.airFlutter` with a small
// bridge object, which would hide every method mixed into this instance.
// Expose the real instance under a reserved name so the bridge (and any future
// inline code) can delegate to the actual implementation.
window.airFlutterApp = airFlutter;

airFlutter.sendMessage('panelReady', {});

// Hydration can post the device lists before these listeners exist, and a dropped
// message leaves the panel showing its static markup until the user hits Refresh.
// Ask again now that the handlers are attached.
airFlutter.refreshDevices();

// Refresh when the panel regains focus.
window.addEventListener('focus', () => {
    setTimeout(() => {
        airFlutter.refreshDevices();
    }, 500);
});

// Ctrl/Cmd + R refreshes the device list.
document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'r') {
        e.preventDefault();
        airFlutter.refreshDevices();
    }
});
