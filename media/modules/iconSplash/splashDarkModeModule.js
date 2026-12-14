/**
 * Splash dark-mode editing - the dark override block's bindings, its touched
 * markers, the dark path fields, the transform resolver and the override reset.
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashDarkModeModule = class AirFlutterIconSplashDarkModeModule {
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
                offsetX: state?.splashOffsetX ?? 0,
                offsetY: state?.splashOffsetY ?? 0,
                cornerMode: state?.splashCornerMode || 'original',
                cornerRadius: state?.splashUniformRadius ?? 16,
                cornerRadii: { ...(state?.splashCornerRadii || {}) }
            };
        }
        return {
            scale: this.clampSplashScale(state.splashDarkScale ?? 45),
            offsetX: state.splashDarkOffsetX ?? 0,
            offsetY: state.splashDarkOffsetY ?? 0,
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
        // First write on an untouched dark transform starts from what the preview is
        // already showing (the light values it inherits). Without this, one key press
        // would keep its own field and snap every other field back to its default.
        if (!this.splashDarkHasOverrides()) {
            const inherited = this.resolveSplashDarkTransform();
            state.splashDarkScale = inherited.scale;
            state.splashDarkOffsetX = inherited.offsetX ?? 0;
            state.splashDarkOffsetY = inherited.offsetY ?? 0;
            state.splashDarkCornerMode = inherited.cornerMode;
            state.splashDarkUniformRadius = inherited.cornerRadius;
            state.splashDarkCornerRadii = { ...inherited.cornerRadii };
        }
        if (typeof patch.scale === 'number') {
            const numeric = Number(patch.scale);
            state.splashDarkScale = Math.min(100, Math.max(20, Number.isFinite(numeric) ? Math.round(numeric) : state.splashDarkScale));
        }
        if (typeof patch.offsetX === 'number') state.splashDarkOffsetX = this.clampSplashOffset(patch.offsetX);
        if (typeof patch.offsetY === 'number') state.splashDarkOffsetY = this.clampSplashOffset(patch.offsetY);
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
        // The block's own readout and light-platform controls follow the active
        // transform, which in the dark preview is this one. Without this the keys
        // move the transform while the readout keeps showing the old numbers.
        this.syncSplashTransformControls();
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
        state.splashDarkOffsetX = 0;
        state.splashDarkOffsetY = 0;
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
};
