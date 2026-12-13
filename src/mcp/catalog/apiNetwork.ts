/**
 * API & Network entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const API_NETWORK: McpServerDefinition[] = [

  {
    id: 'openapi-mcp',
    name: 'OpenAPI / Swagger MCP Server',
    category: 'API & Network',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/ivo-toby/mcp-openapi-server',
    description:
      'Read live Swagger/OpenAPI specs to generate typed Dio or Retrofit HTTP clients.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', 'openapi-mcp-server'],
    env: {},
    parameters: [
      {
        key: 'OPENAPI_SPEC_URL',
        label: 'OpenAPI / Swagger spec URL or path',
        description:
          'Point at a live JSON/YAML spec endpoint or a local file path.',
        placeholder: 'https://api.example.com/openapi.json',
        required: true,
        validate: required
      },
      {
        key: 'OPENAPI_BEARER_TOKEN',
        label: 'Bearer token for the spec (optional)',
        description: 'Only needed when the spec endpoint is authenticated.',
        placeholder: 'eyJhbGciOi...',
        secret: true,
        required: false
      }
    ],
    defaultInstructions:
      'Generate typed HTTP clients that match this project’s existing networking layer, and always derive request and response models from the specification rather than guessing field names.',
    instructionTemplates: [
      {
        label: 'Generate Dio clients',
        description: 'Produce typed Dio/Retrofit code matching project conventions.',
        value:
          'Generate typed Dio or Retrofit client code that follows this project’s existing repository and data-source structure. Derive every model field from the specification and never invent field names.'
      }
    ]
  },
  {
    id: 'fetch-mcp',
    name: 'Fetch / HTTP MCP Server',
    category: 'API & Network',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://github.com/modelcontextprotocol/servers/tree/main/src/fetch',
    description:
      'Live REST endpoint testing, JSON payload inspection and mock response capture.',
    transport: 'stdio',
    runtime: 'python',
    command: 'uvx',
    args: ['mcp-server-fetch'],
    env: {},
    parameters: [
      {
        key: 'FETCH_USER_AGENT',
        label: 'Default User-Agent header (optional)',
        description: 'Sent with every request; useful for staging API gateways.',
        placeholder: 'air-flutter-mcp/1.0',
        defaultValue: 'air-flutter-mcp/1.0',
        required: false
      }
    ]
  },
  {
    id: 'postman-mcp',
    name: 'Postman MCP Server',
    category: 'API & Network',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://learning.postman.com/docs/reference/postman-api/postman-mcp-server/overview',
    recommendedRemote: true,
    description:
      'Inspect Postman collections and translate them into Flutter repository services.',
    transport: 'http',
    runtime: 'remote',
    command: '',
    args: [],
    // `/minimal` is the default toolset; swap to `/code` for client-code
    // generation or `/full` for all 100+ tools. `/mcp` remains a valid alias.
    url: 'https://mcp.postman.com/minimal',
    env: {},
    parameters: [
      {
        key: 'POSTMAN_API_KEY',
        label: 'Postman API key',
        description:
          'Create one at https://web.postman.co/settings/me/api-keys',
        placeholder: 'PMAK-xxxxxxxxxxxxxxxxxxxxxxxx',
        secret: true,
        required: true,
        validate: required
      }
    ]
  },
];
