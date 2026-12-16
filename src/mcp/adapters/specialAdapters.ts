/**
 * Air Flutter - MCP & AI Agent Hub
 * Adapters for VS Code-native MCP hosts and other specialized agents.
 */

import * as path from 'path';
import {
  McpAgentAdapter,
  McpScope,
  McpServerDefinition,
  McpServerValues
} from '../types';
import { resolveStdioCommand } from '../executableResolver';
import {
  appData,
  buildStdioEntry,
  expandServers,
  inHome,
  inWorkspace,
  macOSAppSupport,
  platformPath,
  resolveServerArgs,
  resolveServerUrl,
  toEnvMap,
  toHeadersMap,
  withInstructions
} from './shared';

// -----------------------------------------------------------------------------
// GitHub Copilot (VS Code native MCP)
// -----------------------------------------------------------------------------
export const copilotAdapter: McpAgentAdapter = {
  id: 'copilot',
  name: 'GitHub Copilot',
  description: 'Workspace .mcp.json  ·  Global ~/.copilot/mcp-config.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.mcp.json'),
          format: 'json',
          label: 'Workspace .mcp.json'
        }
      : {
          path: inHome('.copilot', 'mcp-config.json'),
          format: 'json',
          label: 'Global ~/.copilot/mcp-config.json'
        };
  },
  buildConfigPayload(servers, values) {
    // Portable Copilot configuration uses the mcpServers convention. VS Code
    // expects an explicit `type` discriminator, so it is emitted here.
    const config: Record<string, unknown> = {};
    for (const server of expandServers(servers)) {
      config[server.id] = buildStdioEntry(server, values[server.id], true);
    }
    return { mcpServers: config };
  }
};

// -----------------------------------------------------------------------------
// Devin
// -----------------------------------------------------------------------------
export const devinAdapter: McpAgentAdapter = {
  id: 'devin',
  name: 'Devin',
  description:
    'Workspace .devin/mcp_config.json  ·  Global ~/.config/devin/mcp_config.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.devin', 'mcp_config.json'),
          format: 'json',
          label: 'Workspace .devin/mcp_config.json'
        }
      : {
          path: platformPath({
            windows: `${appData()}\\devin\\mcp_config.json`,
            macos: inHome('.config', 'devin', 'mcp_config.json'),
            linux: inHome('.config', 'devin', 'mcp_config.json')
          }),
          format: 'json',
          label: 'Global ~/.config/devin/mcp_config.json'
        };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};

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
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};

