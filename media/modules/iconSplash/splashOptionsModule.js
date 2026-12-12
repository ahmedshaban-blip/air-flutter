/**
 * Splash options and launcher config - the "All splash options" panel bindings,
 * the config collectors, the per-platform path merges, the config-target notes
 * and the launcher icon option list.
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashOptionsModule = class AirFlutterIconSplashOptionsModule {
    /** Wires every field in the "All splash options" panel: colour pairing + live count. */
    bindSplashOptions() {
        const panel = document.getElementById('splashOptionsPanel');
        if (!panel) return;
        this.splashTouched = this.splashTouched || new Set();
        panel.querySelectorAll('[data-splash-for]').forEach(text => {
            const key = text.dataset.splashFor;
            const picker = panel.querySelector(`input[type="color"][data-splash-key="${key}"]`);
            picker?.addEventListener('input', event => {
                this.splashTouched.add(key);
                text.value = event.target.value.toUpperCase();
                this.refreshSplashOptionsCount();
                this.redrawSplashPreviews();
            });
            text?.addEventListener('input', event => {
                this.splashTouched.add(key);
                const raw = event.target.value.trim();
                if (/^#[0-9a-f]{6}$/i.test(raw)) picker.value = raw;
                this.refreshSplashOptionsCount();
                this.redrawSplashPreviews();
            });
        });
        panel.querySelectorAll('[data-splash-key]').forEach(field => {
            const event = field.type === 'checkbox' || field.tagName === 'SELECT' ? 'change' : 'input';
            field.addEventListener(event, () => {
                // A colour picker emits #ffffff before the user chooses; only count it once touched.
                if (field.dataset.splashKind === 'color' && field.type === 'color') return;
                this.splashTouched.add(field.dataset.splashKey);
                this.refreshSplashOptionsCount();
                this.redrawSplashPreviews();
            });
        });
        this.refreshSplashOptionsCount();
    }

    /** Reads every panel field into a flutter_native_splash config object. Untouched or blank fields are omitted. */
    collectSplashConfig() {
        const panel = document.getElementById('splashOptionsPanel');
        const touched = this.splashTouched || new Set();
        const config = {};
        if (!panel) return config;
        const roots = [panel, document.getElementById('splashDarkControls')].filter(Boolean);
        roots.forEach(root => root.querySelectorAll('[data-splash-key]').forEach(field => {
            const key = field.dataset.splashKey;
            const kind = field.dataset.splashKind;
            let value;
            if (kind === 'bool') {
                // A checked box is meaningful; the default (unchecked) is omitted unless
                // the user explicitly toggled it on.
                if (!field.checked) return;
                value = true;
            } else {
                const raw = field.value.trim();
                if (raw === '') return; // omit blanks so pubspec stays minimal
                // Browsers default colour inputs to #000000/#ffffff; ignore an
                // untouched picker unless the user actually interacted with it.
                if (kind === 'color' && field.type === 'color' && !touched.has(key)) return;
                if (kind === 'number') {
                    const num = Number(raw);
                    if (!Number.isFinite(num)) return;
                    value = num;
                } else if (kind === 'list') {
                    const items = raw.split(/\r?\n|,/).map(item => item.trim()).filter(Boolean);
                    if (!items.length) return;
                    value = items;
                } else {
                    value = kind === 'color' ? raw.toUpperCase() : raw;
                }
            }
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        }));
        return this.mergePlatformSplashPaths(config);
    }

    /**
     * Injects the per-platform baked splash master paths into the config.
     *
     * The top-level `image` (and the explicit Android / iOS overrides) reference
     * the Legacy / iOS 1024 px master, while `android_12.image` references the
     * dedicated 1152 / 960 px Android 12+ master. A path the user pinned by hand
     * is respected.
     */
    mergePlatformSplashPaths(config = {}) {
        const touched = this.splashTouched || new Set();
        const assetDir = 'assets/air_flutter_icon';
        const assign = (key, value) => {
            if (value === undefined || value === null) return;
            if (touched.has(key)) return; // an explicit user override wins
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        };
        this.splashBakePaths = {
            legacyIos: `${assetDir}/splash_legacy_ios.png`,
            android12: `${assetDir}/splash_android12.png`
        };
        assign('image', this.splashBakePaths.legacyIos);
        assign('image_android', this.splashBakePaths.legacyIos);
        assign('image_ios', this.splashBakePaths.legacyIos);
        assign('android_12.image', this.splashBakePaths.android12);
        // Dark artwork: written only when the studio actually produced a dark
        // asset, so an untouched dark mode keeps flutter_native_splash's light
        // fallback instead of pinning a redundant path.
        if (this.iconStudioState?.splashDarkPath) assign('image_dark', this.iconStudioState.splashDarkPath);
        if (this.iconStudioState?.splashDarkBackgroundPath) assign('background_image_dark', this.iconStudioState.splashDarkBackgroundPath);
        return config;
    }

    refreshSplashOptionsCount() {
        const label = document.getElementById('splashOptionsCount');
        if (label) label.textContent = `${Object.keys(this.collectSplashConfig()).length} set`;
    }

    /**
     * Shows the package-only chrome (asset path row + every flutter_launcher_icons
     * option) only while "Flutter package" mode is selected, so direct-native users
     * never see settings that do not apply to them.
     */
    syncLauncherIconsVisibility() {
        const mode = document.querySelector('input[name="iconDeploymentMode"]:checked')?.value || 'native';
        const isPackages = mode === 'packages';
        const panel = document.getElementById('launcherIconsOptionsPanel');
        const pathRow = document.getElementById('launcherIconsAssetPathRow');
        const targetChoice = document.getElementById('iconConfigTargetChoice');
        if (panel) panel.hidden = !isPackages;
        if (pathRow) pathRow.hidden = !isPackages;
        if (targetChoice) targetChoice.hidden = !isPackages;
    }

    /** Selected destination for flutter_launcher_icons config in packages mode. */
    getIconConfigTarget() {
        return document.querySelector('input[name="iconConfigTarget"]:checked')?.value === 'file' ? 'file' : 'pubspec';
    }

    /** Selected destination for flutter_native_splash config. */
    getSplashConfigTarget() {
        return document.querySelector('input[name="splashConfigTarget"]:checked')?.value === 'file' ? 'file' : 'pubspec';
    }

    /** Human label for the config file the chosen target writes to. */
    configTargetLabel(target, packageName) {
        return target === 'file'
            ? `${packageName}.yaml (separate file)`
            : `${packageName} in pubspec.yaml`;
    }

    /** Mirrors the chosen splash config destination into the review checklist. */
    syncSplashConfigTargetNote() {
        const note = document.getElementById('splashReviewConfigNote');
        if (note) {
            note.textContent = `Configuration: ${this.configTargetLabel(this.getSplashConfigTarget(), 'flutter_native_splash')}`;
        }
    }

    /** Wires every field in the "All launcher icon options" panel: colour pairing + live count. */
    bindLauncherIconsOptions() {
        const panel = document.getElementById('launcherIconsOptionsPanel');
        if (!panel) return;
        this.liconTouched = this.liconTouched || new Set();
        panel.querySelectorAll('[data-licon-for]').forEach(text => {
            const key = text.dataset.liconFor;
            const picker = panel.querySelector(`input[type="color"][data-licon-key="${key}"]`);
            picker?.addEventListener('input', event => {
                this.liconTouched.add(key);
                text.value = event.target.value.toUpperCase();
                this.refreshLauncherIconsCount();
            });
            text?.addEventListener('input', event => {
                this.liconTouched.add(key);
                const raw = event.target.value.trim();
                if (/^#[0-9a-f]{6}$/i.test(raw)) picker.value = raw;
                this.refreshLauncherIconsCount();
            });
        });
        panel.querySelectorAll('[data-licon-key]').forEach(field => {
            const event = field.type === 'checkbox' ? 'change' : 'input';
            field.addEventListener(event, () => {
                if (field.dataset.liconKind === 'color' && field.type === 'color') return;
                this.liconTouched.add(field.dataset.liconKey);
                this.refreshLauncherIconsCount();
            });
        });
        this.refreshLauncherIconsCount();
    }

    /** Reads every panel field into a flutter_launcher_icons config object. Untouched or blank fields are omitted. */
    collectLauncherIconsConfig() {
        const panel = document.getElementById('launcherIconsOptionsPanel');
        const touched = this.liconTouched || new Set();
        // Paths the studio renders and writes itself. A value hydrated from an
        // existing project config that the user never edited this session is
        // omitted so the studio regenerates it consistently (fixes a stale
        // adaptive_icon_foreground diverging from image_path_android).
        const studioOwnedPaths = new Set([
            'image_path', 'image_path_android', 'image_path_ios',
            'adaptive_icon_foreground', 'adaptive_icon_background', 'adaptive_icon_monochrome'
        ]);
        const config = {};
        if (!panel) return config;
        panel.querySelectorAll('[data-licon-key]').forEach(field => {
            const key = field.dataset.liconKey;
            const kind = field.dataset.liconKind;
            let value;
            if (kind === 'bool') {
                // A checked box is meaningful; the default (unchecked) is omitted unless
                // the user explicitly toggled it on.
                if (!field.checked) return;
                value = true;
            } else {
                const raw = field.value.trim();
                if (raw === '') return; // omit blanks so pubspec stays minimal
                if (kind === 'color' && field.type === 'color' && !touched.has(key)) return;
                if (studioOwnedPaths.has(key) && !touched.has(key)) return;
                if (kind === 'number') {
                    const num = Number(raw);
                    if (!Number.isFinite(num)) return;
                    value = num;
                } else if (key === 'android' || key === 'ios') {
                    // The package accepts a boolean or a custom icon name.
                    if (raw === 'true' || raw === 'false') value = raw === 'true';
                    else value = raw;
                } else {
                    value = kind === 'color' ? raw.toUpperCase() : raw;
                }
            }
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        });
        return this.mergePlatformIconPaths(config);
    }

    /**
     * Injects the per-platform baked master paths into the launcher config.
     *
     * Each enabled platform's `icon_<platform>.png` carries its own baked
     * transform, so the YAML references one distinct PNG per platform. Paths the
     * user pinned by hand are respected (studio-owned default rule), and the
     * shared `image_path` is kept as the fallback for platforms without a
     * dedicated bake.
     */
    mergePlatformIconPaths(config = {}) {
        const touched = this.liconTouched || new Set();
        const assetDir = 'assets/air_flutter_icon';
        const platforms = this.collectPlatformBakedIcons();
        const assign = (key, value) => {
            if (value === undefined || value === null) return;
            if (touched.has(key)) return; // an explicit user override wins
            if (key.includes('.')) {
                const [group, leaf] = key.split('.');
                config[group] = config[group] || {};
                config[group][leaf] = value;
            } else {
                config[key] = value;
            }
        };
        this.platformBakePaths = {};
        if (platforms.android) {
            const p = `${assetDir}/${platforms.android.filename}`;
            this.platformBakePaths.android = p;
            assign('adaptive_icon_foreground', p);
            assign('image_path_android', p);
        }
        if (platforms.ios) {
            const p = `${assetDir}/${platforms.ios.filename}`;
            this.platformBakePaths.ios = p;
            assign('image_path_ios', p);
        }
        // iOS 18+ appearance paths. The package reads these two keys directly, so
        // the baked dark/tinted masters are pointed at here.
        if (platforms.ios_dark) {
            const p = `${assetDir}/${platforms.ios_dark.filename}`;
            this.platformBakePaths.ios_dark = p;
            assign('image_path_ios_dark_transparent', p);
        }
        if (platforms.ios_tinted) {
            const p = `${assetDir}/${platforms.ios_tinted.filename}`;
            this.platformBakePaths.ios_tinted = p;
            assign('image_path_ios_tinted_grayscale', p);
        }
        if (platforms.macos) {
            const p = `${assetDir}/${platforms.macos.filename}`;
            this.platformBakePaths.macos = p;
            assign('macos.image_path', p);
        }
        if (platforms.windows) {
            const p = `${assetDir}/${platforms.windows.filename}`;
            this.platformBakePaths.windows = p;
            assign('windows.image_path', p);
        }
        if (platforms.web) {
            const p = `${assetDir}/${platforms.web.filename}`;
            this.platformBakePaths.web = p;
            assign('web.image_path', p);
        }
        return config;
    }

    refreshLauncherIconsCount() {
        const label = document.getElementById('launcherIconsOptionsCount');
        if (label) label.textContent = `${Object.keys(this.collectLauncherIconsConfig()).length} set`;
    }

    /**
     * Project-relative paths of the live icon sources that came from the project
     * itself. Only these are offered to the host for reuse; a source that was just
     * uploaded (or a studio-rendered layer) has no project path and is regenerated.
     */
    collectIconReusePaths() {
        const state = this.iconStudioState || {};
        const paths = {};
        const foreground = state.foreground?.projectPath;
        const ios = state.ios?.projectPath;
        const background = state.backgroundImage?.projectPath;
        const monochrome = state.monochrome?.projectPath;
        if (foreground) {
            paths.androidLegacy = foreground;
            paths.androidForeground = foreground;
        }
        if (ios) paths.ios = ios;
        if (background) paths.androidBackground = background;
        if (monochrome) paths.androidMonochrome = monochrome;
        return paths;
    }

    /** Project-relative paths of the live splash sources that came from the project. */
    collectSplashReusePaths() {
        const state = this.iconStudioState || {};
        const paths = {};
        const artwork = state.splash?.projectPath
            || (state.splashUseAppIcon ? state.foreground?.projectPath : undefined);
        const background = state.splashBackgroundImage?.projectPath;
        if (artwork) paths.artwork = artwork;
        if (background) paths.background = background;
        return paths;
    }
};
