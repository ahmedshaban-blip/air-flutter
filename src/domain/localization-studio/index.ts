import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { backupBeforeWriteSync } from '../../infra/fs-backup';

export interface ArbKeyEntry {
  key: string;
  translations: Record<string, string>;
  metadata?: Record<string, any>;
  missingInLocales: string[];
}

export interface LocalizationMatrix {
  projectRoot: string;
  arbDir: string;
  templateArbFile: string;
  templateLocale: string;
  locales: string[];
  entries: ArbKeyEntry[];
  totalKeys: number;
  totalMissing: number;
  hasL10nYaml: boolean;
  /** Files that could not be read or parsed, and why. Never dropped silently. */
  warnings: string[];
}

export interface SaveKeyResult {
  ok: boolean;
  message: string;
  /** Locales whose value was blank, so nothing was written for them. */
  skippedLocales?: string[];
  /** ARB files that could not be parsed and were therefore left untouched. */
  unreadableFiles?: string[];
}

/** A translation counts as missing when it is absent or blank. */
export function isMissingTranslation(value: unknown): boolean {
  return value === undefined || value === null || String(value).trim() === '';
}

export class LocalizationStudioService {
  public getArbDir(projectRoot: string): {
    arbDir: string;
    templateArbFile: string;
    hasL10nYaml: boolean;
    warnings: string[];
  } {
    const l10nYamlPath = path.join(projectRoot, 'l10n.yaml');
    let arbDir = path.join(projectRoot, 'lib', 'l10n');
    let templateArbFile = 'app_en.arb';
    let hasL10nYaml = false;
    const warnings: string[] = [];

    if (fs.existsSync(l10nYamlPath)) {
      hasL10nYaml = true;
      try {
        const content = fs.readFileSync(l10nYamlPath, 'utf8');
        const settings = this.parseL10nYaml(content);
        if (settings.arbDir) {
          arbDir = path.isAbsolute(settings.arbDir) ? settings.arbDir : path.join(projectRoot, settings.arbDir);
        }
        if (settings.templateArbFile) {
          templateArbFile = settings.templateArbFile;
        }
        warnings.push(...settings.warnings);
      } catch (err: any) {
        warnings.push(`l10n.yaml could not be read (${err?.message || err}); using the default lib/l10n.`);
      }
    } else {
      // Fallback search
      const fallbackL10n = path.join(projectRoot, 'lib', 'l10n');
      const assetsL10n = path.join(projectRoot, 'assets', 'l10n');
      if (fs.existsSync(fallbackL10n)) {
        arbDir = fallbackL10n;
      } else if (fs.existsSync(assetsL10n)) {
        arbDir = assetsL10n;
      }
    }

    return { arbDir, templateArbFile, hasL10nYaml, warnings };
  }

  /**
   * Read `l10n.yaml` as YAML.
   *
   * The previous version matched `arb-dir:` anywhere in the text, so a
   * commented-out line, a nested key or a mention inside another value all
   * silently redirected the whole studio to the wrong directory.
   */
  public parseL10nYaml(content: string): {
    arbDir?: string;
    templateArbFile?: string;
    warnings: string[];
  } {
    const warnings: string[] = [];
    const result: { arbDir?: string; templateArbFile?: string; warnings: string[] } = { warnings };

    let parsed: unknown;
    try {
      parsed = yaml.load(content);
    } catch (err: any) {
      warnings.push(`l10n.yaml is not valid YAML (${err?.message || err}); falling back to line-by-line keys.`);
      return { ...this.parseL10nYamlFallback(content), warnings };
    }

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const arbDir = record['arb-dir'];
      const template = record['template-arb-file'];
      if (typeof arbDir === 'string' && arbDir.trim()) result.arbDir = arbDir.trim();
      if (typeof template === 'string' && template.trim()) result.templateArbFile = template.trim();
      if (arbDir !== undefined && typeof arbDir !== 'string') {
        warnings.push('l10n.yaml has an arb-dir that is not a path; using the default lib/l10n.');
      }
      return result;
    }

