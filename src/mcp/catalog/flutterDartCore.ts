/**
 * Flutter & Dart Core entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const FLUTTER_DART_CORE: McpServerDefinition[] = [
  {
    id: 'flutter-dart-mcp',
    name: 'Dart & Flutter MCP Server',
    category: 'Flutter & Dart Core',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://docs.flutter.dev/ai/get-started',
    description:
      'SDK-native tools: dart analyze, dart fix, flutter test, formatting and pub workflows.',
    transport: 'stdio',
    runtime: 'dart',
    command: 'dart',
    // Ships with the Dart SDK as `dart mcp-server` over stdio. The
    // `--experimental-mcp-server` flag is only needed on Dart < 3.9 and is
    // intentionally omitted so the entry works on current SDKs.
    args: ['mcp-server'],
    env: {},
    parameters: [],
    extra: { note: 'Requires Dart 3.9+ (or 3.5+ with the --experimental-mcp-server flag).' },
    defaultInstructions:
      'Prefer `dart analyze` and `dart fix --apply` before suggesting manual edits, and always run `flutter test` after modifying widget or state code.',
    instructionTemplates: [
      {
        label: 'Analyze then fix',
        description: 'Run the analyzer first and only apply automatic fixes when safe.',
        value:
          'Always run `dart analyze` before proposing changes. When issues are purely mechanical, prefer `dart fix --apply` over hand-editing. Re-run the analyzer after every fix and report any remaining issues explicitly.'
      },
      {
        label: 'Test-after-change',
        description: 'Force a test run after each code change.',
        value:
          'After any change to files under lib/, run `flutter test` and report the result. If tests fail, do not move on until the failure is explained and resolved.'
      }
    ]
  },
  {
    id: 'pubdev-mcp',
    name: 'pub.dev MCP Server',
    category: 'Flutter & Dart Core',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/devqxi/pubdev-mcp-server',
    description:
      'Package discovery, live documentation lookups and version/dependency conflict checks.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', 'devqxi/pubdev-mcp-server'],
    env: {},
    parameters: [],
    defaultInstructions:
      'Prefer the latest stable published version of a package. Check the current version and Flutter/Dart SDK constraints before suggesting a dependency change.',
    instructionTemplates: [
      {
        label: 'Check SDK constraints',
        description: 'Verify package compatibility with the project SDK before adding.',
        value:
          'Before recommending any package, verify its latest version supports the Flutter and Dart SDK constraints declared in this project. Report the exact version numbers you validated.'
      },
      {
        label: 'Pin to exact versions',
        description: 'Suggest pinned versions rather than loose ranges.',
        value:
          'When adding or upgrading a dependency, propose a pinned version (no caret range) and explain the reason. Never upgrade a package across a major version without flagging the breaking changes.'
      }
    ]
  },
  {
    id: 'devdocs-mcp',
    name: 'DevDocs MCP Server',
    category: 'Flutter & Dart Core',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/arabold/docs-mcp-server',
    description:
      'Up-to-date offline docs for Riverpod, Bloc, GoRouter, Flutter SDK and Dart core.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', '@arabold/docs-mcp-server'],
    env: {},
    parameters: [
      {
        key: 'DOCS_LIBRARIES',
        label: 'Documentation libraries to index',
        description:
          'Comma-separated list of docs to make searchable, e.g. riverpod,bloc,go_router,flutter',
        placeholder: 'riverpod,bloc,go_router,flutter',
        defaultValue: 'riverpod,bloc,go_router,flutter',
        required: false
      }
    ],
    defaultInstructions:
      'Ground every framework answer in the indexed documentation for this project. When APIs differ between versions, state which version the guidance applies to.',
    instructionTemplates: [
      {
        label: 'Prefer indexed docs',
        description: 'Require answers to come from the indexed docs, not memory.',
        value:
          'Answer framework questions using the indexed documentation only. If the docs do not cover something, say so explicitly instead of guessing from memory.'
      }
    ]
  },
];
