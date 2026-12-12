/**
 * Icon & splash panel package configuration - the launcher_icons and flutter_native_splash
 * pubspec blocks, the CLI runs behind them, and the package-version offer.
 *
 * Extracted verbatim from ./panelIconSplashHandler.ts. The handler extends this class, so the
 * methods the controller calls keep their names and signatures.
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { PanelHandlerContext } from './panelCompatHandler';
import { runVisibleTask } from '../../../infra/vscode/run-visible-task';
import { PubPackageRegistry } from '../../../domain/pub-package-registry';
import { IconSplashStudioService } from '../../../domain/icon-splash-studio';

export abstract class PanelIconSplashPackageConfig {
  constructor(protected readonly ctx: PanelHandlerContext) {}

  protected abstract readonly service: IconSplashStudioService;

  public async configureLauncherIconsYaml(options: {
    imagePath: string;
    backgroundColorHex?: string;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const res = this.service.configureFlutterLauncherIcons({
      projectRoot: cwd,
      imagePath: options.imagePath,
      backgroundColorHex: options.backgroundColorHex
    });

    if (res.ok) {
      this.ctx.showSuccessMessage(res.message);
      this.ctx.postStatus(res.message, 'success');
    } else {
      this.ctx.showErrorMessage(res.message);
    }
  }

  public async runLauncherIconsCli(): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    try {
      await this.maybeOfferPackageUpdate(cwd, 'flutter_launcher_icons');
      this.ctx.postStatus('Running flutter_launcher_icons...', 'info');
      await runVisibleTask('Flutter Launcher Icons', 'dart run flutter_launcher_icons', cwd);
      this.ctx.showSuccessMessage('Launcher icons generated via CLI successfully!');
      this.ctx.postStatus('Launcher icons generated via CLI successfully!', 'success');
    } catch (err: any) {
      this.ctx.showErrorMessage(err.message);
    }
  }

  public async configureNativeSplashYaml(options: {
    imagePath: string;
    backgroundColorHex: string;
    fullscreen?: boolean;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const res = this.service.configureFlutterNativeSplash({
      projectRoot: cwd,
      imagePath: options.imagePath,
      backgroundColorHex: options.backgroundColorHex,
      fullscreen: options.fullscreen
    });

    if (res.ok) {
      this.ctx.showSuccessMessage(res.message);
      this.ctx.postStatus(res.message, 'success');
    } else {
      this.ctx.showErrorMessage(res.message);
    }
  }

  public async runNativeSplashCli(): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    try {
      await this.maybeOfferPackageUpdate(cwd, 'flutter_native_splash');
      this.ctx.postStatus('Running flutter_native_splash:create...', 'info');
      await runVisibleTask('Flutter Native Splash', 'dart run flutter_native_splash:create', cwd);
      this.ctx.showSuccessMessage('Native splash screens generated via CLI successfully!');
      this.ctx.postStatus('Native splash screens generated via CLI successfully!', 'success');
    } catch (err: any) {
      this.ctx.showErrorMessage(err.message);
    }
  }

  /**
   * Best-effort update prompt before running a generator CLI.
   *
   * Queries pub.dev for the latest published version of the generator, compares
   * it with the version the project currently pins, and offers a one-click update.
   * Every failure path (no network, timeout, malformed data, unknown current
   * version) silently continues so generation is never blocked.
   */
  protected async maybeOfferPackageUpdate(cwd: string, packageName: string): Promise<void> {
    const latest = await PubPackageRegistry.fetchLatest(packageName);
    if (!latest) return;

    const current = this.readInstalledConstraint(cwd, packageName);
    if (current && !PubPackageRegistry.isNewer(latest.latestVersion, current)) {
      return;
    }

    const isMajor = current ? PubPackageRegistry.isMajorUpdate(latest.latestVersion, current) : false;
    const currentLabel = current ? `v${current}` : 'an older version';
    const detail = isMajor
      ? 'This is a major update and may change its configuration format. Review the changelog before updating.'
      : 'Updating keeps the generator working with the latest options.';

    const choice = await vscode.window.showWarningMessage(
      `${packageName} ${currentLabel} is installed; latest is v${latest.latestVersion}. ${detail}`,
      { modal: true, detail: isMajor ? 'Major version update' : undefined },
      `Update to v${latest.latestVersion} & Run`,
      'Keep current & Run'
    );

    if (choice === `Update to v${latest.latestVersion} & Run`) {
      await runVisibleTask(
        `Update ${packageName}`,
        `flutter pub add --dev ${packageName}:^${latest.latestVersion}`,
        cwd
      );
    }
  }

  /**
   * Reads the currently pinned version constraint for `packageName` from
   * `pubspec.yaml` (dependencies and dev_dependencies). Returns the bare version
   * when a caret/exact/range constraint is found, otherwise undefined.
   */
  protected readInstalledConstraint(cwd: string, packageName: string): string | undefined {
    let raw: string;
    try {
      raw = fs.readFileSync(path.join(cwd, 'pubspec.yaml'), 'utf8');
    } catch {
      return undefined;
    }

    const line = raw.match(new RegExp(`^\\s{2,}${packageName}\\s*:\\s*(.+)$`, 'm'));
    if (!line) return undefined;

    const value = line[1].trim().replace(/^["']|["']$/g, '');
    if (value.startsWith('^') || value.startsWith('>=') || value.startsWith('~')) {
      const version = value.match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/);
      return version ? version[0] : undefined;
    }
    if (/^\d+\.\d+\.\d+/.test(value)) {
      return value.match(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/)?.[0];
    }
    return undefined;
  }
}
