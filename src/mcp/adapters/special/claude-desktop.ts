import { McpAgentAdapter, McpScope } from '../../types';
import { appData, buildStdioEntry, inHome, macOSAppSupport, platformPath } from '../shared';

// -----------------------------------------------------------------------------
// Claude Desktop (global only)
// -----------------------------------------------------------------------------
export const claudeDesktopAdapter: McpAgentAdapter = {
  id: 'claude-desktop',
  name: 'Claude Desktop',
  description: 'Global only: claude_desktop_config.json (macOS / Windows / Linux)',
  capabilities: {
    integrationMode: 'global-only',
    supportedScopes: ['global'],
    note: 'Claude Desktop has no project-specific MCP configuration.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    // Claude Desktop is a machine-wide app; both scopes resolve to its
    // single global config. A note is surfaced by the wizard.
    void scope;
    void workspaceRoot;
    const target = platformPath({
      windows: `${appData()}\\Claude\\claude_desktop_config.json`,
      macos: `${macOSAppSupport()}/Claude/claude_desktop_config.json`,
      linux: inHome('.config', 'Claude', 'claude_desktop_config.json')
    });
    return {
      path: target,
      format: 'json',
      label: 'Global claude_desktop_config.json'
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
