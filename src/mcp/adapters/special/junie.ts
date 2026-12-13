import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace } from '../shared';

// -----------------------------------------------------------------------------
// JetBrains / Junie (JSON)
// -----------------------------------------------------------------------------
//
// Junie stores MCP servers in a dedicated `mcp.json`:
//   · project → <workspace>/.junie/mcp/mcp.json (shared via git)
//   · user    → ~/.junie/mcp/mcp.json
export const junieAdapter: McpAgentAdapter = {
  id: 'junie',
  name: 'JetBrains / Junie',
  description: 'Workspace .junie/mcp/mcp.json  ·  Global ~/.junie/mcp/mcp.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.junie', 'mcp', 'mcp.json'),
          format: 'json',
          label: 'Workspace .junie/mcp/mcp.json'
        }
      : {
          path: inHome('.junie', 'mcp', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.junie/mcp/mcp.json'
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
