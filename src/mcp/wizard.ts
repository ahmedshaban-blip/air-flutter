/**
 * Air Flutter - MCP & AI Agent Hub
 * Interactive wizard orchestration.
 *
 * Flow:
 *   1. Select target agent(s)          (multi-select QuickPick)
 *   2. Select installation scope       (QuickPick)
 *   3. Select MCP servers from catalog (grouped multi-select QuickPick)
 *   4. Collect parameters per server   (sequential input boxes)
 *   5. Verify prerequisites            (progress + guide when missing)
 *   6. Confirm and write               (deep-merge, backup, notify)
 */

import * as vscode from 'vscode';
import { McpCategory, McpInstallSummary } from './types';
import { McpWizardSteps } from './wizardSteps';

/** The interactive MCP setup wizard. The steps live in ./wizardSteps. */
export class McpWizard extends McpWizardSteps {
  /** Entry point invoked by the registered command. */
  public async run(): Promise<McpInstallSummary> {
    const cancelled: McpInstallSummary = {
      results: [],
      warnings: [],
      cancelled: true
    };

    try {
      // Step 1: target agents -------------------------------------------------
      const adapters = await this.pickAgents();
      if (!adapters) return cancelled;

      // Step 2: scope ---------------------------------------------------------
      const scope = await this.pickScope(adapters);
      if (!scope) return cancelled;

      const workspaceRoot = await this.resolveWorkspaceRoot(scope);
      if (scope === 'workspace' && !workspaceRoot) {
        vscode.window.showWarningMessage(
          'No workspace folder is open. Choose Global scope or open a Flutter project first.'
        );
        return cancelled;
      }

      // Step 3: servers -------------------------------------------------------
      const servers = await this.pickServers();
      if (!servers || servers.length === 0) return cancelled;

      // Step 4: parameters ----------------------------------------------------
      const values = await this.collectParameters(servers);
      if (!values) return cancelled;

      // Step 5: prerequisites -------------------------------------------------
      const report = await this.checkPrerequisites(servers);
      if (!report.satisfied) {
        const proceed = await this.handleMissingPrerequisites(report);
        if (!proceed) return cancelled;
      }

      // Step 6: confirm + write ----------------------------------------------
      return await this.confirmAndWrite(adapters, scope, servers, values, workspaceRoot);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.output.appendLine(`[ERROR] ${message}`);
      if (error instanceof Error && error.stack) {
        this.output.appendLine(error.stack);
      }
      vscode.window.showErrorMessage(`Air Flutter MCP Hub failed: ${message}`);
      return { results: [], warnings: [message], cancelled: false };
    }
  }
}

/** Category helper re-exported for potential external tooling. */
export type { McpCategory };
