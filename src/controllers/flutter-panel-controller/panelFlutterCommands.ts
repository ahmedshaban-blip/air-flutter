/**
 * The panel's Flutter commands, in one table.
 *
 * The command palette used to dispatch an id the switch below it did not know
 * (`buildAppBundle`), so "Build App Bundle (AAB)" always answered "Unknown
 * command". Keeping the ids in a table, and registering the palette entries from
 * that same table, is what makes a mismatch impossible: there is no second list
 * to forget to update.
 */

export type PanelFlutterCommandSpec =
  | {
      kind: 'task';
      /** Arguments passed to the Flutter executable, without the executable itself. */
      args: string[];
      name: string;
      /** Progress notification title. */
      progressTitle: string;
      /** Append `--<defaultBuildMode>` (APK and AAB builds only). */
      withBuildMode?: boolean;
    }
  | {
      kind: 'panel-action';
      action: 'installApk' | 'sendText';
      name: string;
      progressTitle: string;
    };

export const PANEL_FLUTTER_COMMANDS: Record<string, PanelFlutterCommandSpec> = {
  runFlutterDoctor: {
    kind: 'task',
    args: ['doctor'],
    name: 'Flutter Doctor',
    progressTitle: 'Running Flutter Doctor…'
  },
  getPackages: {
    kind: 'task',
    args: ['pub', 'get'],
    name: 'Get Packages',
    progressTitle: 'Getting Flutter packages…'
  },
  upgradePackages: {
    kind: 'task',
    args: ['pub', 'upgrade'],
    name: 'Upgrade Packages',
    progressTitle: 'Upgrading Flutter packages…'
  },
  cleanProject: {
    kind: 'task',
    args: ['clean'],
    name: 'Clean Project',
    progressTitle: 'Cleaning Flutter project…'
  },
  runApp: {
    kind: 'task',
    args: ['run'],
    name: 'Run Flutter App',
    progressTitle: 'Running Flutter app…'
  },
  buildAPK: {
    kind: 'task',
    args: ['build', 'apk'],
    name: 'Build APK',
    progressTitle: 'Building APK…',
    withBuildMode: true
  },
  buildAAB: {
    kind: 'task',
    args: ['build', 'appbundle'],
    name: 'Build AAB',
    progressTitle: 'Building App Bundle…',
    withBuildMode: true
  },
  // The palette id and the panel button id are different names for the same
  // build, and both have to dispatch: the palette command used to forward
  // `buildAppBundle`, which no handler knew.
  buildAppBundle: {
    kind: 'task',
    args: ['build', 'appbundle'],
    name: 'Build App Bundle',
    progressTitle: 'Building App Bundle…',
    withBuildMode: true
  },
  installApk: {
    kind: 'panel-action',
    action: 'installApk',
    name: 'Install APK',
    progressTitle: 'Installing APK…'
  },
  sendText: {
    kind: 'panel-action',
    action: 'sendText',
    name: 'Send Text',
    progressTitle: 'Sending text to phone…'
  }
};

/**
 * Command-palette ids whose handler runs a command from the table above.
 * `registerPaletteFlutterCommands` registers exactly these.
 */
export const PANEL_PALETTE_COMMANDS: Record<string, string> = {
  'airFlutter.runFlutterDoctor': 'runFlutterDoctor',
  'airFlutter.getPackages': 'getPackages',
  'airFlutter.upgradePackages': 'upgradePackages',
  'airFlutter.cleanProject': 'cleanProject',
  'airFlutter.runFlutterApp': 'runApp',
  'airFlutter.buildAPK': 'buildAPK',
  'airFlutter.buildAppBundle': 'buildAppBundle'
};

export type BuildMode = 'debug' | 'profile' | 'release';

/**
 * What a build does when the setting is absent or unset: release.
 *
 * `flutter build apk` has always produced a release artifact here, and a debug
 * APK is a different artifact with different signing and size. An unset setting
 * must not change that quietly, so release is the fallback in this layer as well
 * as in package.json.
 */
export const DEFAULT_BUILD_MODE: BuildMode = 'release';

/** Clamps `airFlutter.defaultBuildMode` to the three modes Flutter accepts. */
export function normalizeBuildMode(value?: string): BuildMode {
  const mode = (value || '').trim();
  return mode === 'debug' || mode === 'profile' || mode === 'release' ? mode : DEFAULT_BUILD_MODE;
}

/**
 * The arguments a panel command runs with.
 *
 * `flutter run` with two phones attached asks its own question and answers it
 * itself, which is not necessarily the phone the rest of the panel acts on. The
 * picked serial is named here so the run lands on the same phone as Install APK,
 * logcat and mirror.
 */
export function buildPanelCommandArgs(
  commandId: string,
  options: { buildMode?: string; serial?: string } = {}
): string[] {
  const spec = PANEL_FLUTTER_COMMANDS[commandId];
  if (!spec || spec.kind !== 'task') {
    return [];
  }
  const args = [...spec.args];
  if (spec.withBuildMode && options.buildMode) {
    args.push(`--${options.buildMode}`);
  }
  if (commandId === 'runApp') {
    const serial = String(options.serial || '').trim();
    if (serial) {
      args.push('-d', serial);
    }
  }
  return args;
}
