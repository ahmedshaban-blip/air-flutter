window.AirFlutterIconSplashModule = class AirFlutterIconSplashModule {
    /** The appearance keys that carry their own artwork. Default is the live fields. */
    static get ICON_APPEARANCES() {
        return ['default', 'dark', 'tinted'];
    }

    initIconSplash() {
        const dropZone = document.getElementById('iconDropZone');
        if (!dropZone) return;

        this.iconStudioState = {
            foreground: null,
            ios: null,
            backgroundImage: null,
            monochrome: null,
            scale: 100,
            offsetX: 0,
            offsetY: 0,
            // Native targets the open project actually has, filled from
            // iconStudioProjectInfo. Defaults to both until the host answers.
            platformTargets: { android: true, ios: true },
            // Per-platform transform overrides. `all` mirrors the global
            // scale/offsetX/offsetY sliders; every platform starts linked so a
            // fresh project behaves exactly like the old single-transform UI.
            platformTransforms: {
                all: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                android: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                ios: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                macos: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                windows: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                web: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true }
            },
            // iOS 18+ appearance variants. The active slot's artwork and transform
            // are swapped into the live editor fields, so every existing control and
            // the export path are reused unchanged and no appearance can disturb
            // another. `default` is the base icon every platform uses; Android has
            // no dark launcher icon, so Dark and Tinted are iOS-only.
            activeAppearance: 'default',
            appearanceSlots: {
                default: { foreground: null, ios: null, scale: 100, offsetX: 0, offsetY: 0 },
                dark: { foreground: null, ios: null, scale: 100, offsetX: 0, offsetY: 0 },
                tinted: { foreground: null, ios: null, scale: 100, offsetX: 0, offsetY: 0 }
            },
            backgroundColor: '#FFFFFF',
            backgroundMode: 'color',
            gradientStops: [
                { id: 'stop-1', color: '#4C6EF5', position: 0 },
                { id: 'stop-2', color: '#F76707', position: 100 }
            ],
            gradientAngle: 180,
            gradientStopSequence: 2,
            backgroundScale: 100,
            backgroundOffsetX: 0,
            backgroundOffsetY: 0,
            backgroundFit: 'cover',
            iconPreviewPlatform: 'all',
            splash: null,
            splashUseAppIcon: true,
            splashScale: 45,
            splashCornerMode: 'original',
            splashUniformRadius: 16,
            splashCornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 },
            // Per-platform splash transforms. `all` mirrors the global scale and
            // corner settings; the platform slots start linked so a fresh project
            // behaves exactly like the old single-transform UI.
            splashPlatformTransforms: {
                all: { scale: 45, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } },
                android12: { scale: 45, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } },
                legacyIos: { scale: 45, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } }
            },
            splashBackgroundColor: '#FFFFFF',
            splashBackgroundImage: null,
            splashBackgroundFit: 'cover',
            // Dark mode side of the splash studio. Every value starts unset and
            // inherits from Light until the user changes it; an untouched value
            // stays out of pubspec.yaml so flutter_native_splash keeps its own
            // light fallback.
            splashDark: null,
            splashDarkBackgroundImage: null,
            splashDarkColor: null,
            splashDarkPath: null,
            splashDarkBackgroundPath: null,
            splashDarkScale: 45,
            splashDarkCornerMode: 'original',
            splashDarkUniformRadius: 16,
            splashDarkCornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 },
            splashDarkTouched: new Set(),
            splashPreviewTheme: 'light',
            splashPreviewPlatform: 'all',
            splashPreviewSafeZone: true,
            splashPreviewAssetCache: null,
            splashApplying: false,
            dirty: false,
            applying: false,
            latestBackupPath: null,
            savedIcon: null,
            savedSplash: null,
            operationSequence: 0,
            conversion: null,
            conversionOpen: false,
            conversionRequestSequence: 0,
            conversionRequests: new Map(),
            previewSignalSent: false,
            previewRevealDone: false
        };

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

        const splashFileInput = document.getElementById('splashFileInput');
        splashFileInput?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'splash'));
        document.getElementById('useAppIconForSplashCheckbox')?.addEventListener('change', event => {
            this.iconStudioState.splashUseAppIcon = event.target.checked;
            this.syncSplashSourceControls();
            this.iconStudioState.dirty = true;
            this.renderIconStudio();
        });
        document.getElementById('splashScaleInput')?.addEventListener('input', event => {
            this.setSplashTransform({ scale: Number(event.target.value) });
        });
        document.getElementById('fitSplashScaleBtn')?.addEventListener('click', () => this.fitSplashScaleToCircle());
        document.querySelectorAll('input[name="splashCornerMode"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.setSplashTransform({ cornerMode: event.target.value });
                this.syncSplashCornerControls();
            });
        });
        document.getElementById('syncSplashTransformBtn')?.addEventListener('click', () => {
            this.syncSplashTransformWithAll();
        });
        document.getElementById('splashUniformRadiusInput')?.addEventListener('input', event => {
            const value = this.clampSplashCornerRadius(event.target.value);
            event.target.value = String(value);
            this.setSplashTransform({ cornerRadius: value });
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
                this.setSplashTransform({ cornerMode: 'custom', cornerRadii: { ...current.cornerRadii, [key]: value } });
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

        window.addEventListener('beforeunload', event => {
            if (!this.iconStudioState?.dirty || this.iconStudioState?.applying || this.iconStudioState?.splashApplying) return;
            event.preventDefault();
            event.returnValue = '';
        });

        this.sendMessage('getIconStudioProjectInfo', {});
        this.iconStudioRenderFrame = null;
        this.gradientStopDragSlider = null;
        this.gradientStopPointerDown = false;
        this.bindIconInspectionInteraction();
        this.renderIconStudio();
    }





    renderIconStudio() {
        if (!this.iconStudioState) return;
        const activeTransform = this.resolveIconTransform(this.getActiveIconTransformPlatform());
        this.syncIconAppearanceControls();
        document.getElementById('iconScaleOutput').textContent = `${activeTransform.scale}%`;
        document.getElementById('iconOffsetXOutput').textContent = `${activeTransform.offsetX}%`;
        document.getElementById('iconOffsetYOutput').textContent = `${activeTransform.offsetY}%`;
        document.getElementById('iconBackgroundScaleOutput').textContent = `${this.iconStudioState.backgroundScale}%`;
        document.getElementById('iconBackgroundOffsetXOutput').textContent = `${this.iconStudioState.backgroundOffsetX}%`;
        document.getElementById('iconBackgroundOffsetYOutput').textContent = `${this.iconStudioState.backgroundOffsetY}%`;
        const activeSplash = this.resolveSplashTransform(this.getActiveSplashTransformPlatform());
        document.getElementById('splashScaleOutput').textContent = `${activeSplash.scale}%`;
        const splashUniformOutput = document.getElementById('splashUniformRadiusOutput');
        if (splashUniformOutput) splashUniformOutput.textContent = `${activeSplash.cornerRadius}%`;

        const advancedSummary = document.getElementById('iconAdvancedSummary');
        if (advancedSummary) {
            const mode = this.iconStudioState.backgroundMode;
            const background = mode === 'image'
                ? (this.iconStudioState.backgroundImage?.displayName
                    || this.iconStudioState.backgroundImage?.fileName
                    || 'Image')
                : mode === 'gradient'
                    ? `Gradient ${this.iconStudioState.gradientStops.length} stops · ${this.iconStudioState.gradientAngle}°`
                    : `Solid ${this.iconStudioState.backgroundColor}`;
            advancedSummary.textContent = this.iconStudioState.monochrome
                ? `${background} · monochrome`
                : background;
        }

        const angleOutput = document.getElementById('iconGradientAngleOutput');
        if (angleOutput) angleOutput.textContent = `${this.iconStudioState.gradientAngle}°`;
        const fallbackStatus = document.getElementById('iconGradientFallbackStatus');
        if (fallbackStatus) {
            const first = this.iconStudioState.gradientStops[0];
            fallbackStatus.textContent = `Flat fallback color: ${first ? first.color : this.iconStudioState.backgroundColor} (first stop).`;
        }

        const foreground = this.iconStudioState.foreground;
        this.captureIconPreviewDeclaredSizes();
        const canRenderCanvas = !navigator.userAgent.toLowerCase().includes('jsdom');
        if (canRenderCanvas) {
            document.querySelectorAll('canvas[data-icon-preview]').forEach(canvas => {
                this.drawIconPreview(canvas, canvas.dataset.iconPreview, foreground);
            });
            const inspection = document.getElementById('iconInspectionCanvas');
            if (inspection) this.drawIconPreview(inspection, 'inspection', foreground);
            this.redrawSplashPreviews();
            const strip = document.getElementById('iconGradientStripCanvas');
            if (strip) this.drawGradientStrip(strip);
        }
        this.updateIconValidationChecklist();
        this.updateIconApplyAvailability();
        this.updateSplashAvailability();
    }

    getSplashSource() {
        // In dark preview theme, a dedicated dark logo wins; otherwise the value
        // is inherited from the light source (per Q13: the light logo is reused).
        if (this.iconStudioState?.splashPreviewTheme === 'dark' && this.iconStudioState.splashDark) {
            return this.iconStudioState.splashDark;
        }
        return this.iconStudioState.splashUseAppIcon
            ? this.iconStudioState.foreground
            : this.iconStudioState.splash;
    }

    /**
     * The dedicated artwork row only means something when the splash stops
     * reusing the app icon, so both the row and its hint follow that switch.
     */
    syncSplashSourceControls() {
        const useAppIcon = this.iconStudioState?.splashUseAppIcon !== false;
        const upload = document.getElementById('splashUploadRow');
        if (upload) upload.hidden = useAppIcon;
        const hint = document.getElementById('splashSourceHint');
        if (hint) {
            hint.textContent = useAppIcon
                ? 'Uncheck to give the splash its own artwork, independent of the app icon.'
                : 'Splash artwork is independent: the app icon keeps its own foreground.';
        }
    }

    updateSplashAvailability() {
        const source = this.getSplashSource();
        const button = document.getElementById('configNativeSplashBtn');
        if (button) button.disabled = !source || this.iconStudioState.splashApplying;
        const status = document.getElementById('splashSourceStatus');
        if (status) {
            status.textContent = source
                ? `${this.iconStudioState.splashUseAppIcon ? 'App icon foreground' : source.displayName || source.fileName} ready · 1024×1024 PNG.`
                : this.iconStudioState.splashUseAppIcon
                    ? 'Upload a valid app icon to use it as splash artwork.'
                    : 'Choose dedicated splash artwork.';
        }
        this.updateSplashScaleWarning();
    }

    /**
     * Android 12 clips the splash icon to a circle, so artwork whose opaque
     * corners reach past the circle loses those corners on that platform only.
     *
     * The test is content-aware: it measures the artwork's own opaque bounds
     * against the circle instead of comparing the scalar scale to a fixed ratio,
     * so a crest or round mark that is empty at its corners is not flagged. The
     * warning names the platform and the real numbers, and stops short of forcing
     * a change.
     */
    updateSplashScaleWarning() {
        const warning = document.getElementById('splashScaleWarning');
        const button = document.getElementById('fitSplashScaleBtn');
        if (!warning) return;
        const android12Scale = this.resolveSplashTransform('android12').scale;
        const overflow = this.splashArtworkOverflow(android12Scale, 'android12');
        warning.hidden = !overflow.overflowing;
        if (button) button.hidden = !overflow.overflowing;
        if (overflow.overflowing) {
            const clipDp = this.getSplashPreviewConfig('android12').iconBackgroundColor ? 160 : 192;
            warning.textContent = `Android 12 draws the icon inside a ${clipDp} dp circle: at ${android12Scale}% the artwork reaches ${Math.round(overflow.cornerRadius * 100)}% of the circle, so its outer corners are clipped. Legacy Android and iOS keep the full artwork.`;
            if (button) button.textContent = `Fit to ${overflow.safeScale}% for Android 12`;
        }
    }

    /** Applies the Android 12 safe scale to the Android 12 platform. */
    fitSplashScaleToCircle() {
        const overflow = this.splashArtworkOverflow(
            this.resolveSplashTransform('android12').scale,
            'android12'
        );
        this.setSplashTransform({ scale: overflow.safeScale }, 'android12');
        this.updateSplashScaleWarning();
    }







    // Backward-compatible helper retained for older tests and callers.
    generateDensityIcons(image) {
        const previous = this.iconStudioState?.foreground;
        if (this.iconStudioState) {
            this.iconStudioState.foreground = { image, analysis: { hasTransparency: true, bounds: { left: 0, top: 0, right: 1, bottom: 1 } } };
        }
        const result = this.generateAndroidIconSet(false);
        if (this.iconStudioState) this.iconStudioState.foreground = previous;
        return result;
    }
};
