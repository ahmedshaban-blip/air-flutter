/**
 * Icon inspection - the inspection canvas size, the render scheduling, the pointer,
 *
 * Extracted verbatim from media/modules/iconSplashModule.js. Mixed into the same
 * prototype, so every `this.` call and every element id is unchanged.
 */
window.AirFlutterIconSplashInspectionModule = class AirFlutterIconSplashInspectionModule {
    getIconInspectionSize(canvas) {
        const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
        return (rect && rect.width) || canvas.width || 320;
    }

    applyIconTransform(patch) {
        if (!this.iconStudioState) return;
        this.setIconTransform(patch);
    }

    requestIconStudioRender() {
        if (typeof window.requestAnimationFrame !== 'function') {
            this.renderIconStudio();
            return;
        }
        if (this.iconStudioRenderFrame != null) return;
        this.iconStudioRenderFrame = window.requestAnimationFrame(() => {
            this.iconStudioRenderFrame = null;
            this.renderIconStudio();
        });
    }

    flushIconStudioRender() {
        if (this.iconStudioRenderFrame != null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(this.iconStudioRenderFrame);
        }
        this.iconStudioRenderFrame = null;
        this.renderIconStudio();
    }

    resetIconInspectionInteraction() {
        const interaction = this.iconInspectionInteraction;
        if (!interaction) return;
        interaction.drag = null;
        interaction.pinch = null;
        interaction.pointers.clear();
        document.getElementById('iconInspectionCanvas')?.classList.remove('is-dragging', 'is-pinching');
    }

    handleIconInspectionPointerDown(event, canvas, interaction) {
        if (!this.iconStudioState?.foreground) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (typeof canvas.setPointerCapture === 'function') {
            try { canvas.setPointerCapture(event.pointerId); } catch { /* pointer already released */ }
        }
        interaction.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (interaction.pointers.size === 2) {
            const [first, second] = [...interaction.pointers.values()];
            interaction.drag = null;
            interaction.pinch = {
                distance: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
                scale: this.iconStudioState.scale
            };
            canvas.classList.remove('is-dragging');
            canvas.classList.add('is-pinching');
            event.preventDefault();
            return;
        }
        interaction.drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            offsetX: this.iconStudioState.offsetX,
            offsetY: this.iconStudioState.offsetY
        };
        canvas.classList.add('is-dragging');
        event.preventDefault();
    }

    handleIconInspectionPointerMove(event, canvas, interaction) {
        if (!this.iconStudioState?.foreground) return;
        if (!interaction.pointers.has(event.pointerId)) return;
        interaction.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (interaction.pinch) {
            const points = [...interaction.pointers.values()];
            if (points.length < 2) return;
            const distance = Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
            this.applyIconTransform({ scale: interaction.pinch.scale * distance / interaction.pinch.distance });
            event.preventDefault();
            return;
        }

        const drag = interaction.drag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const size = this.getIconInspectionSize(canvas);
        this.applyIconTransform({
            offsetX: drag.offsetX + (event.clientX - drag.startX) / size * 100,
            offsetY: drag.offsetY + (event.clientY - drag.startY) / size * 100
        });
        event.preventDefault();
    }

    endIconInspectionPointer(event, canvas, interaction) {
        interaction.pointers.delete(event.pointerId);
        if (interaction.pointers.size === 0) {
            interaction.drag = null;
            interaction.pinch = null;
            canvas.classList.remove('is-dragging', 'is-pinching');
        } else if (interaction.pointers.size === 1) {
            const [pointerId, position] = [...interaction.pointers.entries()][0];
            interaction.pinch = null;
            interaction.drag = {
                pointerId,
                startX: position.x,
                startY: position.y,
                offsetX: this.iconStudioState.offsetX,
                offsetY: this.iconStudioState.offsetY
            };
            canvas.classList.remove('is-pinching');
            canvas.classList.add('is-dragging');
        }
        if (typeof canvas.releasePointerCapture === 'function') {
            try { canvas.releasePointerCapture(event.pointerId); } catch { /* already released */ }
        }
        if (this.iconStudioState?.foreground) {
            this.flushIconStudioRender();
            this.signalIconPreviewChange();
        }
    }

    handleIconInspectionWheel(event, canvas) {
        if (!this.iconStudioState?.foreground) return;
        const zoomIntent = event.ctrlKey === true || event.metaKey === true || document.activeElement === canvas;
        if (!zoomIntent) return;
        event.preventDefault();
        this.applyIconTransform({
            scale: this.iconStudioState.scale + (event.deltaY < 0 ? 2 : -2)
        });
    }

    handleIconInspectionKeydown(event) {
        if (!this.iconStudioState?.foreground) return;
        const step = event.shiftKey ? 5 : 1;
        const base = this.resolveIconTransform();
        if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            this.applyIconTransform({ scale: base.scale + step });
            return;
        }
        if (event.key === '-' || event.key === '_') {
            event.preventDefault();
            this.applyIconTransform({ scale: base.scale - step });
            return;
        }
        const delta = {
            ArrowLeft: { offsetX: -step },
            ArrowRight: { offsetX: step },
            ArrowUp: { offsetY: -step },
            ArrowDown: { offsetY: step }
        }[event.key];
        if (!delta) return;
        event.preventDefault();
        this.applyIconTransform({
            offsetX: base.offsetX + (delta.offsetX || 0),
            offsetY: base.offsetY + (delta.offsetY || 0)
        });
    }

    fitIconToSafeZone() {
        const bounds = this.iconStudioState.foreground?.analysis.bounds;
        if (!bounds) return;
        this.resetIconInspectionInteraction();
        // A fixed 53% keeps the artwork comfortably inside the 66x66 dp safe zone
        // (53% of 108 dp is ~57 dp, just under the 66 dp budget), so launchers that
        // crop or animate the outer 18 dp still show the logo in full.
        const scale = 0.53;
        const centerX = (bounds.left + bounds.right) / 2;
        const centerY = (bounds.top + bounds.bottom) / 2;
        this.setIconTransform({
            scale: Math.round(scale * 100),
            offsetX: this.clampIconOffset((0.5 - centerX) * scale * 100),
            offsetY: this.clampIconOffset((0.5 - centerY) * scale * 100)
        });
    }
};
