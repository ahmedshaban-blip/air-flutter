/**
 * Knowledge & Research entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const KNOWLEDGE_RESEARCH: McpServerDefinition[] = [

  {
    id: 'brave-search-mcp',
    name: 'Brave Search MCP Server',
    category: 'Knowledge & Research',
    badge: 'Official',
    source: 'vendor',
    maintenance: 'active',
    sourceUrl: 'https://github.com/brave/brave-search-mcp-server',
    description:
      'Web search for Gradle, CocoaPods, Xcode build fixes and framework release changes.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    // Brave now maintains its own server; the reference implementation under
    // @modelcontextprotocol/* was archived.
    args: ['-y', '@brave/brave-search-mcp-server'],
    env: {},
    parameters: [
      {
        key: 'BRAVE_API_KEY',
        label: 'Brave Search API key',
        description:
          'Get a free key at https://brave.com/search/api/',
        placeholder: 'BSAxxxxxxxxxxxxxxxxxxxxxxxx',
        secret: true,
        required: true,
        validate: required
      }
    ],
    defaultInstructions:
      'Prefer official documentation and release notes over forum posts. Always cite the source URL and the version the guidance applies to.',
    instructionTemplates: [
      {
        label: 'Prefer official sources',
        description: 'Weight official docs and changelogs above forum answers.',
        value:
          'Prefer official documentation, changelogs and release notes over forum or blog posts. Always cite the source URL and state which version the guidance applies to.'
      },
      {
        label: 'Target build-tool errors',
        description: 'Focus search on Gradle, CocoaPods and Xcode build failures.',
        value:
          'When searching, focus on Gradle, CocoaPods and Xcode build failures relevant to Flutter. Summarise the fix and note any version constraints it imposes.'
      }
    ]
  },
];
