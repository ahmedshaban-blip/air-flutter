/**
 * Design & UI entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const DESIGN_UI: McpServerDefinition[] = [

  {
    id: 'figma-mcp',
    name: 'Figma MCP Server',
    category: 'Design & UI',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/GLips/Figma-Context-MCP',
    description:
      'Layout tokens, typography, padding extraction and direct design-to-Flutter widget generation.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    // Framelink's community server. Figma's own server is a hosted remote
    // endpoint (https://mcp.figma.com/mcp) or the desktop Dev Mode server on
    // http://127.0.0.1:3845/mcp — neither needs an API key. This entry keeps
    // the API-key flow for users who prefer the local community server.
    args: ['-y', 'figma-developer-mcp', '--stdio'],
    env: {},
    parameters: [
      {
        key: 'FIGMA_API_KEY',
        label: 'Figma personal access token',
        description:
          'Create one at https://www.figma.com/developers/api#access-tokens',
        placeholder: 'figd_xxxxxxxxxxxxxxxxxxxxxxxx',
        secret: true,
        required: true,
        validate: required
      },
      {
        key: 'FIGMA_FILE_KEY',
        label: 'Figma file key (optional)',
        description:
          'Pin a default Figma file so the agent can resolve it automatically.',
        placeholder: 'AbCdEfGh1234567890',
        required: false
      }
    ],
    extra: {
      note: 'Community server. Figma’s official server is remote (https://mcp.figma.com/mcp) or the local Dev Mode endpoint http://127.0.0.1:3845/mcp — add those as a remote server if you prefer no API key.'
    },
    defaultInstructions:
      'Generate Flutter widgets that match the extracted design tokens exactly, and reuse this project’s existing theme and design-system widgets instead of hardcoding raw values.',
    instructionTemplates: [
      {
        label: 'Reuse project design system',
        description: 'Map tokens onto the existing theme rather than hardcoding.',
        value:
          "When translating a design into Flutter, map colors to the project's ThemeData ColorScheme, spacing to the design system constants, and typography to the app text theme. Never hardcode raw hex colors or magic numbers in widget code."
      },
      {
        label: 'Split widgets into files',
        description: 'Enforce one widget per file in the screen widgets folder.',
        value:
          'Keep the main screen file as composition only. Place every extracted widget in its own Dart file inside that screen’s dedicated widgets/ folder.'
      }
    ]
  },
];
