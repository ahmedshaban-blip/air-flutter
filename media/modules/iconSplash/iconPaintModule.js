/**
 * Icon painters, validation and review - the icon background and foreground layers, the
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashPaintModule = class AirFlutterIconSplashPaintModule {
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


    /** Platform toggle: `all`, `android12`, or legacy Android + iOS. */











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
        const android = document.getElementById('deployAndroidCheckbox')?.checked === true;
        const ios = document.getElementById('deployIosCheckbox')?.checked === true;
        const mode = document.querySelector('input[name="iconDeploymentMode"]:checked')?.value || 'native';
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
        if (summary) summary.textContent = `${android && ios ? 'Android and iOS' : android ? 'Android' : 'iOS'} · ${mode === 'native' ? 'Direct native assets' : 'Flutter package mode'}`;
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
};
