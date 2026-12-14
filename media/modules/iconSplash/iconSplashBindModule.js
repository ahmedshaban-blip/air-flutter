/**
 * Icon & splash studio - the control wiring.
 *
 * The four bind groups initIconSplash calls: the icon source and background controls, the splash
 * source and background controls, the appearance slots with the review and conversion modals, and
 * the preview controls. Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the
 * same prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashBindModule = class AirFlutterIconSplashBindModule {
    /**
     * Keyboard control for the App Icon preview block.
     *
     * Bound on the block itself, not on document, so the rest of the panel keeps
     * its own keys and its own scrolling. Every change goes through
     * setIconTransform, so the sliders, the readouts and the generated files all
     * follow the keys and stay inside the slider ranges.
     *
     * Arrows move the icon 1% (10% with Shift), plus and minus resize it by the
     * same steps, and zero puts the size back to 100%.
     */
    bindIconPreviewKeyboard() {
        const block = document.getElementById('iconPreviewSection');
        if (!block) return;
        // Clicking anywhere on the block that is not a control focuses it, so the
        // keys work after an ordinary click on the preview.
        block.addEventListener('pointerdown', event => {
            if (event.target.closest('input, select, button, textarea, a, label')) return;
            block.focus();
        });
        block.addEventListener('keydown', event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const step = event.shiftKey ? 10 : 1;
            const current = this.resolveIconTransform(this.getActiveIconTransformPlatform());
            const patch = {};
            if (event.key === 'ArrowLeft') patch.offsetX = current.offsetX - step;
            else if (event.key === 'ArrowRight') patch.offsetX = current.offsetX + step;
            else if (event.key === 'ArrowUp') patch.offsetY = current.offsetY - step;
            else if (event.key === 'ArrowDown') patch.offsetY = current.offsetY + step;
            // '+' arrives as Shift+'=' on a US layout, so it must not inherit the
            // Shift step. Plus and minus are mirror images at 1% each; Shift+Arrow
            // is the only route to a 10% step.
            else if (event.key === '+' || event.key === '=') patch.scale = current.scale + 1;
            else if (event.key === '-' || event.key === '_') patch.scale = current.scale - 1;
            else if (event.key === '0') patch.scale = 100;
            else return;
            // The page must not scroll while the block has focus.
            event.preventDefault();
            event.stopPropagation();
            this.setIconTransform(patch);
            this.signalIconPreviewChange();
        });
    }

    /**
     * Keyboard control for the Splash preview block.
     *
     * Same steps and the same block-scoped binding as the icon preview. The
     * Arrows nudge the artwork inside its mask (1%, 10% with Shift), plus and
     * minus resize it by 1% each (Shift does not change them, because '+' already
     * carries Shift), and zero puts the scale back to 45% with no nudge. The
     * nudge is baked into the asset, so it survives to the device.
     */
    bindSplashPreviewKeyboard() {
        const block = document.getElementById('splashPreviewBlock');
        if (!block) return;
        block.addEventListener('pointerdown', event => {
            if (event.target.closest('input, select, button, textarea, a, label')) return;
            block.focus();
        });
        block.addEventListener('keydown', event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const step = event.shiftKey ? 10 : 1;
            const current = this.resolveSplashTransform(this.getActiveSplashTransformPlatform());
            const patch = {};
            // '+' arrives as Shift+'=' on a US layout, so it must not inherit the
            // Shift step. Plus and minus are mirror images at 1% each; Shift+Arrow
            // is the only route to a 10% step.
            if (event.key === '+' || event.key === '=') patch.scale = current.scale + 1;
            else if (event.key === '-' || event.key === '_') patch.scale = current.scale - 1;
            else if (event.key === 'ArrowLeft') patch.offsetX = (current.offsetX || 0) - step;
            else if (event.key === 'ArrowRight') patch.offsetX = (current.offsetX || 0) + step;
            else if (event.key === 'ArrowUp') patch.offsetY = (current.offsetY || 0) - step;
            else if (event.key === 'ArrowDown') patch.offsetY = (current.offsetY || 0) + step;
            else if (event.key === '0') { patch.scale = 45; patch.offsetX = 0; patch.offsetY = 0; }
            else return;
            event.preventDefault();
            event.stopPropagation();
            this.setActiveSplashTransform(patch);
            this.signalIconPreviewChange();
        });
    }

    /// Wires the icon source inputs, the background controls and the transform sliders.
    bindIconSourceAndBackgroundControls(dropZone) {
        const fileInput = document.getElementById('iconFileInput');
        const iosFileInput = document.getElementById('iosIconFileInput');
        const clearIosBtn = document.getElementById('clearIosIconBtn');
        const backgroundFileInput = document.getElementById('iconBackgroundFileInput');
        const monochromeFileInput = document.getElementById('iconMonochromeFileInput');
        const controls = ['iconScaleInput', 'iconOffsetXInput', 'iconOffsetYInput'];

        fileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'foreground'));
        iosFileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'ios'));
        backgroundFileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'background'));
        monochromeFileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'monochrome'));
        clearIosBtn?.addEventListener('click', () => {
            this.iconStudioState.ios = null;
            if (iosFileInput) iosFileInput.value = '';
            clearIosBtn.hidden = true;
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });
        document.getElementById('clearIconBackgroundBtn')?.addEventListener('click', () => {
            this.iconStudioState.backgroundImage = null;
            if (backgroundFileInput) backgroundFileInput.value = '';
            const status = document.getElementById('iconBackgroundStatus');
            if (status) status.textContent = 'Choose a background image.';
            document.getElementById('clearIconBackgroundBtn').disabled = true;
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });
        document.getElementById('clearIconMonochromeBtn')?.addEventListener('click', () => {
            this.iconStudioState.monochrome = null;
            if (monochromeFileInput) monochromeFileInput.value = '';
            document.getElementById('clearIconMonochromeBtn').hidden = true;
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });

        document.querySelectorAll('input[name="iconBackgroundMode"]').forEach(input => {
            input.addEventListener('change', event => {
                this.iconStudioState.backgroundMode = event.target.value;
                const controlsPanel = document.getElementById('iconBackgroundImageControls');
                if (controlsPanel) controlsPanel.hidden = event.target.value !== 'image';
                const gradientPanel = document.getElementById('iconGradientControls');
                if (gradientPanel) gradientPanel.hidden = event.target.value !== 'gradient';
                if (event.target.value === 'image' || event.target.value === 'gradient') {
                    const advanced = document.getElementById('iconAdvancedControls');
                    if (advanced) advanced.open = true;
                }
                this.syncGradientStopRows();
                this.iconStudioState.dirty = true;
                this.renderIconStudio();
            });
        });
        const backgroundControlMap = {
            iconBackgroundScaleInput: 'backgroundScale',
            iconBackgroundOffsetXInput: 'backgroundOffsetX',
            iconBackgroundOffsetYInput: 'backgroundOffsetY'
        };
        Object.entries(backgroundControlMap).forEach(([id, key]) => {
            document.getElementById(id)?.addEventListener('input', event => {
                this.iconStudioState[key] = Number(event.target.value);
                this.iconStudioState.dirty = true;
                this.renderIconStudio();
            });
        });
        document.getElementById('iconBackgroundFitSelect')?.addEventListener('change', event => {
            this.iconStudioState.backgroundFit = event.target.value;
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });

        document.getElementById('iconGradientAngleInput')?.addEventListener('input', event => {
            this.setGradientAngle(event.target.value);
        });
        const angleSlider = document.getElementById('iconGradientAngleInput');
        angleSlider?.addEventListener('pointerdown', () => this.beginGradientStopDrag(angleSlider));
        angleSlider?.addEventListener('pointerup', () => this.endGradientStopDrag(angleSlider));
        angleSlider?.addEventListener('pointercancel', () => this.endGradientStopDrag(angleSlider));
        angleSlider?.addEventListener('change', () => this.endGradientStopDrag(angleSlider));
        document.getElementById('iconGradientAngleText')?.addEventListener('input', event => {
            const raw = event.target.value.trim();
            if (/^\d{1,3}$/.test(raw)) this.setGradientAngle(raw);
        });
        document.getElementById('addGradientStopBtn')?.addEventListener('click', () => this.addGradientStop());
        this.syncGradientStopRows();

        dropZone.addEventListener('click', event => {
            if (!event.target.closest('label')) fileInput?.click();
        });
        dropZone.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                fileInput?.click();
            }
        });
        dropZone.addEventListener('dragover', event => {
            event.preventDefault();
            dropZone.classList.add('dragover');
        });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
        dropZone.addEventListener('drop', event => {
            event.preventDefault();
            dropZone.classList.remove('dragover');
            const files = event.dataTransfer?.files;
            if (files?.length !== 1) {
                this.rejectIconStudioFile('Drop one image file at a time.');
                return;
            }
            this.loadIconStudioFile(files[0], 'foreground');
        });

        for (const id of controls) {
            document.getElementById(id)?.addEventListener('input', event => {
                const key = id === 'iconScaleInput' ? 'scale' : id === 'iconOffsetXInput' ? 'offsetX' : 'offsetY';
                this.setIconTransform({ [key]: Number(event.target.value) });
                this.signalIconPreviewChange();
            });
        }
        document.getElementById('jumpToPreviewBtn')?.addEventListener('click', () => this.jumpToIconPreview());

        const bgColorInput = document.getElementById('iconBgColorInput');
        const bgColorText = document.getElementById('iconBgColorText');
        const syncColor = color => {
            if (!/^#[0-9A-F]{6}$/i.test(color)) return;
            this.iconStudioState.backgroundColor = color.toUpperCase();
            if (bgColorInput) bgColorInput.value = color;
            if (bgColorText) bgColorText.value = color.toUpperCase();
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        };
        bgColorInput?.addEventListener('input', event => syncColor(event.target.value));
        bgColorText?.addEventListener('input', event => syncColor(event.target.value));
    }

    /// Wires the splash source, transform, colour and background controls.
    bindSplashSourceAndBackgroundControls() {
        const splashFileInput = document.getElementById('splashFileInput');
        splashFileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'splash'));
        document.getElementById('useAppIconForSplashCheckbox')?.addEventListener('change', event => {
            this.iconStudioState.splashUseAppIcon = event.target.checked;
            this.syncSplashSourceControls();
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });
        document.getElementById('splashScaleInput')?.addEventListener('input', event => {
            this.setActiveSplashTransform({ scale: Number(event.target.value) });
        });
        document.getElementById('fitSplashScaleBtn')?.addEventListener('click', () => this.fitSplashScaleToCircle());
        document.querySelectorAll('input[name="splashCornerMode"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.setActiveSplashTransform({ cornerMode: event.target.value });
                this.syncSplashCornerControls();
            });
        });
        document.getElementById('syncSplashTransformBtn')?.addEventListener('click', () => {
            this.syncSplashTransformWithAll();
        });
        document.getElementById('splashUniformRadiusInput')?.addEventListener('input', event => {
            const value = this.clampSplashCornerRadius(event.target.value);
            event.target.value = String(value);
            this.setActiveSplashTransform({ cornerRadius: value });
        });
        const splashCornerInputs = {
            splashCornerTopLeftInput: 'topLeft',
            splashCornerTopRightInput: 'topRight',
            splashCornerBottomRightInput: 'bottomRight',
            splashCornerBottomLeftInput: 'bottomLeft'
        };
        Object.entries(splashCornerInputs).forEach(([id, key]) => {
            document.getElementById(id)?.addEventListener('input', event => {
                const value = this.clampSplashCornerRadius(event.target.value);
                event.target.value = String(value);
                const current = this.resolveSplashTransform();
                this.setActiveSplashTransform({ cornerMode: 'custom', cornerRadii: { ...current.cornerRadii, [key]: value } });
            });
        });
        this.syncSplashTransformControls();
        this.syncSplashCornerControls();
        const splashBgInput = document.getElementById('splashBgColorInput');
        const splashBgText = document.getElementById('splashBgColorText');
        const syncSplashColor = color => {
            if (!/^#[0-9A-F]{6}$/i.test(color)) return;
            this.iconStudioState.splashBackgroundColor = color.toUpperCase();
            if (splashBgInput) splashBgInput.value = color;
            if (splashBgText) splashBgText.value = color.toUpperCase();
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        };
        splashBgInput?.addEventListener('input', event => syncSplashColor(event.target.value));
        splashBgText?.addEventListener('input', event => syncSplashColor(event.target.value));

        this.bindSplashPreviewControls();
        this.bindSplashOptions();
        this.bindSplashDarkControls();
        this.bindLauncherIconsOptions();
        this.syncLauncherIconsVisibility();
        this.syncSplashSourceControls();

        const splashBackgroundFileInput = document.getElementById('splashBackgroundFileInput');
        splashBackgroundFileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'splash-background'));        document.getElementById('clearSplashBackgroundBtn')?.addEventListener('click', () => {
            this.iconStudioState.splashBackgroundImage = null;
            if (splashBackgroundFileInput) splashBackgroundFileInput.value = '';
            const clear = document.getElementById('clearSplashBackgroundBtn');
            if (clear) clear.hidden = true;
            const fitRow = document.getElementById('splashBackgroundFitRow');
            if (fitRow) fitRow.hidden = true;
            const status = document.getElementById('splashBackgroundStatus');
            if (status) status.hidden = true;
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });
        document.getElementById('splashBackgroundFitSelect')?.addEventListener('change', event => {
            this.iconStudioState.splashBackgroundFit = event.target.value;
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });
        document.getElementById('configNativeSplashBtn')?.addEventListener('click', () => {
            const panel = document.getElementById('splashReviewPanel');
            if (panel) {
                const note = document.getElementById('splashReviewBackgroundNote');
                if (note) {
                    const hasBackground = Boolean(this.iconStudioState.splashBackgroundImage);
                    note.hidden = !hasBackground;
                    if (hasBackground) {
                        note.textContent = `Background image (${this.iconStudioState.splashBackgroundFit}) covers legacy Android and iOS; Android 12+ keeps the solid icon background.`;
                    }
                }
                this.syncSplashConfigTargetNote();
                panel.hidden = false;
                panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });
        const closeSplashReview = () => {
            const panel = document.getElementById('splashReviewPanel');
            if (panel) panel.hidden = true;
        };
        document.getElementById('closeSplashReviewBtn')?.addEventListener('click', closeSplashReview);
        document.getElementById('cancelSplashApplyBtn')?.addEventListener('click', closeSplashReview);
        document.getElementById('confirmSplashApplyBtn')?.addEventListener('click', () => this.applySplashStudio());
    }

    /// Wires the appearance slots, the deployment targets, the review panel and the conversion modal.
    bindAppearanceAndConversionControls() {
        document.querySelectorAll('input[name="iconAppearance"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.setActiveAppearance(event.target.value);
            });
        });
        document.getElementById('copyDefaultToDarkBtn')?.addEventListener('click', () => this.copyDefaultAppearanceTo('dark'));
        document.getElementById('copyDefaultToTintedBtn')?.addEventListener('click', () => this.copyDefaultAppearanceTo('tinted'));
        document.getElementById('useDefaultArtworkBtn')?.addEventListener('click', () => this.copyDefaultAppearanceTo(this.iconStudioState.activeAppearance));
        document.getElementById('resetCurrentAppearanceBtn')?.addEventListener('click', () => this.resetActiveAppearance());
        document.getElementById('resetAllAppearancesBtn')?.addEventListener('click', () => this.resetAllAppearances());

        document.querySelectorAll('input[name="iconDeploymentMode"]').forEach(input => {
            input.addEventListener('change', () => {
                document.querySelectorAll('.is-mode-card').forEach(card => {
                    card.classList.toggle('is-selected', card.querySelector('input')?.checked === true);
                });
                this.syncLauncherIconsVisibility();
                this.iconStudioState.dirty = true;
            });
        });
        document.getElementById('deployAndroidCheckbox')?.addEventListener('change', () => this.updateIconApplyAvailability());
        document.getElementById('deployIosCheckbox')?.addEventListener('change', () => this.updateIconApplyAvailability());

        document.querySelectorAll('input[name="iconConfigTarget"]').forEach(input => {
            input.addEventListener('change', () => {
                this.iconStudioState.dirty = true;
                if (!document.getElementById('iconReviewPanel')?.hidden) this.openIconReview();
            });
        });
        document.querySelectorAll('input[name="splashConfigTarget"]').forEach(input => {
            input.addEventListener('change', () => {
                this.iconStudioState.dirty = true;
                this.syncSplashConfigTargetNote();
            });
        });

        document.getElementById('deployNativeIconsBtn')?.addEventListener('click', () => this.openIconReview());
        document.getElementById('closeIconReviewBtn')?.addEventListener('click', () => this.closeIconReview());
        document.getElementById('cancelIconApplyBtn')?.addEventListener('click', () => this.closeIconReview());
        document.getElementById('confirmIconApplyBtn')?.addEventListener('click', () => this.applyIconStudio());
        document.getElementById('restoreNativeIconsBtn')?.addEventListener('click', () => {
            this.sendMessage('restoreLatestIcons', {});
        });
        document.getElementById('deleteBothAssetsBtn')?.addEventListener('click', () => {
            this.sendMessage('deleteIconSplashAsset', { asset: 'both' });
        });

        this.bindSplashSourceAndBackgroundControls();


        document.getElementById('closeIconConvertBtn')?.addEventListener('click', () => this.closeIconConversion());
        document.getElementById('cancelIconConvertBtn')?.addEventListener('click', () => this.closeIconConversion());
        document.getElementById('confirmIconConvertBtn')?.addEventListener('click', () => this.confirmIconConversion());
        document.querySelectorAll('input[name="iconConvertMode"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!this.iconStudioState?.conversion) return;
                this.iconStudioState.conversion.mode = event.target.value === 'cover' ? 'cover' : 'fit';
                this.renderIconConversion();
            });
        });
        for (const [id, key] of [
            ['iconConvertOffsetXInput', 'offsetX'],
            ['iconConvertOffsetYInput', 'offsetY']
        ]) {
            document.getElementById(id)?.addEventListener('input', event => {
                if (!this.iconStudioState?.conversion) return;
                this.iconStudioState.conversion[key] = Number(event.target.value);
                this.renderIconConversion();
            });
        }
        document.getElementById('iconConvertTransparentCheckbox')?.addEventListener('change', event => {
            if (!this.iconStudioState?.conversion) return;
            this.iconStudioState.conversion.transparent = event.target.checked;
            const colorInput = document.getElementById('iconConvertBgInput');
            if (colorInput) colorInput.disabled = event.target.checked;
            this.renderIconConversion();
        });
        document.getElementById('iconConvertBgInput')?.addEventListener('input', event => {
            if (!this.iconStudioState?.conversion) return;
            this.iconStudioState.conversion.color = event.target.value.toUpperCase();
            this.renderIconConversion();
        });
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !this.iconStudioState?.conversionOpen) return;
            event.preventDefault();
            this.closeIconConversion();
        });
    }

    /// Wires the preview platform, safe zone, wallpaper and label controls.
    bindPreviewControls() {
        document.getElementById('fitIconSafeZoneBtn')?.addEventListener('click', () => {
            this.fitIconToSafeZone();
            this.signalIconPreviewChange();
        });
        document.getElementById('syncIconTransformBtn')?.addEventListener('click', () => {
            this.syncIconTransformWithAll(this.getActiveIconTransformPlatform());
            this.signalIconPreviewChange();
        });
        document.getElementById('resetIconTransformBtn')?.addEventListener('click', () => {
            this.resetIconInspectionInteraction();
            this.setIconTransform({ scale: 100, offsetX: 0, offsetY: 0 });
            this.signalIconPreviewChange();
        });
        document.getElementById('showIconSafeZoneCheckbox')?.addEventListener('change', event => {
            document.querySelectorAll('[data-safe-zone-overlay]').forEach(overlay => {
                overlay.hidden = !event.target.checked;
            });
        });
        document.getElementById('previewWallpaperSelect')?.addEventListener('change', event => {
            document.querySelectorAll('.is-home-screen').forEach(screen => {
                screen.classList.toggle('is-wallpaper-dark', event.target.value === 'dark');
                screen.classList.toggle('is-wallpaper-light', event.target.value === 'light');
            });
        });
        document.getElementById('iconPreviewLabelInput')?.addEventListener('input', event => {
            const label = event.target.value.trim() || 'Your App';
            document.querySelectorAll('.is-app-label').forEach(element => { element.textContent = label; });
        });

        document.querySelectorAll('input[name="iconPreviewPlatform"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.applyIconPreviewPlatform(event.target.value);
            });
        });
    }
};
