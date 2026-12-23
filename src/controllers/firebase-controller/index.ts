import * as vscode from 'vscode'
import { ADBInterfaceError, ADBInterfaceException } from '../../domain/adb-wrapper'
import * as appStateKeys from '../../config/global-state-keys'
import { FirebaseManagerChannel, assertValidPackageName } from '../../domain/firebase-channel'
import { ADBBaseController } from '../adb-controller/ADBBaseController'

const MAX_REMEMBERED_PACKAGES = 10

export class FirebaseController extends ADBBaseController {
  private firebaseInstance: FirebaseManagerChannel
  appStateKeys: typeof appStateKeys

  get lastUsedAppPackage(): Array<string> {
    const stored = this.context.globalState.get<unknown>(appStateKeys.allPackages(), [])
    if (Array.isArray(stored)) {
      return stored.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    }
    if (typeof stored === 'string' && stored.trim().length > 0) {
      return [stored]
    }
    return []
  }

  constructor(
    context: vscode.ExtensionContext,
    firebaseChannel: FirebaseManagerChannel
  ) {
    super(context)
    this.firebaseInstance = firebaseChannel
    this.appStateKeys = appStateKeys
  }

  async onInit() {
    await this.registerCommand('airFlutter.enableFirebaseDebug', () =>
      this.enableFirebaseDebugView()
    )
    await this.registerCommand('airFlutter.disableFirebaseDebug', () =>
      this.disableFirebaseDebugView()
    )
  }

  async genericErrorReturn(e: Error) {
    // ADBInterfaceError is what the Firebase channel throws for a rejected
    // command; it used to fall through to the generic error branch.
    if (e instanceof ADBInterfaceException || e instanceof ADBInterfaceError) {
      vscode.window.showWarningMessage(e.message)
    } else {
      vscode.window.showErrorMessage('Error:' + e.message)
    }
  }

  /** Keeps the last used package so the input box is prefilled next time. */
  private async rememberPackage(packageName: string): Promise<void> {
    const previous = this.lastUsedAppPackage.filter(value => value !== packageName)
    const next = [packageName, ...previous].slice(0, MAX_REMEMBERED_PACKAGES)
    await this.context.globalState.update(appStateKeys.allPackages(), next)
  }

  async enableFirebaseDebugView() {
    try {
      const lastvalue = this.lastUsedAppPackage

      const packageName = await vscode.window.showInputBox({
        placeHolder: 'com.domain.app.beta',
        value: lastvalue[0],
        ignoreFocusOut: true,
        validateInput: (str: string) => {
          try {
            assertValidPackageName(str)
            return undefined
          } catch (error) {
            return error instanceof Error ? error.message : 'Enter a valid Android package name.'
          }
        },
        prompt:
          'Enter the "PACKAGE.NAME" from your APP to enable. (Last name will be filled in next time, make sure your device is connected)'
      })

      if (packageName) {
        const message = await this.firebaseInstance.enableFirebaseDebugView(packageName)
        await this.rememberPackage(packageName.trim())
        vscode.window.showInformationMessage(message)
      }
    } catch (e) {
      this.genericErrorReturn(e instanceof Error ? e : new Error(String(e)))
    }
  }
  async disableFirebaseDebugView() {
    try {
      vscode.window.showInformationMessage(
        await this.firebaseInstance.disableFirebaseDebugView()
      )
    } catch (e) {
      this.genericErrorReturn(e instanceof Error ? e : new Error(String(e)))
    }
  }
}
