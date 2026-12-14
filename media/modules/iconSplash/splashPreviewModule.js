/**
 * Splash preview and geometry - the canvas math, the painters and the redraw
 * entry point shared by the live preview and the baked PNG.
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every canvas contract is unchanged.
 */
window.AirFlutterIconSplashPreviewModule = class AirFlutterIconSplashPreviewModule {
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
        const cornerKey = JSON.stringify([platform, transform.scale, transform.offsetX || 0, transform.offsetY || 0, transform.cornerMode, transform.cornerRadius, transform.cornerRadii]);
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
        if (navigator.userAgent.toLowerCase().includes('jsdom')) return;
        document.querySelectorAll('canvas[data-splash-preview]').forEach(canvas => {
            this.drawSplashPreview(canvas, canvas.dataset.splashPreview);
        });
    }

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
};
