import * as vscode from 'vscode'
import * as path from 'path'
import * as fs from 'fs'
import { GradleParser } from './parsers/gradleParser'
import { PodfileParser } from './parsers/podfileParser'
import { EnvironmentService } from './services/environmentService'
import { CompatibilityEngine } from './services/compatibilityEngine'
import { CompatibilityDiagnosticsManager } from './providers/compatibilityDiagnostics'
import { CompatibilityCodeActionProvider } from './providers/compatibilityCodeActions'
import { CompatibilityReport, FixEdit, StackDiffItem, SuggestedFix, TextRange } from './models/types'

/** What actually happened to a batch of edits. */
export interface CompatApplyResult {
  ok: boolean
  applied: number
  skipped: Array<{ id: string; reason: string }>
}

interface EditRequest {
  id: string
  filePath: string
  range?: TextRange
  newText: string
  expectedText?: string
  isDowngrade?: boolean
  confirmedDowngrade?: boolean
}

interface PlannedEdit {
  id: string
  uri: vscode.Uri
  range: vscode.Range
  newText: string
}

export class CompatibilityModule {
  private static diagnosticsManager: CompatibilityDiagnosticsManager
  private static codeActionProvider: CompatibilityCodeActionProvider
  private static outputChannel: vscode.OutputChannel
  private static latestReport: CompatibilityReport | null = null

  public static activate(context: vscode.ExtensionContext): void {
    this.diagnosticsManager = new CompatibilityDiagnosticsManager()
    this.codeActionProvider = new CompatibilityCodeActionProvider()
    this.outputChannel = vscode.window.createOutputChannel('Air Flutter Compatibility Doctor')

    context.subscriptions.push(this.diagnosticsManager)
    context.subscriptions.push(this.outputChannel)

    // Register CodeAction Provider for build scripts
    const selector: vscode.DocumentSelector = [
      { scheme: 'file', pattern: '**/android/gradle/wrapper/gradle-wrapper.properties' },
      { scheme: 'file', pattern: '**/android/build.gradle' },
      { scheme: 'file', pattern: '**/android/build.gradle.kts' },
      { scheme: 'file', pattern: '**/android/settings.gradle' },
      { scheme: 'file', pattern: '**/android/settings.gradle.kts' },
      { scheme: 'file', pattern: '**/gradle/libs.versions.toml' },
      { scheme: 'file', pattern: '**/ios/Podfile' },
      { scheme: 'file', language: 'groovy' },
      { scheme: 'file', language: 'properties' },
      { scheme: 'file', language: 'ruby' },
      { scheme: 'file', language: 'toml' }
    ]

    context.subscriptions.push(
      vscode.languages.registerCodeActionsProvider(
        selector,
        this.codeActionProvider,
        {
          providedCodeActionKinds: CompatibilityCodeActionProvider.providedCodeActionKinds
        }
      )
    )

    // Register commands
    context.subscriptions.push(
      vscode.commands.registerCommand('airFlutter.runCompatDoctor', async (targetPath?: string) => {
        return await this.runCompatDoctorCommand(targetPath)
      })
    )

    context.subscriptions.push(
      vscode.commands.registerCommand('airFlutter.upgradeBuildStack', async (targetPath?: string) => {
        return await this.upgradeBuildStackCommand(targetPath)
      })
    )

    // Listen to document changes to refresh diagnostics
    const refreshDiagnosticsDebounced = this.debounce(async (doc: vscode.TextDocument) => {
      const fileName = path.basename(doc.fileName)
      if (
        fileName === 'gradle-wrapper.properties' ||
        fileName === 'build.gradle' ||
        fileName === 'build.gradle.kts' ||
        fileName === 'settings.gradle' ||
        fileName === 'settings.gradle.kts' ||
        fileName === 'libs.versions.toml' ||
        fileName === 'Podfile'
      ) {
        await this.runScan()
      }
    }, 800)

    context.subscriptions.push(
      vscode.workspace.onDidSaveTextDocument(doc => refreshDiagnosticsDebounced(doc))
    )
    context.subscriptions.push(
      vscode.workspace.onDidOpenTextDocument(doc => refreshDiagnosticsDebounced(doc))
    )

    // Run initial scan non-blockingly
    this.runScan().catch(err => {
      console.warn('Air Flutter Compatibility: Initial scan skipped or failed:', err)
    })
  }

  public static getLatestReport(): CompatibilityReport | null {
    return this.latestReport
  }

