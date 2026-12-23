import * as vscode from 'vscode'
import { SuggestedFix } from '../models/types'

export class CompatibilityCodeActionProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix]

  private fixes: SuggestedFix[] = []

  public updateFixes(fixes: SuggestedFix[]): void {
    this.fixes = fixes
  }

  public clear(): void {
    this.fixes = []
  }

  public provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = []
    const docPath = document.uri.fsPath.replace(/\\/g, '/').toLowerCase()

    for (const diagnostic of context.diagnostics) {
      if (diagnostic.source !== 'Air Flutter Compatibility') {
        continue
      }

      // Find matching fix
      const matchingFix = this.fixes.find(fix => {
        const fixPath = fix.filePath.replace(/\\/g, '/').toLowerCase()
        if (fixPath !== docPath) return false

        const fixRange = new vscode.Range(
          fix.range.startLine,
          fix.range.startChar,
          fix.range.endLine,
          fix.range.endChar
        )
        return fixRange.intersection(diagnostic.range) !== undefined ||
               fixRange.contains(range.start) ||
               diagnostic.range.isEqual(fixRange)
      })

      if (matchingFix) {
        const action = new vscode.CodeAction(
          `Air Flutter: ${matchingFix.description}`,
          vscode.CodeActionKind.QuickFix
        )
        const edit = new vscode.WorkspaceEdit()

        // A fix that spans several files (AGP and Gradle together) is applied
        // as one edit, so the quick fix cannot leave half a stack behind.
        const fixEdits = matchingFix.edits && matchingFix.edits.length > 0
          ? matchingFix.edits
          : [{
              filePath: matchingFix.filePath,
              range: matchingFix.range,
              newText: matchingFix.newText
            }]

        for (const fixEdit of fixEdits) {
          const targetRange = new vscode.Range(
            fixEdit.range.startLine,
            fixEdit.range.startChar,
            fixEdit.range.endLine,
            fixEdit.range.endChar
          )
          edit.replace(vscode.Uri.file(fixEdit.filePath), targetRange, fixEdit.newText)
        }
        action.edit = edit
        action.isPreferred = true
        action.diagnostics = [diagnostic]
        actions.push(action)
      }
    }

    return actions
  }
}

