import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

/**
 * Read a vendored stylesheet out of `media/vendor` and make its font URLs
 * absolute webview URIs.
 *
 * The panel and the setup guide used to pull Font Awesome, Bootstrap and Google
 * Fonts from CDNs at runtime. A webview that renders device and package data
 * should load only what the extension ships: a remote stylesheet is a remote
 * request the extension did not ask for, and a remote font is a beacon. The
 * stylesheets are vendored under `media/vendor` and inlined here, with their
 * relative `url(../webfonts/...)` references resolved to this webview's own
 * resource URIs.
 */
export function readVendorCss(
  mediaPath: string,
  relativeFile: string,
  webview: vscode.Webview
): string {
  const cssPath = path.join(mediaPath, 'vendor', relativeFile);
  if (!fs.existsSync(cssPath)) {
    return '';
  }

  let css = fs.readFileSync(cssPath, 'utf8');

  // Truetype fallbacks are not vendored; the woff2 files beside this stylesheet
  // are, so the fallback entries are dropped rather than left pointing at a
  // file that is not in the package.
  css = css.replace(/,\s*url\([^)]+\.ttf\)\s*format\("truetype"\)/g, '');

  css = css.replace(/url\((\.\.\/webfonts\/[^)]+)\)/g, (match, relativePath: string) => {
    const fileName = relativePath.replace('../webfonts/', '');
    const fontPath = path.join(mediaPath, 'vendor', 'fontawesome', 'webfonts', fileName);
    if (!fs.existsSync(fontPath)) {
      return 'url(data:,)';
    }
    const uri = webview.asWebviewUri(vscode.Uri.file(fontPath));
    return `url(${uri.toString()})`;
  });

  return css;
}
