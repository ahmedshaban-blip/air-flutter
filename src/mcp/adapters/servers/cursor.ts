/**
 * Air Flutter - MCP & AI Agent Hub
 * The cursor adapter.
 *
 * Split out of ../mcpServersAdapters.ts on 2026-12-13, unchanged.
 */

import { McpAgentAdapter, McpScope } from '../../types';
import { inHome, inWorkspace } from '../shared';
import { buildMcpServersPayload } from './payload';


// -----------------------------------------------------------------------------
// Cursor
// -----------------------------------------------------------------------------
export const cursorAdapter: McpAgentAdapter = {
  id: 'cursor',
  name: 'Cursor',
  description: 'Workspace .cursor/mcp.json  ·  Global ~/.cursor/mcp.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.cursor', 'mcp.json'),
          format: 'json',
          label: 'Workspace .cursor/mcp.json'
        }
      : {
          path: inHome('.cursor', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.cursor/mcp.json'
        };
  },
  buildConfigPayload: buildMcpServersPayload
};
