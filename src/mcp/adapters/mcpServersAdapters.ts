/**
 * Air Flutter - MCP & AI Agent Hub
 * Adapters for agents that use the `mcpServers` object convention.
 *
 * Cursor, Cline, Roo Code, Windsurf/Cascade and Anti-Gravity all read a
 * `mcpServers` map of { command, args, env } entries, differing only in the
 * file location. One file each under ./servers/ since 2026-12-13.
 */

import { cursorAdapter } from './servers/cursor';
import { clineAdapter } from './servers/cline';
import { rooCodeAdapter } from './servers/rooCode';
import { windsurfAdapter } from './servers/windsurf';
import { antigravityAdapter } from './servers/antigravity';

export { cursorAdapter, clineAdapter, rooCodeAdapter, windsurfAdapter, antigravityAdapter };
