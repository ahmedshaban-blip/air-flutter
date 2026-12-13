/**
 * Air Flutter - MCP & AI Agent Hub
 * The antigravity adapter.
 *
 * Split out of ../mcpServersAdapters.ts on 2026-12-13, unchanged.
 */

import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace, toEnvMap } from '../shared';


// -----------------------------------------------------------------------------
// Anti-Gravity
// -----------------------------------------------------------------------------
//
// Antigravity loads MCP servers from two documented scopes (see the official
// "Customization discovery" guide):
//   · Workspace: <workspace>/.agents/mcp_config.json
//   · Personal:  ~/.gemini/config/mcp_config.json
// Both the App and the CLI read the workspace `.agents/` folder (and each
// parent up to the repository root). The `agy mcp add` command writes only to
// the personal file, but a hand-written workspace file is honoured at runtime.
//
// NOTE: Antigravity's MCP loader ignores the `instructions` field (verified
// with `agy plugin validate`, which reports it as an unknown field), so this
// adapter must not emit it.
export const antigravityAdapter: McpAgentAdapter = {
  id: 'antigravity',
  name: 'Anti-Gravity',
  description: 'Workspace .agents/mcp_config.json  ·  Global ~/.gemini/config/mcp_config.json',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace', 'global'],
    note: 'The App and CLI read workspace .agents/mcp_config.json; personal servers live in ~/.gemini/config/mcp_config.json. Antigravity ignores the `instructions` field.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.agents', 'mcp_config.json'),
          format: 'json',
          label: 'Workspace .agents/mcp_config.json'
        }
      : {
          path: inHome('.gemini', 'config', 'mcp_config.json'),
          format: 'json',
          label: 'Global ~/.gemini/config/mcp_config.json'
        };
  },
  buildConfigPayload(servers, values) {
    // Anti-Gravity uses the same mcpServers shape; remote servers are
    // expressed with a serverUrl field rather than `url`. The `instructions`
    // field is intentionally omitted because Antigravity ignores it.
    const mcpServers: Record<string, unknown> = {};
    for (const server of servers) {
      if (server.transport === 'stdio') {
        mcpServers[server.id] = buildStdioEntry(server, values[server.id], false, false);
      } else {
        const entry: Record<string, unknown> = {
          serverUrl: server.url
        };
        const env = toEnvMap(server, values[server.id]);
        if (Object.keys(env).length > 0) {
          entry.env = env;
        }
        mcpServers[server.id] = entry;
      }
    }
    return { mcpServers };
  }
};
