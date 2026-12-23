window.AirFlutterBuildRunnerModule = class AirFlutterBuildRunnerModule {
    initBuildRunner() {
        const runBuildBtn = document.getElementById('brRunBuildBtn');
        const runWatchBtn = document.getElementById('brRunWatchBtn');
        const stopBtn = document.getElementById('brStopBtn');
        const cleanCacheBtn = document.getElementById('brCleanCacheBtn');
        const openTerminalBtn = document.getElementById('brOpenTerminalBtn');
        const openTerminalWatchBtn = document.getElementById('brOpenTerminalWatchBtn');
        const clearLogBtn = document.getElementById('brClearLogBtn');
        const deleteConflictsCb = document.getElementById('brDeleteConflictsCheckbox');
        const filterInput = document.getElementById('brFilterInput');
        const logPre = document.getElementById('brOutputLog');

        if (!runBuildBtn) return;

        runBuildBtn.addEventListener('click', () => {
            this.sendMessage('startBuildRunner', {
                watch: false,
                deleteConflictingOutputs: deleteConflictsCb ? deleteConflictsCb.checked : true,
                buildFilter: filterInput ? filterInput.value.trim() : ''
            });
        });

        runWatchBtn?.addEventListener('click', () => {
            this.sendMessage('startBuildRunner', {
                watch: true,
                deleteConflictingOutputs: deleteConflictsCb ? deleteConflictsCb.checked : true,
                buildFilter: filterInput ? filterInput.value.trim() : ''
            });
        });

        stopBtn?.addEventListener('click', () => {
            this.sendMessage('stopBuildRunner', {});
        });

        cleanCacheBtn?.addEventListener('click', () => {
            this.sendMessage('clearBuildRunnerCache', {});
        });

        // Two terminal buttons, one per mode: watch mode was unreachable here
        // because the button always asked for a plain build.
        const openTerminal = watch => {
            this.sendMessage('openBuildRunnerTerminal', {
                watch,
                deleteConflictingOutputs: deleteConflictsCb ? deleteConflictsCb.checked : true,
                buildFilter: filterInput ? filterInput.value.trim() : ''
            });
        };
        openTerminalBtn?.addEventListener('click', () => openTerminal(false));
        openTerminalWatchBtn?.addEventListener('click', () => openTerminal(true));

        clearLogBtn?.addEventListener('click', () => {
            this.resetBuildRunnerLog();
        });
    }

    /** Clears the output pane and lets the next chunk start from an empty pane. */
    resetBuildRunnerLog() {
        const logPre = document.getElementById('brOutputLog');
        if (!logPre) return;
        logPre.textContent = 'Output cleared.\n';
        this._brLogStarted = false;
        this._brLogNodes = 0;
    }

    /**
     * Appends one chunk to the output pane.
     *
     * A chunk becomes its own text node instead of being concatenated onto
     * `textContent`: re-serializing the whole pane for every chunk is quadratic,
     * and a long build produces thousands of them. Error output is wrapped in a
     * span so stderr is visibly different from stdout.
     */
    handleBuildRunnerLog(chunk, isError) {
        const logPre = document.getElementById('brOutputLog');
        if (!logPre) return;

        if (!this._brLogStarted) {
            logPre.textContent = '';
            this._brLogStarted = true;
            this._brLogNodes = 0;
        }

        if (isError) {
            const span = document.createElement('span');
            span.className = 'br-log-error';
            span.textContent = chunk;
            logPre.appendChild(span);
        } else {
            logPre.appendChild(document.createTextNode(chunk));
        }

        this._brLogNodes = (this._brLogNodes || 0) + 1;
        // Keep the DOM bounded on a build that runs for hours.
        while (logPre.childNodes.length > 4000 && logPre.firstChild) {
            logPre.removeChild(logPre.firstChild);
        }
        logPre.scrollTop = logPre.scrollHeight;
    }

    /**
     * Reflects the process state, and says so when a run ends in failure.
     *
     * The badge used to go straight back to IDLE on a non-zero exit, so a failed
     * build looked exactly like a finished one. Now the failure is named in the
     * badge, toasted once, and the exit code is in the output pane.
     */
    handleBuildRunnerStatus(status) {
        const badge = document.getElementById('brStatusBadge');
        const runBuildBtn = document.getElementById('brRunBuildBtn');
        const runWatchBtn = document.getElementById('brRunWatchBtn');
        const stopBtn = document.getElementById('brStopBtn');

        if (!badge) return;

        const wasRunning = Boolean(this._brWasRunning);
        this._brWasRunning = Boolean(status.isRunning);

        if (status.isRunning) {
            badge.className = 'status-badge is-active';
            badge.textContent = status.isWatching ? 'WATCHING' : 'BUILDING';
            if (runBuildBtn) runBuildBtn.disabled = true;
            if (runWatchBtn) runWatchBtn.disabled = true;
            if (stopBtn) stopBtn.disabled = false;
            return;
        }

        if (status.lastRunFailed) {
            badge.className = 'status-badge is-error';
            badge.textContent = 'FAILED';
            if (runBuildBtn) runBuildBtn.disabled = false;
            if (runWatchBtn) runWatchBtn.disabled = false;
            if (stopBtn) stopBtn.disabled = true;
            if (wasRunning && typeof this.showToast === 'function') {
                const code = status.lastExitCode === null || status.lastExitCode === undefined
                    ? 'a non-zero code'
                    : `code ${status.lastExitCode}`;
                this.showToast(`build_runner failed with ${code}. The output pane has the details.`, 'error');
            }
            return;
        }

        badge.className = 'status-badge is-disabled';
        badge.textContent = 'IDLE';
        if (runBuildBtn) runBuildBtn.disabled = false;
        if (runWatchBtn) runWatchBtn.disabled = false;
        if (stopBtn) stopBtn.disabled = true;
    }
};
