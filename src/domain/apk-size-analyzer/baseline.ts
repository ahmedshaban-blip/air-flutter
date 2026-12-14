import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import type { ApkAnalysisReport } from './index'

/**
 * Remembers the last report per project and per package name, so the next
 * analysis can say what grew. Kept outside the project so nothing lands in his
 * repository or in git.
 */
export class ApkSizeBaselineStore {
  private static memory: Record<string, ApkAnalysisReport> = {}

  public static filePath(): string {
    return path.join(os.homedir(), '.air-flutter', 'apk-baselines.json')
  }

  public static key(projectPath: string, fileName: string): string {
    return `${path.resolve(projectPath)}::${fileName}`
  }

  public static load(): Record<string, ApkAnalysisReport> {
    if (Object.keys(ApkSizeBaselineStore.memory).length) return ApkSizeBaselineStore.memory
    try {
      const raw = fs.readFileSync(ApkSizeBaselineStore.filePath(), 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') ApkSizeBaselineStore.memory = parsed
    } catch {
      // No baseline yet, or an unreadable one: start clean rather than fail.
    }
    return ApkSizeBaselineStore.memory
  }

  public static get(projectPath: string, fileName: string): ApkAnalysisReport | undefined {
    return ApkSizeBaselineStore.load()[ApkSizeBaselineStore.key(projectPath, fileName)]
  }

  public static put(projectPath: string, report: ApkAnalysisReport): void {
    const store = ApkSizeBaselineStore.load()
    store[ApkSizeBaselineStore.key(projectPath, report.fileName)] = report
    try {
      const file = ApkSizeBaselineStore.filePath()
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(store), 'utf8')
    } catch {
      // Keep the in-memory copy; a failed write must not break the analysis.
    }
  }
}
