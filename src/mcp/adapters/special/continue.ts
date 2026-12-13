import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace, withInstructions } from '../shared';

// -----------------------------------------------------------------------------
// Continue (YAML)
// -----------------------------------------------------------------------------
export const continueAdapter: McpAgentAdapter = {
  id: 'continue',
  name: 'Continue',
  description: 'Workspace .continue/mcpServers/air-flutter.yaml  ·  Global ~/.continue/mcpServers/air-flutter.yaml',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.continue', 'mcpServers', 'air-flutter.yaml'),
          format: 'yaml',
          label: 'Workspace .continue/mcpServers/air-flutter.yaml'
        }
      : {
          path: inHome('.continue', 'mcpServers', 'air-flutter.yaml'),
          format: 'yaml',
          label: 'Global ~/.continue/mcpServers/air-flutter.yaml'
        };
  },
  buildConfigPayload(servers, values) {
    // Continue models MCP servers as a top-level list of named entries.
    const mcpServers = servers.map((server) => {
      const entry: Record<string, unknown> = {
        name: server.id,
        ...buildStdioEntry(server, values[server.id])
      };
      return withInstructions(entry, values[server.id]);
    });
    return {
      name: 'Air Flutter MCP servers',
      version: '1.0.0',
      schema: 'v1',
      mcpServers
    };
  }
};
