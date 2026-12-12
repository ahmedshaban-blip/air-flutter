/**
 * Workspace-scope support verification for the MCP & AI Agent Hub.
 *
 * Asserts, from the shipped compiled sources, that every adapter declares the
 * scopes its host officially supports and resolves the documented config path
 * for each scope. This is the regression guard for the "which agents support a
 * project/workspace MCP file?" question — it fails loudly if a path drifts away
 * from the official documentation.
 *
 * The `vscode` module is stubbed because the writer reads a setting from it.
 */

const path = require('path');
const fs = require('fs');
const os = require('os');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const outDir = path.join(repoRoot, 'out');

// Install the vscode stub before requiring any source that imports it.
const stub = path.join(os.tmpdir(), '__wf_scope_stub__.js');
fs.writeFileSync(
  stub,
  `module.exports = {
     workspace: {
       getConfiguration: () => ({ get: (_key, fallback) => fallback }),
       workspaceFolders: undefined
     },
     window: {}, commands: {}, Uri: {},
     QuickPickItemKind: { Separator: -1, Default: 0 }
   };`
);
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stub;
  return origResolve.call(this, request, ...rest);
};

const { AGENT_ADAPTERS, findAdapterById } = require(path.join(outDir, 'mcp', 'adapters', 'index.js'));
const { commonScopes } = require(path.join(outDir, 'mcp', 'adapterWriter.js'));

let pass = 0, fail = 0;
function ok(label, cond, detail) {
  if (cond) { pass++; console.log('  \u2705 ' + label); }
  else { fail++; console.log('  \u274c ' + label + (detail ? ' \u2014 ' + detail : '')); }
}

console.log('\ud83e\uddea MCP workspace-scope support checks\n');

/**
 * A workspace root that is absolute on whatever host runs the tests, so path.isAbsolute()
 * below means what it says. FAKE_WINDOWS_WORKSPACE keeps the Windows-shaped root covered and
 * is judged by prefix, which does not depend on the host.
 */
const FAKE_WINDOWS_WORKSPACE = 'D:\\fake\\workspace';
const WS = process.platform === 'win32'
  ? path.join('D:', 'fake', 'workspace')
  : path.join(path.parse(process.cwd()).root, 'fake', 'workspace');
const join = path.join;

// -----------------------------------------------------------------------------
// Agents that officially support a workspace/project MCP config file.
// -----------------------------------------------------------------------------
const WORKSPACE_AGENTS = {
  cursor: { ws: join('.cursor', 'mcp.json'), global: join('.cursor', 'mcp.json') },
  copilot: { ws: '.mcp.json', global: join('.copilot', 'mcp-config.json') },
  'claude-code': { ws: '.mcp.json', global: '.claude.json' },
  'roo-code': { ws: join('.roo', 'mcp.json') },
  antigravity: { ws: join('.agents', 'mcp_config.json'), global: join('.gemini', 'config', 'mcp_config.json') },
  'antigravity-plugin': { ws: join('.agents', 'plugins', 'air-flutter', 'mcp_config.json') },
  'agent-plugins': { ws: join('.agents', 'plugins', 'air-flutter', 'mcp.json') },
  'claude-code-plugin': { ws: join('air-flutter-plugin', '.mcp.json') },
  'gemini-cli': { ws: join('.gemini', 'settings.json'), global: join('.gemini', 'settings.json') },
  kiro: { ws: join('.kiro', 'settings', 'mcp.json'), global: join('.kiro', 'settings', 'mcp.json') },
  junie: { ws: join('.junie', 'mcp', 'mcp.json'), global: join('.junie', 'mcp', 'mcp.json') },
  'amazon-q': { ws: join('.amazonq', 'mcp.json'), global: join('.aws', 'amazonq', 'mcp.json') },
  continue: { ws: join('.continue', 'mcpServers', 'air-flutter.yaml') },
  devin: { ws: join('.devin', 'mcp_config.json') },
  opencode: { ws: 'opencode.json' },
  codex: { ws: join('.codex', 'config.toml') }
};

for (const [id, expected] of Object.entries(WORKSPACE_AGENTS)) {
  const a = findAdapterById(id);
  ok(`${id}: adapter is registered`, Boolean(a));
  if (!a) continue;

  ok(
    `${id}: supports workspace scope`,
    a.capabilities.supportedScopes.includes('workspace'),
    JSON.stringify(a.capabilities.supportedScopes)
  );
  ok(
    `${id}: workspace path is ${expected.ws}`,
    a.resolveTarget('workspace', WS).path.endsWith(expected.ws),
    a.resolveTarget('workspace', WS).path
  );
  if (expected.global) {
    ok(
      `${id}: supports global scope`,
      a.capabilities.supportedScopes.includes('global'),
      JSON.stringify(a.capabilities.supportedScopes)
    );
    ok(
      `${id}: global path is ${expected.global}`,
      a.resolveTarget('global', WS).path.endsWith(expected.global),
      a.resolveTarget('global', WS).path
    );
  }
}

