import { McpAgentAdapter, McpScope } from '../../types';
import { inWorkspace, toEnvMap } from '../shared';

export const autoGptAdapter: McpAgentAdapter = {
  id: 'autogpt',
  name: 'AutoGPT Platform',
  description: 'Generates a project setup guide for Settings → Integrations',
  capabilities: {
    integrationMode: 'setup-guide',
    supportedScopes: ['workspace'],
    note: 'AutoGPT integrations are configured in its UI, not through a workspace MCP file.'
  },
  resolveTarget(scope: McpScope, workspaceRoot?: string) {
    void scope;
    return {
      path: inWorkspace(workspaceRoot, '.air-flutter', 'mcp', 'autogpt-setup.md'),
      format: 'text',
      label: 'AutoGPT integration setup guide'
    };
  },
  buildTextArtifact(servers, values) {
    const sections = servers.map((server) => {
      const env = toEnvMap(server, values[server.id]);
      const launch = server.transport === 'stdio'
        ? `Command: \`${server.command} ${server.args.join(' ')}\``
        : `URL: \`${server.url}\``;
      const envLines = Object.entries(env).map(([key, value]) => `- \`${key}\`: \`${value}\``);
      return `## ${server.name}\n\n${launch}${envLines.length ? `\n\nEnvironment:\n${envLines.join('\n')}` : ''}`;
    });
    return `# AutoGPT MCP integration guide

AutoGPT Platform does not load a project MCP configuration file. Add each service through **Settings → Integrations**.

${sections.join('\n\n')}

Official guide: https://github.com/Significant-Gravitas/AutoGPT/blob/master/docs/platform/integrations-and-credentials.md
`;
  }
};
