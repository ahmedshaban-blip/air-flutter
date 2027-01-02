import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { backupBeforeWrite } from '../../infra/fs-backup';

/**
 * App Identity Studio — read and rewrite the two identities every Flutter app
 * carries across platforms:
 *
 *   - the **application id** (Android applicationId / iOS & macOS bundle
 *     identifier / Linux APPLICATION_ID),
 *   - the **display name** (Android label / iOS CFBundleDisplayName / Windows
 *     window title & ProductName / Linux gtk window title / Web manifest name).
 *
 * Everything here is pure filesystem work so it can be exercised in Node under
 * a temporary project tree. The extension host owns the calls; the webview
 * never touches disk.
 */

export type IdentityPlatform = 'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'web';

export const IDENTITY_PLATFORMS: IdentityPlatform[] = ['android', 'ios', 'macos', 'windows', 'linux', 'web'];

/** A single file the studio intends to change, shown to the user before apply. */
export interface PlannedEdit {
  platform: IdentityPlatform;
  /** Path relative to the project root, using forward slashes. */
  relativePath: string;
  /** What kind of change this is, for grouping in the UI. */
  kind: 'appId' | 'displayName';
  /** The value currently on disk ('' when the key is absent). */
  before: string;
  /** The value that will be written. */
  after: string;
  /** True when before === after; kept so the UI can show "unchanged". */
  noop: boolean;
  /** Android only: the string resource the display name lives in, when the label is a @string reference. */
  resource?: string;
}

export interface PlatformIdentity {
  platform: IdentityPlatform;
  /** True when the platform directory exists in the project. */
  available: boolean;
  /** The primary files the platform keeps its identity in, relative to root. */
  files: string[];
  /** Current application id / bundle identifier, when the platform stores one. */
  currentAppId?: string;
  /** Android only: the AGP `namespace` (the source package), when present. */
  currentNamespace?: string;
  /** Current display name, when the platform stores one. */
  currentDisplayName?: string;
  /** Notes about the platform (e.g. web has no real bundle id). */
  notes?: string;
}

export interface IdentitySnapshot {
  projectPath: string;
  appName: string;
  platforms: PlatformIdentity[];
  /** Every app id discovered, de-duplicated. */
  appIds: string[];
  /** Every display name discovered, de-duplicated. */
  displayNames: string[];
  warnings: string[];
}

export interface ApplyIdentityRequest {
  projectPath: string;
  platforms: IdentityPlatform[];
  /** When set, every selected platform's app id is rewritten to this value. */
  appId?: string;
  /** When set, every selected platform's display name is rewritten to this. */
  displayName?: string;
  /** Android only: also rename Kotlin/Java source package folders. */
  renameAndroidSource?: boolean;
}

export interface ApplyIdentityResult {
  applied: PlannedEdit[];
  skipped: PlannedEdit[];
  renamedPaths: string[];
  backups: string[];
  warnings: string[];
  errors: string[];
}

/**
 * What an Android source relocation had to leave behind.
 *
 * Flutter generates `GeneratedPluginRegistrant.java` itself and the copy on
 * disk names every plugin the last `flutter pub get` saw, dev-only ones
 * included. Relocating it into the new package keeps those references in the
 * release build, so the file is removed instead and regenerated.
 */
export interface AndroidSourceRenameReport {
  /** Generated files removed instead of moved, relative to android/app/src/main. */
  removedGenerated: string[];
  /** Backups of those files, kept outside the project tree. */
  backups: string[];
}

/** Reserved Android package segments that are not valid Java identifiers. */
const ANDROID_RESERVED_WORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char',
  'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum',
  'extends', 'final', 'finally', 'float', 'for', 'goto', 'if', 'implements',
  'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package',
  'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp',
  'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient',
  'try', 'void', 'volatile', 'while'
]);

function readFileQuietly(full: string): string | undefined {
  try {
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : undefined;
  } catch {
    return undefined;
  }
}

export class AppIdentityStudio {
  // --- project + platform discovery ---------------------------------------

  public static isFlutterProject(projectPath: string): boolean {
    return Boolean(projectPath) && fs.existsSync(path.join(projectPath, 'pubspec.yaml'));
  }

  /** Best-effort app name from pubspec (`name:`), falling back to the folder. */
  public static readAppName(projectPath: string): string {
    try {
      const pubspec = fs.readFileSync(path.join(projectPath, 'pubspec.yaml'), 'utf8');
      const match = pubspec.match(/^name:\s*([\w-]+)/m);
      if (match && match[1]) return match[1];
    } catch {
      /* fall through */
    }
    return path.basename(projectPath || '');
  }

  /**
   * Detects which platforms exist for a project by checking for their runner
   * directories. This is the single source of truth the UI uses to gate rows.
   */
  public static getAvailablePlatforms(projectPath: string): Record<IdentityPlatform, boolean> {
    const has = (rel: string) => fs.existsSync(path.join(projectPath, rel));
    return {
      android: has('android/app/src/main') || has('android/app'),
      ios: has('ios/Runner'),
      macos: has('macos/Runner'),
      windows: has('windows/runner'),
      linux: has('linux/runner') || has('linux/CMakeLists.txt'),
      web: has('web')
    };
  }

  /** Reads the identities of every available platform for the snapshot. */
  public static read(projectPath: string): IdentitySnapshot {
    const warnings: string[] = [];
    const available = AppIdentityStudio.getAvailablePlatforms(projectPath);
    const platforms: PlatformIdentity[] = [];
    const appIds = new Set<string>();
    const displayNames = new Set<string>();

    for (const platform of IDENTITY_PLATFORMS) {
      if (!available[platform]) {
        platforms.push({ platform, available: false, files: AppIdentityStudio.platformFiles(platform) });
        continue;
      }
      const identity = AppIdentityStudio.readPlatform(projectPath, platform, warnings);
      platforms.push(identity);
      if (identity.currentAppId) appIds.add(identity.currentAppId);
      if (platform === 'android') {
        // A flavors project ships more than one id; list them all so the user
        // can see what a rename would touch instead of only the default.
        const gradlePath = AppIdentityStudio.androidGradlePath(projectPath);
        const gradle = gradlePath ? (readFileQuietly(gradlePath) || '') : '';
        for (const id of AppIdentityStudio.extractApplicationIdOccurrences(gradle)) {
          if (!id.startsWith('.')) appIds.add(id);
        }
      }
      if (identity.currentDisplayName) displayNames.add(identity.currentDisplayName);
    }

    return {
      projectPath,
      appName: AppIdentityStudio.readAppName(projectPath),
      platforms,
      appIds: Array.from(appIds),
      displayNames: Array.from(displayNames),
      warnings
    };
  }

  /** The files a platform keeps its identity in, relative to the project root. */
  public static platformFiles(platform: IdentityPlatform): string[] {
    switch (platform) {
      case 'android':
        return ['android/app/build.gradle', 'android/app/build.gradle.kts', 'android/app/src/main/AndroidManifest.xml'];
      case 'ios':
        return ['ios/Runner.xcodeproj/project.pbxproj', 'ios/Runner/Info.plist'];
      case 'macos':
        return ['macos/Runner/Configs/AppInfo.xcconfig', 'macos/Runner/Info.plist'];
      case 'windows':
        return ['windows/runner/Runner.rc', 'windows/runner/main.cpp'];
      case 'linux':
        return ['linux/CMakeLists.txt', 'linux/runner/my_application.cc'];
      case 'web':
        return ['web/manifest.json', 'web/index.html'];
    }
  }

  // --- per-platform readers -----------------------------------------------

