/**
 * Icon conversion modal - picking a source image, cropping it to the platform's
 * shape, validating the result and handing it back to the studio.
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the
 * same prototype, so the studio's methods call these through `this` exactly as
 * before.
 */
window.AirFlutterIconSplashConversionModule = class AirFlutterIconSplashConversionModule {
    openIconConversion(role, details, image) {
        this.iconStudioState.conversion = {
            role,
            fileName: details.fileName,
            format: details.format,
            width: details.width,
            height: details.height,
            image,
            mode: 'fit',
            offsetX: 0,
            offsetY: 0,
            transparent: true,
            color: '#FFFFFF',
            busy: false
        };
        this.iconStudioState.conversionOpen = true;
        // The change event fires on a hidden <input type="file">, so the live
        // activeElement is not a usable return target (it can't take focus
        // back visibly). Resolve a visible control for the role being uploaded.
        this.iconStudioState.conversionReturnFocus = this.resolveIconConversionReturnFocus(role);
        this.resetIconConversionControls();
        const error = document.getElementById('iconConvertError');
        if (error) error.hidden = true;
        const backdrop = document.getElementById('iconConvertModal');
        if (backdrop) backdrop.hidden = false;
        this.renderIconConversion();
        const dialog = backdrop?.querySelector('.is-convert-dialog');
        if (dialog) dialog.dataset.busy = 'false';
        document.getElementById('confirmIconConvertBtn')?.focus();
    }

    // Visible control to hand focus back to after the conversion modal closes.
    // A hidden file input can't return focus, and <body> leaves the modal
    // controller to guess an anchor, so map each role to its on-screen control.
    resolveIconConversionReturnFocus(role) {
        const candidates = {
            foreground: ['iconDropZone'],
            ios: ['iosIconFileInput', 'iconDropZone'],
            background: ['iconBackgroundFileInput', 'iconDropZone'],
            monochrome: ['iconMonochromeFileInput', 'iconDropZone'],
            splash: ['splashFileInput', 'iconDropZone'],
            'splash-background': ['splashBackgroundFileInput', 'iconDropZone'],
            'splash-dark': ['splashDarkFileInput', 'iconDropZone'],
            'splash-background-dark': ['splashDarkBackgroundFileInput', 'iconDropZone']
        }[role] || ['iconDropZone'];
        const isFocusable = element => element
            && typeof element.focus === 'function'
            && element !== document.body
            && element !== document.documentElement
            && element.offsetParent !== null
            && !element.hidden;
        const active = document.activeElement;
        if (isFocusable(active)) return active;
        for (const id of candidates) {
            const element = document.getElementById(id);
            if (!element) continue;
            // The file input is hidden; prefer the label/drop zone that opens it.
            if (element.offsetParent === null) {
                const label = element.closest('label') || document.getElementById('iconDropZone');
                if (isFocusable(label)) return label;
                continue;
            }
            if (isFocusable(element)) return element;
        }
        return document.getElementById('iconDropZone') || null;
    }

    closeIconConversion() {
        const conversion = this.iconStudioState.conversion;
        if (conversion?.busy) return;
        const previousFocus = this.iconStudioState.conversionReturnFocus;
        this.iconStudioState.conversion = null;
        this.iconStudioState.conversionOpen = false;
        this.iconStudioState.conversionReturnFocus = null;
        const backdrop = document.getElementById('iconConvertModal');
        if (backdrop) backdrop.hidden = true;
        this.setIconConversionBusy(false);
        const error = document.getElementById('iconConvertError');
        if (error) error.hidden = true;
        if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
        else document.getElementById('iconDropZone')?.focus();
        this.setIconStatus('Conversion cancelled. The previous source was kept.');
    }

    resetIconConversionControls() {
        const conversion = this.iconStudioState.conversion;
        if (!conversion) return;
        document.querySelectorAll('input[name="iconConvertMode"]').forEach(input => {
            input.checked = (input.value === 'fit');
        });
        const offsets = { iconConvertOffsetXInput: 0, iconConvertOffsetYInput: 0 };
        Object.entries(offsets).forEach(([id, value]) => {
            const input = document.getElementById(id);
            if (input) input.value = String(value);
        });
        const transparent = document.getElementById('iconConvertTransparentCheckbox');
        if (transparent) transparent.checked = true;
        const colorInput = document.getElementById('iconConvertBgInput');
        if (colorInput) {
            colorInput.value = conversion.color;
            colorInput.disabled = true;
        }
        const sourceMeta = document.getElementById('iconConvertSourceMeta');
        if (sourceMeta) {
            sourceMeta.textContent = `${conversion.width}×${conversion.height} · ${conversion.format.toUpperCase()}`;
        }
        const subtitle = document.getElementById('iconConvertSubtitle');
        if (subtitle) {
            subtitle.textContent = `${conversion.fileName} will be converted to an exact 1024×1024 PNG.`;
        }
        const title = document.getElementById('iconConvertTitle');
        if (title) title.textContent = `Prepare ${this.iconRoleLabel(conversion.role)} image`;
    }

    iconRoleLabel(role) {
        return {
            foreground: 'app icon',
            ios: 'iOS artwork',
            background: 'adaptive background',
            monochrome: 'themed icon layer',
            splash: 'splash artwork'
        }[role] || 'source';
    }

    renderIconConversion() {
        const conversion = this.iconStudioState?.conversion;
        if (!conversion) return;
        const error = document.getElementById('iconConvertError');
        if (error && !conversion.busy) error.hidden = true;
        document.getElementById('iconConvertOffsetXOutput').textContent = `${conversion.offsetX}%`;
        document.getElementById('iconConvertOffsetYOutput').textContent = `${conversion.offsetY}%`;
        if (navigator.userAgent.toLowerCase().includes('jsdom')) return;

        this.drawIconConversionStage(document.getElementById('iconConvertSourceCanvas'), conversion.image, 'contain');
        const target = document.getElementById('iconConvertResultCanvas');
        if (target) {
            const context = target.getContext('2d');
            if (context) {
                context.clearRect(0, 0, target.width, target.height);
                context.drawImage(this.renderIconConversionCanvas(target.width), 0, 0);
            }
        }

        const warning = document.getElementById('iconConvertWarning');
        if (warning) {
            const message = this.getIconConversionWarning(conversion);
            warning.textContent = message || '';
            warning.hidden = !message;
            warning.dataset.level = 'warn';
        }
    }

    drawIconConversionStage(canvas, image, fit) {
        if (!canvas) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (!image) return;
        const scale = fit === 'contain'
            ? Math.min(canvas.width / image.width, canvas.height / image.height)
            : Math.max(canvas.width / image.width, canvas.height / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }

    getIconConversionWarning(conversion) {
        if (!conversion || !conversion.width || !conversion.height) return '';
        const factor = conversion.mode === 'cover'
            ? Math.max(1024 / conversion.width, 1024 / conversion.height)
            : Math.min(1024 / conversion.width, 1024 / conversion.height);
        const warnings = [];
        if (factor > 1.01) {
            warnings.push(`Upscaled ${factor.toFixed(1)}× — fine detail may look soft on high-density screens.`);
        }
        const ratio = Math.max(conversion.width, conversion.height) / Math.min(conversion.width, conversion.height);
        if (ratio >= 2.5) {
            warnings.push('Wide or tall source — expect visible padding or heavy cropping.');
        }
        return warnings.join(' ');
    }

    renderIconConversionCanvas(size) {
        const conversion = this.iconStudioState?.conversion;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        if (!conversion?.image) return canvas;
        if (navigator.userAgent.toLowerCase().includes('jsdom')) return canvas;
        const context = canvas.getContext('2d');
        if (!context) return canvas;
        if (!conversion.transparent) {
            context.fillStyle = conversion.color;
            context.fillRect(0, 0, size, size);
        }
        const image = conversion.image;
        const scale = conversion.mode === 'cover'
            ? Math.max(size / image.width, size / image.height)
            : Math.min(size / image.width, size / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        const x = (size - width) / 2 + (size * conversion.offsetX) / 100;
        const y = (size - height) / 2 + (size * conversion.offsetY) / 100;
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, x, y, width, height);
        return canvas;
    }

    setIconConversionBusy(busy) {
        const button = document.getElementById('confirmIconConvertBtn');
        if (button) {
            button.disabled = busy;
            button.innerHTML = busy
                ? '<span class="af-spinner af-spinner-sm"></span> Converting…'
                : 'Convert &amp; Continue';
        }
        const cancelButton = document.getElementById('cancelIconConvertBtn');
        if (cancelButton) cancelButton.disabled = busy;
        const closeButton = document.getElementById('closeIconConvertBtn');
        if (closeButton) closeButton.disabled = busy;
        const dialog = document.querySelector('#iconConvertModal .is-convert-dialog');
        if (dialog) dialog.dataset.busy = busy ? 'true' : 'false';
    }

    showIconConversionError(message) {
        const error = document.getElementById('iconConvertError');
        if (!error) return;
        error.textContent = message;
        error.hidden = false;
    }

    async confirmIconConversion() {
        const conversion = this.iconStudioState?.conversion;
        if (!conversion || conversion.busy) return;
        conversion.busy = true;
        this.setIconConversionBusy(true);
        const error = document.getElementById('iconConvertError');
        if (error) error.hidden = true;
        try {
            const dataUrl = this.renderIconConversionCanvas(1024).toDataURL('image/png');
            const validation = await this.requestIconAssetValidation(dataUrl);
            if (!validation.ok) throw new Error(validation.message || 'The converted PNG failed validation.');
            const image = await this.decodeIconImage(dataUrl);
            const label = `${conversion.fileName} → PNG 1024×1024`;
            const source = {
                fileName: conversion.fileName,
                displayName: label,
                dataUrl,
                image,
                analysis: this.analyzeIconPixels(image),
                convertedFrom: {
                    format: conversion.format,
                    width: conversion.width,
                    height: conversion.height,
                    mode: conversion.mode
                }
            };
            const role = conversion.role;
            conversion.busy = false;
            this.iconStudioState.conversion = null;
            this.iconStudioState.conversionOpen = false;
            const backdrop = document.getElementById('iconConvertModal');
            if (backdrop) backdrop.hidden = true;
            this.setIconConversionBusy(false);
            this.commitIconStudioSource(role, source);
            this.showToast(`Converted ${conversion.fileName} to PNG 1024×1024.`, 'success');
        } catch (failure) {
            conversion.busy = false;
            this.setIconConversionBusy(false);
            this.showIconConversionError(failure instanceof Error ? failure.message : String(failure));
        }
    }

    requestIconAssetValidation(dataUrl) {
        if (typeof this.sendMessage !== 'function') return Promise.resolve({ ok: true });
        const requestId = `icon-convert-${Date.now()}-${++this.iconStudioState.conversionRequestSequence}`;
        return new Promise(resolve => {
            let timer;
            const settle = result => {
                if (!this.iconStudioState.conversionRequests.has(requestId)) return;
                this.iconStudioState.conversionRequests.delete(requestId);
                clearTimeout(timer);
                resolve(result);
            };
            timer = setTimeout(() => settle({ ok: false, message: 'Host validation timed out. Try again.' }), 15000);
            this.iconStudioState.conversionRequests.set(requestId, settle);
            this.sendMessage('validateIconAsset', { requestId, base64Png: dataUrl });
        });
    }

    handleIconAssetValidated(message) {
        const settle = this.iconStudioState?.conversionRequests?.get(message.requestId);
        if (settle) settle({ ok: message.ok === true, message: message.message });
    }

    readIconFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = event => resolve(event.target.result);
            reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
            reader.readAsDataURL(file);
        });
    }

    decodeIconImage(dataUrl) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('The PNG could not be decoded.'));
            image.src = dataUrl;
        });
    }

    analyzeIconPixels(image) {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.clearRect(0, 0, size, size);
        context.drawImage(image, 0, 0, size, size);
        const pixels = context.getImageData(0, 0, size, size).data;
        let minX = size;
        let minY = size;
        let maxX = -1;
        let maxY = -1;
        let hasTransparency = false;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const alpha = pixels[(y * size + x) * 4 + 3];
                if (alpha < 250) hasTransparency = true;
                if (alpha > 12) {
                    minX = Math.min(minX, x);
                    minY = Math.min(minY, y);
                    maxX = Math.max(maxX, x);
                    maxY = Math.max(maxY, y);
                }
            }
        }
        const empty = maxX < 0;
        return {
            hasTransparency,
            bounds: empty
                ? { left: 0.5, top: 0.5, right: 0.5, bottom: 0.5 }
                : { left: minX / size, top: minY / size, right: (maxX + 1) / size, bottom: (maxY + 1) / size }
        };
    }
};
