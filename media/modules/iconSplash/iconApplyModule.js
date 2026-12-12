/**
 * Icon studio apply and the current-assets list - building the apply payload, the saved
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashApplyModule = class AirFlutterIconSplashApplyModule {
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
            // A Dark/Tinted appearance is iOS-only: Android keeps its themed icon,
            // so the variant apply never touches Android assets.
            const applyAndroid = !variantActive && document.getElementById('deployAndroidCheckbox')?.checked === true;
            const applyIos = document.getElementById('deployIosCheckbox')?.checked === true;
            const mode = document.querySelector('input[name="iconDeploymentMode"]:checked')?.value || 'native';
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
            if (mode === 'packages') {
                payload.launcherIconsConfig = this.collectLauncherIconsConfig();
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
        this.applyPlatformAvailability(message);
        this.applySavedAssets(message);
    }

    /**
     * Reflects which native targets the open project actually has. An unavailable
     * platform is unchecked and disabled, and an explanatory note is shown, so the
     * apply action can never be offered for a target the host would reject.
     */
    applyPlatformAvailability(message) {
        const hasError = Boolean(message.error);
        const hasAndroid = !hasError && message.hasAndroidTarget !== false;
        const hasIos = !hasError && message.hasIosTarget !== false;
        this.iconStudioState.platformTargets = { android: hasAndroid, ios: hasIos };
        const androidBox = document.getElementById('deployAndroidCheckbox');
        const iosBox = document.getElementById('deployIosCheckbox');
        if (androidBox) {
            androidBox.disabled = !hasAndroid;
            androidBox.checked = hasAndroid;
        }
        if (iosBox) {
            iosBox.disabled = !hasIos;
            iosBox.checked = hasIos;
        }
        const note = document.getElementById('deployPlatformNote');
        if (note) {
            const missing = [];
            if (!hasAndroid) missing.push('Android (no android/app/src/main)');
            if (!hasIos) missing.push('iOS (no ios/Runner)');
            note.hidden = missing.length === 0;
            note.textContent = missing.length
                ? `This project has no ${missing.join(' or ')} target, so that platform was unchecked.`
                : '';
        }
        // If iOS is not a target the appearance bar hides; force the editor back
        // to Default so a stale Dark/Tinted selection cannot block apply.
        if (!hasIos && this.normalizeIconAppearance(this.iconStudioState.activeAppearance) !== 'default') {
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
};