// -----------------------------------------------------------------------------
// Continue (YAML)
// -----------------------------------------------------------------------------
export const continueAdapter: McpAgentAdapter = {
  id: 'continue',
  name: 'Continue',
  description: 'Workspace .continue/mcpServers/air-flutter.yaml  ·  Global ~/.continue/mcpServers/air-flutter.yaml',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.continue', 'mcpServers', 'air-flutter.yaml'),
          format: 'yaml',
          label: 'Workspace .continue/mcpServers/air-flutter.yaml'
        }
      : {
          path: inHome('.continue', 'mcpServers', 'air-flutter.yaml'),
          format: 'yaml',
          label: 'Global ~/.continue/mcpServers/air-flutter.yaml'
        };
  },
  buildConfigPayload(servers, values) {
    // Continue models MCP servers as a top-level list of named entries.
    const mcpServers = expandServers(servers).map((server) => {
      const entry: Record<string, unknown> = {
        name: server.id,
        ...buildStdioEntry(server, values[server.id])
      };
      return withInstructions(entry, values[server.id]);
    });
    return {
      name: 'Air Flutter MCP servers',
      version: '1.0.0',
      schema: 'v1',
      mcpServers
    };
  }
};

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
    for (const server of expandServers(servers)) {
      const env = toEnvMap(server, values[server.id]);
      if (server.transport === 'stdio') {
        const resolvedArgs = resolveServerArgs(server, values[server.id]);
        const launched = resolveStdioCommand(server.command, resolvedArgs);
        mcp[server.id] = withInstructions({
          type: 'local',
          command: [launched.command, ...launched.args],
          enabled: true,
          ...(Object.keys(env).length > 0 ? { environment: env } : {})
        }, values[server.id]);
      } else {
        const headers = toHeadersMap(server, values[server.id]);
        mcp[server.id] = withInstructions({
          type: 'remote',
          url: resolveServerUrl(server, values[server.id]),
          enabled: true,
          ...(Object.keys(headers).length > 0 ? { headers } : {}),
          ...(Object.keys(env).length > 0 ? { environment: env } : {})
        }, values[server.id]);
      }
    }
    return { mcp };
  }
};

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
    // Codex uses [mcp_servers.<name>] tables with command/args/env for stdio
    // and url/http_headers for remote HTTP/SSE servers.
    const mcp_servers: Record<string, unknown> = {};
    for (const server of expandServers(servers)) {
      const entry: Record<string, unknown> = {};
      if (server.transport === 'stdio') {
        const resolvedArgs = resolveServerArgs(server, values[server.id]);
        const launched = resolveStdioCommand(server.command, resolvedArgs);
        entry.command = launched.command;
        entry.args = launched.args;
        const env = toEnvMap(server, values[server.id]);
        if (Object.keys(env).length > 0) {
          entry.env = env;
        }
      } else {
        entry.url = resolveServerUrl(server, values[server.id]);
        const headers = toHeadersMap(server, values[server.id]);
        if (Object.keys(headers).length > 0) {
          entry.http_headers = headers;
        }
        const env = toEnvMap(server, values[server.id]);
        if (Object.keys(env).length > 0) {
          entry.env = env;
        }
      }
      mcp_servers[server.id] = withInstructions(entry, values[server.id]);
    }
    return { mcp_servers };
  }
};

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
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id], true);
    }
    return { mcpServers };
  }
};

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
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};

// -----------------------------------------------------------------------------
// Kiro (AWS)
// -----------------------------------------------------------------------------
//
// Kiro keeps its MCP servers in a dedicated `mcp.json` (distinct from the
// general `.kiro/settings.json`): <workspace>/.kiro/settings/mcp.json, with the
// user equivalent at ~/.kiro/settings/mcp.json.
export const kiroAdapter: McpAgentAdapter = {
  id: 'kiro',
  name: 'Kiro',
  description: 'Workspace .kiro/settings/mcp.json  ·  Global ~/.kiro/settings/mcp.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.kiro', 'settings', 'mcp.json'),
          format: 'json',
          label: 'Workspace .kiro/settings/mcp.json'
        }
      : {
          path: inHome('.kiro', 'settings', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.kiro/settings/mcp.json'
        };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};

// -----------------------------------------------------------------------------
// JetBrains / Junie (JSON)
// -----------------------------------------------------------------------------
//
// Junie stores MCP servers in a dedicated `mcp.json`:
//   · project → <workspace>/.junie/mcp/mcp.json (shared via git)
//   · user    → ~/.junie/mcp/mcp.json
export const junieAdapter: McpAgentAdapter = {
  id: 'junie',
  name: 'JetBrains / Junie',
  description: 'Workspace .junie/mcp/mcp.json  ·  Global ~/.junie/mcp/mcp.json',
  capabilities: { integrationMode: 'native-config', supportedScopes: ['workspace', 'global'] },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.junie', 'mcp', 'mcp.json'),
          format: 'json',
          label: 'Workspace .junie/mcp/mcp.json'
        }
      : {
          path: inHome('.junie', 'mcp', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.junie/mcp/mcp.json'
        };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};

