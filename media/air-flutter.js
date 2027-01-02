// Air Flutter Webview JavaScript
console.log('🔄 Air Flutter JS loading...');

// How long the pairing card waits for the host to say anything at all. Pairing
// is three adb steps plus a port hunt (about 80 s worst case), so the timer is
// re-armed by every progress line instead of being a fixed deadline that fires
// while a working pair is still running.
const PAIR_WATCHDOG_MS = 90000;
const PAIR_WATCHDOG_MESSAGE =
    'Nothing came back from the pairing command for 90 seconds. It is either still running or it stopped without reporting. Open Wireless debugging > Pair device with pairing code again for a fresh port and code, then retry; if it keeps happening, run adb kill-server once and try again.';

class AirFlutterWebview {
    constructor() {
        this.isExecuting = false; // Prevent duplicate execution
        this.activeOperations = new Map();
        this.mirroringState = { isMirroring: false, displayOff: false, serial: null };
        // The phone every tool acts on, as the host remembers it.
        this.selectedDeviceSerial = '';
        this.attachedPhones = [];
        // Last live mirror numbers from the host (only sent when the
        // airFlutter.mirroringStats setting is on).
        this.mirrorStats = null;
        this.devices = [];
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

            this.bindDeviceActions('attachedPhonesList');
            this.bindDeviceActions('usbDevicesList');
            this.bindDeviceActions('networkDevicesList');
            this.bindDeviceActions('devicesList');
            this.bindPairingCard();
            this.initWorkflowModal();
            this.initWebCicd();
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
     * Every attached phone in one list, with the one every tool acts on marked.
     * This is the only place the phone can be switched: with two phones attached
     * the old panel listed them but gave no way to say which one was meant.
     */
    updateAttachedPhones(devices, selectedSerial) {
        const list = document.getElementById('attachedPhonesList');
        const count = document.getElementById('attachedPhonesCount');
        if (typeof selectedSerial === 'string') {
            this.selectedDeviceSerial = selectedSerial;
        }
        const attached = devices || [];
        if (count) {
            count.textContent = String(attached.length);
        }
        if (!list) {
            return;
        }
        if (attached.length === 0) {
            list.innerHTML = `
                <p class="empty"><i class="fas fa-mobile-screen"></i><span>No phone connected — connect one above to start</span></p>
            `;
            return;
        }

        const selected = this.selectedDeviceSerial;
        const needsPick = !selected && attached.length > 1;
        list.innerHTML = attached.map(device => {
            const isSelected = Boolean(selected) && device.id === selected;
            const offline = device.status !== 'online';
            const kind = device.type === 'emulator' || device.transport === 'emulator'
                ? 'Emulator'
                : device.transport === 'usb' ? 'USB' : 'Wi-Fi';
            const model = device.name && device.name !== device.id ? device.name : '';
            const stateNote = offline ? `<span class="device-state ${this.escapeHtml(device.status)}">${this.escapeHtml(device.status)}</span>` : '';
            const mark = isSelected
                ? '<span class="device-selected-badge">Using</span>'
                : '';
            return `
            <div class="device attached-device${isSelected ? ' is-selected' : ''}" role="radio" aria-checked="${isSelected ? 'true' : 'false'}" tabindex="0"
                 data-device-action="select" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(model || device.id)}"
                 title="${isSelected ? 'This is the phone every tool uses' : 'Use this phone'}">
                <div class="device-row">
                    <span class="dot ${this.escapeHtml(device.status)}" aria-hidden="true"></span>
                    <div class="device-id">
                        <h4>${this.escapeHtml(model || 'Android phone')}${mark}<span class="device-kind-badge">${kind}</span></h4>
                        <span class="mono">${this.escapeHtml(this.describeDeviceAddress(device))}</span>
                        ${stateNote}
                        ${this.renderDeviceDetails(device)}
                    </div>
                    <div class="device-actions">
                        <button class="btn ${isSelected ? 'btn-quiet' : 'btn-primary'} attached-select-btn" type="button"
                                data-device-action="select" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(model || device.id)}"
                                ${offline ? 'disabled' : ''}>
                            ${isSelected ? 'Selected' : 'Use this phone'}
                        </button>
                    </div>
                </div>
            </div>
        `;
        }).join('');

        if (needsPick) {
            list.insertAdjacentHTML('afterbegin', `
                <p class="attached-hint">${attached.length} phones are attached and none is picked yet. Pick the one every tool should use.</p>
            `);
        }
    }

    /**
     * The phone the way a person reads it, not the way adb names it.
     *
     * A wireless phone answers to an address when it was connected by port, and
     * to a developer-looking service name when adb found it over mDNS
     * (`adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp`). The name is not the
     * phone, so it moves behind the details line and the row says Wireless.
     */
    describeDeviceAddress(device) {
        const id = String(device.id || '');
        if (device.transport === 'emulator' || device.type === 'emulator') {
            return 'Emulator';
        }
        if (device.transport === 'usb') {
            return 'USB';
        }
        // An ip:port transport is useful information; an mDNS name is not.
        return /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(id) ? `Wireless ${id}` : 'Wireless';
    }

    /** Everything adb said about the phone, for anyone who wants it. */
    renderDeviceDetails(device) {
        const id = String(device.id || '');
        const rows = [
            ['Serial', id],
            ['Transport', String(device.transport || 'unknown')]
        ];
        if (device.hardwareSerial && device.hardwareSerial !== id) {
            rows.unshift(['Hardware serial', String(device.hardwareSerial)]);
        }
        if (Array.isArray(device.alternates) && device.alternates.length) {
            rows.push(['Also reachable as', device.alternates.join(', ')]);
        }
        return `<details class="device-details"><summary>Details</summary>${rows
            .map(([label, value]) => `<span class="mono"><em>${this.escapeHtml(label)}</em> ${this.escapeHtml(value)}</span>`)
            .join('')}</details>`;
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

        this.devices = devices;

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
                        <span class="mono">${this.escapeHtml(this.describeDeviceAddress(device))}</span>
                        ${this.renderDeviceDetails(device)}
                        <span class="device-state ${device.status}">${device.status}</span>
                    </div>
                    <div class="device-actions">
                        <button class="icon-btn icon-btn-danger${isArmed ? ' is-armed' : ''}" data-device-action="disconnect" data-device-id="${this.escapeHtml(device.id)}" data-device-name="${this.escapeHtml(device.name)}" title="${isArmed ? 'Click again to confirm — you will need USB to reconnect' : 'Disconnect'}" aria-label="${isArmed ? 'Confirm disconnect' : 'Disconnect'}" ${device.transport !== 'wireless' ? 'disabled' : ''}>
                            <i class="fas fa-unlink"></i>
                        </button>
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
                ${this.renderMirrorStatsLine(device.id)}
            </div>
        `;
        }).join('');
        if (this.updateDeepLinkDevices) this.updateDeepLinkDevices(devices);
    }

    /**
     * One muted line under the mirror buttons: what scrcpy is actually
     * delivering right now. Empty unless the host sent stats for this device.
     */
    renderMirrorStatsLine(deviceId) {
        const stats = this.mirrorStats;
        if (!stats || stats.serial !== deviceId) {
            return '';
        }
        const text = this.formatMirrorStats(stats);
        if (!text) {
            return '';
        }
        const degraded = stats.skippedFrames > 0 || stats.softwareDecoding ? ' is-degraded' : '';
        return `<p class="mirror-stats${degraded}" data-mirror-stats="${this.escapeHtml(deviceId)}">${this.escapeHtml(text)}</p>`;
    }

    formatMirrorStats(stats) {
        const parts = [];
        if (typeof stats.fps === 'number') {
            parts.push(`${stats.fps} fps`);
        }
        if (typeof stats.skippedFrames === 'number') {
            parts.push(stats.skippedFrames > 0 ? `${stats.skippedFrames} dropped` : 'no drops');
        }
        if (stats.width && stats.height) {
            parts.push(`${stats.width}\u00d7${stats.height}`);
        }
        if (stats.softwareDecoding) {
            parts.push('software decode');
        }
        return parts.length ? `Mirror: ${parts.join(' \u00b7 ')}` : '';
    }

    updateMirrorStats(message) {
        this.mirrorStats = { ...(this.mirrorStats || {}), ...message };
        const serial = this.mirrorStats.serial;
        const node = serial
            ? document.querySelector(`[data-mirror-stats="${serial}"]`)
            : null;
        if (node) {
            node.textContent = this.formatMirrorStats(this.mirrorStats);
            node.classList.toggle(
                'is-degraded',
                this.mirrorStats.skippedFrames > 0 || Boolean(this.mirrorStats.softwareDecoding)
            );
            return;
        }
        // First update of a session: the card was drawn before any numbers
        // existed, so redraw the list once to give the line a home.
        if (this.devices && this.devices.length) {
            this.updateDevicesList(this.devices);
        }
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

    updateNetworkDevicesList(devices) {
        const devicesList = document.getElementById('networkDevicesList');
        if (!devicesList) {
            return;
        }

        if (!devices || devices.length === 0) {
            devicesList.innerHTML = `
                <p class="empty"><i class="fas fa-wifi"></i><span>No device answered on port 5555</span></p>
            `;
            return;
        }

        devicesList.innerHTML = devices.map(device => `
            <div class="device">
                <div class="device-id">
                    <h4>${this.escapeHtml(device.name)}</h4>
                    <span class="mono">${this.escapeHtml(device.endpoint)}</span>
                </div>
                <button class="btn btn-primary btn-block" data-device-action="connect-network" data-device-endpoint="${this.escapeHtml(device.endpoint)}">
                    <i class="fas fa-link"></i> Connect
                </button>
            </div>
        `).join('');
    }

    bindDeviceActions(containerId) {
        const container = document.getElementById(containerId);
        if (!container) {
            return;
        }

        container.addEventListener('click', event => {
            // A row can carry the action too: the whole attached-phone card is
            // the click target, not only its button.
            const button = event.target.closest('[data-device-action]');
            if (!button || button.disabled) {
                return;
            }

            const deviceId = button.dataset.deviceId;
            const endpoint = button.dataset.deviceEndpoint;
            const action = button.dataset.deviceAction;

            if (action === 'select') {
                if (deviceId === this.selectedDeviceSerial) {
                    return;
                }
                this.selectedDeviceSerial = deviceId;
                this.updateAttachedPhones(this.attachedPhones || [], deviceId);
                this.sendMessage('selectDevice', { deviceId });
                this.addStatusMessage(`Switching to ${button.dataset.deviceName || deviceId}…`, 'info');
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
            }
        });
    }

    // Pairing without a cable: four typed fields and adb. Nothing here waits on
    // a device list, because Android 11+ needs no device in any list to pair.
    bindPairingCard() {
        const button = document.getElementById('pairDeviceBtn');
        if (!button) {
            return;
        }
        button.addEventListener('click', () => {
            const value = id => (document.getElementById(id)?.value || '').trim();
            const line = document.getElementById('pairStatusLine');
            if (line) {
                line.className = 'pair-status is-busy';
                line.textContent = 'Pairing… this can take a few seconds.';
            }
            button.disabled = true;
            button.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Pairing…';
            // The host answers through three steps (pair, connect, verify). If it
            // never answers at all, the card must not spin for ever.
            clearTimeout(this.pairWatchdog);
            this.pairWatchdog = setTimeout(() => {
                this.renderPairResult({
                    ok: false,
                    message: PAIR_WATCHDOG_MESSAGE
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
    // seconds it actually takes, which reads as a hang.
    renderPairProgress(message) {
        const line = document.getElementById('pairStatusLine');
        if (!line) {
            return;
        }
        line.className = 'pair-status is-busy';
        line.textContent = message.message || 'Pairing…';
        // A progress line is proof the command is alive, so the inactivity timer
        // starts again. The watchdog now only fires on real silence.
        this.armPairWatchdog();
    }

    armPairWatchdog() {
        clearTimeout(this.pairWatchdog);
        this.pairWatchdog = setTimeout(() => {
            this.renderPairResult({
                ok: false,
                message: PAIR_WATCHDOG_MESSAGE
            });
        }, PAIR_WATCHDOG_MS);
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
        line.textContent = message.message || (message.ok ? 'Paired.' : 'Pairing failed.');
        line.className = 'pair-status ' + (message.ok ? 'is-ok' : 'is-error');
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

    handleMessage(message) {
        try {
            // Let the per-tab Refresh button release its busy state on the
            // reply that matches the tab it dispatched (if one is pending).
            if (this.refreshBusyTab && typeof this.noteCommandReply === 'function') {
                this.noteCommandReply(message.command);
            }
            switch (message.command) {
                case 'updateDevices':
                    this.updateDevicesList(message.devices);
                    break;
                case 'deviceSelection':
                    this.attachedPhones = message.devices || [];
                    this.updateAttachedPhones(this.attachedPhones, message.selectedSerial);
                    break;
                case 'updateUsbDevices':
                    this.updateUsbDevicesList(message.devices);
                    break;
                case 'updateNetworkDevices':
                    this.updateNetworkDevicesList(message.devices);
                    break;
                case 'pairProgress':
                    this.renderPairProgress(message);
                    break;
                case 'pairResult':
                    this.renderPairResult(message);
                    break;
                case 'addStatusMessage':
                    this.addStatusMessage(message.message, message.type);
                    break;
                case 'showToast':
                    this.showToast(message.message, message.type);
                    break;
                case 'selectTab':
                    this.selectPanelTab(message.tab);
                    break;
                case 'operationLoading':
                    this.setOperationLoading(message);
                    break;
                case 'openWorkflowModal':
                    this.openWorkflowModal(message.projectPath);
                    break;
                case 'webCicdProject':
                case 'webCicdGenerated':
                case 'webCicdError':
                    this.handleWebCicdMessage?.(message);
                    break;
                case 'workflowProjectPath':
                    const pathInput = document.getElementById('workflowProjectPathInput');
                    if (pathInput) {
                        pathInput.value = message.path || '';
                        pathInput.dispatchEvent(new Event('input', { bubbles: true }));
                        this.requestWorkflowImport?.();
                    }
                    break;
                case 'workflowSettingsImported':
                    this.applyWorkflowImport?.(message.result);
                    break;
                case 'localToolchainDetected':
                    this.applyLocalToolchain?.(message.result);
                    break;
                case 'workflowGenerated':
                    const modalToClose = document.getElementById('workflowModal');
                    if (modalToClose) modalToClose.hidden = true;
                    this.showToast(message.message || 'Workflow generated successfully!', 'success');
                    const genSubmitBtn = document.getElementById('generateWorkflowSubmitBtn');
                    if (genSubmitBtn) {
                        genSubmitBtn.disabled = false;
                        genSubmitBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Workflow';
                    }
                    break;
                case 'openSigningKeyModal':
                    this.openSigningKeyModal(message.projectPath);
                    break;
                case 'signingKeyProjectPath':
                    const signingProjectInput = document.getElementById('signingKeyProjectPath');
                    if (signingProjectInput) signingProjectInput.value = message.path || '';
                    break;
                case 'signingKeyCreated':
                    this.handleSigningKeyCreated(message.result);
                    break;
                case 'signingKeyFailed':
                    this.handleSigningKeyFailed(message.message);
                    break;
                case 'signingKeyInspectPath':
                    this.handleSigningKeyInspectPath(message);
                    break;
                case 'signingKeyInspected':
                    this.handleSigningKeyInspected(message.result);
                    break;
                case 'signingKeyInspectFailed':
                    this.handleSigningKeyInspectFailed(message);
                    break;
                case 'signingKeytoolStatus':
                    this.handleSigningKeytoolStatus(message);
                    break;
                case 'signingKeyFileStatus':
                    this.handleSigningKeyFileStatus(message);
                    break;
                case 'signingKeyBase64Copied':
                    this.handleSigningKeyBase64Copied(message);
                    break;
                case 'openFlavorsModal':
                    this.openFlavorsModal(message.projectPath);
                    break;
                case 'flavorsDetected':
                    this.renderFlavors(message.data);
                    break;
                case 'openAppIdentityModal':
                    this.openAppIdentityModal(message.projectPath);
                    break;
                case 'appIdentityDetected':
                    this.renderSnapshot(message.snapshot);
                    break;
                case 'appIdentityPlanned':
                    this.renderPlan(message.edits);
                    break;
                case 'appIdentityApplied':
                    this.renderApplied(message.result);
                    break;
                case 'appIdentityEditsError':
                    this.renderEditsError(message.message);
                    break;
                case 'installerProgress':
                    this.renderInstallerProgress(message.step);
                    break;
                case 'installerResult':
                    this.renderInstallerResult(message.result);
                    break;
                case 'openProxyModal':
                    this.openProxyModal();
                    break;
                case 'networkState':
                    this.renderNetworkState(message.data);
                    break;
                case 'recordingState':
                    this.updateRecordingState(message.isRecording, message.duration);
                    break;
                case 'mirroringState':
                    this.updateMirroringState(message);
                    break;
                case 'mirrorStats':
                    this.updateMirrorStats(message);
                    break;
                case 'openAgentScaffoldModal':
                    this.openAgentScaffoldModal(message.projectPath);
                    break;
                case 'agentScaffoldProjectPath':
                    const scaffoldPathInput = document.getElementById('scaffoldExternalPathInput');
                    if (scaffoldPathInput) scaffoldPathInput.value = message.path || '';
                    break;
                case 'agentScaffoldGenerated':
                    const scaffoldModal = document.getElementById('agentScaffoldModal');
                    if (scaffoldModal) scaffoldModal.hidden = true;
                    this.showToast(message.message || 'Agents generated successfully!', 'success');
                    const genAgentBtn = document.getElementById('scaffoldSubmitBtn');
                    if (genAgentBtn) {
                        genAgentBtn.disabled = false;
                        genAgentBtn.innerHTML = '<i class="fas fa-robot"></i> Generate Agent(s)';
                    }
                    break;
                case 'openCompatDoctorModal':
                    this.openCompatDoctorModal(message.projectPath);
                    break;
                case 'openMcpHubModal':
                    this.openMcpHub(message.workspaceRoot);
                    break;
                case 'mcpHubData':
                    this.setData(message.agents, message.servers);
                    break;
                case 'mcpCompanionStatus':
                    this.onCompanionStatus(message);
                    break;
                case 'mcpCompanionDone':
                    this.onCompanionDone(message);
                    break;
                case 'mcpShowCompanionGuide':
                    this.openCompanionGuide(message.serverId);
                    break;
                case 'mcpPrereqResult':
                    this.showPrerequisiteResult(message);
                    break;
                case 'mcpWriteDone':
                    this.onWriteDone(message);
                    break;
                case 'compatProjectSelected':
                    const compatPathInput = document.getElementById('compatProjectPathInput');
                    if (compatPathInput) compatPathInput.value = message.path || '';
                    break;
                case 'compatDoctorLoading':
                    this.setCompatDoctorLoading(message.loading);
                    break;
                case 'compatDoctorReport':
                    this.renderCompatReport(message.report, message.availableVersions, message.rules, message.error, message.matrix);
                    break;
                case 'assetAssistantLoading':
                    this.setAssetAssistantLoading(message.loading);
                    break;
                case 'assetAssistantReport':
                    this.renderAssetAssistantReport(message.report);
                    break;
                case 'assetConstantsGenerated':
                    this.renderAssetAssistantReport(message.report);
                    this.showToast(`Generated ${message.generatedCount} constants in ${message.outputPath}`, 'success');
                    break;
                case 'assetAssistantError':
                    this.setAssetAssistantLoading(false);
                    this.showToast(message.message || 'Asset Assistant failed', 'error');
                    const assetStatus = document.getElementById('assetAssistantStatus');
                    if (assetStatus) assetStatus.textContent = message.message || 'Asset Assistant failed.';
                    break;
                case 'assetAssistantUnavailable':
                    this.setAssetAssistantLoading(false);
                    const unavailableAssetStatus = document.getElementById('assetAssistantStatus');
                    const unavailableAssetTree = document.getElementById('assetFileTree');
                    const unavailableAssetSummary = document.getElementById('assetAssistantSummary');
                    const generateAssetConstants = document.getElementById('generateAssetConstantsBtn');
                    if (unavailableAssetStatus) unavailableAssetStatus.textContent = message.message;
                    if (unavailableAssetTree) unavailableAssetTree.innerHTML = '<p class="empty"><i class="fas fa-folder-open"></i><span>No Flutter project open</span></p>';
                    if (unavailableAssetSummary) unavailableAssetSummary.innerHTML = '<span><strong>0</strong> files</span>';
                    if (generateAssetConstants) generateAssetConstants.disabled = true;
                    break;
                case 'codeCleanupLoading':
                    this.setCodeCleanupLoading(message.loading);
                    break;
                case 'codeCleanupReport':
                    this.renderCodeCleanupReport(message.report);
                    break;
                case 'codeCleanupError':
                    this.setCodeCleanupLoading(false);
                    this.showToast(message.message || 'Code cleanup scan failed', 'error');
                    const cleanupStatus = document.getElementById('codeCleanupStatus');
                    if (cleanupStatus) cleanupStatus.textContent = message.message || 'Code cleanup scan failed.';
                    break;
                case 'permissionCatalogLoaded':
                    this.renderPermissionCatalog(message.catalog, message.declaredPermissions, message.categories, message.platform);
                    break;
                case 'permissionsAdded':
                    this.handlePermissionsAdded(message);
                    break;
                case 'permissionsRemoved':
                    this.handlePermissionsRemoved(message);
                    break;
                case 'permissionsUnchanged':
                    this.handlePermissionsUnchanged(message);
                    break;
                case 'permissionCatalogError':
                    this.setPermissionLoading(false);
                    this.showToast(message.message || 'Unable to inspect AndroidManifest.xml.', 'error');
                    const permissionStatus = document.getElementById('permissionStatus');
                    if (permissionStatus) permissionStatus.textContent = message.message || 'Unable to inspect AndroidManifest.xml.';
                    break;
                case 'permissionCatalogUnavailable':
                    this.setPermissionLoading(false);
                    const unavailablePermissionStatus = document.getElementById('permissionStatus');
                    const unavailablePermissionCatalog = document.getElementById('permissionCatalog');
                    const addPermissions = document.getElementById('addPermissionsBtn');
                    if (unavailablePermissionStatus) unavailablePermissionStatus.textContent = message.message;
                    if (unavailablePermissionCatalog) unavailablePermissionCatalog.innerHTML = '<p class="empty"><i class="fas fa-shield-halved"></i><span>No Android Flutter project open</span></p>';
                    if (addPermissions) addPermissions.disabled = true;
                    break;
                case 'runtimePermissionsState':
                    this.renderRuntimePermissionsState(message);
                    break;
                case 'appStateStatus':
                    this.handleAppStateStatus(message);
                    break;
                case 'appStatePackageDetected':
                    // Read from the project on panel open: no status line, because
                    // nothing was chosen and nothing changed.
                    this.renderAppStatePackage(message.packageId);
                    break;
                case 'appStatePackageSelected':
                    this.renderAppStatePackage(message.packageId);
                    this.setAppStateStatus(`Target package set to ${message.packageId}.`, 'done');
                    break;
                case 'appStateCancelled':
                    this.setAppStateStatus('Reset cancelled - nothing was erased.');
                    // Return the wipe buttons to idle; the destructive action
                    // was never confirmed, so no control should stay disabled.
                    this.resetWipeButtons?.();
                    break;
                case 'deepLinkStudioState':
                    this.renderDeepLinkStudio(message);
                    break;
                case 'deepLinkDispatchResult':
                    this.handleDeepLinkDispatchResult(message.result, message.recentUris);
                    break;
                case 'openStorageInspectorModal':
                    this.openStorageInspectorModal?.(message.data);
                    break;
                case 'storageInspectorState':
                    this.handleStorageInspectorState?.(message);
                    break;
                case 'storageInspectorSharedPrefsLoaded':
                    this.handleStorageSharedPrefsLoaded?.(message.items);
                    break;
                case 'storageInspectorTablesLoaded':
                    this.handleStorageTablesLoaded?.(message.tables);
                    break;
                case 'storageInspectorQueryLoaded':
                    this.handleStorageQueryLoaded?.(message.queryResult);
                    break;
                case 'openDebugOverlaysModal':
                    this.openDebugOverlaysModal?.();
                    break;
                case 'debugOverlaysState':
                    this.handleDebugOverlaysState?.(message.state);
                    break;
                case 'openMockGpsModal':
                    this.openMockGpsModal?.(message.data);
                    break;
                case 'mockGpsState':
                    this.handleMockGpsState?.(message);
                    break;
                case 'openApkSizeModal':
                    this.openApkSizeModal?.(message.data);
                    break;
                case 'apkSizeState':
                    this.handleApkSizeState?.(message);
                    break;
                case 'openPubHealthModal':
                    this.openPubHealthModal?.(message.data);
                    break;
                case 'pubHealthProjectPath':
                    this.handlePubHealthProjectPath?.(message.projectPath);
                    break;
                case 'pubHealthState':
                    this.handlePubHealthState?.(message);
                    break;
                case 'deepLinkDispatchError':
                    this.handleDeepLinkDispatchError(message.message);
                    break;
                case 'deepLinkPresetsUpdated':
                    this.renderDeepLinkPresets(message.presets);
                    break;
                case 'localhostBridgeState':
                    this.renderLocalhostBridgeState(message.devices || [], message.rules || []);
                    break;
                case 'buildRunnerLog':
                    this.handleBuildRunnerLog?.(message.chunk, message.isError);
                    break;
                case 'buildRunnerStatus':
                    this.handleBuildRunnerStatus?.(message.status);
                    break;
                case 'iconStudioProjectInfo':
                    this.handleIconStudioProjectInfo?.(message);
                    break;
                case 'iconStudioApplied':
                    this.handleIconStudioApplied?.(message);
                    break;
                case 'iconStudioApplyCancelled':
                    this.handleIconStudioApplyCancelled?.();
                    break;
                case 'iconStudioRestoreResult':
                    this.handleIconStudioRestoreResult?.(message);
                    break;
                case 'iconAssetValidated':
                    this.handleIconAssetValidated?.(message);
                    break;
                case 'splashStudioApplied':
                    this.handleSplashStudioApplied?.(message);
                    break;
                case 'desktopSplashResult':
                    this.handleDesktopSplashResult?.(message);
                    break;
                case 'splashStudioApplyCancelled':
                    this.handleSplashStudioApplyCancelled?.();
                    break;
                case 'iconSplashDeleted':
                    this.handleIconSplashDeleted?.(message);
                    break;
                case 'iconSplashDeleteCancelled':
                    this.handleIconSplashDeleteCancelled?.();
                    break;
                case 'deviceEnvironmentState':
                    this.handleDeviceEnvironmentState?.(message.data, message.error);
                    break;
                case 'localizationMatrix':
                    this.handleLocalizationMatrix?.(message.data, message.error);
                    break;
                case 'localizationAiPrompt':
                    this.handleLocalizationAiPrompt?.(message.prompt, message.targetLocale);
                    break;
                case 'sslDoctorStatus':
                    this.handleSslDoctorStatus?.(message.data, message.error);
                    break;
                default:
                    console.warn('⚠️ Unknown message command:', message.command);
                    break;
            }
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
mixinModule(AirFlutterWebview, window.AirFlutterWebCicdModule);
mixinModule(AirFlutterWebview, window.AirFlutterFlavorsModule);
mixinModule(AirFlutterWebview, window.AirFlutterAppIdentityModule);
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
mixinModule(AirFlutterWebview, window.AirFlutterStorageInspectorModule);
mixinModule(AirFlutterWebview, window.AirFlutterDebugOverlaysModule);
mixinModule(AirFlutterWebview, window.AirFlutterMockGpsModule);
mixinModule(AirFlutterWebview, window.AirFlutterApkSizeModule);
mixinModule(AirFlutterWebview, window.AirFlutterPubHealthModule);
mixinModule(AirFlutterWebview, window.AirFlutterBuildRunnerModule);
mixinModule(AirFlutterWebview, window.AirFlutterIconSplashModule);
mixinModule(AirFlutterWebview, window.AirFlutterDeviceEnvironmentModule);
mixinModule(AirFlutterWebview, window.AirFlutterLocalizationModule);
mixinModule(AirFlutterWebview, window.AirFlutterSslDoctorModule);
mixinModule(AirFlutterWebview, window.AirFlutterPanelNavModule);
mixinModule(AirFlutterWebview, window.AirFlutterModalController);

// Feature constructors request host data immediately, so receive replies before initialization begins.
window.addEventListener('message', event => {
    window.airFlutterApp?.handleMessage(event.data);
});

// Initialize the webview.
//
// A throw in here used to kill the whole script before `window.airFlutterApp`
// was set, which left the panel sitting behind its loading cover with nothing
// on screen and no explanation. The failure is now recorded so the inline guard
// at the end of the document can say what happened, in words, instead of
// showing a blank panel forever.
let airFlutter;
try {
    airFlutter = new AirFlutterWebview();
} catch (error) {
    window.__airFlutterStartupError = error;
    console.error('Air Flutter failed to start its webview:', error);
}

if (airFlutter) {
    // The panel's inline script later replaces `window.airFlutter` with a small
    // bridge object, which would hide every method mixed into this instance.
    // Expose the real instance under a reserved name so the bridge (and any
    // future inline code) can delegate to the actual implementation.
    window.airFlutterApp = airFlutter;

    // The panel is running: whatever the host says next, the loading cover has
    // done its job.
    if (typeof window.__airFlutterRevealPanel === 'function') {
        window.__airFlutterRevealPanel('');
    }

    airFlutter.sendMessage('panelReady', {});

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
}
