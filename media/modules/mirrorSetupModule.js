// Mirroring Setup Module — panel-side display mode, device frame, audio route + performance chooser
window.AirFlutterMirrorSetupModule = class AirFlutterMirrorSetupModule {
    initMirrorSetupModal() {
        const modal = document.getElementById('mirrorSetupModal');
        if (!modal) return;

        this.pendingMirrorTarget = null;
        const closeModal = () => {
            modal.hidden = true;
            this.pendingMirrorTarget = null;
        };

        document.getElementById('closeMirrorSetupModalBtn')?.addEventListener('click', closeModal);
        document.getElementById('cancelMirrorSetupBtn')?.addEventListener('click', closeModal);
        modal.addEventListener('click', event => {
            if (event.target === modal) closeModal();
        });
        document.getElementById('startMirrorSessionBtn')?.addEventListener('click', () => {
            this.startMirrorSession(modal);
        });

        document.querySelectorAll('input[name="panelMirrorDisplayMode"]').forEach(input => {
            input.addEventListener('change', () => this.syncMirrorModeVisibility());
        });

        this.loadMirrorSetupPreferences();
        this.syncMirrorModeVisibility();
    }

    openMirrorSetup(deviceId, deviceName, mode) {
        const modal = document.getElementById('mirrorSetupModal');
        if (!modal || !deviceId) return;
        this.pendingMirrorTarget = { deviceId, deviceName, mode };
        document.getElementById('mirrorSetupModalTitle').textContent = mode === 'keyboard'
            ? 'Screen Off + Keyboard'
            : 'Start Mirroring';
        document.getElementById('mirrorSetupDeviceName').textContent = deviceName || deviceId;
        this.syncMirrorModeVisibility();
        modal.hidden = false;
    }

    syncMirrorModeVisibility() {
        const displayMode = this.readRadio('panelMirrorDisplayMode') || 'classic';
        const skinGroup = document.getElementById('mirrorSkinGroup');
        const classicGroup = document.getElementById('mirrorClassicOptionsGroup');
        if (skinGroup) {
            skinGroup.hidden = displayMode === 'classic';
        }
        if (classicGroup) {
            classicGroup.hidden = displayMode !== 'classic';
        }
    }

    startMirrorSession(modal = document.getElementById('mirrorSetupModal')) {
        const target = this.pendingMirrorTarget;
        if (!target) return;

        const displayMode = this.readRadio('panelMirrorDisplayMode') || 'classic';
        const deviceSkin = document.getElementById('panelMirrorDeviceSkin')?.value || 's24-ultra';
        const alwaysOnTop = document.getElementById('panelMirrorAlwaysOnTop')?.checked !== false;
        const borderless = Boolean(document.getElementById('panelMirrorBorderless')?.checked);
        const audioRoute = this.readRadio('panelMirrorAudio') || 'computer';
        const performanceProfile = this.readRadio('panelMirrorProfile') || 'balanced';

        try {
            localStorage.setItem(
                'airFlutterMirrorSetup',
                JSON.stringify({
                    displayMode,
                    deviceSkin,
                    alwaysOnTop,
                    borderless,
                    audioRoute,
                    performanceProfile
                })
            );
        } catch {
            // Persistence is a convenience; the session starts regardless.
        }

        if (modal) modal.hidden = true;
        this.pendingMirrorTarget = null;
        this.addStatusMessage(`Starting mirroring for ${target.deviceName || target.deviceId}…`, 'info');
        this.sendMessage('mirrorDevice', {
            deviceId: target.deviceId,
            mode: target.mode,
            displayMode,
            deviceSkin,
            alwaysOnTop,
            borderless,
            audioRoute,
            performanceProfile
        });
    }

    loadMirrorSetupPreferences() {
        let saved = {};
        try {
            saved = JSON.parse(localStorage.getItem('airFlutterMirrorSetup') || '{}') || {};
        } catch {
            saved = {};
        }
        const displayMode = ['classic', 'embedded', 'floating'].includes(saved.displayMode)
            ? saved.displayMode
            : 'classic';
        this.selectRadio('panelMirrorDisplayMode', displayMode);

        const skinSelect = document.getElementById('panelMirrorDeviceSkin');
        if (skinSelect && saved.deviceSkin) {
            skinSelect.value = saved.deviceSkin;
        }
        const alwaysOnTopEl = document.getElementById('panelMirrorAlwaysOnTop');
        if (alwaysOnTopEl && typeof saved.alwaysOnTop === 'boolean') {
            alwaysOnTopEl.checked = saved.alwaysOnTop;
        }
        const borderlessEl = document.getElementById('panelMirrorBorderless');
        if (borderlessEl && typeof saved.borderless === 'boolean') {
            borderlessEl.checked = saved.borderless;
        }

        this.selectRadio('panelMirrorAudio', saved.audioRoute === 'phone' ? 'phone' : 'computer');
        const legacyProfiles = { quality: 'ultra' };
        const performance = legacyProfiles[saved.performanceProfile] || saved.performanceProfile;
        this.selectRadio('panelMirrorProfile', ['speed', 'balanced', 'ultra'].includes(performance) ? performance : 'balanced');
    }

    selectRadio(name, value) {
        const input = document.querySelector(`input[name="${name}"][value="${value}"]`);
        if (input) input.checked = true;
    }

    readRadio(name) {
        return document.querySelector(`input[name="${name}"]:checked`)?.value;
    }
};