// -----------------------------------------------------------------------------
// Amazon Q Developer (JSON)
// -----------------------------------------------------------------------------
//
// Amazon Q Developer gives precedence to workspace configuration:
//   · project → <workspace>/.amazonq/mcp.json
//   · user    → ~/.aws/amazonq/mcp.json
export const amazonQAdapter: McpAgentAdapter = {
  id: 'amazon-q',
  name: 'Amazon Q Developer',
  description: 'Workspace .amazonq/mcp.json  ·  Global ~/.aws/amazonq/mcp.json',
  capabilities: {
    integrationMode: 'native-config',
    supportedScopes: ['workspace', 'global'],
    note: 'Workspace configuration takes precedence over the user-level file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    return scope === 'workspace'
      ? {
          path: inWorkspace(workspaceRoot, '.amazonq', 'mcp.json'),
          format: 'json',
          label: 'Workspace .amazonq/mcp.json'
        }
      : {
          path: inHome('.aws', 'amazonq', 'mcp.json'),
          format: 'json',
          label: 'Global ~/.aws/amazonq/mcp.json'
        };
  },
  buildConfigPayload(servers, values) {
    const mcpServers: Record<string, unknown> = {};
    for (const server of expandServers(servers)) {
      mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
    }
    return { mcpServers };
  }
};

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
    const resolvedArgs = resolveServerArgs(server, values);
    const entry: Record<string, unknown> = {
      type: 'stdio',
      command: server.command
    };
    if (resolvedArgs.length > 0) entry.args = resolvedArgs;
    const env = toEnvMap(server, values);
    if (Object.keys(env).length > 0) entry.env = env;
    return entry;
  }
  const entry: Record<string, unknown> = {
    type: server.transport === 'sse' ? 'sse' : 'streamable-http',
    url: resolveServerUrl(server, values)
  };
  const headers = toHeadersMap(server, values);
  if (Object.keys(headers).length > 0) entry.headers = headers;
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
    for (const server of expandServers(servers)) {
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
    for (const server of expandServers(servers)) {
      if (server.transport === 'stdio') {
        mcpServers[server.id] = buildStdioEntry(server, values[server.id], true);
      } else {
        const entry: Record<string, unknown> = {
          type: server.transport === 'sse' ? 'sse' : 'http',
          url: resolveServerUrl(server, values[server.id])
        };
        const headers = toHeadersMap(server, values[server.id]);
        if (Object.keys(headers).length > 0) entry.headers = headers;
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

// -----------------------------------------------------------------------------
// SDK and UI integrations (generated artifacts, not auto-loaded config files)
// -----------------------------------------------------------------------------
export const crewAiAdapter: McpAgentAdapter = {
  id: 'crewai',
  name: 'CrewAI',
  description: 'Generates .air-flutter/mcp/crewai_mcp.py for project integration',
  capabilities: {
    integrationMode: 'code-template',
    supportedScopes: ['workspace'],
    note: 'CrewAI consumes MCP integrations from application code, not a reserved config file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.air-flutter', 'mcp', 'crewai_mcp.py'),
      format: 'text',
      label: 'CrewAI Python integration template'
    };
  },
  buildTextArtifact(servers, values) {
    const params = expandServers(servers).map((server) => {
      const env = toEnvMap(server, values[server.id]);
      if (server.transport === 'stdio') {
        const resolvedArgs = resolveServerArgs(server, values[server.id]);
        return {
          command: server.command,
          args: resolvedArgs,
          ...(Object.keys(env).length ? { env } : {})
        };
      }
      const headers = toHeadersMap(server, values[server.id]);
      return {
        url: resolveServerUrl(server, values[server.id]),
        transport: server.transport,
        ...(Object.keys(headers).length ? { headers } : {}),
        ...(Object.keys(env).length ? { env } : {})
      };
    });
    return `"""Generated by Air Flutter. Review before importing into your CrewAI app."""

from crewai_tools import MCPServerAdapter

server_params = ${JSON.stringify(params, null, 2)}

# Example:
# with MCPServerAdapter(server_params) as tools:
#     agent = Agent(role="MCP Agent", goal="Use project tools", tools=tools)
`;
  }
};

export const autoGenAdapter: McpAgentAdapter = {
  id: 'autogen',
  name: 'Microsoft AutoGen',
  description: 'Generates .air-flutter/mcp/autogen_mcp.py for project integration',
  capabilities: {
    integrationMode: 'code-template',
    supportedScopes: ['workspace'],
    note: 'AutoGen consumes MCP integrations through autogen-ext code or component configuration.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.air-flutter', 'mcp', 'autogen_mcp.py'),
      format: 'text',
      label: 'AutoGen Python integration template'
    };
  },
  buildTextArtifact(servers, values) {
    const expanded = expandServers(servers);
    const declarations = expanded.map((server, index) => {
      const env = toEnvMap(server, values[server.id]);
      const variable = `server_${index + 1}`;
      if (server.transport === 'stdio') {
        const resolvedArgs = resolveServerArgs(server, values[server.id]);
        return `${variable} = StdioServerParams(command=${JSON.stringify(server.command)}, args=${JSON.stringify(resolvedArgs)}, env=${JSON.stringify(env)})`;
      }
      const type = server.transport === 'sse' ? 'SseServerParams' : 'StreamableHttpServerParams';
      const url = resolveServerUrl(server, values[server.id]);
      const headers = toHeadersMap(server, values[server.id]);
      const headersArg = Object.keys(headers).length ? `, headers=${JSON.stringify(headers)}` : '';
      return `${variable} = ${type}(url=${JSON.stringify(url)}${headersArg})`;
    });
    const variables = expanded.map((_, index) => `server_${index + 1}`).join(', ');
    return `"""Generated by Air Flutter. Review before importing into your AutoGen app."""

from autogen_ext.tools.mcp import (
    SseServerParams,
    StdioServerParams,
    StreamableHttpServerParams,
    mcp_server_tools,
)

${declarations.join('\n')}

async def load_air_flutter_mcp_tools():
    tools = []
    for server in [${variables}]:
        tools.extend(await mcp_server_tools(server))
    return tools
`;
  }
};

