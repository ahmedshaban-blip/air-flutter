/**
 * The panel's initial loading overlay - the spinner shown while the host reads workspace
 * and device state, before the shell becomes interactive.
 *
 * Extracted verbatim from panelHtml.ts. The caller interpolates it in place, so the
 * rendered document is byte-identical.
 */

export function getPanelLoadingOverlayHtml(): string {
  return `        <div id="panelInitialLoading" class="panel-initial-loading" role="status" aria-live="polite" aria-label="Loading Air Flutter">
            <div class="panel-initial-loading-mark" aria-hidden="true">
                <span class="panel-initial-loading-spinner"></span>
                <span class="panel-initial-loading-prompt">&gt;_</span>
            </div>
            <strong>Loading Air Flutter</strong>
            <span>Reading workspace and device state…</span>
        </div>`;
}
