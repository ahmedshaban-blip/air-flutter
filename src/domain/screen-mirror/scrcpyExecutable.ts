import { execFile } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'

/**
 * Finds, verifies and remembers the scrcpy executable.
 *
 * Split out of ScreenMirrorManager, which had grown to hold the whole mirroring
 * lifecycle plus executable discovery. The cache lives here now; the manager asks this
 * class instead of keeping the path itself.
 */
export class ScrcpyExecutableResolver {
  private executable: string | undefined

  constructor(private readonly extensionPath: string) {}

  public async select(): Promise<string | undefined> {
    const selectedFiles = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      openLabel: 'Select scrcpy executable',
      filters: process.platform === 'win32'
        ? { 'scrcpy executable': ['exe'] }
        : undefined
    })

    if (!selectedFiles || !selectedFiles[0]) {
      return undefined
    }

    const selectedPath = selectedFiles[0].fsPath
    await this.verify(selectedPath)
    await vscode.workspace
      .getConfiguration('airFlutter')
      .update('scrcpyPath', selectedPath, vscode.ConfigurationTarget.Global)
    this.executable = selectedPath
    return selectedPath
  }

  public async resolve(): Promise<string> {
    if (this.executable) {
      return this.executable
    }

    const configuredPath = vscode.workspace
      .getConfiguration('airFlutter')
      .get<string>('scrcpyPath', '')
      .trim()
    const executableName = process.platform === 'win32' ? 'scrcpy.exe' : 'scrcpy'
    const candidates = [
      configuredPath,
      path.join(this.extensionPath, 'bin', executableName),
      'scrcpy'
    ].filter(Boolean)

    for (const candidate of Array.from(new Set(candidates))) {
      const executable =
        fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()
          ? path.join(candidate, executableName)
          : candidate
      try {
        await this.verify(executable)
        this.executable = executable
        return executable
      } catch {
        // Try the next configured or discoverable executable.
      }
    }

    throw new Error(
      'scrcpy was not found. Use “Air Flutter: Select scrcpy Executable” and choose scrcpy.exe.'
    )
  }

  public verify(executable: string): Promise<void> {
    return new Promise((resolve, reject) => {
      execFile(
        executable,
        ['--version'],
        { windowsHide: true, timeout: 5000 },
        error => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        }
      )
    })
  }
}
