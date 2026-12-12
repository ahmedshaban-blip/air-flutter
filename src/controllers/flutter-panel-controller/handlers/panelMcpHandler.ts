/**
 * Air Flutter — MCP & AI Agent Hub panel handler.
 *
 * Bridges the in-panel modal with the `src/mcp` engine. The modal drives the
 * same wizard data (agents, scope, catalog, instructions) but renders it as a
 * stepper instead of QuickPick prompts.
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { PanelHandlerContext } from './panelCompatHandler';
import { PanelMcpCompanionHandler } from './panelMcpCompanionHandler';
import { AGENT_ADAPTERS, findAdapterById } from '../../../mcp/adapters';
import { supportsScope, writeAdapterOutput } from '../../../mcp/adapterWriter';
import { MCP_CATALOG, findServerById } from '../../../mcp/catalog';
import {
  buildInstallGuide,
  formatPrerequisiteLine,
  verifyServerPrerequisites
} from '../../../mcp/prerequisites';
import { ConfigParseError } from '../../../mcp/configWriter';
import {
  addCompanionPackage,
  applyMainDartEdit,
  inspectCompanionProject,
  wireMainDart
} from '../../../mcp/companionPackage';
import { McpScope, McpServerValues } from '../../../mcp/types';

/** Shape of the payload the webview posts back for a write request. */
interface McpWriteRequest {
  agentIds: string[];
  scope: McpScope;
  serverIds: string[];
  /** serverId → parameter key → value. */
  parameters: Record<string, Record<string, string>>;
  /** serverId → instruction text (omitted when the user skipped it). */
  instructions: Record<string, string>;
  workspaceRoot?: string;
}

export class PanelMcpHandler extends PanelMcpCompanionHandler {
  constructor(protected readonly ctx: PanelHandlerContext) {
    super(ctx);
  }

  /** Open the modal and push the agent + catalog data into the webview. */
  public async openMcpHubModal(workspaceRoot?: string): Promise<void> {
    await this.ctx.openFlutterPanel();

    const root = workspaceRoot || this.ctx.getInitialProjectPath();
    const panel = this.ctx.getPanel();

    if (!panel) {
      return;
    }

    panel.webview.postMessage({
      command: 'openMcpHubModal',
      workspaceRoot: root
    });

    this.pushCatalogData(root);
  }

