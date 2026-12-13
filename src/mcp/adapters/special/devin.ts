import { McpAgentAdapter, McpScope } from '../../types';
import { appData, buildStdioEntry, inHome, inWorkspace, platformPath } from '../shared';

// -----------------------------------------------------------------------------
// Devin
// -----------------------------------------------------------------------------
export const devinAdapter: McpAgentAdapter = {
  id: 'devin',
  name: 'Devin',
  description:
    'Workspace .devin/mcp_config.json  ·  Global ~/.config/devin/mcp_config.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.devin', 'mcp_config.json'),
          format: 'json',
          label: 'Workspace .devin/mcp_config.json'
        }
      : {
          path: platformPath({
            windows: `${appData()}\\devin\\mcp_config.json`,
            macos: inHome('.config', 'devin', 'mcp_config.json'),
            linux: inHome('.config', 'devin', 'mcp_config.json')
          }),
          format: 'json',
          label: 'Global ~/.config/devin/mcp_config.json'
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
