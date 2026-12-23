import * as crypto from 'crypto';

/**
 * Content-Security-Policy for Air Flutter's webviews.
 *
 * Without one, any HTML that reaches the panel runs as the extension: a file
 * name read off a device, a zip entry name read out of an APK, or a
 * translation read from an ARB file was enough. The policy below denies
 * everything by default, then allows exactly what the panel needs:
 *
 *   - scripts only from a per-render nonce, or from this extension's own
 *     resource root. No 'unsafe-inline', so an injected `<script>` or an
 *     `onclick` attribute is dead on arrival.
 *   - styles from the extension plus 'unsafe-inline', which the panel needs
 *     for its bundled `<style>` block and the inline `style` attributes that
 *     position the composition bar, and for the two stylesheets it links
 *     (Google Fonts and Font Awesome).
 *   - images, fonts and media from the extension, data: and blob:, which is
 *     how previews and bundled icons are delivered.
 *   - no frames, no objects, no forms, no base href rewriting.
 */
export interface WebviewCspOptions {
  /** `webview.cspSource` for the webview that will render the document. */
  cspSource: string;
  /** Nonce placed on every `<script>` in the document. */
  nonce: string;
  /** Additional style sources, such as the font and icon CDNs the panel links. */
  styleSources?: string[];
  /** Additional font sources, such as the CDNs those stylesheets load from. */
  fontSources?: string[];
  /** Additional image sources. */
  imgSources?: string[];
}

export const PANEL_STYLE_SOURCES = ['https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'];
export const PANEL_FONT_SOURCES = ['https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com'];

export function createNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

export function buildContentSecurityPolicy(options: WebviewCspOptions): string {
  const { cspSource, nonce } = options;
  const styleSources = Array.from(new Set([cspSource, "'unsafe-inline'", ...(options.styleSources ?? PANEL_STYLE_SOURCES)]));
  const fontSources = Array.from(new Set([cspSource, 'data:', ...(options.fontSources ?? PANEL_FONT_SOURCES)]));
  const imgSources = Array.from(new Set([cspSource, 'data:', 'blob:', ...(options.imgSources ?? [])]));

  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' ${cspSource}`,
    `style-src ${styleSources.join(' ')}`,
    `font-src ${fontSources.join(' ')}`,
    `img-src ${imgSources.join(' ')}`,
    `media-src ${cspSource} data: blob:`,
    `connect-src ${cspSource}`,
    "object-src 'none'",
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'"
  ].join('; ');
}

export function contentSecurityPolicyMeta(policy: string): string {
  return `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
}
