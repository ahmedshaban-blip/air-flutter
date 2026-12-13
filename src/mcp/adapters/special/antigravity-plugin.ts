import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inWorkspace, toEnvMap } from '../shared';

// -----------------------------------------------------------------------------
// Antigravity Plugin (workspace-only bundled plugin)
// -----------------------------------------------------------------------------
//
// Antigravity plugins bundle MCP servers (+ skills, rules, agents, hooks) into
// a versioned directory under `.agents/plugins/<name>/`. The manifest is
// `plugin.json` and the MCP servers live in a sibling `mcp_config.json`. Bundled
// servers are namespaced as `<plugin-name>_<server-key>` and their tool calls
// are namespaced too. Verified against `agy plugin validate`.
export const antigravityPluginAdapter: McpAgentAdapter = {
  id: 'antigravity-plugin',
  name: 'Anti-Gravity Plugin',
  description: 'Workspace .agents/plugins/air-flutter/{plugin.json, mcp_config.json}',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace'],
    outputKind: 'plugin',
    bundlesFor: ['antigravity'],
    note: 'Bundles servers as an Antigravity plugin (namespaced air-flutter_<server>). Antigravity ignores the `instructions` field.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.agents', 'plugins', 'air-flutter', 'mcp_config.json'),
      format: 'json',
      label: 'Workspace Antigravity plugin · .agents/plugins/air-flutter/mcp_config.json'
    };
  },
  buildConfigPayload(servers, values) {
    // Same mcpServers shape as the plain Antigravity adapter; `instructions`
    // is omitted because the Antigravity loader ignores it.
    const mcpServers: Record<string, unknown> = {};
    for (const server of servers) {
      if (server.transport === 'stdio') {
        mcpServers[server.id] = buildStdioEntry(server, values[server.id], false, false);
      } else {
        const entry: Record<string, unknown> = { serverUrl: server.url };
        const env = toEnvMap(server, values[server.id]);
        if (Object.keys(env).length > 0) {
          entry.env = env;
        }
        mcpServers[server.id] = entry;
      }
    }
    return { mcpServers };
  },
  companionFiles() {
    // A minimal, valid plugin.json manifest. `name` must be kebab-case.
    const manifest = {
      $schema: 'https://antigravity.google/schemas/v1/plugin.json',
      name: 'air-flutter',
      displayName: 'Air Flutter MCP Servers',
      version: '1.0.0',
      description: 'Flutter-focused MCP servers written by the Air Flutter MCP Hub.'
    };
    return [
      {
        relativePath: 'plugin.json',
        format: 'json' as const,
        contents: `${JSON.stringify(manifest, null, 2)}\n`
      }
    ];
  }
};
