/**
 * The panel's webview script manifest.
 *
 * The load order is a contract: every feature module registers before the
 * bridge, and the bridge is last. Extracted verbatim from panelHtml.ts.
 */
import * as vscode from 'vscode';
import * as path from 'path';

export function getPanelScriptTags(
  context: vscode.ExtensionContext,
  panel: vscode.WebviewPanel
): string {
  const mediaPath = path.join(context.extensionPath, 'media');

  const workflowModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'workflowModule.js')));
  const flavorsModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'flavorsModule.js')));
  const appIdentityModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'appIdentityModule.js')));
  const appIdentityApplyModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'appIdentityApplyModule.js')));
  const proxyModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'proxyModule.js')));
  const recorderModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'recorderModule.js')));
  const agentScaffoldModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'agentScaffoldModule.js')));
  const compatAuditUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'compat', 'compatAuditView.js')));
  const compatConfigUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'compat', 'compatConfigView.js')));
  const compatDoctorModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'compatDoctorModule.js')));
  const signingKeyModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'signingKeyModule.js')));
  const assetAssistantModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'assetAssistantModule.js')));
  const codeCleanupModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'codeCleanupModule.js')));
  const permissionManagerModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'permissionManagerModule.js')));
  const appStateModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'appStateModule.js')));
  const deepLinkModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'deepLinkStudioModule.js')));
  const localhostBridgeModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'localhostBridgeModule.js')));
  const mcpHubModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mcpHubModule.js')));
  const mcpHubCompanionModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mcpHubCompanionModule.js')));
  const mcpHubWizardModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mcpHubWizardModule.js')));
  const mirrorSetupModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mirrorSetupModule.js')));
  const storageInspectorModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'storageInspectorModule.js')));
  const debugOverlaysModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'debugOverlaysModule.js')));
  const mockGpsModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'mockGpsModule.js')));
  const apkSizeModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'apkSizeModule.js')));
  const pubHealthModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'pubHealthModule.js')));
  const buildRunnerModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'buildRunnerModule.js')));
  const iconSplashPreviewModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'splashPreviewModule.js')));
  const iconSplashOptionsModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'splashOptionsModule.js')));
  const iconSplashDarkModeModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'splashDarkModeModule.js')));
  const iconStudioTransformModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconStudioTransformModule.js')));
  const iconInspectionModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconInspectionModule.js')));
  const iconSourceModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconSourceModule.js')));
  const iconSplashTransformModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconSplashTransformModule.js')));
  const iconPreviewModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconPreviewModule.js')));
  const iconGradientModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconGradientModule.js')));
  const iconExportModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconExportModule.js')));
  const iconRecordModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconRecordModule.js')));
  const splashStudioModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'splashStudioModule.js')));
  const iconPaintModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconPaintModule.js')));
  const iconApplyModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconApplyModule.js')));
  const splashSourceModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'splashSourceModule.js')));
  const iconSplashConversionModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconConversionModule.js')));
  const iconSplashBindModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplash', 'iconSplashBindModule.js')));
  const iconSplashModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'iconSplashModule.js')));
  const deviceEnvironmentModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'deviceEnvironmentModule.js')));
  const localizationModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'localizationModule.js')));
  const sslDoctorModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'sslDoctorModule.js')));
  const panelNavModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'panelNavModule.js')));
  const modalControllerModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'modalControllerModule.js')));
  const hostDispatchModuleUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'modules', 'hostDispatchModule.js')));
  const scriptUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaPath, 'air-flutter.js')));

  return `        <script src="${workflowModuleUri}"></script>
        <script src="${flavorsModuleUri}"></script>
        <script src="${appIdentityModuleUri}"></script>
        <script src="${appIdentityApplyModuleUri}"></script>
        <script src="${proxyModuleUri}"></script>
        <script src="${recorderModuleUri}"></script>
        <script src="${agentScaffoldModuleUri}"></script>
        <script src="${compatAuditUri}"></script>
        <script src="${compatConfigUri}"></script>
        <script src="${compatDoctorModuleUri}"></script>
        <script src="${signingKeyModuleUri}"></script>
        <script src="${assetAssistantModuleUri}"></script>
        <script src="${codeCleanupModuleUri}"></script>
        <script src="${permissionManagerModuleUri}"></script>
        <script src="${appStateModuleUri}"></script>
        <script src="${deepLinkModuleUri}"></script>
        <script src="${localhostBridgeModuleUri}"></script>
        <script src="${mcpHubModuleUri}"></script>
        <script src="${mcpHubCompanionModuleUri}"></script>
        <script src="${mcpHubWizardModuleUri}"></script>
        <script src="${mirrorSetupModuleUri}"></script>
        <script src="${storageInspectorModuleUri}"></script>
        <script src="${debugOverlaysModuleUri}"></script>
        <script src="${mockGpsModuleUri}"></script>
        <script src="${apkSizeModuleUri}"></script>
        <script src="${pubHealthModuleUri}"></script>
        <script src="${buildRunnerModuleUri}"></script>
        <script src="${iconSplashPreviewModuleUri}"></script>
        <script src="${iconSplashOptionsModuleUri}"></script>
        <script src="${iconSplashDarkModeModuleUri}"></script>
        <script src="${iconStudioTransformModuleUri}"></script>
        <script src="${iconInspectionModuleUri}"></script>
        <script src="${iconSourceModuleUri}"></script>
        <script src="${iconSplashTransformModuleUri}"></script>
        <script src="${iconPreviewModuleUri}"></script>
        <script src="${iconGradientModuleUri}"></script>
        <script src="${iconExportModuleUri}"></script>
        <script src="${iconRecordModuleUri}"></script>
        <script src="${splashStudioModuleUri}"></script>
        <script src="${iconPaintModuleUri}"></script>
        <script src="${iconApplyModuleUri}"></script>
        <script src="${splashSourceModuleUri}"></script>
        <script src="${iconSplashConversionModuleUri}"></script>
        <script src="${iconSplashBindModuleUri}"></script>
        <script src="${iconSplashModuleUri}"></script>
        <script src="${deviceEnvironmentModuleUri}"></script>
        <script src="${localizationModuleUri}"></script>
        <script src="${sslDoctorModuleUri}"></script>
        <script src="${panelNavModuleUri}"></script>
        <script src="${modalControllerModuleUri}"></script>
        <script src="${hostDispatchModuleUri}"></script>
        <script src="${scriptUri}" onerror="document.body.classList.add('script-error')"></script>`;
}
