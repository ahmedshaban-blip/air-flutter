/**
 * Inlining a stylesheet into a webview document.
 *
 * A webview that links its stylesheet depends on the host serving it. When a
 * host answers a .css request with a MIME type the browser refuses to parse
 * (text/plain), or with 401/404 for the webview resource, the sheet is
 * downloaded and then ignored and the document paints with whatever was
 * inlined. Inlining the sheet removes that dependency.
 *
 * The price is that a relative url() in an inlined sheet resolves against the
 * document instead of against the sheet's own folder, so the paths are
 * rewritten to absolute webview URIs here - the same resolution the browser
 * would do for a linked file.
 */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Reads a stylesheet from disk and rewrites its relative url() references to
 * absolute webview URIs.
 *
 * @param panel      the webview the sheet will be inlined into
 * @param cssFilePath absolute path of the stylesheet on disk
 * @returns the stylesheet text, or an empty string when the file is missing
 */
export function readCssWithAbsoluteUrls(
  panel: vscode.WebviewPanel,
  cssFilePath: string
): string {
  let css: string;
  try {
    css = fs.readFileSync(cssFilePath, 'utf8');
  } catch {
    return '';
  }

  const baseDir = path.dirname(cssFilePath);
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote: string, target: string) => {
    if (!target || /^(data:|https?:|\/\/|#)/i.test(target)) {
      return match;
    }
    const absolute = path.resolve(baseDir, target);
    const uri = panel.webview.asWebviewUri(vscode.Uri.file(absolute));
    return `url(${quote}${uri.toString()}${quote})`;
  });
}
