import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace } from '../shared';

// -----------------------------------------------------------------------------
// GitHub Copilot (VS Code native MCP)
// -----------------------------------------------------------------------------
export const copilotAdapter: McpAgentAdapter = {
  id: 'copilot',
  name: 'GitHub Copilot',
  description: 'Workspace .mcp.json  ·  Global ~/.copilot/mcp-config.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.mcp.json'),
          format: 'json',
          label: 'Workspace .mcp.json'
        }
      : {
          path: inHome('.copilot', 'mcp-config.json'),
          format: 'json',
          label: 'Global ~/.copilot/mcp-config.json'
        };
  },
  buildConfigPayload(servers, values) {
    // Portable Copilot configuration uses the mcpServers convention. VS Code
    // expects an explicit `type` discriminator, so it is emitted here.
    const config: Record<string, unknown> = {};
    for (const server of servers) {
      config[server.id] = buildStdioEntry(server, values[server.id], true);
    }
    return { mcpServers: config };
  }
};
