/**
 * Air Flutter - MCP & AI Agent Hub
 * Adapters for agents that use the `mcpServers` object convention.
 *
 * Cursor, Cline, Roo Code, Windsurf/Cascade and Anti-Gravity all read a
 * `mcpServers` map of { command, args, env } entries, differing only in the
 * file location.
 */

import { McpAgentAdapter, McpScope, McpServerDefinition, McpServerValues } from '../types';
import {
  appData,
  buildStdioEntry,
  expandServers,
  inHome,
  inWorkspace,
  platformPath,
  resolveServerUrl,
  toEnvMap,
  toHeadersMap
} from './shared';

/** Shared payload builder for every `mcpServers`-style agent. */
function buildMcpServersPayload(
  servers: McpServerDefinition[],
  values: Record<string, McpServerValues>
): Record<string, unknown> {
  const mcpServers: Record<string, unknown> = {};
  for (const server of expandServers(servers)) {
    mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
  }
  return { mcpServers };
}

// -----------------------------------------------------------------------------
// Cursor
// -----------------------------------------------------------------------------
export const cursorAdapter: McpAgentAdapter = {
  id: 'cursor',
  name: 'Cursor',
  description: 'Workspace .cursor/mcp.json  ·  Global ~/.cursor/mcp.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.cursor', 'mcp.json'),
          format: 'json',
          label: 'Workspace .cursor/mcp.json'
        }
      : {
          path: inHome('.cursor', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.cursor/mcp.json'
        };
  },
  buildConfigPayload: buildMcpServersPayload
};

// -----------------------------------------------------------------------------
// Cline
// -----------------------------------------------------------------------------
export const clineAdapter: McpAgentAdapter = {
  id: 'cline',
  name: 'Cline',
  description: 'Global only: ~/.cline/data/settings/cline_mcp_settings.json',
  capabilities: {
    integrationMode: 'global-only',
    supportedScopes: ['global'],
    note: 'Cline does not document a native workspace MCP file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    void workspaceRoot;
    return {
      path: inHome('.cline', 'data', 'settings', 'cline_mcp_settings.json'),
      format: 'json',
      label: 'Global ~/.cline/data/settings/cline_mcp_settings.json'
    };
  },
  buildConfigPayload: buildMcpServersPayload
};

// -----------------------------------------------------------------------------
// Roo Code
// -----------------------------------------------------------------------------
export const rooCodeAdapter: McpAgentAdapter = {
  id: 'roo-code',
  name: 'Roo Code',
  description: 'Workspace .roo/mcp.json  ·  Global MCP is managed through Roo Code UI',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace'],
    note: 'Roo Code global storage is editor-managed and not portable across VS Code variants.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.roo', 'mcp.json'),
      format: 'json',
      label: 'Workspace .roo/mcp.json'
    };
  },
  buildConfigPayload: buildMcpServersPayload
};

// -----------------------------------------------------------------------------
// Windsurf / Cascade
// -----------------------------------------------------------------------------
export const windsurfAdapter: McpAgentAdapter = {
  id: 'windsurf',
  name: 'Windsurf / Cascade',
  description: 'Global only: Devin/Cascade mcp_config.json in the OS user config directory',
  capabilities: {
    integrationMode: 'global-only',
    supportedScopes: ['global'],
    note: 'Windsurf does not document a native workspace MCP file; Cascade uses the shared Devin config.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    void workspaceRoot;
    return {
      path: platformPath({
        windows: inWorkspace(appData(), 'devin', 'mcp_config.json'),
        macos: inHome('.config', 'devin', 'mcp_config.json'),
        linux: inHome('.config', 'devin', 'mcp_config.json')
      }),
      format: 'json',
      label: 'Global Devin/Cascade mcp_config.json'
    };
  },
  buildConfigPayload: buildMcpServersPayload
};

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
    for (const server of expandServers(servers)) {
      if (server.transport === 'stdio') {
        mcpServers[server.id] = buildStdioEntry(server, values[server.id], false, false);
      } else {
        const entry: Record<string, unknown> = {
          serverUrl: resolveServerUrl(server, values[server.id])
        };
        const headers = toHeadersMap(server, values[server.id]);
        if (Object.keys(headers).length > 0) {
          entry.headers = headers;
        }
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
