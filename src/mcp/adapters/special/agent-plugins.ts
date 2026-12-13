import { McpAgentAdapter, McpScope, McpServerDefinition, McpServerValues } from '../../types';
import { inWorkspace, toEnvMap } from '../shared';


// -----------------------------------------------------------------------------
// Agent Plugins 1.0 (portable open standard) — workspace or global
// -----------------------------------------------------------------------------
//
// Agent Plugins 1.0 (agent-plugins.org) is a vendor-neutral standard that
// bundles skills and MCP servers into one portable directory. In a workspace
// the package lives under `.agents/plugins/<name>/`; the manifest is a root
// `plugin.json` and the MCP servers sit in a root `mcp.json`.
//
// Verified against the published 1.0.0 spec:
//   · `plugin.json` requires `$schema` + `name` (lowercase letters/digits/-
//     and periods).
//   · `mcp.json` has exactly `$schema` + `mcpServers`; every entry needs an
//     explicit `type` (`stdio` | `streamable-http` | `sse`).
//   · `${PLUGIN_ROOT}` / `${PLUGIN_DATA}` are expanded in args, env, cwd.
//
// Compatible clients (launch set): VS Code, GitHub Copilot, Cursor, Codex,
// ChatGPT, Kiro, Vercel AI agents.
const AGENT_PLUGINS_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
const AGENT_PLUGINS_MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json';

/** Build a single Agent Plugins portable MCP entry (with explicit `type`). */
function buildPortableMcpEntry(
  server: McpServerDefinition,
  values: McpServerValues | undefined
): Record<string, unknown> {
  if (server.transport === 'stdio') {
    // The portable spec keeps `command` as one executable token resolved by the
    // platform's own search rules, so the raw command is used verbatim (no
    // Windows `cmd.exe` shim wrapping) to stay cross-platform.
    const entry: Record<string, unknown> = {
      type: 'stdio',
      command: server.command
    };
    if (server.args.length > 0) entry.args = [...server.args];
    const env = toEnvMap(server, values);
    if (Object.keys(env).length > 0) entry.env = env;
    return entry;
  }
  const entry: Record<string, unknown> = {
    type: server.transport === 'sse' ? 'sse' : 'streamable-http',
    url: server.url
  };
  const env = toEnvMap(server, values);
  if (Object.keys(env).length > 0) entry.env = env;
  return entry;
}

export const agentPluginsAdapter: McpAgentAdapter = {
  id: 'agent-plugins',
  name: 'Agent Plugins 1.0 (portable)',
  description: 'Workspace .agents/plugins/air-flutter/{plugin.json, mcp.json}',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace'],
    outputKind: 'plugin',
    bundlesFor: ['copilot', 'cursor', 'codex', 'kiro', 'gemini-cli'],
    note: 'Open standard shared by VS Code, Copilot, Cursor, Codex, ChatGPT and Kiro. Servers are declared in mcp.json with an explicit transport type.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.agents', 'plugins', 'air-flutter', 'mcp.json'),
      format: 'json',
      label: 'Workspace Agent Plugins package · .agents/plugins/air-flutter/mcp.json'
    };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of servers) {
      mcpServers[server.id] = buildPortableMcpEntry(server, values[server.id]);
    }
    return { $schema: AGENT_PLUGINS_MCP_SCHEMA, mcpServers };
  },
  companionFiles() {
    const manifest = {
      $schema: AGENT_PLUGINS_SCHEMA,
      name: 'air-flutter',
      version: '1.0.0',
      description: 'Flutter-focused MCP servers written by the Air Flutter MCP Hub.',
      license: 'MIT',
      keywords: ['flutter', 'dart', 'mcp']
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
