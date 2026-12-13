import * as path from 'path';
import { McpAgentAdapter, McpScope } from '../../types';
import { buildStdioEntry, inHome, inWorkspace } from '../shared';

// -----------------------------------------------------------------------------
// Claude Code (JSON)
// -----------------------------------------------------------------------------
//
// Claude Code supports three scopes. The two that map onto Air Flutter's model:
//   · project → <workspace>/.mcp.json     (shared via git, needs approval)
//   · user    → ~/.claude.json            (all projects)
// The `local` scope also lives in ~/.claude.json, keyed by project path; the
// user-scope file is used here because it is the portable, documented path.
export const claudeCodeAdapter: McpAgentAdapter = {
  id: 'claude-code',
  name: 'Claude Code',
  description: 'Workspace .mcp.json  ·  Global ~/.claude.json',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace', 'global'],
    note: 'Workspace .mcp.json is shared via git and requires approval on first load.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.mcp.json'),
          format: 'json',
          label: 'Workspace .mcp.json (project scope)'
        }
      : {
          path: inHome('.claude.json'),
          format: 'json',
          label: 'Global ~/.claude.json (user scope)'
        };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of servers) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id], true);
    }
    return { mcpServers };
  }
};