  public static showOutput(): void {
    this.outputChannel?.show(true)
  }

  public static resolveTargetProjectPath(specifiedPath?: string): string | null {
    if (specifiedPath && fs.existsSync(specifiedPath)) {
      return specifiedPath
    }

    if (vscode.window.activeTextEditor) {
      const folder = vscode.workspace.getWorkspaceFolder(vscode.window.activeTextEditor.document.uri)
      if (folder) return folder.uri.fsPath
    }

    const workspaceFolders = vscode.workspace.workspaceFolders
    if (workspaceFolders && workspaceFolders.length > 0) {
      for (const folder of workspaceFolders) {
        if (fs.existsSync(path.join(folder.uri.fsPath, 'pubspec.yaml'))) {
          return folder.uri.fsPath
        }
      }
      return workspaceFolders[0].uri.fsPath
    }

    return null
  }

  public static async runScan(targetPath?: string): Promise<CompatibilityReport | null> {
    const projectPath = this.resolveTargetProjectPath(targetPath)
    if (!projectPath) {
      return null
    }

    try {
      const gradle = await GradleParser.parse(projectPath)
      const podfile = await PodfileParser.parse(projectPath)
      const env = await EnvironmentService.detect()
      const report = CompatibilityEngine.evaluate(projectPath, gradle, podfile, env)

      this.latestReport = report
      this.diagnosticsManager?.updateDiagnostics(report)

      const fixes: SuggestedFix[] = []
      for (const issue of report.issues) {
        if (issue.suggestedFix) {
          fixes.push(issue.suggestedFix)
        }
      }
      this.codeActionProvider?.updateFixes(fixes)

      return report
    } catch (error) {
      console.error('Air Flutter Compatibility: Scan error:', error)
      return null
    }
  }

