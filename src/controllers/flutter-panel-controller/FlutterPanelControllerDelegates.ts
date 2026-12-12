/**
 * Panel controller handler delegations - the one-line methods that forward a webview command
 * to the handler that owns it, and the handler fields they forward to.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. The controller declares and builds the
 * handlers and extends this class, so every delegate keeps its name, its signature and its
 * place on the class the webview talks to.
 */

import { ADBBaseController } from '../adb-controller/ADBBaseController';
import { PanelAgentHandler } from './handlers/panelAgentHandler';
import { PanelApkSizeHandler } from './handlers/panelApkSizeHandler';
import { PanelAppIdentityHandler } from './handlers/panelAppIdentityHandler';
import { PanelAppStateHandler } from './handlers/panelAppStateHandler';
import { PanelAssetHandler } from './handlers/panelAssetHandler';
import { PanelBuildRunnerHandler } from './handlers/panelBuildRunnerHandler';
import { PanelCodeCleanupHandler } from './handlers/panelCodeCleanupHandler';
import { PanelCompatHandler } from './handlers/panelCompatHandler';
import { PanelDebugOverlaysHandler } from './handlers/panelDebugOverlaysHandler';
import { PanelDeepLinkHandler } from './handlers/panelDeepLinkHandler';
import { PanelDeviceEnvironmentHandler } from './handlers/panelDeviceEnvironmentHandler';
import { PanelFlavorHandler } from './handlers/panelFlavorHandler';
import { PanelIconSplashHandler } from './handlers/panelIconSplashHandler';
import { PanelLocalizationHandler } from './handlers/panelLocalizationHandler';
import { PanelMcpHandler } from './handlers/panelMcpHandler';
import { PanelMockGpsHandler } from './handlers/panelMockGpsHandler';
import { PanelNetworkHandler } from './handlers/panelNetworkHandler';
import { PanelPermissionHandler } from './handlers/panelPermissionHandler';
import { PanelPubHealthHandler } from './handlers/panelPubHealthHandler';
import { PanelSigningKeyHandler } from './handlers/panelSigningKeyHandler';
import { PanelSslDoctorHandler } from './handlers/panelSslDoctorHandler';
import { PanelStorageInspectorHandler } from './handlers/panelStorageInspectorHandler';
import { PanelWorkflowHandler } from './handlers/panelWorkflowHandler';
import { WorkflowOptions } from '../../domain/workflow-generator';
import { WorkflowBuildTarget, WorkflowPlatform } from '../../domain/workflow-generator/workflowImporter';
import { SigningKeyOptions } from '../../domain/signing-key-generator';
import { AgentScaffoldOptions } from '../../domain/agent-scaffolder';
import { StackDiffItem } from '../../features/compatibility/models/types';

export abstract class FlutterPanelControllerDelegates extends ADBBaseController {
  constructor(...args: ConstructorParameters<typeof ADBBaseController>) {
    super(...args);
  }

  
  protected abstract getInitialProjectPath(): string;

  protected abstract readonly compatHandler: PanelCompatHandler;
  protected abstract readonly flavorHandler: PanelFlavorHandler;
  protected abstract readonly appIdentityHandler: PanelAppIdentityHandler;
  protected abstract readonly networkHandler: PanelNetworkHandler;
  protected abstract readonly workflowHandler: PanelWorkflowHandler;
  protected abstract readonly agentHandler: PanelAgentHandler;
  protected abstract readonly mcpHandler: PanelMcpHandler;
  protected abstract readonly signingKeyHandler: PanelSigningKeyHandler;
  protected abstract readonly assetHandler: PanelAssetHandler;
  protected abstract readonly codeCleanupHandler: PanelCodeCleanupHandler;
  protected abstract readonly permissionHandler: PanelPermissionHandler;
  protected abstract readonly appStateHandler: PanelAppStateHandler;
  protected abstract readonly deepLinkHandler: PanelDeepLinkHandler;
  protected abstract readonly storageInspectorHandler: PanelStorageInspectorHandler;
  protected abstract readonly debugOverlaysHandler: PanelDebugOverlaysHandler;
  protected abstract readonly mockGpsHandler: PanelMockGpsHandler;
  protected abstract readonly apkSizeHandler: PanelApkSizeHandler;
  protected abstract readonly pubHealthHandler: PanelPubHealthHandler;
  protected abstract readonly buildRunnerHandler: PanelBuildRunnerHandler;
  protected abstract readonly iconSplashHandler: PanelIconSplashHandler;
  protected abstract readonly deviceEnvironmentHandler: PanelDeviceEnvironmentHandler;
  protected abstract readonly localizationHandler: PanelLocalizationHandler;
  protected abstract readonly sslDoctorHandler: PanelSslDoctorHandler;

  // --- Workflow Handler Delegations ---
  protected async openWorkflowModal() {
    return this.workflowHandler.openWorkflowModal();
  }

  protected async selectWorkflowProject() {
    return this.workflowHandler.selectWorkflowProject();
  }

