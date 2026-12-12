/**
 * Icon preview drawing - the icon canvas painters, the platform masks and their
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashPreviewStageModule = class AirFlutterIconSplashPreviewStageModule {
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

        context.save();
        // macOS paints an inset body inside a transparent frame, so its mask is
        // applied to the body only; every other platform clips to the full box.
        this.traceIconMask(context, size, layout.mask, layout.body);
        context.clip();
        this.drawIconBackground(context, size, layout);
        if (iosSource) context.drawImage(iosSource.image, layout.layer.x, layout.layer.y, layout.layer.width, layout.layer.height);
        else this.drawIconForeground(context, size, source.image, layout, this.resolveIconTransform(layout.platform));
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
};
