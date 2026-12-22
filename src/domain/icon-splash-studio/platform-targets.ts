import * as fs from 'fs';
import * as path from 'path';

/**
 * Which launcher-icon platforms the open project can actually take.
 *
 * One detector owns this answer: the panel hides or disables its platform
 * checkboxes from it, the apply guard re-checks it, and the native writers target
 * the same paths. That is deliberate — the studio used to test a different path
 * from the writer, which produced a late "no iOS Runner target" failure after the
 * user had already confirmed the plan.
 *
 * Two different absences are reported separately:
 *  - the platform folder is missing entirely (the project was never created for
 *    that platform), and
 *  - the folder exists but the path the writer needs is not there.
 * The panel hides the first and shows the second disabled with its reason, so a
 * platform that would fail is never offered as if it worked.
 */

export type StudioPlatform = 'android' | 'ios' | 'windows' | 'macos' | 'web' | 'linux';

export const STUDIO_PLATFORMS: readonly StudioPlatform[] = ['android', 'ios', 'windows', 'macos', 'web', 'linux'];

export const PLATFORM_LABELS: Record<StudioPlatform, string> = {
  android: 'Android',
  ios: 'iOS',
  windows: 'Windows',
  macos: 'macOS',
  web: 'Web',
  linux: 'Linux'
};

/** The folder that proves the project was created for a platform. */
const PLATFORM_FOLDERS: Record<StudioPlatform, string> = {
  android: 'android',
  ios: 'ios',
  windows: 'windows',
  macos: 'macos',
  web: 'web',
  linux: 'linux'
};

/**
 * The path each writer needs inside that folder. `undefined` means the writer
 * creates whatever it needs, so the folder alone is enough (Linux icons land in a
 * folder the user picks; web icons only need `web/`, and a missing manifest.json
 * is created rather than refused).
 */
const PLATFORM_TARGET_PATHS: Record<StudioPlatform, string | undefined> = {
  android: 'android/app/src/main',
  ios: 'ios/Runner',
  windows: 'windows/runner/resources',
  macos: 'macos/Runner/Assets.xcassets',
  web: undefined,
  linux: undefined
};

export interface PlatformTargetReport {
  /** True when the studio can write this platform's icons right now. */
  targets: Record<StudioPlatform, boolean>;
  /** True when the platform's folder exists, whether or not its target path does. */
  folders: Record<StudioPlatform, boolean>;
  /** Why an existing platform folder still cannot be generated into. */
  reasons: Partial<Record<StudioPlatform, string>>;
  /** Platforms the studio can generate for, in display order. */
  generatable: StudioPlatform[];
  /** One plain sentence naming what this project supports and what it does not. */
  summary: string;
}

const exists = (root: string, relativePath: string): boolean =>
  fs.existsSync(path.join(root, ...relativePath.split('/')));

export function detectPlatformTargets(projectRoot: string): PlatformTargetReport {
  const targets = {} as Record<StudioPlatform, boolean>;
  const folders = {} as Record<StudioPlatform, boolean>;
  const reasons: Partial<Record<StudioPlatform, string>> = {};

  for (const platform of STUDIO_PLATFORMS) {
    const folder = PLATFORM_FOLDERS[platform];
    const hasFolder = exists(projectRoot, folder);
    folders[platform] = hasFolder;
    const targetPath = PLATFORM_TARGET_PATHS[platform];
    if (!hasFolder) {
      targets[platform] = false;
      continue;
    }
    if (!targetPath) {
      targets[platform] = true;
      continue;
    }
    const hasTarget = exists(projectRoot, targetPath);
    targets[platform] = hasTarget;
    if (!hasTarget) {
      reasons[platform] = `the ${folder}/ folder exists but ${targetPath} is missing`;
    }
  }

  const generatable = STUDIO_PLATFORMS.filter(platform => targets[platform]);
  const present = STUDIO_PLATFORMS.filter(platform => folders[platform]);
  const unavailable = STUDIO_PLATFORMS.filter(platform => !targets[platform]).map(platform => {
    const reason = reasons[platform] ?? `this project has no ${PLATFORM_FOLDERS[platform]}/ folder`;
    return `${PLATFORM_LABELS[platform]} (${reason})`;
  });

  const summaryParts: string[] = [];
  summaryParts.push(
    present.length
      ? `This project has ${present.map(platform => PLATFORM_LABELS[platform]).join(', ')}.`
      : 'This project has no platform folders.'
  );
  summaryParts.push(
    generatable.length
      ? `The studio can generate icons for ${generatable.map(platform => PLATFORM_LABELS[platform]).join(', ')}.`
      : 'The studio cannot generate icons for any platform here.'
  );
  if (unavailable.length) summaryParts.push(`Not available: ${unavailable.join('; ')}.`);

  return { targets, folders, reasons, generatable, summary: summaryParts.join(' ') };
}