  /**
   * Send only the catalog payload, without asking the webview to open the
   * modal. Used when the modal is already open and requests a refresh, which
   * avoids an open/request loop.
   */
  public pushCatalogData(workspaceRoot?: string): void {
    const root = workspaceRoot || this.ctx.getInitialProjectPath();
    const panel = this.ctx.getPanel();

    if (!panel) {
      return;
    }

    // Push the static catalog data after the modal has mounted.
    panel.webview.postMessage({
      command: 'mcpHubData',
      agents: AGENT_ADAPTERS.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        capabilities: a.capabilities
      })),      servers: MCP_CATALOG.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        badge: s.badge ?? '',
        source: s.source ?? 'community',
        maintenance: s.maintenance ?? 'active',
        sourceUrl: s.sourceUrl ?? '',
        recommendedRemote: s.recommendedRemote === true,
        description: s.description,
        transport: s.transport,
        runtime: s.runtime,
        parameters: (s.parameters ?? []).map((p) => ({
          key: p.key,
          label: p.label,
          description: p.description ?? '',
          placeholder: p.placeholder ?? '',
          defaultValue: p.defaultValue ?? '',
          secret: p.secret === true,
          required: p.required === true
        })),
        defaultInstructions: s.defaultInstructions ?? '',
        instructionTemplates: (s.instructionTemplates ?? []).map((t) => ({
          label: t.label,
          description: t.description,
          value: t.value
        })),
        companionPackage: s.companionPackage
          ? {
              packageName: s.companionPackage.packageName,
              addCommand: s.companionPackage.addCommand,
              docsUrl: s.companionPackage.docsUrl,
              mainDartSnippet: s.companionPackage.mainDartSnippet,
              setupSteps: s.companionPackage.setupSteps
            }
          : undefined
      }))
    });
  }

  /** Resolve the workspace root for the write, honouring the chosen scope. */
  private async resolveWorkspaceRoot(explicit?: string): Promise<string | undefined> {
    if (explicit && explicit.trim().length > 0) {
      return explicit.trim();
    }

    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0) {
      return folders[0].uri.fsPath;
    }

    // Let the user pick a folder when the window has none open.
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      openLabel: 'Select Workspace Folder for MCP Configuration'
    });

    return picked && picked[0] ? picked[0].fsPath : undefined;
  }

  /** Run the prerequisite check for the selected servers and report back. */
  public async handleMcpCheckPrerequisites(serverIds: string[]): Promise<void> {
    const servers = serverIds
      .map((id) => findServerById(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    const report = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Air Flutter: Checking MCP prerequisites',
        cancellable: false
      },
      async (progress) =>
        verifyServerPrerequisites(servers, (name) => {
          progress.report({ message: `Checking ${name}…` });
        })
    );

    const guide = buildInstallGuide(report);

    this.ctx.getPanel()?.webview.postMessage({
      command: 'mcpPrereqResult',
      satisfied: report.satisfied,
      lines: report.results.map(formatPrerequisiteLine),
      missing: report.missing.map((m) => ({
        name: m.definition.name,
        purpose: m.definition.purpose,
        command: m.definition.installCommands[report.os],
        url: m.definition.downloadUrl
      }))
    });

    if (!report.satisfied) {
      // Also surface the full guide in the output channel for copy/paste.
      const channel = vscode.window.createOutputChannel('Air Flutter MCP Hub');
      channel.appendLine(guide.text);
      channel.show(true);
      vscode.window.showWarningMessage(
        `⚠️ ${report.missing.length} MCP prerequisite(s) missing: ${report.missing
          .map((m) => m.definition.name)
          .join(', ')}`
      );
    } else {
      vscode.window.showInformationMessage('✅ All MCP prerequisites are installed.');
    }
  }

  /** Perform the actual write for every selected agent. */
  public async handleMcpWrite(request: McpWriteRequest): Promise<void> {
    const panel = this.ctx.getPanel();

    try {
      const root =
        request.scope === 'workspace'
          ? await this.resolveWorkspaceRoot(request.workspaceRoot)
          : undefined;

      if (request.scope === 'workspace' && !root) {
        this.ctx.showErrorMessage(
          'No workspace folder selected. Choose Global scope or open a project first.'
        );
        panel?.webview.postMessage({ command: 'mcpWriteDone', cancelled: true });
        return;
      }

      const servers = request.serverIds
        .map((id) => findServerById(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s));

      if (servers.length === 0) {
        this.ctx.showErrorMessage('No MCP servers were selected.');
        panel?.webview.postMessage({ command: 'mcpWriteDone', cancelled: true });
        return;
      }

      // Fold the flat request maps into the engine's McpServerValues shape.
      const values: Record<string, McpServerValues> = {};
      for (const server of servers) {
        const params = request.parameters[server.id] ?? {};
        const instruction = (request.instructions[server.id] ?? '').trim();
        values[server.id] = instruction.length > 0
          ? { parameters: params, instructions: instruction }
          : { parameters: params };
      }

      const written: Array<{ agent: string; filePath: string; added: number; updated: number }> = [];
      const warnings: string[] = [];

      for (const agentId of request.agentIds) {
        const adapter = findAdapterById(agentId);
        if (!adapter) {
          warnings.push(`Unknown agent: ${agentId}`);
          continue;
        }

        if (!supportsScope(adapter, request.scope)) {
          warnings.push(`${adapter.name} does not support ${request.scope} MCP integration.`);
          continue;
        }

        const target = adapter.resolveTarget(request.scope, root);
        try {
          const { result } = await writeAdapterOutput(
            adapter,
            request.scope,
            root,
            servers,
            values
          );
          written.push({
            agent: adapter.name,
            filePath: target.path,
            added: result.added.length,
            updated: result.updated.length
          });
        } catch (error) {
          if (error instanceof ConfigParseError) {
            warnings.push(
              `${adapter.name}: existing file is not valid ${target.format.toUpperCase()} — left untouched.`
            );
          } else {
            const msg = error instanceof Error ? error.message : String(error);
            warnings.push(`${adapter.name}: ${msg}`);
          }
        }
      }

      this.ctx.getPanel()?.webview.postMessage({
        command: 'mcpWriteDone',
        cancelled: false,
        written,
        warnings,
        serverCount: servers.length
      });

      if (written.length > 0) {
        const summary = `✅ Prepared ${servers.length} MCP server(s) across ${written.length} integration file(s).`;
        this.ctx.postStatus(summary, 'success');

        vscode.window
          .showInformationMessage(
            summary,
            'Open Config',
            warnings.length > 0 ? 'View Warnings' : 'Dismiss'
          )
          .then(async (choice) => {
            if (choice === 'Open Config' && written[0]) {
              const doc = await vscode.workspace.openTextDocument(written[0].filePath);
              await vscode.window.showTextDocument(doc);
            } else if (choice === 'View Warnings') {
              vscode.window.showWarningMessage(warnings.join('  •  '));
            }
          });
      } else {
        this.ctx.showErrorMessage('No MCP configuration files were written.');
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`MCP Hub failed: ${msg}`);
      this.ctx.getPanel()?.webview.postMessage({
        command: 'mcpWriteDone',
        cancelled: false,
        written: [],
        warnings: [msg],
        serverCount: 0
      });
    }
  }
}
