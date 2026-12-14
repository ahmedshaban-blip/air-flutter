/**
 * Panel controller app-state operations - the app state quick pick, the package picker, the
 * wipe arms and the app identity plan/apply delegates.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. Sits above the command switch in the
 * chain, so the controller inherits these methods under their current names and the dispatch
 * wiring in the constructor still binds the same functions.
 */

import { FlutterPanelControllerCommands } from './FlutterPanelControllerCommands';
import { WipeOperation } from '../../domain/app-state-wiper';
import { IdentityPlatform, VariantIdentityRequest } from '../../domain/app-identity-studio';

export abstract class FlutterPanelControllerAppStateOps extends FlutterPanelControllerCommands {
  protected async handlePlanAppIdentity(message: {
    projectPath?: string;
    platforms?: IdentityPlatform[];
    appId?: string;
    displayName?: string;
    platformOverrides?: Partial<Record<IdentityPlatform, { appId?: string; displayName?: string }>>;
    renameAndroidSource?: boolean;
    variants?: VariantIdentityRequest[];
  }) {
    return this.appIdentityHandler.handlePlan({
      projectPath: message.projectPath || this.getInitialProjectPath(),
      platforms: message.platforms || [],
      appId: message.appId,
      displayName: message.displayName,
      platformOverrides: message.platformOverrides,
      variants: message.variants,
      renameAndroidSource: message.renameAndroidSource
    });
  }

  protected async handleApplyAppIdentity(message: {
    projectPath?: string;
    platforms?: IdentityPlatform[];
    appId?: string;
    displayName?: string;
    platformOverrides?: Partial<Record<IdentityPlatform, { appId?: string; displayName?: string }>>;
    renameAndroidSource?: boolean;
    variants?: VariantIdentityRequest[];
  }) {
    return this.appIdentityHandler.handleApply({
      projectPath: message.projectPath || this.getInitialProjectPath(),
      platforms: message.platforms || [],
      appId: message.appId,
      displayName: message.displayName,
      platformOverrides: message.platformOverrides,
      variants: message.variants,
      renameAndroidSource: message.renameAndroidSource
    });
  }

  // --- App State Wiper Handler Delegations ---
  protected async handleWipe(
    operation: WipeOperation,
    deviceId?: string,
    packageId?: string
  ) {
    return this.appStateHandler.handleWipeRequest(operation, deviceId, packageId);
  }

  protected async openAppStateQuickPick(deviceId?: string) {
    await this.openFlutterPanel();
    return this.appStateHandler.openWipeQuickPick(deviceId);
  }

  protected async pickAppPackage(deviceId?: string) {
    const serial = deviceId || this.getActiveDeviceSerial();
    if (!serial) {
      this.showErrorMessage('No online device connected.');
      return;
    }
    const packageId = await this.appStateHandler.pickPackageId(serial);
    if (packageId) {
      this.currentPanel?.webview.postMessage({
        command: 'appStatePackageSelected',
        deviceId: serial,
        packageId
      });
    } else {
      this.currentPanel?.webview.postMessage({
        command: 'appStateCancelled'
      });
    }
  }

  

  

  

  

  

  

  
}
