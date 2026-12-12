/**
 * Icon studio transforms and appearance variants - scale and offset clamps, the
 * per-platform transform resolver and its override state, the appearance variant
 * stash/apply/copy/reset flow and the appearance control sync.
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashTransformModule = class AirFlutterIconSplashTransformModule {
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
            return { scale: all.scale, offsetX: all.offsetX, offsetY: all.offsetY };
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
        state.dirty = true;
        this.syncIconTransformControls();
        this.requestIconStudioRender();
    }

    /** True when a platform currently carries its own, un-linked transform. */
    isIconTransformOverridden(platform) {
        const key = this.normalizeIconTransformPlatform(platform);
        if (key === 'all') return false;
        return this.iconStudioState?.platformTransforms?.[key]?.linkedToAll === false;
    }

    /* --- iOS 18+ appearance variants (Default / Dark / Tinted) -------------- */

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
};
