window.AirFlutterDebugOverlaysModule = class AirFlutterDebugOverlaysModule {
    initDebugOverlays() {
        const modal = document.getElementById('debugOverlaysModal');
        if (!modal) return;

        const close = () => { modal.hidden = true; };
        document.getElementById('closeDebugOverlaysModalBtn')?.addEventListener('click', close);

        // Toggle buttons
        modal.querySelectorAll('[data-toggle-overlay]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (this.overlaysBusy) return;
                const overlay = btn.getAttribute('data-toggle-overlay');
                this.setOverlaysBusy(true);
                this.sendMessage('toggleDebugOverlay', { overlay });
            });
        });

        // Reset all
        document.getElementById('resetOverlaysBtn')?.addEventListener('click', () => {
            if (this.overlaysBusy) return;
            this.setOverlaysBusy(true);
            this.sendMessage('resetDebugOverlays', {});
        });
    }

    openDebugOverlaysModal() {
        const modal = document.getElementById('debugOverlaysModal');
        if (!modal) return;
        modal.hidden = false;
        this.setOverlaysBusy(false);
        this.sendMessage('getDebugOverlaysState', {});
    }

    /**
     * Keystrokes go to one run session, so the modal is disabled until the host
     * says whether the overlay actually reached the app.
     */
    setOverlaysBusy(busy) {
        this.overlaysBusy = Boolean(busy);
        const modal = document.getElementById('debugOverlaysModal');
        if (!modal) return;
        modal.setAttribute('aria-busy', busy ? 'true' : 'false');
        modal.querySelectorAll('button').forEach(button => {
            if (busy) {
                if (button.dataset.overlayBusyWasDisabled === undefined) {
                    button.dataset.overlayBusyWasDisabled = button.disabled ? '1' : '0';
                }
                button.disabled = true;
            } else {
                button.disabled = button.dataset.overlayBusyWasDisabled === '1';
                delete button.dataset.overlayBusyWasDisabled;
            }
        });
    }

    handleDebugOverlaysState(state) {
        this.setOverlaysBusy(false);
        if (!state) return;
        const modal = document.getElementById('debugOverlaysModal');
        if (!modal) return;

        Object.keys(state).forEach(key => {
            const card = modal.querySelector(`[data-overlay="${key}"]`);
            if (card) {
                const isActive = Boolean(state[key]);
                card.classList.toggle('is-active', isActive);
                const pill = card.querySelector('.overlay-status-pill');
                if (pill) {
                    pill.textContent = isActive ? 'ON' : 'OFF';
                    pill.classList.toggle('is-active', isActive);
                }
            }
        });
    }
};
