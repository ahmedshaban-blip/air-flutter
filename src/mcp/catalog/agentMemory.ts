/**
 * Agent Memory entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const AGENT_MEMORY: McpServerDefinition[] = [

  {
    id: 'memory-thinking-mcp',
    name: 'Memory & Sequential Thinking MCP Server',
    category: 'Agent Memory',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://github.com/modelcontextprotocol/servers',
    description:
      'Persistent architecture context (Clean Architecture, patterns) plus structured reasoning chains.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    env: {},
    parameters: [
      {
        key: 'MEMORY_FILE_PATH',
        label: 'Memory store file path',
        description:
          'Where the knowledge graph is persisted between sessions.',
        placeholder: '.mcp/memory.json',
        defaultValue: '.mcp/memory.json',
        required: false
      }
    ],
    defaultInstructions:
      'Retain and reuse the architecture decisions of this project across sessions. Follow the established Clean Architecture layering and never introduce a new pattern without recording the decision first.',
    instructionTemplates: [
      {
        label: 'Preserve architecture decisions',
        description: 'Record and honour the project’s Clean Architecture choices.',
        value:
          'Remember and honour this project’s architecture: Clean Architecture with presentation, domain and data layers. Reuse existing naming and folder conventions, and record any new architectural decision before applying it.'
      },
      {
        label: 'Reason step by step',
        description: 'Use sequential thinking for non-trivial design work.',
        value:
          'For any non-trivial design or refactor, work through the reasoning step by step before proposing code, and state the trade-offs you considered.'
      }
    ],
    extra: {
      companionServers: [
        {
          name: 'sequential-thinking',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-sequential-thinking']
        }
      ]
    }
  }
];