// -----------------------------------------------------------------------------
// Agents that are global-only: neither App/IDE/CLI documents a project file.
// -----------------------------------------------------------------------------
console.log('\n[global-only agents]');
const GLOBAL_ONLY = ['cline', 'windsurf', 'claude-desktop'];
for (const id of GLOBAL_ONLY) {
  const a = findAdapterById(id);
  ok(`${id}: adapter is registered`, Boolean(a));
  if (!a) continue;
  ok(
    `${id}: is global-only`,
    JSON.stringify(a.capabilities.supportedScopes) === '["global"]',
    JSON.stringify(a.capabilities.supportedScopes)
  );
  ok(`${id}: integration mode is global-only`, a.capabilities.integrationMode === 'global-only');
}

// Antigravity: workspace + global (verified against the official Customization
// discovery guide and the live `agy` CLI). Regression guard against the earlier
// global-only reclassification.
console.log('\n[Antigravity investigation outcome]');
const ag = findAdapterById('antigravity');
ok('Antigravity supports workspace scope', ag.capabilities.supportedScopes.includes('workspace'));
ok('Antigravity supports global scope', ag.capabilities.supportedScopes.includes('global'));
ok(
  'Antigravity workspace path is .agents/mcp_config.json',
  ag.resolveTarget('workspace', WS).path.endsWith(join('.agents', 'mcp_config.json')),
  ag.resolveTarget('workspace', WS).path
);
ok(
  'Antigravity global path is ~/.gemini/config/mcp_config.json',
  ag.resolveTarget('global', WS).path.endsWith(join('.gemini', 'config', 'mcp_config.json')),
  ag.resolveTarget('global', WS).path
);

// The Antigravity loader ignores `instructions`; the payload must omit it.
console.log('\n[Antigravity ignores instructions]');
function collectInstructions(adapter, serverId) {
  const values = { [serverId]: { parameters: {}, instructions: 'SHOULD BE DROPPED' } };
  const server = require(path.join(outDir, 'mcp', 'catalog.js')).findServerById(serverId);
  const payload = adapter.buildConfigPayload([server], values);
  return JSON.stringify(payload).includes('SHOULD BE DROPPED');
}
ok('plain Antigravity adapter omits instructions', !collectInstructions(ag, 'supabase-mcp'));
const plugin = findAdapterById('antigravity-plugin');
ok('Antigravity Plugin adapter is registered', Boolean(plugin));
ok('Antigravity Plugin is workspace-only', JSON.stringify(plugin.capabilities.supportedScopes) === '["workspace"]');
ok('Antigravity Plugin omits instructions', !collectInstructions(plugin, 'supabase-mcp'));
ok(
  'Antigravity Plugin emits a plugin.json manifest',
  (() => {
    const files = plugin.companionFiles([], {});
    const m = files.find((f) => f.relativePath === 'plugin.json');
    if (!m) return false;
    const parsed = JSON.parse(m.contents);
    return parsed.name === 'air-flutter' && Boolean(parsed.version);
  })()
);

// -----------------------------------------------------------------------------
// Portable plugin formats: Agent Plugins 1.0 and Claude Code plugin.
// -----------------------------------------------------------------------------
console.log('\n[portable plugin formats]');
const catalog = require(path.join(outDir, 'mcp', 'catalog.js'));
function portablePayload(adapter, serverIds) {
  const servers = serverIds.map((id) => catalog.findServerById(id));
  return adapter.buildConfigPayload(servers, {});
}
function manifestOf(adapter, relativePath) {
  const m = adapter.companionFiles([], {}).find((f) => f.relativePath === relativePath);
  return m ? JSON.parse(m.contents) : null;
}

