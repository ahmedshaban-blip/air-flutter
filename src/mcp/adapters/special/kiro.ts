import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace } from '../shared';

// -----------------------------------------------------------------------------
// Kiro (AWS)
// -----------------------------------------------------------------------------
//
// Kiro keeps its MCP servers in a dedicated `mcp.json` (distinct from the
// general `.kiro/settings.json`): <workspace>/.kiro/settings/mcp.json, with the
// user equivalent at ~/.kiro/settings/mcp.json.
export const kiroAdapter: McpAgentAdapter = {
  id: 'kiro',
  name: 'Kiro',
  description: 'Workspace .kiro/settings/mcp.json  ·  Global ~/.kiro/settings/mcp.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.kiro', 'settings', 'mcp.json'),
          format: 'json',
          label: 'Workspace .kiro/settings/mcp.json'
        }
      : {
          path: inHome('.kiro', 'settings', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.kiro/settings/mcp.json'
        };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of servers) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};
