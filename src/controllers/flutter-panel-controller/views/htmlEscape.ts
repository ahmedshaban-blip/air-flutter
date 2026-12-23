/**
 * Escape a value for interpolation into webview markup.
 *
 * Any value that did not come from the template itself — a version string read
 * from disk, a file name read off a device, an entry name read out of an APK,
 * a translation read from an ARB file — goes through here before it is placed
 * in markup, in an attribute or in text.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
