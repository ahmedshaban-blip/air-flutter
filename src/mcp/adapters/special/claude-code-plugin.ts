import * as path from 'path';
import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inWorkspace, toEnvMap, withInstructions } from '../shared';

// -----------------------------------------------------------------------------
// Claude Code Plugin (workspace)
// -----------------------------------------------------------------------------
//
// Claude Code plugins use a `.claude-plugin/plugin.json` manifest with the
// components at the plugin root. MCP servers are declared in a root `.mcp.json`
// (the same `mcpServers` shape Claude Code reads elsewhere). `name` is the only
// required manifest field.
export const claudeCodePluginAdapter: McpAgentAdapter = {
  id: 'claude-code-plugin',
  name: 'Claude Code Plugin',
  description: 'Workspace .claude-plugin + .mcp.json bundle',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace'],
    outputKind: 'plugin',
    bundlesFor: ['claude-code'],
    note: 'Bundles servers as a Claude Code plugin (manifest at .claude-plugin/plugin.json, servers in .mcp.json).'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, 'air-flutter-plugin', '.mcp.json'),
      format: 'json',
      label: 'Workspace Claude Code plugin · air-flutter-plugin/.mcp.json'
    };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of servers) {
      if (server.transport === 'stdio') {
        mcpServers[server.id] = buildStdioEntry(server, values[server.id], true);
      } else {
        const entry: Record<string, unknown> = {
          type: server.transport === 'sse' ? 'sse' : 'http',
          url: server.url
        };
        const env = toEnvMap(server, values[server.id]);
        if (Object.keys(env).length > 0) entry.env = env;
        mcpServers[server.id] = withInstructions(entry, values[server.id]);
      }
    }
    return { mcpServers };
  },
  companionFiles() {
    const manifest = {
      name: 'air-flutter',
      version: '1.0.0',
      description: 'Flutter-focused MCP servers written by the Air Flutter MCP Hub.',
      author: { name: 'Air Flutter' }
    };
    return [
      {
        relativePath: path.join('.claude-plugin', 'plugin.json'),
        format: 'json' as const,
        contents: `${JSON.stringify(manifest, null, 2)}\n`
      }
    ];
  }
};
