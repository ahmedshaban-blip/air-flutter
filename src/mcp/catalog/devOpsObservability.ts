/**
 * DevOps & Observability entries of the MCP catalog.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13. The entries are unchanged and stay in their
 * original order; src/mcp/catalog.ts reassembles MCP_CATALOG from them in category order.
 */
import { McpServerDefinition } from '../types';
import { isHttpUrl, required } from './validation';

export const DEVOPS_OBSERVABILITY: McpServerDefinition[] = [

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
];
