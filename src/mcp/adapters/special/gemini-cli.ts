import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace } from '../shared';

// -----------------------------------------------------------------------------
// Gemini CLI (JSON)
// -----------------------------------------------------------------------------
//
// Gemini CLI reads a `settings.json`. Project settings live in
// <workspace>/.gemini/settings.json and override the user file at
// ~/.gemini/settings.json. MCP servers are nested under `mcpServers`.
export const geminiCliAdapter: McpAgentAdapter = {
  id: 'gemini-cli',
  name: 'Gemini CLI',
  description: 'Workspace .gemini/settings.json  ·  Global ~/.gemini/settings.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.gemini', 'settings.json'),
          format: 'json',
          label: 'Workspace .gemini/settings.json'
        }
      : {
          path: inHome('.gemini', 'settings.json'),
          format: 'json',
          label: 'Global ~/.gemini/settings.json'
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
