import * as fs from 'fs';
import * as path from 'path';

export type WebProjectKind = 'flutter' | 'next' | 'node' | 'static';

export interface ProjectDetection {
  kind: WebProjectKind;
  label: string;
  buildCommand: string;
  outputDir: string;
  warnings: string[];
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function hasNext(manifest: Record<string, unknown> | null): boolean {
  if (!manifest) return false;
  const groups = ['dependencies', 'devDependencies'] as const;
  return groups.some(group => {
    const deps = manifest[group];
    return !!deps && typeof deps === 'object' && 'next' in (deps as Record<string, unknown>);
  });
}

function nextExportsStatically(projectPath: string): boolean {
  const names = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'];
  for (const name of names) {
    const file = path.join(projectPath, name);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (/output\s*:\s*['"]export['"]/.test(text)) return true;
  }
  return false;
}

function firstExistingDir(projectPath: string, candidates: string[]): string | null {
  for (const name of candidates) {
    if (fs.existsSync(path.join(projectPath, name))) return name;
  }
  return null;
}

/**
 * Detects what kind of web project the folder holds. Returns null when it is
 * none of the four supported shapes, so the pane can say so instead of guessing.
 */
export function detectWebProject(projectPath: string): ProjectDetection | null {
  if (!projectPath || !fs.existsSync(projectPath)) return null;
  const hasPubspec = fs.existsSync(path.join(projectPath, 'pubspec.yaml'));
  const hasManifest = fs.existsSync(path.join(projectPath, 'package.json'));

  if (hasPubspec) {
    return {
      kind: 'flutter',
      label: 'Flutter web project',
      buildCommand: 'flutter pub get && flutter build web --release',
      outputDir: 'build/web',
      warnings: []
    };
  }

  if (hasManifest) {
    const manifest = readJson(path.join(projectPath, 'package.json'));
    if (hasNext(manifest)) {
      const exported = nextExportsStatically(projectPath);
      return {
        kind: 'next',
        label: 'Next.js project',
        buildCommand: 'npm ci && npm run build',
        outputDir: 'out',
        warnings: exported
          ? []
          : [
              "Next.js only produces a static site when next.config sets output: 'export'. Add that setting, otherwise this deploy has nothing to upload."
            ]
      };
    }
    const detected = firstExistingDir(projectPath, ['dist', 'build', 'out', 'public']);
    return {
      kind: 'node',
      label: 'Node project',
      buildCommand: 'npm ci && npm run build',
      outputDir: detected || 'dist',
      warnings: detected ? [] : ['No dist, build, out or public folder yet. Set the output folder to whatever your build writes.']
    };
  }

  if (fs.existsSync(path.join(projectPath, 'index.html'))) {
    return {
      kind: 'static',
      label: 'Static site (no build step)',
      buildCommand: '',
      outputDir: '.',
      warnings: []
    };
  }

  return null;
}
