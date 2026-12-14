/**
 * Splash source and availability - which splash source is live, the availability gate, the
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashSourceStageModule = class AirFlutterIconSplashSourceStageModule {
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
        const android12 = this.resolveSplashTransform('android12');
        const android12Scale = android12.scale;
        const overflow = this.splashArtworkOverflow(android12Scale, 'android12', android12.offsetX, android12.offsetY);
        warning.hidden = !overflow.overflowing;
        if (button) button.hidden = !overflow.overflowing;
        if (overflow.overflowing) {
            const clipDp = this.getSplashPreviewConfig('android12').iconBackgroundColor ? 160 : 192;
            const nudge = (android12.offsetX || android12.offsetY)
                ? ` With the nudge at x ${android12.offsetX || 0}% / y ${android12.offsetY || 0}%, that moves the far corner out too.`
                : '';
            warning.textContent = `Android 12 draws the icon inside a ${clipDp} dp circle: at ${android12Scale}% the artwork reaches ${Math.round(overflow.cornerRadius * 100)}% of the circle, so its outer corners are clipped.${nudge} Legacy Android and iOS keep the full artwork.`;
            if (button) button.textContent = `Fit to ${overflow.safeScale}% for Android 12`;
        }
    }

    /** Applies the Android 12 safe scale to the Android 12 platform. */
    fitSplashScaleToCircle() {
        const overflow = this.splashArtworkOverflow(
            this.resolveSplashTransform('android12').scale,
            'android12'
        );
        this.setActiveSplashTransform({ scale: overflow.safeScale }, 'android12');
        this.updateSplashScaleWarning();
    }
};
