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
                all: { scale: 45, offsetX: 0, offsetY: 0, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } },
                android12: { scale: 45, offsetX: 0, offsetY: 0, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } },
                legacyIos: { scale: 45, offsetX: 0, offsetY: 0, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } }
            },
            splashOffsetX: 0,
            splashOffsetY: 0,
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
            splashDarkOffsetX: 0,
            splashDarkOffsetY: 0,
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

        this.bindIconSourceAndBackgroundControls(dropZone);
        this.bindIconPreviewKeyboard();

        this.bindSplashPreviewKeyboard();

        this.bindPreviewControls();

        this.bindAppearanceAndConversionControls();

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
