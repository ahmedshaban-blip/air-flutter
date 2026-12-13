import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace } from '../shared';

// -----------------------------------------------------------------------------
// Amazon Q Developer (JSON)
// -----------------------------------------------------------------------------
//
// Amazon Q Developer gives precedence to workspace configuration:
//   · project → <workspace>/.amazonq/mcp.json
//   · user    → ~/.aws/amazonq/mcp.json
export const amazonQAdapter: McpAgentAdapter = {
  id: 'amazon-q',
  name: 'Amazon Q Developer',
  description: 'Workspace .amazonq/mcp.json  ·  Global ~/.aws/amazonq/mcp.json',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace', 'global'],
    note: 'Workspace configuration takes precedence over the user-level file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.amazonq', 'mcp.json'),
          format: 'json',
          label: 'Workspace .amazonq/mcp.json'
        }
      : {
          path: inHome('.aws', 'amazonq', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.aws/amazonq/mcp.json'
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
