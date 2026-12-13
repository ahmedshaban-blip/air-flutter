import { McpAgentAdapter, McpScope } from '../../types';
import { inHome, inWorkspace, toEnvMap, withInstructions } from '../shared';

// -----------------------------------------------------------------------------
// OpenCode (JSON)
// -----------------------------------------------------------------------------
export const openCodeAdapter: McpAgentAdapter = {
  id: 'opencode',
  name: 'OpenCode',
  description: 'Workspace opencode.json  ·  Global ~/.config/opencode/opencode.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, 'opencode.json'),
          format: 'json',
          label: 'Workspace opencode.json'
        }
      : {
          path: inHome('.config', 'opencode', 'opencode.json'),
          format: 'json',
          label: 'Global ~/.config/opencode/opencode.json'
        };
  },
  buildConfigPayload(servers, values) {
    // OpenCode nests servers under an `mcp` key; local entries carry a
    // `type: local` discriminator and full command array.
    const mcp: Record<string, unknown> = {};
    for (const server of servers) {
      const env = toEnvMap(server, values[server.id]);
      if (server.transport === 'stdio') {
        mcp[server.id] = withInstructions({
          type: 'local',
          command: [server.command, ...server.args],
          enabled: true,
          ...(Object.keys(env).length > 0 ? { environment: env } : {})
        }, values[server.id]);
      } else {
        mcp[server.id] = withInstructions({
          type: 'remote',
          url: server.url,
          enabled: true,
          ...(Object.keys(env).length > 0 ? { environment: env } : {})
        }, values[server.id]);
      }
    }
    return { mcp };
  }
};
