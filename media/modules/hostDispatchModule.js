/**
 * Host -> webview dispatch table.
 *
 * Every message the extension host posts to the panel is routed here, one case
 * per command. Extracted verbatim from air-flutter.js so the bridge core keeps
 * only the transport (message listener, error guard, reply bookkeeping) and the
 * dispatch table can grow without growing the bridge.
 *
 * Mixed into AirFlutterWebview by air-flutter.js; the cases call methods that
 * the feature modules provide through the same mixin.
 */
window.AirFlutterHostDispatchModule = {
    /** Routes one host message to its handler. */
    dispatchHostMessage(message) {
            switch (message.command) {
                case 'updateDevices':
                    this.updateDevicesList(message.devices);
                    break;
                case 'updateUsbDevices':
                    this.updateUsbDevicesList(message.devices);
                    break;
                case 'updateNetworkDevices':
                    this.updateNetworkDevicesList(message.devices, message.note, message.connectedCount || 0);
                    break;
                case 'addStatusMessage':
                    this.addStatusMessage(message.message, message.type);
                    break;
                case 'showToast':
                    this.showToast(message.message, message.type);
                    break;
                case 'selectTab':
                    this.selectPanelTab(message.tab);
                    break;
                case 'operationLoading':
                    this.setOperationLoading(message);
                    break;
                case 'openWorkflowModal':
                    this.openWorkflowModal(message.projectPath);
                    break;
                case 'workflowProjectPath':
                    const pathInput = document.getElementById('workflowProjectPathInput');
                    if (pathInput) {
                        pathInput.value = message.path || '';
                        pathInput.dispatchEvent(new Event('input', { bubbles: true }));
                        this.requestWorkflowImport?.();
                    }
                    break;
                case 'workflowSettingsImported':
                    this.applyWorkflowImport?.(message.result);
                    break;
                case 'localToolchainDetected':
                    this.applyLocalToolchain?.(message.result);
                    break;
                case 'workflowGenerated':
                    const modalToClose = document.getElementById('workflowModal');
                    if (modalToClose) modalToClose.hidden = true;
                    this.showToast(message.message || 'Workflow generated successfully!', 'success');
                    const genSubmitBtn = document.getElementById('generateWorkflowSubmitBtn');
                    if (genSubmitBtn) {
                        genSubmitBtn.disabled = false;
                        genSubmitBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Workflow';
                    }
                    break;
                case 'openSigningKeyModal':
                    this.openSigningKeyModal(message.projectPath);
                    break;
                case 'signingKeyProjectPath':
                    const signingProjectInput = document.getElementById('signingKeyProjectPath');
                    if (signingProjectInput) signingProjectInput.value = message.path || '';
                    break;
                case 'signingKeyCreated':
                    this.handleSigningKeyCreated(message.result, message.wiring);
                    break;
                case 'signingKeyFailed':
                    this.handleSigningKeyFailed(message.message);
                    break;
                case 'openFlavorsModal':
                    this.openFlavorsModal(message.projectPath);
                    break;
                case 'flavorsDetected':
                    this.renderFlavors(message.data);
                    break;
                case 'openAppIdentityModal':
                    this.openAppIdentityModal(message.projectPath);
                    break;
                case 'appIdentityDetected':
                    this.renderSnapshot(message.snapshot);
                    break;
                case 'appIdentityPlanned':
                    this.renderPlan(message.edits);
                    break;
                case 'appIdentityApplied':
                    this.renderApplied(message.result);
                    break;
                case 'appIdentityEditsError':
                    this.renderEditsError(message.message);
                    break;
                case 'openProxyModal':
                    this.openProxyModal();
                    break;
                case 'networkState':
                    this.renderNetworkState(message.data);
                    break;
                case 'recordingState':
                    this.updateRecordingState(message.isRecording, message.duration);
                    break;
                case 'mirroringState':
                    this.updateMirroringState(message);
                    break;
                case 'openAgentScaffoldModal':
                    this.openAgentScaffoldModal(message.projectPath);
                    break;
                case 'agentScaffoldProjectPath':
                    const scaffoldPathInput = document.getElementById('scaffoldExternalPathInput');
                    if (scaffoldPathInput) scaffoldPathInput.value = message.path || '';
                    break;
                case 'agentScaffoldGenerated':
                    const scaffoldModal = document.getElementById('agentScaffoldModal');
                    if (scaffoldModal) scaffoldModal.hidden = true;
                    this.showToast(message.message || 'Agents generated successfully!', 'success');
                    const genAgentBtn = document.getElementById('scaffoldSubmitBtn');
                    if (genAgentBtn) {
                        genAgentBtn.disabled = false;
                        genAgentBtn.innerHTML = '<i class="fas fa-robot"></i> Generate Agent(s)';
                    }
                    break;
                case 'openCompatDoctorModal':
                    this.openCompatDoctorModal(message.projectPath);
                    break;
                case 'openMcpHubModal':
                    this.openMcpHub(message.workspaceRoot);
                    break;
                case 'mcpHubData':
                    this.setData(message.agents, message.servers);
                    break;
                case 'mcpCompanionStatus':
                    this.onCompanionStatus(message);
                    break;
                case 'mcpCompanionDone':
                    this.onCompanionDone(message);
                    break;
                case 'mcpShowCompanionGuide':
                    this.openCompanionGuide(message.serverId);
                    break;
                case 'mcpPrereqResult':
                    this.showPrerequisiteResult(message);
                    break;
                case 'mcpWriteDone':
                    this.onWriteDone(message);
                    break;
                case 'compatProjectSelected':
                    const compatPathInput = document.getElementById('compatProjectPathInput');
                    if (compatPathInput) compatPathInput.value = message.path || '';
                    break;
                case 'compatDoctorLoading':
                    this.setCompatDoctorLoading(message.loading);
                    break;
                case 'compatDoctorReport':
                    this.renderCompatReport(message.report, message.availableVersions, message.rules, message.error);
                    break;
                case 'assetAssistantLoading':
                    this.setAssetAssistantLoading(message.loading);
                    break;
                case 'assetAssistantReport':
                    this.renderAssetAssistantReport(message.report);
                    break;
                case 'assetConstantsGenerated':
                    this.renderAssetAssistantReport(message.report);
                    this.showToast(`Generated ${message.generatedCount} constants in ${message.outputPath}`, 'success');
                    break;
                case 'assetAssistantError':
                    this.setAssetAssistantLoading(false);
                    this.showToast(message.message || 'Asset Assistant failed', 'error');
                    const assetStatus = document.getElementById('assetAssistantStatus');
                    if (assetStatus) assetStatus.textContent = message.message || 'Asset Assistant failed.';
                    break;
                case 'assetAssistantUnavailable':
                    this.setAssetAssistantLoading(false);
                    const unavailableAssetStatus = document.getElementById('assetAssistantStatus');
                    const unavailableAssetTree = document.getElementById('assetFileTree');
                    const unavailableAssetSummary = document.getElementById('assetAssistantSummary');
                    const generateAssetConstants = document.getElementById('generateAssetConstantsBtn');
                    if (unavailableAssetStatus) unavailableAssetStatus.textContent = message.message;
                    if (unavailableAssetTree) unavailableAssetTree.innerHTML = '<p class="empty"><i class="fas fa-folder-open"></i><span>No Flutter project open</span></p>';
                    if (unavailableAssetSummary) unavailableAssetSummary.innerHTML = '<span><strong>0</strong> files</span>';
                    if (generateAssetConstants) generateAssetConstants.disabled = true;
                    break;
                case 'codeCleanupLoading':
                    this.setCodeCleanupLoading(message.loading);
                    break;
                case 'codeCleanupReport':
                    this.renderCodeCleanupReport(message.report);
                    break;
                case 'codeCleanupError':
                    this.setCodeCleanupLoading(false);
                    this.showToast(message.message || 'Code cleanup scan failed', 'error');
                    const cleanupStatus = document.getElementById('codeCleanupStatus');
                    if (cleanupStatus) cleanupStatus.textContent = message.message || 'Code cleanup scan failed.';
                    break;
                case 'permissionCatalogLoaded':
                    this.renderPermissionCatalog(message.catalog, message.declaredPermissions, message.categories, message.platform);
                    break;
                case 'permissionsAdded':
                    this.handlePermissionsAdded(message);
                    break;
                case 'permissionsRemoved':
                    this.handlePermissionsRemoved(message);
                    break;
                case 'permissionsUnchanged':
                    this.handlePermissionsUnchanged(message);
                    break;
                case 'permissionCatalogError':
                    this.setPermissionLoading(false);
                    this.showToast(message.message || 'Unable to inspect AndroidManifest.xml.', 'error');
                    const permissionStatus = document.getElementById('permissionStatus');
                    if (permissionStatus) permissionStatus.textContent = message.message || 'Unable to inspect AndroidManifest.xml.';
                    break;
                case 'permissionCatalogUnavailable':
                    this.setPermissionLoading(false);
                    const unavailablePermissionStatus = document.getElementById('permissionStatus');
                    const unavailablePermissionCatalog = document.getElementById('permissionCatalog');
                    const addPermissions = document.getElementById('addPermissionsBtn');
                    if (unavailablePermissionStatus) unavailablePermissionStatus.textContent = message.message;
                    if (unavailablePermissionCatalog) unavailablePermissionCatalog.innerHTML = '<p class="empty"><i class="fas fa-shield-halved"></i><span>No Android Flutter project open</span></p>';
                    if (addPermissions) addPermissions.disabled = true;
                    break;
                case 'runtimePermissionsState':
                    this.renderRuntimePermissionsState(message);
                    break;
                case 'appStateStatus':
                    this.handleAppStateStatus(message);
                    break;
                case 'appStatePackageSelected':
                    this.renderAppStatePackage(message.packageId);
                    this.setAppStateStatus(`Target package set to ${message.packageId}.`, 'done');
                    break;
                case 'appStateCancelled':
                    this.setAppStateStatus('Reset cancelled - nothing was erased.');
                    // Return the wipe buttons to idle; the destructive action
                    // was never confirmed, so no control should stay disabled.
                    this.resetWipeButtons?.();
                    break;
                case 'deepLinkStudioState':
                    this.renderDeepLinkStudio(message);
                    break;
                case 'deepLinkDispatchResult':
                    this.handleDeepLinkDispatchResult(message.result, message.recentUris);
                    break;
                case 'openStorageInspectorModal':
                    this.openStorageInspectorModal?.(message.data);
                    break;
                case 'storageInspectorState':
                    this.handleStorageInspectorState?.(message);
                    break;
                case 'storageInspectorSharedPrefsLoaded':
                    this.handleStorageSharedPrefsLoaded?.(message.items);
                    break;
                case 'storageInspectorTablesLoaded':
                    this.handleStorageTablesLoaded?.(message.tables);
                    break;
                case 'storageInspectorQueryLoaded':
                    this.handleStorageQueryLoaded?.(message.queryResult);
                    break;
                case 'openDebugOverlaysModal':
                    this.openDebugOverlaysModal?.();
                    break;
                case 'debugOverlaysState':
                    this.handleDebugOverlaysState?.(message.state);
                    break;
                case 'openMockGpsModal':
                    this.openMockGpsModal?.(message.data);
                    break;
                case 'mockGpsState':
                    this.handleMockGpsState?.(message);
                    break;
                case 'openApkSizeModal':
                    this.openApkSizeModal?.(message.data);
                    break;
                case 'apkSizeState':
                    this.handleApkSizeState?.(message);
                    break;
                case 'openPubHealthModal':
                    this.openPubHealthModal?.(message.data);
                    break;
                case 'pubHealthProjectPath':
                    this.handlePubHealthProjectPath?.(message.projectPath);
                    break;
                case 'pubHealthState':
                    this.handlePubHealthState?.(message);
                    break;
                case 'deepLinkDispatchError':
                    this.handleDeepLinkDispatchError(message.message);
                    break;
                case 'deepLinkPresetsUpdated':
                    this.renderDeepLinkPresets(message.presets);
                    break;
                case 'localhostBridgeState':
                    this.renderLocalhostBridgeState(message.devices || [], message.rules || [], message.activeId || '');
                    break;
                case 'buildRunnerLog':
                    this.handleBuildRunnerLog?.(message.chunk, message.isError);
                    break;
                case 'buildRunnerStatus':
                    this.handleBuildRunnerStatus?.(message.status);
                    break;
                case 'iconStudioProjectInfo':
                    this.handleIconStudioProjectInfo?.(message);
                    break;
                case 'iconStudioApplied':
                    this.handleIconStudioApplied?.(message);
                    break;
                case 'iconStudioApplyCancelled':
                    this.handleIconStudioApplyCancelled?.();
                    break;
                case 'iconStudioRestoreResult':
                    this.handleIconStudioRestoreResult?.(message);
                    break;
                case 'iconAssetValidated':
                    this.handleIconAssetValidated?.(message);
                    break;
                case 'splashStudioApplied':
                    this.handleSplashStudioApplied?.(message);
                    break;
                case 'splashStudioApplyCancelled':
                    this.handleSplashStudioApplyCancelled?.();
                    break;
                case 'iconSplashDeleted':
                    this.handleIconSplashDeleted?.(message);
                    break;
                case 'iconSplashDeleteCancelled':
                    this.handleIconSplashDeleteCancelled?.();
                    break;
                case 'deviceEnvironmentState':
                    this.handleDeviceEnvironmentState?.(message.data, message.error);
                    break;
                case 'localizationFillResult':
                    this.handleLocalizationFillResult?.(message);
                    break;
                case 'localizationMatrix':
                    this.handleLocalizationMatrix?.(message.data, message.error);
                    break;
                case 'localizationAiPrompt':
                    this.handleLocalizationAiPrompt?.(message.prompt, message.targetLocale);
                    break;
                case 'sslDoctorStatus':
                    this.handleSslDoctorStatus?.(message.data, message.error);
                    break;
                default:
                    console.warn('⚠️ Unknown message command:', message.command);
                    break;
            }
    }
};
