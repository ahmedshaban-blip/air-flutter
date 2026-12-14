/**
 * Icon source commit and validation - reading a picked icon, committing it into
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashSourceModule = class AirFlutterIconSplashSourceModule {
    handleIconStudioInputChange(event, target) {
        const file = event.target.files?.[0];
        if (event.target) event.target.value = '';
        this.loadIconStudioFile(file, target);
    }

    async loadIconStudioFile(file, target) {
        if (!file) return;
        const operationId = ++this.iconStudioState.operationSequence;
        try {
            const inspection = await this.inspectIconStudioSource(file);
            if (operationId !== this.iconStudioState.operationSequence) return;
            if (!inspection.ok) {
                this.rejectIconStudioFile(inspection.message, target);
                return;
            }

            const dataUrl = await this.readIconFileAsDataUrl(file);
            const image = await this.decodeIconImage(dataUrl);
            if (operationId !== this.iconStudioState.operationSequence) return;

            const details = {
                fileName: file.name,
                format: inspection.format,
                width: image.naturalWidth || image.width,
                height: image.naturalHeight || image.height
            };

            if (inspection.format === 'png' && details.width === 1024 && details.height === 1024) {
                this.commitIconStudioSource(target, {
                    fileName: file.name,
                    displayName: file.name,
                    dataUrl,
                    image,
                    analysis: this.analyzeIconPixels(image)
                });
                return;
            }

            this.openIconConversion(target, details, image);
        } catch (error) {
            if (operationId !== this.iconStudioState.operationSequence) return;
            this.rejectIconStudioFile(error instanceof Error ? error.message : String(error), target);
        }
    }

    async inspectIconStudioSource(file) {
        if (file.size > 10 * 1024 * 1024) {
            return { ok: false, message: `Rejected ${file.name}: ${(file.size / 1024 / 1024).toFixed(1)} MB exceeds the 10 MB limit.` };
        }
        const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
        const startsWith = signature => signature.every((value, index) => bytes[index] === value);
        let format = null;
        if (startsWith([137, 80, 78, 71, 13, 10, 26, 10])) format = 'png';
        else if (startsWith([0xFF, 0xD8, 0xFF])) format = 'jpeg';
        else if (startsWith([82, 73, 70, 70]) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') format = 'webp';
        if (!format) {
            return { ok: false, message: `Rejected ${file.name}: only PNG, JPEG, and WebP images are supported.` };
        }
        return { ok: true, format };
    }

    commitIconStudioSource(target, source) {
        // While a Dark/Tinted appearance is active, an artwork upload belongs to
        // that appearance, not the base icon the Default appearance owns.
        const activeAppearance = this.normalizeIconAppearance(this.iconStudioState.activeAppearance);
        if (activeAppearance !== 'default' && (target === 'foreground' || target === 'ios')) {
            const slot = this.iconStudioState.appearanceSlots[activeAppearance];
            slot[target] = source;
            if (target === 'foreground') this.iconStudioState.foreground = source;
            else this.iconStudioState.ios = source;
            const label = activeAppearance === 'dark' ? 'Dark' : 'Tinted';
            this.setIconStatus(`Loaded ${label} ${target === 'foreground' ? 'artwork' : 'iOS artwork'}: ${source.displayName}.`);
            this.iconStudioState.dirty = true;
            this.hideIconValidationError();
            this.renderIconStudio();
            this.syncIconAppearanceControls();
            return;
        }
        if (target === 'foreground') {
            this.iconStudioState.foreground = source;
            const dropZone = document.getElementById('iconDropZone');
            dropZone?.classList.remove('is-invalid');
            dropZone?.classList.add('is-valid');
            this.setIconStudioControlsEnabled(true);
            this.setIconStatus(`Validated ${source.displayName} — 1024×1024 PNG. Inspect every launcher mask before applying.`);
        } else if (target === 'ios') {
            this.iconStudioState.ios = source;
            const clear = document.getElementById('clearIosIconBtn');
            if (clear) clear.hidden = false;
            this.setIconStatus(`Loaded separate iOS artwork: ${source.displayName}.`);
        } else if (target === 'background') {
            this.iconStudioState.backgroundImage = source;
            const clear = document.getElementById('clearIconBackgroundBtn');
            if (clear) clear.disabled = false;
            const status = document.getElementById('iconBackgroundStatus');
            if (status) status.textContent = `Validated ${source.displayName} — 1024×1024 PNG.`;
            this.setIconStatus(`Loaded adaptive background: ${source.displayName}.`);
        } else if (target === 'monochrome') {
            this.iconStudioState.monochrome = source;
            const clear = document.getElementById('clearIconMonochromeBtn');
            if (clear) clear.hidden = false;
            this.setIconStatus(`Loaded Android themed-icon layer: ${source.displayName}.`);
        } else if (target === 'splash') {
            this.iconStudioState.splash = source;
            this.setIconStatus(`Loaded dedicated splash artwork: ${source.displayName}.`);
        } else if (target === 'splash-background') {
            this.iconStudioState.splashBackgroundImage = source;
            const clear = document.getElementById('clearSplashBackgroundBtn');
            if (clear) clear.hidden = false;
            const fitRow = document.getElementById('splashBackgroundFitRow');
            if (fitRow) fitRow.hidden = false;
            const status = document.getElementById('splashBackgroundStatus');
            if (status) {
                status.hidden = false;
                status.textContent = `Background: ${source.displayName} — 1024×1024 PNG. Applies to legacy Android and iOS.`;
            }
            this.setIconStatus(`Loaded splash background: ${source.displayName}.`);
        } else if (target === 'splash-dark') {
            this.iconStudioState.splashDark = source;
            this.iconStudioState.splashDarkPath = source.projectPath || source.fileName || 'assets/air_flutter_icon/splash_dark.png';
            const clear = document.getElementById('clearSplashDarkArtworkBtn');
            if (clear) clear.hidden = false;
            this.setIconStatus(`Loaded dark-mode splash artwork: ${source.displayName}.`);
            this.syncSplashDarkPathFields();
        } else if (target === 'splash-background-dark') {
            this.iconStudioState.splashDarkBackgroundImage = source;
            this.iconStudioState.splashDarkBackgroundPath = source.projectPath || source.fileName || 'assets/air_flutter_icon/splash_background_dark.png';
            const clear = document.getElementById('clearSplashDarkBackgroundBtn');
            if (clear) clear.hidden = false;
            this.setIconStatus(`Loaded dark-mode splash background: ${source.displayName}.`);
            this.syncSplashDarkPathFields();
        }
        this.iconStudioState.dirty = true;
        this.hideIconValidationError();
        this.renderIconStudio();
    }


    clearIconStudioForeground() {
        this.iconStudioState.foreground = null;
        this.iconStudioState.ios = null;
        this.iconStudioState.dirty = false;
        const input = document.getElementById('iconFileInput');
        const iosInput = document.getElementById('iosIconFileInput');
        if (input) input.value = '';
        if (iosInput) iosInput.value = '';
        document.getElementById('iconDropZone')?.classList.remove('is-valid');
        this.setIconStudioControlsEnabled(false);
        this.closeIconReview();
        this.renderIconStudio();
    }

    rejectIconStudioFile(message, target = 'foreground') {
        const dropZone = document.getElementById('iconDropZone');
        if (target === 'foreground' && !this.iconStudioState?.foreground) dropZone?.classList.add('is-invalid');
        const error = document.getElementById('iconValidationError');
        if (error) {
            error.textContent = message;
            error.hidden = false;
        }
        this.setIconStatus(message, 'error');
        this.showToast(message, 'error');
    }

    hideIconValidationError() {
        const error = document.getElementById('iconValidationError');
        if (error) error.hidden = true;
    }

    setIconStudioControlsEnabled(enabled) {
        ['iconScaleInput', 'iconOffsetXInput', 'iconOffsetYInput', 'fitIconSafeZoneBtn', 'resetIconTransformBtn']
            .forEach(id => {
                const element = document.getElementById(id);
                if (element) element.disabled = !enabled;
            });
        document.getElementById('iconAdjustmentSection')?.setAttribute('aria-disabled', String(!enabled));
        this.updateIconApplyAvailability();
    }

    updateIconApplyAvailability() {
        const valid = Boolean(this.iconStudioState?.foreground);
        const backgroundReady = this.iconStudioState?.backgroundMode !== 'image'
            || Boolean(this.iconStudioState?.backgroundImage);
        const android = document.getElementById('deployAndroidCheckbox')?.checked === true;
        const ios = document.getElementById('deployIosCheckbox')?.checked === true;
        // A variant appearance is only applied when it carries its own artwork, so
        // enabling apply for an empty Dark/Tinted slot would generate a stale icon.
        const variant = this.normalizeIconAppearance(this.iconStudioState?.activeAppearance);
        const variantReady = variant === 'default'
            || Boolean(this.iconStudioState?.appearanceSlots?.[variant]?.foreground);
        const button = document.getElementById('deployNativeIconsBtn');
        if (button) button.disabled = !valid || !variantReady || !backgroundReady || (!android && !ios) || this.iconStudioState.applying;
    }

    syncIconTransformControls() {
        const platform = this.getActiveIconTransformPlatform();
        const resolved = this.resolveIconTransform(platform);
        const values = {
            iconScaleInput: resolved.scale,
            iconOffsetXInput: resolved.offsetX,
            iconOffsetYInput: resolved.offsetY
        };
        Object.entries(values).forEach(([id, value]) => {
            const input = document.getElementById(id);
            if (input) input.value = String(value);
        });
        // The strip readout is the one number a keyboard user watches while the
        // option panels scroll away, so it carries all three values.
        const readout = document.getElementById('iconPreviewTransformReadout');
        if (readout) readout.textContent = `size ${resolved.scale}% · x ${resolved.offsetX}% · y ${resolved.offsetY}%`;
        const scaleOutput = document.getElementById('iconScaleOutput');
        if (scaleOutput) scaleOutput.textContent = `${resolved.scale}%`;
        const offsetXOutput = document.getElementById('iconOffsetXOutput');
        if (offsetXOutput) offsetXOutput.textContent = `${resolved.offsetX}%`;
        const offsetYOutput = document.getElementById('iconOffsetYOutput');
        if (offsetYOutput) offsetYOutput.textContent = `${resolved.offsetY}%`;
        this.syncIconTransformOverrideControls(platform);
    }



    /**
     * Reflects the active appearance in the selector, the actions, and the
     * explanatory note. The bar is only shown when iOS is a target, since Dark
     * and Tinted are iOS-only; Android gets its themed icon instead.
     */
    syncIconAppearanceControls() {
        const state = this.iconStudioState;
        const bar = document.getElementById('iconAppearanceBar');
        if (!bar || !state) return;
        const iosTargeted = state.platformTargets?.ios !== false;
        bar.hidden = !iosTargeted;
        const active = this.normalizeIconAppearance(state.activeAppearance);
        document.querySelectorAll('input[name="iconAppearance"]').forEach(input => {
            input.checked = input.value === active;
        });
        const variant = active !== 'default';
        const note = document.getElementById('iconAppearanceNote');
        if (note) {
            note.textContent = variant
                ? `${active === 'dark' ? 'Dark' : 'Tinted'} is an iOS 18+ appearance. Its artwork and transform are independent — Android keeps your themed icon.`
                : 'Default drives every platform. Dark and Tinted are optional iOS 18+ variants.';
        }
        const resetCurrent = document.getElementById('resetCurrentAppearanceBtn');
        if (resetCurrent) resetCurrent.hidden = !variant;
        const resetAll = document.getElementById('resetAllAppearancesBtn');
        if (resetAll) resetAll.hidden = !iosTargeted;
        const actions = document.getElementById('iconAppearanceActions');
        if (actions) actions.hidden = !iosTargeted;
        const copyDark = document.getElementById('copyDefaultToDarkBtn');
        if (copyDark) copyDark.hidden = active !== 'dark';
        const copyTinted = document.getElementById('copyDefaultToTintedBtn');
        if (copyTinted) copyTinted.hidden = active !== 'tinted';
        const useDefault = document.getElementById('useDefaultArtworkBtn');
        if (useDefault) useDefault.hidden = !variant;
    }
};
