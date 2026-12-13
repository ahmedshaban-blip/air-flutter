/**
 * Air Flutter - MCP & AI Agent Hub
 * Adapters for VS Code-native MCP hosts and other specialized agents.
 *
 * Each adapter lives in its own file under `special/`; this module keeps the export surface
 * the rest of the hub imports.
 */
export { agentPluginsAdapter } from './special/agent-plugins';
export { amazonQAdapter } from './special/amazon-q';
export { antigravityPluginAdapter } from './special/antigravity-plugin';
export { autoGenAdapter } from './special/auto-gen';
export { autoGptAdapter } from './special/auto-gpt';
export { claudeCodeAdapter } from './special/claude-code';
export { claudeCodePluginAdapter } from './special/claude-code-plugin';
export { claudeDesktopAdapter } from './special/claude-desktop';
export { codexAdapter } from './special/codex';
export { continueAdapter } from './special/continue';
export { copilotAdapter } from './special/copilot';
export { crewAiAdapter } from './special/crew-ai';
export { devinAdapter } from './special/devin';
export { geminiCliAdapter } from './special/gemini-cli';
export { junieAdapter } from './special/junie';
export { kiroAdapter } from './special/kiro';
export { openCodeAdapter } from './special/open-code';
