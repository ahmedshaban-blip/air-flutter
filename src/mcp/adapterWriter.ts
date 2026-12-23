import { backupFile, mergeConfigFile, writeTextArtifact } from './configWriter';
import * as fs from 'fs';
import * as path from 'path';
import {
  McpAgentAdapter,
  McpConfigTarget,
  McpScope,
  McpServerDefinition,
  McpServerValues,
  McpTextTarget
} from './types';

export function supportsScope(adapter: McpAgentAdapter, scope: McpScope): boolean {
  return adapter.capabilities.supportedScopes.includes(scope);
}

export function commonScopes(adapters: McpAgentAdapter[]): McpScope[] {
  const scopes: McpScope[] = ['workspace', 'global'];
  return scopes.filter((scope) => adapters.every((adapter) => supportsScope(adapter, scope)));
}

/**
 * Write any companion files the adapter declares, relative to the directory
 * that contains its primary target. Backs up an existing file first.
 */
async function writeCompanionFiles(
  primaryPath: string,
  files: Array<{ relativePath: string; format: 'json' | 'yaml' | 'toml' | 'text'; contents: string }>
): Promise<{ written: string[]; backups: string[] }> {
  const written: string[] = [];
  const backups: string[] = [];
  const baseDir = path.dirname(primaryPath);
  for (const file of files) {
    const full = path.join(baseDir, file.relativePath);
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    // A companion file the user already has is backed up first, exactly like
    // the primary config, so a rewrite never destroys a hand-edited plugin.
    const backupPath = await backupFile(full);
    if (backupPath) backups.push(backupPath);
    await fs.promises.writeFile(full, file.contents, 'utf8');
    written.push(full);
  }
  return { written, backups };
}

export async function writeAdapterOutput(
  adapter: McpAgentAdapter,
  scope: McpScope,
  workspaceRoot: string | undefined,
  servers: McpServerDefinition[],
  values: Record<string, McpServerValues>
) {
  if (!supportsScope(adapter, scope)) {
    throw new Error(`${adapter.name} does not support ${scope} MCP integration.`);
  }

  const target = adapter.resolveTarget(scope, workspaceRoot);
  if (target.format === 'text') {
    if (!adapter.buildTextArtifact) {
      throw new Error(`${adapter.name} does not provide an artifact generator.`);
    }
    const result = await writeTextArtifact(
      target as McpTextTarget,
      adapter.buildTextArtifact(servers, values)
    );
    return { target, result };
  }

  if (!adapter.buildConfigPayload) {
    throw new Error(`${adapter.name} does not provide a configuration builder.`);
  }
  const result = await mergeConfigFile(
    target as McpConfigTarget,
    adapter.buildConfigPayload(servers, values)
  );

  let companionFiles: { written: string[]; backups: string[] } | undefined;
  if (adapter.companionFiles) {
    companionFiles = await writeCompanionFiles(target.path, adapter.companionFiles(servers, values));
  }

  return { target, result, companionFiles };
}
