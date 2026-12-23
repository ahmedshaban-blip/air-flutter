window.AirFlutterDeviceEnvironmentModule = class AirFlutterDeviceEnvironmentModule {
    initDeviceEnvironment() {
        const refreshBtn = document.getElementById('deRefreshBtn');
        const slider = document.getElementById('deFontScaleSlider');
        const sliderVal = document.getElementById('deFontScaleSliderVal');
        const applyCustomFontBtn = document.getElementById('deApplyCustomFontBtn');

        if (!refreshBtn) return;

        refreshBtn.addEventListener('click', () => {
            if (refreshBtn.disabled) return;
            this.setCardBusy(refreshBtn, true);
            this.sendMessage('getDeviceEnvironmentState', {});
        });

        // Font scale pills
        document.querySelectorAll('.de-font-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const scale = parseFloat(btn.getAttribute('data-scale'));
                if (!isNaN(scale)) {
                    this.sendDeviceEnvironmentAction(btn, 'setDeviceFontScale', { scale });
                }
            });
        });

        slider?.addEventListener('input', (e) => {
            if (sliderVal) sliderVal.textContent = parseFloat(e.target.value).toFixed(2) + '×';
        });

        applyCustomFontBtn?.addEventListener('click', () => {
            const scale = parseFloat(slider?.value || '1.0');
            this.sendDeviceEnvironmentAction(applyCustomFontBtn, 'setDeviceFontScale', { scale });
        });

        // Dark mode buttons
        document.getElementById('deDarkModeOnBtn')?.addEventListener('click', (e) => {
            this.sendDeviceEnvironmentAction(e.currentTarget, 'setDeviceDarkMode', { enabled: true });
        });
        document.getElementById('deDarkModeOffBtn')?.addEventListener('click', (e) => {
            this.sendDeviceEnvironmentAction(e.currentTarget, 'setDeviceDarkMode', { enabled: false });
        });

        // Battery pills
        document.querySelectorAll('.de-battery-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const level = parseInt(btn.getAttribute('data-level'), 10);
                const charging = btn.getAttribute('data-charging') === 'true';
                this.sendDeviceEnvironmentAction(btn, 'setDeviceBatteryLevel', { level, charging });
            });
        });

        document.getElementById('deResetBatteryBtn')?.addEventListener('click', (e) => {
            this.sendDeviceEnvironmentAction(e.currentTarget, 'resetDeviceBattery', {});
        });

        // Locale pills
        document.querySelectorAll('.de-locale-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const locale = btn.getAttribute('data-locale');
                if (locale) this.sendDeviceEnvironmentAction(btn, 'setDeviceLocale', { localeTag: locale });
            });
        });

        document.getElementById('deApplyCustomLocaleBtn')?.addEventListener('click', (e) => {
            const val = document.getElementById('deCustomLocaleInput')?.value?.trim();
            if (val) this.sendDeviceEnvironmentAction(e.currentTarget, 'setDeviceLocale', { localeTag: val });
        });

        // Density pills
        document.querySelectorAll('.de-density-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const d = btn.getAttribute('data-density');
                const dpi = d === 'reset' ? 'reset' : parseInt(d, 10);
                this.sendDeviceEnvironmentAction(btn, 'setDeviceDensity', { dpi });
            });
        });

        // Rotation buttons
        document.getElementById('deRotatePortraitBtn')?.addEventListener('click', (e) => {
            this.sendDeviceEnvironmentAction(e.currentTarget, 'setDeviceRotation', { rotation: 0 });
        });
        document.getElementById('deRotateLandscapeBtn')?.addEventListener('click', (e) => {
            this.sendDeviceEnvironmentAction(e.currentTarget, 'setDeviceRotation', { rotation: 1 });
        });
        document.getElementById('deRotateAutoBtn')?.addEventListener('click', (e) => {
            this.sendDeviceEnvironmentAction(e.currentTarget, 'setDeviceRotation', { rotation: 'auto' });
        });
    }

    /**
     * One write at a time per card: the card is disabled until the host replies
     * with the value it read back, so a second click cannot start a second write.
     */
    sendDeviceEnvironmentAction(element, command, payload) {
        const card = element?.closest?.('.de-card') || element;
        if (card?.classList?.contains('is-busy')) {
            return;
        }
        this.setCardBusy(card, true);
        this.sendMessage(command, payload);
    }

    setCardBusy(element, busy) {
        if (!element) return;
        element.classList?.toggle('is-busy', busy);
        element.setAttribute?.('aria-busy', busy ? 'true' : 'false');
        element.querySelectorAll?.('button, input').forEach(control => {
            if (busy) {
                if (control.dataset.busyWasDisabled === undefined) {
                    control.dataset.busyWasDisabled = control.disabled ? '1' : '0';
                }
                control.disabled = true;
            } else {
                control.disabled = control.dataset.busyWasDisabled === '1';
                delete control.dataset.busyWasDisabled;
            }
        });
        if (element.tagName === 'BUTTON') {
            if (busy) {
                if (element.dataset.busyWasDisabled === undefined) {
                    element.dataset.busyWasDisabled = element.disabled ? '1' : '0';
                }
                element.disabled = true;
            } else {
                element.disabled = element.dataset.busyWasDisabled === '1';
                delete element.dataset.busyWasDisabled;
            }
        }
    }

    clearDeviceEnvironmentBusy() {
        document.querySelectorAll('.de-card.is-busy, #deRefreshBtn[aria-busy="true"]').forEach(element => {
            this.setCardBusy(element, false);
        });
    }

    handleDeviceEnvironmentState(data, error) {
        // Whatever happened, the card is usable again.
        this.clearDeviceEnvironmentBusy();

        const statusBar = document.getElementById('deviceEnvStatusBar');
        if (error) {
            if (statusBar) statusBar.textContent = `Status: ${error}`;
            return;
        }
        if (!data) return;

        const fontBadge = document.getElementById('deCurrentFontScaleBadge');
        if (fontBadge) fontBadge.textContent = `${data.fontScale.toFixed(2)}×`;

        const darkBadge = document.getElementById('deCurrentDarkModeBadge');
        if (darkBadge) {
            darkBadge.textContent = data.isDarkMode ? 'Night Mode (ON)' : 'Day Mode (OFF)';
            darkBadge.className = data.isDarkMode ? 'status-badge is-enabled' : 'status-badge is-disabled';
        }

        const batteryBadge = document.getElementById('deBatteryBadge');
        if (batteryBadge) {
            batteryBadge.textContent = `${data.batteryLevel}%${data.isBatteryOverridden ? ' (Simulated)' : ''}`;
            batteryBadge.className = data.batteryLevel <= 15 ? 'status-badge is-disabled' : 'status-badge is-enabled';
        }

        const localeBadge = document.getElementById('deCurrentLocaleBadge');
        if (localeBadge) localeBadge.textContent = data.locale;

        const densityBadge = document.getElementById('deDensityBadge');
        if (densityBadge) densityBadge.textContent = data.density ? `${data.density} DPI` : 'Default';

        if (statusBar) statusBar.textContent = `Updated from device at ${new Date().toLocaleTimeString()}.`;
    }
};