export const autoGptAdapter: McpAgentAdapter = {
  id: 'autogpt',
  name: 'AutoGPT Platform',
  description: 'Generates a project setup guide for Settings → Integrations',
  capabilities: {
    integrationMode: 'setup-guide',
    supportedScopes: ['workspace'],
    note: 'AutoGPT integrations are configured in its UI, not through a workspace MCP file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.air-flutter', 'mcp', 'autogpt-setup.md'),
      format: 'text',
      label: 'AutoGPT integration setup guide'
    };
  },
  buildTextArtifact(servers, values) {
    const sections = expandServers(servers).map((server) => {
      const env = toEnvMap(server, values[server.id]);
      const headers = toHeadersMap(server, values[server.id]);
      const resolvedArgs = resolveServerArgs(server, values[server.id]);
      const launch = server.transport === 'stdio'
        ? `Command: \`${server.command} ${resolvedArgs.join(' ')}\``
        : `URL: \`${resolveServerUrl(server, values[server.id])}\``;
      const headerLines = Object.entries(headers).map(([key, value]) => `- \`${key}\`: \`${value}\``);
      const envLines = Object.entries(env).map(([key, value]) => `- \`${key}\`: \`${value}\``);
      const headerBlock = headerLines.length ? `\n\nHeaders:\n${headerLines.join('\n')}` : '';
      const envBlock = envLines.length ? `\n\nEnvironment:\n${envLines.join('\n')}` : '';
      return `## ${server.name}\n\n${launch}${headerBlock}${envBlock}`;
    });
    return `# AutoGPT MCP integration guide

AutoGPT Platform does not load a project MCP configuration file. Add each service through **Settings → Integrations**.

${sections.join('\n\n')}

Official guide: https://github.com/Significant-Gravitas/AutoGPT/blob/master/docs/platform/integrations-and-credentials.md
`;
  }
};