  protected async importWorkflowSettings(projectPath: string, fileName?: string, buildTarget?: WorkflowBuildTarget, platform?: WorkflowPlatform) {
    return this.workflowHandler.importWorkflowSettings(projectPath, fileName, buildTarget, platform);
  }

  protected async detectLocalToolchain(projectPath?: string, force?: boolean) {
    return this.workflowHandler.detectLocalToolchain(projectPath, force);
  }

  protected async handleGenerateWorkflow(options: WorkflowOptions) {
    return this.workflowHandler.handleGenerateWorkflow(options);
  }

  // --- Signing Key Handler Delegations ---
  protected async openSigningKeyModal() {
    return this.signingKeyHandler.openSigningKeyModal();
  }

  protected async selectSigningKeyProject() {
    return this.signingKeyHandler.selectSigningKeyProject();
  }

  protected async createSigningKey(options: SigningKeyOptions) {
    return this.signingKeyHandler.createSigningKey(options);
  }

  // --- Agent Scaffold Handler Delegations ---
  protected async openAgentScaffoldModal(targetPath?: string) {
    return this.agentHandler.openAgentScaffoldModal(targetPath);
  }

  protected async selectAgentScaffoldProject() {
    return this.agentHandler.selectAgentScaffoldProject();
  }

  protected async handleGenerateAgentScaffold(options: AgentScaffoldOptions) {
    return this.agentHandler.handleGenerateAgentScaffold(options);
  }

  // --- New Flutter Tools Delegations ---
  public async openStorageInspectorModal(packageId?: string) {
    return this.storageInspectorHandler.openModal(packageId);
  }

  public async openDebugOverlaysModal() {
    return this.debugOverlaysHandler.openModal();
  }

  public async openMockGpsModal() {
    return this.mockGpsHandler.openModal();
  }

  public async openApkSizeModal() {
    return this.apkSizeHandler.openModal();
  }

  public async openPubHealthModal() {
    return this.pubHealthHandler.openModal();
  }

  protected async openMcpHubModal(workspaceRoot?: string) {
    return this.mcpHandler.openMcpHubModal(workspaceRoot || this.getInitialProjectPath());
  }

  // --- Compat Doctor Handler Delegations ---
  protected async openCompatDoctorModal(targetPath?: string) {
    return this.compatHandler.openCompatDoctorModal(targetPath);
  }

  protected async selectCompatProject() {
    return this.compatHandler.selectCompatProject();
  }

  protected async handleRunCompatDoctorScan(projectPath?: string) {
    return this.compatHandler.handleRunCompatDoctorScan(projectPath);
  }

  protected async handleApplyCompatUpgrades(projectPath?: string) {
    return this.compatHandler.handleApplyCompatUpgrades(projectPath);
  }

  protected async handleApplyCustomStack(projectPath?: string, diffs?: StackDiffItem[]) {
    return this.compatHandler.handleApplyCustomStack(projectPath, diffs);
  }

  // --- Flavors Handler Delegations ---
  protected async openFlavorsModal(projectPath?: string) {
    return this.flavorHandler.openFlavorsModal(projectPath);
  }

  protected async selectFlavorsProject() {
    return this.flavorHandler.selectFlavorsProject();
  }

  protected async handleDetectFlavors(projectPath?: string) {
    return this.flavorHandler.handleDetectFlavors(projectPath);
  }

  protected async handleSetupFlavors(projectPath?: string, flavors?: string[]) {
    return this.flavorHandler.handleSetupFlavors(projectPath, flavors);
  }

  protected async handleRunFlavor(projectPath?: string, flavor?: string, target?: string) {
    return this.flavorHandler.handleRunFlavor(projectPath, flavor, target);
  }

  protected async handleBuildFlavorApk(projectPath?: string, flavor?: string, target?: string) {
    return this.flavorHandler.handleBuildFlavorApk(projectPath, flavor, target);
  }

  protected async handleBuildAllFlavors(projectPath?: string, flavors?: string[]) {
    return this.flavorHandler.handleBuildAllFlavors(projectPath, flavors);
  }

  // --- App Identity Handler Delegations ---
  protected async openAppIdentityModal(projectPath?: string) {
    return this.appIdentityHandler.openModal(projectPath);
  }

  protected async selectAppIdentityProject() {
    return this.appIdentityHandler.selectProject();
  }

  protected async handleDetectAppIdentity(projectPath?: string) {
    return this.appIdentityHandler.handleDetect(projectPath);
  }

  // --- Network / Proxy Handler Delegations ---
  protected async openProxyModal() {
    return this.networkHandler.openProxyModal();
  }

  protected async handleGetNetworkState() {
    return this.networkHandler.handleGetNetworkState();
  }

  protected async handleSetProxy(host?: string, port?: string) {
    return this.networkHandler.handleSetProxy(host, port);
  }

  protected async handleClearProxy() {
    return this.networkHandler.handleClearProxy();
  }

  protected async handleSetPrivateDns(host?: string) {
    return this.networkHandler.handleSetPrivateDns(host);
  }

  protected async handleClearPrivateDns() {
    return this.networkHandler.handleClearPrivateDns();
  }
}
