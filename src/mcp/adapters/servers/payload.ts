/**
 * Air Flutter - MCP & AI Agent Hub
 * The payload every `mcpServers`-style adapter builds.
 *
 * Split out of ../mcpServersAdapters.ts on 2026-12-13, unchanged.
 */

import { McpServerDefinition, McpServerValues } from '../../types';
import { buildStdioEntry } from '../shared';

export function buildMcpServersPayload(
  servers: McpServerDefinition[],
  values: Record<string, McpServerValues>
): Record<string, unknown> {
  const mcpServers: Record<string, unknown> = {};
  for (const server of servers) {
    mcpServers[server.id] = buildStdioEntry(server, values[server.id]);
  }
  return { mcpServers };
}
