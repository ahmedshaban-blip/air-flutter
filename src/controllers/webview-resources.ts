/**
 * Every file a webview document references has to exist before the document is
 * handed to VS Code.
 *
 * A document that names a stylesheet or script the installation does not have
 * renders as a half-dead view with no explanation: the panel keeps its loading
 * cover, the sidebar shows an empty frame. Checking the list first turns that
 * into a sentence in the document itself, naming the file.
 */
import * as fs from 'fs'

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** The referenced files that are not on disk. */
export function missingResources(paths: Array<string | undefined>): string[] {
  const missing: string[] = []
  for (const candidate of paths) {
    if (!candidate) {
      continue
    }
    try {
      if (!fs.existsSync(candidate)) {
        missing.push(candidate)
      }
    } catch {
      missing.push(candidate)
    }
  }
  return missing
}

/**
 * The block a document carries when files are missing. Empty when nothing is,
 * so a healthy install adds nothing to the markup.
 */
export function resourcesNotice(
  missing: string[],
  className: string,
  headline: string,
  extensionPath?: string
): string {
  if (missing.length === 0) {
    return ''
  }
  const shown = missing.map(file => {
    // The absolute path is noise to the person reading it; the part inside the
    // extension is what tells them which file is gone.
    const relative = extensionPath && file.startsWith(extensionPath)
      ? file.slice(extensionPath.length).replace(/^[\\/]/, '')
      : file
    return `<li><code>${escapeHtml(relative)}</code></li>`
  }).join('')
  return `<div class="${escapeHtml(className)}" role="alert"><strong>${escapeHtml(headline)}</strong> These files are missing from the installed extension, so parts of this view cannot load:<ul>${shown}</ul>Reinstall Air Flutter to restore them.</div>`
}