    return { ...this.parseL10nYamlFallback(content), warnings };
  }

  /** Anchored, comment-aware fallback for a file that is not valid YAML. */
  private parseL10nYamlFallback(content: string): { arbDir?: string; templateArbFile?: string } {
    const result: { arbDir?: string; templateArbFile?: string } = {};
    const readKey = (key: string): string | undefined => {
      const match = new RegExp(`^${key}:[ \\t]*("[^"]*"|'[^']*'|[^#\\r\\n]*)[ \\t]*(?:#.*)?$`, 'm').exec(content);
      if (!match || !match[1]) return undefined;
      const value = match[1].trim().replace(/^(['"])(.*)\1$/, '$2').trim();
      // A value that still looks like an opening collection is the reason the
      // YAML failed to parse; do not turn it into a path.
      if (!value || /^[[{]/.test(value)) return undefined;
      return value;
    };
    const arbDir = readKey('arb-dir');
    const template = readKey('template-arb-file');
    if (arbDir) result.arbDir = arbDir;
    if (template) result.templateArbFile = template;
    return result;
  }

  public getMatrix(projectRoot: string): LocalizationMatrix {
    const { arbDir, templateArbFile, hasL10nYaml, warnings } = this.getArbDir(projectRoot);

    if (!fs.existsSync(arbDir)) {
      return {
        projectRoot,
        arbDir,
        templateArbFile,
        templateLocale: 'en',
        locales: [],
        entries: [],
        totalKeys: 0,
        totalMissing: 0,
        hasL10nYaml,
        warnings
      };
    }

    const files = fs.readdirSync(arbDir).filter(f => f.endsWith('.arb'));
    const localesMap: Record<string, { filePath: string; data: Record<string, any> }> = {};

    for (const file of files) {
      const filePath = path.join(arbDir, file);
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          warnings.push(`${file} does not contain a JSON object, so it was left out of the matrix.`);
          continue;
        }
        let localeCode = parsed['@@locale'];
        if (!localeCode) {
          const m = file.match(/_([a-zA-Z0-9_-]+)\.arb$/);
          localeCode = m ? m[1] : file.replace('.arb', '');
        }
        localesMap[localeCode] = { filePath, data: parsed };
      } catch (err: any) {
        warnings.push(`${file} could not be parsed as JSON (${err?.message || err}), so it was left out of the matrix.`);
      }
    }

    const locales = Object.keys(localesMap).sort();
    const allKeysSet = new Set<string>();

    for (const locale of locales) {
      const d = localesMap[locale].data;
      for (const k of Object.keys(d)) {
        if (!k.startsWith('@') && !k.startsWith('@@')) {
          allKeysSet.add(k);
        }
      }
    }

    const templateLocale = locales.find(l => templateArbFile.includes(`_${l}.arb`)) || locales[0] || 'en';

    const entries: ArbKeyEntry[] = [];
    let totalMissing = 0;

    for (const key of Array.from(allKeysSet).sort()) {
      const translations: Record<string, string> = {};
      const missingInLocales: string[] = [];
      let metadata: any = undefined;

      for (const locale of locales) {
        const d = localesMap[locale].data;
        if (!isMissingTranslation(d[key])) {
          translations[locale] = String(d[key]);
        } else {
          missingInLocales.push(locale);
          totalMissing++;
        }
        if (!metadata && d[`@${key}`]) {
          metadata = d[`@${key}`];
        }
      }

      entries.push({
        key,
        translations,
        metadata,
        missingInLocales
      });
    }

    return {
      projectRoot,
      arbDir,
      templateArbFile,
      templateLocale,
      locales,
      entries,
      totalKeys: entries.length,
      totalMissing,
      hasL10nYaml,
      warnings
    };
  }

  /**
   * Save one key across the ARB files that actually have a value for it.
   *
   * A blank value used to be written as `""`, which the matrix then counted as
   * translated: the key disappeared from the missing list while the app still
   * had no translation. Blank values are now skipped and reported.
   */
  public saveKey(
    projectRoot: string,
    key: string,
    translations: Record<string, string>,
    metadataDescription?: string
  ): SaveKeyResult {
    const { arbDir, templateArbFile, warnings } = this.getArbDir(projectRoot);
    if (!fs.existsSync(arbDir)) {
      return { ok: false, message: 'ARB directory does not exist' };
    }

    const trimmedKey = String(key ?? '').trim();
    if (!trimmedKey) {
      return { ok: false, message: 'A key identifier is required.' };
    }

    const provided: Record<string, string> = {};
    const blankLocales: string[] = [];
    for (const [locale, value] of Object.entries(translations || {})) {
      const text = String(value ?? '');
      if (text.trim() === '') {
        blankLocales.push(locale);
      } else {
        provided[locale] = text;
      }
    }

    if (Object.keys(provided).length === 0) {
      return {
        ok: false,
        message: `No translation was provided for "${trimmedKey}", so nothing was written.`,
        skippedLocales: blankLocales
      };
    }

    const unreadableFiles: string[] = [];
    const writtenLocales: string[] = [];
    let skippedLocales: string[] = [];

    try {
      const files = fs.readdirSync(arbDir).filter(f => f.endsWith('.arb'));
      const parsedFiles: { file: string; filePath: string; localeCode: string; data: Record<string, any> }[] = [];

      for (const file of files) {
        const filePath = path.join(arbDir, file);
        let raw = '{}';
        try {
          raw = fs.readFileSync(filePath, 'utf8');
        } catch (err: any) {
          unreadableFiles.push(`${file} (${err?.message || err})`);
          continue;
        }
        let data: Record<string, any>;
        try {
          data = JSON.parse(raw);
        } catch (err: any) {
          unreadableFiles.push(`${file} (${err?.message || err})`);
          continue;
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          unreadableFiles.push(`${file} (not a JSON object)`);
          continue;
        }
        let localeCode = data['@@locale'];
        if (!localeCode) {
          const m = file.match(/_([a-zA-Z0-9_-]+)\.arb$/);
          localeCode = m ? m[1] : file.replace('.arb', '');
        }
        parsedFiles.push({ file, filePath, localeCode, data });
      }

      for (const entry of parsedFiles) {
        if (provided[entry.localeCode] === undefined) continue;
        entry.data[trimmedKey] = provided[entry.localeCode];
        writtenLocales.push(entry.localeCode);
      }

      // A locale with no value in this save is reported whether the caller sent
      // a blank string or left it out entirely.
      skippedLocales = parsedFiles.filter(entry => provided[entry.localeCode] === undefined).map(entry => entry.localeCode);

      const templateEntry = parsedFiles.find(entry => templateArbFile.includes(`_${entry.localeCode}.arb`));
      if (metadataDescription && metadataDescription.trim() && templateEntry) {
        templateEntry.data[`@${trimmedKey}`] = { description: metadataDescription.trim() };
      }

      for (const entry of parsedFiles) {
        if (provided[entry.localeCode] === undefined && !(metadataDescription && entry === templateEntry)) continue;
        backupBeforeWriteSync(entry.filePath);
        fs.writeFileSync(entry.filePath, JSON.stringify(entry.data, null, 2), 'utf8');
      }
    } catch (err: any) {
      return { ok: false, message: err.message, skippedLocales, unreadableFiles };
    }

    const notes: string[] = [];
    if (skippedLocales.length > 0) {
      notes.push(`left blank (not written): ${skippedLocales.join(', ')}`);
    }
    if (unreadableFiles.length > 0) {
      notes.push(`could not parse: ${unreadableFiles.join(', ')}`);
    }
    if (warnings.length > 0) {
      notes.push(...warnings);
    }

    const base = `Saved "${trimmedKey}" for ${writtenLocales.join(', ') || 'no locale'}.`;
    return {
      ok: writtenLocales.length > 0 || notes.length === 0,
      message: notes.length ? `${base} ${notes.join('; ')}.` : base,
      skippedLocales,
      unreadableFiles
    };
  }

  public initWorkspace(projectRoot: string): { ok: boolean; message: string } {
    try {
      const l10nYamlPath = path.join(projectRoot, 'l10n.yaml');
      if (!fs.existsSync(l10nYamlPath)) {
        fs.writeFileSync(
          l10nYamlPath,
          'arb-dir: lib/l10n\ntemplate-arb-file: app_en.arb\noutput-localization-file: app_localizations.dart\n',
          'utf8'
        );
      }

      const arbDir = path.join(projectRoot, 'lib', 'l10n');
      if (!fs.existsSync(arbDir)) {
        fs.mkdirSync(arbDir, { recursive: true });
      }

      const enPath = path.join(arbDir, 'app_en.arb');
      if (!fs.existsSync(enPath)) {
        const enData = {
          '@@locale': 'en',
          appTitle: 'Air Flutter App',
          '@appTitle': {
            description: 'The title of the application'
          },
          welcomeMessage: 'Welcome to Flutter!',
          '@welcomeMessage': {
            description: 'Greeting displayed on home screen'
          }
        };
        fs.writeFileSync(enPath, JSON.stringify(enData, null, 2), 'utf8');
      }

      const arPath = path.join(arbDir, 'app_ar.arb');
      if (!fs.existsSync(arPath)) {
        const arData = {
          '@@locale': 'ar',
          appTitle: 'تطبيق فلاتر',
          welcomeMessage: 'مرحباً بك في فلاتر!'
        };
        fs.writeFileSync(arPath, JSON.stringify(arData, null, 2), 'utf8');
      }

      return {
        ok: true,
        message: 'Initialized l10n.yaml and default app_en.arb / app_ar.arb files.'
      };
    } catch (err: any) {
      return { ok: false, message: err.message };
    }
  }

  public generateAiPrompt(projectRoot: string, targetLocale: string): string {
    const matrix = this.getMatrix(projectRoot);
    let missingEntries = matrix.entries.filter(e => e.missingInLocales.includes(targetLocale));
    if (missingEntries.length === 0 && !matrix.locales.includes(targetLocale)) {
      missingEntries = matrix.entries;
    }

    if (missingEntries.length === 0) {
      return `No missing keys found for locale "${targetLocale}". Everything is up to date!`;
    }

    const payloadToTranslate: Record<string, string> = {};
    for (const item of missingEntries) {
      const sourceVal = item.translations[matrix.templateLocale] || Object.values(item.translations)[0] || '';
      payloadToTranslate[item.key] = sourceVal;
    }

    return [
      `You are a professional Flutter localization translator.`,
      `Translate the following JSON key-value pairs into target locale: "${targetLocale}".`,
      `Preserve any Flutter ICU format tokens (like {count}, {name}, etc.). Return only valid JSON:`,
      '```json',
      JSON.stringify(payloadToTranslate, null, 2),
      '```'
    ].join('\n');
  }
}
