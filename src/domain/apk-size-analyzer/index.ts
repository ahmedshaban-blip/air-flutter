import * as fs from 'fs';
import * as path from 'path';
import AdmZip from 'adm-zip';

export type FileCategory = 'native_lib' | 'dex_code' | 'assets' | 'resources' | 'other';

/** An APK is a flat archive; an AAB is a set of module directories. */
export type BundleLayout = 'apk' | 'aab';

export interface ApkFileEntry {
  path: string;
  size: number;
  compressedSize: number;
  category: FileCategory;
  abi?: string;
}

export interface CategorySummary {
  category: FileCategory;
  label: string;
  size: number;
  percentage: number;
}

export interface AbiSummary {
  abi: string;
  size: number;
  percentage: number;
}

export interface ApkAnalysisReport {
  filePath: string;
  fileName: string;
  layout: BundleLayout;
  fileSizeBytes: number;
  totalUncompressedBytes: number;
  categories: CategorySummary[];
  abis: AbiSummary[];
  topFiles: ApkFileEntry[];
  analyzedAt: string;
}

interface ZipEntryLike {
  entryName: string;
  isDirectory: boolean;
  header: { size?: number; compressedSize?: number };
}

const MODULE_ROOTS = new Set(['base']);
const MODULE_DIRECTORIES = new Set(['dex', 'lib', 'assets', 'res', 'manifest', 'root', 'java', 'kotlin', 'kotlin-tooling-metadata']);

/**
 * Where the analysis pauses so the extension host can service other work.
 * Zip directory parsing itself is synchronous, but the per-entry pass over a
 * large package is what used to freeze the host.
 */
export const ANALYSIS_CHUNK_SIZE = 250;

/**
 * Hand control back to the host. A timer, not setImmediate: the timers phase is
 * where the editor's own work (and any interval the caller set up to watch
 * progress) gets a turn, so the panel can paint between chunks.
 */
