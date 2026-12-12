/**
 * Air Flutter — MCP companion package handler.
 *
 * The companion Dart package half of the MCP panel handler: status, install and the guide file.
 * Extracted verbatim from ./panelMcpHandler.ts. The handler extends this class, so the methods
 * the controller calls keep their names and signatures.
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { PanelHandlerContext } from './panelCompatHandler';
import { findServerById } from '../../../mcp/catalog';
import { McpCompanionPackage } from '../../../mcp/types';
import {
  addCompanionPackage,
  applyMainDartEdit,
  inspectCompanionProject,
  wireMainDart
} from '../../../mcp/companionPackage';

export abstract class PanelMcpCompanionHandler {
  constructor(protected readonly ctx: PanelHandlerContext) {}

  /**
   * Report whether a companion package is already a dependency, so the modal
   * can show the right call to action on first open.
   */
  public async handleCompanionStatus(
    serverId: string,
    workspaceRoot?: string
  ): Promise<void> {
    const server = findServerById(serverId);
    const panel = this.ctx.getPanel();

    if (!server?.companionPackage || !panel) {
      return;
    }

    const root = workspaceRoot || this.ctx.getInitialProjectPath();
    if (!root) {
      panel.webview.postMessage({
        command: 'mcpCompanionStatus',
        serverId,
        installed: false,
        reason: 'No workspace folder detected.'
      });
      return;
    }

    const status = inspectCompanionProject(root, server.companionPackage);

    panel.webview.postMessage({
      command: 'mcpCompanionStatus',
      serverId,
      installed: status.installed,
      hasMainDart: Boolean(status.mainDartPath),
      pubspecPath: status.pubspecPath,
      mainDartPath: status.mainDartPath
    });
  }

  /**
   * Install the companion package and, with explicit confirmation, wire up
   * `main.dart`. Returns nothing: all outcomes are reported to the webview.
   */
  public async handleCompanionInstall(
    serverId: string,
    workspaceRoot?: string
  ): Promise<void> {
    const server = findServerById(serverId);
    const panel = this.ctx.getPanel();
    const pkg = server?.companionPackage;

    if (!pkg || !panel) {
      return;
    }

    const root = workspaceRoot || this.ctx.getInitialProjectPath();
    if (!root) {
      this.ctx.showErrorMessage('Open a Flutter project before installing a companion package.');
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: false });
      return;
    }

    const status = inspectCompanionProject(root, pkg);

    // Step 1: dependency.
    if (!status.installed) {
      const choice = await vscode.window.showInformationMessage(
        `Add ${pkg.packageName} to this project?`,
        { modal: true, detail: `Air Flutter will run: ${pkg.addCommand}` },
        'Run flutter pub add'
      );
      if (choice !== 'Run flutter pub add') {
        panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: false, declined: true });
        return;
      }
      await addCompanionPackage(root, pkg);
      this.ctx.postStatus(`📦 Running ${pkg.addCommand}…`, 'info');
    }

    // Step 2: main.dart wiring.
    if (!status.mainDartPath) {
      vscode.window.showWarningMessage(
        `Could not find lib/main.dart. The dependency was added; add the binding manually.`,
        'Show setup guide'
      ).then((c) => {
        if (c === 'Show setup guide') {
          panel.webview.postMessage({ command: 'mcpShowCompanionGuide', serverId });
        }
      });
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: true, mainDartSkipped: true });
      return;
    }

    const original = await fs.promises.readFile(status.mainDartPath, 'utf8');
    const result = wireMainDart(original, pkg);

    if (result.outcome === 'already-configured') {
      vscode.window.showInformationMessage(`✅ ${result.message}`);
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: true, alreadyWired: true });
      return;
    }

    if (result.outcome === 'unsupported') {
      vscode.window
        .showWarningMessage(result.message, 'Show setup guide')
        .then((c) => {
          if (c === 'Show setup guide') {
            panel.webview.postMessage({ command: 'mcpShowCompanionGuide', serverId });
          }
        });
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: true, mainDartSkipped: true });
      return;
    }

    // An edit is available: show the exact diff and ask for confirmation.
    const confirm = await vscode.window.showInformationMessage(
      `Update lib/main.dart to initialise ${pkg.bindingCall}?`,
      {
        modal: true,
        detail:
          'Air Flutter will insert the required imports and rewrite main() to initialise the binding only in debug builds. A timestamped backup is created first.'
      },
      'Update main.dart',
      'Just show me the code'
    );

    if (confirm === 'Just show me the code') {
      panel.webview.postMessage({ command: 'mcpShowCompanionGuide', serverId });
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: true, mainDartSkipped: true });
      return;
    }

    if (confirm !== 'Update main.dart') {
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: false, declined: true });
      return;
    }

    try {
      const { backupPath } = await applyMainDartEdit(status.mainDartPath, result, pkg);

      const doc = await vscode.workspace.openTextDocument(status.mainDartPath);
      await vscode.window.showTextDocument(doc);

      this.ctx.postStatus(`✅ ${result.message}`, 'success');
      vscode.window.showInformationMessage(
        `✅ ${result.message}${backupPath ? ' A backup was created next to the file.' : ''}`
      );

      panel.webview.postMessage({
        command: 'mcpCompanionDone',
        serverId,
        ok: true,
        mainDartEdited: true,
        backupPath
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to update main.dart: ${msg}`);
      panel.webview.postMessage({ command: 'mcpCompanionDone', serverId, ok: false, error: msg });
    }
  }

  /** Write the full setup guide as a Markdown file and open it. */
  public async handleCompanionGuideFile(
    serverId: string,
    workspaceRoot?: string
  ): Promise<void> {
    const server = findServerById(serverId);
    const pkg = server?.companionPackage;
    if (!server || !pkg) {
      return;
    }

    const root = workspaceRoot || this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!root) {
      this.ctx.showErrorMessage('Open a folder to save the setup guide.');
      return;
    }

    const guidePath = path.join(root, `.airflutter-${pkg.packageName}-setup.md`);

    try {
      await fs.promises.writeFile(guidePath, buildCompanionGuideMarkdown(server.name, pkg), 'utf8');
      const doc = await vscode.workspace.openTextDocument(guidePath);
      await vscode.window.showTextDocument(doc);
      this.ctx.postStatus(`📄 Setup guide written to ${path.basename(guidePath)}`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Could not write the setup guide: ${msg}`);
    }
  }
}