  public static async runCompatDoctorCommand(targetPath?: string): Promise<CompatibilityReport | null> {
    return await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Air Flutter: Compatibility Doctor',
        cancellable: false
      },
      async progress => {
        progress.report({ message: 'Analyzing project build stack & environment...' })
        const report = await this.runScan(targetPath)
        if (!report) {
          vscode.window.showWarningMessage('No active Flutter project found for Compatibility Doctor.')
          return null
        }

        this.printReportToOutput(report)
        this.outputChannel.show(true)

        const errors = report.issues.filter(i => i.type === 'error')
        const warnings = report.issues.filter(i => i.type === 'warning')

        if (report.isHealthy) {
          vscode.window.showInformationMessage('✅ Flutter build stack is healthy and up-to-date!')
        } else if (errors.length > 0) {
          const action = await vscode.window.showErrorMessage(
            `❌ Compatibility Doctor found ${errors.length} error(s) and ${warnings.length} warning(s).`,
            'View Report',
            report.canAutoUpgrade ? 'Upgrade Stack' : 'Dismiss'
          )
          if (action === 'Upgrade Stack') {
            await this.upgradeBuildStackCommand(targetPath)
          }
        } else {
          const unknownNote = report.unknowns.length > 0
            ? ` ${report.unknowns.length} field(s) could not be checked.`
            : ''
          const action = await vscode.window.showWarningMessage(
            `⚠️ Compatibility Doctor found ${warnings.length} warning(s) or outdated configuration(s).${unknownNote}`,
            'View Report',
            report.canAutoUpgrade ? 'Upgrade Stack' : 'Dismiss'
          )
          if (action === 'Upgrade Stack') {
            await this.upgradeBuildStackCommand(targetPath)
          }
        }

        return report
      }
    )
  }

  public static async upgradeBuildStackCommand(targetPath?: string): Promise<CompatApplyResult> {
    const report = await this.runScan(targetPath)
    if (!report) {
      vscode.window.showWarningMessage('No Flutter project found to upgrade.')
      return { ok: false, applied: 0, skipped: [] }
    }

    const fixableIssues = report.issues.filter(i => i.suggestedFix)
    if (fixableIssues.length === 0) {
      vscode.window.showInformationMessage('✅ Build stack is already up to date. No upgrades required.')
      return { ok: false, applied: 0, skipped: [] }
    }

    interface UpgradeQuickPickItem extends vscode.QuickPickItem {
      fix: SuggestedFix
    }

    const items: UpgradeQuickPickItem[] = fixableIssues.map(issue => {
      const fix = issue.suggestedFix!
      const relPath = path.relative(report.projectPath, fix.filePath)
      return {
        label: `$(wrench) ${fix.description}`,
        description: relPath,
        detail: `Replace with: "${fix.newText}"`,
        picked: true,
        fix
      }
    })

    const selected = await vscode.window.showQuickPick(items, {
      canPickMany: true,
      title: 'Air Flutter: Select Upgrades to Apply',
      placeHolder: 'Select all recommended build upgrades you wish to apply'
    })

    if (!selected || selected.length === 0) {
      return { ok: false, applied: 0, skipped: [] }
    }

    const requests: EditRequest[] = []
    for (const item of selected) {
      const edits: FixEdit[] = item.fix.edits && item.fix.edits.length > 0
        ? item.fix.edits
        : [{
            filePath: item.fix.filePath,
            range: item.fix.range,
            newText: item.fix.newText,
            expectedText: item.fix.expectedText
          }]
      edits.forEach((edit, index) => {
        requests.push({
          id: `${item.fix.description}#${index}`,
          filePath: edit.filePath,
          range: edit.range,
          newText: edit.newText,
          expectedText: edit.expectedText
        })
      })
    }

    return await this.applyRequests(report.projectPath, requests, targetPath, 'upgrade')
  }

  public static async applyCustomDiffs(diffs: StackDiffItem[], targetPath?: string): Promise<CompatApplyResult> {
    if (!diffs || diffs.length === 0) {
      return { ok: false, applied: 0, skipped: [] }
    }

    const projectPath = this.resolveTargetProjectPath(targetPath)
    if (!projectPath) {
      vscode.window.showWarningMessage('No Flutter project found to apply the build stack to.')
      return { ok: false, applied: 0, skipped: [] }
    }

    const requests: EditRequest[] = diffs.map(diff => ({
      id: diff.id,
      filePath: diff.filePath,
      range: diff.range,
      newText: diff.targetValue,
      expectedText: diff.currentValue,
      isDowngrade: diff.isDowngrade,
      confirmedDowngrade: diff.confirmedDowngrade
    }))

    return await this.applyRequests(projectPath, requests, targetPath, 'custom build stack')
  }

  /**
   * Applies a batch of edits, and reports what it did not apply.
   *
   * Every path must resolve inside the project, every document must be saved,
   * and the text at every range must still be the text the scan read. A batch
   * that would touch a file it cannot vouch for is applied without that edit
   * and the omission is reported, never counted as applied.
   */
  private static async applyRequests(
    projectPath: string,
    requests: EditRequest[],
    targetPath: string | undefined,
    label: string
  ): Promise<CompatApplyResult> {
    const planned: PlannedEdit[] = []
    const skipped: Array<{ id: string; reason: string }> = []

    for (const request of requests) {
      if (!request.range) {
        skipped.push({ id: request.id, reason: 'no text range to edit' })
        continue
      }
      if (!this.isInsideProject(projectPath, request.filePath)) {
        skipped.push({ id: request.id, reason: `${request.filePath} is outside the project` })
        continue
      }
      if (request.isDowngrade && !request.confirmedDowngrade) {
        skipped.push({
          id: request.id,
          reason: 'moving a version backwards needs an explicit confirmation'
        })
        continue
      }

      const document = this.findDocument(request.filePath)
      if ((document && document.isDirty) || this.hasUnsavedChanges(request.filePath)) {
        skipped.push({
          id: request.id,
          reason: `${path.basename(request.filePath)} has unsaved changes; save or revert it and scan again`
        })
        continue
      }

      let text: string
      try {
        text = document ? document.getText() : fs.readFileSync(request.filePath, 'utf8')
      } catch (error) {
        skipped.push({
          id: request.id,
          reason: `could not read ${request.filePath}: ${error instanceof Error ? error.message : String(error)}`
        })
        continue
      }

      const actual = this.sliceRange(text, request.range)
      if (actual === undefined) {
        skipped.push({ id: request.id, reason: 'the edit range falls outside the file' })
        continue
      }
      if (request.expectedText !== undefined && actual !== request.expectedText) {
        skipped.push({
          id: request.id,
          reason: `the file changed since the scan: expected "${request.expectedText}", found "${actual}"`
        })
        continue
      }
      if (actual === request.newText) {
        skipped.push({ id: request.id, reason: 'the file already holds the target value' })
        continue
      }

      const duplicate = planned.some(
        entry =>
          entry.uri.fsPath === request.filePath &&
          entry.newText === request.newText &&
          entry.range.start.line === request.range!.startLine &&
          entry.range.start.character === request.range!.startChar
      )
      if (duplicate) continue

      planned.push({
        id: request.id,
        uri: vscode.Uri.file(request.filePath),
        range: new vscode.Range(
          request.range.startLine,
          request.range.startChar,
          request.range.endLine,
          request.range.endChar
        ),
        newText: request.newText
      })
    }

    if (planned.length === 0) {
      const detail = skipped.map(entry => `${entry.id}: ${entry.reason}`).join('\n')
      vscode.window.showErrorMessage(
        `No change was applied.${detail ? `\n${detail}` : ''}`
      )
      return { ok: false, applied: 0, skipped }
    }

    const wsEdit = new vscode.WorkspaceEdit()
    for (const edit of planned) {
      wsEdit.replace(edit.uri, edit.range, edit.newText)
    }

    const applied = await vscode.workspace.applyEdit(wsEdit)
    if (!applied) {
      vscode.window.showErrorMessage(`Failed to apply workspace edits for ${label}.`)
      return { ok: false, applied: 0, skipped }
    }

    // Save only the documents this batch touched.
    const touched = new Set(planned.map(edit => path.resolve(edit.uri.fsPath)))
    for (const document of vscode.workspace.textDocuments) {
      if (touched.has(path.resolve(document.fileName))) {
        await document.save()
      }
    }

    const updatedReport = await this.runScan(targetPath)
    if (updatedReport) {
      this.printReportToOutput(updatedReport)
    }

    const skippedNote = skipped.length > 0
      ? ` ${skipped.length} edit(s) were skipped:\n${skipped.map(entry => `• ${entry.id}: ${entry.reason}`).join('\n')}`
      : ''
    vscode.window
      .showInformationMessage(
        `🚀 Applied ${planned.length} ${label} edit(s).${skippedNote} (Undo anytime with Ctrl+Z)`,
        'View Output Report'
      )
      .then(res => {
        if (res === 'View Output Report') {
          this.outputChannel.show(true)
        }
      })

    return { ok: true, applied: planned.length, skipped }
  }

  private static findDocument(filePath: string): vscode.TextDocument | undefined {
    const target = path.resolve(filePath)
    return this.openDocuments().find(doc => path.resolve(doc.fileName) === target)
  }

  /**
   * The documents the editor currently holds.
   *
   * Read from the host module at call time: a long-lived extension can outlive
   * the module object it was loaded with, and an editor buffer that is not in
   * this list is not the same thing as a buffer with no unsaved changes.
   */
  private static openDocuments(): readonly vscode.TextDocument[] {
    const fromModule = vscode.workspace?.textDocuments
    if (fromModule && fromModule.length > 0) return fromModule
    try {
      const host = require('vscode') as typeof vscode
      return host.workspace?.textDocuments || fromModule || []
    } catch {
      return fromModule || []
    }
  }

  /** True when the host reports unsaved changes for this file. */
  private static hasUnsavedChanges(filePath: string): boolean {
    const target = path.resolve(filePath)
    for (const document of this.openDocuments()) {
      const names = [document.fileName, document.uri && document.uri.fsPath].filter(Boolean) as string[]
      const matches = names.some(name => path.resolve(name) === target)
      if (matches && document.isDirty) return true
    }
    return false
  }

  private static isInsideProject(projectPath: string, filePath: string): boolean {
    if (!filePath) return false
    const root = path.resolve(projectPath)
    const target = path.resolve(filePath)
    const relative = path.relative(root, target)
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
  }

  private static offsetAt(text: string, line: number, character: number): number {
    let offset = 0
    for (let index = 0; index < line; index++) {
      const newline = text.indexOf('\n', offset)
      if (newline === -1) return -1
      offset = newline + 1
    }
    return offset + character
  }

  private static sliceRange(text: string, range: TextRange): string | undefined {
    const start = this.offsetAt(text, range.startLine, range.startChar)
    const end = this.offsetAt(text, range.endLine, range.endChar)
    if (start < 0 || end < 0 || end < start || end > text.length) return undefined
    return text.slice(start, end)
  }

  private static printReportToOutput(report: CompatibilityReport): void {
    const ch = this.outputChannel
    if (!ch) return
    ch.clear()
    ch.appendLine('========================================================================')
    ch.appendLine('           AIR FLUTTER COMPATIBILITY DOCTOR & AUTO-FIXER               ')
    ch.appendLine('========================================================================')
    ch.appendLine(`Target Project: ${report.projectPath}`)
    ch.appendLine(`Scanned At:     ${report.scannedAt}`)
    ch.appendLine(`Matrix:         v${report.matrix.matrixVersion} (updated ${report.matrix.matrixUpdated}), covers ${report.matrix.agpRange || 'no AGP range'}`)
    ch.appendLine('------------------------------------------------------------------------')

    ch.appendLine('\n[1. Runtime Environment]')
    ch.appendLine(`  - Java Runtime (JDK): ${report.environment.javaVersion ? `JDK ${report.environment.javaVersion}` : 'Not detected'}`)
    ch.appendLine(`  - CocoaPods:          ${report.environment.cocoapodsVersion || (report.environment.isWindows ? 'Skipped (Windows)' : 'Not Found')}`)
    for (const note of report.environment.notes) {
      ch.appendLine(`    * ${note}`)
    }

    ch.appendLine('\n[2. Android Build Stack]')
    ch.appendLine(`  - Gradle Wrapper:  ${report.gradle.gradleVersion || 'Not detected'}`)
    ch.appendLine(`    Location:        ${report.gradle.wrapperPath || 'N/A'}`)
    ch.appendLine(`  - AGP Version:     ${report.gradle.agpVersion || 'Not detected'}`)
    ch.appendLine(`  - Kotlin Version:  ${report.gradle.kotlinVersion || 'Not detected'}`)
    ch.appendLine(`  - Build Script:    ${report.gradle.buildGradlePath || 'N/A'} (DSL: ${report.gradle.isKotlinDsl ? 'Kotlin' : 'Groovy'})`)
    if (report.gradle.versionCatalogPath) {
      ch.appendLine(`  - Version Catalog: ${report.gradle.versionCatalogPath}`)
    }

    ch.appendLine('\n[3. iOS Build Stack]')
    ch.appendLine(`  - Podfile:         ${report.podfile.exists ? 'Present' : 'Not found'}`)
    ch.appendLine(`  - Min iOS Target:  ${report.podfile.deploymentTarget || 'Not specified'}${report.podfile.targetSource ? ` (from ${report.podfile.targetSource})` : ''}`)
    ch.appendLine(`  - Podfile Path:    ${report.podfile.podfilePath || 'N/A'}`)

    ch.appendLine('\n[4. Diagnostics & Recommendations]')
    if (report.issues.length === 0) {
      ch.appendLine('  No issues found in what could be read.')
    } else {
      for (const issue of report.issues) {
        const icon = issue.type === 'error' ? '❌ [ERROR]' : issue.type === 'warning' ? '⚠️ [WARNING]' : 'ℹ️ [INFO]'
        ch.appendLine(`  ${icon} [${issue.code}] ${issue.message}`)
        if (issue.filePath) {
          ch.appendLine(`     File: ${issue.filePath}`)
        }
        if (issue.migrationUrl) {
          ch.appendLine(`     Migration Guide: ${issue.migrationUrl}`)
        }
        if (issue.suggestedFix) {
          ch.appendLine(`     Quick Fix Available: "${issue.suggestedFix.description}" -> "${issue.suggestedFix.newText}"`)
        }
        ch.appendLine('')
      }
    }

    if (report.unknowns.length > 0) {
      ch.appendLine('\n[5. Could Not Be Checked]')
      for (const unknown of report.unknowns) {
        ch.appendLine(`  ? ${unknown.label}: ${unknown.reason}`)
      }
      ch.appendLine('  These fields are unknown, not healthy.')
    }

    if (report.isHealthy) {
      ch.appendLine('\n  ✅ Every checkable field is compatible and up to date.')
    }

    const rec = CompatibilityEngine.getMatrix().android.recommended
    const iosRec = CompatibilityEngine.getMatrix().ios.recommended
    ch.appendLine('------------------------------------------------------------------------')
    ch.appendLine(`Matrix baseline: AGP ${rec.agp} | Gradle ${rec.gradle} | JDK ${rec.java} | Kotlin ${rec.kotlin} | iOS ${iosRec.minDeploymentTarget}+`)
    ch.appendLine('========================================================================\n')
  }

  private static debounce(fn: (...args: any[]) => void, delayMs: number) {
    let timer: NodeJS.Timeout | null = null
    return (...args: any[]) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => fn(...args), delayMs)
    }
  }
}
