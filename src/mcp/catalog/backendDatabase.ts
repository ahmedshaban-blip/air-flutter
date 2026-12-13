/**
 * Backend & Database entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const BACKEND_DATABASE: McpServerDefinition[] = [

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
];
