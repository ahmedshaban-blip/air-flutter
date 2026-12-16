/**
 * Air Flutter - MCP & AI Agent Hub
 * Shared helpers used by every agent adapter.
 */

import * as os from 'os';
import * as path from 'path';
import { McpScope, McpServerDefinition, McpServerValues } from '../types';
import { resolveStdioCommand } from '../executableResolver';

/** Home directory shorthand. */
export function home(): string {
  return os.homedir();
}

/** Resolve a workspace-relative path against the workspace root. */
export function inWorkspace(
  workspaceRoot: string | undefined,
  ...segments: string[]
): string {
  const root = workspaceRoot || process.cwd();
  return path.join(root, ...segments);
}

/** Resolve a path under the user's home directory. */
export function inHome(...segments: string[]): string {
  return path.join(home(), ...segments);
}

/** Windows APPDATA root, falling back to a home-relative guess. */
export function appData(): string {
  return process.env.APPDATA ?? path.join(home(), 'AppData', 'Roaming');
}

/** macOS Application Support root. */
export function macOSAppSupport(): string {
  return path.join(home(), 'Library', 'Application Support');
}

/**
 * Pick the platform-appropriate path from a per-OS map.
 * Used by adapters whose config location differs across operating systems.
 */
export function platformPath(map: {
  windows: string;
  macos: string;
  linux: string;
}): string {
  switch (os.platform()) {
    case 'win32':
      return map.windows;
    case 'darwin':
      return map.macos;
    default:
      return map.linux;
  }
}

/**
 * Resolve CLI arguments for a stdio server, applying any parameter bound to an
 * `argFlag` (e.g. `--db-path`). Replaces the existing flag's value in place or
 * appends `[argFlag, value]` when absent.
 */
export function resolveServerArgs(
  server: McpServerDefinition,
  values: McpServerValues | undefined
): string[] {
  const args = [...server.args];
  const params = values?.parameters;
  if (!params || !server.parameters) {
    return args;
  }

  for (const param of server.parameters) {
    if (!param.argFlag) {
      continue;
    }
    const raw = params[param.key];
    if (raw === undefined || raw === null || String(raw).trim().length === 0) {
      continue;
    }
    const val = String(raw).trim();
    const flagIndex = args.indexOf(param.argFlag);
    if (flagIndex !== -1) {
      if (flagIndex + 1 < args.length) {
        args[flagIndex + 1] = val;
      } else {
        args.push(val);
      }
    } else {
      args.push(param.argFlag, val);
    }
  }

  return args;
}

/**
 * Resolve the effective URL for a remote (`http`/`sse`) server, honouring any
 * parameter marked with `urlOverride: true`.
 */
export function resolveServerUrl(
  server: McpServerDefinition,
  values: McpServerValues | undefined
): string | undefined {
  const params = values?.parameters;
  if (params && server.parameters) {
    for (const param of server.parameters) {
      if (!param.urlOverride) {
        continue;
      }
      const raw = params[param.key];
      if (raw !== undefined && raw !== null && String(raw).trim().length > 0) {
        return String(raw).trim();
      }
    }
  }
  return server.url;
}

/**
 * Convert parameters declaring `headerName` into an HTTP headers map for
 * remote (`http`/`sse`) servers.
 */
export function toHeadersMap(
  server: McpServerDefinition,
  values: McpServerValues | undefined
): Record<string, string> {
  const headers: Record<string, string> = {};
  const params = values?.parameters;
  if (!params || !server.parameters) {
    return headers;
  }

  for (const param of server.parameters) {
    if (!param.headerName) {
      continue;
    }
    const raw = params[param.key];
    if (raw !== undefined && raw !== null && String(raw).trim().length > 0) {
      const prefix = param.headerPrefix ?? '';
      headers[param.headerName] = `${prefix}${String(raw).trim()}`;
    }
  }

  return headers;
}

/**
 * Convert collected parameter values for a server into an environment map.
 * Parameter keys double as environment variable names for stdio servers.
 * Parameters bound to `argFlag`, `urlOverride`, or `headerName` are excluded
 * so they are not duplicated into `env`.
 */
export function toEnvMap(
  server: McpServerDefinition,
  values: McpServerValues | undefined
): Record<string, string> {
  const env: Record<string, string> = { ...(server.env ?? {}) };
  const params = values?.parameters;
  if (!params) {
    return env;
  }

  const nonEnvKeys = new Set(
    (server.parameters ?? [])
      .filter((p) => Boolean(p.argFlag || p.urlOverride || p.headerName))
      .map((p) => p.key)
  );

  for (const [key, value] of Object.entries(params)) {
    if (nonEnvKeys.has(key)) {
      continue;
    }
    if (value !== undefined && value !== null && String(value).trim().length > 0) {
      env[key] = String(value);
    }
  }
  return env;
}