const ap = findAdapterById('agent-plugins');
ok('Agent Plugins adapter is registered', Boolean(ap));
ok('Agent Plugins is workspace-only', JSON.stringify(ap.capabilities.supportedScopes) === '["workspace"]');
ok(
  'Agent Plugins targets .agents/plugins/air-flutter/mcp.json',
  ap.resolveTarget('workspace', WS).path.endsWith(join('.agents', 'plugins', 'air-flutter', 'mcp.json'))
);
ok(
  'Agent Plugins mcp.json carries the 1.0.0 mcp schema',
  portablePayload(ap, ['supabase-mcp']).$schema === 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json'
);
ok(
  'Agent Plugins uses stdio type for local servers',
  portablePayload(ap, ['supabase-mcp']).mcpServers['supabase-mcp'].type === 'stdio'
);
ok(
  'Agent Plugins uses streamable-http for remote servers',
  portablePayload(ap, ['postman-mcp']).mcpServers['postman-mcp'].type === 'streamable-http'
);
ok(
  'Agent Plugins plugin.json uses the 1.0.0 plugin schema',
  (manifestOf(ap, 'plugin.json') || {}).$schema === 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'
);
ok(
  'Agent Plugins name satisfies the portable name rule',
  /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test((manifestOf(ap, 'plugin.json') || {}).name || '')
);

const ccp = findAdapterById('claude-code-plugin');
ok('Claude Code Plugin adapter is registered', Boolean(ccp));
ok('Claude Code Plugin is workspace-only', JSON.stringify(ccp.capabilities.supportedScopes) === '["workspace"]');
ok(
  'Claude Code Plugin writes .mcp.json at the plugin root',
  ccp.resolveTarget('workspace', WS).path.endsWith(join('air-flutter-plugin', '.mcp.json'))
);
ok(
  'Claude Code Plugin mcp.json has the mcpServers shape',
  Boolean(portablePayload(ccp, ['supabase-mcp']).mcpServers['supabase-mcp'])
);
ok(
  'Claude Code Plugin emits .claude-plugin/plugin.json',
  Boolean(manifestOf(ccp, join('.claude-plugin', 'plugin.json'))?.name)
);

// -----------------------------------------------------------------------------
// Scope intersection must stay truthful.
// -----------------------------------------------------------------------------
console.log('\n[scope intersection]');
ok(
  'cursor + cline share global only',
  JSON.stringify(commonScopes([findAdapterById('cursor'), findAdapterById('cline')])) === '["global"]'
);
ok(
  'cursor + claude-code share both scopes',
  JSON.stringify(commonScopes([findAdapterById('cursor'), findAdapterById('claude-code')])) ===
    '["workspace","global"]'
);
ok(
  'amazon-q + kiro share both scopes',
  JSON.stringify(commonScopes([findAdapterById('amazon-q'), findAdapterById('kiro')])) ===
    '["workspace","global"]'
);
ok(
  'antigravity-plugin is workspace-only',
  JSON.stringify(commonScopes([findAdapterById('antigravity-plugin')])) === '["workspace"]'
);
ok(
  'agent-plugins is workspace-only',
  JSON.stringify(commonScopes([findAdapterById('agent-plugins')])) === '["workspace"]'
);
ok(
  'claude-code-plugin is workspace-only',
  JSON.stringify(commonScopes([findAdapterById('claude-code-plugin')])) === '["workspace"]'
);

// -----------------------------------------------------------------------------
// Every declared scope must resolve to an absolute, well-labelled target.
// -----------------------------------------------------------------------------
console.log('\n[all adapters: path hygiene]');
let hygiene = true;
for (const a of AGENT_ADAPTERS) {
  for (const scope of a.capabilities.supportedScopes) {
    const t = a.resolveTarget(scope, WS);
    if (!path.isAbsolute(t.path) || !t.label || !t.format) {
      hygiene = false;
      console.log(`     ${a.id}/${scope} -> ${JSON.stringify(t)}`);
    }
  }
}
ok('every declared scope resolves to an absolute, labelled target', hygiene);

// A Windows workspace root must survive resolution unchanged, whichever host runs the tests.
// Global-scope targets resolve from the home directory instead, so they are not part of this.
let windowsRoot = true;
for (const a of AGENT_ADAPTERS) {
  for (const scope of a.capabilities.supportedScopes) {
    if (scope !== 'workspace') continue;
    const t = a.resolveTarget(scope, FAKE_WINDOWS_WORKSPACE);
    if (!t.path.startsWith(FAKE_WINDOWS_WORKSPACE)) {
      windowsRoot = false;
      console.log(`     ${a.id}/${scope} -> ${JSON.stringify(t)}`);
    }
  }
}
ok('every declared scope keeps a Windows workspace root intact', windowsRoot);
ok('no adapter advertises an undeclared scope target', AGENT_ADAPTERS.every((a) => a.capabilities.supportedScopes.length > 0));

fs.rmSync(stub, { force: true });

console.log('');
if (fail > 0) {
  console.error(`\u274c ${fail} failed, ${pass} passed.`);
  process.exitCode = 1;
} else {
  console.log(`\ud83c\udf89 All ${pass} workspace-scope checks passed!`);
}
