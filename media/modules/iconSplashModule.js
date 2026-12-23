/**
 * The sizes the Windows .ico carries, matching WINDOWS_ICO_SIZES in the domain.
 * The writer tolerates a missing size; the panel still renders every one, so each
 * entry is the studio's own artwork at that size rather than a resample.
 */
const WINDOWS_ICON_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];


window.AirFlutterIconSplashModule = class AirFlutterIconSplashModule {

    /**
     * The scale each platform renders at when it follows All, relative to All's
     * own value. Desktop icons are drawn full-bleed with no mask or safe-zone
     * inset, so artwork tuned for Android's 72 dp circle reads small there and
     * their baseline is above the mobile 100%. macOS is the exception: its body
     * is already 824/1024 of the canvas, so 100% fills the squircle.
     */
    static get ICON_PLATFORM_BASELINE() {
        return { android: 100, ios: 100, macos: 100, windows: 115, web: 110 };
    }

    /**
     * The logo share of the window's short side each splash target renders at when
     * it follows All. Mobile keeps 45% because that is tuned to a phone screen; a
     * 480x320 desktop window needs more, and Linux's GTK writer boxes the logo at
     * a fixed 160 px, which is 50% of that window's short side.
     */
    static get SPLASH_PLATFORM_BASELINE() {
        return { android12: 45, legacyIos: 45, windows: 55, macos: 55, linux: 50 };
    }

    /** The mobile splash scale every other target is expressed against. */
    static get SPLASH_BASELINE_REFERENCE() {
        return 45;
    }

    /**
     * The Linux caveat, in one place: the support line and the review plan both
     * state it, so it cannot drift into "wired up" phrasing in one of them.
     */
    static get LINUX_ICON_NOTE() {
        return 'Linux icons are PNGs only and native mode only: flutter_launcher_icons has no Linux target, and Flutter Linux takes its icon from the .desktop file used at packaging time.';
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
            // iconStudioProjectInfo. Defaults to both mobile targets until the host
            // answers; every other platform stays off until it is confirmed.
            platformTargets: { android: true, ios: true, windows: false, macos: false, web: false, linux: false },
            platformFolders: { android: true, ios: true, windows: false, macos: false, web: false, linux: false },
            platformReasons: {},
            platformSummary: '',
            // Per-platform transform overrides. `all` mirrors the global
            // scale/offsetX/offsetY sliders; every platform starts linked so a
            // fresh project behaves exactly like the old single-transform UI.
            platformTransforms: {
                all: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                android: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                ios: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                macos: { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true },
                windows: { scale: 115, offsetX: 0, offsetY: 0, linkedToAll: true },
                web: { scale: 110, offsetX: 0, offsetY: 0, linkedToAll: true }
            },
            // Artwork each platform uses instead of the shared foreground. `null`
            // means the platform follows All's image; an entry is
            // `{ image, name, path }`, where `path` is the project file the pick
            // came from and is what survives a reload.
            platformArtwork: {
                android: null,
                ios: null,
                macos: null,
                windows: null,
                web: null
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
                legacyIos: { scale: 45, linked: true, cornerMode: 'original', cornerRadius: 16, cornerRadii: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 } },
                // Desktop targets: a small splash window needs a bigger logo than a
                // phone screen, so their baselines are larger than the mobile 45%.
                windows: { scale: 55, linked: true, cornerMode: 'original', cornerRadius: 14, cornerRadii: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14 } },
                macos: { scale: 55, linked: true, cornerMode: 'original', cornerRadius: 14, cornerRadii: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14 } },
                linux: { scale: 50, linked: true, cornerMode: 'original', cornerRadius: 14, cornerRadii: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14 } }
            },
            // Artwork each splash target uses instead of the shared splash artwork.
            splashPlatformArtwork: {
                android12: null,
                legacyIos: null,
                windows: null,
                macos: null,
                linux: null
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
                this.syncLinuxIconDirVisibility();
                this.syncIconModeNote();
                this.updateIconApplyAvailability();
                if (!document.getElementById('iconReviewPanel')?.hidden) this.openIconReview();
                this.iconStudioState.dirty = true;
            });
        });
        document.getElementById('deployAndroidCheckbox')?.addEventListener('change', () => this.updateIconApplyAvailability());
        document.getElementById('deployIosCheckbox')?.addEventListener('change', () => this.updateIconApplyAvailability());
        ['deployWindowsCheckbox', 'deployMacosCheckbox', 'deployWebCheckbox', 'deployLinuxCheckbox'].forEach(id => {
            document.getElementById(id)?.addEventListener('change', () => {
                this.syncLinuxIconDirVisibility();
                this.updateIconApplyAvailability();
                if (!document.getElementById('iconReviewPanel')?.hidden) this.openIconReview();
            });
        });
        document.getElementById('linuxIconDirInput')?.addEventListener('input', () => {
            if (!document.getElementById('iconReviewPanel')?.hidden) this.openIconReview();
        });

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
        this.syncIconModeNote();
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
        document.getElementById('previewDesktopSplashBtn')?.addEventListener('click', () => this.requestDesktopSplash('preview'));
        document.getElementById('applyDesktopSplashBtn')?.addEventListener('click', () => this.requestDesktopSplash('apply'));
        document.getElementById('revertDesktopSplashBtn')?.addEventListener('click', () => this.requestDesktopSplash('revert'));
        document.getElementById('closeDesktopSplashResultBtn')?.addEventListener('click', () => {
            const panel = document.getElementById('desktopSplashResult');
            if (panel) panel.hidden = true;
        });
        document.querySelectorAll('input[name="desktopSplashPart"]').forEach((input) => {
            input.addEventListener('change', () => {
                input.closest('.is-mode-card')?.classList.toggle('is-selected', input.checked);
                this.updateDesktopSplashAvailability();
            });
        });
        document.querySelectorAll('input[name="desktopSplashAppearance"]').forEach((input) => {
            input.addEventListener('change', () => this.renderDesktopSplashPreview());
        });
        // Per-platform artwork pickers, one row per tab. Bound at init: nesting
        // them inside the part-checkbox listener left every picker dead until a
        // desktop part was toggled.
        document.getElementById('iconPlatformArtworkFile')?.addEventListener('change', event => this.handlePlatformArtworkFile('icon', event));
        document.getElementById('iconPlatformArtworkSelect')?.addEventListener('change', event => this.handlePlatformArtworkProject('icon', event));
        document.getElementById('iconPlatformArtworkClear')?.addEventListener('click', () => this.clearPlatformArtwork(this.getActiveIconTransformPlatform()));
        document.getElementById('splashPlatformArtworkFile')?.addEventListener('change', event => this.handlePlatformArtworkFile('splash', event));
        document.getElementById('splashPlatformArtworkSelect')?.addEventListener('change', event => this.handlePlatformArtworkProject('splash', event));
        document.getElementById('splashPlatformArtworkClear')?.addEventListener('click', () => this.clearSplashPlatformArtwork(this.getActiveSplashTransformPlatform()));
        this.renderDesktopSplashPreview();
        this.updateDesktopSplashAvailability();
        document.querySelectorAll('input[name="splashDeploymentMode"]').forEach((input) => {
            input.addEventListener('change', () => {
                document.querySelectorAll('#splashModeGrid .is-mode-card').forEach((card) => {
                    card.classList.toggle('is-selected', card.querySelector('input')?.checked === true);
                });
                const note = document.getElementById('splashModeNote');
                if (note) {
                    note.textContent = this.getSplashDeploymentMode() === 'native'
                        ? 'Native mode writes the platform files directly: no flutter pub add and no dart run.'
                        : 'Package mode adds flutter_native_splash as a dev dependency and runs its generator.';
                }
            });
        });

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

    openIconConversion(role, details, image) {
        this.iconStudioState.conversion = {
            role,
            fileName: details.fileName,
            format: details.format,
            width: details.width,
            height: details.height,
            image,
            mode: 'fit',
            offsetX: 0,
            offsetY: 0,
            transparent: true,
            color: '#FFFFFF',
            busy: false
        };
        this.iconStudioState.conversionOpen = true;
        // The change event fires on a hidden <input type="file">, so the live
        // activeElement is not a usable return target (it can't take focus
        // back visibly). Resolve a visible control for the role being uploaded.
        this.iconStudioState.conversionReturnFocus = this.resolveIconConversionReturnFocus(role);
        this.resetIconConversionControls();
        const error = document.getElementById('iconConvertError');
        if (error) error.hidden = true;
        const backdrop = document.getElementById('iconConvertModal');
        if (backdrop) backdrop.hidden = false;
        this.renderIconConversion();
        const dialog = backdrop?.querySelector('.is-convert-dialog');
        if (dialog) dialog.dataset.busy = 'false';
        document.getElementById('confirmIconConvertBtn')?.focus();
    }

    // Visible control to hand focus back to after the conversion modal closes.
    // A hidden file input can't return focus, and <body> leaves the modal
    // controller to guess an anchor, so map each role to its on-screen control.
    resolveIconConversionReturnFocus(role) {
        const candidates = {
            foreground: ['iconDropZone'],
            ios: ['iosIconFileInput', 'iconDropZone'],
            background: ['iconBackgroundFileInput', 'iconDropZone'],
            monochrome: ['iconMonochromeFileInput', 'iconDropZone'],
            splash: ['splashFileInput', 'iconDropZone'],
            'splash-background': ['splashBackgroundFileInput', 'iconDropZone'],
            'splash-dark': ['splashDarkFileInput', 'iconDropZone'],
            'splash-background-dark': ['splashDarkBackgroundFileInput', 'iconDropZone']
        }[role] || ['iconDropZone'];
        const isFocusable = element => element
            && typeof element.focus === 'function'
            && element !== document.body
            && element !== document.documentElement
            && element.offsetParent !== null
            && !element.hidden;
        const active = document.activeElement;
        if (isFocusable(active)) return active;
        for (const id of candidates) {
            const element = document.getElementById(id);
            if (!element) continue;
            // The file input is hidden; prefer the label/drop zone that opens it.
            if (element.offsetParent === null) {
                const label = element.closest('label') || document.getElementById('iconDropZone');
                if (isFocusable(label)) return label;
                continue;
            }
            if (isFocusable(element)) return element;
        }
        return document.getElementById('iconDropZone') || null;
    }

    closeIconConversion() {
        const conversion = this.iconStudioState.conversion;
        if (conversion?.busy) return;
        const previousFocus = this.iconStudioState.conversionReturnFocus;
        this.iconStudioState.conversion = null;
        this.iconStudioState.conversionOpen = false;
        this.iconStudioState.conversionReturnFocus = null;
        const backdrop = document.getElementById('iconConvertModal');
        if (backdrop) backdrop.hidden = true;
        this.setIconConversionBusy(false);
        const error = document.getElementById('iconConvertError');
        if (error) error.hidden = true;
        if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
        else document.getElementById('iconDropZone')?.focus();
        this.setIconStatus('Conversion cancelled. The previous source was kept.');
    }

    resetIconConversionControls() {
        const conversion = this.iconStudioState.conversion;
        if (!conversion) return;
        document.querySelectorAll('input[name="iconConvertMode"]').forEach(input => {
            input.checked = (input.value === 'fit');
        });
        const offsets = { iconConvertOffsetXInput: 0, iconConvertOffsetYInput: 0 };
        Object.entries(offsets).forEach(([id, value]) => {
            const input = document.getElementById(id);
            if (input) input.value = String(value);
        });
        const transparent = document.getElementById('iconConvertTransparentCheckbox');
        if (transparent) transparent.checked = true;
        const colorInput = document.getElementById('iconConvertBgInput');
        if (colorInput) {
            colorInput.value = conversion.color;
            colorInput.disabled = true;
        }
        const sourceMeta = document.getElementById('iconConvertSourceMeta');
        if (sourceMeta) {
            sourceMeta.textContent = `${conversion.width}×${conversion.height} · ${conversion.format.toUpperCase()}`;
        }
        const subtitle = document.getElementById('iconConvertSubtitle');
        if (subtitle) {
            subtitle.textContent = `${conversion.fileName} will be converted to an exact 1024×1024 PNG.`;
        }
        const title = document.getElementById('iconConvertTitle');
        if (title) title.textContent = `Prepare ${this.iconRoleLabel(conversion.role)} image`;
    }

    iconRoleLabel(role) {
        return {
            foreground: 'app icon',
            ios: 'iOS artwork',
            background: 'adaptive background',
            monochrome: 'themed icon layer',
            splash: 'splash artwork'
        }[role] || 'source';
    }

    renderIconConversion() {
        const conversion = this.iconStudioState?.conversion;
        if (!conversion) return;
        const error = document.getElementById('iconConvertError');
        if (error && !conversion.busy) error.hidden = true;
        document.getElementById('iconConvertOffsetXOutput').textContent = `${conversion.offsetX}%`;
        document.getElementById('iconConvertOffsetYOutput').textContent = `${conversion.offsetY}%`;
        if (navigator.userAgent.toLowerCase().includes('jsdom')) return;

        this.drawIconConversionStage(document.getElementById('iconConvertSourceCanvas'), conversion.image, 'contain');
        const target = document.getElementById('iconConvertResultCanvas');
        if (target) {
            const context = target.getContext('2d');
            if (context) {
                context.clearRect(0, 0, target.width, target.height);
                context.drawImage(this.renderIconConversionCanvas(target.width), 0, 0);
            }
        }

        const warning = document.getElementById('iconConvertWarning');
        if (warning) {
            const message = this.getIconConversionWarning(conversion);
            warning.textContent = message || '';
            warning.hidden = !message;
            warning.dataset.level = 'warn';
        }
    }

    drawIconConversionStage(canvas, image, fit) {
        if (!canvas) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (!image) return;
        const scale = fit === 'contain'
            ? Math.min(canvas.width / image.width, canvas.height / image.height)
            : Math.max(canvas.width / image.width, canvas.height / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }

    getIconConversionWarning(conversion) {
        if (!conversion || !conversion.width || !conversion.height) return '';
        const factor = conversion.mode === 'cover'
            ? Math.max(1024 / conversion.width, 1024 / conversion.height)
            : Math.min(1024 / conversion.width, 1024 / conversion.height);
        const warnings = [];
        if (factor > 1.01) {
            warnings.push(`Upscaled ${factor.toFixed(1)}× — fine detail may look soft on high-density screens.`);
        }
        const ratio = Math.max(conversion.width, conversion.height) / Math.min(conversion.width, conversion.height);
        if (ratio >= 2.5) {
            warnings.push('Wide or tall source — expect visible padding or heavy cropping.');
        }
        return warnings.join(' ');
    }

    renderIconConversionCanvas(size) {
        const conversion = this.iconStudioState?.conversion;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        if (!conversion?.image) return canvas;
        if (navigator.userAgent.toLowerCase().includes('jsdom')) return canvas;
        const context = canvas.getContext('2d');
        if (!context) return canvas;
        if (!conversion.transparent) {
            context.fillStyle = conversion.color;
            context.fillRect(0, 0, size, size);
        }
        const image = conversion.image;
        const scale = conversion.mode === 'cover'
            ? Math.max(size / image.width, size / image.height)
            : Math.min(size / image.width, size / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        const x = (size - width) / 2 + (size * conversion.offsetX) / 100;
        const y = (size - height) / 2 + (size * conversion.offsetY) / 100;
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, x, y, width, height);
        return canvas;
    }

    setIconConversionBusy(busy) {
        const button = document.getElementById('confirmIconConvertBtn');
        if (button) {
            button.disabled = busy;
            button.innerHTML = busy
                ? '<span class="af-spinner af-spinner-sm"></span> Converting…'
                : 'Convert &amp; Continue';
        }
        const cancelButton = document.getElementById('cancelIconConvertBtn');
        if (cancelButton) cancelButton.disabled = busy;
        const closeButton = document.getElementById('closeIconConvertBtn');
        if (closeButton) closeButton.disabled = busy;
        const dialog = document.querySelector('#iconConvertModal .is-convert-dialog');
        if (dialog) dialog.dataset.busy = busy ? 'true' : 'false';
    }

    showIconConversionError(message) {
        const error = document.getElementById('iconConvertError');
        if (!error) return;
        error.textContent = message;
        error.hidden = false;
    }

    async confirmIconConversion() {
        const conversion = this.iconStudioState?.conversion;
        if (!conversion || conversion.busy) return;
        conversion.busy = true;
        this.setIconConversionBusy(true);
        const error = document.getElementById('iconConvertError');
        if (error) error.hidden = true;
        try {
            const dataUrl = this.renderIconConversionCanvas(1024).toDataURL('image/png');
            const validation = await this.requestIconAssetValidation(dataUrl);
            if (!validation.ok) throw new Error(validation.message || 'The converted PNG failed validation.');
            const image = await this.decodeIconImage(dataUrl);
            const label = `${conversion.fileName} → PNG 1024×1024`;
            const source = {
                fileName: conversion.fileName,
                displayName: label,
                dataUrl,
                image,
                analysis: this.analyzeIconPixels(image),
                convertedFrom: {
                    format: conversion.format,
                    width: conversion.width,
                    height: conversion.height,
                    mode: conversion.mode
                }
            };
            const role = conversion.role;
            conversion.busy = false;
            this.iconStudioState.conversion = null;
            this.iconStudioState.conversionOpen = false;
            const backdrop = document.getElementById('iconConvertModal');
            if (backdrop) backdrop.hidden = true;
            this.setIconConversionBusy(false);
            this.commitIconStudioSource(role, source);
            this.showToast(`Converted ${conversion.fileName} to PNG 1024×1024.`, 'success');
        } catch (failure) {
            conversion.busy = false;
            this.setIconConversionBusy(false);
            this.showIconConversionError(failure instanceof Error ? failure.message : String(failure));
        }
    }

    requestIconAssetValidation(dataUrl) {
        if (typeof this.sendMessage !== 'function') return Promise.resolve({ ok: true });
        const requestId = `icon-convert-${Date.now()}-${++this.iconStudioState.conversionRequestSequence}`;
        return new Promise(resolve => {
            let timer;
            const settle = result => {
                if (!this.iconStudioState.conversionRequests.has(requestId)) return;
                this.iconStudioState.conversionRequests.delete(requestId);
                clearTimeout(timer);
                resolve(result);
            };
            timer = setTimeout(() => settle({ ok: false, message: 'Host validation timed out. Try again.' }), 15000);
            this.iconStudioState.conversionRequests.set(requestId, settle);
            this.sendMessage('validateIconAsset', { requestId, base64Png: dataUrl });
        });
    }

    handleIconAssetValidated(message) {
        const settle = this.iconStudioState?.conversionRequests?.get(message.requestId);
        if (settle) settle({ ok: message.ok === true, message: message.message });
    }

    readIconFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = event => resolve(event.target.result);
            reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
            reader.readAsDataURL(file);
        });
    }

    decodeIconImage(dataUrl) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('The PNG could not be decoded.'));
            image.src = dataUrl;
        });
    }

    analyzeIconPixels(image) {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.clearRect(0, 0, size, size);
        context.drawImage(image, 0, 0, size, size);
        const pixels = context.getImageData(0, 0, size, size).data;
        let minX = size;
        let minY = size;
        let maxX = -1;
        let maxY = -1;
        let hasTransparency = false;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const alpha = pixels[(y * size + x) * 4 + 3];
                if (alpha < 250) hasTransparency = true;
                if (alpha > 12) {
                    minX = Math.min(minX, x);
                    minY = Math.min(minY, y);
                    maxX = Math.max(maxX, x);
                    maxY = Math.max(maxY, y);
                }
            }
        }
        const empty = maxX < 0;
        return {
            hasTransparency,
            bounds: empty
                ? { left: 0.5, top: 0.5, right: 0.5, bottom: 0.5 }
                : { left: minX / size, top: minY / size, right: (maxX + 1) / size, bottom: (maxY + 1) / size }
        };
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

    /**
     * The platforms the generation plan currently targets.
     *
     * Linux is forced off in package mode: `flutter_launcher_icons` has no Linux
     * target, so leaving it on would produce a silent no-op.
     */
    getIconDeploySelection() {
        const checked = id => document.getElementById(id)?.checked === true;
        return {
            android: checked('deployAndroidCheckbox'),
            ios: checked('deployIosCheckbox'),
            windows: checked('deployWindowsCheckbox'),
            macos: checked('deployMacosCheckbox'),
            web: checked('deployWebCheckbox'),
            linux: checked('deployLinuxCheckbox') && this.isIconNativeMode()
        };
    }

    /** Says which writer produces the platform files, mode by mode. */
    syncIconModeNote() {
        const note = document.getElementById('iconModeNote');
        if (!note) return;
        note.textContent = this.isIconNativeMode()
            ? 'Direct native assets writes every platform file itself: no package runs, and nothing is added to pubspec.'
            : 'flutter_launcher_icons writes the platform icons. The Windows .ico is still written by Air Flutter in both modes, so it keeps all ten sizes instead of the single size the package produces.';
    }

    isIconNativeMode() {
        return (document.querySelector('input[name="iconDeploymentMode"]:checked')?.value || 'native') === 'native';
    }

    /** The Linux folder field only means something while Linux is selected. */
    syncLinuxIconDirVisibility() {
        const row = document.getElementById('linuxIconDirRow');
        if (!row) return;
        row.hidden = document.getElementById('deployLinuxCheckbox')?.checked !== true || !this.isIconNativeMode();
    }

    updateIconApplyAvailability() {
        const valid = Boolean(this.iconStudioState?.foreground);
        const backgroundReady = this.iconStudioState?.backgroundMode !== 'image'
            || Boolean(this.iconStudioState?.backgroundImage);
        const selection = this.getIconDeploySelection();
        const anyPlatform = Object.keys(selection).some(platform => selection[platform]);
        // A variant appearance is only applied when it carries its own artwork, so
        // enabling apply for an empty Dark/Tinted slot would generate a stale icon.
        const variant = this.normalizeIconAppearance(this.iconStudioState?.activeAppearance);
        const variantReady = variant === 'default'
            || Boolean(this.iconStudioState?.appearanceSlots?.[variant]?.foreground);
        const button = document.getElementById('deployNativeIconsBtn');
        if (button) button.disabled = !valid || !variantReady || !backgroundReady || !anyPlatform || this.iconStudioState.applying;
    }

    /**
     * Applies the availability rules to every platform checkbox.
     *
     * A platform the project has no folder for is hidden and disabled; one whose
     * folder exists but whose target path is missing stays visible and disabled, so
     * the reason in the summary has something to point at. A platform that just
     * became available is selected; a platform whose availability did not change
     * keeps whatever the user chose.
     */
    syncPlatformCheckboxStates() {
        const targets = this.iconStudioState.platformTargets || {};
        const folders = this.iconStudioState.platformFolders || {};
        const previous = this.platformTargetsBeforeSync || {};
        const previouslyModeBlocked = this.platformModeBlocked || {};
        const modeBlockedNow = {};
        const nativeMode = this.isIconNativeMode();
        ['android', 'ios', 'windows', 'macos', 'web', 'linux'].forEach(platform => {
            const suffix = platform.charAt(0).toUpperCase() + platform.slice(1);
            const box = document.getElementById(`deploy${suffix}Checkbox`);
            const label = document.getElementById(`deploy${suffix}Label`);
            if (!box) return;
            const available = targets[platform] === true;
            // Linux has no package target at all.
            const modeBlocked = platform === 'linux' && !nativeMode;
            modeBlockedNow[platform] = modeBlocked;
            box.disabled = !available || modeBlocked;
            if (!available || modeBlocked) {
                box.checked = false;
            } else if (previous[platform] !== true || previouslyModeBlocked[platform] === true) {
                // Newly available, or unblocked by leaving package mode: the earlier
                // uncheck was the mode's doing, not the user's choice.
                box.checked = true;
            }
            if (label) label.hidden = folders[platform] !== true;
        });
        this.platformTargetsBeforeSync = { ...targets };
        this.platformModeBlocked = modeBlockedNow;
        this.syncLinuxIconDirVisibility();
    }

    /**
     * One plain sentence about this project: what the studio can generate for and
     * what it cannot, with the reason. Comes from the host's platform report so the
     * panel and the apply guard cannot describe the project differently.
     */
    buildPlatformSupportSummary(targets, folders, reasons) {
        const label = { android: 'Android', ios: 'iOS', windows: 'Windows', macos: 'macOS', web: 'Web', linux: 'Linux' };
        const platforms = ['android', 'ios', 'windows', 'macos', 'web', 'linux'];
        const available = platforms.filter(platform => targets[platform] === true);
        const unavailable = platforms.filter(platform => targets[platform] !== true);
        if (!available.length && !unavailable.length) return '';
        const parts = [];
        parts.push(available.length
            ? `This project can generate icons for ${available.map(platform => label[platform]).join(', ')}.`
            : 'The studio cannot generate icons for any platform in this project.');
        if (unavailable.length) {
            const detail = unavailable.map(platform => {
                const reason = reasons?.[platform]
                    || (folders[platform] === true
                        ? 'the folder is there but its icon path is missing'
                        : `there is no ${platform}/ folder`);
                return `${label[platform]} (${reason})`;
            });
            parts.push(`Not available: ${detail.join('; ')}.`);
        }
        if (targets.linux === true) {
            parts.push(AirFlutterIconSplashModule.LINUX_ICON_NOTE);
        }
        return parts.join(' ');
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
        this.syncIconTransformOverrideControls(platform);
        this.syncPlatformArtworkControls();
    }

    /**
     * Reflects the active platform's link state on the secondary controls: the
     * override badge and the "Sync with All" action only make sense on a
     * specific platform tab, never on the shared `all` tab.
     */
    syncIconTransformOverrideControls(platform = this.getActiveIconTransformPlatform()) {
        const key = this.normalizeIconTransformPlatform(platform);
        const isPlatform = key !== 'all';
        const overridden = this.isIconTransformOverridden(key);
        const badge = document.getElementById('iconTransformScopeBadge');
        if (badge) {
            badge.hidden = !isPlatform;
            badge.textContent = overridden ? 'Custom' : 'Linked to All';
            badge.classList.toggle('is-custom', overridden);
        }
        const syncBtn = document.getElementById('syncIconTransformBtn');
        if (syncBtn) {
            syncBtn.hidden = !isPlatform;
            syncBtn.disabled = !overridden;
        }
    }

    signalIconPreviewChange() {
        if (!this.iconStudioState?.foreground) return;
        const badge = document.getElementById('iconPreviewLiveBadge');
        if (badge) badge.hidden = false;
        if (this.iconStudioState.previewSignalSent) return;
        this.iconStudioState.previewSignalSent = true;
        const section = document.querySelector('.is-preview-section');
        if (section) {
            section.classList.remove('is-pulsing');
            section.classList.add('is-pulsing');
            if (typeof window.setTimeout === 'function') {
                window.setTimeout(() => section.classList.remove('is-pulsing'), 900);
            }
        }
        this.revealIconPreviewOnce();
    }

    prefersReducedMotion() {
        return typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)')?.matches === true;
    }

    isIconPreviewVisible() {
        const section = document.querySelector('.is-preview-section');
        if (!section || typeof section.getBoundingClientRect !== 'function') return true;
        const rect = section.getBoundingClientRect();
        const viewportHeight = window.innerHeight || 0;
        if (!rect || (!rect.height && !rect.width) || !viewportHeight) return true;
        return rect.top < viewportHeight && rect.bottom > 0;
    }

    revealIconPreviewOnce() {
        if (this.iconStudioState.previewRevealDone) return;
        if (this.prefersReducedMotion()) return;
        const active = document.activeElement;
        if (active && (active.tagName === 'TEXTAREA'
            || (active.tagName === 'INPUT' && active.type === 'text'))) return;
        if (this.isIconPreviewVisible()) {
            this.iconStudioState.previewRevealDone = true;
            return;
        }
        const target = document.getElementById('iconPreviewHeading');
        if (!target || typeof target.scrollIntoView !== 'function') return;
        this.iconStudioState.previewRevealDone = true;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    jumpToIconPreview() {
        const target = document.getElementById('iconPreviewHeading');
        if (!target || typeof target.scrollIntoView !== 'function') return;
        target.scrollIntoView({
            behavior: this.prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'center'
        });
    }

    // ---- Phase 3: direct manipulation on the crop inspection canvas ----

    bindIconInspectionInteraction() {
        const canvas = document.getElementById('iconInspectionCanvas');
        if (!canvas || typeof canvas.setPointerCapture !== 'function') return;
        const interaction = { pointers: new Map(), drag: null, pinch: null };
        this.iconInspectionInteraction = interaction;
        canvas.addEventListener('pointerdown', event => this.handleIconInspectionPointerDown(event, canvas, interaction));
        canvas.addEventListener('pointermove', event => this.handleIconInspectionPointerMove(event, canvas, interaction));
        canvas.addEventListener('pointerup', event => this.endIconInspectionPointer(event, canvas, interaction));
        canvas.addEventListener('pointercancel', event => this.endIconInspectionPointer(event, canvas, interaction));
        canvas.addEventListener('wheel', event => this.handleIconInspectionWheel(event, canvas), { passive: false });
        canvas.addEventListener('keydown', event => this.handleIconInspectionKeydown(event));
    }

    clampIconScale(value) {
        return Math.min(160, Math.max(40, Math.round(Number(value) || 0)));
    }

    clampIconOffset(value) {
        return Math.min(40, Math.max(-40, Math.round(Number(value) || 0)));
    }

    /** The canonical platform keys a transform can be stored under. */
    static get ICON_TRANSFORM_PLATFORMS() {
        return ['all', 'android', 'ios', 'macos', 'windows', 'web'];
    }

    /** Normalizes any label/tab id onto one of the transform platform keys. */
    normalizeIconTransformPlatform(platform) {
        const value = String(platform || 'all').toLowerCase();
        if (value === 'all' || value === 'default') return 'all';
        if (value === 'android' || value === 'adaptive') return 'android';
        return ['ios', 'macos', 'windows', 'web'].includes(value) ? value : 'all';
    }

    /**
     * Maps a launcher preview card's `data-launcher-platform` onto the transform
     * key it should read. `legacy` follows Android (it is the flattened Android
     * bitmap), and anything unknown falls back to the shared `all` transform.
     */
    platformForLauncherMask(element) {
        if (!element) return 'all';
        const label = element.dataset.launcherPlatform
            || (element.closest?.('.is-launcher-card')?.dataset.launcherPlatform);
        if (label === 'legacy') return 'android';
        return this.normalizeIconTransformPlatform(label);
    }

    /** The platform the transform sliders currently edit, following the active tab. */
    getActiveIconTransformPlatform() {
        const state = this.iconStudioState;
        if (!state) return 'all';
        return this.normalizeIconTransformPlatform(state.iconPreviewPlatform || 'all');
    }

    /**
     * The effective transform for a platform.
     *
     * A linked platform tracks `all` live; an unlinked one keeps its own values.
     * `all` always reads the global sliders so the shared transform stays the
     * single source of truth for linked platforms.
     */
    resolveIconTransform(platform) {
        const state = this.iconStudioState;
        // While a Dark/Tinted appearance is active it owns the transform: the
        // artwork and its scale/offset are the variant's, independent of Default.
        const active = state?.activeAppearance;
        const appearance = active && active !== 'default' ? state.appearanceSlots?.[active] : null;
        if (appearance) {
            return { scale: appearance.scale, offsetX: appearance.offsetX, offsetY: appearance.offsetY };
        }
        const key = this.normalizeIconTransformPlatform(
            platform === undefined ? this.getActiveIconTransformPlatform() : platform
        );
        const all = state?.platformTransforms?.all || { scale: state?.scale ?? 100, offsetX: state?.offsetX ?? 0, offsetY: state?.offsetY ?? 0 };
        if (key === 'all') {
            return { scale: all.scale, offsetX: all.offsetX, offsetY: all.offsetY };
        }
        const own = state?.platformTransforms?.[key];
        if (!own || own.linkedToAll !== false) {
            // A linked platform follows All's scale through its own class baseline,
            // so a full-bleed desktop icon is 115% of the shared value while the
            // mobile targets stay at it exactly. Offsets are shared as they are.
            const baseline = AirFlutterIconSplashModule.ICON_PLATFORM_BASELINE[key] ?? 100;
            return {
                scale: Math.round(all.scale * (baseline / 100)),
                offsetX: all.offsetX,
                offsetY: all.offsetY
            };
        }
        return { scale: own.scale, offsetX: own.offsetX, offsetY: own.offsetY };
    }

    /**
     * Writes a transform patch through the platform model.
     *
     * On `all` the global sliders move and every linked platform follows. On a
     * specific platform the platform becomes unlinked and only its own values
     * change, so a macOS tweak never disturbs iOS.
     */
    setIconTransform(patch, platform = this.getActiveIconTransformPlatform()) {
        const state = this.iconStudioState;
        if (!state) return;
        const clamp = (value, kind) => (kind === 'scale' ? this.clampIconScale(value) : this.clampIconOffset(value));
        // While a variant appearance is active every edit belongs to its slot, so
        // a Dark scale tweak is never written into the Default transform.
        const active = state.activeAppearance;
        const appearance = active && active !== 'default' ? state.appearanceSlots?.[active] : null;
        if (appearance) {
            if (typeof patch.scale === 'number') appearance.scale = clamp(patch.scale, 'scale');
            if (typeof patch.offsetX === 'number') appearance.offsetX = clamp(patch.offsetX, 'offset');
            if (typeof patch.offsetY === 'number') appearance.offsetY = clamp(patch.offsetY, 'offset');
            state.dirty = true;
            this.syncIconTransformControls();
            this.requestIconStudioRender();
            return;
        }
        const key = this.normalizeIconTransformPlatform(platform);
        const apply = (target, field, kind) => {
            if (typeof patch[field] !== 'number') return;
            target[field] = clamp(patch[field], kind);
        };

        if (key === 'all') {
            apply(state, 'scale', 'scale');
            apply(state, 'offsetX', 'offset');
            apply(state, 'offsetY', 'offset');
            const all = state.platformTransforms.all;
            all.scale = state.scale;
            all.offsetX = state.offsetX;
            all.offsetY = state.offsetY;
            all.linkedToAll = true;
        } else {
            const own = state.platformTransforms[key];
            // Unlinking must not make the artwork jump: seed the platform with the
            // transform it is actually showing, then apply the edit.
            if (own.linkedToAll !== false) {
                const current = this.resolveIconTransform(key);
                own.scale = current.scale;
                own.offsetX = current.offsetX;
                own.offsetY = current.offsetY;
            }
            apply(own, 'scale', 'scale');
            apply(own, 'offsetX', 'offset');
            apply(own, 'offsetY', 'offset');
            own.linkedToAll = false;
        }
        state.dirty = true;
        this.syncIconTransformControls();
        this.requestIconStudioRender();
    }

    /** Re-links a platform to `all` and copies the shared transform into it. */
    syncIconTransformWithAll(platform) {
        const state = this.iconStudioState;
        if (!state) return;
        const key = this.normalizeIconTransformPlatform(platform);
        if (key === 'all') return;
        const all = state.platformTransforms.all;
        const own = state.platformTransforms[key];
        own.scale = all.scale;
        own.offsetX = all.offsetX;
        own.offsetY = all.offsetY;
        own.linkedToAll = true;
        // Linking means following All, so it resets the artwork too: a platform
        // that keeps its own image would make the chain a half-truth.
        this.clearPlatformArtwork(key);
        state.dirty = true;
        this.syncIconTransformControls();
        this.requestIconStudioRender();
    }

    /* --- Per-platform artwork sources --------------------------------------- */

    /* --- Per-platform artwork UI -------------------------------------------- */

    /** The chip label next to each platform radio: the scale it renders at now. */
    syncPlatformScaleLabels() {
        if (!this.iconStudioState) return;
        document.querySelectorAll('[data-platform-scale]').forEach(node => {
            node.textContent = `${this.resolveIconTransform(node.dataset.platformScale).scale}%`;
        });
        document.querySelectorAll('[data-splash-scale]').forEach(node => {
            node.textContent = `${this.resolveSplashTransform(node.dataset.splashScale).scale}%`;
        });
    }

    /**
     * Paints one artwork row: the badge says whether the platform follows All or
     * carries its own image, the thumbnail shows the image it will actually draw,
     * and the clear button only appears when there is something to clear.
     */
    syncArtworkRow(prefix, platform, entry, fallbackName) {
        const row = document.getElementById(`${prefix}PlatformArtworkRow`);
        if (!row) return;
        const isPlatform = platform && platform !== 'all';
        row.hidden = !isPlatform;
        if (!isPlatform) return;
        const badge = document.getElementById(`${prefix}PlatformArtworkBadge`);
        if (badge) {
            badge.textContent = entry?.image ? 'Own image' : 'Using All';
            badge.classList.toggle('is-custom', Boolean(entry?.image));
        }
        const name = document.getElementById(`${prefix}PlatformArtworkName`);
        if (name) name.textContent = entry?.name || fallbackName || 'Follows All artwork';
        const clear = document.getElementById(`${prefix}PlatformArtworkClear`);
        if (clear) clear.hidden = !entry?.image;
        const thumb = document.getElementById(`${prefix}PlatformArtworkThumb`);
        if (thumb) {
            const context = thumb.getContext('2d');
            if (context) {
                context.clearRect(0, 0, thumb.width, thumb.height);
                // With no own image the row shows the artwork the platform really
                // draws: the app-icon foreground when the splash reuses it, or All's
                // image in the icon tab.
                const shown = entry?.image
                    || (prefix === 'splash'
                        ? this.splashSourceFor(platform)
                        : this.iconSourceFor(platform));
                if (shown) context.drawImage(shown, 0, 0, thumb.width, thumb.height);
            }
        }
    }

    /** Keeps both artwork rows and every chip label in step with the state. */
    syncPlatformArtworkControls() {
        if (!this.iconStudioState) return;
        const iconPlatform = this.getActiveIconTransformPlatform();
        this.syncArtworkRow(
            'icon',
            iconPlatform,
            this.iconStudioState.platformArtwork?.[iconPlatform] || null,
            'Using All artwork'
        );
        const splashTarget = this.getActiveSplashTransformPlatform();
        this.syncArtworkRow(
            'splash',
            splashTarget,
            this.iconStudioState.splashPlatformArtwork?.[splashTarget] || null,
            'Using All artwork'
        );
        this.syncPlatformScaleLabels();
    }

    /** Fills the "From project…" pickers with the images the project already has. */
    populateProjectImageSelects(images = []) {
        this.iconStudioState.projectImages = images;
        for (const id of ['iconPlatformArtworkSelect', 'splashPlatformArtworkSelect']) {
            const select = document.getElementById(id);
            if (!select) continue;
            const current = select.value;
            select.innerHTML = '<option value="">From project…</option>';
            for (const entry of images) {
                const option = document.createElement('option');
                option.value = entry.path;
                const size = entry.width && entry.height ? ` (${entry.width}×${entry.height})` : '';
                option.textContent = `${entry.path}${size}`;
                select.appendChild(option);
            }
            if (current) select.value = current;
        }
    }

    /**
     * Rebuilds per-platform artwork from what the project's sidecar stored.
     *
     * The handler resolves each stored path (studio copy or project file) to a data
     * URL, so a pick made in an earlier session comes back as the same image.
     */
    restorePlatformArtwork(entries, scope) {
        if (!entries || typeof entries !== 'object') return;
        const isSplash = scope === 'splash';
        for (const [target, entry] of Object.entries(entries)) {
            if (!entry?.dataUrl) continue;
            const existing = isSplash
                ? this.iconStudioState.splashPlatformArtwork?.[target]
                : this.iconStudioState.platformArtwork?.[target];
            if (existing?.image) continue;
            const image = new Image();
            image.onload = () => {
                const source = { image, name: entry.name || 'artwork.png', path: entry.path || null, dataUrl: entry.dataUrl };
                if (isSplash) this.setSplashPlatformArtwork(target, source);
                else this.setPlatformArtwork(target, source);
            };
            image.src = entry.dataUrl;
        }
    }

    /** Applies a picked source to whichever target the active tab is editing. */
    applyPlatformArtworkSource(scope, source) {
        if (scope === 'splash') this.setSplashPlatformArtwork(this.getActiveSplashTransformPlatform(), source);
        else this.setPlatformArtwork(this.getActiveIconTransformPlatform(), source);
    }

    async handlePlatformArtworkFile(scope, event) {
        const input = event?.target;
        const file = input?.files?.[0];
        if (!file) return;
        try {
            const dataUrl = await this.readIconFileAsDataUrl(file);
            const image = await this.decodeIconImage(dataUrl);
            this.applyPlatformArtworkSource(scope, { image, name: file.name, dataUrl });
        } catch (error) {
            this.setIconStatus(error instanceof Error ? error.message : String(error), 'error');
        } finally {
            if (input) input.value = '';
        }
    }

    async handlePlatformArtworkProject(scope, event) {
        const path = event?.target?.value;
        if (!path) return;
        const entry = (this.iconStudioState.projectImages || []).find(item => item.path === path);
        if (!entry?.dataUrl) {
            this.setIconStatus(`${path} could not be read, so the platform keeps the artwork it had.`, 'error');
            return;
        }
        try {
            const image = await this.decodeIconImage(entry.dataUrl);
            this.applyPlatformArtworkSource(scope, {
                image,
                name: path.split('/').pop(),
                dataUrl: entry.dataUrl,
                path
            });
        } catch (error) {
            this.setIconStatus(error instanceof Error ? error.message : String(error), 'error');
        }
    }

    /** The artwork payload the domain stores, keyed by platform or splash target. */
    collectPlatformArtworkPayload(scope) {
        const payload = {};
        const isSplash = scope === 'splash';
        const targets = isSplash
            ? AirFlutterIconSplashModule.SPLASH_ARTWORK_TARGETS
            : AirFlutterIconSplashModule.ICON_ARTWORK_PLATFORMS;
        const map = isSplash ? this.iconStudioState.splashPlatformArtwork : this.iconStudioState.platformArtwork;
        for (const target of targets) {
            const entry = map?.[target];
            if (!entry?.image) {
                payload[target] = { linked: true };
                continue;
            }
            if (entry.path) payload[target] = { projectPath: entry.path };
            else if (entry.dataUrl) payload[target] = { base64: entry.dataUrl.replace(/^data:image\/\w+;base64,/, '') };
        }
        return payload;
    }

    /** Per-target artwork + scale the desktop splash writer embeds. */
    collectDesktopPlatformLogos() {
        const logos = {};
        for (const target of ['windows', 'macos', 'linux']) {
            const entry = this.iconStudioState.splashPlatformArtwork?.[target];
            logos[target] = {
                ...(entry?.dataUrl ? { imageBase64: entry.dataUrl } : {}),
                scalePercent: this.resolveSplashTransform(target).scale
            };
        }
        return logos;
    }

    /** The platform keys that can carry their own icon artwork. */
    static get ICON_ARTWORK_PLATFORMS() {
        return ['android', 'ios', 'macos', 'windows', 'web'];
    }

    /**
     * The artwork a platform actually draws.
     *
     * A platform with its own image uses it whether or not it is linked; the
     * transform is resolved separately, so scale, offsets and corners always apply
     * to the image the platform really uses. With no own image it uses All's.
     */
    iconSourceFor(platform) {
        const key = this.normalizeIconTransformPlatform(platform);
        const own = this.iconStudioState?.platformArtwork?.[key];
        if (own?.image) return own.image;
        return this.iconStudioState?.foreground?.image || null;
    }

    /** True when a platform draws its own image instead of All's. */
    hasPlatformArtwork(platform) {
        const key = this.normalizeIconTransformPlatform(platform);
        return Boolean(this.iconStudioState?.platformArtwork?.[key]?.image);
    }

    /**
     * Gives one platform its own artwork, from an upload or a project file.
     * `path` is the project-relative source when the pick came from the project,
     * which is what the studio stores so the pick survives a reload.
     */
    setPlatformArtwork(platform, source) {
        const state = this.iconStudioState;
        const key = this.normalizeIconTransformPlatform(platform);
        if (!state || key === 'all' || !source?.image) return;
        state.platformArtwork = state.platformArtwork || {};
        state.platformArtwork[key] = {
            image: source.image,
            name: source.name || 'artwork.png',
            path: source.path || null,
            dataUrl: source.dataUrl || null
        };
        state.dirty = true;
        this.syncPlatformArtworkControls();
        this.requestIconStudioRender();
    }

    /** Drops a platform's own artwork so it follows All again. */
    clearPlatformArtwork(platform) {
        const state = this.iconStudioState;
        const key = this.normalizeIconTransformPlatform(platform);
        if (!state || key === 'all') return;
        if (state.platformArtwork?.[key]) {
            state.platformArtwork[key] = null;
            state.dirty = true;
            this.syncPlatformArtworkControls();
            this.requestIconStudioRender();
        }
    }

    /** True when a platform currently carries its own, un-linked transform. */
    isIconTransformOverridden(platform) {
        const key = this.normalizeIconTransformPlatform(platform);
        if (key === 'all') return false;
        return this.iconStudioState?.platformTransforms?.[key]?.linkedToAll === false;
    }

    /* --- iOS 18+ appearance variants (Default / Dark / Tinted) -------------- */

    /** The appearance keys that carry their own artwork. Default is the live fields. */
    static get ICON_APPEARANCES() {
        return ['default', 'dark', 'tinted'];
    }

    normalizeIconAppearance(value) {
        const key = String(value || 'default').toLowerCase();
        return AirFlutterIconSplashModule.ICON_APPEARANCES.includes(key) ? key : 'default';
    }

    /**
     * Saves the live editor fields back into the slot they came from, so an edit
     * made while an appearance is active is not lost when another is selected.
     * `default` has no slot: its fields are the base the other appearances copy.
     */
    stashActiveAppearance() {
        const state = this.iconStudioState;
        if (!state) return;
        const slot = state.appearanceSlots?.[state.activeAppearance];
        if (!slot) return;
        slot.foreground = state.foreground;
        slot.ios = state.ios;
    }

    /**
     * Switches the editor to an appearance. The live artwork and transform are
     * replaced by the slot's own, so every control and the preview follow the
     * active appearance. Android-only modes are unaffected: these slots drive
     * the iOS export only.
     */
    setActiveAppearance(value) {
        const state = this.iconStudioState;
        if (!state) return;
        const next = this.normalizeIconAppearance(value);
        if (next === state.activeAppearance) return;
        this.stashActiveAppearance();
        state.activeAppearance = next;
        const slot = state.appearanceSlots?.[next];
        if (slot) {
            state.foreground = slot.foreground;
            state.ios = slot.ios;
        }
        document.querySelectorAll('input[name="iconAppearance"]').forEach(input => {
            input.checked = input.value === next;
        });
        state.dirty = true;
        this.syncIconTransformControls();
        this.syncIconAppearanceControls();
        this.renderIconStudio();
    }

    /** Copies the Default artwork and transform into an appearance slot. */
    copyDefaultAppearanceTo(value) {
        const state = this.iconStudioState;
        const key = this.normalizeIconAppearance(value);
        if (!state || key === 'default') return;
        const slot = state.appearanceSlots[key];
        // Read the Default appearance's stored artwork, not the live fields (which
        // hold whichever appearance is active right now).
        const base = state.appearanceSlots.default;
        const transform = state.platformTransforms.all;
        slot.foreground = base?.foreground || null;
        slot.ios = base?.ios || null;
        slot.scale = transform.scale;
        slot.offsetX = transform.offsetX;
        slot.offsetY = transform.offsetY;
        state.dirty = true;
        this.syncIconTransformControls();
        this.syncIconAppearanceControls();
        this.renderIconStudio();
    }

    /** Clears the active appearance back to its empty starting state. */
    resetActiveAppearance() {
        const state = this.iconStudioState;
        if (!state) return;
        const key = state.activeAppearance;
        if (key === 'default') return;
        state.appearanceSlots[key] = { foreground: null, ios: null, scale: 100, offsetX: 0, offsetY: 0 };
        state.foreground = null;
        state.ios = null;
        state.dirty = true;
        this.syncIconTransformControls();
        this.syncIconAppearanceControls();
        this.renderIconStudio();
    }

    /** Clears every appearance variant, including Default's live artwork. */
    resetAllAppearances() {
        const state = this.iconStudioState;
        if (!state) return;
        state.appearanceSlots = {
            dark: { foreground: null, ios: null, scale: 100, offsetX: 0, offsetY: 0 },
            tinted: { foreground: null, ios: null, scale: 100, offsetX: 0, offsetY: 0 }
        };
        state.foreground = null;
        state.ios = null;
        state.backgroundImage = null;
        state.monochrome = null;
        document.getElementById('iconDropZone')?.classList.remove('is-valid', 'is-invalid');
        const clearIos = document.getElementById('clearIosIconBtn');
        if (clearIos) clearIos.hidden = true;
        const clearMono = document.getElementById('clearIconMonochromeBtn');
        if (clearMono) clearMono.hidden = true;
        this.setIconStudioControlsEnabled(false);
        state.dirty = true;
        this.syncIconTransformControls();
        this.syncIconAppearanceControls();
        this.renderIconStudio();
    }

    /** True when the active appearance is an iOS-only variant (Dark or Tinted). */
    isVariantAppearanceActive() {
        return this.normalizeIconAppearance(this.iconStudioState?.activeAppearance) !== 'default';
    }

    /**
     * The Dark/Tinted artwork and transforms to persist with a generated record.
     * Only appearances that actually carry artwork are included, so an untouched
     * variant never writes an empty slot into the sidecar.
     */
    collectAppearanceRecord() {
        const state = this.iconStudioState;
        // The active variant's live fields are the source of truth until stashed.
        this.stashActiveAppearance();
        const out = {};
        for (const key of ['dark', 'tinted']) {
            const slot = state?.appearanceSlots?.[key];
            if (!slot?.foreground?.dataUrl) continue;
            out[key] = {
                foregroundBase64: slot.foreground.dataUrl,
                scale: slot.scale ?? 100,
                offsetX: slot.offsetX ?? 0,
                offsetY: slot.offsetY ?? 0
            };
        }
        return Object.keys(out).length ? out : undefined;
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

    getIconInspectionSize(canvas) {
        const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
        return (rect && rect.width) || canvas.width || 320;
    }

    applyIconTransform(patch) {
        if (!this.iconStudioState) return;
        this.setIconTransform(patch);
    }

    requestIconStudioRender() {
        if (typeof window.requestAnimationFrame !== 'function') {
            this.renderIconStudio();
            return;
        }
        if (this.iconStudioRenderFrame != null) return;
        this.iconStudioRenderFrame = window.requestAnimationFrame(() => {
            this.iconStudioRenderFrame = null;
            this.renderIconStudio();
        });
    }

    flushIconStudioRender() {
        if (this.iconStudioRenderFrame != null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(this.iconStudioRenderFrame);
        }
        this.iconStudioRenderFrame = null;
        this.renderIconStudio();
    }

    resetIconInspectionInteraction() {
        const interaction = this.iconInspectionInteraction;
        if (!interaction) return;
        interaction.drag = null;
        interaction.pinch = null;
        interaction.pointers.clear();
        document.getElementById('iconInspectionCanvas')?.classList.remove('is-dragging', 'is-pinching');
    }

    handleIconInspectionPointerDown(event, canvas, interaction) {
        if (!this.iconStudioState?.foreground) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (typeof canvas.setPointerCapture === 'function') {
            try { canvas.setPointerCapture(event.pointerId); } catch { /* pointer already released */ }
        }
        interaction.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (interaction.pointers.size === 2) {
            const [first, second] = [...interaction.pointers.values()];
            interaction.drag = null;
            interaction.pinch = {
                distance: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
                scale: this.iconStudioState.scale
            };
            canvas.classList.remove('is-dragging');
            canvas.classList.add('is-pinching');
            event.preventDefault();
            return;
        }
        interaction.drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            offsetX: this.iconStudioState.offsetX,
            offsetY: this.iconStudioState.offsetY
        };
        canvas.classList.add('is-dragging');
        event.preventDefault();
    }

    handleIconInspectionPointerMove(event, canvas, interaction) {
        if (!this.iconStudioState?.foreground) return;
        if (!interaction.pointers.has(event.pointerId)) return;
        interaction.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (interaction.pinch) {
            const points = [...interaction.pointers.values()];
            if (points.length < 2) return;
            const distance = Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
            this.applyIconTransform({ scale: interaction.pinch.scale * distance / interaction.pinch.distance });
            event.preventDefault();
            return;
        }

        const drag = interaction.drag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const size = this.getIconInspectionSize(canvas);
        this.applyIconTransform({
            offsetX: drag.offsetX + (event.clientX - drag.startX) / size * 100,
            offsetY: drag.offsetY + (event.clientY - drag.startY) / size * 100
        });
        event.preventDefault();
    }

    endIconInspectionPointer(event, canvas, interaction) {
        interaction.pointers.delete(event.pointerId);
        if (interaction.pointers.size === 0) {
            interaction.drag = null;
            interaction.pinch = null;
            canvas.classList.remove('is-dragging', 'is-pinching');
        } else if (interaction.pointers.size === 1) {
            const [pointerId, position] = [...interaction.pointers.entries()][0];
            interaction.pinch = null;
            interaction.drag = {
                pointerId,
                startX: position.x,
                startY: position.y,
                offsetX: this.iconStudioState.offsetX,
                offsetY: this.iconStudioState.offsetY
            };
            canvas.classList.remove('is-pinching');
            canvas.classList.add('is-dragging');
        }
        if (typeof canvas.releasePointerCapture === 'function') {
            try { canvas.releasePointerCapture(event.pointerId); } catch { /* already released */ }
        }
        if (this.iconStudioState?.foreground) {
            this.flushIconStudioRender();
            this.signalIconPreviewChange();
        }
    }

    handleIconInspectionWheel(event, canvas) {
        if (!this.iconStudioState?.foreground) return;
        const zoomIntent = event.ctrlKey === true || event.metaKey === true || document.activeElement === canvas;
        if (!zoomIntent) return;
        event.preventDefault();
        this.applyIconTransform({
            scale: this.iconStudioState.scale + (event.deltaY < 0 ? 2 : -2)
        });
    }

    handleIconInspectionKeydown(event) {
        if (!this.iconStudioState?.foreground) return;
        const step = event.shiftKey ? 5 : 1;
        const base = this.resolveIconTransform();
        if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            this.applyIconTransform({ scale: base.scale + step });
            return;
        }
        if (event.key === '-' || event.key === '_') {
            event.preventDefault();
            this.applyIconTransform({ scale: base.scale - step });
            return;
        }
        const delta = {
            ArrowLeft: { offsetX: -step },
            ArrowRight: { offsetX: step },
            ArrowUp: { offsetY: -step },
            ArrowDown: { offsetY: step }
        }[event.key];
        if (!delta) return;
        event.preventDefault();
        this.applyIconTransform({
            offsetX: base.offsetX + (delta.offsetX || 0),
            offsetY: base.offsetY + (delta.offsetY || 0)
        });
    }

    fitIconToSafeZone() {
        const bounds = this.iconStudioState.foreground?.analysis.bounds;
        if (!bounds) return;
        this.resetIconInspectionInteraction();
        // A fixed 53% keeps the artwork comfortably inside the 66x66 dp safe zone
        // (53% of 108 dp is ~57 dp, just under the 66 dp budget), so launchers that
        // crop or animate the outer 18 dp still show the logo in full.
        const scale = 0.53;
        const centerX = (bounds.left + bounds.right) / 2;
        const centerY = (bounds.top + bounds.bottom) / 2;
        this.setIconTransform({
            scale: Math.round(scale * 100),
            offsetX: this.clampIconOffset((0.5 - centerX) * scale * 100),
            offsetY: this.clampIconOffset((0.5 - centerY) * scale * 100)
        });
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

    /** Wires every field in the "All splash options" panel: colour pairing + live count. */
    bindSplashOptions() {
        const panel = document.getElementById('splashOptionsPanel');
        if (!panel) return;
        this.splashTouched = this.splashTouched || new Set();
        panel.querySelectorAll('[data-splash-for]').forEach(text => {
            const key = text.dataset.splashFor;
            const picker = panel.querySelector(`input[type="color"][data-splash-key="${key}"]`);
            picker?.addEventListener('input', event => {
                this.splashTouched.add(key);
                text.value = event.target.value.toUpperCase();
                this.refreshSplashOptionsCount();
                this.redrawSplashPreviews();
            });
            text?.addEventListener('input', event => {
                this.splashTouched.add(key);
                const raw = event.target.value.trim();
                if (/^#[0-9a-f]{6}$/i.test(raw)) picker.value = raw;
                this.refreshSplashOptionsCount();
                this.redrawSplashPreviews();
            });
        });
        panel.querySelectorAll('[data-splash-key]').forEach(field => {
            const event = field.type === 'checkbox' || field.tagName === 'SELECT' ? 'change' : 'input';
            field.addEventListener(event, () => {
                // A colour picker emits #ffffff before the user chooses; only count it once touched.
                if (field.dataset.splashKind === 'color' && field.type === 'color') return;
                this.splashTouched.add(field.dataset.splashKey);
                this.refreshSplashOptionsCount();
                this.redrawSplashPreviews();
            });
        });
        this.refreshSplashOptionsCount();
    }

    /** Reads every panel field into a flutter_native_splash config object. Untouched or blank fields are omitted. */
    collectSplashConfig() {
        const panel = document.getElementById('splashOptionsPanel');
        const touched = this.splashTouched || new Set();
        const config = {};
        if (!panel) return config;
        const roots = [panel, document.getElementById('splashDarkControls')].filter(Boolean);
        roots.forEach(root => root.querySelectorAll('[data-splash-key]').forEach(field => {
            const key = field.dataset.splashKey;
            const kind = field.dataset.splashKind;
            let value;
            if (kind === 'bool') {
                // A checked box is meaningful; the default (unchecked) is omitted unless
                // the user explicitly toggled it on.
                if (!field.checked) return;
                value = true;
            } else {
                const raw = field.value.trim();
                if (raw === '') return; // omit blanks so pubspec stays minimal
                // Browsers default colour inputs to #000000/#ffffff; ignore an
                // untouched picker unless the user actually interacted with it.
                if (kind === 'color' && field.type === 'color' && !touched.has(key)) return;
                if (kind === 'number') {
                    const num = Number(raw);
                    if (!Number.isFinite(num)) return;
                    value = num;
                } else if (kind === 'list') {
                    const items = raw.split(/\r?\n|,/).map(item => item.trim()).filter(Boolean);
                    if (!items.length) return;
                    value = items;
                } else {
                    value = kind === 'color' ? raw.toUpperCase() : raw;
                }
            }
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        }));
        return this.mergePlatformSplashPaths(config);
    }

    /**
     * Injects the per-platform baked splash master paths into the config.
     *
     * The top-level `image` (and the explicit Android / iOS overrides) reference
     * the Legacy / iOS 1024 px master, while `android_12.image` references the
     * dedicated 1152 / 960 px Android 12+ master. A path the user pinned by hand
     * is respected.
     */
    mergePlatformSplashPaths(config = {}) {
        const touched = this.splashTouched || new Set();
        const assetDir = 'assets/air_flutter_icon';
        const assign = (key, value) => {
            if (value === undefined || value === null) return;
            if (touched.has(key)) return; // an explicit user override wins
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        };
        this.splashBakePaths = {
            legacyIos: `${assetDir}/splash_legacy_ios.png`,
            android12: `${assetDir}/splash_android12.png`
        };
        assign('image', this.splashBakePaths.legacyIos);
        assign('image_android', this.splashBakePaths.legacyIos);
        assign('image_ios', this.splashBakePaths.legacyIos);
        assign('android_12.image', this.splashBakePaths.android12);
        // Dark artwork: written only when the studio actually produced a dark
        // asset, so an untouched dark mode keeps flutter_native_splash's light
        // fallback instead of pinning a redundant path.
        if (this.iconStudioState?.splashDarkPath) assign('image_dark', this.iconStudioState.splashDarkPath);
        if (this.iconStudioState?.splashDarkBackgroundPath) assign('background_image_dark', this.iconStudioState.splashDarkBackgroundPath);
        return config;
    }

    refreshSplashOptionsCount() {
        const label = document.getElementById('splashOptionsCount');
        if (label) label.textContent = `${Object.keys(this.collectSplashConfig()).length} set`;
    }

    /**
     * Shows the package-only chrome (asset path row + every flutter_launcher_icons
     * option) only while "Flutter package" mode is selected, so direct-native users
     * never see settings that do not apply to them.
     */
    syncLauncherIconsVisibility() {
        const mode = document.querySelector('input[name="iconDeploymentMode"]:checked')?.value || 'native';
        const isPackages = mode === 'packages';
        const panel = document.getElementById('launcherIconsOptionsPanel');
        const pathRow = document.getElementById('launcherIconsAssetPathRow');
        const targetChoice = document.getElementById('iconConfigTargetChoice');
        if (panel) panel.hidden = !isPackages;
        if (pathRow) pathRow.hidden = !isPackages;
        if (targetChoice) targetChoice.hidden = !isPackages;
    }

    /** Selected destination for flutter_launcher_icons config in packages mode. */
    getIconConfigTarget() {
        return document.querySelector('input[name="iconConfigTarget"]:checked')?.value === 'file' ? 'file' : 'pubspec';
    }

    /** Selected destination for flutter_native_splash config. */
    getSplashConfigTarget() {
        return document.querySelector('input[name="splashConfigTarget"]:checked')?.value === 'file' ? 'file' : 'pubspec';
    }

    /** Human label for the config file the chosen target writes to. */
    configTargetLabel(target, packageName) {
        return target === 'file'
            ? `${packageName}.yaml (separate file)`
            : `${packageName} in pubspec.yaml`;
    }

    /** Mirrors the chosen splash config destination into the review checklist. */
    syncSplashConfigTargetNote() {
        const note = document.getElementById('splashReviewConfigNote');
        if (note) {
            note.textContent = `Configuration: ${this.configTargetLabel(this.getSplashConfigTarget(), 'flutter_native_splash')}`;
        }
    }

    /** Wires every field in the "All launcher icon options" panel: colour pairing + live count. */
    bindLauncherIconsOptions() {
        const panel = document.getElementById('launcherIconsOptionsPanel');
        if (!panel) return;
        this.liconTouched = this.liconTouched || new Set();
        panel.querySelectorAll('[data-licon-for]').forEach(text => {
            const key = text.dataset.liconFor;
            const picker = panel.querySelector(`input[type="color"][data-licon-key="${key}"]`);
            picker?.addEventListener('input', event => {
                this.liconTouched.add(key);
                text.value = event.target.value.toUpperCase();
                this.refreshLauncherIconsCount();
            });
            text?.addEventListener('input', event => {
                this.liconTouched.add(key);
                const raw = event.target.value.trim();
                if (/^#[0-9a-f]{6}$/i.test(raw)) picker.value = raw;
                this.refreshLauncherIconsCount();
            });
        });
        panel.querySelectorAll('[data-licon-key]').forEach(field => {
            const event = field.type === 'checkbox' ? 'change' : 'input';
            field.addEventListener(event, () => {
                if (field.dataset.liconKind === 'color' && field.type === 'color') return;
                this.liconTouched.add(field.dataset.liconKey);
                this.refreshLauncherIconsCount();
            });
        });
        this.refreshLauncherIconsCount();
    }

    /** Reads every panel field into a flutter_launcher_icons config object. Untouched or blank fields are omitted. */
    collectLauncherIconsConfig() {
        const panel = document.getElementById('launcherIconsOptionsPanel');
        const touched = this.liconTouched || new Set();
        // Paths the studio renders and writes itself. A value hydrated from an
        // existing project config that the user never edited this session is
        // omitted so the studio regenerates it consistently (fixes a stale
        // adaptive_icon_foreground diverging from image_path_android).
        const studioOwnedPaths = new Set([
            'image_path', 'image_path_android', 'image_path_ios',
            'adaptive_icon_foreground', 'adaptive_icon_background', 'adaptive_icon_monochrome'
        ]);
        const config = {};
        if (!panel) return config;
        panel.querySelectorAll('[data-licon-key]').forEach(field => {
            const key = field.dataset.liconKey;
            const kind = field.dataset.liconKind;
            let value;
            if (kind === 'bool') {
                // A checked box is meaningful; the default (unchecked) is omitted unless
                // the user explicitly toggled it on.
                if (!field.checked) return;
                value = true;
            } else {
                const raw = field.value.trim();
                if (raw === '') return; // omit blanks so pubspec stays minimal
                if (kind === 'color' && field.type === 'color' && !touched.has(key)) return;
                if (studioOwnedPaths.has(key) && !touched.has(key)) return;
                if (kind === 'number') {
                    const num = Number(raw);
                    if (!Number.isFinite(num)) return;
                    value = num;
                } else if (key === 'android' || key === 'ios') {
                    // The package accepts a boolean or a custom icon name.
                    if (raw === 'true' || raw === 'false') value = raw === 'true';
                    else value = raw;
                } else {
                    value = kind === 'color' ? raw.toUpperCase() : raw;
                }
            }
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        });
        return this.mergePlatformIconPaths(config);
    }

    /**
     * Injects the per-platform baked master paths into the launcher config.
     *
     * Each enabled platform's `icon_<platform>.png` carries its own baked
     * transform, so the YAML references one distinct PNG per platform. Paths the
     * user pinned by hand are respected (studio-owned default rule), and the
     * shared `image_path` is kept as the fallback for platforms without a
     * dedicated bake.
     */
    mergePlatformIconPaths(config = {}) {
        const touched = this.liconTouched || new Set();
        const assetDir = 'assets/air_flutter_icon';
        const platforms = this.collectPlatformBakedIcons();
        const assign = (key, value) => {
            if (value === undefined || value === null) return;
            if (touched.has(key)) return; // an explicit user override wins
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        };
        this.platformBakePaths = {};
        // The generation plan decides which platforms this run writes. A platform
        // the user did not select gets no paths injected at all, and its block is
        // switched off explicitly below, so the package cannot regenerate it.
        const selection = this.getIconDeploySelection();
        const targets = this.iconStudioState.platformTargets || {};
        if (platforms.android && selection.android) {
            const p = `${assetDir}/${platforms.android.filename}`;
            this.platformBakePaths.android = p;
            assign('adaptive_icon_foreground', p);
            assign('image_path_android', p);
        }
        if (platforms.ios && selection.ios) {
            const p = `${assetDir}/${platforms.ios.filename}`;
            this.platformBakePaths.ios = p;
            assign('image_path_ios', p);
        }
        // iOS 18+ appearance paths. The package reads these two keys directly, so
        // the baked dark/tinted masters are pointed at here.
        if (platforms.ios_dark && selection.ios) {
            const p = `${assetDir}/${platforms.ios_dark.filename}`;
            this.platformBakePaths.ios_dark = p;
            assign('image_path_ios_dark_transparent', p);
        }
        if (platforms.ios_tinted && selection.ios) {
            const p = `${assetDir}/${platforms.ios_tinted.filename}`;
            this.platformBakePaths.ios_tinted = p;
            assign('image_path_ios_tinted_grayscale', p);
        }
        if (platforms.macos) {
            const p = `${assetDir}/${platforms.macos.filename}`;
            this.platformBakePaths.macos = p;
            assign('macos.image_path', p);
        }
        if (platforms.windows) {
            const p = `${assetDir}/${platforms.windows.filename}`;
            this.platformBakePaths.windows = p;
            assign('windows.image_path', p);
        }
        if (platforms.web) {
            const p = `${assetDir}/${platforms.web.filename}`;
            this.platformBakePaths.web = p;
            assign('web.image_path', p);
        }
        // The generation-plan checkboxes own the platform blocks: a selected platform
        // is written with generate: true and the master the studio baked for it, and
        // an unselected one is switched off EXPLICITLY. Deleting the block is not
        // enough: a block hydrated from the project's own config would come back on
        // the next merge, and the package regenerates every enabled platform, which
        // is how a Windows-only run used to overwrite Android and web icons.
        ['windows', 'macos', 'web'].forEach(platform => {
            const existing = { ...(config[platform] || {}) };
            if (!selection[platform]) {
                // The generation plan is authoritative for a platform the project
                // actually has: drop the block so a hydrated config cannot ask the
                // package to regenerate it. The apply payload also switches every
                // unselected platform off explicitly before it is written.
                if (targets[platform] === true) delete config[platform];
                return;
            }
            const baked = this.platformBakePaths?.[platform];
            if (baked && !touched.has(`${platform}.image_path`)) existing.image_path = baked;
            if (platform === 'windows' && existing.icon_size === undefined) existing.icon_size = 256;
            if (platform === 'web' && existing.background_color === undefined) {
                existing.background_color = this.iconStudioState.backgroundColor;
            }
            config[platform] = { ...existing, generate: true };
        });
        return config;
    }

    /**
     * Forces the generation plan into the config that is actually written.
     *
     * `flutter_launcher_icons` regenerates every platform that is enabled, and a
     * project's own pubspec block usually enables Android (`android: true` is the
     * value the package's README ships). Writing a config that merely omits an
     * unselected platform therefore still overwrote that platform's icons. Every
     * unselected platform is switched off here explicitly, and the domain enforces
     * the same rule again before it writes the block.
     */
    applyDeploySelectionToConfig(config = {}) {
        const selection = this.getIconDeploySelection();
        const next = { ...config };
        if (selection.android) {
            if (next.android === undefined) next.android = true;
        } else {
            next.android = false;
            delete next.image_path_android;
        }
        if (selection.ios) {
            if (next.ios === undefined) next.ios = true;
        } else {
            next.ios = false;
            delete next.image_path_ios;
        }
        for (const platform of ['windows', 'macos', 'web']) {
            if (selection[platform]) {
                next[platform] = { ...(next[platform] || {}), generate: true };
            } else if (next[platform]) {
                next[platform] = { ...next[platform], generate: false };
            }
        }
        return next;
    }

    refreshLauncherIconsCount() {
        const label = document.getElementById('launcherIconsOptionsCount');
        if (label) label.textContent = `${Object.keys(this.collectLauncherIconsConfig()).length} set`;
    }

    /**
     * Project-relative paths of the live icon sources that came from the project
     * itself. Only these are offered to the host for reuse; a source that was just
     * uploaded (or a studio-rendered layer) has no project path and is regenerated.
     */
    collectIconReusePaths() {
        const state = this.iconStudioState || {};
        const paths = {};
        const foreground = state.foreground?.projectPath;
        const ios = state.ios?.projectPath;
        const background = state.backgroundImage?.projectPath;
        const monochrome = state.monochrome?.projectPath;
        if (foreground) {
            paths.androidLegacy = foreground;
            paths.androidForeground = foreground;
        }
        if (ios) paths.ios = ios;
        if (background) paths.androidBackground = background;
        if (monochrome) paths.androidMonochrome = monochrome;
        return paths;
    }

    /** Project-relative paths of the live splash sources that came from the project. */
    collectSplashReusePaths() {
        const state = this.iconStudioState || {};
        const paths = {};
        const artwork = state.splash?.projectPath
            || (state.splashUseAppIcon ? state.foreground?.projectPath : undefined);
        const background = state.splashBackgroundImage?.projectPath;
        if (artwork) paths.artwork = artwork;
        if (background) paths.background = background;
        return paths;
    }

    /**
     * Restores the "All launcher icon options" panel from a saved config object.
     *
     * `fromProject` marks configs hydrated from an existing flutter_launcher_icons
     * block or yaml rather than from a studio record. Those files are rewritten
     * wholesale by the studio each run, so their studio-owned image paths must not
     * be treated as user edits: doing so pinned a stale adaptive_icon_foreground
     * from a previous run and made it diverge from the freshly rendered master.
     * Values the user types in this session are still locked by the input handlers.
     */
    populateLauncherIconsOptions(config, fromProject = false) {
        const panel = document.getElementById('launcherIconsOptionsPanel');
        if (!panel) return;
        this.liconTouched = this.liconTouched || new Set();
        // Every path the studio renders and writes itself, keyed by config key.
        const studioOwnedPaths = new Set([
            'image_path', 'image_path_android', 'image_path_ios',
            'adaptive_icon_foreground', 'adaptive_icon_background', 'adaptive_icon_monochrome'
        ]);
        panel.querySelectorAll('[data-licon-key]').forEach(field => {
            const key = field.dataset.liconKey;
            const kind = field.dataset.liconKind;
            let value;
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                value = config?.[group]?.[leaf];
            } else {
                value = config?.[key];
            }
            const keepUntouched = fromProject && studioOwnedPaths.has(key);
            if (kind === 'bool') {
                field.checked = value === true;
                if (value === true && !keepUntouched) this.liconTouched.add(key);
            } else if (value === undefined || value === null) {
                field.value = '';
                if (keepUntouched) this.liconTouched.delete(key);
            } else {
                field.value = String(value);
                if (keepUntouched) this.liconTouched.delete(key);
                else this.liconTouched.add(key);
                if (kind === 'color') {
                    const text = panel.querySelector(`[data-licon-for="${key}"]`);
                    if (text && /^#[0-9a-f]{6}$/i.test(String(value))) text.value = String(value).toUpperCase();
                }
            }
        });
        this.refreshLauncherIconsCount();
    }

    /* --- Native splash preview ------------------------------------------- */

    /**
     * Paints one platform's splash composition.
     *
     * All geometry is solved by `computeSplashLayout`, so the draw calls only
     * place boxes that already respect the 360 × 780 dp reference viewport,
     * the system-bar insets and the Android 12 circle mask.
     *
     * The backing store follows the CSS box times `devicePixelRatio`, which
     * keeps artwork and guide hairlines sharp on HiDPI displays.
     */
    drawSplashPreview(canvas, kind) {
        const context = canvas.getContext('2d');
        if (!context) return;
        const ratio = Math.min(3, Math.max(1, Number(window.devicePixelRatio) || 1));
        const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
        const cssWidth = Math.max(1, Math.round(rect && rect.width ? rect.width : Number(canvas.getAttribute('width')) || 270));
        const cssHeight = Math.max(1, Math.round(rect && rect.height ? rect.height : (cssWidth * 780) / 360));
        const backingWidth = Math.max(1, Math.round(cssWidth * ratio));
        const backingHeight = Math.max(1, Math.round(cssHeight * ratio));
        if (canvas.width !== backingWidth) canvas.width = backingWidth;
        if (canvas.height !== backingHeight) canvas.height = backingHeight;
        // Assigning width/height resets the context, so the scale comes after it.
        if (typeof context.setTransform === 'function') context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, cssWidth, cssHeight);

        const config = this.getSplashPreviewConfig(kind);
        const source = this.getSplashSource();
        const assetPlatform = this.splashTransformPlatformForKey(kind);
        const artwork = source?.image ? this.getSplashPreviewAssetCanvas(source, assetPlatform) : null;
        const layout = this.computeSplashLayout({
            canvasWidth: cssWidth,
            canvasHeight: cssHeight,
            kind,
            fullscreen: config.fullscreen,
            iconBackgroundColor: config.iconBackgroundColor,
            artwork,
            branding: config.brandingSize,
            brandingPadding: config.brandingPadding,
            brandingMode: config.brandingMode
        });

        // 1. Background: a solid colour, or one cover image on legacy/iOS.
        //    Android 12+ has no background-image slot, so the colour only.
        context.fillStyle = config.backgroundColor;
        context.fillRect(0, 0, cssWidth, cssHeight);
        if (kind !== 'android12') this.drawSplashBackgroundImage(context, cssWidth, cssHeight);

        // 2. System bars. `fullscreen` removes them entirely.
        this.drawSplashSystemBars(context, layout, config.theme);

        // 3. Centre artwork. The circle fill and the mask share one
        //    save/clip/restore envelope so the clip never leaks into the
        //    branding layer or the guide overlay beneath it.
        context.save();
        if (layout.iconBackgroundCircle) {
            context.fillStyle = config.iconBackgroundColor;
            this.traceSplashCircle(context, layout.iconBackgroundCircle);
            context.fill();
        }
        if (layout.clipCircle) {
            this.traceSplashCircle(context, layout.clipCircle);
            context.clip();
        }
        if (artwork) {
            context.drawImage(artwork, layout.artwork.x, layout.artwork.y, layout.artwork.width, layout.artwork.height);
        } else {
            this.drawSplashPlaceholder(context, layout, config.theme);
        }
        context.restore();

        // 4. Branding sits outside the circle mask, pinned above the bottom.
        this.drawSplashBranding(context, layout, config.theme);

        // 5. Optional developer guide: what the mask actually keeps.
        if (this.iconStudioState.splashPreviewSafeZone !== false && layout.safeZoneCircle) {
            this.drawSplashSafeZoneGuide(context, layout, config);
        }
    }

    /** Traces (but does not fill or clip) one circle on the current path. */
    traceSplashCircle(context, circle) {
        context.beginPath();
        context.arc(circle.x, circle.y, Math.max(0.5, circle.radius), 0, Math.PI * 2);
        context.closePath();
    }

    /**
     * Pure geometry for one splash composition, all values in CSS pixels.
     *
     * Reference viewport: 360 × 780 dp (9:19.5). `scale = canvasWidth / 360`,
     * so nothing depends on a fixed container size.
     *
     * Android 12+ (flutter_native_splash):
     *   no icon background → 288 dp asset, 192 dp visible circle
     *   icon background     → 240 dp asset, 160 dp visible circle
     * Legacy Android / iOS: raster is authored at 4× (xxxhdpi), so the drawn
     *   size is `naturalSize / 4`, aspect preserved, centred, never clipped.
     */
    computeSplashLayout(options = {}) {
        const width = Math.max(1, Number(options.canvasWidth) || 270);
        const height = Math.max(1, Number(options.canvasHeight) || (width * 780) / 360);
        const kind = options.kind === 'android12'
            ? 'android12'
            : options.kind === 'iosSplash'
                ? 'iosSplash'
                : 'androidLegacy';
        const fullscreen = options.fullscreen !== false;
        const scale = width / 360;
        const dp = amount => amount * scale;

        const topBar = fullscreen ? 0 : dp(24);
        const bottomBar = fullscreen ? 0 : dp(48);
        const content = {
            x: 0,
            y: topBar,
            width,
            height: Math.max(0, height - topBar - bottomBar)
        };
        const centerX = width / 2;
        const centerY = content.y + content.height / 2;

        const iconBackground = typeof options.iconBackgroundColor === 'string'
            && /^#[0-9a-f]{6}$/i.test(options.iconBackgroundColor);

        let artwork;
        let clipCircle = null;
        let iconBackgroundCircle = null;
        let safeZoneCircle = null;
        if (kind === 'android12') {
            const assetDp = iconBackground ? 240 : 288;
            const clipDp = iconBackground ? 160 : 192;
            const size = dp(assetDp);
            artwork = {
                x: centerX - size / 2,
                y: centerY - size / 2,
                width: size,
                height: size
            };
            clipCircle = { x: centerX, y: centerY, radius: dp(clipDp) / 2 };
            safeZoneCircle = { x: centerX, y: centerY, radius: dp(clipDp) / 2 };
            iconBackgroundCircle = iconBackground
                ? { x: centerX, y: centerY, radius: dp(160) / 2 }
                : null;
        } else {
            const natural = this.normalizeSplashImageSize(options.artwork, { width: 1024, height: 1024 });
            let boxWidth = (natural.width / 4) * scale;
            let boxHeight = (natural.height / 4) * scale;
            // A legacy asset is drawn at its 4× density size; only an asset
            // larger than the visible content area is fitted down, and the
            // aspect ratio is preserved while doing it.
            const fit = Math.min(1, width / boxWidth, content.height / boxHeight);
            boxWidth *= fit;
            boxHeight *= fit;
            artwork = {
                x: centerX - boxWidth / 2,
                y: centerY - boxHeight / 2,
                width: boxWidth,
                height: boxHeight
            };
        }

        let branding = null;
        const brandingSource = this.normalizeSplashImageSize(options.branding);
        if (brandingSource) {
            let boxWidth;
            let boxHeight;
            if (kind === 'android12') {
                // Bounded by 200 × 80 dp, aspect preserved inside it.
                boxWidth = dp(200);
                boxHeight = (boxWidth * brandingSource.height) / brandingSource.width;
                if (boxHeight > dp(80)) {
                    boxHeight = dp(80);
                    boxWidth = (boxHeight * brandingSource.width) / brandingSource.height;
                }
            } else {
                boxWidth = (brandingSource.width / 4) * scale;
                boxHeight = (brandingSource.height / 4) * scale;
                if (boxWidth > width) {
                    boxHeight *= width / boxWidth;
                    boxWidth = width;
                }
            }
            const bottomEdge = fullscreen ? height : height - bottomBar;
            const padding = Math.max(0, Number(options.brandingPadding) || 0) * scale;
            const mode = options.brandingMode === 'bottomRight'
                ? 'bottomRight'
                : options.brandingMode === 'bottomLeft'
                    ? 'bottomLeft'
                    : 'bottom';
            const x = mode === 'bottomRight'
                ? width - boxWidth
                : mode === 'bottomLeft'
                    ? 0
                    : (width - boxWidth) / 2;
            branding = {
                x,
                y: Math.max(content.y, bottomEdge - padding - boxHeight),
                width: boxWidth,
                height: boxHeight
            };
        }

        return {
            width,
            height,
            scale,
            kind,
            fullscreen,
            bars: { top: topBar, bottom: bottomBar },
            content,
            center: { x: centerX, y: centerY },
            artwork,
            clipCircle,
            iconBackgroundCircle,
            safeZoneCircle,
            branding
        };
    }

    /** Natural pixel size of an image-like value, or `fallback` when unknown. */
    normalizeSplashImageSize(value, fallback = null) {
        const width = Number(value?.naturalWidth || value?.width);
        const height = Number(value?.naturalHeight || value?.height);
        if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
            return { width, height };
        }
        return fallback;
    }

    /**
     * Every value the preview needs, resolved from the studio state plus the
     * "All splash options" fields. Dark mode swaps colour / icon background /
     * branding for their `_dark` counterparts, and falls back to the light
     * value when a dark one is not configured (matching flutter_native_splash).
     */
    getSplashPreviewConfig(kind) {
        const theme = this.iconStudioState.splashPreviewTheme === 'dark' ? 'dark' : 'light';
        const color = key => {
            // Colour pickers default to #FFFFFF/#000000 before the user touches
            // them, so the paired text field (always mirrored by the handler) is
            // the only trustworthy source for a configured colour.
            const text = document.querySelector(`[data-splash-for="${key}"]`);
            const value = String(text?.value || '').trim();
            return /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
        };
        const value = key => {
            const field = document.querySelector(`[data-splash-key="${key}"]`);
            return field ? String(field.value || '').trim() : '';
        };
        const number = key => {
            const raw = value(key);
            if (raw === '') return null;
            const numeric = Number(raw);
            return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
        };

        const baseColor = String(this.iconStudioState.splashBackgroundColor || '#FFFFFF').toUpperCase();
        const darkColor = this.iconStudioState.splashDarkColor || color('color_dark');
        const windowColor = theme === 'dark'
            ? color('android_12.color_dark') || color('android_12.color')
            : color('android_12.color');
        const backgroundColor = kind === 'android12'
            ? windowColor || (theme === 'dark' ? darkColor : null) || baseColor
            : (theme === 'dark' ? darkColor : null) || baseColor;
        const iconBackgroundColor = theme === 'dark'
            ? color('android_12.icon_background_color_dark') || color('android_12.icon_background_color')
            : color('android_12.icon_background_color');

        const brandingKey = kind === 'android12' ? 'android_12.branding' : 'branding';
        const brandingPath = theme === 'dark'
            ? value(`${brandingKey}_dark`) || value(brandingKey)
            : value(brandingKey);
        const paddingKey = kind === 'iosSplash' ? 'branding_bottom_padding_ios' : 'branding_bottom_padding_android';
        const brandingPadding = number(kind === 'android12' ? 'branding_bottom_padding' : paddingKey)
            ?? number('branding_bottom_padding')
            ?? 24;

        return {
            theme,
            backgroundColor,
            iconBackgroundColor,
            brandingPath,
            // Only a path is available for branding until it is loaded, so the
            // documented 800 × 320 (2.5:1) asset bounds are assumed.
            brandingSize: brandingPath ? { width: 800, height: 320 } : null,
            brandingPadding,
            brandingMode: value('branding_mode') || 'bottom',
            fullscreen: document.getElementById('splashFullscreenCheckbox')?.checked !== false
        };
    }

    /**
     * The square PNG that would be shipped for a platform, cached per artwork,
     * platform and corner configuration so the three phone previews share one
     * render each.
     */
    getSplashPreviewAssetCanvas(source, platform = 'legacyIos') {
        if (!source?.image) return null;
        const transform = this.resolveSplashTransform(platform);
        const cornerKey = JSON.stringify([platform, transform.scale, transform.cornerMode, transform.cornerRadius, transform.cornerRadii]);
        const cached = this.splashPreviewAssetCache;
        if (cached && cached.image === source.image && cached.cornerKey === cornerKey) {
            return cached.canvas;
        }
        const canvas = this.bakeSplashAsset(this.splashAssetSize(platform), platform, transform);
        this.splashPreviewAssetCache = { image: source.image, cornerKey, canvas };
        return canvas;
    }

    /** Native square size of a platform's authored asset (px). */
    splashAssetSize(platform) {
        if (platform !== 'android12') return 1024;
        return this.getSplashPreviewConfig('android12').iconBackgroundColor ? 960 : 1152;
    }

    /**
     * Paints the legacy / iOS launch background image over the true viewport
     * aspect. `createSplashBackgroundCanvas` bakes a square (2560 × 2560) PNG,
     * so reusing it here would stretch the artwork to 9:19.5; the fit is
     * re-solved against the visible canvas instead.
     */
    drawSplashBackgroundImage(context, width, height) {
        const image = this.iconStudioState.splashBackgroundImage?.image;
        if (!image) return;
        const fit = this.iconStudioState.splashBackgroundFit || 'cover';
        const imageWidth = Number(image.width) || width;
        const imageHeight = Number(image.height) || height;
        if (fit === 'center') {
            context.save();
            context.beginPath();
            context.rect(0, 0, width, height);
            context.clip();
            context.drawImage(image, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);
            context.restore();
            return;
        }
        const factor = fit === 'contain'
            ? Math.min(width / imageWidth, height / imageHeight)
            : Math.max(width / imageWidth, height / imageHeight);
        const drawWidth = imageWidth * factor;
        const drawHeight = imageHeight * factor;
        context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    }

    /** Status bar (24 dp) and navigation bar (48 dp), only when windowed. */
    drawSplashSystemBars(context, layout, theme) {
        if (!layout.bars.top && !layout.bars.bottom) return;
        const fill = theme === 'dark' ? 'rgba(0, 0, 0, .45)' : 'rgba(0, 0, 0, .12)';
        const rule = theme === 'dark' ? 'rgba(255, 255, 255, .18)' : 'rgba(0, 0, 0, .22)';
        context.save();
        context.fillStyle = fill;
        context.strokeStyle = rule;
        context.lineWidth = 1;
        if (layout.bars.top > 0) {
            context.fillRect(0, 0, layout.width, layout.bars.top);
            context.beginPath();
            context.moveTo(0, Math.round(layout.bars.top) + 0.5);
            context.lineTo(layout.width, Math.round(layout.bars.top) + 0.5);
            context.stroke();
        }
        if (layout.bars.bottom > 0) {
            const top = layout.height - layout.bars.bottom;
            context.fillRect(0, top, layout.width, layout.bars.bottom);
            context.beginPath();
            context.moveTo(0, Math.round(top) + 0.5);
            context.lineTo(layout.width, Math.round(top) + 0.5);
            context.stroke();
        }
        context.restore();
    }

    /** Dashed stand-in when no artwork has been uploaded yet. */
    drawSplashPlaceholder(context, layout, theme) {
        const box = layout.artwork;
        const size = Math.min(box.width, box.height);
        const pad = Math.max(2, size * 0.08);
        context.save();
        context.setLineDash([Math.max(3, size * 0.04), Math.max(3, size * 0.03)]);
        context.lineWidth = Math.max(1, size * 0.012);
        context.strokeStyle = theme === 'dark' ? 'rgba(255, 255, 255, .55)' : 'rgba(0, 0, 0, .45)';
        context.fillStyle = theme === 'dark' ? 'rgba(255, 255, 255, .06)' : 'rgba(0, 0, 0, .05)';
        context.fillRect(box.x + pad, box.y + pad, Math.max(0, box.width - pad * 2), Math.max(0, box.height - pad * 2));
        context.strokeRect(box.x + pad, box.y + pad, Math.max(0, box.width - pad * 2), Math.max(0, box.height - pad * 2));
        context.setLineDash([]);
        const labelSize = Math.max(8, Math.min(12, box.width * 0.06));
        context.fillStyle = theme === 'dark' ? 'rgba(255, 255, 255, .7)' : 'rgba(0, 0, 0, .55)';
        context.font = `${labelSize}px "IBM Plex Mono", monospace`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('no artwork', box.x + box.width / 2, box.y + box.height / 2);
        context.restore();
    }

    /**
     * Branding is configured by path only, so the preview draws its exact
     * laid-out box (and uses a real bitmap when one is ever provided).
     */
    drawSplashBranding(context, layout, theme) {
        if (!layout.branding) return;
        const box = layout.branding;
        const image = this.iconStudioState.brandingImage?.image;
        context.save();
        if (image) {
            context.drawImage(image, box.x, box.y, box.width, box.height);
        } else {
            context.setLineDash([Math.max(3, box.height * 0.12), Math.max(3, box.height * 0.1)]);
            context.lineWidth = Math.max(1, box.height * 0.04);
            context.strokeStyle = theme === 'dark' ? 'rgba(255, 255, 255, .5)' : 'rgba(0, 0, 0, .4)';
            context.strokeRect(box.x + 0.5, box.y + 0.5, Math.max(0, box.width - 1), Math.max(0, box.height - 1));
            context.setLineDash([]);
            const labelSize = Math.max(7, Math.min(10, box.height * 0.42));
            context.fillStyle = theme === 'dark' ? 'rgba(255, 255, 255, .72)' : 'rgba(0, 0, 0, .55)';
            context.font = `${labelSize}px "IBM Plex Mono", monospace`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText('branding', box.x + box.width / 2, box.y + box.height / 2);
        }
        context.restore();
    }

    /** Dashed asset bounds + visible circle, labelled in dp. */
    drawSplashSafeZoneGuide(context, layout, config) {
        const circle = layout.safeZoneCircle;
        const stroke = config.theme === 'dark' ? 'rgba(255, 255, 255, .8)' : 'rgba(0, 0, 0, .6)';
        const dash = Math.max(3, circle.radius * 0.09);
        context.save();
        context.setLineDash([dash, dash * 0.7]);
        context.lineWidth = Math.max(1, circle.radius * 0.012);
        context.strokeStyle = stroke;
        this.traceSplashCircle(context, circle);
        context.stroke();
        // Asset bounds: how much artwork the circle removes.
        context.globalAlpha = 0.5;
        context.strokeRect(layout.artwork.x + 0.5, layout.artwork.y + 0.5, layout.artwork.width, layout.artwork.height);
        context.globalAlpha = 1;
        context.setLineDash([]);
        const clipDp = config.iconBackgroundColor ? 160 : 192;
        const labelSize = Math.max(8, Math.round(circle.radius * 0.16));
        const label = `${clipDp} dp`;
        const labelX = circle.x;
        const labelY = circle.y + circle.radius + labelSize + 2;
        context.font = `${labelSize}px "IBM Plex Mono", monospace`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        // A halo keeps the label readable over any background colour.
        context.lineWidth = Math.max(2, labelSize * 0.35);
        context.strokeStyle = config.theme === 'dark' ? 'rgba(0, 0, 0, .55)' : 'rgba(255, 255, 255, .85)';
        context.strokeText(label, labelX, labelY);
        context.fillStyle = stroke;
        context.fillText(label, labelX, labelY);
        context.restore();
    }

    /** Repaints the three splash previews without touching the icon canvases. */
    redrawSplashPreviews() {
        if (!this.iconStudioState) return;
        this.syncSplashPreviewVisibility();
        this.syncSplashPreviewTheme();
        this.updateSplashPreviewCaption();
        // The Desktop splash preview draws the active desktop target from the same
        // state these inputs move, so it belongs on this hook: without it the
        // canvas and its geometry line kept the old scale until some unrelated
        // path repainted them.
        this.renderDesktopSplashPreview();
        if (navigator.userAgent.toLowerCase().includes('jsdom')) return;
        document.querySelectorAll('canvas[data-splash-preview]').forEach(canvas => {
            this.drawSplashPreview(canvas, canvas.dataset.splashPreview);
        });
    }

    /** Platform toggle: `all`, `android12`, or legacy Android + iOS. */
    syncSplashPreviewVisibility() {
        const platform = this.iconStudioState.splashPreviewPlatform || 'all';
        const container = document.querySelector('.is-splash-previews');
        let visible = 0;
        document.querySelectorAll('.is-splash-preview-card').forEach(card => {
            const kind = card.querySelector('canvas[data-splash-preview]')?.dataset.splashPreview;
            const show = platform === 'all'
                || (platform === 'android12' ? kind === 'android12' : kind !== 'android12');
            card.hidden = !show;
            if (show) visible += 1;
        });
        if (container) container.dataset.splashPreviewVisible = String(visible);
    }

    /** Mirrors the Light/Dark preview toggle onto the device frames. */
    syncSplashPreviewTheme() {
        const dark = this.iconStudioState.splashPreviewTheme === 'dark';
        document.querySelectorAll('.is-splash-preview-card').forEach(card => {
            card.querySelector('.is-phone-preview')?.classList.toggle('is-splash-preview-dark', dark);
        });
        this.syncSplashDarkBlockVisibility();
    }

    /**
     * Shows the dark editing block only while the Dark preview theme is active,
     * so Light and Dark never compete for the same controls.
     */
    syncSplashDarkBlockVisibility() {
        const dark = this.iconStudioState?.splashPreviewTheme === 'dark';
        const block = document.getElementById('splashDarkControls');
        if (block) block.hidden = !dark;
        if (dark) this.syncSplashDarkControls();
    }

    /** States the dp math currently on screen, so the preview is self-explaining. */
    updateSplashPreviewCaption() {
        const caption = document.getElementById('splashPreviewCaption');
        if (!caption) return;
        const config = this.getSplashPreviewConfig('android12');
        const assetDp = config.iconBackgroundColor ? 240 : 288;
        const clipDp = config.iconBackgroundColor ? 160 : 192;
        const bars = config.fullscreen ? 'fullscreen · no system bars' : 'status 24 dp + nav 48 dp';
        caption.textContent = `360 × 780 dp · Android 12+ asset ${assetDp} dp, safe circle ${clipDp} dp · ${bars}`;
    }

    /** Wires the preview toolbar (platform, theme, guide) and the fullscreen flag. */
    bindSplashPreviewControls() {
        document.querySelectorAll('input[name="splashPreviewTheme"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.iconStudioState.splashPreviewTheme = event.target.value === 'dark' ? 'dark' : 'light';
                this.syncSplashDarkBlockVisibility();
                this.redrawSplashPreviews();
            });
        });
        document.querySelectorAll('input[name="splashPreviewPlatform"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.iconStudioState.splashPreviewPlatform = event.target.value || 'all';
                // The sliders and corner controls now edit the newly active platform.
                this.syncSplashTransformControls();
                this.syncSplashCornerControls();
                this.updateSplashScaleWarning();
                this.redrawSplashPreviews();
            });
        });
        document.getElementById('showSplashSafeZoneCheckbox')?.addEventListener('change', event => {
            this.iconStudioState.splashPreviewSafeZone = event.target.checked;
            this.redrawSplashPreviews();
        });
        document.getElementById('splashFullscreenCheckbox')?.addEventListener('change', () => {
            this.iconStudioState.dirty = true;
            this.redrawSplashPreviews();
        });
        // The backing store follows the CSS box, so a panel resize needs a
        // repaint or the device screen would stay at the old pixel density.
        let resizeFrame = null;
        const repaint = () => {
            if (typeof window.requestAnimationFrame !== 'function') {
                this.redrawSplashPreviews();
                return;
            }
            if (resizeFrame !== null) return;
            resizeFrame = window.requestAnimationFrame(() => {
                resizeFrame = null;
                this.redrawSplashPreviews();
            });
        };
        window.addEventListener('resize', repaint);
        this.syncSplashPreviewTheme();
        this.syncSplashPreviewVisibility();
        this.updateSplashPreviewCaption();
    }

    /**
     * Wires the dark-mode splash controls: uploads, colour, artwork scale and
     * corners. Every control marks its value as touched so an untouched field
     * stays omitted from pubspec.yaml and keeps inheriting from Light.
     */
    bindSplashDarkControls() {
        const darkFile = document.getElementById('splashDarkFileInput');
        darkFile?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'splash-dark'));
        const darkBackgroundFile = document.getElementById('splashDarkBackgroundFileInput');
        darkBackgroundFile?.addEventListener('change', event => this.handleIconStudioInputChange(event, 'splash-background-dark'));

        document.getElementById('clearSplashDarkArtworkBtn')?.addEventListener('click', () => {
            this.iconStudioState.splashDark = null;
            this.iconStudioState.splashDarkPath = null;
            if (darkFile) darkFile.value = '';
            const clear = document.getElementById('clearSplashDarkArtworkBtn');
            if (clear) clear.hidden = true;
            this.syncSplashDarkPathFields();
            this.splashPreviewAssetCache = null;
            this.renderIconStudio();
        });
        document.getElementById('clearSplashDarkBackgroundBtn')?.addEventListener('click', () => {
            this.iconStudioState.splashDarkBackgroundImage = null;
            this.iconStudioState.splashDarkBackgroundPath = null;
            if (darkBackgroundFile) darkBackgroundFile.value = '';
            const clear = document.getElementById('clearSplashDarkBackgroundBtn');
            if (clear) clear.hidden = true;
            this.syncSplashDarkPathFields();
            this.renderIconStudio();
        });

        const darkColorInput = document.getElementById('splashBgColorDarkInput');
        const darkColorText = document.getElementById('splashBgColorDarkText');
        const syncDarkColor = raw => {
            const value = String(raw || '').trim().toUpperCase();
            if (!/^#[0-9A-F]{6}$/.test(value)) return false;
            this.iconStudioState.splashDarkColor = value;
            this.iconStudioState.splashDarkTouched.add('color_dark');
            this.markSplashDarkTouched();
            if (darkColorInput) darkColorInput.value = value;
            if (darkColorText) darkColorText.value = value;
            this.redrawSplashPreviews();
            return true;
        };
        darkColorInput?.addEventListener('input', event => syncDarkColor(event.target.value));
        darkColorText?.addEventListener('input', event => syncDarkColor(event.target.value));

        document.getElementById('splashDarkScaleInput')?.addEventListener('input', event => {
            this.setSplashDarkTransform({ scale: Number(event.target.value) });
        });
        document.querySelectorAll('input[name="splashDarkCornerMode"]').forEach(input => {
            input.addEventListener('change', event => {
                if (!event.target.checked) return;
                this.setSplashDarkTransform({ cornerMode: event.target.value });
            });
        });
        document.getElementById('splashDarkUniformRadiusInput')?.addEventListener('input', event => {
            this.setSplashDarkTransform({ cornerRadius: Number(event.target.value) });
        });
        const darkRadiusFields = {
            splashDarkCornerTopLeftInput: 'topLeft',
            splashDarkCornerTopRightInput: 'topRight',
            splashDarkCornerBottomRightInput: 'bottomRight',
            splashDarkCornerBottomLeftInput: 'bottomLeft'
        };
        Object.entries(darkRadiusFields).forEach(([id, corner]) => {
            document.getElementById(id)?.addEventListener('input', event => {
                const radii = { ...(this.iconStudioState.splashDarkCornerRadii || {}) };
                radii[corner] = Number(event.target.value);
                this.setSplashDarkTransform({ cornerRadii: radii });
            });
        });

        document.getElementById('resetSplashDarkBtn')?.addEventListener('click', () => this.resetSplashDark());
        this.syncSplashDarkControls();
    }

    /** Marks the dark panel as carrying at least one override. */
    markSplashDarkTouched() {
        const hint = document.getElementById('splashDarkInheritHint');
        if (hint) hint.textContent = 'Dark mode overrides are active; unset values still inherit from Light.';
    }

    /** Mirrors the hidden path fields onto the generated dark asset paths. */
    syncSplashDarkPathFields() {
        const artwork = document.getElementById('splashDarkPathInput');
        if (artwork) artwork.value = this.iconStudioState.splashDarkPath || '';
        const background = document.getElementById('splashDarkBackgroundPathInput');
        if (background) background.value = this.iconStudioState.splashDarkBackgroundPath || '';
    }

    /** Resolves the dark transform, falling back to the light transform when untouched. */
    resolveSplashDarkTransform() {
        const state = this.iconStudioState;
        if (!this.splashDarkHasOverrides()) {
            // Read the light flat fields directly (not via resolveSplashTransform,
            // which would recurse because the dark theme redirects `all` here).
            return {
                scale: state?.splashScale ?? 45,
                cornerMode: state?.splashCornerMode || 'original',
                cornerRadius: state?.splashUniformRadius ?? 16,
                cornerRadii: { ...(state?.splashCornerRadii || {}) }
            };
        }
        return {
            scale: this.clampSplashScale(state.splashDarkScale ?? 45),
            cornerMode: state.splashDarkCornerMode || 'original',
            cornerRadius: this.clampSplashCornerRadius(state.splashDarkUniformRadius ?? 16),
            cornerRadii: { ...(state.splashDarkCornerRadii || {}) }
        };
    }

    /** True when any dark-specific value is set (colour, image, or transform). */
    splashDarkHasOverrides() {
        const state = this.iconStudioState;
        return Boolean(state?.splashDark || state?.splashDarkBackgroundImage || state?.splashDarkColor)
            || state?.splashDarkTouched?.has('transform') === true;
    }

    /** Writes a dark transform patch and marks the transform as overridden. */
    setSplashDarkTransform(patch = {}) {
        const state = this.iconStudioState;
        if (!state) return;
        if (typeof patch.scale === 'number') {
            const numeric = Number(patch.scale);
            state.splashDarkScale = Math.min(100, Math.max(20, Number.isFinite(numeric) ? Math.round(numeric) : state.splashDarkScale));
        }
        if (typeof patch.cornerMode === 'string') state.splashDarkCornerMode = patch.cornerMode;
        if (typeof patch.cornerRadius === 'number') state.splashDarkUniformRadius = this.clampSplashCornerRadius(patch.cornerRadius);
        if (patch.cornerRadii) {
            state.splashDarkCornerRadii = {
                topLeft: this.clampSplashCornerRadius(patch.cornerRadii.topLeft),
                topRight: this.clampSplashCornerRadius(patch.cornerRadii.topRight),
                bottomRight: this.clampSplashCornerRadius(patch.cornerRadii.bottomRight),
                bottomLeft: this.clampSplashCornerRadius(patch.cornerRadii.bottomLeft)
            };
        }
        state.splashDarkTouched.add('transform');
        state.dirty = true;
        this.splashPreviewAssetCache = null;
        this.markSplashDarkTouched();
        this.syncSplashDarkControls();
        this.renderIconStudio();
    }

    /** Clears every dark override so the splash falls back to Light entirely. */
    resetSplashDark() {
        const state = this.iconStudioState;
        if (!state) return;
        state.splashDark = null;
        state.splashDarkBackgroundImage = null;
        state.splashDarkColor = null;
        state.splashDarkPath = null;
        state.splashDarkBackgroundPath = null;
        state.splashDarkScale = 45;
        state.splashDarkCornerMode = 'original';
        state.splashDarkUniformRadius = 16;
        state.splashDarkCornerRadii = { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 };
        state.splashDarkTouched = new Set();
        const colorInput = document.getElementById('splashBgColorDarkInput');
        if (colorInput) colorInput.value = '#000000';
        const colorText = document.getElementById('splashBgColorDarkText');
        if (colorText) colorText.value = '';
        const artworkInput = document.getElementById('splashDarkFileInput');
        if (artworkInput) artworkInput.value = '';
        const backgroundInput = document.getElementById('splashDarkBackgroundFileInput');
        if (backgroundInput) backgroundInput.value = '';
        const clearArtwork = document.getElementById('clearSplashDarkArtworkBtn');
        if (clearArtwork) clearArtwork.hidden = true;
        const clearBackground = document.getElementById('clearSplashDarkBackgroundBtn');
        if (clearBackground) clearBackground.hidden = true;
        const hint = document.getElementById('splashDarkInheritHint');
        if (hint) hint.textContent = 'Everything here inherits from Light until you change it.';
        this.syncSplashDarkPathFields();
        state.dirty = true;
        this.splashPreviewAssetCache = null;
        this.syncSplashDarkControls();
        this.renderIconStudio();
    }

    /** Pushes the resolved dark transform and colour onto the dark controls. */
    syncSplashDarkControls() {
        if (!this.iconStudioState) return;
        const transform = this.resolveSplashDarkTransform();
        const scaleInput = document.getElementById('splashDarkScaleInput');
        if (scaleInput && document.activeElement !== scaleInput) scaleInput.value = String(transform.scale);
        const scaleOutput = document.getElementById('splashDarkScaleOutput');
        if (scaleOutput) scaleOutput.textContent = `${transform.scale}%`;

        const uniformInput = document.getElementById('splashDarkUniformRadiusInput');
        if (uniformInput && document.activeElement !== uniformInput) uniformInput.value = String(transform.cornerRadius);
        const uniformOutput = document.getElementById('splashDarkUniformRadiusOutput');
        if (uniformOutput) uniformOutput.textContent = `${transform.cornerRadius}%`;

        const mode = document.querySelector(`input[name="splashDarkCornerMode"][value="${transform.cornerMode}"]`);
        if (mode && !mode.checked) mode.checked = true;
        const radii = transform.cornerRadii || {};
        const setRadiusField = (id, value) => {
            const field = document.getElementById(id);
            if (field && document.activeElement !== field) field.value = String(value ?? 0);
        };
        setRadiusField('splashDarkCornerTopLeftInput', radii.topLeft);
        setRadiusField('splashDarkCornerTopRightInput', radii.topRight);
        setRadiusField('splashDarkCornerBottomRightInput', radii.bottomRight);
        setRadiusField('splashDarkCornerBottomLeftInput', radii.bottomLeft);
        // The light corner panels are driven by syncSplashCornerControls; the
        // dark ones use the same mode values but their own element ids.
        const darkUniform = document.getElementById('splashDarkUniformCornerControls');
        const darkCustom = document.getElementById('splashDarkCustomCornerControls');
        if (darkUniform) darkUniform.hidden = transform.cornerMode !== 'uniform';
        if (darkCustom) darkCustom.hidden = transform.cornerMode !== 'custom';
    }

    /**
     * Bakes one platform's square splash asset with an explicit transform.
     *
     * This is the exported twin of the live phone preview: it uses the same
     * `fitSplashArtworkBox` + `clipSplashArtwork` math, so the baked PNG and the
     * on-screen mockup are 1:1 by construction. `size` is the asset's native
     * square (`1152` for Android 12+, `1024` for Legacy / iOS).
     */
    bakeSplashAsset(size, platform, transform, sourceOverride) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        const source = sourceOverride || this.getSplashSource();
        if (!context || !source?.image) return canvas;
        const t = transform || this.resolveSplashTransform(platform);
        // `scale` is a percentage of the platform's visible window, so the drawn
        // size is derived through the shared helper rather than against the raw
        // asset frame. This is what keeps the preview and the PNG 1:1.
        const kind = platform === 'legacyIos' ? 'legacyIos' : 'android12';
        const drawSize = this.splashDrawSize(size, t.scale, kind);
        const box = this.fitSplashArtworkBox(source.image, drawSize);
        const x = (size - box.width) / 2;
        const y = (size - box.height) / 2;
        context.save();
        this.clipSplashArtwork(context, x, y, box.width, box.height, t);
        context.drawImage(source.image, x, y, box.width, box.height);
        context.restore();
        return canvas;
    }

    /**
     * The per-platform baked splash masters.
     *
     * Android 12+ masks the icon into a 192 dp circle inside a 288 dp frame
     * (160 dp inside 240 dp when `icon_background_color` is set), so its asset is
     * authored square at that dp size × 4 (1152 or 960 px). Legacy Android / iOS
     * render an unclipped 4× raster, so theirs is a 1024 px square.
     */
    collectSplashBakedAssets() {
        const state = this.iconStudioState;
        // Light masters must never pick up the dark theme redirect, so they read
        // the light source / transform directly instead of through the
        // theme-aware helpers. The light transform stays per-platform.
        const lightSource = state.splashUseAppIcon ? state.foreground : state.splash;
        if (!lightSource?.image) return {};
        const lightTransform = platform => this.resolveSplashTransformForTheme(platform, 'light');
        // A target with its own artwork bakes from that image, so the exported
        // master matches the preview instead of quietly falling back to the shared
        // splash artwork.
        const sourceFor = platform => {
            const own = state.splashPlatformArtwork?.[platform];
            return own?.image ? own : lightSource;
        };
        const android12Size = this.splashAssetSize('android12');
        const bake = (size, platform, source, transform) =>
            this.bakeSplashAsset(size, platform, transform, source).toDataURL('image/png');
        const assets = {
            android12: {
                filename: 'splash_android12.png',
                size: android12Size,
                base64Png: bake(android12Size, 'android12', sourceFor('android12'), lightTransform('android12')),
                transform: lightTransform('android12')
            },
            legacyIos: {
                filename: 'splash_legacy_ios.png',
                size: 1024,
                base64Png: bake(1024, 'legacyIos', sourceFor('legacyIos'), lightTransform('legacyIos')),
                transform: lightTransform('legacyIos')
            }
        };
        // Dark masters: baked only when dark has any override, using the dark logo
        // or (falling back) the light logo with the dark transform.
        if (this.splashDarkHasOverrides()) {
            const darkSource = platform => {
                if (state.splashDark?.image) return state.splashDark;
                const own = state.splashPlatformArtwork?.[platform];
                return own?.image ? own : lightSource;
            };
            const darkTransform = this.resolveSplashDarkTransform();
            assets.darkAndroid12 = {
                filename: 'splash_dark_android12.png',
                size: android12Size,
                base64Png: bake(android12Size, 'android12', darkSource('android12'), darkTransform),
                transform: darkTransform
            };
            assets.darkLegacyIos = {
                filename: 'splash_dark_legacy_ios.png',
                size: 1024,
                base64Png: bake(1024, 'legacyIos', darkSource('legacyIos'), darkTransform),
                transform: darkTransform
            };
        }
        return assets;
    }

    createSplashAssetCanvas(size) {
        // Retained for callers that just want the Legacy / iOS master.
        return this.bakeSplashAsset(size, 'legacyIos');
    }

    /**
     * The visible safe window as a fraction of the authored asset frame, per
     * splash platform.
     *
     * Android 12+ is drawn into a 288 dp asset but the OS crops it to the central
     * 192 dp circle (160/240 with an icon background) — so only 192/288 = 0.6667
     * of the asset is ever visible. Legacy Android and iOS compose the whole 4×
     * raster, so their window is the full frame (1.0).
     *
     * `Artwork scale` is defined as a percentage of THIS window on every
     * platform, which is what makes a logo that fills the circle look the same
     * size as one that fills a legacy asset.
     */
    splashVisibleFrame(kind = 'android12') {
        if (kind !== 'android12') return 1;
        const iconBackground = Boolean(this.getSplashPreviewConfig('android12').iconBackgroundColor);
        return iconBackground ? 160 / 240 : 192 / 288;
    }

    /**
     * Converts a "% of the visible window" scale into the draw size against the
     * authored asset frame. Both the live preview and the baked PNG go through
     * this one helper, so they can never diverge.
     */
    splashDrawSize(frameSize, scale, kind = 'android12') {
        return frameSize * (this.clampSplashScale(scale) / 100) * this.splashVisibleFrame(kind);
    }

    /**
     * The hard outer bound for the scale slider.
     *
     * Android 12 used to cap at the inscribed square of the circle (100/√2),
     * but that is a full-square worst case: a crest or round mark can be larger
     * and still never be clipped. The real limit is content-aware and surfaced
     * through `splashArtworkOverflow` / the warning, so the slider itself keeps
     * the full range on every platform.
     */
    splashScaleCeiling(kind = 'android12') {
        void kind;
        return 100;
    }

    /** Clamps a scale to the slider range, then to the platform ceiling. */
    clampSplashScale(value, kind) {
        const numeric = Number(value);
        const base = Number.isFinite(numeric) ? Math.round(numeric) : 45;
        const ceiling = kind ? this.splashScaleCeiling(kind) : 100;
        return Math.min(ceiling, Math.max(20, base));
    }

    /** The canonical platform keys a splash transform can be stored under. */
    static get SPLASH_TRANSFORM_PLATFORMS() {
        return ['all', 'android12', 'legacyIos'];
    }

    /** Normalizes a preview tab / phone kind onto a splash transform key. */
    normalizeSplashTransformPlatform(platform) {
        const value = String(platform || 'all').toLowerCase();
        if (value === 'all' || value === 'default') return 'all';
        if (value === 'android12' || value === 'android') return 'android12';
        if (value === 'legacy' || value === 'legacyios' || value === 'ios' || value === 'androidlegacy') return 'legacyIos';
        if (value === 'windows') return 'windows';
        if (value === 'macos') return 'macos';
        if (value === 'linux') return 'linux';
        return 'all';
    }

    /** The platform the splash sliders currently edit, following the active tab. */
    getActiveSplashTransformPlatform() {
        return this.normalizeSplashTransformPlatform(this.iconStudioState?.splashPreviewPlatform || 'all');
    }

    /** The platform a given phone preview kind renders with. */
    splashTransformPlatformForKey(kind) {
        return kind === 'android12' ? 'android12' : 'legacyIos';
    }

    /**
     * The effective splash transform (scale + corners) for a platform.
     *
     * A linked platform tracks `all` live; an unlinked one keeps its own values.
     * `all` always reads the global sliders so the shared transform stays the
     * single source of truth for linked platforms.
     */
    resolveSplashTransform(platform) {
        const state = this.iconStudioState;
        // In the dark preview theme the dark transform replaces the light one, so
        // previews and bakes pick it up automatically. Dark is deliberately a
        // single transform for every platform (Q5).
        if (state?.splashPreviewTheme === 'dark') return this.resolveSplashDarkTransform();
        return this.resolveSplashTransformForTheme(platform, 'light');
    }

    /**
     * The light-theme splash transform for a platform, resolved from the
     * per-platform model. Kept separate from `resolveSplashTransform` so the
     * light bake never picks up the dark-theme redirect.
     */
    resolveSplashTransformForTheme(platform, theme) {
        const state = this.iconStudioState;
        const key = this.normalizeSplashTransformPlatform(
            platform === undefined ? this.getActiveSplashTransformPlatform() : platform
        );
        const transforms = state?.splashPlatformTransforms || {};
        const all = theme === 'dark'
            ? this.resolveSplashDarkTransform()
            : {
                scale: state?.splashScale ?? 45,
                cornerMode: state?.splashCornerMode || 'original',
                cornerRadius: state?.splashUniformRadius ?? 16,
                cornerRadii: state?.splashCornerRadii || {}
            };
        const snapshot = source => ({
            scale: source.scale,
            cornerMode: source.cornerMode || 'original',
            cornerRadius: source.cornerRadius ?? 16,
            cornerRadii: { ...(source.cornerRadii || {}) }
        });
        if (key === 'all') return snapshot(all);
        const own = transforms[key];
        if (!own || own.linked !== false) {
            // A linked target follows All's scale through its own baseline, so the
            // desktop windows keep their larger logo while the mobile targets stay
            // exactly on the shared value.
            const baseline = AirFlutterIconSplashModule.SPLASH_PLATFORM_BASELINE[key]
                ?? AirFlutterIconSplashModule.SPLASH_BASELINE_REFERENCE;
            const reference = AirFlutterIconSplashModule.SPLASH_BASELINE_REFERENCE;
            const linked = snapshot(all);
            linked.scale = Math.min(100, Math.max(20, Math.round(all.scale * (baseline / reference))));
            return linked;
        }
        return snapshot(own);
    }

    /** The splash targets that can carry their own artwork. */
    static get SPLASH_ARTWORK_TARGETS() {
        return ['android12', 'legacyIos', 'windows', 'macos', 'linux'];
    }

    /**
     * The splash artwork a target actually draws: its own image, else the shared
     * splash source.
     *
     * The shared source is resolved through `getSplashSource()`, not through
     * `state.splash`, because a project that reuses the app-icon foreground has no
     * dedicated splash artwork at all. Reading `state.splash` directly left the
     * desktop preview with nothing to draw in exactly that case.
     */
    splashSourceFor(target) {
        const key = this.normalizeSplashTransformPlatform(target);
        const own = this.iconStudioState?.splashPlatformArtwork?.[key];
        if (own?.image) return own.image;
        const shared = this.getSplashSource();
        return shared?.image || this.iconStudioState?.splash?.image || null;
    }

    /** True when a splash target draws its own image instead of the shared one. */
    hasSplashPlatformArtwork(target) {
        const key = this.normalizeSplashTransformPlatform(target);
        return Boolean(this.iconStudioState?.splashPlatformArtwork?.[key]?.image);
    }

    /** Gives one splash target its own artwork, from an upload or a project file. */
    setSplashPlatformArtwork(target, source) {
        const state = this.iconStudioState;
        const key = this.normalizeSplashTransformPlatform(target);
        if (!state || key === 'all' || !source?.image) return;
        state.splashPlatformArtwork = state.splashPlatformArtwork || {};
        state.splashPlatformArtwork[key] = {
            image: source.image,
            name: source.name || 'artwork.png',
            path: source.path || null,
            dataUrl: source.dataUrl || null
        };
        state.splashPreviewAssetCache = null;
        state.dirty = true;
        this.syncPlatformArtworkControls();
        this.requestIconStudioRender();
    }

    /** Drops a splash target's own artwork so it follows All again. */
    clearSplashPlatformArtwork(target) {
        const state = this.iconStudioState;
        const key = this.normalizeSplashTransformPlatform(target);
        if (!state || key === 'all') return;
        if (state.splashPlatformArtwork?.[key]) {
            state.splashPlatformArtwork[key] = null;
            state.splashPreviewAssetCache = null;
            state.dirty = true;
            this.syncPlatformArtworkControls();
            this.requestIconStudioRender();
        }
    }

    /** Re-links a splash target to `all`, resetting its transform and artwork. */
    syncSplashTransformWithAll(target) {
        const state = this.iconStudioState;
        if (!state) return;
        const key = this.normalizeSplashTransformPlatform(target);
        if (key === 'all') return;
        const all = state.splashPlatformTransforms.all;
        const own = state.splashPlatformTransforms[key];
        own.scale = all.scale;
        own.cornerMode = all.cornerMode;
        own.cornerRadius = all.cornerRadius;
        own.cornerRadii = { ...all.cornerRadii };
        own.linked = true;
        this.clearSplashPlatformArtwork(key);
        state.dirty = true;
        this.syncSplashTransformControls();
        this.requestIconStudioRender();
    }

    /**
     * Writes a splash transform patch through the platform model.
     *
     * On `all` the global sliders move and every linked platform follows. On a
     * specific platform the platform becomes unlinked and only its own values
     * change, so an Android 12+ tweak never disturbs Legacy / iOS.
     */
    setSplashTransform(patch = {}, platform = this.getActiveSplashTransformPlatform()) {
        const state = this.iconStudioState;
        if (!state) return;
        const key = this.normalizeSplashTransformPlatform(platform);
        const transforms = state.splashPlatformTransforms;
        const write = target => {
            if (typeof patch.scale === 'number') {
                // The Android 12 clip ceiling is advisory (it drives the warning and
                // the "Fit" action), not a hard limit: a developer may deliberately
                // author a larger asset and accept the crop, so the slider range is
                // the only clamp here.
                const numeric = Number(patch.scale);
                target.scale = Math.min(100, Math.max(20, Number.isFinite(numeric) ? Math.round(numeric) : target.scale));
            }
            if (typeof patch.cornerMode === 'string') target.cornerMode = patch.cornerMode;
            if (typeof patch.cornerRadius === 'number') target.cornerRadius = this.clampSplashCornerRadius(patch.cornerRadius);
            if (patch.cornerRadii) {
                target.cornerRadii = {
                    topLeft: this.clampSplashCornerRadius(patch.cornerRadii.topLeft),
                    topRight: this.clampSplashCornerRadius(patch.cornerRadii.topRight),
                    bottomRight: this.clampSplashCornerRadius(patch.cornerRadii.bottomRight),
                    bottomLeft: this.clampSplashCornerRadius(patch.cornerRadii.bottomLeft)
                };
            }
        };
        if (key === 'all') {
            const target = {
                scale: state.splashScale,
                cornerMode: state.splashCornerMode,
                cornerRadius: state.splashUniformRadius,
                cornerRadii: state.splashCornerRadii
            };
            write(target);
            transforms.all = {
                scale: target.scale,
                linked: true,
                cornerMode: target.cornerMode,
                cornerRadius: target.cornerRadius,
                cornerRadii: { ...target.cornerRadii }
            };
            // Mirror onto the legacy flat fields so the rest of the studio and
            // the persisted record keep working unchanged.
            state.splashScale = target.scale;
            state.splashCornerMode = target.cornerMode;
            state.splashUniformRadius = target.cornerRadius;
            state.splashCornerRadii = { ...target.cornerRadii };
        } else {
            write(transforms[key]);
            transforms[key].linked = false;
        }
        state.dirty = true;
        this.splashPreviewAssetCache = null;
        this.syncSplashTransformControls();
        this.renderIconStudio();
    }

    /** Re-links a platform to `all` and copies the shared transform into it. */
    syncSplashTransformWithAll(platform = this.getActiveSplashTransformPlatform()) {
        const state = this.iconStudioState;
        if (!state) return;
        const key = this.normalizeSplashTransformPlatform(platform);
        if (key === 'all') return;
        const all = this.resolveSplashTransform('all');
        const own = state.splashPlatformTransforms[key];
        own.scale = all.scale;
        own.cornerMode = all.cornerMode;
        own.cornerRadius = all.cornerRadius;
        own.cornerRadii = { ...all.cornerRadii };
        own.linked = true;
        state.dirty = true;
        this.splashPreviewAssetCache = null;
        this.syncSplashTransformControls();
        this.renderIconStudio();
    }

    /** True when a platform currently carries its own, un-linked transform. */
    isSplashTransformOverridden(platform) {
        const key = this.normalizeSplashTransformPlatform(platform);
        if (key === 'all') return false;
        return this.iconStudioState?.splashPlatformTransforms?.[key]?.linked === false;
    }

    /**
     * Rebuilds the per-platform transform map from a persisted record.
     *
     * The flat `splashScale` / corner fields feed `all` (so older records keep
     * working), then any saved per-platform overrides are layered on top.
     */
    hydrateSplashPlatformTransforms(record = {}) {
        const clampRadius = value => this.clampSplashCornerRadius(value ?? 16);
        const readRadii = source => ({
            topLeft: clampRadius(source?.topLeft),
            topRight: clampRadius(source?.topRight),
            bottomRight: clampRadius(source?.bottomRight),
            bottomLeft: clampRadius(source?.bottomLeft)
        });
        const all = {
            scale: this.clampSplashScale(record.splashScale ?? this.iconStudioState.splashScale ?? 45),
            linked: true,
            cornerMode: this.iconStudioState.splashCornerMode,
            cornerRadius: this.iconStudioState.splashUniformRadius,
            cornerRadii: { ...this.iconStudioState.splashCornerRadii }
        };
        const transforms = { all, android12: { ...all, cornerRadii: { ...all.cornerRadii }, linked: true }, legacyIos: { ...all, cornerRadii: { ...all.cornerRadii }, linked: true } };
        const saved = record.splashPlatformTransforms || {};
        for (const key of ['android12', 'legacyIos']) {
            const entry = saved[key];
            if (!entry) continue;
            transforms[key] = {
                scale: Math.min(100, Math.max(20, Math.round(Number(entry.scale) || all.scale))),
                linked: entry.linked !== false,
                cornerMode: ['uniform', 'custom', 'original'].includes(entry.cornerMode) ? entry.cornerMode : all.cornerMode,
                cornerRadius: clampRadius(entry.cornerRadius ?? all.cornerRadius),
                cornerRadii: entry.cornerRadii ? readRadii(entry.cornerRadii) : { ...all.cornerRadii }
            };
        }
        this.iconStudioState.splashPlatformTransforms = transforms;
    }

    /**
     * Pushes the active platform's resolved transform onto the scale slider,
     * corner controls and the "custom override" badge.
     */
    syncSplashTransformControls() {
        const platform = this.getActiveSplashTransformPlatform();
        const transform = this.resolveSplashTransform(platform);
        const scaleInput = document.getElementById('splashScaleInput');
        if (scaleInput && document.activeElement !== scaleInput) scaleInput.value = String(transform.scale);
        const scaleOutput = document.getElementById('splashScaleOutput');
        if (scaleOutput) scaleOutput.textContent = `${transform.scale}%`;

        const uniformInput = document.getElementById('splashUniformRadiusInput');
        if (uniformInput && document.activeElement !== uniformInput) uniformInput.value = String(transform.cornerRadius);
        const uniformOutput = document.getElementById('splashUniformRadiusOutput');
        if (uniformOutput) uniformOutput.textContent = `${transform.cornerRadius}%`;

        const mode = document.querySelector(`input[name="splashCornerMode"][value="${transform.cornerMode}"]`);
        if (mode && !mode.checked) mode.checked = true;
        const radii = transform.cornerRadii || {};
        const setRadiusField = (id, value) => {
            const field = document.getElementById(id);
            if (field && document.activeElement !== field) field.value = String(value ?? 0);
        };
        setRadiusField('splashCornerTopLeftInput', radii.topLeft);
        setRadiusField('splashCornerTopRightInput', radii.topRight);
        setRadiusField('splashCornerBottomRightInput', radii.bottomRight);
        setRadiusField('splashCornerBottomLeftInput', radii.bottomLeft);

        const isPlatform = platform !== 'all';
        const overridden = this.isSplashTransformOverridden(platform);
        const badge = document.getElementById('splashTransformScopeBadge');
        if (badge) {
            badge.hidden = !isPlatform;
            badge.textContent = overridden ? 'Custom' : 'Linked to All';
            badge.classList.toggle('is-custom', overridden);
        }
        const hint = document.getElementById('splashTransformScopeHint');
        if (hint) {
            // Every target names itself. A two-way ternary here used to label the
            // desktop targets "Legacy / iOS", which is the wrong platform on screen.
            const labels = {
                android12: 'Android 12+',
                legacyIos: 'Legacy / iOS',
                windows: 'Windows',
                macos: 'macOS',
                linux: 'Linux'
            };
            hint.textContent = platform === 'all'
                ? 'Editing All: this scale applies to every platform that is still linked.'
                : `Editing ${labels[platform] || 'Legacy / iOS'} only${overridden ? '' : ' (still linked to All)'}. The other platforms keep their own scale.`;
        }
        const syncBtn = document.getElementById('syncSplashTransformBtn');
        if (syncBtn) {
            syncBtn.hidden = !isPlatform;
            syncBtn.disabled = !overridden;
        }
    }

    /**
     * Whether the artwork's *visible* content spills outside the Android 12+
     * circular window, using the same geometry the preview draws.
     *
     * A circle of diameter `D` only clips a square's corners; a logo that is
     * empty at its corners (a crest, a round mark, a wordmark) can therefore be
     * much larger than the full-square inscribed-square bound (D/√2 ≈ 70%) and
     * still never be cut. So instead of comparing the scalar scale to a fixed
     * ratio, this measures the artwork's own opaque bounds, scaled by the
     * platform's draw size, and checks whether they cross the circle.
     *
     * Returns `{ overflowing, drawnDiameter, circleDiameter, opaqueScale,
     * ratio, safeScale }` where `safeScale` is the scale at which the artwork's
     * opaque bounds exactly touch the circle.
     */
    splashArtworkOverflow(scale, kind = 'android12') {
        const window = this.splashVisibleFrame(kind);
        const circleDiameter = 100 * window; // as a percentage of the asset frame
        const numeric = Number(scale);
        const value = Number.isFinite(numeric) ? numeric : 0;
        const bounds = this.getSplashArtworkBounds();
        const wide = bounds.width;
        const tall = bounds.height;
        const opaqueScale = Math.max(wide, tall);
        // Half-extents of the artwork's opaque box, measured against the circle's
        // diameter (100% of the visible window). The box stays inside the circle
        // when its circumscribed radius (the distance to its corner) is within the
        // circle's radius.
        const halfW = (value / 100) * wide / 2;
        const halfH = (value / 100) * tall / 2;
        const boxRadius = Math.hypot(halfW, halfH); // fraction of the circle diameter
        const overflowing = boxRadius > 0.5 + 1e-9;
        const safeScale = boxRadius > 0 ? Math.floor((0.5 / boxRadius) * value) : 100;
        return {
            overflowing,
            circleDiameter,
            opaqueScale,
            drawnDiameter: value,
            cornerRadius: boxRadius * 2,
            safeScale: Math.max(20, Math.min(100, safeScale)),
            fullSquareOnly: opaqueScale >= 0.98 && Math.abs(wide - tall) < 0.02
        };
    }

    /**
     * The artwork's opaque bounding box as fractions of its square frame
     * (0..1). Falls back to the full square when no alpha analysis is available,
     * which is the conservative assumption.
     */
    getSplashArtworkBounds() {
        const source = this.getSplashSource();
        const bounds = source?.analysis?.bounds;
        if (bounds && Number.isFinite(bounds.left) && Number.isFinite(bounds.right)
            && Number.isFinite(bounds.top) && Number.isFinite(bounds.bottom)) {
            const width = Math.max(0.02, Math.min(1, bounds.right - bounds.left));
            const height = Math.max(0.02, Math.min(1, bounds.bottom - bounds.top));
            return { width, height };
        }
        return { width: 1, height: 1 };
    }

    /** True when the chosen scale would spill the artwork outside the circle. */
    isSplashScaleOverflowing(value, kind = 'android12') {
        if (kind !== 'android12') return false;
        return this.splashArtworkOverflow(value, kind).overflowing;
    }

    /**
     * Largest centered box that fits `image` inside a `max` square without
     * changing its aspect ratio. A square source is returned unchanged, so the
     * existing square-asset behavior is preserved exactly.
     */
    fitSplashArtworkBox(image, max) {
        const width = Number(image?.naturalWidth || image?.width) || 0;
        const height = Number(image?.naturalHeight || image?.height) || 0;
        if (!width || !height) return { width: max, height: max };
        const scale = Math.min(max / width, max / height);
        return { width: width * scale, height: height * scale };
    }

    clampSplashCornerRadius(value) {
        const number = Number(value);
        if (!Number.isFinite(number)) return 0;
        return Math.min(50, Math.max(0, Math.round(number)));
    }

    getSplashCornerPercentages(transform) {
        const source = transform || this.resolveSplashTransform();
        const mode = source.cornerMode || 'original';
        if (mode === 'original') return { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };
        if (mode === 'uniform') {
            const radius = this.clampSplashCornerRadius(source.cornerRadius);
            return { topLeft: radius, topRight: radius, bottomRight: radius, bottomLeft: radius };
        }
        const radii = source.cornerRadii || {};
        return {
            topLeft: this.clampSplashCornerRadius(radii.topLeft),
            topRight: this.clampSplashCornerRadius(radii.topRight),
            bottomRight: this.clampSplashCornerRadius(radii.bottomRight),
            bottomLeft: this.clampSplashCornerRadius(radii.bottomLeft)
        };
    }

    syncSplashCornerControls() {
        const mode = this.iconStudioState?.splashCornerMode || 'original';
        const uniform = document.getElementById('splashUniformCornerControls');
        const custom = document.getElementById('splashCustomCornerControls');
        if (uniform) uniform.hidden = mode !== 'uniform';
        if (custom) custom.hidden = mode !== 'custom';
        const note = document.getElementById('splashReviewCornerNote');
        if (note) {
            const percentages = this.getSplashCornerPercentages();
            note.textContent = mode === 'original'
                ? 'Artwork corners: original, no clipping applied'
                : mode === 'uniform'
                    ? `Artwork corners: rounded at ${percentages.topLeft}% on every corner`
                    : `Artwork corners: ${percentages.topLeft}% / ${percentages.topRight}% / ${percentages.bottomRight}% / ${percentages.bottomLeft}% (TL / TR / BR / BL)`;
        }
    }

    clipSplashArtwork(context, x, y, width, height, transform) {
        const source = transform || this.resolveSplashTransform();
        if ((source.cornerMode || 'original') === 'original') return;
        const percentages = this.getSplashCornerPercentages(source);
        const radius = Math.min(width, height);
        const radii = Object.fromEntries(Object.entries(percentages).map(([key, value]) => [key, radius * value / 100]));
        context.beginPath();
        context.moveTo(x + radii.topLeft, y);
        context.lineTo(x + width - radii.topRight, y);
        context.quadraticCurveTo(x + width, y, x + width, y + radii.topRight);
        context.lineTo(x + width, y + height - radii.bottomRight);
        context.quadraticCurveTo(x + width, y + height, x + width - radii.bottomRight, y + height);
        context.lineTo(x + radii.bottomLeft, y + height);
        context.quadraticCurveTo(x, y + height, x, y + height - radii.bottomLeft);
        context.lineTo(x, y + radii.topLeft);
        context.quadraticCurveTo(x, y, x + radii.topLeft, y);
        context.closePath();
        context.clip();
    }

    /**
     * Draws the splash window the writer actually creates: the geometry comes from
     * DESKTOP_SPLASH_GEOMETRY on the host, never from numbers invented here, and the
     * numbers are printed under the canvas so the preview can be checked against the
     * generated code.
     */
    renderDesktopSplashPreview() {
        const canvas = document.getElementById('desktopSplashPreviewCanvas');
        const meta = document.getElementById('desktopSplashPreviewMeta');
        if (!canvas) return;
        const geometry = this.iconStudioState.desktopSplashGeometry || null;
        const context = canvas.getContext('2d');
        if (!context) return;
        const dark = document.querySelector('input[name="desktopSplashAppearance"]:checked')?.value === 'dark';
        const colour = dark
            ? (this.iconStudioState.splashBackgroundDarkColor || this.iconStudioState.splashBackgroundColor || '#101820')
            : (this.iconStudioState.splashBackgroundColor || '#FFFFFF');
        // Draw the desktop target being edited: its own artwork when it has one,
        // and its own scale, so the preview cannot show a logo the writer will not
        // produce. Windows is the primary case when no desktop target is active.
        const activeTarget = this.normalizeSplashTransformPlatform(this.iconStudioState.splashPreviewPlatform || 'all');
        const target = ['windows', 'macos', 'linux'].includes(activeTarget) ? activeTarget : 'windows';
        const logo = this.splashSourceFor(target);

        const width = canvas.width;
        const height = canvas.height;
        context.clearRect(0, 0, width, height);
        const gradient = context.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, dark ? '#0d1418' : '#20303c');
        gradient.addColorStop(1, dark ? '#050a0c' : '#0f1a22');
        context.fillStyle = gradient;
        context.fillRect(0, 0, width, height);
        const taskbar = Math.round(height * 0.07);
        context.fillStyle = dark ? 'rgba(4,8,10,0.85)' : 'rgba(10,18,24,0.75)';
        context.fillRect(0, height - taskbar, width, taskbar);

        if (!geometry) {
            if (meta) meta.textContent = 'Waiting for the project info that carries the window geometry.';
            return;
        }
        const logicalWidth = geometry.window.width;
        const logicalHeight = geometry.window.height;
        const scale = Math.min((width * 0.42) / logicalWidth, ((height - taskbar) * 0.62) / logicalHeight);
        const windowWidth = Math.round(logicalWidth * scale);
        const windowHeight = Math.round(logicalHeight * scale);
        const x = Math.round((width - windowWidth) / 2);
        const y = Math.round((height - taskbar - windowHeight) / 2);

        context.save();
        context.shadowColor = 'rgba(0,0,0,0.55)';
        context.shadowBlur = 24;
        context.shadowOffsetY = 10;
        context.fillStyle = colour;
        context.fillRect(x, y, windowWidth, windowHeight);
        context.restore();
        context.strokeStyle = 'rgba(255,255,255,0.22)';
        context.lineWidth = 1;
        context.strokeRect(x + 0.5, y + 0.5, windowWidth - 1, windowHeight - 1);

        // The writer derives its own geometry from the target's scale, so the
        // preview does the same.
        const scalePercent = this.resolveSplashTransform(target).scale;
        const ratio = scalePercent / 100;
        const boxSide = Math.min(windowWidth, windowHeight) * ratio;
        const boxX = x + (windowWidth - boxSide) / 2;
        const boxY = y + (windowHeight - boxSide) / 2;
        if (logo) {
            const ratio = Math.min(boxSide / logo.width, boxSide / logo.height);
            const logoWidth = logo.width * ratio;
            const logoHeight = logo.height * ratio;
            context.drawImage(logo, x + (windowWidth - logoWidth) / 2, y + (windowHeight - logoHeight) / 2, logoWidth, logoHeight);
        } else {
            context.setLineDash([6, 5]);
            context.strokeStyle = 'rgba(255,255,255,0.5)';
            context.strokeRect(boxX, boxY, boxSide, boxSide);
            context.setLineDash([]);
            context.fillStyle = 'rgba(255,255,255,0.72)';
            context.font = '600 20px ui-sans-serif, system-ui, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText('logo', x + windowWidth / 2, y + windowHeight / 2);
        }

        if (meta) {
            const logoBox = Math.round(Math.min(logicalWidth, logicalHeight) * ratio);
            const dpi150w = Math.round(logicalWidth * 1.5);
            const dpi150h = Math.round(logicalHeight * 1.5);
            const frame = Math.round(Math.min(logicalWidth, logicalHeight) * ratio / (geometry.logoBoxRatio / geometry.macosLogoFrameRatio));
            const linuxBox = Math.round(logicalHeight * ratio);
            const shape = target === 'macos'
                ? `macOS centres it in a ${frame} x ${frame} frame`
                : target === 'linux'
                    ? `Linux scales it into a fixed ${linuxBox} x ${linuxBox} box`
                    : `Windows multiplies by DPI/${geometry.referenceDpi}: ${dpi150w} x ${dpi150h} device px at 150%`;
            // The leading token names the target, so it is the display name, not
            // the internal key ("macos" would read as a bug in the panel).
            const targetLabel = target === 'macos' ? 'macOS' : target === 'windows' ? 'Windows' : 'Linux';
            meta.textContent = `${targetLabel} · window ${logicalWidth} x ${logicalHeight} logical px, centred on the work area · logo box ${logoBox} x ${logoBox} (${Math.round(ratio * 100)}% of the short side) · ${shape}`;
        }
    }

    /** The desktop parts the user ticked. */
    getDesktopSplashParts() {
        return [...document.querySelectorAll('input[name="desktopSplashPart"]:checked')].map(input => input.value);
    }

    updateDesktopSplashAvailability() {
        const apply = document.getElementById('applyDesktopSplashBtn');
        const preview = document.getElementById('previewDesktopSplashBtn');
        const enabled = this.getDesktopSplashParts().length > 0;
        if (apply) apply.disabled = !enabled;
        if (preview) preview.disabled = !enabled;
    }

    requestDesktopSplash(mode) {
        const parts = this.getDesktopSplashParts();
        if (!parts.length) return;
        const appearance = document.querySelector('input[name="desktopSplashAppearance"]:checked')?.value === 'dark' ? 'dark' : 'light';
        const hold = Number.parseInt(document.getElementById('desktopSplashHoldInput')?.value || '900', 10);
        const status = document.getElementById('desktopSplashStatus');
        if (status) {
            status.hidden = false;
            status.textContent = mode === 'revert' ? 'Reverting desktop splash…' : mode === 'preview' ? 'Planning desktop splash…' : 'Applying desktop splash…';
        }
        const config = this.collectSplashConfig();
        // The desktop section has no colour field of its own: it inherits the splash
        // colour chosen above, and falls back to white only when that is still empty.
        if (!config.color || !String(config.color).trim()) {
            config.color = this.iconStudioState.splashBackgroundColor || '#FFFFFF';
        }
        this.sendMessage('applyDesktopSplash', {
            dryRun: mode === 'preview',
            revert: mode === 'revert',
            parts,
            appearance,
            holdMilliseconds: Number.isFinite(hold) ? hold : undefined,
            config,
            // Each desktop target carries its own artwork and scale into the writer.
            platformLogos: this.collectDesktopPlatformLogos()
        });
    }

    handleDesktopSplashResult(message) {
        const result = message?.result || {};
        const status = document.getElementById('desktopSplashStatus');
        if (status) {
            status.hidden = false;
            status.textContent = result.ok
                ? `${message?.mode === 'revert' ? 'Reverted' : message?.mode === 'preview' ? 'Plan ready' : 'Applied'}: ${this.countDesktopSplashFiles(result)} file(s).`
                : (result.error || 'Desktop splash failed.');
        }
        this.renderDesktopSplashResult(result, message?.mode || 'apply');
    }

    /**
     * A dry run reports the files it would touch per part and leaves `writtenFiles`
     * empty, so the count comes from the parts when there is one.
     */
    countDesktopSplashFiles(result) {
        const fromParts = (result.parts || []).reduce((total, part) => total + (part.files || []).length, 0);
        return fromParts || (result.writtenFiles || []).length;
    }

    /** Renders exactly what the module reported: part rows, file actions, instructions. */
    renderDesktopSplashResult(result, mode) {
        const panel = document.getElementById('desktopSplashResult');
        const list = document.getElementById('desktopSplashPartList');
        if (!panel || !list) return;
        const title = document.getElementById('desktopSplashResultTitle');
        const summary = document.getElementById('desktopSplashResultSummary');
        if (title) title.textContent = mode === 'preview' ? 'Planned desktop splash' : mode === 'revert' ? 'Desktop splash reverted' : 'Desktop splash applied';
        if (summary) {
            summary.textContent = result.ok
                ? `${(result.parts || []).length} part(s), ${this.countDesktopSplashFiles(result)} file(s)${result.rolledBack ? ' — rolled back after a failure' : ''}.`
                : (result.error || 'The run failed.');
        }
        list.innerHTML = '';
        for (const part of result.parts || []) {
            const item = document.createElement('li');
            const label = `${part.part} · ${part.platform}`;
            item.textContent = `${label} — ${part.status}${part.reason ? ` (${part.reason})` : ''}`;
            const files = (part.files || []).map(file => `${file.action} ${file.relativePath}`);
            if (files.length) {
                const sub = document.createElement('div');
                sub.className = 'is-layer-status';
                sub.textContent = files.join(', ');
                item.appendChild(sub);
            }
            list.appendChild(item);
        }
        for (const warning of result.warnings || []) {
            const item = document.createElement('li');
            item.textContent = `warning: ${warning}`;
            list.appendChild(item);
        }
        const instructions = document.getElementById('desktopSplashInstructions');
        if (instructions) {
            const text = (result.instructions || []).join(' ');
            instructions.hidden = !text;
            instructions.textContent = text;
        }
        panel.hidden = false;
    }

    /** Which splash generator the run uses: the native writer or the Flutter package. */
    getSplashDeploymentMode() {
        const selected = document.querySelector('input[name="splashDeploymentMode"]:checked');
        return selected && selected.value === 'packages' ? 'packages' : 'native';
    }

    applySplashStudio() {
        const source = this.getSplashSource();
        if (!source || this.iconStudioState.splashApplying) return;
        this.iconStudioState.splashApplying = true;
        this.updateSplashAvailability();
        const button = document.getElementById('confirmSplashApplyBtn');
        if (button) {
            button.disabled = true;
            button.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Preparing splash…';
        }
        const baked = this.collectSplashBakedAssets();
        const legacy = baked.legacyIos || { base64Png: this.bakeSplashAsset(1024, 'legacyIos').toDataURL('image/png') };
        const android12 = baked.android12;
        const backgroundImage = this.iconStudioState.splashBackgroundImage;
        const background = backgroundImage ? this.createSplashBackgroundCanvas(1024).toDataURL('image/png') : undefined;
        const darkBackground = this.iconStudioState.splashDarkBackgroundImage
            ? this.createSplashBackgroundCanvas(1024, this.iconStudioState.splashDarkBackgroundImage).toDataURL('image/png')
            : undefined;
        this.sendMessage('applySplashStudio', {
            imageBase64: legacy.base64Png,
            android12ImageBase64: android12?.base64Png,
            android12ImageSize: android12?.size,
            darkImageBase64: baked.darkLegacyIos?.base64Png,
            darkAndroid12ImageBase64: baked.darkAndroid12?.base64Png,
            darkAndroid12ImageSize: baked.darkAndroid12?.size,
            backgroundColorHex: this.iconStudioState.splashBackgroundColor,
            fullscreen: document.getElementById('splashFullscreenCheckbox')?.checked !== false,
            backgroundImageBase64: background,
            darkBackgroundImageBase64: darkBackground,
            backgroundFit: this.iconStudioState.splashBackgroundFit,
            config: this.collectSplashConfig(),
            configTarget: this.getSplashConfigTarget(),
            mode: this.getSplashDeploymentMode(),
            reusePaths: this.collectSplashReusePaths(),
            platformArtwork: this.collectPlatformArtworkPayload('splash'),
            record: {
                useAppIcon: this.iconStudioState.splashUseAppIcon,
                splashScale: this.iconStudioState.splashScale,
                splashCornerMode: this.iconStudioState.splashCornerMode,
                splashUniformRadius: this.iconStudioState.splashUniformRadius,
                splashCornerRadii: { ...this.iconStudioState.splashCornerRadii },
                // shortcut: per-platform splash transforms are sent but the host
                // ignores them; fix the host + SplashAssetRecord before relying on it.
                splashPlatformTransforms: JSON.parse(JSON.stringify(this.iconStudioState.splashPlatformTransforms)),
                splashDarkScale: this.iconStudioState.splashDarkScale,
                splashDarkCornerMode: this.iconStudioState.splashDarkCornerMode,
                splashDarkUniformRadius: this.iconStudioState.splashDarkUniformRadius,
                splashDarkCornerRadii: { ...this.iconStudioState.splashDarkCornerRadii },
                darkArtworkBase64: this.iconStudioState.splashDark?.dataUrl,
                artworkBase64: this.iconStudioState.splashUseAppIcon ? undefined : this.iconStudioState.splash?.dataUrl
            }
        });
    }

    /**
     * Bakes the splash background image into a square PNG using the chosen fit.
     * flutter_native_splash has no fit key, so the fit is applied here.
     */
    createSplashBackgroundCanvas(size, sourceOverride) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        const source = sourceOverride || this.iconStudioState.splashBackgroundImage;
        if (!context || !source) return canvas;
        const image = source.image;
        const fit = this.iconStudioState.splashBackgroundFit || 'cover';
        let width;
        let height;
        if (fit === 'center') {
            width = image.width;
            height = image.height;
        } else if (fit === 'contain') {
            const scale = Math.min(size / image.width, size / image.height);
            width = image.width * scale;
            height = image.height * scale;
        } else {
            const scale = Math.max(size / image.width, size / image.height);
            width = image.width * scale;
            height = image.height * scale;
        }
        const x = (size - width) / 2;
        const y = (size - height) / 2;
        context.drawImage(image, x, y, width, height);
        return canvas;
    }

    /**
     * Records the logical size each preview canvas was authored at, read from
     * the markup `width`/`height` attributes before any paint can overwrite
     * them with the DPR backing store. Runs on every render but writes each
     * canvas only once, so the declared size stays immutable.
     */
    captureIconPreviewDeclaredSizes() {
        const remember = (canvas, fallback) => {
            if (!canvas || canvas.dataset.iconPreviewDeclaredSize) return;
            const declared = Number(canvas.getAttribute('width')) || fallback;
            canvas.dataset.iconPreviewDeclaredSize = String(declared);
        };
        document.querySelectorAll('canvas[data-icon-preview]').forEach(canvas => remember(canvas, 144));
        remember(document.getElementById('iconInspectionCanvas'), 320);
    }

    /**
     * Resolves the CSS pixel size of a preview canvas.
     *
     * The canvas `width`/`height` **attributes** mirror the backing store we
     * write (CSS px × devicePixelRatio), so reading them back would feed the
     * scaled backing store into the next layout — the feedback loop that made
     * the crop-inspection preview blank during zoom. Instead we prefer the live
     * layout box and fall back to the declared logical size captured once from
     * the markup (`data-icon-preview-size`), never from the mutated attribute.
     */
    resolveIconPreviewSize(canvas) {
        const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
        if (rect && rect.width > 0) return rect.width;
        const declared = Number(canvas.dataset.iconPreviewDeclaredSize);
        if (Number.isFinite(declared) && declared > 0) return declared;
        const cached = Number(canvas.dataset.iconPreviewSize);
        if (Number.isFinite(cached) && cached > 0) return cached;
        return 144;
    }

    /**
     * Paints one launcher preview card.
     *
     * The backing store follows the CSS box times `devicePixelRatio` (capped at
     * 3) so the mask curves and guide hairlines stay crisp on HiDPI displays.
     * All geometry comes from the pure helpers below, so a card is a thin set
     * of draw calls over `computeAdaptiveIconLayout` / `computePlatformIconLayout`.
     *
     * Android adaptive icons carry TWO coexisting grids:
     *   - the 108 dp layer grid (100% of the asset, both layers authored here), and
     *   - the 72 dp visible viewport (66.67%) the OEM mask shows.
     * `computeAdaptiveIconLayout` models both: the `1.5×` zoom between them is
     * why the foreground is drawn 1.5× the visible mask, never shrunk into it.
     */
    drawIconPreview(canvas, mask, source) {
        const context = canvas.getContext('2d');
        if (!context) return;
        const ratio = Math.min(3, Math.max(1, Number(window.devicePixelRatio) || 1));
        const size = this.resolveIconPreviewSize(canvas);
        const backing = Math.max(8, Math.round(size * ratio));
        if (canvas.width !== backing) canvas.width = backing;
        if (canvas.height !== backing) canvas.height = backing;
        // Assigning width/height resets the context, so the DPR scale lands after it.
        if (typeof context.setTransform === 'function') context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, size, size);
        if (!source) {
            this.drawIconPreviewPlaceholder(context, size, mask);
            return;
        }

        if (mask === 'themed') {
            context.save();
            this.traceIconMask(context, size, 'pixel');
            context.clip();
            context.fillStyle = '#D9C7B7';
            context.fillRect(0, 0, size, size);
            this.drawMonochromeLayer(context, size, '#5D3427');
            context.restore();
            this.drawIconSafeZoneGuide(context, size, mask);
            return;
        }

        const layout = this.computeIconPreviewLayout(mask, size);
        // The card resolves its own transform, so every platform tile shows its
        // exact framing at once in the `All platforms` view. The interactive crop
        // inspection instead follows the active tab, since dragging it edits that
        // platform's transform.
        layout.platform = mask === 'inspection'
            ? this.getActiveIconTransformPlatform()
            : this.platformForLauncherMask(canvas);
        const iosSource = mask === 'ios' && this.iconStudioState.ios ? this.iconStudioState.ios : null;
        // A platform that carries its own image draws that image here, with the
        // platform's own transform: the card, the inspection crop and the baked
        // export all resolve the same pair.
        const platformImage = this.iconSourceFor(layout.platform);
        const drawImage = platformImage || source.image;

        context.save();
        // macOS paints an inset body inside a transparent frame, so its mask is
        // applied to the body only; every other platform clips to the full box.
        this.traceIconMask(context, size, layout.mask, layout.body);
        context.clip();
        this.drawIconBackground(context, size, layout);
        if (iosSource) context.drawImage(iosSource.image, layout.layer.x, layout.layer.y, layout.layer.width, layout.layer.height);
        else this.drawIconForeground(context, size, drawImage, layout, this.resolveIconTransform(layout.platform));
        context.restore();

        if (layout.shadow) this.drawIconDropShadow(context, size, layout);
        this.drawIconSafeZoneGuide(context, size, mask);
    }

    /** Grey "no artwork yet" chip, centred inside the visible mask. */
    drawIconPreviewPlaceholder(context, size, mask) {
        const layout = this.computeIconPreviewLayout(mask, size);
        context.fillStyle = '#D5D0BF';
        context.fillRect(size * 0.24, size * 0.24, size * 0.52, size * 0.52);
        context.strokeStyle = '#8A887D';
        context.lineWidth = Math.max(1, size * 0.015);
        context.strokeRect(size * 0.24, size * 0.24, size * 0.52, size * 0.52);
        void layout;
    }

    /**
     * Pure platform layout for one preview card, all values in CSS pixels of the
     * `size × size` card. Returns the mask family, the body rect (where the mask
     * curve applies), the layer rect the artwork is drawn into, and whether a
     * drop shadow is warranted.
     *
     * The ratios are drawn straight from the platform specs, never hardcoded:
     *   Android visible viewport  72 / 108  = 66.67%
     *   macOS body                824 / 1024 = 80.47%
     *   iOS squircle radius       22.37% of the icon width
     *   Web maskable safe zone    80% diameter
     */
    computeIconPreviewLayout(mask, size) {
        const px = size;
        const full = { x: 0, y: 0, width: px, height: px };
        if (mask === 'macos') {
            const bodyRatio = 824 / 1024;
            const bodySize = px * bodyRatio;
            const body = { x: (px - bodySize) / 2, y: (px - bodySize) / 2, width: bodySize, height: bodySize };
            return { mask: 'macos', body, layer: body, safeZone: null, shadow: true };
        }
        if (mask === 'windows') {
            // .ico renders at 100% with no OS clipping; the box is the artwork.
            return { mask: 'windows', body: full, layer: full, safeZone: null, shadow: false };
        }
        if (mask === 'web-maskable') {
            return { mask: 'web-maskable', body: full, layer: full, safeZone: px * 0.8, shadow: false };
        }
        if (mask === 'web') {
            return { mask: 'web', body: full, layer: full, safeZone: null, shadow: false };
        }
        if (mask === 'ios') {
            return { mask: 'ios', body: full, layer: full, safeZone: null, shadow: false };
        }
        if (mask === 'legacy') {
            return { mask: 'square', body: full, layer: full, safeZone: null, shadow: false };
        }
        if (mask === 'inspection') {
            // The crop inspection is the Android adaptive editing surface: it must
            // show the same 108 dp grid / 72 dp visible viewport the OEM cards use,
            // or a transform tuned to fill the circle would spill outside it here.
            const adaptive = this.computeAdaptiveIconLayout(px, this.adaptiveShapeForMask(this.iconInspectionShape()));
            return {
                mask: 'square',
                body: full,
                layer: adaptive.layer,
                safeZone: adaptive.safeZone,
                visibleFrame: adaptive.viewport.width / adaptive.layer.width,
                shadow: false
            };
        }
        // Android adaptive: the OEM mask shows 72 of the 108 dp layer grid.
        const layout = this.computeAdaptiveIconLayout(px, this.adaptiveShapeForMask(mask));
        return {
            mask: layout.shape,
            body: layout.viewport,
            layer: layout.layer,
            safeZone: layout.safeZone,
            // The visible window is 72 of the 108 dp grid the layer covers, so a
            // `scale` of 100% must resolve to the viewport, not the whole grid.
            visibleFrame: layout.viewport.width / layout.layer.width,
            shadow: false
        };
    }

    /**
     * True Android Adaptive geometry for a `size × size` card.
     *
     * `grid` is the 108 dp layer grid (the whole card). `viewport` is the 72 dp
     * visible mask (66.67% of the grid, centred). `layer` is the rect each
     * adaptive layer is authored into: the 108 dp grid drawn at 1.5× the visible
     * viewport, i.e. the layer spills past the mask edges exactly as Android
     * crops it. `safeZone` is that same 72 dp diameter, exposed for the guide.
     */
    computeAdaptiveIconLayout(size, shape = 'circle') {
        const gridDiameter = 108;
        const viewportDiameter = 72;
        const scale = size / gridDiameter;
        const grid = { x: 0, y: 0, width: size, height: size };
        const viewportSize = viewportDiameter * scale;
        const viewport = {
            x: (size - viewportSize) / 2,
            y: (size - viewportSize) / 2,
            width: viewportSize,
            height: viewportSize
        };
        const bleed = 18 * scale;
        return {
            shape,
            grid,
            viewport,
            safeZone: viewportSize,
            bleed,
            zoom: gridDiameter / viewportDiameter,
            layer: { x: -bleed, y: -bleed, width: size + bleed * 2, height: size + bleed * 2 }
        };
    }

    /**
     * The OEM shape the crop-inspection surface clips to. The inspection is the
     * Android adaptive editing surface, so it uses the circle by default — the
     * same geometry the Pixel card and the 72 dp safe-zone guide use.
     */
    iconInspectionShape() {
        return 'circle';
    }

    /** Maps a preview mask label onto its Android adaptive OEM shape family. */
    adaptiveShapeForMask(mask) {
        switch (mask) {
            case 'samsung':
            case 'generic-square':
                return 'rounded-square';
            case 'xiaomi':
                return 'squircle';
            case 'teardrop':
                return 'teardrop';
            default:
                return 'circle';
        }
    }

    /**
     * Apple-style continuous "squircle". A pure superellipse (|x|^n + |y|^n = 1)
     * for n ≈ 5 approximates Apple's curve far more faithfully than a quadratic
     * rounded rectangle, which is what made the old preview read as a soft box.
     */
    traceSuperellipse(context, x, y, width, height, exponent = 5) {
        const n = Math.max(2, Number(exponent) || 5);
        const a = width / 2;
        const b = height / 2;
        const cx = x + a;
        const cy = y + b;
        const steps = 180;
        context.beginPath();
        for (let i = 0; i <= steps; i += 1) {
            const theta = (i / steps) * Math.PI * 2;
            const cos = Math.cos(theta);
            const sin = Math.sin(theta);
            const px = cx + a * Math.sign(cos) * Math.pow(Math.abs(cos), 2 / n);
            const py = cy + b * Math.sign(sin) * Math.pow(Math.abs(sin), 2 / n);
            if (i === 0) context.moveTo(px, py);
            else context.lineTo(px, py);
        }
        context.closePath();
    }

    /** Rounded square with a uniform corner radius (Xiaomi / Oppo ≈ 22%). */
    traceRoundedSquarePath(context, x, y, width, height, radiusRatio = 0.22) {
        const radius = Math.min(width, height) * radiusRatio;
        this.roundedRectPath(context, x, y, width, height, radius);
    }

    /** Apple iOS/macOS continuous squircle, radius ≈ 22.37% of the icon width. */
    traceSquirclePath(context, x, y, width, height) {
        this.traceSuperellipse(context, x, y, width, height, 5);
    }

    /**
     * Android "teardrop" OEM mask: three rounded corners with the bottom-right
     * corner square. Every coordinate is derived from the box, not hardcoded.
     */
    traceTeardropPath(context, x, y, width, height, radiusRatio = 0.5) {
        const r = Math.min(width, height) * radiusRatio;
        const right = x + width;
        const bottom = y + height;
        context.beginPath();
        context.moveTo(x + r, y);
        // Top-right rounds; the bottom-right corner stays sharp (draw straight
        // into it), and the two left corners round again.
        context.arcTo(right, y, right, bottom, r);
        context.lineTo(right, bottom);
        context.lineTo(x + r, bottom);
        context.arcTo(x, bottom, x, y, r);
        context.arcTo(x, y, right, y, r);
        context.closePath();
    }

    /** Traces one platform mask on the current path, using `layout.body` bounds. */
    traceIconMask(context, size, mask, body) {
        const box = body || { x: 0, y: 0, width: size, height: size };
        if (mask === 'circle') {
            context.beginPath();
            context.arc(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, 0, Math.PI * 2);
            return;
        }
        if (mask === 'squircle') {
            this.traceSquirclePath(context, box.x, box.y, box.width, box.height);
            return;
        }
        if (mask === 'rounded-square') {
            this.traceRoundedSquarePath(context, box.x, box.y, box.width, box.height, 0.22);
            return;
        }
        if (mask === 'teardrop') {
            this.traceTeardropPath(context, box.x, box.y, box.width, box.height, 0.5);
            return;
        }
        if (mask === 'pixel') {
            context.beginPath();
            context.arc(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, 0, Math.PI * 2);
            return;
        }
        if (mask === 'ios' || mask === 'macos') {
            this.traceSquirclePath(context, box.x, box.y, box.width, box.height);
            return;
        }
        // windows / web / legacy / inspection: no forced mask.
        context.beginPath();
        context.rect(box.x, box.y, box.width, box.height);
    }

    /** Dashed 72 dp / 66.67% safe-zone circle inside the visible viewport. */
    drawIconSafeZoneGuide(context, size, mask) {
        if (typeof document === 'undefined') return;
        const checkbox = document.getElementById('showIconSafeZoneCheckbox');
        if (checkbox && checkbox.checked === false) return;
        const layout = this.computeIconPreviewLayout(mask, size);
        if (!layout.safeZone) return;
        const radius = layout.safeZone / 2;
        const cx = size / 2;
        const cy = size / 2;
        context.save();
        const dash = Math.max(3, radius * 0.09);
        context.setLineDash([dash, dash * 0.7]);
        context.lineWidth = Math.max(1, radius * 0.02);
        context.strokeStyle = 'rgba(255, 255, 255, .85)';
        context.beginPath();
        context.arc(cx, cy, Math.max(0.5, radius), 0, Math.PI * 2);
        context.stroke();
        context.restore();
    }

    /** Subtle macOS drop shadow beneath the 824 px body. */
    drawIconDropShadow(context, size, layout) {
        if (!layout.shadow) return;
        context.save();
        context.shadowColor = 'rgba(0, 0, 0, .35)';
        context.shadowBlur = size * 0.04;
        context.shadowOffsetY = size * 0.015;
        context.fillStyle = 'rgba(0, 0, 0, .001)';
        this.traceSquirclePath(context, layout.body.x, layout.body.y, layout.body.width, layout.body.height);
        context.fill();
        context.restore();
    }

    /**
     * Filters the launcher cards down to one platform, or shows them all.
     * `all` keeps every card; `android` keeps the adaptive OEM shapes plus the
     * legacy/themed cards; the rest map to their single platform tile. Cards
     * that are hidden also skip their canvas repaint, so a filtered view stays
     * cheap on every transform edit.
     */
    applyIconPreviewPlatform(platform) {
        const value = platform || 'all';
        this.iconStudioState.iconPreviewPlatform = value;
        const grid = document.getElementById('iconPreviewGrid');
        if (grid) grid.dataset.previewPlatform = value;
        let visible = 0;
        document.querySelectorAll('.is-launcher-card').forEach(card => {
            const cardPlatform = card.dataset.launcherPlatform || 'android';
            const show = value === 'all'
                || (value === 'android' ? cardPlatform === 'android' : cardPlatform === value);
            card.hidden = !show;
            if (show) visible += 1;
        });
        if (grid) grid.dataset.previewPlatformVisible = String(visible);
        // The sliders now edit the newly active platform, so their values and
        // the link-state badge must follow the tab.
        this.syncIconTransformControls();
        this.renderIconStudio();
    }

    /* --- Gradient helpers (pure, canvas-free so they stay testable) --------- */

    clampGradientAngle(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return 0;
        const wrapped = Math.round(numeric) % 360;
        return wrapped < 0 ? wrapped + 360 : wrapped;
    }

    clampGradientPosition(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return 0;
        return Math.min(100, Math.max(0, Math.round(numeric)));
    }

    /** Converts a CSS-style angle (0deg = bottom to top, clockwise) into gradient endpoints. */
    computeGradientEndpoints(angleDeg, size) {
        const angle = this.clampGradientAngle(angleDeg);
        const radians = angle * Math.PI / 180;
        const dx = Math.sin(radians);
        const dy = -Math.cos(radians);
        const half = size / 2;
        const span = Math.abs(dx) * size + Math.abs(dy) * size;
        const lineLength = span / 2;
        return {
            x0: half - dx * lineLength,
            y0: half - dy * lineLength,
            x1: half + dx * lineLength,
            y1: half + dy * lineLength
        };
    }

    /** Clamps stop positions and exposes them as canvas-ready color stops. */
    normalizeGradientStops(stops) {
        return (stops || []).map(stop => ({
            id: stop.id,
            color: /^#[0-9a-f]{6}$/i.test(stop.color || '') ? stop.color.toUpperCase() : '#FFFFFF',
            position: this.clampGradientPosition(stop.position)
        }));
    }

    gradientCssPreview(stops, angleDeg) {
        const normalized = this.normalizeGradientStops(stops);
        const list = normalized.map(stop => `${stop.color} ${stop.position}%`).join(', ');
        return `linear-gradient(${this.clampGradientAngle(angleDeg)}deg, ${list})`;
    }

    setGradientAngle(value) {
        const angle = this.clampGradientAngle(value);
        this.iconStudioState.gradientAngle = angle;
        const range = document.getElementById('iconGradientAngleInput');
        if (range && !this.isGradientPositionSliderActive(range)) range.value = String(angle);
        const text = document.getElementById('iconGradientAngleText');
        if (text && document.activeElement !== text) text.value = String(angle);
        this.iconStudioState.dirty = true;
        this.requestIconStudioRender();
    }

    addGradientStop() {
        const stops = this.iconStudioState.gradientStops;
        if (stops.length >= 8) return;
        const last = stops[stops.length - 1];
        const start = last ? last.position : 0;
        this.iconStudioState.gradientStopSequence += 1;
        stops.push({
            id: `stop-${this.iconStudioState.gradientStopSequence}`,
            color: last ? last.color : '#FFFFFF',
            position: this.clampGradientPosition(start + (100 - start) / 2)
        });
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
    }

    removeGradientStop(stopId) {
        const stops = this.iconStudioState.gradientStops;
        if (stops.length <= 2) return;
        const index = stops.findIndex(stop => stop.id === stopId);
        if (index === -1) return;
        stops.splice(index, 1);
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
    }

    moveGradientStop(stopId, delta) {
        const stops = this.iconStudioState.gradientStops;
        const index = stops.findIndex(stop => stop.id === stopId);
        const target = index + delta;
        if (index === -1 || target < 0 || target >= stops.length) return;
        const [moved] = stops.splice(index, 1);
        stops.splice(target, 0, moved);
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
    }

    updateGradientStopColor(stopId, rawColor) {
        const stop = this.iconStudioState.gradientStops.find(item => item.id === stopId);
        if (!stop) return;
        const hex = String(rawColor || '').trim();
        const valid = /^#[0-9a-f]{6}$/i.test(hex);
        stop.color = valid ? hex.toUpperCase() : stop.color;
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.requestIconStudioRender();
    }

    updateGradientStopPosition(stopId, value) {
        const stop = this.iconStudioState.gradientStops.find(item => item.id === stopId);
        if (!stop) return;
        stop.position = this.clampGradientPosition(value);
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        // Live preview on every tick, coalesced to one paint per animation frame so a
        // fast drag never queues a full canvas re-render per pointer event.
        this.requestIconStudioRender();
    }

    /** Reconciles stop rows by id so typing in a hex field never loses focus. */
    syncGradientStopRows() {
        const list = document.getElementById('iconGradientStopList');
        if (!list || !this.iconStudioState) return;
        const stops = this.iconStudioState.gradientStops;
        const active = document.activeElement;
        const activeStopId = active?.dataset?.stopField ? active.closest('.is-gradient-stop')?.dataset.stopId : null;
        const activeField = active?.dataset?.stopField || null;
        const selectionStart = activeStopId && activeField ? active.selectionStart : null;

        stops.forEach((stop, index) => {
            let row = list.querySelector(`.is-gradient-stop[data-stop-id="${stop.id}"]`);
            if (!row) {
                row = document.createElement('div');
                row.className = 'is-gradient-stop';
                row.dataset.stopId = stop.id;
                row.innerHTML = this.gradientStopRowHtml(stop);
                this.bindGradientStopRow(row, stop.id);
            }
            const colorInput = row.querySelector('input[data-stop-field="color"]');
            const hexInput = row.querySelector('input[data-stop-field="hex"]');
            const positionInput = row.querySelector('input[data-stop-field="position"]');
            const positionOutput = row.querySelector('output[data-stop-field="position"]');
            if (colorInput && colorInput.value.toUpperCase() !== stop.color) colorInput.value = stop.color;
            if (hexInput && document.activeElement !== hexInput) hexInput.value = stop.color;
            if (hexInput) {
                // Render-time validation must not flag an untouched field: empty means
                // "not chosen yet", so only a non-empty value that fails to parse is
                // marked invalid.
                const rawHex = hexInput.value.trim();
                hexInput.classList.toggle('is-invalid', rawHex.length > 0 && !/^#[0-9a-f]{6}$/i.test(rawHex));
            }
            // Never write `.value` back onto the range input the user is actively
            // dragging: in Chromium/Electron a programmatic value write on an
            // actively-dragged range aborts the drag session, so the thumb starts to
            // move and then "drops". The user's own `input` events keep state in sync,
            // and `change` re-syncs once the gesture ends, so skipping the write is safe.
            if (positionInput && !this.isGradientPositionSliderActive(positionInput)) {
                if (positionInput.value !== String(stop.position)) positionInput.value = String(stop.position);
            }
            if (positionOutput) {
                const label = `${stop.position}%`;
                if (positionOutput.textContent !== label) positionOutput.textContent = label;
            }
            const up = row.querySelector('.is-gradient-stop-up');
            const down = row.querySelector('.is-gradient-stop-down');
            const remove = row.querySelector('.is-gradient-stop-remove');
            if (up) up.disabled = index === 0;
            if (down) down.disabled = index === stops.length - 1;
            if (remove) remove.disabled = stops.length <= 2;
            const ordinal = row.querySelector('.is-gradient-stop-index');
            if (ordinal) {
                const label = String(index + 1);
                if (ordinal.textContent !== label) ordinal.textContent = label;
            }
            // Only touch the DOM when the row is new or out of order. Re-appending a
            // live row re-parents it and makes the browser abort an in-progress
            // slider drag, so the user perceives the range input as "stuck".
            if (list.children[index] !== row) {
                list.insertBefore(row, list.children[index] || null);
            }
        });

        [...list.querySelectorAll('.is-gradient-stop')].forEach(row => {
            if (!stops.some(stop => stop.id === row.dataset.stopId)) row.remove();
        });

        const addButton = document.getElementById('addGradientStopBtn');
        if (addButton) addButton.disabled = stops.length >= 8;

        if (activeStopId && activeField) {
            const restored = list.querySelector(
                `.is-gradient-stop[data-stop-id="${activeStopId}"] input[data-stop-field="${activeField}"]`
            );
            if (restored && document.activeElement !== restored) {
                restored.focus();
                if (selectionStart !== null && typeof restored.setSelectionRange === 'function') {
                    try { restored.setSelectionRange(selectionStart, selectionStart); } catch { /* unsupported input type */ }
                }
            }
        }
    }

    /**
     * True while a gradient position range input is the user's active drag target.
     * A range input is "being dragged" when it holds focus (the pointer grabbed the
     * thumb) and we have not yet seen the matching pointerup/change. We track the
     * specific element so unrelated sliders are unaffected.
     */
    isGradientPositionSliderActive(slider) {
        if (!slider) return false;
        if (this.gradientStopDragSlider === slider) return true;
        const active = document.activeElement;
        return active === slider && this.gradientStopPointerDown === true;
    }

    beginGradientStopDrag(slider) {
        this.gradientStopDragSlider = slider;
        this.gradientStopPointerDown = true;
    }

    endGradientStopDrag(slider) {
        if (slider && this.gradientStopDragSlider === slider) this.gradientStopDragSlider = null;
        this.gradientStopPointerDown = false;
        // Re-sync the slider from state now that the gesture is over.
        this.syncGradientStopRows();
    }

    gradientStopRowHtml(stop) {
        return [
            `<span class="is-gradient-stop-index mono" aria-hidden="true"></span>`,
            `<input type="color" data-stop-field="color" value="${stop.color}" aria-label="Stop color">`,
            `<input type="text" data-stop-field="hex" class="mono" value="${stop.color}" maxlength="7" aria-label="Stop hex">`,
            `<input type="range" data-stop-field="position" min="0" max="100" step="1" value="${stop.position}" aria-label="Stop position">`,
            `<output data-stop-field="position">${stop.position}%</output>`,
            `<span class="is-gradient-stop-actions">`,
            `<button type="button" class="is-gradient-stop-up" aria-label="Move stop up"><i class="fas fa-arrow-up"></i></button>`,
            `<button type="button" class="is-gradient-stop-down" aria-label="Move stop down"><i class="fas fa-arrow-down"></i></button>`,
            `<button type="button" class="is-gradient-stop-remove" aria-label="Remove stop"><i class="fas fa-times"></i></button>`,
            `</span>`
        ].join('');
    }

    bindGradientStopRow(row, stopId) {
        row.querySelector('input[data-stop-field="color"]')?.addEventListener('input', event => {
            this.updateGradientStopColor(stopId, event.target.value);
        });
        const hexInput = row.querySelector('input[data-stop-field="hex"]');
        hexInput?.addEventListener('input', event => {
            const raw = event.target.value.trim();
            event.target.classList.toggle('is-invalid', !/^#[0-9a-f]{6}$/i.test(raw));
            if (/^#[0-9a-f]{6}$/i.test(raw)) this.updateGradientStopColor(stopId, raw);
        });
        hexInput?.addEventListener('blur', event => {
            const stop = this.iconStudioState.gradientStops.find(item => item.id === stopId);
            if (stop) event.target.value = stop.color;
        });
        const positionSlider = row.querySelector('input[data-stop-field="position"]');
        positionSlider?.addEventListener('pointerdown', () => this.beginGradientStopDrag(positionSlider));
        positionSlider?.addEventListener('pointerup', () => this.endGradientStopDrag(positionSlider));
        positionSlider?.addEventListener('pointercancel', () => this.endGradientStopDrag(positionSlider));
        // Keyboard focus also counts as active while the pointer is down; keep the
        // drag flag in sync for keyboard-driven changes via `change`.
        positionSlider?.addEventListener('change', () => this.endGradientStopDrag(positionSlider));
        positionSlider?.addEventListener('blur', () => {
            if (this.gradientStopDragSlider === positionSlider) this.endGradientStopDrag(positionSlider);
        });
        positionSlider?.addEventListener('input', event => {
            this.updateGradientStopPosition(stopId, event.target.value);
        });
        row.querySelector('.is-gradient-stop-up')?.addEventListener('click', () => this.moveGradientStop(stopId, -1));
        row.querySelector('.is-gradient-stop-down')?.addEventListener('click', () => this.moveGradientStop(stopId, 1));
        row.querySelector('.is-gradient-stop-remove')?.addEventListener('click', () => this.removeGradientStop(stopId));
    }

    /** Paints the raw gradient strip. Uses true CSS math on a non-square box. */
    drawGradientStrip(canvas) {
        const context = canvas.getContext('2d');
        if (!context) return;
        const width = canvas.width;
        const height = canvas.height;
        const stops = this.normalizeGradientStops(this.iconStudioState.gradientStops);
        context.clearRect(0, 0, width, height);
        if (!stops.length) return;
        const angle = this.clampGradientAngle(this.iconStudioState.gradientAngle);
        const radians = angle * Math.PI / 180;
        const dx = Math.sin(radians);
        const dy = -Math.cos(radians);
        const lineLength = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
        const gradient = context.createLinearGradient(
            width / 2 - dx * lineLength,
            height / 2 - dy * lineLength,
            width / 2 + dx * lineLength,
            height / 2 + dy * lineLength
        );
        stops.forEach(stop => gradient.addColorStop(stop.position / 100, stop.color));
        context.fillStyle = gradient;
        context.fillRect(0, 0, width, height);
    }

    /** Paints the gradient into a square canvas using CSS-equivalent angle math. */
    drawGradientLayer(context, size) {
        const stops = this.normalizeGradientStops(this.iconStudioState.gradientStops);
        if (!stops.length) {
            context.fillStyle = this.iconStudioState.backgroundColor;
            context.fillRect(0, 0, size, size);
            return;
        }
        const { x0, y0, x1, y1 } = this.computeGradientEndpoints(this.iconStudioState.gradientAngle, size);
        const gradient = context.createLinearGradient(x0, y0, x1, y1);
        stops.forEach(stop => gradient.addColorStop(stop.position / 100, stop.color));
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
    }

    drawIconBackground(context, size, layout) {
        const box = layout?.layer || { x: 0, y: 0, width: size, height: size };
        const source = this.iconStudioState.backgroundMode === 'image'
            ? this.iconStudioState.backgroundImage
            : null;
        context.save();
        context.translate(box.x, box.y);
        if (this.iconStudioState.backgroundMode === 'gradient') {
            this.drawGradientLayer(context, box.width, box.height);
        } else {
            context.fillStyle = this.iconStudioState.backgroundColor;
            context.fillRect(0, 0, box.width, box.height);
        }
        if (source) {
            const image = source.image;
            if (image && image.width) {
                const baseScale = this.iconStudioState.backgroundFit === 'contain'
                    ? Math.min(box.width / image.width, box.height / image.height)
                    : Math.max(box.width / image.width, box.height / image.height);
                const scale = baseScale * this.iconStudioState.backgroundScale / 100;
                const width = image.width * scale;
                const height = image.height * scale;
                const x = (box.width - width) / 2 + box.width * this.iconStudioState.backgroundOffsetX / 100;
                const y = (box.height - height) / 2 + box.height * this.iconStudioState.backgroundOffsetY / 100;
                context.drawImage(image, x, y, width, height);
            }
        }
        context.restore();
    }

    drawMonochromeLayer(context, size, color) {
        const source = this.iconStudioState.monochrome || this.iconStudioState.foreground;
        if (!source) return;
        const layer = document.createElement('canvas');
        layer.width = size;
        layer.height = size;
        const layerContext = layer.getContext('2d');
        this.drawIconForeground(layerContext, size, source.image);
        layerContext.globalCompositeOperation = 'source-in';
        layerContext.fillStyle = color;
        layerContext.fillRect(0, 0, size, size);
        context.drawImage(layer, 0, 0);
    }

    roundedRectPath(context, x, y, width, height, radius) {
        const r = Math.min(radius, width / 2, height / 2);
        context.beginPath();
        context.moveTo(x + r, y);
        context.lineTo(x + width - r, y);
        context.quadraticCurveTo(x + width, y, x + width, y + r);
        context.lineTo(x + width, y + height - r);
        context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
        context.lineTo(x + r, y + height);
        context.quadraticCurveTo(x, y + height, x, y + height - r);
        context.lineTo(x, y + r);
        context.quadraticCurveTo(x, y, x + r, y);
        context.closePath();
    }

    drawIconForeground(context, size, image, layout, transform) {
        const box = layout?.layer || { x: 0, y: 0, width: size, height: size };
        const t = transform || this.resolveIconTransform(layout?.platform || 'all');
        const scale = t.scale / 100;
        // `scale` is a percentage of the platform's visible window, so it is
        // reduced by the window's share of the layer frame. On Android adaptive
        // the layer is the 108 dp grid while only the central 72 dp shows, so a
        // 100% logo fills the visible circle instead of being cropped to it.
        const visibleFrame = Number.isFinite(layout?.visibleFrame) ? layout.visibleFrame : 1;
        const drawSize = box.width * scale * visibleFrame;
        const x = box.x + (box.width - drawSize) / 2 + box.width * t.offsetX / 100;
        const y = box.y + (box.height - drawSize) / 2 + box.height * t.offsetY / 100;
        context.drawImage(image, x, y, drawSize, drawSize);
    }

    updateIconValidationChecklist() {
        const source = this.iconStudioState.foreground;
        const checks = {
            png: source ? 'pass' : 'idle',
            size: source ? 'pass' : 'idle',
            weight: source ? 'pass' : 'idle',
            alpha: !source ? 'idle' : source.analysis.hasTransparency ? 'pass' : 'warn',
            safe: !source ? 'idle' : this.isIconInsideSafeZone() ? 'pass' : 'warn',
            'ios-alpha': source ? 'pass' : 'idle'
        };
        Object.entries(checks).forEach(([name, status]) => {
            const row = document.querySelector(`[data-check="${name}"]`);
            if (!row) return;
            row.classList.remove('is-pass', 'is-warn', 'is-fail');
            if (status !== 'idle') row.classList.add(`is-${status}`);
            const icon = row.querySelector('i');
            if (icon) icon.className = status === 'pass'
                ? 'fas fa-circle-check'
                : status === 'warn' ? 'fas fa-triangle-exclamation' : 'fas fa-circle';
        });
    }

    isIconInsideSafeZone() {
        const bounds = this.iconStudioState.foreground?.analysis.bounds;
        if (!bounds) return false;
        const scale = this.iconStudioState.scale / 100;
        const offsetX = this.iconStudioState.offsetX / 100;
        const offsetY = this.iconStudioState.offsetY / 100;
        const transformed = {
            left: 0.5 + offsetX + (bounds.left - 0.5) * scale,
            right: 0.5 + offsetX + (bounds.right - 0.5) * scale,
            top: 0.5 + offsetY + (bounds.top - 0.5) * scale,
            bottom: 0.5 + offsetY + (bounds.bottom - 0.5) * scale
        };
        const safeMin = 18 / 108;
        const safeMax = 1 - safeMin;
        return transformed.left >= safeMin && transformed.top >= safeMin
            && transformed.right <= safeMax && transformed.bottom <= safeMax;
    }

    openIconReview() {
        if (!this.iconStudioState.foreground) return;
        const selection = this.getIconDeploySelection();
        const android = selection.android;
        const ios = selection.ios;
        const mode = this.isIconNativeMode() ? 'native' : 'packages';
        const items = [];
        if (android) {
            items.push(mode === 'native'
                ? 'Android: 5 legacy densities + round icons + adaptive foreground + v26 XML'
                : 'Android: assets/air_flutter_icon masters + flutter_launcher_icons config');
            items.push(this.iconStudioState.backgroundMode === 'image'
                ? 'Adaptive background: processed PNG layer'
                : this.iconStudioState.backgroundMode === 'gradient'
                    ? `Adaptive background: ${this.iconStudioState.gradientStops.length}-stop gradient @ ${this.iconStudioState.gradientAngle}deg`
                    : `Adaptive background: ${this.iconStudioState.backgroundColor}`);
            items.push(this.iconStudioState.monochrome
                ? 'Themed icon: custom monochrome layer'
                : 'Themed icon: foreground alpha fallback');
        }
        if (ios) items.push(mode === 'native' ? 'iOS: complete AppIcon.appiconset + Contents.json' : 'iOS: opaque processed master + package config');
        if (selection.windows) {
            items.push(mode === 'native'
                ? 'Windows: windows/runner/resources/app_icon.ico with 16, 24, 32, 48, 64, 128 and 256 px entries'
                : 'Windows: baked master + windows block (generate, icon_size 256)');
        }
        if (selection.macos) {
            items.push(mode === 'native'
                ? 'macOS: AppIcon.appiconset with all 10 slots (16–1024 px) + Contents.json'
                : 'macOS: baked master (body baked in) + macos block');
        }
        if (selection.web) {
            items.push(mode === 'native'
                ? 'Web: Icon-192/512, Icon-maskable-192/512, favicon.png, and manifest.json kept in sync'
                : 'Web: baked master + web block; the package rewrites manifest.json');
        }
        if (selection.linux) {
            const dir = document.getElementById('linuxIconDirInput')?.value?.trim() || 'linux/icons';
            items.push(`Linux: PNGs 16–512 into ${dir}/hicolor/<size>x<size>/apps/ — for your .desktop packaging, not wired into the build`);
        }
        if (mode === 'packages') {
            const licon = this.collectLauncherIconsConfig();
            const extra = ['web', 'windows', 'macos']
                .filter(platform => licon[platform]?.generate === true);
            if (extra.length) items.push(`Also generating: ${extra.map(name => name === 'macos' ? 'macOS' : name[0].toUpperCase() + name.slice(1)).join(', ')}`);
            items.push(`Config: ${this.configTargetLabel(this.getIconConfigTarget(), 'flutter_launcher_icons')}`);
            items.push('Command: flutter pub add --dev flutter_launcher_icons && dart run flutter_launcher_icons');
        }
        items.push('Backup: .air-flutter/backups/icons/<timestamp> (latest 5 retained)');
        const list = document.getElementById('iconReviewList');
        if (list) list.innerHTML = items.map(item => `<li>${this.escapeIconStudioHtml(item)}</li>`).join('');
        const summary = document.getElementById('iconReviewSummary');
        if (summary) {
            const labels = { android: 'Android', ios: 'iOS', windows: 'Windows', macos: 'macOS', web: 'Web', linux: 'Linux' };
            const names = Object.keys(selection).filter(platform => selection[platform])
                .map(platform => labels[platform] || platform);
            const target = names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join(' and ');
            summary.textContent = `${target || 'No platform'} · ${mode === 'native' ? 'Direct native assets' : 'Flutter package mode'}`;
        }
        const panel = document.getElementById('iconReviewPanel');
        if (panel) {
            panel.hidden = false;
            panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    closeIconReview() {
        const panel = document.getElementById('iconReviewPanel');
        if (panel) panel.hidden = true;
    }

    async applyIconStudio() {
        if (!this.iconStudioState.foreground || this.iconStudioState.applying) return;
        this.iconStudioState.applying = true;
        this.updateIconApplyAvailability();
        const confirmButton = document.getElementById('confirmIconApplyBtn');
        if (confirmButton) {
            confirmButton.disabled = true;
            confirmButton.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Preparing assets…';
        }
        this.setIconStatus('Rendering final assets from the approved preview...', 'info');
        try {
            const variantActive = this.isVariantAppearanceActive();
            const activeAppearance = this.normalizeIconAppearance(this.iconStudioState.activeAppearance);
            // A Dark/Tinted appearance is iOS-only: Android keeps its themed icon and
            // the desktop/web targets have no appearance concept, so a variant apply
            // never touches them.
            const selection = this.getIconDeploySelection();
            const applyAndroid = !variantActive && selection.android;
            const applyIos = selection.ios;
            const applyWindows = !variantActive && selection.windows;
            const applyMacos = !variantActive && selection.macos;
            const applyWeb = !variantActive && selection.web;
            const applyLinux = !variantActive && selection.linux;
            const mode = this.isIconNativeMode() ? 'native' : 'packages';
            const gradientMode = this.iconStudioState.backgroundMode === 'gradient';
            const backgroundRaster = gradientMode
                || (this.iconStudioState.backgroundMode === 'image' && Boolean(this.iconStudioState.backgroundImage));
            const fallbackColor = gradientMode
                ? (this.iconStudioState.gradientStops[0]?.color || this.iconStudioState.backgroundColor)
                : this.iconStudioState.backgroundColor;
            const payload = {
                mode,
                applyAndroid,
                applyIos,
                applyWindows,
                applyMacos,
                applyWeb,
                applyLinux,
                linuxIconDir: document.getElementById('linuxIconDirInput')?.value?.trim() || undefined,
                backgroundColorHex: fallbackColor,
                configTarget: this.getIconConfigTarget(),
                record: {
                    backgroundMode: this.iconStudioState.backgroundMode,
                    gradientStops: this.iconStudioState.gradientStops.map(stop => ({ color: stop.color, position: stop.position })),
                    gradientAngle: this.iconStudioState.gradientAngle,
                    foregroundBase64: this.iconStudioState.foreground?.dataUrl,
                    backgroundBase64: this.iconStudioState.backgroundMode === 'image'
                        ? this.iconStudioState.backgroundImage?.dataUrl
                        : undefined,
                    monochromeBase64: this.iconStudioState.monochrome?.dataUrl,
                    // Persist the appearance artwork so Dark/Tinted survive a reload
                    // and stay independently re-editable.
                    appearanceSlots: this.collectAppearanceRecord()
                }
            };
            if (applyAndroid) {
                payload.legacyIcons = this.generateAndroidIconSet(false);
                payload.adaptiveForegroundIcons = this.generateAndroidIconSet(true);
                payload.adaptiveMonochromeIcons = this.generateAndroidLayerSet('monochrome');
                payload.androidLegacyMasterBase64 = this.renderIconExport(1024, 'legacy');
                payload.androidForegroundMasterBase64 = this.renderIconExport(1024, 'foreground');
                payload.androidMonochromeMasterBase64 = this.renderIconExport(1024, 'monochrome');
                if (backgroundRaster) {
                    payload.adaptiveBackgroundIcons = this.generateAndroidLayerSet('background');
                    payload.androidBackgroundMasterBase64 = this.renderIconExport(1024, 'background');
                }
            }
            if (applyIos) {
                // The base catalog is always written so the default icon survives a
                // variant apply; the variant adds its own appearance-tagged set.
                payload.iosIcons = this.generateIosIconSet('default');
                payload.iosMasterBase64 = this.renderIconExport(1024, 'ios', 'default');
                if (variantActive) {
                    if (activeAppearance === 'dark') payload.iosDarkIcons = this.generateIosIconSet('dark');
                    else payload.iosTintedIcons = this.generateIosIconSet('tinted');
                }
            }
            if (applyWindows) payload.windowsIcons = this.generateWindowsIcons();
            if (applyMacos) payload.macosIcons = this.generateMacosIcons();
            if (applyWeb) payload.webIcons = this.generateWebIcons();
            if (applyLinux) payload.linuxIcons = this.generateLinuxIcons();
            if (mode === 'packages') {
                payload.launcherIconsConfig = this.applyDeploySelectionToConfig(this.collectLauncherIconsConfig());
                // Per-platform baked 1024×1024 masters, each carrying its own
                // transform, plus the paths the config now references.
                payload.platformBakedIcons = this.collectPlatformBakedIcons();
                payload.platformBakePaths = this.platformBakePaths;
                // Only paths the live sources carry are eligible for reuse. A source
                // chosen from the project keeps its real file path; a fresh upload has
                // none, so the studio regenerates its master instead of reusing a
                // stale path an older config happened to mention.
                payload.reusePaths = this.collectIconReusePaths();
            }
            // Per-platform artwork picks, so the domain stores each platform's own
            // image (or the project path it came from) next to the sidecar.
            payload.platformArtwork = this.collectPlatformArtworkPayload('icon');
            this.sendMessage('applyIconStudio', payload);
        } catch (error) {
            this.iconStudioState.applying = false;
            this.updateIconApplyAvailability();
            if (confirmButton) {
                confirmButton.disabled = false;
                confirmButton.textContent = 'Generate & Apply';
            }
            this.setIconStatus(error instanceof Error ? error.message : String(error), 'error');
        }
    }

    generateAndroidIconSet(foregroundOnly) {
        const definitions = [
            ['mdpi', foregroundOnly ? 108 : 48],
            ['hdpi', foregroundOnly ? 162 : 72],
            ['xhdpi', foregroundOnly ? 216 : 96],
            ['xxhdpi', foregroundOnly ? 324 : 144],
            ['xxxhdpi', foregroundOnly ? 432 : 192]
        ];
        return definitions.map(([density, size]) => ({
            density,
            base64Png: this.renderIconExport(size, foregroundOnly ? 'foreground' : 'legacy')
        }));
    }

    generateAndroidLayerSet(kind) {
        const definitions = [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]];
        return definitions.map(([density, size]) => ({ density, base64Png: this.renderIconExport(size, kind) }));
    }

    generateIosIconSet(appearance = 'default') {
        const suffix = appearance === 'default' ? '' : `-${appearance}`;
        const definitions = [
            ['Icon-App-20x20@2x.png', 'iphone', '20x20', '2x', 40],
            ['Icon-App-20x20@3x.png', 'iphone', '20x20', '3x', 60],
            ['Icon-App-29x29@2x.png', 'iphone', '29x29', '2x', 58],
            ['Icon-App-29x29@3x.png', 'iphone', '29x29', '3x', 87],
            ['Icon-App-40x40@2x.png', 'iphone', '40x40', '2x', 80],
            ['Icon-App-40x40@3x.png', 'iphone', '40x40', '3x', 120],
            ['Icon-App-60x60@2x.png', 'iphone', '60x60', '2x', 120],
            ['Icon-App-60x60@3x.png', 'iphone', '60x60', '3x', 180],
            ['Icon-App-20x20@1x.png', 'ipad', '20x20', '1x', 20],
            ['Icon-App-20x20@2x-ipad.png', 'ipad', '20x20', '2x', 40],
            ['Icon-App-29x29@1x.png', 'ipad', '29x29', '1x', 29],
            ['Icon-App-29x29@2x-ipad.png', 'ipad', '29x29', '2x', 58],
            ['Icon-App-40x40@1x.png', 'ipad', '40x40', '1x', 40],
            ['Icon-App-40x40@2x-ipad.png', 'ipad', '40x40', '2x', 80],
            ['Icon-App-76x76@1x.png', 'ipad', '76x76', '1x', 76],
            ['Icon-App-76x76@2x.png', 'ipad', '76x76', '2x', 152],
            ['Icon-App-83.5x83.5@2x.png', 'ipad', '83.5x83.5', '2x', 167],
            ['Icon-App-1024x1024@1x.png', 'ios-marketing', '1024x1024', '1x', 1024]
        ];
        return definitions.map(([filename, idiom, sizeName, scale, pixels]) => ({
            // Variants share the marketing 1024 name across appearances, so a
            // distinct filename per appearance keeps the PNGs from colliding.
            filename: appearance === 'default'
                ? filename
                : filename.replace(/\.png$/, `${suffix}.png`),
            idiom,
            size: sizeName,
            scale,
            base64Png: this.renderIconExport(pixels, 'ios', appearance),
            ...(appearance === 'default' ? {} : { appearance })
        }));
    }

    /**
     * Bakes one platform's `1024×1024` master with an explicit transform.
     *
     * This is the exported twin of the live preview: it calls the very same
     * `drawIconForeground` math the preview cards use, so the baked PNG and the
     * on-screen card are 1:1 by construction. `flattenAlpha` composites the
     * artwork over the background colour, which iOS requires because launcher
     * icons must not carry an alpha channel.
     */
    bakePlatformIcon(size, platform, kind, transform, options = {}) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        const t = transform || this.resolveIconTransform(platform);
        if (options.flattenAlpha) {
            const background = /^#[0-9a-f]{6}$/i.test(this.iconStudioState.backgroundColor || '')
                ? this.iconStudioState.backgroundColor
                : '#FFFFFF';
            context.fillStyle = background;
            context.fillRect(0, 0, size, size);
        }
        if (kind === 'background') {
            this.drawIconBackground(context, size);
            return canvas.toDataURL('image/png');
        }
        if (kind === 'monochrome') {
            this.drawMonochromeLayer(context, size, '#FFFFFF');
            return canvas.toDataURL('image/png');
        }
        if (kind === 'ios' && this.iconStudioState.ios) {
            context.drawImage(this.iconStudioState.ios.image, 0, 0, size, size);
            return canvas.toDataURL('image/png');
        }
        if (kind !== 'foreground') this.drawIconBackground(context, size);
        // The Android adaptive foreground is authored on the 108 dp layer grid and
        // the OS crops it to the central 72 dp viewport, so `scale` is reduced by
        // that same 72/108 share — matching the live adaptive preview exactly.
        const layout = platform === 'android' && kind === 'foreground'
            ? { x: 0, y: 0, width: size, height: size, visibleFrame: 72 / 108 }
            : null;
        this.drawIconForeground(context, size, this.iconSourceFor(platform) || this.iconStudioState.foreground.image, layout, t);
        return canvas.toDataURL('image/png');
    }

    /**
     * The per-platform baked `1024×1024` masters, keyed by platform, with the
     * filename each is written as and the transform baked into it. iOS is
     * flattened over the background colour because it forbids alpha.
     */
    collectPlatformBakedIcons() {
        const state = this.iconStudioState;
        if (!state?.foreground?.image) return {};
        const baked = {};
        // Android uses an opaque-foreground adaptive layer (no flatten: the
        // adaptive foreground is meant to be transparent), iOS is flattened.
        if (state.foreground) {
            baked.android = {
                filename: 'icon_android_fg.png',
                base64Png: this.bakePlatformIcon(1024, 'android', 'foreground', this.resolveIconTransform('android')),
                transform: this.resolveIconTransform('android')
            };
        }
        baked.ios = {
            filename: 'icon_ios.png',
            base64Png: this.bakePlatformIcon(1024, 'ios', 'ios', this.resolveIconTransform('ios'), { flattenAlpha: true }),
            transform: this.resolveIconTransform('ios')
        };
        baked.macos = {
            filename: 'icon_macos.png',
            // The body-bearing bake, so package mode's icon_macos.png is the same
            // artwork the native macOS appiconset writes.
            base64Png: this.bakeMacosIcon(1024),
            transform: this.resolveIconTransform('macos')
        };
        baked.windows = {
            filename: 'icon_windows.png',
            base64Png: this.bakePlatformIcon(1024, 'windows', 'foreground', this.resolveIconTransform('windows')),
            transform: this.resolveIconTransform('windows')
        };
        baked.web = {
            filename: 'icon_web.png',
            base64Png: this.bakePlatformIcon(1024, 'web', 'foreground', this.resolveIconTransform('web')),
            transform: this.resolveIconTransform('web')
        };
        // iOS 18+ appearance masters. Only baked when the user supplied artwork;
        // a variant with no artwork is omitted so its config path stays blank.
        for (const appearance of ['dark', 'tinted']) {
            if (!state.appearanceSlots?.[appearance]?.foreground?.image) continue;
            baked[`ios_${appearance}`] = {
                filename: `icon_ios_${appearance}.png`,
                base64Png: this.bakeAppearanceIcon(1024, appearance, this.resolveIconTransform('ios')),
                transform: this.resolveIconTransform('ios')
            };
        }
        return baked;
    }

    /**
     * Bakes the macOS icon exactly as the macOS preview card shows it.
     *
     * macOS does not mask app icons the way iOS does, so the 824/1024 squircle
     * body has to be part of the artwork or the Dock renders a raw square. Both
     * modes use this bake (native writes it per size, package mode ships the 1024
     * as `icon_macos.png`), so the two cannot drift.
     */
    bakeMacosIcon(size) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) return canvas.toDataURL('image/png');
        const layout = this.computeIconPreviewLayout('macos', size);
        layout.platform = 'macos';
        context.save();
        this.traceIconMask(context, size, 'macos', layout.body);
        context.clip();
        this.drawIconBackground(context, size, layout);
        this.drawIconForeground(context, size, this.iconSourceFor('macos') || this.iconStudioState.foreground.image, layout, this.resolveIconTransform('macos'));
        context.restore();
        // The preview card casts this shadow; keeping it keeps the export 1:1.
        if (layout.shadow) this.drawIconDropShadow(context, size, layout);
        return canvas.toDataURL('image/png');
    }

    /** Windows .ico images: one baked PNG per size Windows chooses from. */
    generateWindowsIcons() {
        return WINDOWS_ICON_SIZES.map(size => ({
            size,
            base64Png: this.bakePlatformIcon(size, 'windows', 'foreground', this.resolveIconTransform('windows'))
        }));
    }

    /** The macOS AppIcon slots. Two slots can share one file (16@2x and 32@1x). */
    generateMacosIcons() {
        const slots = [
            ['app_icon_16.png', 16, 1, 16],
            ['app_icon_32.png', 16, 2, 32],
            ['app_icon_32.png', 32, 1, 32],
            ['app_icon_64.png', 32, 2, 64],
            ['app_icon_128.png', 128, 1, 128],
            ['app_icon_256.png', 128, 2, 256],
            ['app_icon_256.png', 256, 1, 256],
            ['app_icon_512.png', 256, 2, 512],
            ['app_icon_512.png', 512, 1, 512],
            ['app_icon_1024.png', 512, 2, 1024]
        ];
        return slots.map(([filename, size, scale, pixels]) => ({
            filename,
            size,
            scale,
            base64Png: this.bakeMacosIcon(pixels)
        }));
    }

    /**
     * The five web files. The maskable icons carry the same artwork: a maskable
     * icon is the full-bleed image the OS crops to its own shape, which is what
     * flutter_launcher_icons writes too.
     */
    generateWebIcons() {
        const bake = size => this.bakePlatformIcon(size, 'web', 'foreground', this.resolveIconTransform('web'));
        return {
            icon192: bake(192),
            icon512: bake(512),
            maskable192: bake(192),
            maskable512: bake(512),
            favicon: bake(16)
        };
    }

    /** Linux PNGs, baked from the shared transform (Linux has no transform slot). */
    generateLinuxIcons() {
        return [16, 24, 32, 48, 64, 128, 256, 512].map(size => ({
            size,
            base64Png: this.bakePlatformIcon(size, 'all', 'foreground', this.resolveIconTransform('all'))
        }));
    }

    renderIconExport(size, kind, appearance = 'default') {
        const platform = kind === 'ios' ? 'ios' : 'android';
        // A variant appearance carries its own artwork and never flattens: the
        // iOS dark source is expected to be transparent, and the tinted source is
        // a grayscale image the system recolours.
        if (appearance !== 'default') {
            return this.bakeAppearanceIcon(size, appearance, this.resolveIconTransform('ios'));
        }
        return this.bakePlatformIcon(size, platform, kind, this.resolveIconTransform(platform));
    }

    /**
     * Bakes one appearance's `1024×1024` (or density) iOS master from its own
     * artwork, over its own background if one is set. Alpha is preserved: iOS 18
     * dark and tinted artwork are allowed to be transparent.
     */
    bakeAppearanceIcon(size, appearance, transform) {
        const slot = this.iconStudioState.appearanceSlots?.[appearance];
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!slot?.foreground?.image || !context) return canvas.toDataURL('image/png');
        this.drawIconBackground(context, size);
        this.drawIconForeground(context, size, slot.foreground.image, null, transform);
        return canvas.toDataURL('image/png');
    }

    handleIconStudioProjectInfo(message) {
        const label = document.getElementById('iconStudioProjectName');
        if (label) label.textContent = message.error || message.appName || 'Flutter project';
        const previewLabel = document.getElementById('iconPreviewLabelInput');
        if (previewLabel && message.appName) {
            previewLabel.value = message.appName;
            previewLabel.dispatchEvent(new Event('input', { bubbles: true }));
        }
        this.iconStudioState.latestBackupPath = message.latestBackupPath || null;
        const restore = document.getElementById('restoreNativeIconsBtn');
        if (restore) restore.disabled = !message.latestBackupPath;
        if (Array.isArray(message.projectImages)) {
            this.populateProjectImageSelects(message.projectImages);
        }
        if (message.desktopSplashGeometry) {
            this.iconStudioState.desktopSplashGeometry = message.desktopSplashGeometry;
        }
        this.applyPlatformAvailability(message);
        this.applySavedAssets(message);
        this.renderDesktopSplashPreview();
    }

    /**
     * Reflects which platforms the open project actually has.
     *
     * The host sends the full report (targets, folders, reasons, summary); older
     * payloads carry only the two mobile flags, which are treated as before. A
     * platform that is unavailable is unchecked and disabled, and the support line
     * says what can be generated for this project and why the rest cannot.
     */
    applyPlatformAvailability(message) {
        const hasError = Boolean(message.error);
        const report = message.platformReport || null;
        const reported = report?.targets || null;
        const reportedFolders = report?.folders || null;
        const targets = {};
        const folders = {};
        const legacy = {
            android: !hasError && message.hasAndroidTarget !== false,
            ios: !hasError && message.hasIosTarget !== false,
            windows: !hasError && message.hasWindowsTarget === true,
            macos: !hasError && message.hasMacosTarget === true,
            web: !hasError && message.hasWebTarget === true,
            linux: !hasError && message.hasLinuxTarget === true
        };
        Object.keys(legacy).forEach(platform => {
            targets[platform] = hasError
                ? false
                : (typeof reported?.[platform] === 'boolean' ? reported[platform] : legacy[platform]);
            // Without a folder map, a supported platform is assumed to have its
            // folder, so a missing field can never hide a platform that works.
            folders[platform] = hasError
                ? false
                : (typeof reportedFolders?.[platform] === 'boolean' ? reportedFolders[platform] : targets[platform]);
        });
        this.iconStudioState.platformTargets = targets;
        this.iconStudioState.platformFolders = folders;
        this.iconStudioState.platformReasons = report?.reasons || {};
        this.syncPlatformCheckboxStates();

        const note = document.getElementById('deployPlatformNote');
        if (note) {
            const missing = [];
            if (!targets.android) missing.push('Android (no android/app/src/main)');
            if (!targets.ios) missing.push('iOS (no ios/Runner)');
            note.hidden = missing.length === 0;
            note.textContent = missing.length
                ? `This project has no ${missing.join(' or ')} target, so that platform was unchecked.`
                : '';
        }
        const support = document.getElementById('deployPlatformSupport');
        if (support) {
            const summary = hasError
                ? 'Open a Flutter project to see which platforms the studio can generate for.'
                : (report?.summary || this.buildPlatformSupportSummary(targets, folders, this.iconStudioState.platformReasons));
            // The host summary is about availability; the Linux caveat is the panel's
            // job, because it is what the user sees next to the Linux checkbox.
            const linuxNote = !hasError && targets.linux === true ? AirFlutterIconSplashModule.LINUX_ICON_NOTE : '';
            const text = [summary, linuxNote].filter(Boolean).join(' ');
            support.textContent = text;
            support.hidden = !text;
        }
        // If iOS is not a target the appearance bar hides; force the editor back
        // to Default so a stale Dark/Tinted selection cannot block apply.
        if (!targets.ios && this.normalizeIconAppearance(this.iconStudioState.activeAppearance) !== 'default') {
            this.setActiveAppearance('default');
        }
        this.syncIconAppearanceControls();
        this.updateIconApplyAvailability();
    }

    /** Stores the persisted previews and repaints the "Your current assets" cards. */
    applySavedAssets(message) {
        if ('savedIcon' in message || 'savedSplash' in message) {
            this.iconStudioState.savedIcon = message.savedIcon || null;
            this.iconStudioState.savedSplash = message.savedSplash || null;
        }
        this.restorePlatformArtwork(this.iconStudioState.savedIcon?.platformArtworkDataUrls, 'icon');
        this.restorePlatformArtwork(this.iconStudioState.savedSplash?.platformArtworkDataUrls, 'splash');
        this.renderCurrentAssets();
    }

    renderCurrentAssets() {
        const section = document.getElementById('iconSplashCurrentAssets');
        const grid = document.getElementById('currentAssetsGrid');
        const empty = document.getElementById('currentAssetsEmpty');
        const deleteBoth = document.getElementById('deleteBothAssetsBtn');
        if (!section || !grid) return;
        const icon = this.iconStudioState.savedIcon;
        const splash = this.iconStudioState.savedSplash;
        const hasAny = Boolean(icon || splash);
        section.hidden = !hasAny;
        if (empty) empty.hidden = hasAny;
        const hasManagedAsset = [icon, splash].some(record => record && record.source !== 'project');
        if (deleteBoth) deleteBoth.hidden = !hasManagedAsset;
        grid.innerHTML = [
            icon ? this.currentAssetCardHtml('icon', icon) : '',
            splash ? this.currentAssetCardHtml('splash', splash) : ''
        ].join('');
        grid.querySelectorAll('[data-asset-action]').forEach(button => {
            button.addEventListener('click', () => this.handleCurrentAssetAction(button.dataset.assetAction, button.dataset.asset));
        });
    }

    currentAssetCardHtml(asset, record) {
        const isIcon = asset === 'icon';
        const title = isIcon ? 'App icon' : 'Splash screen';
        const thumbnail = this.currentAssetThumbnailDataUrl(asset, record);
        const choices = isIcon ? this.iconRecordChoices(record) : this.splashRecordChoices(record);
        const thumb = thumbnail
            ? `<img src="${thumbnail}" alt="${title} preview" class="is-current-thumb-img">`
            : `<span class="is-current-thumb-fallback"><i class="fas fa-${isIcon ? 'icons' : 'image'}"></i></span>`;
        const isProjectAsset = record.source === 'project';
        return [
            `<article class="is-current-card" data-asset="${asset}">`,
            `<div class="is-current-thumb">${thumb}</div>`,
            `<div class="is-current-body">`,
            `<div class="is-current-head"><strong>${title}</strong><span class="is-current-origin">${isProjectAsset ? 'Existing project asset' : 'Air Flutter asset'}</span><span class="is-current-swatch" style="background:${record.backgroundColorHex}"></span></div>`,
            `<ul class="is-current-list">${choices.map(line => `<li>${this.escapeIconStudioHtml(line)}</li>`).join('')}</ul>`,
            `<div class="is-current-actions">`,
            `<button class="btn btn-quiet btn-xs" type="button" data-asset-action="edit" data-asset="${asset}"><i class="fas fa-pen"></i> Edit</button>`,
            isProjectAsset ? '' : `<button class="btn btn-quiet btn-xs is-danger" type="button" data-asset-action="delete" data-asset="${asset}"><i class="fas fa-trash-can"></i> Delete</button>`,
            `</div></div></article>`
        ].join('');
    }

    currentAssetThumbnailDataUrl(asset, record) {
        if (asset === 'splash') return record.backgroundDataUrl || record.artworkDataUrl || null;
        return record.foregroundDataUrl || null;
    }

    iconRecordChoices(record) {
        if (record.source === 'project') {
            return [
                `Detected from ${record.detectedFrom || 'project files'}`,
                record.foregroundImagePath || 'Native launcher assets',
                `${record.applyAndroid && record.applyIos ? 'Android + iOS' : record.applyAndroid ? 'Android' : 'iOS'} · Modified ${this.formatAssetTimestamp(record.generatedAt)}`
            ];
        }
        const lines = [
            `${record.mode === 'packages' ? 'Flutter package' : 'Direct native'} · ${record.applyAndroid && record.applyIos ? 'Android + iOS' : record.applyAndroid ? 'Android' : 'iOS'}`,
            record.backgroundMode === 'gradient'
                ? `Gradient ${record.gradientStops?.length || 0} stops @ ${record.gradientAngle}°`
                : record.backgroundMode === 'image'
                    ? 'Background image'
                    : `Solid ${record.backgroundColorHex}`,
            `Generated ${this.formatAssetTimestamp(record.generatedAt)}`
        ];
        return lines;
    }

    splashRecordChoices(record) {
        if (record.source === 'project') {
            return [
                `Detected from ${record.detectedFrom || 'project files'}`,
                record.artworkImagePath || 'Native launch assets',
                `${record.fullscreen ? 'Fullscreen' : 'Windowed'} · Modified ${this.formatAssetTimestamp(record.generatedAt)}`
            ];
        }
        const lines = [
            record.useAppIcon ? 'Artwork: app icon foreground' : 'Artwork: dedicated splash image',
            record.splashCornerMode === 'custom'
                ? `Corners: ${Object.values(record.splashCornerRadii || {}).join('% / ')}%`
                : record.splashCornerMode === 'uniform'
                    ? `Corners: ${record.splashUniformRadius || 0}% uniform`
                    : 'Corners: original',
            record.backgroundImagePath ? `Background image (${record.backgroundFit || 'cover'})` : `Solid ${record.backgroundColorHex}`,
            `${record.fullscreen ? 'Fullscreen' : 'Windowed'} · Generated ${this.formatAssetTimestamp(record.generatedAt)}`
        ];
        return lines;
    }

    formatAssetTimestamp(value) {
        if (!value) return 'unknown time';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'unknown time';
        return date.toLocaleString();
    }

    handleCurrentAssetAction(action, asset) {
        if (action === 'delete') {
            this.sendMessage('deleteIconSplashAsset', { asset });
            return;
        }
        if (action === 'edit') {
            if (asset === 'icon') this.hydrateIconFromRecord(this.iconStudioState.savedIcon);
            else this.hydrateSplashFromRecord(this.iconStudioState.savedSplash);
        }
    }

    /**
     * Restores the persisted Dark and Tinted artwork into their slots. Slots are
     * written directly (not through the upload path) so they never leak into the
     * Default appearance, which owns the base fields.
     */
    hydrateAppearancesFromRecord(record) {
        const slots = record?.appearanceSlots;
        const urls = record?.appearanceDataUrls;
        if (!slots && !urls) return;
        for (const key of ['dark', 'tinted']) {
            const stored = slots?.[key];
            const dataUrl = urls?.[key];
            if (!stored && !dataUrl) continue;
            const slot = this.iconStudioState.appearanceSlots[key];
            if (stored) {
                slot.scale = stored.scale ?? 100;
                slot.offsetX = stored.offsetX ?? 0;
                slot.offsetY = stored.offsetY ?? 0;
            }
            if (dataUrl) {
                const label = key === 'dark' ? 'Saved dark icon' : 'Saved tinted icon';
                this.decodeDataUrlImage(dataUrl).then(image => {
                    if (!image) return;
                    this.iconStudioState.appearanceSlots[key].foreground = {
                        fileName: `${key}-foreground.png`,
                        displayName: label,
                        dataUrl,
                        image,
                        analysis: this.analyzeIconPixels(image)
                    };
                    this.syncIconAppearanceControls();
                });
            }
        }
        this.syncIconAppearanceControls();
    }

    /** Repaints the live icon studio from a persisted record so it can be tweaked. */
    hydrateIconFromRecord(record) {
        if (!record) return;
        // A record discovered from the project knows the file's real path, so the
        // studio can reuse that file in place. A record the studio itself generated
        // has no such path (the source is a rendered canvas), so reuse is off.
        const projectForegroundPath = record.source === 'project' ? record.foregroundImagePath : undefined;
        this.decodeDataUrlImage(record.foregroundDataUrl).then(image => {
            if (image) {
                this.commitIconStudioSource('foreground', {
                    fileName: 'saved-foreground.png',
                    displayName: 'Saved icon foreground',
                    dataUrl: record.foregroundDataUrl,
                    image,
                    projectPath: projectForegroundPath,
                    analysis: this.analyzeIconPixels(image)
                });
            }
        });
        if (record.backgroundMode && record.backgroundMode !== 'color') {
            const radio = document.querySelector(`input[name="iconBackgroundMode"][value="${record.backgroundMode}"]`);
            if (radio) {
                radio.checked = true;
                radio.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
        if (record.backgroundMode === 'gradient' && Array.isArray(record.gradientStops) && record.gradientStops.length >= 2) {
            this.iconStudioState.gradientStops = record.gradientStops.map((stop, index) => ({
                id: `stop-${index + 1}`,
                color: stop.color,
                position: stop.position
            }));
            this.iconStudioState.gradientStopSequence = record.gradientStops.length;
            this.iconStudioState.gradientAngle = record.gradientAngle || 180;
            this.syncGradientStopRows();
        }
        if (record.backgroundMode === 'image' && record.backgroundDataUrl) {
            this.decodeDataUrlImage(record.backgroundDataUrl).then(image => {
                if (image) this.commitIconStudioSource('background', {
                    fileName: 'saved-background.png',
                    displayName: 'Saved background',
                    dataUrl: record.backgroundDataUrl,
                    image,
                    analysis: this.analyzeIconPixels(image)
                });
            });
        }
        if (record.backgroundColorHex) {
            const input = document.getElementById('iconBgColorInput');
            const text = document.getElementById('iconBgColorText');
            if (input) input.value = record.backgroundColorHex;
            if (text) text.value = record.backgroundColorHex;
            this.iconStudioState.backgroundColor = record.backgroundColorHex;
        }
        this.hydrateAppearancesFromRecord(record);
        this.populateLauncherIconsOptions(record.config, record.source === 'project');
        // Restore the generation mode so package-only chrome matches the saved record.
        const modeRadio = document.querySelector(`input[name="iconDeploymentMode"][value="${record.mode === 'packages' ? 'packages' : 'native'}"]`);
        if (modeRadio) {
            modeRadio.checked = true;
            document.querySelectorAll('.is-mode-card').forEach(card => {
                card.classList.toggle('is-selected', card.querySelector('input')?.checked === true);
            });
        }
        this.syncLauncherIconsVisibility();
        this.hydrateIconConfigTarget(record.configTarget);
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
        this.setIconStatus('Loaded saved icon settings. Adjust and generate again.');
    }

    /** Restores the chosen flutter_launcher_icons config destination radio. */
    hydrateIconConfigTarget(target) {
        const value = target === 'file' ? 'file' : 'pubspec';
        const radio = document.querySelector(`input[name="iconConfigTarget"][value="${value}"]`);
        if (radio) radio.checked = true;
    }

    /** Restores the chosen flutter_native_splash config destination radio. */
    hydrateSplashConfigTarget(target) {
        const value = target === 'file' ? 'file' : 'pubspec';
        const radio = document.querySelector(`input[name="splashConfigTarget"][value="${value}"]`);
        if (radio) radio.checked = true;
        this.syncSplashConfigTargetNote();
    }

    /** Repaints the live splash studio from a persisted record. */
    hydrateSplashFromRecord(record) {
        if (!record) return;
        // A project-discovered record knows the real file path; a studio record does not.
        const isProject = record.source === 'project';
        const projectArtworkPath = isProject ? record.artworkImagePath : undefined;
        const projectBackgroundPath = isProject ? record.backgroundImagePath : undefined;
        const useAppIcon = document.getElementById('useAppIconForSplashCheckbox');
        if (useAppIcon) {
            useAppIcon.checked = record.useAppIcon !== false;
            this.iconStudioState.splashUseAppIcon = useAppIcon.checked;
            this.syncSplashSourceControls();
        }
        if (record.artworkDataUrl && record.useAppIcon === false) {
            this.decodeDataUrlImage(record.artworkDataUrl).then(image => {
                if (image) this.commitIconStudioSource('splash', {
                    fileName: 'saved-splash.png',
                    displayName: 'Saved splash artwork',
                    dataUrl: record.artworkDataUrl,
                    image,
                    projectPath: projectArtworkPath,
                    analysis: this.analyzeIconPixels(image)
                });
            });
        }
        const scale = document.getElementById('splashScaleInput');
        if (scale && record.splashScale) {
            scale.value = String(record.splashScale);
            this.iconStudioState.splashScale = record.splashScale;
        }
        this.iconStudioState.splashCornerMode = ['uniform', 'custom'].includes(record.splashCornerMode)
            ? record.splashCornerMode
            : 'original';
        this.iconStudioState.splashUniformRadius = this.clampSplashCornerRadius(record.splashUniformRadius ?? 16);
        const savedRadii = record.splashCornerRadii || {};
        this.iconStudioState.splashCornerRadii = {
            topLeft: this.clampSplashCornerRadius(savedRadii.topLeft ?? 16),
            topRight: this.clampSplashCornerRadius(savedRadii.topRight ?? 16),
            bottomRight: this.clampSplashCornerRadius(savedRadii.bottomRight ?? 16),
            bottomLeft: this.clampSplashCornerRadius(savedRadii.bottomLeft ?? 16)
        };
        // Restore per-platform overrides, then rebuild `all` from the legacy flat
        // fields so an older record (no per-platform data) still round-trips.
        this.hydrateSplashPlatformTransforms(record);
        const cornerMode = document.querySelector(`input[name="splashCornerMode"][value="${this.iconStudioState.splashCornerMode}"]`);
        if (cornerMode) cornerMode.checked = true;
        const uniformRadius = document.getElementById('splashUniformRadiusInput');
        if (uniformRadius) uniformRadius.value = String(this.iconStudioState.splashUniformRadius);
        const cornerFields = {
            splashCornerTopLeftInput: 'topLeft',
            splashCornerTopRightInput: 'topRight',
            splashCornerBottomRightInput: 'bottomRight',
            splashCornerBottomLeftInput: 'bottomLeft'
        };
        Object.entries(cornerFields).forEach(([id, key]) => {
            const field = document.getElementById(id);
            if (field) field.value = String(this.iconStudioState.splashCornerRadii[key]);
        });
        this.syncSplashCornerControls();
        const color = document.getElementById('splashBgColorInput');
        const colorText = document.getElementById('splashBgColorText');
        if (color && record.backgroundColorHex) color.value = record.backgroundColorHex;
        if (colorText && record.backgroundColorHex) colorText.value = record.backgroundColorHex;
        if (record.backgroundColorHex) this.iconStudioState.splashBackgroundColor = record.backgroundColorHex;
        if (record.backgroundDataUrl) {
            this.decodeDataUrlImage(record.backgroundDataUrl).then(image => {
                if (image) this.commitIconStudioSource('splash-background', {
                    fileName: 'saved-splash-background.png',
                    displayName: 'Saved splash background',
                    dataUrl: record.backgroundDataUrl,
                    image,
                    projectPath: projectBackgroundPath,
                    analysis: this.analyzeIconPixels(image)
                });
                const fit = document.getElementById('splashBackgroundFitSelect');
                if (fit && record.backgroundFit) fit.value = record.backgroundFit;
                this.iconStudioState.splashBackgroundFit = record.backgroundFit || 'cover';
            });
        }
        const fullscreen = document.getElementById('splashFullscreenCheckbox');
        if (fullscreen) fullscreen.checked = record.fullscreen !== false;
        this.populateSplashOptions(record.config);
        this.hydrateSplashConfigTarget(record.configTarget);
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
        this.setIconStatus('Loaded saved splash settings. Adjust and generate again.');
    }

    /** Restores the "All splash options" panel from a saved config object. */
    populateSplashOptions(config) {
        const panel = document.getElementById('splashOptionsPanel');
        if (!panel) return;
        this.splashTouched = this.splashTouched || new Set();
        panel.querySelectorAll('[data-splash-key]').forEach(field => {
            const key = field.dataset.splashKey;
            const kind = field.dataset.splashKind;
            let value;
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                value = config?.[group]?.[leaf];
            } else {
                value = config?.[key];
            }
            if (kind === 'bool') {
                field.checked = value === true;
                if (value === true) this.splashTouched.add(key);
            } else if (value === undefined || value === null) {
                field.value = '';
            } else if (kind === 'list') {
                field.value = Array.isArray(value) ? value.join('\n') : String(value);
                this.splashTouched.add(key);
            } else {
                field.value = String(value);
                this.splashTouched.add(key);
                if (kind === 'color') {
                    const text = panel.querySelector(`[data-splash-for="${key}"]`);
                    if (text && /^#[0-9a-f]{6}$/i.test(String(value))) text.value = String(value).toUpperCase();
                }
            }
        });
        this.refreshSplashOptionsCount();
        this.redrawSplashPreviews();
    }

    decodeDataUrlImage(dataUrl) {
        if (!dataUrl) return Promise.resolve(null);
        return new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => resolve(null);
            image.src = dataUrl;
        });
    }

    handleIconStudioApplied(message) {
        this.iconStudioState.applying = false;
        const confirmButton = document.getElementById('confirmIconApplyBtn');
        if (confirmButton) {
            confirmButton.disabled = false;
            confirmButton.textContent = 'Generate & Apply';
        }
        this.updateIconApplyAvailability();
        if (!message.success) {
            this.setIconStatus(message.message || 'Icon generation failed.', 'error');
            this.showToast(message.message || 'Icon generation failed.', 'error');
            return;
        }
        this.iconStudioState.dirty = false;
        this.iconStudioState.latestBackupPath = message.backupPath || null;
        this.closeIconReview();
        const summary = document.getElementById('iconApplySummary');
        const summaryText = document.getElementById('iconApplySummaryText');
        const files = document.getElementById('iconApplyFiles');
        if (summary) summary.hidden = false;
        if (summaryText) summaryText.textContent = `${message.writtenFiles?.length || 0} files generated in ${message.mode === 'packages' ? 'Flutter package' : 'direct native'} mode. Backup: ${message.backupPath}`;
        if (files) files.innerHTML = (message.writtenFiles || []).map(file => `<li>${this.escapeIconStudioHtml(file)}</li>`).join('');
        const restore = document.getElementById('restoreNativeIconsBtn');
        if (restore) restore.disabled = false;
        this.setIconStatus(message.message || 'Icons applied successfully.', 'success');
        this.showToast('App icons generated successfully.', 'success');
        this.applySavedAssets(message);
    }

    handleIconStudioApplyCancelled() {
        this.iconStudioState.applying = false;
        const button = document.getElementById('confirmIconApplyBtn');
        if (button) {
            button.disabled = false;
            button.textContent = 'Generate & Apply';
        }
        this.updateIconApplyAvailability();
        this.setIconStatus('Generation cancelled. No files were changed.');
    }

    handleIconStudioRestoreResult(message) {
        this.setIconStatus(message.message, message.success ? 'success' : 'error');
        this.showToast(message.message, message.success ? 'success' : 'error');
    }

    handleSplashStudioApplied(message) {
        this.iconStudioState.splashApplying = false;
        const button = document.getElementById('confirmSplashApplyBtn');
        if (button) {
            button.disabled = false;
            button.textContent = 'Generate Splash';
        }
        this.updateSplashAvailability();
        if (!message.success) {
            this.setIconStatus(message.message || 'Splash generation failed.', 'error');
            this.showToast(message.message || 'Splash generation failed.', 'error');
            return;
        }
        this.iconStudioState.dirty = false;
        this.iconStudioState.latestBackupPath = message.backupPath || null;
        const review = document.getElementById('splashReviewPanel');
        const summary = document.getElementById('splashApplySummary');
        const summaryText = document.getElementById('splashApplySummaryText');
        if (review) review.hidden = true;
        if (summary) summary.hidden = false;
        if (summaryText) summaryText.textContent = `${message.message} Backup: ${message.backupPath}`;
        const restore = document.getElementById('restoreNativeIconsBtn');
        if (restore) restore.disabled = false;
        this.setIconStatus(message.message, 'success');
        this.showToast(message.message, 'success');
        this.applySavedAssets(message);
    }

    handleIconSplashDeleted(message) {
        this.applySavedAssets(message);
        this.setIconStatus(message.message, 'success');
        this.showToast(message.message, 'success');
    }

    handleIconSplashDeleteCancelled() {
        this.setIconStatus('Deletion cancelled. No files were changed.');
    }

    handleSplashStudioApplyCancelled() {
        this.iconStudioState.splashApplying = false;
        const button = document.getElementById('confirmSplashApplyBtn');
        if (button) {
            button.disabled = false;
            button.textContent = 'Generate Splash';
        }
        this.updateSplashAvailability();
        this.setIconStatus('Splash generation cancelled. No files were changed.');
    }

    setIconStatus(message, type) {
        const status = document.getElementById('iconSplashStatusBar');
        if (!status) return;
        status.textContent = message;
        status.dataset.type = type || 'info';
    }

    escapeIconStudioHtml(value) {
        const element = document.createElement('span');
        element.textContent = String(value);
        return element.innerHTML;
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