/** Shape of a companion server declared under `server.extra.companionServers`. */
interface CompanionServerSpec {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

/**
 * Expand any `extra.companionServers` entries (for example `sequential-thinking`
 * paired with `memory-thinking-mcp`) into concrete server definitions so every
 * adapter writes them automatically. Deduplicates by server id.
 */
export function expandServers(
  servers: McpServerDefinition[]
): McpServerDefinition[] {
  const expanded: McpServerDefinition[] = [];
  const seen = new Set<string>();

  for (const server of servers) {
    if (!seen.has(server.id)) {
      seen.add(server.id);
      expanded.push(server);
    }

    const companions = server.extra?.companionServers;
    if (!Array.isArray(companions)) {
      continue;
    }

    for (const raw of companions) {
      const comp = raw as Partial<CompanionServerSpec>;
      if (
        !comp ||
        typeof comp.name !== 'string' ||
        comp.name.trim().length === 0 ||
        typeof comp.command !== 'string' ||
        comp.command.trim().length === 0
      ) {
        continue;
      }
      const id = comp.name.trim();
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
      expanded.push({
        id,
        name: id,
        category: server.category,
        description: server.description,
        transport: 'stdio',
        runtime: server.runtime,
        command: comp.command,
        args: Array.isArray(comp.args) ? [...comp.args] : [],
        env: comp.env ? { ...comp.env } : {}
      });
    }
  }

  return expanded;
}

/**
 * Attach the optional `instructions` field to a server entry, when the user
 * supplied non-empty guidance. This is the single choke point through which
 * every adapter gains instructions support, so behaviour stays consistent.
 *
 * The `instructions` key is a valid extra property in the MCP server entry
 * object. Clients that understand it (Cursor, Claude Desktop, Cline and
 * others) surface it to the model; clients that do not simply ignore an
 * unknown key, so writing it is always safe.
 */
export function withInstructions(
  entry: Record<string, unknown>,
  values: McpServerValues | undefined
): Record<string, unknown> {
  const text = values?.instructions?.trim();
  if (text && text.length > 0) {
    entry.instructions = text;
  }
  return entry;
}

/**
 * Standard MCP stdio entry used by Cursor, Cline, Roo, Windsurf, Cline-style
 * agents: { command, args, env }.
 *
 * On Windows a bare command that resolves to a `.bat`/`.cmd` shim (for example
 * the `marionette_mcp` bridge installed by `dart pub global activate`) is
 * rewritten to a `cmd.exe /d /c call <abs shim>` launch, because Node/Electron
 * agents cannot spawn such a shim directly.
 *
 * @param includeType when true, adds an explicit `"type": "stdio"` field
 *                    (required by VS Code native MCP / Copilot).
 * @param includeInstructions when false, omits the `instructions` field while
 *                    still writing env — for hosts (Antigravity) that ignore it.
 */
export function buildStdioEntry(
  server: McpServerDefinition,
  values: McpServerValues | undefined,
  includeType = false,
  includeInstructions = true
): Record<string, unknown> {
  const entry: Record<string, unknown> = {};

  if (includeType) {
    entry.type = server.transport === 'stdio' ? 'stdio' : server.transport;
  }

  if (server.transport === 'stdio') {
    const resolvedArgs = resolveServerArgs(server, values);
    const launched = resolveStdioCommand(server.command, resolvedArgs);
    entry.command = launched.command;
    if (launched.args.length > 0) {
      entry.args = [...launched.args];
    }
    const env = toEnvMap(server, values);
    if (Object.keys(env).length > 0) {
      entry.env = env;
    }
  } else {
    // Remote transports expose a URL plus optional auth headers/env.
    // Some hosts (VS Code native MCP / Copilot) require an explicit transport
    // discriminator on remote entries, so add it when requested.
    if (includeType) {
      entry.type = server.transport === 'sse' ? 'sse' : 'http';
    }
    entry.url = resolveServerUrl(server, values);
    const headers = toHeadersMap(server, values);
    if (Object.keys(headers).length > 0) {
      entry.headers = headers;
    }
    const env = toEnvMap(server, values);
    if (Object.keys(env).length > 0) {
      entry.env = env;
    }
  }

  return includeInstructions ? withInstructions(entry, values) : entry;
}

/** Scope label helper for QuickPick descriptions. */
export function describeScope(scope: McpScope): string {
  return scope === 'workspace' ? 'Project (workspace)' : 'Global (user / machine)';
}
