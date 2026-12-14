/**
 * Splash studio artwork - the artwork fit and overflow maths, the corner controls, the
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashStudioModule = class AirFlutterIconSplashStudioModule {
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
    splashArtworkOverflow(scale, kind = 'android12', offsetX = 0, offsetY = 0) {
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
        // A nudge moves the artwork's opaque box towards one edge, so its far
        // corner reaches further from the centre: the allowance shrinks by the
        // offset itself, measured against the same circle.
        const shiftX = window > 0 ? Math.abs(Number(offsetX) || 0) / (100 * window) : 0;
        const shiftY = window > 0 ? Math.abs(Number(offsetY) || 0) / (100 * window) : 0;
        const boxRadius = Math.hypot(halfW + shiftX, halfH + shiftY); // fraction of the circle diameter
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
            reusePaths: this.collectSplashReusePaths(),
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
                splashDarkOffsetX: this.iconStudioState.splashDarkOffsetX,
                splashDarkOffsetY: this.iconStudioState.splashDarkOffsetY,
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
};
