/**
 * Air Flutter - MCP & AI Agent Hub
 * The windsurf adapter.
 *
 * Split out of ../mcpServersAdapters.ts on 2026-12-13, unchanged.
 */

import { McpAgentAdapter, McpScope } from '../../types';
import { appData, inHome, inWorkspace, platformPath } from '../shared';
import { buildMcpServersPayload } from './payload';


// -----------------------------------------------------------------------------
// Windsurf / Cascade
// -----------------------------------------------------------------------------
export const windsurfAdapter: McpAgentAdapter = {
  id: 'windsurf',
  name: 'Windsurf / Cascade',
  description: 'Global only: Devin/Cascade mcp_config.json in the OS user config directory',
  capabilities: {
    integrationMode: 'global-only',
    supportedScopes: ['global'],
    note: 'Windsurf does not document a native workspace MCP file; Cascade uses the shared Devin config.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    void workspaceRoot;
    return {
      path: platformPath({
        windows: inWorkspace(appData(), 'devin', 'mcp_config.json'),
        macos: inHome('.config', 'devin', 'mcp_config.json'),
        linux: inHome('.config', 'devin', 'mcp_config.json')
      }),
      format: 'json',
      label: 'Global Devin/Cascade mcp_config.json'
    };
  },
  buildConfigPayload: buildMcpServersPayload
};
