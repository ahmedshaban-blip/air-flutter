/**
 * Icon gradient editor - the stop list maths, the row DOM and drag handling, and the
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashGradientModule = class AirFlutterIconSplashGradientModule {
    /**
     * Filters the launcher cards down to one platform, or shows them all.
     * `all` keeps every card; `android` keeps the adaptive OEM shapes plus the
     * legacy/themed cards; the rest map to their single platform tile. Cards
     * that are hidden also skip their canvas repaint, so a filtered view stays
     * cheap on every transform edit.
     */
    applyIconPreviewPlatform(platform) {
        const value = platform || 'all';
        this.iconStudioState.iconPreviewPlatform = value;
        const grid = document.getElementById('iconPreviewGrid');
        if (grid) grid.dataset.previewPlatform = value;
        let visible = 0;
        document.querySelectorAll('.is-launcher-card').forEach(card => {
            const cardPlatform = card.dataset.launcherPlatform || 'android';
            const show = value === 'all'
                || (value === 'android' ? cardPlatform === 'android' : cardPlatform === value);
            card.hidden = !show;
            if (show) visible += 1;
        });
        if (grid) grid.dataset.previewPlatformVisible = String(visible);
        // The sliders now edit the newly active platform, so their values and
        // the link-state badge must follow the tab.
        this.syncIconTransformControls();
        this.renderIconStudio();
    }

    /* --- Gradient helpers (pure, canvas-free so they stay testable) --------- */

    clampGradientAngle(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return 0;
        const wrapped = Math.round(numeric) % 360;
        return wrapped < 0 ? wrapped + 360 : wrapped;
    }

    clampGradientPosition(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return 0;
        return Math.min(100, Math.max(0, Math.round(numeric)));
    }

    /** Converts a CSS-style angle (0deg = bottom to top, clockwise) into gradient endpoints. */
    computeGradientEndpoints(angleDeg, size) {
        const angle = this.clampGradientAngle(angleDeg);
        const radians = angle * Math.PI / 180;
        const dx = Math.sin(radians);
        const dy = -Math.cos(radians);
        const half = size / 2;
        const span = Math.abs(dx) * size + Math.abs(dy) * size;
        const lineLength = span / 2;
        return {
            x0: half - dx * lineLength,
            y0: half - dy * lineLength,
            x1: half + dx * lineLength,
            y1: half + dy * lineLength
        };
    }

    /** Clamps stop positions and exposes them as canvas-ready color stops. */
    normalizeGradientStops(stops) {
        return (stops || []).map(stop => ({
            id: stop.id,
            color: /^#[0-9a-f]{6}$/i.test(stop.color || '') ? stop.color.toUpperCase() : '#FFFFFF',
            position: this.clampGradientPosition(stop.position)
        }));
    }

    gradientCssPreview(stops, angleDeg) {
        const normalized = this.normalizeGradientStops(stops);
        const list = normalized.map(stop => `${stop.color} ${stop.position}%`).join(', ');
        return `linear-gradient(${this.clampGradientAngle(angleDeg)}deg, ${list})`;
    }

    setGradientAngle(value) {
        const angle = this.clampGradientAngle(value);
        this.iconStudioState.gradientAngle = angle;
        const range = document.getElementById('iconGradientAngleInput');
        if (range && !this.isGradientPositionSliderActive(range)) range.value = String(angle);
        const text = document.getElementById('iconGradientAngleText');
        if (text && document.activeElement !== text) text.value = String(angle);
        this.iconStudioState.dirty = true;
        this.requestIconStudioRender();
    }

    addGradientStop() {
        const stops = this.iconStudioState.gradientStops;
        if (stops.length >= 8) return;
        const last = stops[stops.length - 1];
        const start = last ? last.position : 0;
        this.iconStudioState.gradientStopSequence += 1;
        stops.push({
            id: `stop-${this.iconStudioState.gradientStopSequence}`,
            color: last ? last.color : '#FFFFFF',
            position: this.clampGradientPosition(start + (100 - start) / 2)
        });
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
    }

    removeGradientStop(stopId) {
        const stops = this.iconStudioState.gradientStops;
        if (stops.length <= 2) return;
        const index = stops.findIndex(stop => stop.id === stopId);
        if (index === -1) return;
        stops.splice(index, 1);
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
    }

    moveGradientStop(stopId, delta) {
        const stops = this.iconStudioState.gradientStops;
        const index = stops.findIndex(stop => stop.id === stopId);
        const target = index + delta;
        if (index === -1 || target < 0 || target >= stops.length) return;
        const [moved] = stops.splice(index, 1);
        stops.splice(target, 0, moved);
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.renderIconStudio();
    }

    updateGradientStopColor(stopId, rawColor) {
        const stop = this.iconStudioState.gradientStops.find(item => item.id === stopId);
        if (!stop) return;
        const hex = String(rawColor || '').trim();
        const valid = /^#[0-9a-f]{6}$/i.test(hex);
        stop.color = valid ? hex.toUpperCase() : stop.color;
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        this.requestIconStudioRender();
    }

    updateGradientStopPosition(stopId, value) {
        const stop = this.iconStudioState.gradientStops.find(item => item.id === stopId);
        if (!stop) return;
        stop.position = this.clampGradientPosition(value);
        this.syncGradientStopRows();
        this.iconStudioState.dirty = true;
        // Live preview on every tick, coalesced to one paint per animation frame so a
        // fast drag never queues a full canvas re-render per pointer event.
        this.requestIconStudioRender();
    }

    /** Reconciles stop rows by id so typing in a hex field never loses focus. */
    syncGradientStopRows() {
        const list = document.getElementById('iconGradientStopList');
        if (!list || !this.iconStudioState) return;
        const stops = this.iconStudioState.gradientStops;
        const active = document.activeElement;
        const activeStopId = active?.dataset?.stopField ? active.closest('.is-gradient-stop')?.dataset.stopId : null;
        const activeField = active?.dataset?.stopField || null;
        const selectionStart = activeStopId && activeField ? active.selectionStart : null;

        stops.forEach((stop, index) => {
            let row = list.querySelector(`.is-gradient-stop[data-stop-id="${stop.id}"]`);
            if (!row) {
                row = document.createElement('div');
                row.className = 'is-gradient-stop';
                row.dataset.stopId = stop.id;
                row.innerHTML = this.gradientStopRowHtml(stop);
                this.bindGradientStopRow(row, stop.id);
            }
            const colorInput = row.querySelector('input[data-stop-field="color"]');
            const hexInput = row.querySelector('input[data-stop-field="hex"]');
            const positionInput = row.querySelector('input[data-stop-field="position"]');
            const positionOutput = row.querySelector('output[data-stop-field="position"]');
            if (colorInput && colorInput.value.toUpperCase() !== stop.color) colorInput.value = stop.color;
            if (hexInput && document.activeElement !== hexInput) hexInput.value = stop.color;
            if (hexInput) hexInput.classList.toggle('is-invalid', !/^#[0-9a-f]{6}$/i.test(hexInput.value.trim()));
            // Never write `.value` back onto the range input the user is actively
            // dragging: in Chromium/Electron a programmatic value write on an
            // actively-dragged range aborts the drag session, so the thumb starts to
            // move and then "drops". The user's own `input` events keep state in sync,
            // and `change` re-syncs once the gesture ends, so skipping the write is safe.
            if (positionInput && !this.isGradientPositionSliderActive(positionInput)) {
                if (positionInput.value !== String(stop.position)) positionInput.value = String(stop.position);
            }
            if (positionOutput) {
                const label = `${stop.position}%`;
                if (positionOutput.textContent !== label) positionOutput.textContent = label;
            }
            const up = row.querySelector('.is-gradient-stop-up');
            const down = row.querySelector('.is-gradient-stop-down');
            const remove = row.querySelector('.is-gradient-stop-remove');
            if (up) up.disabled = index === 0;
            if (down) down.disabled = index === stops.length - 1;
            if (remove) remove.disabled = stops.length <= 2;
            const ordinal = row.querySelector('.is-gradient-stop-index');
            if (ordinal) {
                const label = String(index + 1);
                if (ordinal.textContent !== label) ordinal.textContent = label;
            }
            // Only touch the DOM when the row is new or out of order. Re-appending a
            // live row re-parents it and makes the browser abort an in-progress
            // slider drag, so the user perceives the range input as "stuck".
            if (list.children[index] !== row) {
                list.insertBefore(row, list.children[index] || null);
            }
        });

        [...list.querySelectorAll('.is-gradient-stop')].forEach(row => {
            if (!stops.some(stop => stop.id === row.dataset.stopId)) row.remove();
        });

        const addButton = document.getElementById('addGradientStopBtn');
        if (addButton) addButton.disabled = stops.length >= 8;

        if (activeStopId && activeField) {
            const restored = list.querySelector(
                `.is-gradient-stop[data-stop-id="${activeStopId}"] input[data-stop-field="${activeField}"]`
            );
            if (restored && document.activeElement !== restored) {
                restored.focus();
                if (selectionStart !== null && typeof restored.setSelectionRange === 'function') {
                    try { restored.setSelectionRange(selectionStart, selectionStart); } catch { /* unsupported input type */ }
                }
            }
        }
    }

    /**
     * True while a gradient position range input is the user's active drag target.
     * A range input is "being dragged" when it holds focus (the pointer grabbed the
     * thumb) and we have not yet seen the matching pointerup/change. We track the
     * specific element so unrelated sliders are unaffected.
     */
    isGradientPositionSliderActive(slider) {
        if (!slider) return false;
        if (this.gradientStopDragSlider === slider) return true;
        const active = document.activeElement;
        return active === slider && this.gradientStopPointerDown === true;
    }

    beginGradientStopDrag(slider) {
        this.gradientStopDragSlider = slider;
        this.gradientStopPointerDown = true;
    }

    endGradientStopDrag(slider) {
        if (slider && this.gradientStopDragSlider === slider) this.gradientStopDragSlider = null;
        this.gradientStopPointerDown = false;
        // Re-sync the slider from state now that the gesture is over.
        this.syncGradientStopRows();
    }

    gradientStopRowHtml(stop) {
        return [
            `<span class="is-gradient-stop-index mono" aria-hidden="true"></span>`,
            `<input type="color" data-stop-field="color" value="${stop.color}" aria-label="Stop color">`,
            `<input type="text" data-stop-field="hex" class="mono" value="${stop.color}" maxlength="7" aria-label="Stop hex">`,
            `<input type="range" data-stop-field="position" min="0" max="100" step="1" value="${stop.position}" aria-label="Stop position">`,
            `<output data-stop-field="position">${stop.position}%</output>`,
            `<span class="is-gradient-stop-actions">`,
            `<button type="button" class="is-gradient-stop-up" aria-label="Move stop up"><i class="fas fa-arrow-up"></i></button>`,
            `<button type="button" class="is-gradient-stop-down" aria-label="Move stop down"><i class="fas fa-arrow-down"></i></button>`,
            `<button type="button" class="is-gradient-stop-remove" aria-label="Remove stop"><i class="fas fa-times"></i></button>`,
            `</span>`
        ].join('');
    }

    bindGradientStopRow(row, stopId) {
        row.querySelector('input[data-stop-field="color"]')?.addEventListener('input', event => {
            this.updateGradientStopColor(stopId, event.target.value);
        });
        const hexInput = row.querySelector('input[data-stop-field="hex"]');
        hexInput?.addEventListener('input', event => {
            const raw = event.target.value.trim();
            event.target.classList.toggle('is-invalid', !/^#[0-9a-f]{6}$/i.test(raw));
            if (/^#[0-9a-f]{6}$/i.test(raw)) this.updateGradientStopColor(stopId, raw);
        });
        hexInput?.addEventListener('blur', event => {
            const stop = this.iconStudioState.gradientStops.find(item => item.id === stopId);
            if (stop) event.target.value = stop.color;
        });
        const positionSlider = row.querySelector('input[data-stop-field="position"]');
        positionSlider?.addEventListener('pointerdown', () => this.beginGradientStopDrag(positionSlider));
        positionSlider?.addEventListener('pointerup', () => this.endGradientStopDrag(positionSlider));
        positionSlider?.addEventListener('pointercancel', () => this.endGradientStopDrag(positionSlider));
        // Keyboard focus also counts as active while the pointer is down; keep the
        // drag flag in sync for keyboard-driven changes via `change`.
        positionSlider?.addEventListener('change', () => this.endGradientStopDrag(positionSlider));
        positionSlider?.addEventListener('blur', () => {
            if (this.gradientStopDragSlider === positionSlider) this.endGradientStopDrag(positionSlider);
        });
        positionSlider?.addEventListener('input', event => {
            this.updateGradientStopPosition(stopId, event.target.value);
        });
        row.querySelector('.is-gradient-stop-up')?.addEventListener('click', () => this.moveGradientStop(stopId, -1));
        row.querySelector('.is-gradient-stop-down')?.addEventListener('click', () => this.moveGradientStop(stopId, 1));
        row.querySelector('.is-gradient-stop-remove')?.addEventListener('click', () => this.removeGradientStop(stopId));
    }

    /** Paints the raw gradient strip. Uses true CSS math on a non-square box. */
    drawGradientStrip(canvas) {
        const context = canvas.getContext('2d');
        if (!context) return;
        const width = canvas.width;
        const height = canvas.height;
        const stops = this.normalizeGradientStops(this.iconStudioState.gradientStops);
        context.clearRect(0, 0, width, height);
        if (!stops.length) return;
        const angle = this.clampGradientAngle(this.iconStudioState.gradientAngle);
        const radians = angle * Math.PI / 180;
        const dx = Math.sin(radians);
        const dy = -Math.cos(radians);
        const lineLength = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
        const gradient = context.createLinearGradient(
            width / 2 - dx * lineLength,
            height / 2 - dy * lineLength,
            width / 2 + dx * lineLength,
            height / 2 + dy * lineLength
        );
        stops.forEach(stop => gradient.addColorStop(stop.position / 100, stop.color));
        context.fillStyle = gradient;
        context.fillRect(0, 0, width, height);
    }

    /** Paints the gradient into a square canvas using CSS-equivalent angle math. */
    drawGradientLayer(context, size) {
        const stops = this.normalizeGradientStops(this.iconStudioState.gradientStops);
        if (!stops.length) {
            context.fillStyle = this.iconStudioState.backgroundColor;
            context.fillRect(0, 0, size, size);
            return;
        }
        const { x0, y0, x1, y1 } = this.computeGradientEndpoints(this.iconStudioState.gradientAngle, size);
        const gradient = context.createLinearGradient(x0, y0, x1, y1);
        stops.forEach(stop => gradient.addColorStop(stop.position / 100, stop.color));
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
    }
};
