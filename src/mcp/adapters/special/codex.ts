import { McpAgentAdapter, McpScope } from '../../types';
import { inHome, inWorkspace, toEnvMap, withInstructions } from '../shared';

// -----------------------------------------------------------------------------
// OpenAI Codex CLI / ChatGPT Desktop (TOML)
// -----------------------------------------------------------------------------
export const codexAdapter: McpAgentAdapter = {
  id: 'codex',
  name: 'OpenAI Codex CLI',
  description: 'Workspace .codex/config.toml  ·  Global ~/.codex/config.toml',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace', 'global'],
    note: 'A workspace .codex/config.toml is only read once the project is marked as trusted in Codex.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.codex', 'config.toml'),
          format: 'toml',
          label: 'Workspace .codex/config.toml (trusted projects only)'
        }
      : {
          path: inHome('.codex', 'config.toml'),
          format: 'toml',
          label: 'Global ~/.codex/config.toml'
        };
  },
  buildConfigPayload(servers, values) {
    // Codex uses [mcp_servers.<name>] tables with command/args/env.
    const mcp_servers: Record<string, unknown> = {};
    for (const server of servers) {
      const entry: Record<string, unknown> = {
        command: server.command,
        args: server.args
      };
      const env = toEnvMap(server, values[server.id]);
      if (Object.keys(env).length > 0) {
        entry.env = env;
      }
      mcp_servers[server.id] = withInstructions(entry, values[server.id]);
    }
    return { mcp_servers };
  }
};
