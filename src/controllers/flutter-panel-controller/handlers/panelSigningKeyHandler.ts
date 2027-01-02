import * as fs from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'
import { SigningKeyGenerator, SigningKeyOptions, resolveKeytoolPath } from '../../../domain/signing-key-generator'
import { runKeytool } from '../../../domain/signing-key-generator/keytool'
import { PanelHandlerContext } from './panelCompatHandler'

export class PanelSigningKeyHandler {
  constructor(private readonly ctx: PanelHandlerContext) {}

  public async openSigningKeyModal(): Promise<void> {
    await this.ctx.openFlutterPanel()
    this.ctx.getPanel()?.webview.postMessage({
      command: 'openSigningKeyModal',
      projectPath: this.ctx.getInitialProjectPath()
    })
  }

  public async selectSigningKeyProject(): Promise<void> {
    const folders = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      openLabel: 'Select Flutter Project'
    })
    if (folders?.[0]) {
      this.ctx.getPanel()?.webview.postMessage({
        command: 'signingKeyProjectPath',
        path: folders[0].fsPath
      })
    }
  }

  /** Answers whether keytool can run at all, before the user fills the form. */
  public async checkSigningKeytool(): Promise<void> {
    const keytoolPath = resolveKeytoolPath()
    let available = false
    try {
      await runKeytool(keytoolPath, ['-help'], '')
      available = true
    } catch {
      available = false
    }
    this.ctx.getPanel()?.webview.postMessage({ command: 'signingKeytoolStatus', available, path: keytoolPath })
  }

  /** Warns before the user submits when android/app already holds that file name. */
  public async checkSigningKeyFile(projectPath: string, fileName: string): Promise<void> {
    const name = /\.jks$/i.test(fileName) ? fileName : `${fileName}.jks`
    let exists = false
    if (projectPath && fileName) {
      try {
        exists = fs.existsSync(path.join(projectPath, 'android', 'app', name))
      } catch {
        exists = false
      }
    }
    this.ctx.getPanel()?.webview.postMessage({ command: 'signingKeyFileStatus', fileName: name, exists })
  }

  /** Base64 of the finished keystore, straight to the clipboard for GitHub Secrets. */
  public async copySigningKeyBase64(keyPath: string): Promise<void> {
    try {
      if (!keyPath) throw new Error('no keystore path was given')
      const base64 = (await fs.promises.readFile(keyPath)).toString('base64')
      await vscode.env.clipboard.writeText(base64)
      this.ctx.getPanel()?.webview.postMessage({
        command: 'signingKeyBase64Copied',
        message: `Base64 copied (${base64.length} characters). Paste it into the KEYSTORE_BASE64 secret.`
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.ctx.getPanel()?.webview.postMessage({
        command: 'signingKeyBase64Copied',
        message: `Could not copy the keystore: ${message}`
      })
    }
  }

  /** Lets the user pick a keystore to inspect instead of typing its path. */
  public async selectSigningKeyFile(): Promise<void> {
    const files = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      openLabel: 'Select Keystore',
      filters: { Keystore: ['jks', 'keystore', 'p12', 'pfx'] }
    })
    if (files?.[0]) {
      this.ctx.getPanel()?.webview.postMessage({
        command: 'signingKeyInspectPath',
        path: files[0].fsPath
      })
    }
  }

  /**
   * Reads an existing keystore. The password goes to keytool through the
   * environment, and the error message carries keytool's own reason, never the
   * password.
   */
  public async inspectSigningKey(keyPath: string, storePassword: string): Promise<void> {
    try {
      const inspection = await SigningKeyGenerator.inspect({ keyPath, storePassword })
      this.ctx.getPanel()?.webview.postMessage({ command: 'signingKeyInspected', result: inspection })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.ctx.getPanel()?.webview.postMessage({ command: 'signingKeyInspectFailed', message })
    }
  }

  public async createSigningKey(options: SigningKeyOptions): Promise<void> {
    try {
      this.ctx.postStatus('🔐 Creating Android signing key…', 'info')
      const generatedKey = await SigningKeyGenerator.generate(options)
      this.ctx.getPanel()?.webview.postMessage({ command: 'signingKeyCreated', result: generatedKey })

      const setup = [
        generatedKey.keyPropertiesWritten
          ? `android/key.properties written${generatedKey.gitignoreUpdated ? ' and added to .gitignore' : ''}`
          : 'android/key.properties already existed and was left untouched',
        generatedKey.gradleWiringModified
          ? `release signingConfig wired${generatedKey.gradleBackupPath ? ` (previous Gradle file kept at ${generatedKey.gradleBackupPath})` : ''}`
          : undefined
      ].filter(Boolean).join('; ')
      this.ctx.postStatus(`✅ Signing key created at ${generatedKey.relativeKeyPath}; ${setup}.`, 'success')

      if (generatedKey.warnings.length > 0) {
        const warning = generatedKey.warnings.join(' ')
        this.ctx.postStatus(`⚠️ ${warning}`, 'warning')
        vscode.window.showWarningMessage(`Signing key created with a warning: ${warning}`)
      } else {
        vscode.window.showInformationMessage(`Signing key created: ${generatedKey.relativeKeyPath}`)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.ctx.getPanel()?.webview.postMessage({ command: 'signingKeyFailed', message })
      this.ctx.postStatus(`❌ Signing key creation failed: ${message}`, 'error')
      this.ctx.showErrorMessage(`Signing key creation failed: ${message}`)
    }
  }
}
