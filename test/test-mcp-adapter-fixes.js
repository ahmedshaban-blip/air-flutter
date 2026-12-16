/**
 * Regression tests for MCP Hub adapter & server fixes:
 *  1. Codex adapter emits `url` + `http_headers` for remote HTTP servers
 *     (instead of empty `command`/`args`) and resolves stdio commands cleanly.
 *  2. Remote HTTP servers (Postman, Sentry) emit `headers` (Authorization: Bearer ...)
 *     instead of writing auth tokens into `env`.
 *  3. SQLite `MCP_SQLITE_DB_PATH` updates `--db-path` in `args` (not `env`),
 *     and GitLab `GITLAB_API_URL` overrides `url` (not `env`).
 *  4. `memory-thinking-mcp` expands its `sequential-thinking` companion server
 *     across adapters.
 */

const assert = require('assert');
const path = require('path');

const outRoot = path.join(__dirname, '..', 'out', 'mcp');
const { findServerById } = require(path.join(outRoot, 'catalog.js'));
const { findAdapterById } = require(path.join(outRoot, 'adapters', 'index.js'));

let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`  ✅ ${label}`);
}

console.log('🧪 Running MCP Hub adapter & server fixes regression tests...\n');

// 1. Codex remote HTTP support
check('codex writes url + http_headers for remote HTTP servers', () => {
  const codex = findAdapterById('codex');
  const postman = findServerById('postman-mcp');
  const payload = codex.buildConfigPayload([postman], {
    'postman-mcp': { parameters: { POSTMAN_API_KEY: 'PMAK-test-key' } }
  });
  const entry = payload.mcp_servers['postman-mcp'];
  assert.strictEqual(entry.url, 'https://mcp.postman.com/minimal');
  assert.strictEqual(entry.command, undefined, 'remote server must not emit command');
  assert.strictEqual(entry.args, undefined, 'remote server must not emit args');
  assert.deepStrictEqual(entry.http_headers, { Authorization: 'Bearer PMAK-test-key' });
  assert.strictEqual(entry.env, undefined, 'header-bound token must not leak into env');
});

// 2. Remote HTTP headers across mcpServers / OpenCode / Antigravity
check('cursor writes Authorization header for Postman and Sentry instead of env', () => {
  const cursor = findAdapterById('cursor');
  const postman = findServerById('postman-mcp');
  const sentry = findServerById('sentry-mcp');
  const payload = cursor.buildConfigPayload([postman, sentry], {
    'postman-mcp': { parameters: { POSTMAN_API_KEY: 'PMAK-123' } },
    'sentry-mcp': { parameters: { SENTRY_ACCESS_TOKEN: 'sntrys-456' } }
  });
  assert.deepStrictEqual(payload.mcpServers['postman-mcp'].headers, {
    Authorization: 'Bearer PMAK-123'
  });
  assert.strictEqual(payload.mcpServers['postman-mcp'].env, undefined);
  assert.deepStrictEqual(payload.mcpServers['sentry-mcp'].headers, {
    Authorization: 'Bearer sntrys-456'
  });
  assert.strictEqual(payload.mcpServers['sentry-mcp'].env, undefined);
});

check('sentry omits headers when token is left blank (OAuth mode)', () => {
  const cursor = findAdapterById('cursor');
  const sentry = findServerById('sentry-mcp');
  const payload = cursor.buildConfigPayload([sentry], {
    'sentry-mcp': { parameters: { SENTRY_ACCESS_TOKEN: '' } }
  });
  assert.strictEqual(payload.mcpServers['sentry-mcp'].url, 'https://mcp.sentry.dev/mcp');
  assert.strictEqual(payload.mcpServers['sentry-mcp'].headers, undefined);
});

// 3. SQLite --db-path and GitLab urlOverride
check('sqlite MCP_SQLITE_DB_PATH updates --db-path in args and omits env', () => {
  const cursor = findAdapterById('cursor');
  const sqlite = findServerById('sqlite-mcp');
  const payload = cursor.buildConfigPayload([sqlite], {
    'sqlite-mcp': { parameters: { MCP_SQLITE_DB_PATH: './data/local.db' } }
  });
  const entry = payload.mcpServers['sqlite-mcp'];
  const dbFlagIdx = entry.args.indexOf('--db-path');
  assert.ok(dbFlagIdx !== -1, '--db-path flag must exist in args');
  assert.strictEqual(entry.args[dbFlagIdx + 1], './data/local.db');
  assert.strictEqual(entry.env, undefined, 'MCP_SQLITE_DB_PATH must not leak into env');
});

check('gitlab GITLAB_API_URL overrides remote url and omits env', () => {
  const cursor = findAdapterById('cursor');
  const gitlab = findServerById('gitlab-mcp');
  const payload = cursor.buildConfigPayload([gitlab], {
    'gitlab-mcp': {
      parameters: { GITLAB_API_URL: 'https://gitlab.company.internal/api/v4/mcp' }
    }
  });
  const entry = payload.mcpServers['gitlab-mcp'];
  assert.strictEqual(entry.url, 'https://gitlab.company.internal/api/v4/mcp');
  assert.strictEqual(entry.env, undefined, 'GITLAB_API_URL must not leak into env');
});

// 4. Companion servers expansion (sequential-thinking)
check('memory-thinking-mcp expands sequential-thinking across adapters', () => {
  const memory = findServerById('memory-thinking-mcp');
  const values = {
    'memory-thinking-mcp': { parameters: { MEMORY_FILE_PATH: '.mcp/memory.json' } }
  };

  const cursorPayload = findAdapterById('cursor').buildConfigPayload([memory], values);
  assert.ok(cursorPayload.mcpServers['memory-thinking-mcp'], 'primary memory server present');
  assert.ok(cursorPayload.mcpServers['sequential-thinking'], 'companion sequential-thinking present');

  const codexPayload = findAdapterById('codex').buildConfigPayload([memory], values);
  assert.ok(codexPayload.mcp_servers['memory-thinking-mcp'], 'codex memory server present');
  assert.ok(codexPayload.mcp_servers['sequential-thinking'], 'codex sequential-thinking present');

  const openCodePayload = findAdapterById('opencode').buildConfigPayload([memory], values);
  assert.ok(openCodePayload.mcp['memory-thinking-mcp'], 'opencode memory server present');
  assert.ok(openCodePayload.mcp['sequential-thinking'], 'opencode sequential-thinking present');
});

console.log(`\n🎉 All ${passed} MCP Hub adapter & server fix checks passed!`);
