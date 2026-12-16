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

/** Validation helper: reject empty/whitespace-only input. */
const required = (value: string): string | undefined =>
  value && value.trim().length > 0 ? undefined : 'This value is required.';

/** Validation helper: require an http(s) URL. */
const isHttpUrl = (value: string): string | undefined => {
  if (!/^https?:\/\//i.test(value.trim())) {
    return 'Enter a full URL starting with http:// or https://';
  }
  return undefined;
};

/**
 * The catalog. Order is meaningful: it drives prerequisite grouping and the
 * wizard's listing order within each category.
 */
export const MCP_CATALOG: McpServerDefinition[] = [
  // ---------------------------------------------------------------------------
  // Flutter & Dart Core
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Backend & Database
  // ---------------------------------------------------------------------------
  {
    id: 'firebase-mcp',
    name: 'Firebase MCP Server',
    category: 'Backend & Database',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://firebase.google.com/docs/ai-assistance/mcp-server',
    description:
      'Firestore rules, Firebase Auth, Cloud Functions and Remote Config management.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    // The Firebase MCP server went GA in October 2025: `mcp` is now a
    // subcommand of the Firebase CLI. The old `experimental:mcp` alias is
    // deprecated and must not be written into new configs.
    args: ['-y', 'firebase-tools@latest', 'mcp', '--dir', '.'],
    env: {},
    parameters: [
      {
        key: 'FIREBASE_PROJECT_ID',
        label: 'Firebase project ID',
        description: 'Optional. Leave empty to let the server infer the project from .firebaserc.',
        placeholder: 'my-flutter-app-12345',
        required: false
      },
      {
        key: 'GOOGLE_APPLICATION_CREDENTIALS',
        label: 'Service account JSON path (optional)',
        description:
          'Absolute path to a service account key file. Leave empty if you use firebase login.',
        placeholder: 'C:\\keys\\firebase-adminsdk.json',
        required: false
      }
    ],
    defaultInstructions:
      'Always target the configured Firebase project. Never deploy Firestore rules, Cloud Functions or Remote Config to any other project or environment unless explicitly instructed.',
    instructionTemplates: [
      {
        label: 'Pin to one project',
        description: 'Prevent accidental writes to a different Firebase project.',
        value:
          "Always operate on the '<YOUR_PROJECT_ID>' Firebase project exclusively. Before any deploy or write operation, state the target project id explicitly and stop if it does not match '<YOUR_PROJECT_ID>'."
      },
      {
        label: 'Dry-run rules first',
        description: 'Always validate security rules before deploying.',
        value:
          'For any change to Firestore or Storage security rules, show the full diff and explain the resulting access model first. Never deploy rules without an explicit deploy instruction.'
      }
    ]
  },
  {
    id: 'supabase-mcp',
    name: 'Supabase MCP Server',
    category: 'Backend & Database',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://supabase.com/docs/guides/ai-tools/mcp',
    description:
      'SQL querying, schema inspection, RLS policy auditing and Dart model generation.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    // The official stdio server authenticates with a personal access token and
    // is scoped to a single project. Run read-only by default.
    args: ['-y', '@supabase/mcp-server-supabase@latest', '--read-only'],
    env: {},
    parameters: [
      {
        key: 'SUPABASE_ACCESS_TOKEN',
        label: 'Supabase personal access token',
        description:
          'Required. Create one at https://supabase.com/dashboard/account/tokens. Scoped to your account; project scoping is applied separately.',
        placeholder: 'sbp_xxxxxxxxxxxxxxxxxxxx',
        secret: true,
        required: true,
        validate: required
      },
      {
        key: 'SUPABASE_PROJECT_REF',
        label: 'Supabase project ref (recommended)',
        description:
          'The project reference id from your Supabase project URL. Scopes the server to one project and disables account-level tools.',
        placeholder: 'abcdefghijklm',
        required: false
      }
    ],
    defaultInstructions:
      'Always operate strictly within the intended schema for this project. All queries, migrations, table inspections and data operations must target that schema exclusively. Never touch `public` or other schemas unless explicitly asked.',
    instructionTemplates: [
      {
        label: 'Restrict to a single schema',
        description:
          'Lock every query and migration to one schema, never touching public.',
        value:
          "Always operate strictly within the '<YOUR_SCHEMA>' schema for this project. All queries, migrations, table inspections, and data operations must target '<YOUR_SCHEMA>' exclusively and never interact with 'public' or other schemas unless explicitly requested."
      },
      {
        label: 'Prefer read-only inspection',
        description: 'Inspect and explain first; never mutate without confirmation.',
        value:
          'Treat this project as read-only by default. Inspect schemas, run SELECT queries and explain results, but never execute INSERT, UPDATE, DELETE, ALTER or DROP statements without an explicit, unambiguous instruction naming the exact table and operation.'
      },
      {
        label: 'Generate Dart models on demand',
        description: 'Ask for Dart model generation after schema work.',
        value:
          'After any schema change or inspection, offer to generate matching Dart model classes using freezed and json_serializable conventions. Do not write generated files into the repository unless asked.'
      }
    ]
  },
  {
    id: 'appwrite-mcp',
    name: 'Appwrite MCP Server',
    category: 'Backend & Database',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://appwrite.io/docs/tooling/ai/mcp-servers',
    recommendedRemote: true,
    description:
      'Appwrite databases, storage buckets, authentication and serverless function execution.',
    // Appwrite MCP 2.0 is a hosted remote server with OAuth; the local stdio
    // package is no longer the documented default.
    transport: 'http',
    runtime: 'remote',
    command: '',
    args: [],
    url: 'https://mcp.appwrite.io/',
    env: {},
    parameters: [
      {
        key: 'APPWRITE_PROJECT_ID',
        label: 'Appwrite project ID (optional)',
        description:
          'Optional. Pin the default project so the agent resolves it automatically. Authorization is completed via OAuth in your client.',
        placeholder: '65f0a1b2c3d4e5f6a7b8',
        required: false
      }
    ],
    defaultInstructions:
      'Always target the configured Appwrite project. Inspect collections and storage buckets read-only and never delete or overwrite data without an explicit instruction.',
    instructionTemplates: [
      {
        label: 'Pin to one project',
        description: 'Prevent writes to a different Appwrite project.',
        value:
          'Operate only on the configured Appwrite project id. State the target project explicitly before any write, and stop if it does not match.'
      },
      {
        label: 'Read-only inspection',
        description: 'Inspect collections and buckets without mutating.',
        value:
          'Inspect databases, collections, storage buckets and function definitions read-only. Never create, update or delete documents, files or functions unless explicitly instructed.'
      }
    ]
  },
  {
    id: 'sqlite-mcp',
    name: 'SQLite MCP Server',
    category: 'Backend & Database',
    source: 'archived',
    maintenance: 'archived',
    sourceUrl: 'https://pypi.org/project/mcp-server-sqlite/',
    description:
      'Query local SQLite databases used by sqflite / drift for schema and data debugging.',
    transport: 'stdio',
    runtime: 'python',
    command: 'uvx',
    args: ['mcp-server-sqlite', '--db-path', './app.db'],
    env: {},
    parameters: [
      {
        key: 'MCP_SQLITE_DB_PATH',
        label: 'Path to SQLite database file',
        description:
          'Relative to the workspace or absolute. Created on first write if missing.',
        placeholder: './app.db',
        defaultValue: './app.db',
        argFlag: '--db-path',
        required: true,
        validate: required
      }
    ],
    extra: {
      note: 'The reference SQLite server is archived. It still installs, but consider a maintained community alternative for new setups.'
    },
    defaultInstructions:
      'Inspect the local database read-only and explain the schema before changing anything. Match findings against the sqflite or drift definitions in the project.',
    instructionTemplates: [
      {
        label: 'Read-only inspection',
        description: 'Never mutate the local database without instruction.',
        value:
          'Inspect tables, columns and indexes read-only. Never run INSERT, UPDATE, DELETE or DDL statements against the local database unless an instruction explicitly names the exact operation.'
      }
    ]
  },
  {
    id: 'postgres-mcp',
    name: 'PostgreSQL MCP Server',
    category: 'Backend & Database',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/crystaldba/postgres-mcp',
    description:
      'Relational schema checks and Flutter repository contract validation against Postgres.',
    transport: 'stdio',
    runtime: 'python',
    command: 'uvx',
    // The old `@modelcontextprotocol/server-postgres` was archived in July 2025
    // and carries a confirmed SQL-injection flaw that can defeat its read-only
    // guard, so it is deliberately NOT offered. This maintained replacement
    // runs in restricted access mode by default.
    args: ['postgres-mcp', '--access-mode=restricted'],
    env: {},
    parameters: [
      {
        key: 'DATABASE_URI',
        label: 'Postgres connection string',
        description: 'Full connection URI including credentials.',
        placeholder: 'postgresql://user:password@localhost:5432/mydb',
        secret: true,
        required: true,
        validate: (v) =>
          /^postgres(ql)?:\/\//i.test(v.trim())
            ? undefined
            : 'Enter a valid postgresql:// connection string.'
      }
    ],
    defaultInstructions:
      'Treat this database as read-only by default. Inspect schema and run SELECT queries, and never mutate data or schema without an explicit instruction naming the exact operation.',
    instructionTemplates: [
      {
        label: 'Read-only inspection',
        description: 'Never write without an explicit instruction.',
        value:
          'Never execute INSERT, UPDATE, DELETE, ALTER, DROP or TRUNCATE. Read schema, run SELECT queries and explain results only, unless an instruction explicitly names the exact write operation.'
      },
      {
        label: 'Validate repository contracts',
        description: 'Cross-check schema against the Flutter data layer.',
        value:
          'When inspecting a table, compare its columns and nullability against the corresponding Flutter repository model and report any mismatch between the schema and the Dart data classes.'
      }
    ]
  },

  // ---------------------------------------------------------------------------
  // Design & UI
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Device & QA
  // ---------------------------------------------------------------------------
  {
    id: 'adb-mcp',
    name: 'Android ADB MCP Server',
    category: 'Device & QA',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://github.com/martingeidobler/android-mcp-server',
    description:
      'Device/emulator automation, screenshot capture, UI hierarchy dumps and logcat streaming.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', 'android-mcp-server'],
    env: {},
    parameters: [
      {
        key: 'ANDROID_HOME',
        label: 'Android SDK path (optional)',
        description:
          'Leave empty to use the SDK from the environment. Air Flutter can auto-detect this for you.',
        placeholder: 'C:\\Users\\you\\AppData\\Local\\Android\\Sdk',
        required: false
      },
      {
        key: 'ADB_PATH',
        label: 'Full path to adb executable (optional)',
        description:
          'Leave empty to use adb from PATH. Air Flutter can auto-detect this for you.',
        placeholder: 'C:\\Users\\you\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe',
        required: false
      },
      {
        key: 'ANDROID_SERIAL',
        label: 'Target device serial (optional)',
        description:
          'Pin a specific device when several are connected. See `adb devices`.',
        placeholder: 'emulator-5554',
        required: false
      }
    ],
    defaultInstructions:
      'Before any destructive device action (uninstall, clear data, reboot), state the exact command and the target device serial, and wait for confirmation.',
    instructionTemplates: [
      {
        label: 'Confirm destructive actions',
        description: 'Require confirmation before uninstall, clear or reboot.',
        value:
          'Before running any destructive device command such as `pm clear`, `uninstall`, `reboot` or `am force-stop`, print the exact command and the target device serial and wait for explicit confirmation.'
      },
      {
        label: 'Filter logcat by package',
        description: 'Only surface logs for this app, not the whole device.',
        value:
          'When reading logcat, filter to this application’s package and its Flutter engine tags. Do not dump unfiltered device logs unless asked.'
      }
    ]
  },
  {
    id: 'marionette-mcp',
    name: 'Marionette MCP Server',
    category: 'Device & QA',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://pub.dev/packages/marionette_flutter',
    description:
      'Drive a running Flutter app: inspect the widget tree, tap, type, scroll and screenshot.',
    transport: 'stdio',
    // The official bridge is a Dart package activated globally, not an npm one.
    runtime: 'dart-bridge',
    command: 'marionette_mcp',
    args: [],
    env: {},
    parameters: [],
    companionPackage: {
      packageName: 'marionette_flutter',
      addCommand: 'flutter pub add marionette_flutter',
      docsUrl: 'https://pub.dev/packages/marionette_flutter',
      requiredImport: "import 'package:marionette_flutter/marionette_flutter.dart';",
      bindingCall: 'MarionetteBinding.ensureInitialized()',
      mainDartSnippet: `void main() {
  if (kDebugMode) {
    MarionetteBinding.ensureInitialized();
  } else {
    WidgetsFlutterBinding.ensureInitialized();
  }
  runApp(const MyApp());
}`,
      setupSteps: [
        'Add the package to your app: flutter pub add marionette_flutter',
        'Open lib/main.dart and add the marionette_flutter import.',
        'Initialize MarionetteBinding in main() inside a kDebugMode check, so it never runs in release builds.',
        'Activate the MCP bridge: dart pub global activate marionette_mcp',
        'In Antigravity, register the server under Global scope so it lands in ~/.gemini/config/mcp_config.json, then restart Antigravity.',
        'Run your app in debug mode (flutter run) and copy the VM service URI it prints.',
        'Ask your agent to connect using that URI, then it can drive the app.'
      ]
    },
    defaultInstructions:
      'Drive the running app the way a real user would: tap real widgets, wait for frames to settle, and verify state through the widget tree rather than by reading source code.',
    instructionTemplates: [
      {
        label: 'Verify visually before concluding',
        description: 'Confirm UI state through the widget tree, not assumptions.',
        value:
          'After every interaction, inspect the widget tree to confirm the resulting state before concluding it worked. Never assume a tap succeeded without verifying the tree changed as expected.'
      },
      {
        label: 'Debug-build only',
        description: 'Never leave testing hooks enabled in a release build.',
        value:
          'Assume the app exposes Marionette only in debug builds, guarded by kDebugMode. Never suggest removing that guard or shipping the binding in a release build.'
      }
    ]
  },
  {
    id: 'mobile-mcp',
    name: 'Mobile MCP Server (Android / iOS)',
    category: 'Device & QA',
    source: 'vendor',
    maintenance: 'active',
    sourceUrl: 'https://github.com/mobile-next/mobile-mcp',
    description:
      'Platform-agnostic device automation for emulators, simulators and real Android/iOS devices.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', '@mobilenext/mobile-mcp@latest'],
    env: {},
    parameters: [
      {
        key: 'MOBILEMCP_DISABLE_TELEMETRY',
        label: 'Disable anonymous telemetry',
        description:
          'Set to 1 to opt out of the server’s anonymous usage telemetry.',
        placeholder: '1',
        defaultValue: '1',
        required: false
      },
      {
        key: 'ANDROID_HOME',
        label: 'Android SDK path (optional)',
        description:
          'Only needed when the Android SDK is not already discoverable via the environment.',
        placeholder: 'C:\\Users\\you\\AppData\\Local\\Android\\Sdk',
        required: false
      }
    ],
    defaultInstructions:
      'Before installing, uninstalling or clearing app data on a device, state the exact target device and package and wait for confirmation. Prefer accessibility-based element targeting over raw coordinates.',
    instructionTemplates: [
      {
        label: 'Accessibility-first interaction',
        description: 'Read the accessibility tree instead of guessing coordinates.',
        value:
          'Drive the device from the accessibility tree: list elements on screen and target them by their ref rather than by raw coordinates. Only fall back to coordinates when no accessible element matches.'
      },
      {
        label: 'Confirm destructive device actions',
        description: 'Require confirmation before uninstall or clear-data.',
        value:
          'Before running any destructive tool such as mobile_uninstall_app or mobile_clear_app_data, print the target device and package and wait for explicit confirmation.'
      },
      {
        label: 'Keep telemetry off',
        description: 'Do not re-enable anonymous telemetry.',
        value:
          'Leave MOBILEMCP_DISABLE_TELEMETRY enabled. Never suggest removing it or re-enabling anonymous telemetry.'
      }
    ]
  },

  // ---------------------------------------------------------------------------
  // API & Network
  // ---------------------------------------------------------------------------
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
        headerName: 'Authorization',
        headerPrefix: 'Bearer ',
        secret: true,
        required: true,
        validate: required
      }
    ]
  },

  // ---------------------------------------------------------------------------
  // DevOps & Observability
  // ---------------------------------------------------------------------------
  {
    id: 'sentry-mcp',
    name: 'Sentry MCP Server',
    category: 'DevOps & Observability',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://mcp.sentry.dev/',
    recommendedRemote: true,
    description:
      'Mobile crash stack traces, exception diagnostics and real-time error triage.',
    // Sentry recommends the hosted remote server, which authenticates via
    // OAuth and always runs the latest version. The local stdio server moved to
    // the `sentry mcp` CLI, so the legacy npx form is no longer the default.
    transport: 'http',
    runtime: 'remote',
    command: '',
    args: [],
    url: 'https://mcp.sentry.dev/mcp',
    env: {},
    parameters: [
      {
        key: 'SENTRY_ACCESS_TOKEN',
        label: 'Sentry auth token (optional)',
        description:
          'Only for headless/CI use. Create one at https://sentry.io/settings/account/api/auth-tokens/. Leave empty to use OAuth in your agent.',
        placeholder: 'sntrys_xxxxxxxxxxxxxxxxxxxxxxxx',
        headerName: 'Authorization',
        headerPrefix: 'Bearer ',
        secret: true,
        required: false
      }
    ],
    defaultInstructions:
      'Focus triage on this mobile app’s releases. Group crashes by root cause and always map the stack trace back to the originating Dart or native frame before proposing a fix.',
    instructionTemplates: [
      {
        label: 'Root-cause first',
        description: 'Group by root cause and locate the Dart frame.',
        value:
          'Group crash reports by root cause rather than by raw message. For each group, identify the originating Dart or native frame and explain the failure mechanism before suggesting a fix.'
      },
      {
        label: 'Ignore known noise',
        description: 'Deprioritise known non-actionable events.',
        value:
          'Deprioritise crashes originating from OS-level or third-party native SDKs that this app cannot fix, and say so explicitly instead of proposing a workaround.'
      }
    ]
  },
  {
    id: 'github-mcp',
    name: 'GitHub MCP Server',
    category: 'DevOps & Observability',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://github.com/github/github-mcp-server',
    description:
      'PR reviews, Git diffs, issue tracking and GitHub Actions Flutter build monitoring.',
    transport: 'stdio',
    runtime: 'docker',
    command: 'docker',
    // The npm package @modelcontextprotocol/server-github is no longer
    // supported (April 2025). The official server ships as a container image.
    args: [
      'run',
      '-i',
      '--rm',
      '-e',
      'GITHUB_PERSONAL_ACCESS_TOKEN',
      'ghcr.io/github/github-mcp-server'
    ],
    env: {},
    parameters: [
      {
        key: 'GITHUB_PERSONAL_ACCESS_TOKEN',
        label: 'GitHub personal access token',
        description:
          'Fine-grained token with repo, workflow and pull-request scopes.',
        placeholder: 'ghp_xxxxxxxxxxxxxxxxxxxxxxxx',
        secret: true,
        required: true,
        validate: required
      }
    ],
    extra: {
      note: 'Requires Docker Desktop. The container image is the officially supported install; the old npm package is retired.'
    },
    defaultInstructions:
      'Never push, force-push, merge or close issues and pull requests without an explicit instruction. Prefer draft pull requests and always summarize the diff before proposing a change.',
    instructionTemplates: [
      {
        label: 'No pushes without approval',
        description: 'Review the diff first; never push or merge automatically.',
        value:
          'Never run `git push`, force-push, merge a pull request, or close an issue without an explicit instruction. Always show the diff and summarize the impact first.'
      },
      {
        label: 'Monitor Flutter CI',
        description: 'Check the Flutter build workflow when reporting on a PR.',
        value:
          'When reporting on a pull request, always check the status of the Flutter build and test workflows and surface any failing job with its failing step.'
      }
    ]
  },
  {
    id: 'gitlab-mcp',
    name: 'GitLab MCP Server',
    category: 'DevOps & Observability',
    badge: 'Official',
    source: 'official',
    maintenance: 'active',
    sourceUrl: 'https://docs.gitlab.com/user/model_context_protocol/mcp_server/',
    description:
      'GitLab merge requests and enterprise CI/CD mobile pipeline automation.',
    // GitLab's own MCP server is a hosted HTTP endpoint on your instance. The
    // archived npm reference server is intentionally not offered.
    transport: 'http',
    runtime: 'remote',
    command: '',
    args: [],
    url: 'https://gitlab.com/api/v4/mcp',
    env: {},
    parameters: [
      {
        key: 'GITLAB_API_URL',
        label: 'GitLab MCP endpoint',
        description:
          'Change only for a self-managed instance, e.g. https://gitlab.example.com/api/v4/mcp',
        placeholder: 'https://gitlab.com/api/v4/mcp',
        defaultValue: 'https://gitlab.com/api/v4/mcp',
        urlOverride: true,
        required: false,
        validate: isHttpUrl
      }
    ],
    extra: {
      note: 'Official GitLab server (GA). Authentication completes via OAuth in your agent on first connect. For a stdio-only client, use a local mcp-remote bridge.'
    }
  },
  {
    id: 'fastlane-mcp',
    name: 'Fastlane / Mobile DevOps MCP Server',
    category: 'DevOps & Observability',
    source: 'community',
    maintenance: 'active',
    sourceUrl: 'https://www.npmjs.com/package/fastlane-mcp-server',
    description:
      'Release pipelines, code signing, TestFlight and Google Play deployment automation.',
    transport: 'stdio',
    runtime: 'node',
    command: 'npx',
    args: ['-y', 'fastlane-mcp-server'],
    env: {},
    parameters: [
      {
        key: 'FASTLANE_APP_IDENTIFIER',
        label: 'App bundle identifier',
        description: 'iOS bundle id / Android applicationId used by lanes.',
        placeholder: 'com.example.myflutterapp',
        required: true,
        validate: required
      },
      {
        key: 'FASTLANE_GOOGLE_PLAY_JSON_KEY',
        label: 'Google Play service account JSON path (optional)',
        description: 'Path to the Play Console service account key file.',
        placeholder: 'android/app/play-service-account.json',
        required: false
      },
      {
        key: 'FASTLANE_APPLE_APP_ID',
        label: 'Apple App Store Connect app id (optional)',
        description: 'Numeric App Store Connect app id for TestFlight uploads.',
        placeholder: '1234567890',
        required: false
      }
    ],
    extra: {
      note: 'Community package. fastlane itself has no first-party MCP server; verify the package before relying on it for production releases.'
    },
    defaultInstructions:
      'Never trigger a store submission or production deployment without an explicit instruction. Isolate signing credentials and never print secret values into logs.',
    instructionTemplates: [
      {
        label: 'No production deploys',
        description: 'Require confirmation before TestFlight or Play uploads.',
        value:
          'Never run a release lane that uploads to TestFlight or Google Play without an explicit instruction. Always run the build and validate steps first and report the result.'
      },
      {
        label: 'Protect signing secrets',
        description: 'Keep credentials out of logs and diffs.',
        value:
          'Never print keystore passwords, service account JSON contents or signing identities into logs or diffs. Reference them by path only.'
      }
    ]
  },

  // ---------------------------------------------------------------------------
  // Knowledge & Research
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Agent Memory
  // ---------------------------------------------------------------------------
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
