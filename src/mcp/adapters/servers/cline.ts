/**
 * Air Flutter - MCP & AI Agent Hub
 * The cline adapter.
 *
 * Split out of ../mcpServersAdapters.ts on 2026-12-13, unchanged.
 */

import { McpAgentAdapter, McpScope } from '../../types';
import { inHome } from '../shared';
import { buildMcpServersPayload } from './payload';


// -----------------------------------------------------------------------------
// Cline
// -----------------------------------------------------------------------------
export const clineAdapter: McpAgentAdapter = {
  id: 'cline',
  name: 'Cline',
  description: 'Global only: ~/.cline/data/settings/cline_mcp_settings.json',
  capabilities: {
    integrationMode: 'global-only',
    supportedScopes: ['global'],
    note: 'Cline does not document a native workspace MCP file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    void workspaceRoot;
    return {
      path: inHome('.cline', 'data', 'settings', 'cline_mcp_settings.json'),
      format: 'json',
      label: 'Global ~/.cline/data/settings/cline_mcp_settings.json'
    };
  },
  buildConfigPayload: buildMcpServersPayload
};
