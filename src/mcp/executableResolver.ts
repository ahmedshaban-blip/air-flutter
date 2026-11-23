/**
 * Air Flutter - MCP & AI Agent Hub
 * Windows executable resolution for MCP server commands.
 *
 * Agents on Windows launch stdio MCP servers through a process spawn. Node's
 * spawn (and therefore every Electron-based agent) refuses to execute a bare
 * `.bat`/`.cmd` shim for security reasons and cannot find a shim at all when
 * only the extension-less name is given. Dart's `pub global activate` installs
 * its launcher as `marionette_mcp.bat`, so writing `command: "marionette_mcp"`
 * into an agent config produces a config that never starts on Windows.
 *
 * This module resolves such bare names to the real on-disk shim, so the
 * written configuration launches reliably. The same probe list already used
 * by the prerequisite engine is reused here to keep behaviour identical.
 */

import * as fs from 'fs';
import * as path from 'path';

/**
 * Windows shim extensions, in the order the OS itself resolves them
 * (PATHEXT). Kept in sync with `prerequisites.ts`.
 */
const WINDOWS_SHIM_EXTENSIONS = ['.cmd', '.bat', '.exe', '.ps1'];

/** Extensions resolved through `cmd.exe` rather than spawned directly. */
const CMD_SHIM_EXTENSIONS = ['.cmd', '.bat'];

/** True when the file name already carries a known executable extension. */
export function hasExecutableExtension(file: string): boolean {
  return /\.(exe|cmd|bat|ps1|com)$/i.test(file);
}

/** True when the resolved path needs `cmd.exe` to be launched. */
export function isWindowsCmdShim(file: string): boolean {
  return CMD_SHIM_EXTENSIONS.some((ext) => file.toLowerCase().endsWith(ext));
}

/**
 * Resolve a bare executable name to a real file on Windows, trying the
 * PATHEXT shims explicitly. Returns undefined when nothing matches, in which
 * case the caller keeps the raw command name (correct on POSIX and on Windows
 * when the binary is a genuine `.exe` already on PATH).
 *
 * Non-Windows platforms and already-absolute/extension-bearing names are
 * returned unchanged so the resolver is a no-op everywhere else.
 */
export function resolveExecutablePath(name: string): string | undefined {
  if (process.platform !== 'win32') {
    return undefined;
  }

  // Already an explicit path or has an extension: use it as-is when present.
  if (path.isAbsolute(name) || hasExecutableExtension(name)) {
    try {
      fs.accessSync(name, fs.constants.F_OK);
      return name;
    } catch {
      return undefined;
    }
  }

  const candidates = WINDOWS_SHIM_EXTENSIONS.map((ext) => `${name}${ext}`);
  const pathEntries = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);

  for (const dir of pathEntries) {
    for (const candidate of candidates) {
      const full = path.join(dir, candidate);
      try {
        fs.accessSync(full, fs.constants.F_OK);
        return full;
      } catch {
        // keep looking
      }
    }
  }

  return undefined;
}

/**
 * Resolve a stdio server's command for the current platform.
 *
 * On Windows a bare name that exists only as a `.bat`/`.cmd` shim is rewritten
 * to its absolute path, and its args are wrapped in `cmd.exe /d /c` so any
 * Electron/Node agent can spawn it. Everywhere else the command is returned
 * untouched.
 */
export function resolveStdioCommand(
  command: string,
  args: string[]
): { command: string; args: string[] } {
  if (process.platform !== 'win32') {
    return { command, args };
  }

  const resolved = resolveExecutablePath(command);
  if (!resolved || !isWindowsCmdShim(resolved)) {
    return { command, args };
  }

  // `cmd.exe /d /c call <shim> <args...>`.
  //
  // Two Windows traps make this exact shape necessary:
  //  1. Pre-quoting the shim path (`cmd /c "C:\a b\x.bat"`) fails, because Node
  //     (and any Electron agent) escapes the quotes while building the
  //     CreateProcess command line, so cmd.exe sees a literal `"` in the file name.
  //  2. Without `call`, cmd.exe strips the first and last quote of the command line
  //     when the line both starts and ends with one — which happens as soon as the
  //     path contains a space and any argument needs quoting — and the path then
  //     splits on its space.
  // `call` keeps the line from starting with a quote and re-parses the arguments
  // properly. The shim path travels unquoted; the spawner quotes it when needed.
  return {
    command: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/c', 'call', resolved, ...args]
  };
}