  private static readPlatform(
    projectPath: string,
    platform: IdentityPlatform,
    warnings: string[]
  ): PlatformIdentity {
    const files = AppIdentityStudio.platformFiles(platform);
    const read = (rel: string): string | undefined => {
      const full = path.join(projectPath, rel);
      try {
        return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : undefined;
      } catch {
        return undefined;
      }
    };

    switch (platform) {
      case 'android': {
        const gradlePath = AppIdentityStudio.androidGradlePath(projectPath);
        const gradle = gradlePath ? read(path.relative(projectPath, gradlePath).replace(/\\/g, '/')) : undefined;
        const manifest = read('android/app/src/main/AndroidManifest.xml');
        const appId = gradle ? AppIdentityStudio.extractApplicationId(gradle) : undefined;
        const namespace = gradle ? AppIdentityStudio.extractNamespace(gradle) : undefined;
        const label = manifest ? AppIdentityStudio.extractAndroidLabel(manifest) : undefined;
        // Flutter's own template points the label at @string/app_name, so the
        // launcher name lives in strings.xml, not in the manifest.
        const labelResource = manifest ? AppIdentityStudio.extractAndroidLabelReference(manifest) : undefined;
        const strings = labelResource ? read('android/app/src/main/res/values/strings.xml') : undefined;
        const resolvedLabel = label ||
          (labelResource && strings ? AppIdentityStudio.extractStringResource(strings, labelResource) : undefined);
        if (!gradlePath) warnings.push('android/app/build.gradle not found; Android applicationId cannot be detected.');
        return { platform, available: true, files, currentAppId: appId, currentNamespace: namespace, currentDisplayName: resolvedLabel };
      }
      case 'ios': {
        const pbxproj = read('ios/Runner.xcodeproj/project.pbxproj');
        const plist = read('ios/Runner/Info.plist');
        const bundleId = pbxproj ? AppIdentityStudio.extractBundleId(pbxproj) : undefined;
        const display = plist
          ? AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') ||
            AppIdentityStudio.extractPlistString(plist, 'CFBundleName')
          : undefined;
        return { platform, available: true, files, currentAppId: bundleId, currentDisplayName: display };
      }
      case 'macos': {
        const xcconfig = read('macos/Runner/Configs/AppInfo.xcconfig');
        const plist = read('macos/Runner/Info.plist');
        const bundleId = xcconfig ? AppIdentityStudio.extractXcconfigValue(xcconfig, 'PRODUCT_BUNDLE_IDENTIFIER') : undefined;
        const productName = xcconfig ? AppIdentityStudio.extractXcconfigValue(xcconfig, 'PRODUCT_NAME') : undefined;
        const display = productName ||
          (plist ? AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') || AppIdentityStudio.extractPlistString(plist, 'CFBundleName') : undefined);
        return { platform, available: true, files, currentAppId: bundleId, currentDisplayName: display };
      }
      case 'windows': {
        const rc = read('windows/runner/Runner.rc');
        const cpp = read('windows/runner/main.cpp');
        const productName = rc ? AppIdentityStudio.extractRcValue(rc, 'ProductName') : undefined;
        const windowTitle = cpp ? AppIdentityStudio.extractCppWindowTitle(cpp) : undefined;
        return {
          platform,
          available: true,
          files,
          currentAppId: undefined,
          currentDisplayName: windowTitle || productName,
          notes: 'Windows has no bundle identifier; only the window title and file metadata carry the app name.'
        };
      }
      case 'linux': {
        const cmake = read('linux/CMakeLists.txt');
        const cc = read('linux/runner/my_application.cc');
        const appId = cmake ? AppIdentityStudio.extractLinuxApplicationId(cmake) : undefined;
        const title = cc ? AppIdentityStudio.extractGtkWindowTitle(cc) : undefined;
        return { platform, available: true, files, currentAppId: appId, currentDisplayName: title };
      }
      case 'web': {
        const manifest = read('web/manifest.json');
        const html = read('web/index.html');
        let name = manifest ? AppIdentityStudio.extractJsonString(manifest, 'short_name') || AppIdentityStudio.extractJsonString(manifest, 'name') : undefined;
        if (!name && html) name = AppIdentityStudio.extractHtmlTitle(html);
        return {
          platform,
          available: true,
          files,
          currentAppId: undefined,
          currentDisplayName: name,
          notes: 'The web build has no package identifier; it exposes a display name only.'
        };
      }
    }
  }

  // --- path helpers --------------------------------------------------------

  public static androidGradlePath(projectPath: string): string | undefined {
    const groovy = path.join(projectPath, 'android', 'app', 'build.gradle');
    const kts = path.join(projectPath, 'android', 'app', 'build.gradle.kts');
    if (fs.existsSync(groovy)) return groovy;
    if (fs.existsSync(kts)) return kts;
    return undefined;
  }

  // --- extractors (pure, exported for tests) ------------------------------

  public static extractApplicationId(content: string): string | undefined {
    const preferred = AppIdentityStudio.extractDefaultApplicationId(content);
    if (preferred) return preferred;
    const pattern = /applicationId\s*(?:=)?\s*["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      const candidate = match[1].trim();
      if (candidate) return candidate;
    }
    return undefined;
  }

  /**
   * The application id the app ships as, i.e. the one in `defaultConfig`.
   *
   * A flavors project has one `applicationId` per flavor block; taking the first
   * match in the file reported a flavor's id as the app id, and writing every
   * match collapsed them into one.
   */
  public static extractDefaultApplicationId(content: string): string | undefined {
    const defaultConfig = AppIdentityStudio.findBlock(content, 'defaultConfig');
    if (defaultConfig) {
      const scoped = content.slice(defaultConfig.start, defaultConfig.end + 1);
      const match = scoped.match(/\bapplicationId\s*(?:=)?\s*["']([^"']+)["']/);
      if (match && match[1].trim()) return match[1].trim();
    }
    const flavors = AppIdentityStudio.findBlock(content, 'productFlavors');
    const pattern = /\bapplicationId\s*(?:=)?\s*["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      if (flavors && match.index > flavors.start && match.index < flavors.end) continue;
      const candidate = match[1].trim();
      if (candidate) return candidate;
    }
    return undefined;
  }

  /** The `@string/name` a manifest label points at, when it points at one. */
  public static extractAndroidLabelReference(manifest: string): string | undefined {
    const application = manifest.match(/<application\b[^>]*>/i);
    if (!application) return undefined;
    const label = AppIdentityStudio.readXmlAttribute(application[0], 'android:label');
    if (!label) return undefined;
    const match = label.trim().match(/^@string\/([A-Za-z0-9_.]+)$/);
    return match ? match[1] : undefined;
  }

  /** The first `keyword { ... }` block, with brace matching. */
  private static findBlock(content: string, keyword: string): { start: number; end: number } | undefined {
    const pattern = new RegExp(`\\b${keyword}\\s*\\{`);
    const match = pattern.exec(content);
    if (!match) return undefined;
    const open = content.indexOf('{', match.index);
    let depth = 0;
    for (let index = open; index < content.length; index += 1) {
      const character = content[index];
      if (character === '{') {
        depth += 1;
      } else if (character === '}') {
        depth -= 1;
        if (depth === 0) return { start: open, end: index };
      }
    }
    return undefined;
  }

  /** Reads the AGP `namespace` from a Groovy or Kotlin DSL build script. */
  public static extractNamespace(content: string): string | undefined {
    const pattern = /namespace\s*(?:=)?\s*["']([^"']+)["']/;
    const match = content.match(pattern);
    return match ? match[1].trim() : undefined;
  }

  /** Every `applicationId` / `applicationIdSuffix` occurrence, for flavor awareness. */
  public static extractApplicationIdOccurrences(content: string): string[] {
    return Array.from(content.matchAll(/applicationId(?:Suffix)?\s*(?:=)?\s*["']([^"']+)["']/g))
      .map(m => m[1].trim())
      .filter(Boolean);
  }

  public static extractAndroidLabel(manifest: string): string | undefined {
    const application = manifest.match(/<application\b[^>]*>/i);
    if (application) {
      const label = AppIdentityStudio.readXmlAttribute(application[0], 'android:label');
      if (label && !label.startsWith('@')) return label;
    }
    return undefined;
  }

  public static extractBundleId(pbxproj: string): string | undefined {
    const match = pbxproj.match(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?([^";\r\n]+)"?\s*;/);
    // Prefer a value without build-variable placeholders.
    const all = Array.from(pbxproj.matchAll(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?([^";\r\n]+)"?\s*;/g)).map(m => m[1].trim());
    const literal = all.find(value => value && !value.includes('$'));
    return literal || (match ? match[1].trim() : undefined) || all[0];
  }

  /** The `<id>.RunnerTests` value from a pbxproj, when a test target has one. */
  public static extractTestBundleId(pbxproj: string): string | undefined {
    const match = pbxproj.match(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?([^";\r\n]*\.RunnerTests)"?\s*;/);
    return match ? match[1].trim() : undefined;
  }

  public static extractPlistString(plist: string, key: string): string | undefined {
    const pattern = new RegExp(`<key>\\s*${AppIdentityStudio.escapeRegExp(key)}\\s*</key>\\s*<string>([^<]*)</string>`, 'i');
    const match = plist.match(pattern);
    return match ? AppIdentityStudio.decodeXmlEntities(match[1]) : undefined;
  }

  public static extractXcconfigValue(content: string, key: string): string | undefined {
    const pattern = new RegExp(`^\\s*${AppIdentityStudio.escapeRegExp(key)}\\s*=\\s*(.+?)\\s*$`, 'm');
    const match = content.match(pattern);
    return match ? match[1].trim() : undefined;
  }

  public static extractRcValue(rc: string, key: string): string | undefined {
    const pattern = new RegExp(`VALUE\\s+"${AppIdentityStudio.escapeRegExp(key)}"\\s*,\\s*"([^"]*)"`);
    const match = rc.match(pattern);
    return match ? match[1] : undefined;
  }

  public static extractCppWindowTitle(cpp: string): string | undefined {
    const match = cpp.match(/window\.Create\(\s*L"([^"]*)"/);
    return match ? match[1] : undefined;
  }

  public static extractLinuxApplicationId(cmake: string): string | undefined {
    const match = cmake.match(/set\s*\(\s*APPLICATION_ID\s+"([^"]+)"/);
    return match ? match[1] : undefined;
  }

  public static extractGtkWindowTitle(cc: string): string | undefined {
    const match = cc.match(/gtk_window_set_title\s*\(\s*window\s*,\s*"([^"]*)"/);
    if (match) return match[1];
    const header = cc.match(/gtk_header_bar_set_title\s*\(\s*header_bar\s*,\s*"([^"]*)"/);
    return header ? header[1] : undefined;
  }

  public static extractJsonString(json: string, key: string): string | undefined {
    try {
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed[key] === 'string') return parsed[key];
    } catch {
      /* fall back to a lenient regex for partially-typed files */
      const match = json.match(new RegExp(`"${AppIdentityStudio.escapeRegExp(key)}"\\s*:\\s*"([^"]*)"`));
      if (match) return match[1];
    }
    return undefined;
  }

  public static extractHtmlTitle(html: string): string | undefined {
    const match = html.match(/<title>([^<]*)<\/title>/i);
    return match ? AppIdentityStudio.decodeXmlEntities(match[1]).trim() : undefined;
  }

  public static extractStringResource(xml: string, name: string): string | undefined {
    const pattern = new RegExp(`<string\\s+name=["']${AppIdentityStudio.escapeRegExp(name)}["']\\s*>([^<]*)</string>`, 'i');
    const match = xml.match(pattern);
    return match ? AppIdentityStudio.decodeXmlEntities(match[1]) : undefined;
  }

  // --- validation ----------------------------------------------------------

  /**
   * Reverse-DNS identifier valid for Android and Linux: letters, digits and
   * underscores, at least two segments, no reserved word segment.
   */
  public static isValidBundleId(value: string): boolean {
    if (!value || value.length > 255) return false;
    if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(value)) return false;
    const segments = value.split('.');
    return segments.every(segment => !ANDROID_RESERVED_WORDS.has(segment.toLowerCase()));
  }

  /**
   * Apple's stricter uniform-type-identifier rule: alphanumerics, hyphen and
   * period only (no underscore), reverse-DNS, at least two non-empty segments,
   * no segment that is all digits.
   */
  public static isValidAppleBundleId(value: string): boolean {
    if (!value || value.length > 255) return false;
    if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(value)) return false;
    return value.split('.').every(segment => !/^\d+$/.test(segment));
  }

  /** True when the identifier is valid for every selected platform. */
  public static isValidBundleIdForPlatforms(value: string, platforms: IdentityPlatform[]): boolean {
    if (!AppIdentityStudio.isValidBundleId(value)) return false;
    const needsApple = platforms.includes('ios') || platforms.includes('macos');
    if (needsApple && !AppIdentityStudio.isValidAppleBundleId(value)) return false;
    return true;
  }

  /** A non-empty, single-line display name with no control characters. */
  public static validateDisplayName(value: string): { valid: boolean; error?: string } {
    const name = (value || '').trim();
    if (!name) return { valid: false, error: 'Display name cannot be empty.' };
    if (name.length > 120) return { valid: false, error: 'Display name is too long (120 characters max).' };
    if (/[\u0000-\u001F\u007F]/.test(name)) return { valid: false, error: 'Display name cannot contain control characters.' };
    return { valid: true };
  }

  /** Explains why a bundle id is rejected, for the UI hint line. */
  public static describeBundleIdProblem(value: string, platforms?: IdentityPlatform[]): string | undefined {
    if (!value) return 'Enter an application id.';
    if (value.length > 255) return 'Identifiers are limited to 255 characters.';
    if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(value)) {
      return 'Use a reverse-DNS identifier such as com.example.app (letters, digits, underscore; at least two segments).';
    }
    const segments = value.split('.');
    const reserved = segments.find(segment => ANDROID_RESERVED_WORDS.has(segment.toLowerCase()));
    if (reserved) return `"${reserved}" is a reserved word and cannot be a package segment.`;
    if (platforms && (platforms.includes('ios') || platforms.includes('macos')) && !AppIdentityStudio.isValidAppleBundleId(value)) {
      return 'For iOS and macOS use only letters, digits, hyphens and dots (no underscore) in a reverse-DNS identifier.';
    }
    return undefined;
  }

  // --- planning ------------------------------------------------------------

  /**
   * Builds the full list of edits without touching disk, so the UI can preview
   * every before/after pair and the host can decide to apply or not.
   */
  public static plan(request: ApplyIdentityRequest, warnings: string[] = []): PlannedEdit[] {
    const { projectPath } = request;
    const selected = new Set(request.platforms);
    const edits: PlannedEdit[] = [];

    const push = (platform: IdentityPlatform, rel: string, kind: PlannedEdit['kind'], before: string, after: string) => {
      edits.push({ platform, relativePath: rel, kind, before, after, noop: before === after });
    };

    if (selected.has('android')) {
      const gradleRel = AppIdentityStudio.relIfExists(projectPath, ['android/app/build.gradle', 'android/app/build.gradle.kts']);
      if (gradleRel && request.appId) {
        push('android', gradleRel, 'appId', AppIdentityStudio.readRel(projectPath, gradleRel, c => AppIdentityStudio.extractApplicationId(c) || '') || '', request.appId);
      }
      const manifestRel = 'android/app/src/main/AndroidManifest.xml';
      const manifestExists = fs.existsSync(path.join(projectPath, manifestRel));
      const manifestContent = manifestExists ? AppIdentityStudio.readRel(projectPath, manifestRel, c => c) || '' : '';
      if (manifestExists) {
        const currentPackage = AppIdentityStudio.readXmlAttribute(manifestContent, 'package') || '';
        if (request.appId && currentPackage) {
          push('android', manifestRel, 'appId', currentPackage, request.appId);
        }
      }
      // The launcher name lives where the manifest points: a literal label is
      // the manifest's, a @string reference is the resource's. Writing a literal
      // over the reference replaced the resource instead of updating it, which
      // also broke every localized values-xx/strings.xml that shares it.
      const labelReference = manifestContent ? AppIdentityStudio.extractAndroidLabelReference(manifestContent) : undefined;
      const stringsRel = 'android/app/src/main/res/values/strings.xml';
      const stringsExists = fs.existsSync(path.join(projectPath, stringsRel));
      if (request.displayName && labelReference) {
        if (stringsExists) {
          const before = AppIdentityStudio.readRel(projectPath, stringsRel, c => AppIdentityStudio.extractStringResource(c, labelReference) || '') || '';
          const edit = { platform: 'android' as IdentityPlatform, relativePath: stringsRel, kind: 'displayName' as const, before, after: request.displayName, noop: before === request.displayName, resource: labelReference };
          edits.push(edit);
        } else {
          // No strings.xml to update: the reference would stay dangling, so say so
          // instead of silently writing a literal the app never shows.
          warnings.push(`The Android label points at @string/${labelReference} but ${stringsRel} does not exist; the label was left alone.`);
        }
      } else if (request.displayName && manifestExists) {
        push('android', manifestRel, 'displayName', AppIdentityStudio.extractAndroidLabel(manifestContent) || '', request.displayName);
      } else if (request.displayName && stringsExists) {
        // No manifest at all: keep app_name in step, which is what a launcher
        // would read once the manifest is generated.
        const before = AppIdentityStudio.readRel(projectPath, stringsRel, c => AppIdentityStudio.extractStringResource(c, 'app_name') || '') || '';
        edits.push({ platform: 'android', relativePath: stringsRel, kind: 'displayName', before, after: request.displayName, noop: before === request.displayName, resource: 'app_name' });
      }
    }

    if (selected.has('ios')) {
      const pbxRel = 'ios/Runner.xcodeproj/project.pbxproj';
      if (fs.existsSync(path.join(projectPath, pbxRel)) && request.appId) {
        push('ios', pbxRel, 'appId', AppIdentityStudio.readRel(projectPath, pbxRel, AppIdentityStudio.extractBundleId) || '', request.appId);
      }
      const plistRel = 'ios/Runner/Info.plist';
      if (fs.existsSync(path.join(projectPath, plistRel)) && request.displayName) {
        const plist = AppIdentityStudio.readRel(projectPath, plistRel, c => c) || '';
        const before = AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') || '';
        push('ios', plistRel, 'displayName', before, request.displayName);
      }
    }

    if (selected.has('macos')) {
      const xcconfigRel = 'macos/Runner/Configs/AppInfo.xcconfig';
      if (fs.existsSync(path.join(projectPath, xcconfigRel))) {
        const content = AppIdentityStudio.readRel(projectPath, xcconfigRel, c => c) || '';
        if (request.appId) {
          push('macos', xcconfigRel, 'appId', AppIdentityStudio.extractXcconfigValue(content, 'PRODUCT_BUNDLE_IDENTIFIER') || '', request.appId);
        }
        if (request.displayName) {
          push('macos', xcconfigRel, 'displayName', AppIdentityStudio.extractXcconfigValue(content, 'PRODUCT_NAME') || '', request.displayName);
        }
      }
      // The macOS test target keeps its identifier in the pbxproj, not the
      // xcconfig, and must follow the app id (`<id>.RunnerTests`).
      const macPbxRel = 'macos/Runner.xcodeproj/project.pbxproj';
      if (fs.existsSync(path.join(projectPath, macPbxRel)) && request.appId) {
        const pbx = AppIdentityStudio.readRel(projectPath, macPbxRel, c => c) || '';
        const before = AppIdentityStudio.extractTestBundleId(pbx) || '';
        if (before) {
          push('macos', macPbxRel, 'appId', before, request.appId);
        }
      }
    }

    if (selected.has('windows') && request.displayName) {
      const rcRel = 'windows/runner/Runner.rc';
      if (fs.existsSync(path.join(projectPath, rcRel))) {
        push('windows', rcRel, 'displayName', AppIdentityStudio.readRel(projectPath, rcRel, c => AppIdentityStudio.extractRcValue(c, 'ProductName') || '') || '', request.displayName);
      }
      const cppRel = 'windows/runner/main.cpp';
      if (fs.existsSync(path.join(projectPath, cppRel))) {
        push('windows', cppRel, 'displayName', AppIdentityStudio.readRel(projectPath, cppRel, c => AppIdentityStudio.extractCppWindowTitle(c) || '') || '', request.displayName);
      }
      // The executable is named by CMake, not by the resource file: the shortcut
      // and the install folder follow BINARY_NAME, so a rename that stops at
      // Runner.rc ships an app still called the old name on disk.
      const cmakeRel = 'windows/CMakeLists.txt';
      if (fs.existsSync(path.join(projectPath, cmakeRel))) {
        const before = AppIdentityStudio.readRel(projectPath, cmakeRel, c => AppIdentityStudio.extractCMakeProjectName(c) || '') || '';
        push('windows', cmakeRel, 'displayName', before, AppIdentityStudio.sanitizeCMakeName(request.displayName));
      }
      // A generated Windows workflow derives APP_NAME from pubspec and APP_EXE
      // from APP_NAME, so it would package the old executable under the old name.
      for (const workflowRel of AppIdentityStudio.windowsWorkflowFiles(projectPath)) {
        const before = AppIdentityStudio.readRel(projectPath, workflowRel, c => AppIdentityStudio.extractWorkflowAppName(c) || '') || '';
        push('windows', workflowRel, 'displayName', before, request.displayName);
      }
    }

    if (selected.has('linux')) {
      const cmakeRel = 'linux/CMakeLists.txt';
      if (fs.existsSync(path.join(projectPath, cmakeRel)) && request.appId) {
        push('linux', cmakeRel, 'appId', AppIdentityStudio.readRel(projectPath, cmakeRel, c => AppIdentityStudio.extractLinuxApplicationId(c) || '') || '', request.appId);
      }
      const ccRel = 'linux/runner/my_application.cc';
      if (fs.existsSync(path.join(projectPath, ccRel)) && request.displayName) {
        push('linux', ccRel, 'displayName', AppIdentityStudio.readRel(projectPath, ccRel, c => AppIdentityStudio.extractGtkWindowTitle(c) || '') || '', request.displayName);
      }
    }

    if (selected.has('web') && request.displayName) {
      const manifestRel = 'web/manifest.json';
      if (fs.existsSync(path.join(projectPath, manifestRel))) {
        push('web', manifestRel, 'displayName', AppIdentityStudio.readRel(projectPath, manifestRel, c => AppIdentityStudio.extractJsonString(c, 'short_name') || AppIdentityStudio.extractJsonString(c, 'name') || '') || '', request.displayName);
      }
      const htmlRel = 'web/index.html';
      if (fs.existsSync(path.join(projectPath, htmlRel))) {
        push('web', htmlRel, 'displayName', AppIdentityStudio.readRel(projectPath, htmlRel, c => AppIdentityStudio.extractHtmlTitle(c) || '') || '', request.displayName);
      }
    }

    return edits;
  }

  // --- applying ------------------------------------------------------------

  public static async apply(request: ApplyIdentityRequest): Promise<ApplyIdentityResult> {
    const result: ApplyIdentityResult = { applied: [], skipped: [], renamedPaths: [], backups: [], warnings: [], errors: [] };

    if (!AppIdentityStudio.isFlutterProject(request.projectPath)) {
      result.errors.push('Selected folder is not a Flutter project (pubspec.yaml missing).');
      return result;
    }
    if (request.appId && !AppIdentityStudio.isValidBundleIdForPlatforms(request.appId, request.platforms)) {
      result.errors.push(AppIdentityStudio.describeBundleIdProblem(request.appId, request.platforms) || 'Invalid application id.');
      return result;
    }
    if (request.displayName) {
      const check = AppIdentityStudio.validateDisplayName(request.displayName);
      if (!check.valid) {
        result.errors.push(check.error || 'Invalid display name.');
        return result;
      }
    }

    const edits = AppIdentityStudio.plan(request, result.warnings);
    const { projectPath } = request;
    if (request.displayName && request.platforms.includes('windows')) {
      // The executable name is not the display name: CMake cannot carry spaces.
      // Say what will land on disk so the shortcut and install folder are no
      // surprise after the rename.
      result.warnings.push(
        `Windows: the executable will be ${AppIdentityStudio.sanitizeCMakeName(request.displayName)}.exe.`
      );
    }

    // Group edits by file so we read/write each file once.
    const byFile = new Map<string, PlannedEdit[]>();
    for (const edit of edits) {
      if (edit.noop) {
        result.skipped.push(edit);
        continue;
      }
      const list = byFile.get(edit.relativePath) || [];
      list.push(edit);
      byFile.set(edit.relativePath, list);
    }

    // A rename is one change, not one write per file: the contents are captured
    // before the first write so a failure on the fifth file can put the first
    // four back. Without this a half-applied identity left a project that built
    // but shipped the wrong package name.
    const snapshots = new Map<string, string>();
    for (const rel of byFile.keys()) {
      const full = path.join(projectPath, rel);
      try {
        snapshots.set(full, await fs.promises.readFile(full, 'utf8'));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push(`${rel}: ${message}`);
        return result;
      }
    }

    const written: string[] = [];
    const moves: Array<{ from: string; to: string }> = [];
    const rollback = async (): Promise<void> => {
      for (const full of written.slice().reverse()) {
        const original = snapshots.get(full);
        if (typeof original === 'string') {
          await fs.promises.writeFile(full, original, 'utf8').catch(() => undefined);
        }
      }
      for (const move of moves.slice().reverse()) {
        await fs.promises.mkdir(path.dirname(move.from), { recursive: true }).catch(() => undefined);
        await fs.promises.rename(move.to, move.from).catch(() => undefined);
      }
    };

    // The namespace has to stay in step with the Kotlin/Java source tree, so a
    // namespace change means the sources move in the same transaction.
    const gradleRel = AppIdentityStudio.relIfExists(projectPath, ['android/app/build.gradle', 'android/app/build.gradle.kts']);
    const previousNamespace = gradleRel
      ? AppIdentityStudio.extractNamespace(snapshots.get(path.join(projectPath, gradleRel)) || '')
      : undefined;
    const namespaceChanges = Boolean(
      request.appId && previousNamespace && previousNamespace !== request.appId && request.platforms.includes('android')
    );
    const shouldMoveSources = Boolean(
      request.appId && request.platforms.includes('android') && (namespaceChanges || request.renameAndroidSource)
    );

    for (const [rel, fileEdits] of byFile) {
      const full = path.join(projectPath, rel);
      try {
        const original = snapshots.get(full) || '';
        let next = original;
        for (const edit of fileEdits) {
          next = AppIdentityStudio.applyEditToContent(next, edit, request.displayName);
        }
        if (next === original) {
          fileEdits.forEach(edit => result.skipped.push(edit));
          continue;
        }
        const backup = await backupBeforeWrite(full, { directory: AppIdentityStudio.backupDirectory() });
        if (backup) {
          const relative = path.relative(projectPath, backup).replace(/\\/g, '/');
          result.backups.push(relative.startsWith('..') || path.isAbsolute(relative) ? backup : relative);
        }
        await fs.promises.writeFile(full, next, 'utf8');
        written.push(full);
        fileEdits.forEach(edit => result.applied.push(edit));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push(`${rel}: ${message}`);
        await rollback();
        result.applied = [];
        result.errors.push('The rename was rolled back: every file this run had written was restored from the copy taken before the first write.');
        return result;
      }
    }

    if (shouldMoveSources) {
      try {
        const renameReport: AndroidSourceRenameReport = { removedGenerated: [], backups: [] };
        const renamed = await AppIdentityStudio.renameAndroidSource(projectPath, request.appId!, (from, to) => {
          moves.push({ from, to });
        }, renameReport);
        result.renamedPaths.push(...renamed);
        result.backups.push(...renameReport.backups);
        if (renameReport.removedGenerated.length > 0) {
          result.warnings.push(
            `Android: ${renameReport.removedGenerated.join(', ')} is generated by Flutter, so it was not moved into the new package; it was removed instead (a copy is kept in the backup folder). Run flutter clean && flutter pub get before building a release APK/AAB so Flutter writes a clean GeneratedPluginRegistrant.java.`
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await rollback();
        result.applied = [];
        result.renamedPaths = [];
        result.errors.push(
          namespaceChanges
            ? `The namespace cannot change without moving the Android sources, and moving them failed (${message}). Nothing was kept: the build scripts were restored and no source folder was moved.`
            : `Android source rename failed (${message}). Nothing was kept.`
        );
        return result;
      }
    }

    return result;
  }

  /** Applies a single planned edit to in-memory file content. */
  public static applyEditToContent(content: string, edit: PlannedEdit, displayName?: string): string {
    const { relativePath, kind } = edit;

    if (relativePath.endsWith('AndroidManifest.xml')) {
      // AGP 8+ ignores a source `package=` attribute and warns; the namespace in
      // build.gradle[.kts] is the real source of truth. Drop the stale attribute
      // rather than rewrite it, so the manifest stops contradicting the build.
      if (kind === 'appId') return AppIdentityStudio.removeManifestPackage(content);
      return AppIdentityStudio.setAndroidLabel(content, edit.after);
    }
    if (/(^|\/)strings\.xml$/.test(relativePath)) {
      return AppIdentityStudio.setStringResource(content, edit.resource || 'app_name', edit.after);
    }
    if (relativePath.endsWith('build.gradle') || relativePath.endsWith('build.gradle.kts')) {
      return AppIdentityStudio.setApplicationId(content, edit.after);
    }
    if (relativePath.endsWith('build.gradle.kts')) {
      return AppIdentityStudio.setApplicationId(content, edit.after);
    }
    if (relativePath.endsWith('project.pbxproj')) {
      return AppIdentityStudio.setBundleId(content, edit.after);
    }
    if (relativePath.endsWith('Info.plist')) {
      return AppIdentityStudio.setPlistString(content, 'CFBundleDisplayName', edit.after);
    }
    if (relativePath.endsWith('AppInfo.xcconfig')) {
      if (kind === 'appId') return AppIdentityStudio.setXcconfigValue(content, 'PRODUCT_BUNDLE_IDENTIFIER', edit.after);
      return AppIdentityStudio.setXcconfigValue(content, 'PRODUCT_NAME', edit.after);
    }
    if (relativePath.endsWith('Runner.rc')) {
      return AppIdentityStudio.setWindowsResourceName(content, edit.after);
    }
    if (relativePath.endsWith('main.cpp')) {
      return content.replace(/window\.Create\(\s*L"[^"]*"/, `window.Create(L"${AppIdentityStudio.escapeCpp(edit.after)}"`);
    }
    if (relativePath.endsWith('windows/CMakeLists.txt')) {
      return AppIdentityStudio.setWindowsCMakeNames(content, edit.after);
    }
    if (relativePath.endsWith('CMakeLists.txt')) {
      return content.replace(/(set\s*\(\s*APPLICATION_ID\s+")[^"]*(")/, `$1${edit.after}$2`);
    }
    if (relativePath.endsWith('.yml') || relativePath.endsWith('.yaml')) {
      return AppIdentityStudio.setWorkflowAppNames(content, edit.after, AppIdentityStudio.sanitizeCMakeName(edit.after));
    }
    if (relativePath.endsWith('my_application.cc')) {
      let out = content.replace(/(gtk_window_set_title\s*\(\s*window\s*,\s*")[^"]*(")/, `$1${AppIdentityStudio.escapeC(edit.after)}$2`);
      out = out.replace(/(gtk_header_bar_set_title\s*\(\s*header_bar\s*,\s*")[^"]*(")/, `$1${AppIdentityStudio.escapeC(edit.after)}$2`);
      return out;
    }
    if (relativePath.endsWith('manifest.json')) {
      return AppIdentityStudio.setJsonName(content, edit.after);
    }
    if (relativePath.endsWith('index.html')) {
      return AppIdentityStudio.setHtmlTitle(content, edit.after);
    }
    return content;
  }

  // --- Windows executable and CI naming -----------------------------------

  /** Backups go outside the project: a rename must not litter the repository. */
  public static backupDirectory(): string {
    return path.join(os.tmpdir(), 'air-flutter-backups');
  }

  /**
   * The name CMake can carry: lowercase letters, digits and underscores, never
   * starting with a digit, because it becomes a target name. This is also the
   * executable's name, so the user is told what it will be.
   */
  public static sanitizeCMakeName(displayName: string): string {
    let name = (displayName || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!name) name = 'app';
    if (/^[0-9]/.test(name)) name = `app_${name}`;
    return name;
  }

  /** The `project(...)` name in a CMakeLists. */
  public static extractCMakeProjectName(content: string): string | undefined {
    const match = content.match(/^\s*project\s*\(\s*([A-Za-z0-9_]+)/m);
    return match ? match[1] : undefined;
  }

  /** The `set(BINARY_NAME "...")` value in a Windows CMakeLists. */
  public static extractBinaryName(content: string): string | undefined {
    const match = content.match(/^\s*set\s*\(\s*BINARY_NAME\s+"([^"]*)"/m);
    return match ? match[1] : undefined;
  }

  /** Rewrites `project(<name>)` and `set(BINARY_NAME "<name>")` together. */
  public static setWindowsCMakeNames(content: string, cmakeName: string): string {
    const name = AppIdentityStudio.sanitizeCMakeName(cmakeName);
    let out = content.replace(/^(\s*project\s*\(\s*)[A-Za-z0-9_]+/m, (_match, head: string) => `${head}${name}`);
    out = out.replace(/^(\s*set\s*\(\s*BINARY_NAME\s+")[^"]*(")/m, (_match, head: string, tail: string) => `${head}${name}${tail}`);
    return out;
  }

  /**
   * Workflows that package the Windows executable. They set APP_EXE, which the
   * release-only workflows never do, so the release naming script is not
   * touched by a rename.
   */
  public static windowsWorkflowFiles(projectPath: string): string[] {
    const directory = path.join(projectPath, '.github', 'workflows');
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(directory);
    } catch {
      return [];
    }
    return entries
      .filter(name => /\.ya?ml$/i.test(name))
      .map(name => `.github/workflows/${name}`)
      .filter(rel => {
        const content = AppIdentityStudio.readRel(projectPath, rel, c => c);
        return Boolean(content && content.includes('APP_EXE'));
      });
  }

  /** The app name a Windows workflow currently uses, for the preview. */
  public static extractWorkflowAppName(content: string): string | undefined {
    const powershell = content.match(/^\s*\$env:APP_NAME\s*=\s*(?:'([^']*)'|"([^"]*)"|(\S+))/m);
    if (powershell) return powershell[1] ?? powershell[2] ?? powershell[3];
    const yaml = content.match(/^\s*APP_NAME:\s*(.+)$/m);
    if (yaml) return yaml[1].trim().replace(/^['"]|['"]$/g, '');
    const shell = content.match(/^\s*APP_NAME="?([^"\n]*)"?$/m);
    return shell ? shell[1] : undefined;
  }

  /**
   * Sets APP_NAME to the display name and APP_EXE to the executable CMake will
   * build, instead of deriving the executable from the pubspec package name.
   * Handles the PowerShell block the workflow generator writes, the YAML `env:`
   * form, and a plain shell assignment.
   */
  public static setWorkflowAppNames(content: string, displayName: string, cmakeName: string): string {
    const escaped = (displayName || '').replace(/'/g, "''");
    const exe = `${AppIdentityStudio.sanitizeCMakeName(cmakeName)}.exe`;
    let out = content;
    let touched = false;

    out = out.replace(/^(\s*)\$env:APP_NAME\s*=.*$/gm, (_match, indent: string) => {
      touched = true;
      return `${indent}$env:APP_NAME = '${escaped}'`;
    });
    out = out.replace(/^(\s*)\$env:APP_EXE\s*=.*$/gm, (_match, indent: string) => {
      touched = true;
      return `${indent}$env:APP_EXE = '${exe}'`;
    });
    if (touched) {
      // The pubspec read only existed to fill APP_NAME; it is dead now and its
      // throw would fail a build for a package name nothing uses any more.
      out = out.replace(/^\s*\$nameMatch\s*=\s*Select-String.*$/gm, '');
      out = out.replace(/^\s*if\s*\(\s*-not\s*\$nameMatch\s*\)\s*\{\s*throw[^\n]*$/gm, '');
      return out.replace(/\n{3,}/g, '\n\n');
    }

    out = out.replace(/^(\s*)APP_NAME:\s*.*$/gm, (_match, indent: string) => {
      touched = true;
      return `${indent}APP_NAME: '${escaped}'`;
    });
    out = out.replace(/^(\s*)APP_EXE:\s*.*$/gm, (_match, indent: string) => {
      touched = true;
      return `${indent}APP_EXE: '${exe}'`;
    });
    if (touched) return out;

    out = out.replace(/^(\s*)APP_NAME=.*$/gm, (_match, indent: string) => {
      touched = true;
      return `${indent}APP_NAME="${displayName}"`;
    });
    out = out.replace(/^(\s*)APP_EXE=.*$/gm, (_match, indent: string) => {
      return `${indent}APP_EXE="${exe}"`;
    });
    return out;
  }

  // --- writers (pure, exported for tests) ---------------------------------

  /**
   * Rewrites the app id in a Groovy or Kotlin DSL build script.
   *
   * Only the shipping `applicationId` (the `defaultConfig` one) changes. Each
   * `productFlavors` block keeps its own id: a flavor id that extends the old
   * app id (`com.acme.app.free`) is rebased onto the new one, and a flavor with
   * an unrelated id (`com.partner.brand`) is left exactly as the user wrote it.
   * The AGP `namespace` follows the app id, and the Kotlin/Java source tree has
   * to follow the namespace — `apply` moves it.
   */
  public static setApplicationId(content: string, value: string, previousAppId?: string): string {
    const oldId = previousAppId || AppIdentityStudio.extractDefaultApplicationId(content) || '';
    let next = content;

    const defaultConfig = AppIdentityStudio.findBlock(next, 'defaultConfig');
    if (defaultConfig) {
      const scoped = next.slice(defaultConfig.start, defaultConfig.end + 1);
      const updated = scoped.replace(/(\bapplicationId\s*(?:=)?\s*["'])[^"']*(["'])/, `$1${value}$2`);
      if (updated !== scoped) {
        next = next.slice(0, defaultConfig.start) + updated + next.slice(defaultConfig.end + 1);
      }
    } else {
      // No defaultConfig block: the first applicationId is the app's own.
      next = next.replace(/(\bapplicationId\s*(?:=)?\s*["'])[^"']*(["'])/, `$1${value}$2`);
    }

    // `namespace` only — never touch `applicationIdSuffix` (different key).
    next = next.replace(/(\bnamespace\s*(?:=)?\s*["'])[^"']*(["'])/g, `$1${value}$2`);

    const flavors = AppIdentityStudio.findBlock(next, 'productFlavors');
    if (flavors && oldId) {
      const scoped = next.slice(flavors.start, flavors.end + 1);
      const rebased = scoped.replace(
        /(\bapplicationId\s*(?:=)?\s*["'])([^"']*)(["'])/g,
        (whole: string, prefix: string, current: string, suffix: string) => {
          if (current === oldId) return `${prefix}${value}${suffix}`;
          if (current.startsWith(`${oldId}.`)) return `${prefix}${value}${current.slice(oldId.length)}${suffix}`;
          return whole;
        }
      );
      if (rebased !== scoped) {
        next = next.slice(0, flavors.start) + rebased + next.slice(flavors.end + 1);
      }
    }

    return next;
  }

  /**
   * Rewrites every `PRODUCT_BUNDLE_IDENTIFIER` in a pbxproj, keeping the test
   * target's `.RunnerTests` suffix intact: app entries become `<value>` and
   * test entries become `<value>.RunnerTests`. Entries that already reference a
   * build variable (`$(...)`) are left untouched — those are flavor schemes.
   */
  public static setBundleId(content: string, value: string): string {
    return content.replace(
      /(PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?)([^";\r\n]*?)("?\s*;)/g,
      (match, prefix: string, current: string, suffix: string) => {
        if (current.includes('$(')) return match; // flavor variable — leave it
        const isTests = /\.RunnerTests\s*$/.test(current);
        const next = isTests ? `${value}.RunnerTests` : value;
        return `${prefix}${next}${suffix}`;
      }
    );
  }

  public static setXcconfigValue(content: string, key: string, value: string): string {
    const pattern = new RegExp(`^(\\s*${AppIdentityStudio.escapeRegExp(key)}\\s*=\\s*).+?\\s*$`, 'm');
    if (pattern.test(content)) return content.replace(pattern, `$1${value}`);
    return `${content.trimEnd()}\n${key} = ${value}\n`;
  }

  public static setRcValue(content: string, key: string, value: string): string {
    const pattern = new RegExp(`(VALUE\\s+"${AppIdentityStudio.escapeRegExp(key)}"\\s*,\\s*")[^"]*(")`);
    return content.replace(pattern, `$1${value}$2`);
  }

  /**
   * Renames every user-visible and identity string in the Windows version
   * resource: `ProductName` and `FileDescription` are what Task Manager and
   * Explorer show, `InternalName` and `OriginalFilename` follow the module
   * name. Version values and the `"\0"` terminators are preserved.
   */
  public static setWindowsResourceName(content: string, value: string): string {
    let next = content;
    for (const key of ['ProductName', 'FileDescription', 'InternalName']) {
      next = AppIdentityStudio.setRcValue(next, key, value);
    }
    // OriginalFilename is the exe name; keep it in step with the module name.
    next = AppIdentityStudio.setRcValue(next, 'OriginalFilename', `${value}.exe`);
    return next;
  }

  public static setPlistString(content: string, key: string, value: string): string {
    const escaped = AppIdentityStudio.escapeXml(value);
    const pattern = new RegExp(`(<key>\\s*${AppIdentityStudio.escapeRegExp(key)}\\s*</key>\\s*<string>)([^<]*)(</string>)`, 'i');
    if (pattern.test(content)) return content.replace(pattern, `$1${escaped}$3`);
    // Insert a new CFBundleDisplayName just before the closing </dict>.
    const insertion = `\t<key>${key}</key>\n\t<string>${escaped}</string>\n`;
    return content.replace(/<\/dict>\s*<\/plist>/, `${insertion}</dict>\n</plist>`);
  }

  public static setAndroidLabel(content: string, value: string): string {
    const application = content.match(/<application\b[^>]*>/i);
    if (!application) {
      // No <application> tag: leave untouched rather than corrupt the manifest.
      return content;
    }
    let tag = application[0];
    const existing = AppIdentityStudio.readXmlAttribute(tag, 'android:label');
    if (existing && /^@string\//.test(existing.trim())) {
      // The label is a resource reference; the resource carries the name. Writing
      // a literal here would orphan @string/app_name and every locale variant.
      return content;
    }
    const escaped = AppIdentityStudio.escapeXml(value);
    if (/android:label\s*=\s*["'][^"']*["']/.test(tag)) {
      tag = tag.replace(/android:label\s*=\s*["'][^"']*["']/, `android:label="${escaped}"`);
    } else {
      tag = tag.replace(/<application\b/, `<application android:label="${escaped}"`);
    }
    return content.replace(application[0], tag);
  }

  public static setJsonName(content: string, value: string): string {
    try {
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === 'object') {
        parsed.name = value;
        parsed.short_name = value;
        return `${JSON.stringify(parsed, null, 2)}\n`;
      }
    } catch {
      /* fall through to regex */
    }
    let out = content.replace(/("name"\s*:\s*")[^"]*(")/, `$1${AppIdentityStudio.escapeJson(value)}$2`);
    out = out.replace(/("short_name"\s*:\s*")[^"]*(")/, `$1${AppIdentityStudio.escapeJson(value)}$2`);
    return out;
  }

  public static setStringResource(content: string, name: string, value: string): string {
    const escaped = AppIdentityStudio.escapeXml(value);
    const pattern = new RegExp(`(<string\\s+name=["']${AppIdentityStudio.escapeRegExp(name)}["']\\s*>)([^<]*)(</string>)`, 'i');
    if (pattern.test(content)) return content.replace(pattern, `$1${escaped}$3`);
    // Insert a new app_name string before the closing </resources>.
    const insertion = `    <string name="${name}">${escaped}</string>\n`;
    return content.replace(/<\/resources>/, `${insertion}</resources>`);
  }

  public static setHtmlTitle(content: string, value: string): string {
    const escaped = AppIdentityStudio.escapeXml(value);
    let out = content.replace(/(<title>)([^<]*)(<\/title>)/i, `$1${escaped}$3`);
    out = out.replace(/(<meta\s+name=["']apple-mobile-web-app-title["']\s+content=["'])[^"']*(["'])/i, `$1${escaped}$2`);
    out = out.replace(/(<meta\s+name=["']description["']\s+content=["'])[^"']*(["'])/i, `$1${escaped}$2`);
    return out;
  }

  /** Drops the `package=` attribute from `<manifest>` (ignored under AGP 8+). */
  public static removeManifestPackage(content: string): string {
    const manifest = content.match(/<manifest\b[^>]*>/i);
    if (!manifest) return content;
    const cleaned = manifest[0].replace(/\s+package\s*=\s*["'][^"']*["']/i, '');
    return content.replace(manifest[0], cleaned);
  }

  public static setXmlAttribute(content: string, tag: string, attribute: string, value: string): string {
    const escaped = AppIdentityStudio.escapeXml(value);
    const tagPattern = new RegExp(`<${tag}\\b[^>]*>`, 'i');
    const match = content.match(tagPattern);
    if (!match) return content;
    let openTag = match[0];
    const attrPattern = new RegExp(`${AppIdentityStudio.escapeRegExp(attribute)}\\s*=\\s*["'][^"']*["']`);
    if (attrPattern.test(openTag)) {
      openTag = openTag.replace(attrPattern, `${attribute}="${escaped}"`);
    } else {
      openTag = openTag.replace(new RegExp(`<${tag}\\b`), `<${tag} ${attribute}="${escaped}"`);
    }
    return content.replace(match[0], openTag);
  }

  // --- Android source package rename --------------------------------------

  /**
   * Moves Kotlin/Java sources from the old package folder tree to the new one
   * and rewrites the `package` declaration in each moved file. Returns the
   * relative paths that actually moved.
   *
   * Flutter-generated files are never moved: they are removed (after an
   * out-of-tree backup) and reported through `report`, so the next
   * `flutter pub get` writes a clean one for the new package.
   */
  public static async renameAndroidSource(
    projectPath: string,
    newAppId: string,
    onMove?: (from: string, to: string) => void,
    report?: AndroidSourceRenameReport
  ): Promise<string[]> {
    const roots = [
      path.join(projectPath, 'android', 'app', 'src', 'main', 'kotlin'),
      path.join(projectPath, 'android', 'app', 'src', 'main', 'java')
    ];
    const renamed: string[] = [];

    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      const candidates = AppIdentityStudio.findPackageDirs(root);
      for (const dir of candidates) {
        await AppIdentityStudio.movePackageDir(dir, root, newAppId, renamed, onMove, report);
      }
    }
    return renamed;
  }

  /** Directories under a source root whose path looks like a package tree. */
  private static findPackageDirs(root: string): string[] {
    const results: string[] = [];
    const walk = (dir: string, depth: number): void => {
      if (depth > 6) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const hasSource = entries.some(e => e.isFile() && /\.(kt|java)$/.test(e.name));
      if (depth >= 2 && hasSource) {
        results.push(dir);
        return; // do not descend past a package leaf
      }
      for (const entry of entries) {
        if (entry.isDirectory() && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(entry.name)) {
          walk(path.join(dir, entry.name), depth + 1);
        }
      }
    };
    walk(root, 0);
    return results;
  }

  private static async movePackageDir(
    dir: string,
    root: string,
    newAppId: string,
    renamed: string[],
    onMove?: (from: string, to: string) => void,
    report?: AndroidSourceRenameReport
  ): Promise<void> {
    const relative = path.relative(root, dir).split(path.sep);
    // Only rewrite when the existing tree looks like a reverse-DNS package.
    if (relative.length < 2) return;
    const oldAppId = relative.join('.');
    if (oldAppId === newAppId) return;

    const target = path.join(root, ...newAppId.split('.'));
    if (fs.existsSync(target)) return; // never merge into an existing package

    // A GeneratedPluginRegistrant.java that came along for the move would keep
    // its dev-only plugin imports in the release build and fail it with
    // "package dev.flutter.plugins.integration_test does not exist". Remove it
    // here so Flutter regenerates one for the new package instead.
    await AppIdentityStudio.dropGeneratedSources(dir, root, report);

    const left = fs.readdirSync(dir, { withFileTypes: true });
    const hasSources = left.some(e => e.isFile() && /\.(kt|java)$/.test(e.name));
    const hasSubdirs = left.some(e => e.isDirectory());
    if (!hasSources && !hasSubdirs) {
      // The folder only held generated files: nothing left to relocate.
      await AppIdentityStudio.pruneEmptyDirs(dir, root);
      return;
    }

    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.rename(dir, target);
    if (onMove) onMove(dir, target);

    // Rewrite the package declaration in every moved source file.
    const files = fs.readdirSync(target, { withFileTypes: true });
    for (const entry of files) {
      if (!entry.isFile() || !/\.(kt|java)$/.test(entry.name)) continue;
      const filePath = path.join(target, entry.name);
      const content = await fs.promises.readFile(filePath, 'utf8');
      const updated = content.replace(/(^\s*package\s+)[A-Za-z0-9_.]+(\s*;?)/m, `$1${newAppId}$2`);
      if (updated !== content) {
        await fs.promises.writeFile(filePath, updated, 'utf8');
      }
    }

    // Prune now-empty parent directories up to the source root.
    await AppIdentityStudio.pruneEmptyDirs(path.dirname(dir), root);

    renamed.push(path.relative(path.dirname(root), target).replace(/\\/g, '/'));
  }

  /** Files Flutter rewrites on its own; carrying them into a new package breaks the build. */
  private static readonly GENERATED_SOURCE_FILES = new Set(['GeneratedPluginRegistrant.java']);

  /** Removes generated sources from a package folder before it is moved. */
  private static async dropGeneratedSources(
    dir: string,
    root: string,
    report?: AndroidSourceRenameReport
  ): Promise<void> {
    for (const full of AppIdentityStudio.findGeneratedSources(dir)) {
      const relative = path.relative(path.dirname(root), full).replace(/\\/g, '/');
      const backup = await backupBeforeWrite(full, { directory: AppIdentityStudio.backupDirectory() });
      if (backup) report?.backups.push(backup);
      try {
        await fs.promises.unlink(full);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`could not remove the generated ${relative} (${message})`);
      }
      report?.removedGenerated.push(relative);
    }
  }

  /** Absolute paths of Flutter-generated files inside a package folder. */
  private static findGeneratedSources(dir: string): string[] {
    const found: string[] = [];
    const walk = (current: string, depth: number): void => {
      if (depth > 6) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.isFile() && AppIdentityStudio.GENERATED_SOURCE_FILES.has(entry.name)) {
          found.push(full);
        }
      }
    };
    walk(dir, 0);
    return found;
  }

  /** Removes `start` and its parents while they are empty, stopping at the source root. */
  private static async pruneEmptyDirs(start: string, root: string): Promise<void> {
    let current = start;
    while (current.startsWith(root) && current !== root) {
      try {
        if (fs.readdirSync(current).length > 0) break;
        await fs.promises.rmdir(current);
      } catch {
        break;
      }
      current = path.dirname(current);
    }
  }

  // --- misc helpers --------------------------------------------------------

  private static readXmlAttribute(xml: string, name: string): string | undefined {
    const match = xml.match(new RegExp(`${AppIdentityStudio.escapeRegExp(name)}\\s*=\\s*["']([^"']+)["']`, 'i'));
    return match ? match[1] : undefined;
  }

  private static readRel(projectPath: string, rel: string, project: (content: string) => string | undefined): string | undefined {
    try {
      const full = path.join(projectPath, rel);
      if (!fs.existsSync(full)) return undefined;
      return project(fs.readFileSync(full, 'utf8'));
    } catch {
      return undefined;
    }
  }

  private static relIfExists(projectPath: string, candidates: string[]): string | undefined {
    return candidates.find(rel => fs.existsSync(path.join(projectPath, rel)));
  }

  public static escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  public static escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  public static decodeXmlEntities(value: string): string {
    return value
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }

  public static escapeCpp(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  public static escapeC(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  public static escapeJson(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }
}
