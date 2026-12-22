/**
 * Builds the HTML page that hosts a webview script.
 *
 * The page itself is almost empty: the script (built from src/webview/<name>.ts by esbuild) creates
 * the UI. The Content-Security-Policy meta tag is a safety rule for the page: it may only run our
 * own script (marked with a random "nonce"), use our stylesheet, and show images and play sounds from the folders
 * VS Code allows (webview.cspSource).
 */

import * as vscode from 'vscode';
import { randomBytes } from 'crypto';

export function webviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, script: string, title: string): string {
  const nonce = randomBytes(16).toString('base64');
  // asWebviewUri turns a file on disk into an address the webview is allowed to load.
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'out', 'webview', `${script}.js`));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'webview.css'));
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; media-src ${webview.cspSource}; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>${title}</title>
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

/** A static page for workflows that are planned but not built yet. It has no script at all. */
export function plannedHtml(webview: vscode.Webview, extensionUri: vscode.Uri, title: string, description: string): string {
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'webview.css'));
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource};">
  <link rel="stylesheet" href="${styleUri}">
  <title>${escape(title)}</title>
</head>
<body>
  <main class="page">
    <h1>${escape(title)}</h1>
    <p class="planned">This workflow is planned and not built yet.</p>
    <p>${escape(description)}</p>
    <p class="hint">See the README for the full description of this workflow.</p>
  </main>
</body>
</html>`;
}
