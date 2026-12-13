/**
 * Panel controller commands - the command-palette switch and the operation-tracking helpers
 * that wrap every message the webview sends.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. Sits above the device operations in the
 * chain, so the controller inherits these methods under their current names and every call site
 * (including the dispatch wiring in the constructor) keeps working unchanged.
 */

import * as vscode from 'vscode';
import { FlutterPanelControllerDeviceOps } from './FlutterPanelControllerDeviceOps';
import { runVisibleTask } from '../../infra/vscode/run-visible-task';

export abstract class FlutterPanelControllerCommands extends FlutterPanelControllerDeviceOps {
  protected async handleFlutterCommand(commandId: string) {
    console.log(`⚡ FlutterPanelController: handleFlutterCommand called for command ID: ${commandId}`)
    
    try {
      let commandToExecute = '';
      let commandName = '';
      
      // Map command IDs to actual commands
      switch (commandId) {
        case 'runFlutterDoctor':
          commandToExecute = 'flutter doctor';
          commandName = 'Flutter Doctor';
          break;
        case 'getPackages':
          commandToExecute = 'flutter pub get';
          commandName = 'Get Packages';
          break;
        case 'upgradePackages':
          commandToExecute = 'flutter pub upgrade';
          commandName = 'Upgrade Packages';
          break;
        case 'cleanProject':
          commandToExecute = 'flutter clean';
          commandName = 'Clean Project';
          break;
        case 'runApp':
          commandToExecute = 'flutter run';
          commandName = 'Run Flutter App';
          break;
        case 'buildAPK':
          commandToExecute = `flutter build apk ${this.defaultBuildModeFlag()}`;
          commandName = 'Build APK';
          break;
        case 'buildAAB':
          commandToExecute = `flutter build appbundle ${this.defaultBuildModeFlag()}`;
          commandName = 'Build AAB';
          break;
        case 'installApk':
          await this.installApkToDevice();
          return;
        case 'sendText':
          await this.sendTextToDevice();
          return;
        default:
          console.log(`❌ FlutterPanelController: Unknown command ID: ${commandId}`)
          this.showErrorMessage(`Unknown command: ${commandId}`);
          return;
      }

      console.log(`🚀 FlutterPanelController: Executing command: ${commandName} (${commandToExecute})`)
      
      // First send a message to the webview that we're processing the command
      if (this.currentPanel) {
        console.log(`📤 FlutterPanelController: Sending processing message to webview`);
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `⏳ Processing command: ${commandName}`,
          type: 'info'
        });
      }
      
      // Run as a VS Code task so completion reflects the real process exit,
      // rather than merely confirming that text was sent to a terminal.
      try {
        await runVisibleTask(commandName, commandToExecute, this.getInitialProjectPath() || undefined);
        console.log(`✅ FlutterPanelController: Command completed: ${commandToExecute}`);
        this.showSuccessMessage(`Completed: ${commandName}`);
        
        // Update webview with success message
        if (this.currentPanel) {
          console.log(`📤 FlutterPanelController: Sending success message to webview`);
          this.currentPanel.webview.postMessage({
            command: 'addStatusMessage',
            message: `✅ Successfully completed: ${commandName}`,
            type: 'success'
          });
        }
      } catch (terminalError) {
        console.error(`❌ FlutterPanelController: Terminal error:`, terminalError);
        const errorMessage = terminalError instanceof Error ? terminalError.message : String(terminalError)
        throw new Error(`Failed to create terminal: ${errorMessage}`);
      }
    } catch (error) {
      console.error(`❌ FlutterPanelController: Failed to execute command ${commandId}:`, error)
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.showErrorMessage(`Failed to execute command: ${errorMessage}`);
      
      // Update webview with error message
      if (this.currentPanel) {
        console.log(`📤 FlutterPanelController: Sending error message to webview`);
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `❌ Failed to execute: ${errorMessage}`,
          type: 'error'
        });
      }
    }
  }

  /**
   * The build-mode flag the panel's Build APK and Build App Bundle run with, taken from
   * airFlutter.defaultBuildMode. This is the path the registered airFlutter.buildAPK and
   * airFlutter.buildAppBundle commands reach; the setting is declared with a default of "debug",
   * and an unset or invalid value falls back to it rather than emitting a flag flutter rejects.
   */
  protected defaultBuildModeFlag(): string {
    const modes = ['debug', 'profile', 'release'];
    const configured = vscode.workspace.getConfiguration('airFlutter').get<string>('defaultBuildMode');
    const mode = configured && modes.includes(configured) ? configured : 'debug';
    return `--${mode}`;
  }

  protected shouldTrackOperation(command: unknown): command is string {
    return typeof command === 'string' && ![
      'panelReady',
      'loadDeepLinkStudio',
      'getWorkflowInitialPath'
    ].includes(command);
  }

  protected postOperationLoading(
    operationId: string,
    message: Record<string, unknown>,
    loading: boolean
  ): void {
    this.currentPanel?.webview.postMessage({
      command: 'operationLoading',
      operationId,
      operation: message.command,
      target: message.commandId,
      loading
    });
  }
}
