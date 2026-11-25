# MCP workspace/project configuration paths

**Research date:** 2026-11-14 (Antigravity workspace + plugin support verified against the live `agy` CLI v1.5.9 and official docs)
**Scope:** workspace/project-specific MCP configuration and catalog server definitions, checked against `src/mcp/adapters/mcpServersAdapters.ts`, `src/mcp/adapters/specialAdapters.ts` and `src/mcp/catalog.ts`. Sources are official product documentation or first-party repositories. “Unsupported” means the product does not natively consume the proposed file; a generated example may still be useful to humans, but must not be presented as an active configuration.

## Host / adapter paths

| Adapter / host | Native MCP? | Official workspace/project location | Global location | Verdict | Primary source |
|---|---:|---|---|---|---|
| GitHub Copilot / VS Code | Yes | Workspace-root `.mcp.json` (`mcpServers`, portable). The editor-managed `.vscode/mcp.json` (`servers`) is the local-harness format and no longer read by Copilot CLI. | `$COPILOT_HOME/mcp-config.json`, or `~/.copilot/mcp-config.json` when unset | **Correct** — portable `mcpServers` at the workspace root; `type` discriminator emitted for remote entries | [VS Code: MCP configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) |
| Cursor | Yes | `<workspace>/.cursor/mcp.json` | `~/.cursor/mcp.json` | **Correct** | [Cursor MCP docs](https://cursor.com/docs/mcp) |
| Cline | Yes | No official project file. CLI reads `~/.cline/data/settings/cline_mcp_settings.json` (`CLINE_MCP_SETTINGS_PATH` overrides). The VS Code IDE extension instead uses its globalStorage directory. | see workspace column | **Global-only, correct** — no workspace export offered | [Cline MCP docs](https://docs.cline.bot/mcp/mcp-overview), [Cline config](https://docs.cline.bot/getting-started/config) |
| Roo Code | Yes | `<workspace>/.roo/mcp.json` | `mcp_settings.json` in the extension's globalStorage (editor-managed, non-portable) | **Correct** — workspace only; global is opened through the Roo UI | [Roo Code: Using MCP](https://roocodeinc.github.io/Roo-Code/features/mcp/using-mcp-in-roo) |
| Windsurf / Cascade | Yes | No official project file. | macOS/Linux `~/.config/devin/mcp_config.json` (`$XDG_CONFIG_HOME` aware); Windows `%APPDATA%\devin\mcp_config.json`. Editor discovery also reads `~/.codeium/windsurf/mcp_config.json` (stable) / `~/.codeium/windsurf-next/...` (Next). | **Global-only, correct** — Cascade shares the Devin config | [Devin/Windsurf Cascade MCP docs](https://docs.devin.ai/windsurf/plugins/cascade/mcp) |
| Google Antigravity | Yes | `<workspace>/.agents/mcp_config.json` (App + CLI read the `.agents/` folder and each parent up to the repo root) | `~/.gemini/config/mcp_config.json` | **Workspace + global** — the `agy mcp add` command writes only the personal file, but a hand-written workspace file is honoured at runtime. The loader **ignores the `instructions` field** (verified with `agy plugin validate`). | [Antigravity MCP docs](https://antigravity.google/docs/mcp/), [Customization discovery](https://antigravity.google/docs/customization-discovery/) |
| Antigravity Plugin | Yes | `<workspace>/.agents/plugins/<name>/{plugin.json, mcp_config.json}` — bundles servers (+ skills/rules/agents/hooks); servers are namespaced `<plugin>_<server>` | `~/.gemini/config/plugins/<name>/` | **Added** — validated with `agy plugin validate` (exit 0) | [Antigravity plugins](https://antigravity.google/docs/plugins/), [Build plugins](https://antigravity.google/docs/build-plugins/) |
| Agent Plugins 1.0 | Yes | `<workspace>/.agents/plugins/<name>/{plugin.json, mcp.json}` — portable open standard bundling skills + MCP servers | client-managed | **Added** — open standard shared by VS Code, Copilot, Cursor, Codex, ChatGPT and Kiro | [Agent Plugins 1.0](https://agent-plugins.org/plugin-authors), [compatible clients](https://agent-plugins.org/compatible-clients) |
| Claude Code Plugin | Yes | `<workspace>/<plugin>/{.claude-plugin/plugin.json, .mcp.json}` — bundled plugin | `~/.claude/plugins/` | **Added** | [Claude Code plugins](https://code.claude.com/docs/en/plugins) |
| Claude Code | Yes | `<workspace>/.mcp.json` (project scope, shared via git, needs approval) | `~/.claude.json` (user scope) | **Added** — project scope is the documented shared file | [Claude Code MCP quickstart](https://code.claude.com/docs/en/mcp-quickstart) |
| Gemini CLI | Yes | `<workspace>/.gemini/settings.json` (project settings override user) | `~/.gemini/settings.json` | **Added** | [Gemini CLI configuration](https://geminicli.com/docs/reference/configuration/) |
| Kiro (AWS) | Yes | `<workspace>/.kiro/settings/mcp.json` (dedicated MCP file, distinct from `settings.json`) | `~/.kiro/settings/mcp.json` | **Added** | [Kiro MCP configuration](https://kiro.dev/docs/mcp/configuration/) |
| JetBrains / Junie | Yes | `<workspace>/.junie/mcp/mcp.json` | `~/.junie/mcp/mcp.json` | **Added** | [Junie MCP configuration](https://junie.jetbrains.com/docs/junie-cli-mcp-configuration.html) |
| Amazon Q Developer | Yes | `<workspace>/.amazonq/mcp.json` (workspace takes precedence) | `~/.aws/amazonq/mcp.json` | **Added** | [Q Developer MCP in the IDE](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/mcp-ide.html) |
| Claude Desktop | Yes | None; application-global only. | macOS `~/Library/Application Support/Claude/claude_desktop_config.json`; Windows `%APPDATA%\Claude\claude_desktop_config.json`; Linux `~/.config/Claude/claude_desktop_config.json`. Note: MSIX builds read a virtualized copy under `%LOCALAPPDATA%`. | **Correct / workspace unsupported** | [Official MCP guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers) |
| Continue | Yes | Workspace MCP blocks live under `<workspace>/.continue/mcpServers/` (own YAML file, or imported JSON). | `~/.continue/mcpServers/` | **Correct** | [Continue MCP docs](https://docs.continue.dev/customize/deep-dives/mcp) |
| Devin | Yes | `<workspace>/.devin/mcp_config.json` (shared); `.devin/mcp_config.local.json` (personal). | macOS/Linux `~/.config/devin/mcp_config.json`; Windows `%APPDATA%\devin\mcp_config.json` | **Correct** | [Devin MCP configuration](https://docs.devin.ai/cli/extensibility/mcp/configuration) |
| OpenCode | Yes | `<workspace>/opencode.json` (or JSONC); servers under `mcp`. | `~/.config/opencode/opencode.json` | **Correct** | [OpenCode config](https://opencode.ai/docs/config/) |
| OpenAI Codex CLI | Yes | `<workspace>/.codex/config.toml` — read only once the project is trusted. | `~/.codex/config.toml` | **Correct** — note the trust requirement | [Codex MCP](https://developers.openai.com/codex/extend/mcp) |
| CrewAI / AutoGen / AutoGPT | Via code / SDK only | No reserved workspace config file. | n/a | **Code templates / setup guide only** — never presented as auto-loaded config | [CrewAI MCP](https://docs.crewai.com/en/mcp/overview), [AutoGen MCP](https://microsoft.github.io/autogen/stable/reference/python/autogen_ext.tools.mcp.html) |

## Catalog server definitions — verification status

Every server now carries `source`, `maintenance` and `sourceUrl`. `official` means the vendor/SDK ships it; `vendor` is the product owner but not the core SDK; `community` is third party; `archived` flags an upstream-retired implementation.

| Server id | Package / endpoint | Source | Status | Primary source |
|---|---|---|---|---|
| `flutter-dart-mcp` | `dart mcp-server` (stdio) | official | active — `--port` removed; `--experimental-mcp-server` only needed on Dart < 3.9 | [Flutter AI get-started](https://docs.flutter.dev/ai/get-started) |
| `pubdev-mcp` | `npx devqxi/pubdev-mcp-server` | community | active | [devqxi/pubdev-mcp-server](https://github.com/devqxi/pubdev-mcp-server) |
| `devdocs-mcp` | `npx @arabold/docs-mcp-server` | community | active | [arabold/docs-mcp-server](https://github.com/arabold/docs-mcp-server) |
| `firebase-mcp` | `npx -y firebase-tools@latest mcp` | official | active — went GA Oct 2025; `experimental:mcp` deprecated | [Firebase MCP server](https://firebase.google.com/docs/ai-assistance/mcp-server) |
| `supabase-mcp` | `npx -y @supabase/mcp-server-supabase@latest --read-only` + `--access-token` / `--project-ref` | official | active — `SUPABASE_URL`/`ANON_KEY` are not read by the server | [Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp) |
| `appwrite-mcp` | remote `https://mcp.appwrite.io/` | official | active — MCP 2.0 is hosted, OAuth; service flags removed | [Appwrite MCP](https://appwrite.io/docs/tooling/ai/mcp-servers) |
| `sqlite-mcp` | `uvx mcp-server-sqlite --db-path` | archived | archived — still installs; consider a maintained alternative | [mcp-server-sqlite](https://pypi.org/project/mcp-server-sqlite/) |
| `postgres-mcp` | `uvx postgres-mcp --access-mode=restricted` | community | active — replaces the archived + vulnerable `@modelcontextprotocol/server-postgres` | [crystaldba/postgres-mcp](https://github.com/crystaldba/postgres-mcp) |
| `figma-mcp` | `npx -y figma-developer-mcp --stdio` | community | active — Figma’s own server is remote (`https://mcp.figma.com/mcp`) or desktop (`http://127.0.0.1:3845/mcp`) | [Figma MCP guide](https://help.figma.com/hc/en-us/articles/32132100833559) |
| `adb-mcp` | `npx -y android-mcp-server` | community | active | [android-mcp-server](https://github.com/martingeidobler/android-mcp-server) |
| `marionette-mcp` | `dart pub global activate marionette_mcp` | official | active | [marionette_flutter](https://pub.dev/packages/marionette_flutter) |
| `mobile-mcp` | `npx -y @mobilenext/mobile-mcp@latest` | vendor | active | [mobile-next/mobile-mcp](https://github.com/mobile-next/mobile-mcp) |
| `openapi-mcp` | `npx -y openapi-mcp-server` | community | active | [ivo-toby/mcp-openapi-server](https://github.com/ivo-toby/mcp-openapi-server) |
| `fetch-mcp` | `uvx mcp-server-fetch` | official | active — maintained reference server | [Fetch reference server](https://github.com/modelcontextprotocol/servers/tree/main/src/fetch) |
| `postman-mcp` | remote `https://mcp.postman.com/minimal` (or `/code`, `/full`) | official | active | [Postman MCP overview](https://learning.postman.com/docs/reference/postman-api/postman-mcp-server/overview) |
| `sentry-mcp` | remote `https://mcp.sentry.dev/mcp` (OAuth) | official | active — hosted server recommended; local moved to `sentry mcp` | [Sentry MCP](https://mcp.sentry.dev/) |
| `github-mcp` | `docker run … ghcr.io/github/github-mcp-server` | official | active — npm package retired April 2025 | [github/github-mcp-server](https://github.com/github/github-mcp-server) |
| `gitlab-mcp` | remote `https://<host>/api/v4/mcp` | official | active (GA) — archived npm reference server not offered | [GitLab MCP server](https://docs.gitlab.com/user/model_context_protocol/mcp_server/) |
| `fastlane-mcp` | `npx -y fastlane-mcp-server` | community | active — fastlane has no first-party MCP server | [npm fastlane-mcp-server](https://www.npmjs.com/package/fastlane-mcp-server) |
| `brave-search-mcp` | `npx -y @brave/brave-search-mcp-server` | vendor | active — replaced the archived reference server | [brave/brave-search-mcp-server](https://github.com/brave/brave-search-mcp-server) |
| `memory-thinking-mcp` | `npx -y @modelcontextprotocol/server-memory` (+ sequential-thinking companion) | official | active — maintained reference server | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) |

## Hub wizard flow (6 steps)

The MCP & AI Agent Hub separates **which agent** you configure from **how servers are delivered**:

1. **Agent** — the agent list shows only real agents, never plugin bundles.
2. **Integration** — choose `MCP configuration`, `Plugin`, or `Both`. A plugin is offered only when a compatible bundle exists for the selected agent(s); otherwise the choice falls back to `MCP configuration`.
3. **Scope** — intersected across every adapter that will actually be written, including any plugin bundle pulled in by the format choice (plugin bundles are workspace-only).
4. **Servers** — pick from the catalog.
5. **Configure** — parameters and optional instructions.
6. **Review** — agent(s), integration format, the concrete adapters that will be written, scope, and servers.

Adapters declare their role through `capabilities.outputKind` (`mcp` | `plugin`) and `capabilities.bundlesFor` (the agent ids a plugin bundles for), so the agent picker and the plugin pairing stay data-driven.

## Recommended production changes (applied)
1. **Catalog commands corrected:** Firebase `mcp` (not `experimental:mcp`); Dart MCP `--port` removed; Supabase token/project-ref model; GitHub moved to the container image; GitLab and Sentry to their official remote endpoints; Brave to the vendor package; Postgres to a maintained, restricted-mode server.
2. **Trust metadata added** (`source`, `maintenance`, `sourceUrl`, `recommendedRemote`) and surfaced as `Archived` / `Deprecated` / `Remote` badges in the hub UI.
3. **Antigravity re-verified as workspace + global.** The App and CLI read `<workspace>/.agents/mcp_config.json`; the personal file is `~/.gemini/config/mcp_config.json`. The `agy mcp add` command has no scope flag (it only writes the personal file), which is why a CLI-added server never appeared in a project. Two Antigravity-specific facts are enforced: the loader ignores `instructions`, and workspace plugins live at `.agents/plugins/<name>/`.
4. **Antigravity Plugin adapter added.** Writes a valid plugin (`plugin.json` + `mcp_config.json`) under `.agents/plugins/air-flutter/`; verified end to end with `agy plugin validate` against the live CLI (exit 0). Bundled servers are namespaced `air-flutter_<server>`.
5. **Portable plugin formats added:** **Agent Plugins 1.0** (`.agents/plugins/air-flutter/{plugin.json, mcp.json}`, the open standard shared by VS Code/Copilot/Cursor/Codex/ChatGPT/Kiro, with an explicit transport `type` on every server and a bare, cross-platform `command`) and **Claude Code Plugin** (`air-flutter-plugin/{.claude-plugin/plugin.json, .mcp.json}`).
6. **Five workspace-capable agents added:** Claude Code, Gemini CLI, Kiro, JetBrains/Junie and Amazon Q Developer, each with the documented project and user paths.
7. **Codex trust note** surfaced: a workspace `.codex/config.toml` is read only once the project is trusted.
8. **Remote-entry `type` discriminator** emitted for VS Code / Copilot, which require it.
9. **`docker` runtime prerequisite** added so container-distributed servers (GitHub) are checked.

## Plugin format comparison

Three plugin formats exist; they are not interchangeable:

| Format | Manifest | MCP file | Reach |
|---|---|---|---|
| **Antigravity Plugin** | `plugin.json` (Antigravity schema) | `mcp_config.json` | Antigravity only |
| **Agent Plugins 1.0** | `plugin.json` (`$schema` + `name`) | `mcp.json` (explicit `type`) | VS Code, Copilot, Cursor, Codex, ChatGPT, Kiro, Vercel |
| **Claude Code Plugin** | `.claude-plugin/plugin.json` | `.mcp.json` | Claude Code (and claude.ai/Cowork) |

## Verification method

Paths were checked against official product docs **and** the live host where possible:
- Antigravity: `agy mcp --help`, `agy plugin --help`, `agy plugin list`, `agy plugin validate` run against the installed CLI (v1.5.9), plus inspection of the on-disk `~/.gemini` tree.
- The Antigravity Plugin adapter output was written to a temp dir and passed `agy plugin validate` with zero errors.

## Bottom line

Workspace-scoped MCP files are officially supported by **Cursor, Copilot, Claude Code, Roo Code, Antigravity, Gemini CLI, Kiro, JetBrains/Junie, Amazon Q, Continue, Devin, OpenCode and Codex**. Three plugin bundles are also offered: **Antigravity Plugin**, the portable **Agent Plugins 1.0**, and the **Claude Code Plugin**. **Cline, Windsurf/Cascade and Claude Desktop are global-only** and are modelled that way. The catalog previously relied on several `@modelcontextprotocol/*` packages that upstream has **archived**; those have been replaced with maintained official or vendor packages and are now labelled with an explicit source and maintenance state.
