/**
 * Air Flutter - MCP & AI Agent Hub
 * The rooCode adapter.
 *
 * Split out of ../mcpServersAdapters.ts on 2026-12-13, unchanged.
 */

import { McpAgentAdapter, McpScope } from '../../types';
import { inWorkspace } from '../shared';
import { buildMcpServersPayload } from './payload';


// -----------------------------------------------------------------------------
// Roo Code
// -----------------------------------------------------------------------------
export const rooCodeAdapter: McpAgentAdapter = {
  id: 'roo-code',
  name: 'Roo Code',
  description: 'Workspace .roo/mcp.json  ·  Global MCP is managed through Roo Code UI',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace'],
    note: 'Roo Code global storage is editor-managed and not portable across VS Code variants.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.roo', 'mcp.json'),
      format: 'json',
      label: 'Workspace .roo/mcp.json'
    };
  },
  buildConfigPayload: buildMcpServersPayload
};