/** Render the full companion-package setup guide as Markdown. */
export function buildCompanionGuideMarkdown(
  serverName: string,
  pkg: McpCompanionPackage
): string {
  const steps = pkg.setupSteps.map((step, index) => `${index + 1}. ${step}`).join('\n');

  return `# ${serverName} — setup guide

This MCP server can only drive your app once \`${pkg.packageName}\` is present and
the Flutter binding is initialised in \`main()\`.

## 1. Add the package

\`\`\`bash
${pkg.addCommand}
\`\`\`

## 2. Update \`lib/main.dart\`

Add the import:

\`\`\`dart
${pkg.requiredImport}
\`\`\`

Initialise the binding inside \`main()\`. The \`kDebugMode\` guard keeps this out
of release builds:

\`\`\`dart
${pkg.mainDartSnippet}
\`\`\`

> \`kDebugMode\` comes from \`package:flutter/foundation.dart\`. If your
> \`main.dart\` does not import it yet, add:
> \`\`\`dart
> import 'package:flutter/foundation.dart';
> \`\`\`

## 3. Activate the bridge

\`\`\`bash
dart pub global activate marionette_mcp
\`\`\`

## 4. Run and connect

Start the app in debug mode, copy the VM service URI it prints, and ask your
agent to connect using that URI.

> **The app must be running.** Marionette drives a live Flutter app over the
> Dart VM Service, so tools such as \`tap\` and \`get_interactive_elements\` only
> appear once the app is running in debug (\`flutter run\`) and the agent has
> connected to the VM service URI.

## 5. Register the server with your agent

The MCP server list is read from your agent's configuration file. Use the MCP
Hub to write it, choosing **Global** scope for Antigravity so the entry lands in
\`~/.gemini/config/mcp_config.json\`, then **restart Antigravity**.

On Windows, Dart installs the bridge as a \`.bat\` shim; Air Flutter writes the
resolved \`cmd.exe\` launch command for you so the server starts correctly.

## Checklist

${steps}

## Documentation

- ${pkg.docsUrl}
`;
}
