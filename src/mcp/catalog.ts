/**
 * Air Flutter - MCP & AI Agent Hub
 * The pre-configured catalog of Flutter-focused MCP servers.
 *
 * Every entry is declarative: command, args, transport, runtime and the
 * parameters the wizard must collect. Adapters translate these definitions
 * into agent-specific file shapes.
 *
 * Servers that need a package inside the user's own Flutter app declare a
 * `companionPackage`, which the hub offers to install and wire up.
 *
 * Package names are pinned loosely on purpose so users receive upstream
 * fixes; the doc comment on each entry records the canonical source.
 */

import { McpCategory, McpServerDefinition } from './types';
import { FLUTTER_DART_CORE } from './catalog/flutterDartCore';
import { BACKEND_DATABASE } from './catalog/backendDatabase';
import { DESIGN_UI } from './catalog/designUi';
import { DEVICE_QA } from './catalog/deviceQa';
import { API_NETWORK } from './catalog/apiNetwork';
import { DEVOPS_OBSERVABILITY } from './catalog/devOpsObservability';
import { KNOWLEDGE_RESEARCH } from './catalog/knowledgeResearch';
import { AGENT_MEMORY } from './catalog/agentMemory';

/**
 * The catalog. Order is meaningful: it drives prerequisite grouping and the
 * wizard's listing order within each category.
 *
 * The entries live one file per category under ./catalog/; this reassembles them in the
 * order the single-file table had.
 */
export const MCP_CATALOG: McpServerDefinition[] = [
  ...FLUTTER_DART_CORE,
  ...BACKEND_DATABASE,
  ...DESIGN_UI,
  ...DEVICE_QA,
  ...API_NETWORK,
  ...DEVOPS_OBSERVABILITY,
  ...KNOWLEDGE_RESEARCH,
  ...AGENT_MEMORY,
];

/** Look up a catalog entry by id. */
export function findServerById(id: string): McpServerDefinition | undefined {
  return MCP_CATALOG.find((s) => s.id === id);
}

/** Ordered list of categories as they appear in the catalog. */
export function getCatalogCategories(): McpCategory[] {
  const seen: McpCategory[] = [];
  for (const server of MCP_CATALOG) {
    if (!seen.includes(server.category)) {
      seen.push(server.category);
    }
  }
  return seen;
}

/** Extract the distinct runtime ids required to run the given servers. */
export function getRequiredRuntimes(
  servers: McpServerDefinition[]
): Array<McpServerDefinition['runtime']> {
  const runtimes: Array<McpServerDefinition['runtime']> = [];
  for (const s of servers) {
    if (s.runtime !== 'remote' && !runtimes.includes(s.runtime)) {
      runtimes.push(s.runtime);
    }
  }
  return runtimes;
}
