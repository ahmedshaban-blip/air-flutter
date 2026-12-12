/**
 * Icon export and platform baking - the Android and iOS icon sets, the per-platform
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashExportModule = class AirFlutterIconSplashExportModule {
    generateAndroidIconSet(foregroundOnly) {
        const definitions = [
            ['mdpi', foregroundOnly ? 108 : 48],
            ['hdpi', foregroundOnly ? 162 : 72],
            ['xhdpi', foregroundOnly ? 216 : 96],
            ['xxhdpi', foregroundOnly ? 324 : 144],
            ['xxxhdpi', foregroundOnly ? 432 : 192]
        ];
        return definitions.map(([density, size]) => ({
            density,
            base64Png: this.renderIconExport(size, foregroundOnly ? 'foreground' : 'legacy')
        }));
    }

    generateAndroidLayerSet(kind) {
        const definitions = [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]];
        return definitions.map(([density, size]) => ({ density, base64Png: this.renderIconExport(size, kind) }));
    }

    generateIosIconSet(appearance = 'default') {
        const suffix = appearance === 'default' ? '' : `-${appearance}`;
        const definitions = [
            ['Icon-App-20x20@2x.png', 'iphone', '20x20', '2x', 40],
            ['Icon-App-20x20@3x.png', 'iphone', '20x20', '3x', 60],
            ['Icon-App-29x29@2x.png', 'iphone', '29x29', '2x', 58],
            ['Icon-App-29x29@3x.png', 'iphone', '29x29', '3x', 87],
            ['Icon-App-40x40@2x.png', 'iphone', '40x40', '2x', 80],
            ['Icon-App-40x40@3x.png', 'iphone', '40x40', '3x', 120],
            ['Icon-App-60x60@2x.png', 'iphone', '60x60', '2x', 120],
            ['Icon-App-60x60@3x.png', 'iphone', '60x60', '3x', 180],
            ['Icon-App-20x20@1x.png', 'ipad', '20x20', '1x', 20],
            ['Icon-App-20x20@2x-ipad.png', 'ipad', '20x20', '2x', 40],
            ['Icon-App-29x29@1x.png', 'ipad', '29x29', '1x', 29],
            ['Icon-App-29x29@2x-ipad.png', 'ipad', '29x29', '2x', 58],
            ['Icon-App-40x40@1x.png', 'ipad', '40x40', '1x', 40],
            ['Icon-App-40x40@2x-ipad.png', 'ipad', '40x40', '2x', 80],
            ['Icon-App-76x76@1x.png', 'ipad', '76x76', '1x', 76],
            ['Icon-App-76x76@2x.png', 'ipad', '76x76', '2x', 152],
            ['Icon-App-83.5x83.5@2x.png', 'ipad', '83.5x83.5', '2x', 167],
            ['Icon-App-1024x1024@1x.png', 'ios-marketing', '1024x1024', '1x', 1024]
        ];
        return definitions.map(([filename, idiom, sizeName, scale, pixels]) => ({
            // Variants share the marketing 1024 name across appearances, so a
            // distinct filename per appearance keeps the PNGs from colliding.
            filename: appearance === 'default'
                ? filename
                : filename.replace(/\.png$/, `${suffix}.png`),
            idiom,
            size: sizeName,
            scale,
            base64Png: this.renderIconExport(pixels, 'ios', appearance),
            ...(appearance === 'default' ? {} : { appearance })
        }));
    }

    /**
     * Bakes one platform's `1024×1024` master with an explicit transform.
     *
     * This is the exported twin of the live preview: it calls the very same
     * `drawIconForeground` math the preview cards use, so the baked PNG and the
     * on-screen card are 1:1 by construction. `flattenAlpha` composites the
     * artwork over the background colour, which iOS requires because launcher
     * icons must not carry an alpha channel.
     */
    bakePlatformIcon(size, platform, kind, transform, options = {}) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        const t = transform || this.resolveIconTransform(platform);
        if (options.flattenAlpha) {
            const background = /^#[0-9a-f]{6}$/i.test(this.iconStudioState.backgroundColor || '')
                ? this.iconStudioState.backgroundColor
                : '#FFFFFF';
            context.fillStyle = background;
            context.fillRect(0, 0, size, size);
        }
        if (kind === 'background') {
            this.drawIconBackground(context, size);
            return canvas.toDataURL('image/png');
        }
        if (kind === 'monochrome') {
            this.drawMonochromeLayer(context, size, '#FFFFFF');
            return canvas.toDataURL('image/png');
        }
        if (kind === 'ios' && this.iconStudioState.ios) {
            context.drawImage(this.iconStudioState.ios.image, 0, 0, size, size);
            return canvas.toDataURL('image/png');
        }
        if (kind !== 'foreground') this.drawIconBackground(context, size);
        // The Android adaptive foreground is authored on the 108 dp layer grid and
        // the OS crops it to the central 72 dp viewport, so `scale` is reduced by
        // that same 72/108 share — matching the live adaptive preview exactly.
        const layout = platform === 'android' && kind === 'foreground'
            ? { x: 0, y: 0, width: size, height: size, visibleFrame: 72 / 108 }
            : null;
        this.drawIconForeground(context, size, this.iconStudioState.foreground.image, layout, t);
        return canvas.toDataURL('image/png');
    }

    /**
     * The per-platform baked `1024×1024` masters, keyed by platform, with the
     * filename each is written as and the transform baked into it. iOS is
     * flattened over the background colour because it forbids alpha.
     */
    collectPlatformBakedIcons() {
        const state = this.iconStudioState;
        if (!state?.foreground?.image) return {};
        const baked = {};
        // Android uses an opaque-foreground adaptive layer (no flatten: the
        // adaptive foreground is meant to be transparent), iOS is flattened.
        if (state.foreground) {
            baked.android = {
                filename: 'icon_android_fg.png',
                base64Png: this.bakePlatformIcon(1024, 'android', 'foreground', this.resolveIconTransform('android')),
                transform: this.resolveIconTransform('android')
            };
        }
        baked.ios = {
            filename: 'icon_ios.png',
            base64Png: this.bakePlatformIcon(1024, 'ios', 'ios', this.resolveIconTransform('ios'), { flattenAlpha: true }),
            transform: this.resolveIconTransform('ios')
        };
        baked.macos = {
            filename: 'icon_macos.png',
            base64Png: this.bakePlatformIcon(1024, 'macos', 'foreground', this.resolveIconTransform('macos')),
            transform: this.resolveIconTransform('macos')
        };
        baked.windows = {
            filename: 'icon_windows.png',
            base64Png: this.bakePlatformIcon(1024, 'windows', 'foreground', this.resolveIconTransform('windows')),
            transform: this.resolveIconTransform('windows')
        };
        baked.web = {
            filename: 'icon_web.png',
            base64Png: this.bakePlatformIcon(1024, 'web', 'foreground', this.resolveIconTransform('web')),
            transform: this.resolveIconTransform('web')
        };
        // iOS 18+ appearance masters. Only baked when the user supplied artwork;
        // a variant with no artwork is omitted so its config path stays blank.
        for (const appearance of ['dark', 'tinted']) {
            if (!state.appearanceSlots?.[appearance]?.foreground?.image) continue;
            baked[`ios_${appearance}`] = {
                filename: `icon_ios_${appearance}.png`,
                base64Png: this.bakeAppearanceIcon(1024, appearance, this.resolveIconTransform('ios')),
                transform: this.resolveIconTransform('ios')
            };
        }
        return baked;
    }

    renderIconExport(size, kind, appearance = 'default') {
        const platform = kind === 'ios' ? 'ios' : 'android';
        // A variant appearance carries its own artwork and never flattens: the
        // iOS dark source is expected to be transparent, and the tinted source is
        // a grayscale image the system recolours.
        if (appearance !== 'default') {
            return this.bakeAppearanceIcon(size, appearance, this.resolveIconTransform('ios'));
        }
        return this.bakePlatformIcon(size, platform, kind, this.resolveIconTransform(platform));
    }

    /**
     * Bakes one appearance's `1024×1024` (or density) iOS master from its own
     * artwork, over its own background if one is set. Alpha is preserved: iOS 18
     * dark and tinted artwork are allowed to be transparent.
     */
    bakeAppearanceIcon(size, appearance, transform) {
        const slot = this.iconStudioState.appearanceSlots?.[appearance];
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!slot?.foreground?.image || !context) return canvas.toDataURL('image/png');
        this.drawIconBackground(context, size);
        this.drawIconForeground(context, size, slot.foreground.image, null, transform);
        return canvas.toDataURL('image/png');
    }
};
