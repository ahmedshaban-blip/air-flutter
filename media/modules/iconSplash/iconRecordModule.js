/**
 * Icon studio record hydration and apply results - pulling a saved record back into the
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashRecordModule = class AirFlutterIconSplashRecordModule {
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
        if (record.platformTransforms) {
            // The per-platform transforms carry the artwork nudge, so a saved
            // splash reopens with the same crop it was generated with.
            for (const key of Object.keys(this.iconStudioState.splashPlatformTransforms)) {
                const saved = record.platformTransforms[key];
                if (saved) this.iconStudioState.splashPlatformTransforms[key] = { ...this.iconStudioState.splashPlatformTransforms[key], ...saved };
            }
            const all = this.iconStudioState.splashPlatformTransforms.all;
            this.iconStudioState.splashScale = all.scale;
            this.iconStudioState.splashOffsetX = all.offsetX || 0;
            this.iconStudioState.splashOffsetY = all.offsetY || 0;
            this.iconStudioState.splashCornerMode = all.cornerMode || 'original';
            this.iconStudioState.splashUniformRadius = all.cornerRadius ?? 16;
            this.iconStudioState.splashCornerRadii = { ...(all.cornerRadii || {}) };
            this.splashPreviewAssetCache = null;
            this.syncSplashTransformControls();
        }
        this.hydrateSplashConfigTarget(record.configTarget);
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
        this.setIconStatus('Loaded saved splash settings. Adjust and generate again.');
    }

    /**
     * Restores the "All splash options" panel from a saved config object.
     *
     * The dark-mode overrides live outside the panel, in their own block, so both
     * roots are restored here. Scanning only the panel silently dropped color_dark,
     * image_dark and background_image_dark on the way back in, and the next apply
     * then wrote a config without them.
     */
    populateSplashOptions(config) {
        const panel = document.getElementById('splashOptionsPanel');
        if (!panel) return;
        this.splashTouched = this.splashTouched || new Set();
        const roots = [panel, document.getElementById('splashDarkControls')].filter(Boolean);
        const fields = roots.flatMap(root => [...root.querySelectorAll('[data-splash-key]')]);
        fields.forEach(field => {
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
                    const text = field.closest('.is-color-row')?.querySelector(`[data-splash-for="${key}"]`)
                        || panel.querySelector(`[data-splash-for="${key}"]`);
                    if (text && /^#[0-9a-f]{6}$/i.test(String(value))) text.value = String(value).toUpperCase();
                    const picker = field.closest('.is-color-row')?.querySelector('input[type="color"]');
                    if (picker && /^#[0-9a-f]{6}$/i.test(String(value))) picker.value = String(value);
                    if (key === 'color_dark') {
                        // The dark block's own state, so the preview and the next apply agree.
                        this.iconStudioState.splashDarkColor = String(value).toUpperCase();
                        this.iconStudioState.splashDarkTouched?.add('color_dark');
                    }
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
};