function nextTick(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

export class ApkSizeAnalyzerService {
  public static readonly CATEGORY_LABELS: Record<FileCategory, string> = {
    native_lib: 'Native C/C++ Libraries (lib/)',
    assets: 'Flutter Assets & Fonts (assets/)',
    dex_code: 'Compiled DEX Code (classes*.dex)',
    resources: 'Android Resources & Manifest',
    other: 'Other / Metadata'
  };

  /**
   * Split a bundle path into its module prefix and the path inside the module.
   *
   * An AAB keeps every module under its own directory (`base/dex/classes.dex`,
   * `base/lib/arm64-v8a/libapp.so`, `feature-login/assets/...`), so the same
   * category rules only apply once the module prefix is removed. Without this,
   * every entry in a bundle fell through to "Other".
   */
  public static splitBundlePath(entryPath: string): { module: string; inner: string } {
    const normalized = entryPath.replace(/\\/g, '/').replace(/^\.\//, '');
    const segments = normalized.split('/');
    if (segments.length < 2) return { module: '', inner: normalized };
    const [first, second] = segments;
    const isModule = MODULE_ROOTS.has(first) || (segments.length > 2 && MODULE_DIRECTORIES.has(second));
    if (!isModule) return { module: '', inner: normalized };
    return { module: first, inner: segments.slice(1).join('/') };
  }

  public static categorizeEntry(entryPath: string): { category: FileCategory; abi?: string } {
    const { inner } = ApkSizeAnalyzerService.splitBundlePath(entryPath);
    const normalized = inner;

    if (normalized.startsWith('lib/')) {
      const parts = normalized.split('/');
      const abi = parts.length > 1 ? parts[1] : undefined;
      return { category: 'native_lib', abi };
    }
    if (/classes\d*\.dex$/i.test(normalized) || /^dex\/.+\.dex$/i.test(normalized)) {
      return { category: 'dex_code' };
    }
    if (normalized.startsWith('assets/')) {
      return { category: 'assets' };
    }
    if (
      normalized.startsWith('res/') ||
      normalized.startsWith('root/') ||
      normalized.startsWith('manifest/') ||
      normalized === 'resources.arsc' ||
      normalized === 'resources.pb' ||
      normalized === 'AndroidManifest.xml'
    ) {
      return { category: 'resources' };
    }
    return { category: 'other' };
  }

  public static detectLayout(entryNames: string[]): BundleLayout {
    return entryNames.some(name => name.startsWith('base/') || name === 'BundleConfig.pb' || name.startsWith('BUNDLE-METADATA/'))
      ? 'aab'
      : 'apk';
  }

  private static buildReport(
    apkPath: string,
    fileSizeBytes: number,
    layout: BundleLayout,
    entries: ZipEntryLike[]
  ): ApkAnalysisReport {
    let totalUncompressed = 0;
    const categoryTotals: Record<FileCategory, number> = {
      native_lib: 0,
      assets: 0,
      dex_code: 0,
      resources: 0,
      other: 0
    };
    const abiTotals: Record<string, number> = {};
    const fileEntries: ApkFileEntry[] = [];

    for (const entry of entries) {
      if (entry.isDirectory) continue;

      const size = entry.header.size || 0;
      const compressedSize = entry.header.compressedSize || 0;
      totalUncompressed += size;

      const { category, abi } = ApkSizeAnalyzerService.categorizeEntry(entry.entryName);
      categoryTotals[category] += size;

      if (abi) {
        abiTotals[abi] = (abiTotals[abi] || 0) + size;
      }

      fileEntries.push({
        path: entry.entryName,
        size,
        compressedSize,
        category,
        abi
      });
    }

    fileEntries.sort((a, b) => b.size - a.size);

    const safeTotal = totalUncompressed || 1;
    const categories: CategorySummary[] = (Object.keys(categoryTotals) as FileCategory[])
      .map(cat => ({
        category: cat,
        label: ApkSizeAnalyzerService.CATEGORY_LABELS[cat],
        size: categoryTotals[cat],
        percentage: Number(((categoryTotals[cat] / safeTotal) * 100).toFixed(1))
      }))
      .sort((a, b) => b.size - a.size);

    const abis: AbiSummary[] = Object.keys(abiTotals)
      .map(abi => ({
        abi,
        size: abiTotals[abi],
        percentage: Number(((abiTotals[abi] / safeTotal) * 100).toFixed(1))
      }))
      .sort((a, b) => b.size - a.size);

    return {
      filePath: apkPath,
      fileName: path.basename(apkPath),
      layout,
      fileSizeBytes,
      totalUncompressedBytes: totalUncompressed,
      categories,
      abis,
      topFiles: fileEntries.slice(0, 25),
      analyzedAt: new Date().toISOString()
    };
  }

  /**
   * Analyse without holding the extension host: the entry pass runs in chunks
   * with a yield between them, and reports progress as it goes.
   */
  public async analyzeApkFileAsync(
    apkPath: string,
    options: { chunkSize?: number; onProgress?: (done: number, total: number) => void } = {}
  ): Promise<ApkAnalysisReport> {
    if (!fs.existsSync(apkPath)) {
      throw new Error(`File not found: ${apkPath}`);
    }

    // Let the host run once before the synchronous zip parse, so the caller sees
    // its "loading" state before any work starts.
    await nextTick();

    const stat = fs.statSync(apkPath);
    const zip = new AdmZip(apkPath);
    const entries = zip.getEntries();
    const layout = ApkSizeAnalyzerService.detectLayout(entries.map(entry => entry.entryName));

    const chunkSize = Math.max(1, options.chunkSize ?? ANALYSIS_CHUNK_SIZE);
    const ordered: ZipEntryLike[] = [];
    for (let index = 0; index < entries.length; index += chunkSize) {
      const slice = entries.slice(index, index + chunkSize);
      for (const entry of slice) ordered.push(entry);
      options.onProgress?.(Math.min(index + chunkSize, entries.length), entries.length);
      await nextTick();
    }

    return ApkSizeAnalyzerService.buildReport(apkPath, stat.size, layout, ordered);
  }

  /** Synchronous analysis, kept for callers and tests that do not await. */
  public analyzeApkFile(apkPath: string): ApkAnalysisReport {
    if (!fs.existsSync(apkPath)) {
      throw new Error(`File not found: ${apkPath}`);
    }
    const stat = fs.statSync(apkPath);
    const zip = new AdmZip(apkPath);
    const entries = zip.getEntries();
    const layout = ApkSizeAnalyzerService.detectLayout(entries.map(entry => entry.entryName));
    return ApkSizeAnalyzerService.buildReport(apkPath, stat.size, layout, entries);
  }

  public static findDefaultApks(projectPath: string): string[] {
    const discovered = new Set<string>();

    const scanOutputsDir = (outputsDir: string) => {
      const standardCandidates = [
        path.join(outputsDir, 'flutter-apk', 'app-release.apk'),
        path.join(outputsDir, 'flutter-apk', 'app-debug.apk'),
        path.join(outputsDir, 'apk', 'release', 'app-release.apk'),
        path.join(outputsDir, 'apk', 'debug', 'app-debug.apk'),
        path.join(outputsDir, 'bundle', 'release', 'app-release.aab')
      ];
      for (const c of standardCandidates) {
        if (fs.existsSync(c)) {
          discovered.add(c);
        }
      }

      if (fs.existsSync(outputsDir)) {
        const scanDir = (dir: string, depth = 0) => {
          if (depth > 4) return;
          try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
              const fullPath = path.join(dir, entry.name);
              if (entry.isDirectory()) {
                scanDir(fullPath, depth + 1);
              } else if (entry.isFile() && (entry.name.endsWith('.apk') || entry.name.endsWith('.aab'))) {
                discovered.add(fullPath);
              }
            }
          } catch {
            // ignore directory reading errors
          }
        };
        scanDir(outputsDir);
      }
    };

    const directOutputs = path.join(projectPath, 'build', 'app', 'outputs');
    if (fs.existsSync(directOutputs)) {
      scanOutputsDir(directOutputs);
    }

    // Search nested directories (e.g. monorepo / subproject structures) for build/app/outputs
    if (fs.existsSync(projectPath)) {
      const searchNestedOutputs = (dir: string, depth = 0) => {
        if (depth > 3) return;
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            if (['.git', 'node_modules', '.dart_tool', '.vscode', 'ios', 'windows', 'linux', 'macos', 'web'].includes(entry.name)) {
              continue;
            }
            const fullPath = path.join(dir, entry.name);
            const candidate = path.join(fullPath, 'build', 'app', 'outputs');
            if (fs.existsSync(candidate)) {
              scanOutputsDir(candidate);
            } else {
              searchNestedOutputs(fullPath, depth + 1);
            }
          }
        } catch {
          // ignore directory traversal errors
        }
      };
      searchNestedOutputs(projectPath);
    }

    return Array.from(discovered).sort((a, b) => {
      try {
        return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs;
      } catch {
        return 0;
      }
    });
  }
}
