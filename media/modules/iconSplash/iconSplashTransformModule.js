/**
 * Splash transforms and asset baking - the platform transform resolver, its override
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashTransformStageModule = class AirFlutterIconSplashTransformStageModule {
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
        // The nudge is baked into the asset, exactly as the icon offset is: the
        // platform centres the image, not the artwork inside it, so an off-centre
        // artwork stays off-centre on the device and is only cut by the mask.
        const x = (size - box.width) / 2 + (size * (t.offsetX || 0)) / 100;
        const y = (size - box.height) / 2 + (size * (t.offsetY || 0)) / 100;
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
        const android12Size = this.splashAssetSize('android12');
        const bake = (size, platform, source, transform) =>
            this.bakeSplashAsset(size, platform, transform, source).toDataURL('image/png');
        const assets = {
            android12: {
                filename: 'splash_android12.png',
                size: android12Size,
                base64Png: bake(android12Size, 'android12', lightSource, lightTransform('android12')),
                transform: lightTransform('android12')
            },
            legacyIos: {
                filename: 'splash_legacy_ios.png',
                size: 1024,
                base64Png: bake(1024, 'legacyIos', lightSource, lightTransform('legacyIos')),
                transform: lightTransform('legacyIos')
            }
        };
        // Dark masters: baked only when dark has any override, using the dark logo
        // or (falling back) the light logo with the dark transform.
        if (this.splashDarkHasOverrides()) {
            const darkSource = state.splashDark?.image ? state.splashDark : lightSource;
            const darkTransform = this.resolveSplashDarkTransform();
            assets.darkAndroid12 = {
                filename: 'splash_dark_android12.png',
                size: android12Size,
                base64Png: bake(android12Size, 'android12', darkSource, darkTransform),
                transform: darkTransform
            };
            assets.darkLegacyIos = {
                filename: 'splash_dark_legacy_ios.png',
                size: 1024,
                base64Png: bake(1024, 'legacyIos', darkSource, darkTransform),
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

    /** Clamps an artwork nudge, as a percentage of the asset frame. */
    clampSplashOffset(value) {
        const numeric = Number(value);
        const base = Number.isFinite(numeric) ? Math.round(numeric) : 0;
        return Math.min(40, Math.max(-40, base));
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
                offsetX: state?.splashOffsetX ?? 0,
                offsetY: state?.splashOffsetY ?? 0,
                cornerMode: state?.splashCornerMode || 'original',
                cornerRadius: state?.splashUniformRadius ?? 16,
                cornerRadii: state?.splashCornerRadii || {}
            };
        const snapshot = source => ({
            scale: source.scale,
            offsetX: source.offsetX ?? 0,
            offsetY: source.offsetY ?? 0,
            cornerMode: source.cornerMode || 'original',
            cornerRadius: source.cornerRadius ?? 16,
            cornerRadii: { ...(source.cornerRadii || {}) }
        });
        if (key === 'all') return snapshot(all);
        const own = transforms[key];
        if (!own || own.linked !== false) return snapshot(all);
        return snapshot(own);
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
            if (typeof patch.offsetX === 'number') target.offsetX = this.clampSplashOffset(patch.offsetX);
            if (typeof patch.offsetY === 'number') target.offsetY = this.clampSplashOffset(patch.offsetY);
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
                offsetX: state.splashOffsetX ?? 0,
                offsetY: state.splashOffsetY ?? 0,
                cornerMode: state.splashCornerMode,
                cornerRadius: state.splashUniformRadius,
                cornerRadii: state.splashCornerRadii
            };
            write(target);
            transforms.all = {
                scale: target.scale,
                offsetX: target.offsetX,
                offsetY: target.offsetY,
                linked: true,
                cornerMode: target.cornerMode,
                cornerRadius: target.cornerRadius,
                cornerRadii: { ...target.cornerRadii }
            };
            // Mirror onto the legacy flat fields so the rest of the studio and
            // the persisted record keep working unchanged.
            state.splashScale = target.scale;
            state.splashOffsetX = target.offsetX;
            state.splashOffsetY = target.offsetY;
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

    /** True when the preview is showing the dark theme's transform. */
    isSplashDarkPreviewActive() {
        return this.iconStudioState?.splashPreviewTheme === 'dark';
    }

    /**
     * Writes through whichever transform the preview is actually showing.
     *
     * In the light preview that is the per-platform model; in the dark preview the
     * dark transform replaces it, so a write to the light model would land somewhere
     * the dark preview never reads and every control would look dead.
     */
    setActiveSplashTransform(patch = {}, platform = this.getActiveSplashTransformPlatform()) {
        if (this.isSplashDarkPreviewActive()) {
            this.setSplashDarkTransform(patch);
            return;
        }
        this.setSplashTransform(patch, platform);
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
        const splashReadout = document.getElementById('splashPreviewTransformReadout');
        if (splashReadout) {
            splashReadout.textContent = `scale ${transform.scale}% · x ${transform.offsetX || 0}% · y ${transform.offsetY || 0}%`;
        }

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
            hint.textContent = platform === 'all'
                ? 'Editing All: this scale applies to every platform that is still linked.'
                : `Editing ${platform === 'android12' ? 'Android 12+' : 'Legacy / iOS'} only${overridden ? '' : ' (still linked to All)'}. The other platforms keep their own scale.`;
        }
        const syncBtn = document.getElementById('syncSplashTransformBtn');
        if (syncBtn) {
            syncBtn.hidden = !isPlatform;
            syncBtn.disabled = !overridden;
        }
    }
};
