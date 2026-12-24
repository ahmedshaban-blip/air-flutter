// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode'

import { ADBCommandsController } from './controllers/adb-controller'
import { ADBPathController } from './controllers/adb-path-controller'
import { FirebaseController } from './controllers/firebase-controller'
import { FlutterCommandsController } from './controllers/flutter-controller'
import { FlutterPanelController } from './controllers/flutter-panel-controller'
import { SidebarController } from './controllers/sidebar-controller'
import { StatusBarController } from './controllers/status-bar-controller'
import { BugReportController } from './controllers/bug-report-controller'

import { NetHelpers } from './domain/net-helpers'
import { ADBConnection } from './domain/adb-wrapper'
import { ADBPathManager } from './domain/adb-path-manager'
import { FirebaseManagerChannel } from './domain/firebase-channel'
import { ConsoleInterface } from './domain/console/console-interface'
import { ADBResolver } from './domain/adb-resolver'
import { CompatibilityModule } from './features/compatibility'
import { McpHubModule } from './mcp'
import { AndroidDeviceManager } from './domain/android-device-manager'
import { LocalhostBridge } from './domain/localhost-bridge'
import { setLogChannel, logLine, logFailure, revealLog } from './infra/extension-log'
import * as os from 'os'

let activeLocalhostBridge: LocalhostBridge | undefined
// A build_runner the user started outlives the panel on purpose, so deactivation
// is the one place that stops it: an extension-host reload used to orphan the
// dart process because only the localhost bridge was shut down here.
let activeBuildRunnerShutdown: (() => void) | undefined

// your extension is activated the very first time the command is executed
//
// Each surface is registered in its own guarded step. Activation used to be one
// try block with the panel first and the sidebar second, so a single throw in
// the panel left the sidebar with no provider at all - VS Code then renders an
// empty loading view, which is indistinguishable from a blank panel - and every
// controller after it was skipped. A failure now costs exactly the component it
// belongs to, and it is written down.
export async function activate(context: vscode.ExtensionContext) {
    const extensionVersion = context.extension.packageJSON.version as string
    console.log(`🚀 Air Flutter Extension Activated! (v${extensionVersion})`)

    const output = vscode.window.createOutputChannel('Air Flutter')
    context.subscriptions.push(output)
    setLogChannel(output)
    logLine(`Air Flutter v${extensionVersion} activating`)

    const failures: string[] = []

    /** Runs one component; a throw is recorded, named once, and never fatal. */
    const step = async (component: string, task: () => Promise<void> | void): Promise<boolean> => {
        try {
            await task()
            return true
        } catch (error) {
            failures.push(component)
            logFailure(component, error)
            if (failures.length === 1) {
                revealLog()
                void vscode.window.showErrorMessage(
                    `Air Flutter: ${component} could not start. The rest of the extension keeps working; the error is in the "Air Flutter" output channel.`
                )
            }
            return false
        }
    }

    // --- workspace context ---------------------------------------------------
    await step('workspace detection', async () => {
        const hasFlutterProject = await checkForFlutterProject()
        void vscode.commands.executeCommand('setContext', 'workspaceHasAirFlutter', hasFlutterProject)
        setupFlutterProjectWatcher(context)
    })

    const consoleInterface = new ConsoleInterface()
    const netHelper = new NetHelpers()

    await step('ADB path detection', async () => {
        await autoDetectAndConfigureADB(context, consoleInterface)
    })

    // --- the services two surfaces share ------------------------------------
    let deviceManager: AndroidDeviceManager | undefined
    let localhostBridge: LocalhostBridge | undefined
    await step('device manager', async () => {
        deviceManager = new AndroidDeviceManager(context.globalState)
        localhostBridge = new LocalhostBridge(context.globalState, deviceManager)
        activeLocalhostBridge = localhostBridge
        context.subscriptions.push({
            dispose: () => { void localhostBridge?.shutdown() }
        })
    })

    // --- status bar ----------------------------------------------------------
    await step('status bar', async () => {
        const statusBarController = new StatusBarController(context)
        await statusBarController.onInit()
        context.subscriptions.push({ dispose: () => { void statusBarController.dispose() } })
    })

    // --- sidebar first: it is the surface the activity bar opens -------------
    let sidebarController: SidebarController | undefined
    if (deviceManager && localhostBridge) {
        const bridge = localhostBridge
        const manager = deviceManager
        await step('sidebar view', async () => {
            sidebarController = new SidebarController(context, manager, bridge)
            context.subscriptions.push(sidebarController.register())
        })
    } else {
        failures.push('sidebar view')
        logLine('Sidebar view skipped: the device manager it reads could not be created.')
    }

    // --- panel ---------------------------------------------------------------
    let flutterPanelController: FlutterPanelController | undefined
    if (deviceManager && localhostBridge) {
        const bridge = localhostBridge
        const manager = deviceManager
        await step('panel', async () => {
            flutterPanelController = new FlutterPanelController(context, manager, bridge)
            await flutterPanelController.onInit()
            const panel = flutterPanelController
            activeBuildRunnerShutdown = () => panel.shutdownBuildRunner()
            context.subscriptions.push({
                dispose: () => { void panel.shutdownBuildRunner() }
            })
        })
    } else {
        failures.push('panel')
        logLine('Panel skipped: the device manager it reads could not be created.')
    }

    // The sidebar mirrors the panel's live state; without one of them there is
    // nothing to mirror, and that is not a failure of its own.
    await step('panel and sidebar wiring', async () => {
        const panel = flutterPanelController
        const sidebar = sidebarController
        if (!panel || !sidebar) {
            logLine('Panel and sidebar wiring skipped: one of the two surfaces is not running.')
            return
        }
        context.subscriptions.push(
            panel.onRecordingStateChanged(state => {
                sidebar.updateRecordingState(state.isRecording, state.duration)
            })
        )
        context.subscriptions.push(
            panel.onMirroringStateChanged(state => {
                sidebar.updateMirroringState(state)
            })
        )
        context.subscriptions.push(
            panel.onOfflineStateChanged(isOffline => {
                sidebar.updateOfflineState(isOffline)
            })
        )
    })

    // --- commands and tools --------------------------------------------------
    await step('flutter commands', async () => {
        const flutterCommandsController = new FlutterCommandsController(context)
        await flutterCommandsController.onInit()
    })

    await step('firebase tools', async () => {
        const firebaseController = new FirebaseController(
            context,
            new FirebaseManagerChannel(consoleInterface, context.globalState)
        )
        await firebaseController.onInit()
    })

    await step('adb commands', async () => {
        const adbCmdController = new ADBCommandsController(
            context,
            new ADBConnection(consoleInterface, context.globalState, netHelper)
        )
        await adbCmdController.onInit()
    })

    await step('adb path commands', async () => {
        const adbPathController = new ADBPathController(
            context,
            new ADBPathManager(context.globalState)
        )
        await adbPathController.onInit()
    })

    await step('bug report packager', async () => {
        const bugReportController = new BugReportController(context)
        await bugReportController.onInit()
    })

    await step('compatibility doctor', async () => {
        CompatibilityModule.activate(context)
    })

    await step('mcp hub', async () => {
        McpHubModule.activate(context)
    })

    if (failures.length > 0) {
        const summary = `Air Flutter started with ${failures.length} component(s) unavailable: ${failures.join(', ')}.`
        logLine(summary)
        console.error(`❌ ${summary}`)
    } else {
        logLine('All Air Flutter controllers registered successfully')
        console.log('✅ All Air Flutter controllers registered successfully')
    }

    // Show a welcome message once per installed version, not on every activation.
    await step('welcome message', async () => {
        const welcomeKey = 'airFlutter.welcomeShownVersion'
        const lastWelcomeVersion = context.globalState.get<string>(welcomeKey)
        if (lastWelcomeVersion === extensionVersion) {
            return
        }
        await context.globalState.update(welcomeKey, extensionVersion)
        vscode.window.showInformationMessage(
            `Air Flutter v${extensionVersion} is active.`,
            'View Commands',
            'Open Flutter Panel'
        ).then(selection => {
            if (selection === 'View Commands') {
                void vscode.commands.executeCommand('workbench.action.showCommands')
            } else if (selection === 'Open Flutter Panel') {
                void vscode.commands.executeCommand('airFlutter.openFlutterPanel')
            }
        })
    })
}

