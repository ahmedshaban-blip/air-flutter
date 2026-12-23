import * as os from 'os'
import { ConsoleInterfaceChannel } from '../console/console-interface-channel'
import * as FIREBASE_COMMANDS from './firebase-commands'
import { ADBInterfaceError } from '../adb-wrapper'
import { ADBResolver } from '../adb-resolver'
import { IConsoleInterface } from '../console/console-interface/iconsole-interface'

/** `com.example.app`, `io.flutter.demo`, ... Nothing else may reach the shell. */
const PACKAGE_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/

export function assertValidPackageName(value: string): string {
  const packageName = (value || '').trim()
  if (!PACKAGE_NAME_PATTERN.test(packageName)) {
    throw new ADBInterfaceError(
      `"${value}" is not an Android package name. Use the id from your build.gradle applicationId, such as com.example.app.`
    )
  }
  return packageName
}

export class FirebaseManagerChannel extends ConsoleInterfaceChannel {
  private resolverInstance: ADBResolver
  constructor(ciInstance: IConsoleInterface, currentStorage: any) {
    super(ciInstance)
    this.resolverInstance = new ADBResolver(
      os.homedir(),
      os.type(),
      ciInstance,
      currentStorage
    )
  }

  /**
   * `adb shell setprop` prints nothing when it works and its error text when it
   * does not, so an empty answer is the success signal (the old code required
   * non-empty output, which made every enable fail).
   */
  private async setProperty(command: string, what: string): Promise<void> {
    let output: string
    try {
      output = (await this.resolverInstance.sendADBCommand(command)).toString().trim()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new ADBInterfaceError(`${what} failed: ${message}`)
    }
    if (!output) {
      return
    }
    throw new ADBInterfaceError(`${what} was rejected by the device: ${output}`)
  }

  public async enableFirebaseDebugView(appPackageID: string): Promise<string> {
    const packageName = assertValidPackageName(appPackageID)

    await this.setProperty(
      FIREBASE_COMMANDS.SHELL_SETPROP_FIREBASE_ANALYTICS(packageName),
      `Enabling the Firebase debug app for ${packageName}`
    )

    return `Firebase Analytics debug mode enabled for [${packageName}]`
  }

  public async disableFirebaseDebugView(): Promise<string> {
    await this.setProperty(
      FIREBASE_COMMANDS.DISABLE_FIREBASE_ANALYTICS(),
      'Disabling the Firebase debug app'
    )

    return 'Disabled firebase debug mode'
  }
}