/**
 * Auto-detect ADB path and configure it if not already set
 */
async function autoDetectAndConfigureADB(context: vscode.ExtensionContext, consoleInterface: ConsoleInterface) {
    try {
        // Check if ADB path is already configured
        const existingPath = context.globalState.get('user_adb_path')
        if (existingPath) {
            console.log('✅ ADB path already configured:', existingPath)
            return
        }

        console.log('🔍 Auto-detecting ADB path...')
        const adbResolver = new ADBResolver(os.homedir(), os.type(), consoleInterface, context.globalState)
        const detectedPath = await adbResolver.autoDetectADBPath()

        if (detectedPath) {
            console.log(`✅ Auto-detected ADB path: ${detectedPath}`)
            // Optionally auto-configure without asking user
            // await context.globalState.update('user_adb_path', detectedPath)
            // vscode.window.showInformationMessage(`Auto-detected ADB at: ${detectedPath}`)
        } else {
            console.log('⚠️ Could not auto-detect ADB path')
        }
    } catch (error) {
        console.error('Error during ADB auto-detection:', error)
    }
}

async function checkForFlutterProject(): Promise<boolean> {
    const workspaceFolders = vscode.workspace.workspaceFolders
    if (!workspaceFolders) return false
    
    for (const folder of workspaceFolders) {
        const pubspecPath = vscode.Uri.joinPath(folder.uri, 'pubspec.yaml')
        try {
            const stat = await vscode.workspace.fs.stat(pubspecPath)
            if (stat) {
                return true
            }
        } catch {
            // File doesn't exist, continue checking
        }
    }
    return false
}

/**
 * Setup file watcher for pubspec.yaml to dynamically update Flutter project detection
 */
function setupFlutterProjectWatcher(context: vscode.ExtensionContext) {
    const workspaceFolders = vscode.workspace.workspaceFolders
    if (!workspaceFolders) return

    // Watch for changes in pubspec.yaml files
    const fileWatcher = vscode.workspace.createFileSystemWatcher('**/pubspec.yaml')
    
    fileWatcher.onDidCreate(async () => {
        const hasFlutterProject = await checkForFlutterProject()
        vscode.commands.executeCommand('setContext', 'workspaceHasAirFlutter', hasFlutterProject)
        if (hasFlutterProject) {
            vscode.window.showInformationMessage('Flutter project detected. Air Flutter commands enabled.')
        }
    })
    
    fileWatcher.onDidDelete(async () => {
        const hasFlutterProject = await checkForFlutterProject()
        vscode.commands.executeCommand('setContext', 'workspaceHasAirFlutter', hasFlutterProject)
        if (!hasFlutterProject) {
            vscode.window.showWarningMessage('Flutter project not found. Air Flutter commands disabled.')
        }
    })
    
    context.subscriptions.push(fileWatcher)
}

// this method is called when your extension is deactivated
export async function deactivate() {
  activeBuildRunnerShutdown?.()
  activeBuildRunnerShutdown = undefined
  await activeLocalhostBridge?.shutdown()
  activeLocalhostBridge = undefined
  console.log('🔌 Air Flutter Extension Deactivated')
}
