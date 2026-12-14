import * as fs from 'fs';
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

/** One flavor (Android) or build configuration (iOS) and what it currently carries. */
export interface IdentityVariant {
  platform: IdentityPlatform;
  /** Android product flavor name, or iOS build configuration name. */
  name: string;
  currentAppId?: string;
  currentDisplayName?: string;
  /** True when the app id is written as a build variable the studio cannot resolve. */
  appIdFromVariable?: boolean;
  /** Where this variant's identity lives, relative to the project root. */
  files: string[];
  notes?: string;
}

/** A targeted change to one variant, leaving every other variant untouched. */
export interface VariantIdentityRequest {
  platform: IdentityPlatform;
  name: string;
  appId?: string;
  displayName?: string;
}

/** A single file the studio intends to change, shown to the user before apply. */
export interface PlannedEdit {
  platform: IdentityPlatform;
  /** Path relative to the project root, using forward slashes. */
  relativePath: string;
  /** What kind of change this is, for grouping in the UI. */
  kind: 'appId' | 'displayName' | 'labelReference';
  /** The value currently on disk ('' when the key is absent). */
  before: string;
  /** The value that will be written. */
  after: string;
  /** True when before === after; kept so the UI can show "unchanged". */
  noop: boolean;
  /** Set when the edit targets one flavor (Android) or build configuration (iOS). */
  variant?: string;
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
  /** Android product flavors / iOS build configurations discovered in the project. */
  variants?: IdentityVariant[];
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
  /**
   * A platform's own id and name, which override the shared pair for that
   * platform only. An empty or missing field falls back to the shared value.
   */
  platformOverrides?: Partial<Record<IdentityPlatform, { appId?: string; displayName?: string }>>;
  /** Android only: also rename Kotlin/Java source package folders. */
  renameAndroidSource?: boolean;
  /**
   * Targeted per-variant changes. Each entry rewrites only that flavor or build
   * configuration; variants not listed here are left exactly as they are.
   */
  variants?: VariantIdentityRequest[];
}

export interface ApplyIdentityResult {
  applied: PlannedEdit[];
  skipped: PlannedEdit[];
  renamedPaths: string[];
  backups: string[];
  warnings: string[];
  errors: string[];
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
        const appId = gradle ? AppIdentityStudio.extractBaseApplicationId(gradle) : undefined;
        const namespace = gradle ? AppIdentityStudio.extractNamespace(gradle) : undefined;
        const label = manifest ? AppIdentityStudio.extractAndroidLabel(manifest) : undefined;
        if (!gradlePath) warnings.push('android/app/build.gradle not found; Android applicationId cannot be detected.');
        return {
          platform,
          available: true,
          files,
          currentAppId: appId,
          currentNamespace: namespace,
          currentDisplayName: label,
          variants: gradle ? AppIdentityStudio.readAndroidFlavors(gradle, projectPath) : undefined
        };
      }
      case 'ios': {
        const pbxproj = read('ios/Runner.xcodeproj/project.pbxproj');
        const plist = read('ios/Runner/Info.plist');
        const bundleId = pbxproj ? AppIdentityStudio.extractBundleId(pbxproj) : undefined;
        const display = plist
          ? AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') ||
            AppIdentityStudio.extractPlistString(plist, 'CFBundleName')
          : undefined;
        return {
          platform,
          available: true,
          files,
          currentAppId: bundleId,
          currentDisplayName: display,
          variants: read('ios/Runner.xcodeproj/project.pbxproj')
            ? AppIdentityStudio.readIosConfigurations(read('ios/Runner.xcodeproj/project.pbxproj') as string)
            : undefined
        };
      }
      case 'macos': {
        const xcconfig = read('macos/Runner/Configs/AppInfo.xcconfig');
        const plist = read('macos/Runner/Info.plist');
        const bundleId = xcconfig ? AppIdentityStudio.extractXcconfigValue(xcconfig, 'PRODUCT_BUNDLE_IDENTIFIER') : undefined;
        const productName = xcconfig ? AppIdentityStudio.extractXcconfigValue(xcconfig, 'PRODUCT_NAME') : undefined;
        const display = productName ||
          (plist ? AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') || AppIdentityStudio.extractPlistString(plist, 'CFBundleName') : undefined);
        return {
          platform,
          available: true,
          files,
          currentAppId: bundleId,
          currentDisplayName: display,
          variants: read('macos/Runner.xcodeproj/project.pbxproj')
            ? AppIdentityStudio.readIosConfigurations(read('macos/Runner.xcodeproj/project.pbxproj') as string)
            : undefined
        };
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
    const pattern = /applicationId\s*(?:=)?\s*["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      const candidate = match[1].trim();
      if (candidate) return candidate;
    }
    return undefined;
  }

  /** The id the app is built with by default: defaultConfig, else outside flavors. */
  public static extractBaseApplicationId(content: string): string | undefined {
    const defaultConfig = AppIdentityStudio.findBlock(content, /defaultConfig\s*\{/);
    if (defaultConfig) {
      const body = content.slice(defaultConfig.bodyStart, defaultConfig.bodyEnd);
      const match = body.match(/applicationId\s*(?:=)?\s*["']([^"']+)["']/);
      if (match) return match[1].trim();
    }
    const flavors = AppIdentityStudio.findBlock(content, /productFlavors\s*\{/);
    const head = flavors ? content.slice(0, flavors.open) : content;
    const match = head.match(/applicationId\s*(?:=)?\s*["']([^"']+)["']/);
    return match ? match[1].trim() : undefined;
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

  /**
   * True when the manifest's label is a plain literal the studio may repoint at
   * @string/app_name: present, not already a reference, and not something a
   * build system fills in.
   */
  public static androidLabelIsRepointable(manifest: string): boolean {
    const application = manifest.match(/<application\b[^>]*>/i);
    if (!application) return false;
    const label = AppIdentityStudio.readXmlAttribute(application[0], 'android:label');
    if (!label) return false;
    return !label.startsWith('@') && !label.includes('${');
  }

  /** True when the manifest's label points at a string resource, not a literal. */
  public static androidLabelIsResourceRef(manifest: string): boolean {
    const application = manifest.match(/<application\b[^>]*>/i);
    if (!application) return false;
    const label = AppIdentityStudio.readXmlAttribute(application[0], 'android:label') || '';
    return label.startsWith('@');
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
  public static plan(request: ApplyIdentityRequest): PlannedEdit[] {
    const { projectPath } = request;
    const selected = new Set(request.platforms);
    const edits: PlannedEdit[] = [];

    const push = (platform: IdentityPlatform, rel: string, kind: PlannedEdit['kind'], before: string, after: string) => {
      edits.push({ platform, relativePath: rel, kind, before, after, noop: before === after });
    };

    // A platform may carry its own id and name; an empty field falls back to the
    // shared value, and if that is empty too the platform is left as it is.
    const overrides = request.platformOverrides || {};
    const forPlatform = (platform: IdentityPlatform) => {
      const own = overrides[platform] || {};
      return {
        appId: own.appId || request.appId,
        displayName: own.displayName || request.displayName
      };
    };

    if (selected.has('android')) {
    const effAndroid = forPlatform('android');
      const gradleRel = AppIdentityStudio.relIfExists(projectPath, ['android/app/build.gradle', 'android/app/build.gradle.kts']);
      if (gradleRel && effAndroid.appId) {
        push('android', gradleRel, 'appId', AppIdentityStudio.readRel(projectPath, gradleRel, c => AppIdentityStudio.extractBaseApplicationId(c) || '') || '', effAndroid.appId);
      }
      const manifestRel = 'android/app/src/main/AndroidManifest.xml';
      const stringsRel = 'android/app/src/main/res/values/strings.xml';
      let seededAppName = false;
      if (fs.existsSync(path.join(projectPath, manifestRel))) {
        const manifest = AppIdentityStudio.readRel(projectPath, manifestRel, c => c) || '';
        const currentPackage = AppIdentityStudio.readXmlAttribute(manifest, 'package') || '';
        if (effAndroid.appId && currentPackage) {
          push('android', manifestRel, 'appId', currentPackage, effAndroid.appId);
        }
        // A label that points at @string/app_name belongs to the resource, and a
        // flavor overrides it with resValue. Writing a literal here would kill
        // every per-flavor name, so the resource is the only thing that moves.
        const wantsVariantLabel = (request.variants || []).some(v => v.platform === 'android' && v.displayName);
        const labelNow = AppIdentityStudio.extractAndroidLabel(manifest) || '';
        if (effAndroid.displayName && !AppIdentityStudio.androidLabelIsResourceRef(manifest)) {
          push('android', manifestRel, 'displayName', labelNow, effAndroid.displayName);
        }
        // A per-flavor name only reaches the launcher when the manifest reads
        // the string resource. Repoint a plain literal, never a reference the
        // author chose for something else.
        if (wantsVariantLabel && AppIdentityStudio.androidLabelIsRepointable(manifest)) {
          push('android', manifestRel, 'labelReference', labelNow, '@string/app_name');
          // The manifest now reads a resource, so that resource has to exist or
          // Gradle fails with "resource string/app_name not found". Seed it with
          // the name the launcher shows today, so a build that sets no flavor
          // name keeps the name it already has.
          const stringsFull = path.join(projectPath, stringsRel);
          const existingAppName = fs.existsSync(stringsFull)
            ? AppIdentityStudio.readRel(projectPath, stringsRel, c => AppIdentityStudio.extractStringResource(c, 'app_name') || '') || ''
            : '';
          if (!existingAppName) {
            push('android', stringsRel, 'labelReference', '', effAndroid.displayName || labelNow);
            seededAppName = true;
          }
        }
      }
      // When the manifest points at @string/app_name, that resource is the
      // real label; keep it in sync so the launcher does not show a stale name.
      const manifestContent = fs.existsSync(path.join(projectPath, manifestRel))
        ? AppIdentityStudio.readRel(projectPath, manifestRel, c => c) || ''
        : '';
      const usesStringRef = /android:label\s*=\s*["']@string\/app_name["']/.test(manifestContent);
      if (effAndroid.displayName && !seededAppName && (usesStringRef || fs.existsSync(path.join(projectPath, stringsRel)))) {
        if (fs.existsSync(path.join(projectPath, stringsRel))) {
          push('android', stringsRel, 'displayName', AppIdentityStudio.readRel(projectPath, stringsRel, c => AppIdentityStudio.extractStringResource(c, 'app_name') || '') || '', effAndroid.displayName);
        }
      }
    }

    if (selected.has('ios')) {
    const effIos = forPlatform('ios');
      const pbxRel = 'ios/Runner.xcodeproj/project.pbxproj';
      if (fs.existsSync(path.join(projectPath, pbxRel)) && effIos.appId) {
        push('ios', pbxRel, 'appId', AppIdentityStudio.readRel(projectPath, pbxRel, AppIdentityStudio.extractBundleId) || '', effIos.appId);
      }
      const plistRel = 'ios/Runner/Info.plist';
      const wantsIosVariantLabel = (request.variants || []).some(v => v.platform === 'ios' && v.displayName);
      if (fs.existsSync(path.join(projectPath, plistRel)) && (effIos.displayName || wantsIosVariantLabel)) {
        const plist = AppIdentityStudio.readRel(projectPath, plistRel, c => c) || '';
        const before = AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') || '';
        if (effIos.displayName) {
          push('ios', plistRel, 'displayName', before, effIos.displayName);
        }
        // A per-configuration name reaches the app only when the plist reads
        // $(APP_DISPLAY_NAME). Repoint a plain literal, and give every other
        // configuration the name the plist carries today so nothing that was
        // not asked for changes. A variable the author wired for another reason
        // is left exactly as it is.
        if (wantsIosVariantLabel && before && !before.includes('$(') && !before.includes('${')) {
          push('ios', plistRel, 'labelReference', before, '$(APP_DISPLAY_NAME)');
          if (fs.existsSync(path.join(projectPath, pbxRel))) {
            push('ios', pbxRel, 'labelReference', '', effIos.displayName || before);
          }
        }
      }
    }

    if (selected.has('macos')) {
      const effMacos = forPlatform('macos');
      const xcconfigRel = 'macos/Runner/Configs/AppInfo.xcconfig';
      if (fs.existsSync(path.join(projectPath, xcconfigRel))) {
        const content = AppIdentityStudio.readRel(projectPath, xcconfigRel, c => c) || '';
        if (effMacos.appId) {
          push('macos', xcconfigRel, 'appId', AppIdentityStudio.extractXcconfigValue(content, 'PRODUCT_BUNDLE_IDENTIFIER') || '', effMacos.appId);
        }
        if (effMacos.displayName) {
          push('macos', xcconfigRel, 'displayName', AppIdentityStudio.extractXcconfigValue(content, 'PRODUCT_NAME') || '', effMacos.displayName);
        }
      }
      // The macOS test target keeps its identifier in the pbxproj, not the
      // xcconfig, and must follow the app id (`<id>.RunnerTests`).
      const macPbxRel = 'macos/Runner.xcodeproj/project.pbxproj';
      if (fs.existsSync(path.join(projectPath, macPbxRel)) && effMacos.appId) {
        const pbx = AppIdentityStudio.readRel(projectPath, macPbxRel, c => c) || '';
        const before = AppIdentityStudio.extractTestBundleId(pbx) || '';
        if (before) {
          // This file holds only the test target, and setBundleId keeps that
          // target's suffix. The plan has to name the same value the apply will
          // write, or the file reads as "still to change" after a clean apply.
          const after = /\.RunnerTests\s*$/.test(before) ? `${effMacos.appId}.RunnerTests` : effMacos.appId;
          push('macos', macPbxRel, 'appId', before, after);
        }
      }
    }

    // Targeted per-variant edits: only the named flavor / configuration moves.
    for (const variant of request.variants || []) {
      if (variant.platform === 'android') {
        const gradleRel = AppIdentityStudio.relIfExists(projectPath, ['android/app/build.gradle', 'android/app/build.gradle.kts']);
        if (!gradleRel) continue;
        const gradle = AppIdentityStudio.readRel(projectPath, gradleRel, c => c) || '';
        const flavor = AppIdentityStudio.readAndroidFlavors(gradle, projectPath).find(f => f.name === variant.name);
        if (!flavor) continue;
        if (variant.appId) {
          push('android', gradleRel, 'appId', flavor.currentAppId || '', variant.appId);
          edits[edits.length - 1].variant = variant.name;
        }
        if (variant.displayName) {
          // Keep the build script in step by dropping any resValue line this tool
          // wrote in an earlier version, and put the name where Android reads it.
          push('android', gradleRel, 'displayName', flavor.currentDisplayName || '', variant.displayName);
          edits[edits.length - 1].variant = variant.name;
          const flavorStringsRel = `android/app/src/${variant.name}/res/values/strings.xml`;
          const beforeName = fs.existsSync(path.join(projectPath, flavorStringsRel))
            ? AppIdentityStudio.readRel(projectPath, flavorStringsRel, c => AppIdentityStudio.extractStringResource(c, 'app_name') || '') || ''
            : '';
          push('android', flavorStringsRel, 'displayName', beforeName, variant.displayName);
          edits[edits.length - 1].variant = variant.name;
        }
      }
      if (variant.platform === 'ios') {
        const pbxRel = 'ios/Runner.xcodeproj/project.pbxproj';
        if (!fs.existsSync(path.join(projectPath, pbxRel))) continue;
        const pbx = AppIdentityStudio.readRel(projectPath, pbxRel, c => c) || '';
        if (!AppIdentityStudio.isUniqueIosConfiguration(pbx, variant.name)) continue;
        const config = AppIdentityStudio.readIosConfigurations(pbx).find(v => v.name === variant.name);
        if (!config) continue;
        if (variant.appId) {
          push('ios', pbxRel, 'appId', config.currentAppId || '', variant.appId);
          edits[edits.length - 1].variant = variant.name;
        }
        if (variant.displayName) {
          push('ios', pbxRel, 'displayName', config.currentDisplayName || '', variant.displayName);
          edits[edits.length - 1].variant = variant.name;
        }
      }
    }

    const effWindows = forPlatform('windows');
    if (selected.has('windows') && (effWindows.displayName || effWindows.appId)) {
      const rcRel = 'windows/runner/Runner.rc';
      if (fs.existsSync(path.join(projectPath, rcRel))) {
        if (effWindows.appId) {
          push('windows', rcRel, 'appId', AppIdentityStudio.readRel(projectPath, rcRel, c => AppIdentityStudio.extractRcValue(c, 'CompanyName') || '') || '', effWindows.appId);
        }
        if (effWindows.displayName) {
          push('windows', rcRel, 'displayName', AppIdentityStudio.readRel(projectPath, rcRel, c => AppIdentityStudio.extractRcValue(c, 'ProductName') || '') || '', effWindows.displayName);
        }
      }
      const cppRel = 'windows/runner/main.cpp';
      if (effWindows.displayName && fs.existsSync(path.join(projectPath, cppRel))) {
        push('windows', cppRel, 'displayName', AppIdentityStudio.readRel(projectPath, cppRel, c => AppIdentityStudio.extractCppWindowTitle(c) || '') || '', effWindows.displayName);
      }
    }

    const effLinux = forPlatform('linux');
    if (selected.has('linux')) {
      const cmakeRel = 'linux/CMakeLists.txt';
      if (fs.existsSync(path.join(projectPath, cmakeRel)) && effLinux.appId) {
        push('linux', cmakeRel, 'appId', AppIdentityStudio.readRel(projectPath, cmakeRel, c => AppIdentityStudio.extractLinuxApplicationId(c) || '') || '', effLinux.appId);
      }
      const ccRel = 'linux/runner/my_application.cc';
      if (fs.existsSync(path.join(projectPath, ccRel)) && effLinux.displayName) {
        push('linux', ccRel, 'displayName', AppIdentityStudio.readRel(projectPath, ccRel, c => AppIdentityStudio.extractGtkWindowTitle(c) || '') || '', effLinux.displayName);
      }
    }

    const effWeb = forPlatform('web');
    if (selected.has('web') && effWeb.displayName) {
      const manifestRel = 'web/manifest.json';
      if (fs.existsSync(path.join(projectPath, manifestRel))) {
        push('web', manifestRel, 'displayName', AppIdentityStudio.readRel(projectPath, manifestRel, c => AppIdentityStudio.extractJsonString(c, 'short_name') || AppIdentityStudio.extractJsonString(c, 'name') || '') || '', effWeb.displayName);
      }
      const htmlRel = 'web/index.html';
      if (fs.existsSync(path.join(projectPath, htmlRel))) {
        push('web', htmlRel, 'displayName', AppIdentityStudio.readRel(projectPath, htmlRel, c => AppIdentityStudio.extractHtmlTitle(c) || '') || '', effWeb.displayName);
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
    // Each platform writes the id it will actually use: its own when it has one,
    // the shared value otherwise. Validate that value, not just the shared pair.
    for (const platform of request.platforms) {
      const own = (request.platformOverrides || {})[platform] || {};
      const appId = own.appId || request.appId;
      const displayName = own.displayName || request.displayName;
      if (appId && !AppIdentityStudio.isValidBundleIdForPlatforms(appId, [platform])) {
        result.errors.push(`${platform}: ${AppIdentityStudio.describeBundleIdProblem(appId, [platform]) || 'Invalid application id.'}`);
        return result;
      }
      if (displayName) {
        const check = AppIdentityStudio.validateDisplayName(displayName);
        if (!check.valid) {
          result.errors.push(`${platform}: ${check.error || 'Invalid display name.'}`);
          return result;
        }
      }
    }

    const edits = AppIdentityStudio.plan(request);
    const { projectPath } = request;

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

    for (const [rel, fileEdits] of byFile) {
      const full = path.join(projectPath, rel);
      try {
        let original: string;
        try {
          original = await fs.promises.readFile(full, 'utf8');
        } catch (readError) {
          // The manifest was just pointed at @string/app_name in a project that
          // has no values/strings.xml yet (the Flutter default). Creating the
          // file is the difference between a working build and a broken one.
          const seedOnly = /(^|\/)res\/values\/strings\.xml$/.test(rel) &&
            fileEdits.length > 0 &&
            fileEdits.every(edit => edit.kind === 'labelReference' || edit.kind === 'displayName');
          if (!seedOnly) throw readError;
          original = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
        }
        let next = original;
        for (const edit of fileEdits) {
          next = AppIdentityStudio.applyEditToContent(next, edit, request.displayName);
        }
        if (next === original) {
          fileEdits.forEach(edit => result.skipped.push(edit));
          continue;
        }
        // A flavor resource file lives in a directory that may not exist yet.
        await fs.promises.mkdir(path.dirname(full), { recursive: true });
        const backup = await backupBeforeWrite(full);
        if (backup) result.backups.push(path.relative(projectPath, backup).replace(/\\/g, '/'));
        await fs.promises.writeFile(full, next, 'utf8');
        fileEdits.forEach(edit => result.applied.push(edit));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push(`${rel}: ${message}`);
      }
    }

    // Android source-package folder rename runs after config is written.
    if (request.renameAndroidSource && request.appId && request.platforms.includes('android')) {
      try {
        const renamed = await AppIdentityStudio.renameAndroidSource(projectPath, request.appId);
        result.renamedPaths.push(...renamed);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result.warnings.push(`Android source rename skipped: ${message}`);
      }
    }

    return result;
  }

  /** Applies a single planned edit to in-memory file content. */
  public static applyEditToContent(content: string, edit: PlannedEdit, displayName?: string): string {
    const { relativePath, kind } = edit;

    if (relativePath.endsWith('AndroidManifest.xml') && kind === 'labelReference') {
      return AppIdentityStudio.setAndroidLabelReference(content, '@string/app_name');
    }
    if (relativePath.endsWith('AndroidManifest.xml')) {
      // AGP 8+ ignores a source `package=` attribute and warns; the namespace in
      // build.gradle[.kts] is the real source of truth. Drop the stale attribute
      // rather than rewrite it, so the manifest stops contradicting the build.
      if (kind === 'appId') return AppIdentityStudio.removeManifestPackage(content);
      return AppIdentityStudio.setAndroidLabel(content, edit.after);
    }
    if (/(^|\/)strings\.xml$/.test(relativePath)) {
      return AppIdentityStudio.setStringResource(content, 'app_name', edit.after);
    }
    if (relativePath.endsWith('build.gradle') || relativePath.endsWith('build.gradle.kts')) {
      if (edit.variant) {
        const change: { appId?: string; displayName?: string } = {};
        if (kind === 'appId') change.appId = edit.after;
        else change.displayName = edit.after;
        return AppIdentityStudio.setFlavorIdentity(content, edit.variant, change);
      }
      return AppIdentityStudio.setBaseApplicationId(content, edit.after);
    }
    if (relativePath.endsWith('project.pbxproj')) {
      if (edit.variant) {
        return kind === 'displayName'
          ? AppIdentityStudio.setConfigurationDisplayName(content, edit.variant, edit.after)
          : AppIdentityStudio.setConfigurationBundleId(content, edit.variant, edit.after);
      }
      if (kind === 'labelReference') return AppIdentityStudio.seedIosDisplayNameVariable(content, edit.after);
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
      // The Windows company field follows the app id; the product fields follow
      // the display name.
      if (kind === 'appId') return AppIdentityStudio.setRcValue(content, 'CompanyName', edit.after);
      return AppIdentityStudio.setWindowsResourceName(content, edit.after);
    }
    if (relativePath.endsWith('main.cpp')) {
      return content.replace(/window\.Create\(\s*L"[^"]*"/, `window.Create(L"${AppIdentityStudio.escapeCpp(edit.after)}"`);
    }
    if (relativePath.endsWith('CMakeLists.txt')) {
      return content.replace(/(set\s*\(\s*APPLICATION_ID\s+")[^"]*(")/, `$1${edit.after}$2`);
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

  // --- writers (pure, exported for tests) ---------------------------------

  /**
   * Rewrites both `namespace` and `applicationId` in a Groovy or Kotlin DSL
   * build script. The two must stay in lockstep with the Kotlin/Java source
   * package tree, so `namespace` is rewritten whenever it is present; an
   * `applicationIdSuffix` is deliberately left alone (it is a flavor choice).
   */
  public static setApplicationId(content: string, value: string): string {
    let next = content.replace(/(applicationId\s*(?:=)?\s*["'])[^"']*(["'])/g, `$1${value}$2`);
    // `namespace` only — never touch `applicationIdSuffix` (different key).
    next = next.replace(/(\bnamespace\s*(?:=)?\s*["'])[^"']*(["'])/g, `$1${value}$2`);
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
        // Accept either a bare app id or an already-suffixed test id, so a plan
        // that names the test target's own value cannot double the suffix.
        const base = /\.RunnerTests\s*$/.test(value) ? value.replace(/\.RunnerTests\s*$/, '') : value;
        const isTests = /\.RunnerTests\s*$/.test(current);
        const next = isTests ? `${base}.RunnerTests` : base;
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

  /** Points the application's android:label at a string resource. */
  public static setAndroidLabelReference(content: string, reference: string): string {
    const application = content.match(/<application\b[^>]*>/i);
    if (!application) return content;
    const tag = application[0].replace(/android:label\s*=\s*["'][^"']*["']/, `android:label="${reference}"`);
    return content.replace(application[0], tag);
  }

  public static setAndroidLabel(content: string, value: string): string {
    const escaped = AppIdentityStudio.escapeXml(value);
    const application = content.match(/<application\b[^>]*>/i);
    if (application) {
      let tag = application[0];
      if (/android:label\s*=\s*["'][^"']*["']/.test(tag)) {
        tag = tag.replace(/android:label\s*=\s*["'][^"']*["']/, `android:label="${escaped}"`);
      } else {
        tag = tag.replace(/<application\b/, `<application android:label="${escaped}"`);
      }
      return content.replace(application[0], tag);
    }
    // No <application> tag: leave untouched rather than corrupt the manifest.
    return content;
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
   */
  public static async renameAndroidSource(projectPath: string, newAppId: string): Promise<string[]> {
    const roots = [
      path.join(projectPath, 'android', 'app', 'src', 'main', 'kotlin'),
      path.join(projectPath, 'android', 'app', 'src', 'main', 'java')
    ];
    const renamed: string[] = [];

    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      const candidates = AppIdentityStudio.findPackageDirs(root);
      for (const dir of candidates) {
        await AppIdentityStudio.movePackageDir(dir, root, newAppId, renamed);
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
    renamed: string[]
  ): Promise<void> {
    const relative = path.relative(root, dir).split(path.sep);
    // Only rewrite when the existing tree looks like a reverse-DNS package.
    if (relative.length < 2) return;
    const oldAppId = relative.join('.');
    if (oldAppId === newAppId) return;

    const target = path.join(root, ...newAppId.split('.'));
    if (fs.existsSync(target)) return; // never merge into an existing package

    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.rename(dir, target);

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
    let parent = path.dirname(dir);
    while (parent.startsWith(root) && parent !== root) {
      try {
        if (fs.readdirSync(parent).length === 0) {
          await fs.promises.rmdir(parent);
          parent = path.dirname(parent);
        } else {
          break;
        }
      } catch {
        break;
      }
    }

    renamed.push(path.relative(path.dirname(root), target).replace(/\\/g, '/'));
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

  // --- variant discovery: Android flavors, iOS build configurations --------

  /** Index of the `}` that closes the block opened at `openIndex`, or -1. */
  private static blockEnd(content: string, openIndex: number): number {
    let depth = 0;
    for (let i = openIndex; i < content.length; i += 1) {
      const ch = content[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  /** The `{ ... }` body of the first `header {` block, and where it sits. */
  private static findBlock(
    content: string,
    header: RegExp
  ): { bodyStart: number; bodyEnd: number; open: number; close: number } | null {
    const match = header.exec(content);
    if (!match) return null;
    const open = content.indexOf('{', match.index + match[0].length - 1);
    if (open < 0) return null;
    const close = AppIdentityStudio.blockEnd(content, open);
    if (close < 0) return null;
    return { bodyStart: open + 1, bodyEnd: close, open, close };
  }

  /**
   * Android product flavors, with the id and label each one carries.
   *
   * Handles both DSLs: `dev { ... }` in Groovy and `create("dev") { ... }` or
   * `register("dev") { ... }` in Kotlin DSL. A flavor that inherits the base id
   * (no applicationId of its own) reports no currentAppId.
   */
  /**
   * Reads the product flavors a build script declares. When the project path is
   * given, a flavor's launcher name is read from the resource file it lives in
   * (src/<flavor>/res/values/strings.xml) and only falls back to a resValue line,
   * so the UI shows the name the device will actually show.
   */
  public static readAndroidFlavors(gradle: string, projectPath?: string): IdentityVariant[] {
    const flavors = AppIdentityStudio.findBlock(gradle, /productFlavors\s*\{/);
    if (!flavors) return [];
    const body = gradle.slice(flavors.bodyStart, flavors.bodyEnd);
    const out: IdentityVariant[] = [];
    const header = /(?:create|register|maybeCreate)\s*\(\s*["']([\w.-]+)["']\s*\)\s*\{|(?:^|\n)[ \t]*([A-Za-z_][\w.-]*)[ \t]*\{/g;
    let match: RegExpExecArray | null;
    while ((match = header.exec(body)) !== null) {
      const name = (match[1] || match[2] || '').trim();
      if (!name) continue;
      const openInBody = body.indexOf('{', match.index + match[0].length - 1);
      if (openInBody < 0) continue;
      const closeInBody = AppIdentityStudio.blockEnd(body, openInBody);
      if (closeInBody < 0) continue;
      const flavorBody = body.slice(openInBody + 1, closeInBody);
      const idMatch = flavorBody.match(/applicationId\s*(?:=)?\s*["']([^"']+)["']/);
      const suffixMatch = flavorBody.match(/applicationIdSuffix\s*(?:=)?\s*["']([^"']+)["']/);
      const labelMatch = flavorBody.match(
        /resValue\s*\(?\s*["']string["']\s*,\s*["']app_name["']\s*,\s*["']([^"']*)["']/
      );
      let displayName = labelMatch ? labelMatch[1] : undefined;
      if (projectPath) {
        const flavorStrings = path.join(projectPath, 'android', 'app', 'src', name, 'res', 'values', 'strings.xml');
        if (fs.existsSync(flavorStrings)) {
          const fromFile = AppIdentityStudio.extractStringResource(fs.readFileSync(flavorStrings, 'utf8'), 'app_name');
          if (fromFile) displayName = fromFile;
        }
      }
      out.push({
        platform: 'android',
        name,
        currentAppId: idMatch ? idMatch[1] : undefined,
        currentDisplayName: displayName,
        files: ['android/app/build.gradle'],
        notes: suffixMatch ? `applicationIdSuffix ${suffixMatch[1]}` : undefined
      });
      header.lastIndex = openInBody + (closeInBody - openInBody);
    }
    return out;
  }

  /** The text of a block that sits at its own nesting level, nested blocks removed. */
  private static directContent(content: string, open: number, close: number): string {
    let out = '';
    let depth = 0;
    for (let i = open + 1; i < close; i += 1) {
      const ch = content[i];
      if (ch === '{') { depth += 1; continue; }
      if (ch === '}') { depth -= 1; continue; }
      if (depth === 0) out += ch;
    }
    return out;
  }

  /** The `{ ... }` range of the XCBuildConfiguration block named `name`, if any. */
  public static findIosConfigurationBlock(pbx: string, name: string): { open: number; close: number } | null {
    const nameRe = new RegExp(`name\\s*=\\s*${AppIdentityStudio.escapeRegExp(name)}\\s*;`, 'g');
    let match: RegExpExecArray | null;
    while ((match = nameRe.exec(pbx)) !== null) {
      // Every `= {` before the name, outermost first. The configuration is the
      // first one whose own level carries both the isa and this name; the
      // top-level objects block carries neither at its own level.
      let idx = pbx.indexOf('= {');
      while (idx >= 0 && idx < match.index) {
        const open = pbx.indexOf('{', idx);
        const close = AppIdentityStudio.blockEnd(pbx, open);
        if (close > match.index) {
          const own = AppIdentityStudio.directContent(pbx, open, close);
          if (/isa\s*=\s*XCBuildConfiguration/.test(own) && own.includes(match[0])) {
            return { open, close };
          }
        }
        idx = pbx.indexOf('= {', idx + 1);
      }
    }
    return null;
  }

  /**
   * iOS build configurations that carry a bundle id of their own.
   *
   * A configuration name that appears on more than one target (Flutter's stock
   * Debug/Release/Profile exist on Runner and RunnerTests) is reported as
   * ambiguous: the studio will not guess which target the user meant.
   */
  public static readIosConfigurations(pbx: string): IdentityVariant[] {
    const out: IdentityVariant[] = [];
    let idx = pbx.indexOf('= {');
    while (idx >= 0) {
      const open = pbx.indexOf('{', idx);
      if (open < 0) break;
      const close = AppIdentityStudio.blockEnd(pbx, open);
      if (close < 0) break;
      const own = AppIdentityStudio.directContent(pbx, open, close);
      if (/isa\s*=\s*XCBuildConfiguration/.test(own)) {
        const nameMatch = own.match(/name\s*=\s*([A-Za-z0-9_.-]+)\s*;/);
        const block = pbx.slice(open, close);
        const idMatch = block.match(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?([^";\r\n]*)"?\s*;/);
        if (nameMatch && idMatch) {
          const labelMatch = block.match(/APP_DISPLAY_NAME\s*=\s*"?([^";\r\n]*)"?\s*;/);
          const value = idMatch[1].trim();
          const isVariable = value.includes('$(');
          out.push({
            platform: 'ios',
            name: nameMatch[1],
            currentAppId: isVariable ? undefined : value,
            currentDisplayName: labelMatch ? labelMatch[1].trim() : undefined,
            appIdFromVariable: isVariable,
            files: ['ios/Runner.xcodeproj/project.pbxproj'],
            notes: isVariable ? `bundle id comes from ${value}` : undefined
          });
        }
      }
      idx = pbx.indexOf('= {', idx + 1);
    }
    return out;
  }

  /** True when a configuration name is unique among the blocks that carry an id. */
  public static isUniqueIosConfiguration(pbx: string, name: string): boolean {
    return AppIdentityStudio.readIosConfigurations(pbx).filter(v => v.name === name).length === 1;
  }

  // --- targeted writers ----------------------------------------------------

  /**
   * Sets the app id the app is built with by default: the `defaultConfig` block
   * when there is one, and `namespace` at the android block level. Product
   * flavors are left alone - they carry their own ids.
   */
  public static setBaseApplicationId(content: string, value: string): string {
    let next = content;
    const defaultConfig = AppIdentityStudio.findBlock(next, /defaultConfig\s*\{/);
    if (defaultConfig) {
      const body = next.slice(defaultConfig.bodyStart, defaultConfig.bodyEnd);
      const patched = body.replace(/(applicationId\s*(?:=)?\s*["'])[^"']*(["'])/, `$1${value}$2`);
      next = next.slice(0, defaultConfig.bodyStart) + patched + next.slice(defaultConfig.bodyEnd);
    } else {
      // No defaultConfig: the first id outside productFlavors is the base one.
      const flavors = AppIdentityStudio.findBlock(next, /productFlavors\s*\{/);
      const idRe = /(applicationId\s*(?:=)?\s*["'])[^"']*(["'])/;
      const head = flavors ? next.slice(0, flavors.open) : next;
      const match = idRe.exec(head);
      if (match) {
        const at = match.index;
        next = next.slice(0, at) + match[0].replace(idRe, `$1${value}$2`) + next.slice(at + match[0].length);
      }
    }
    return next.replace(/(\bnamespace\s*(?:=)?\s*["'])[^"']*(["'])/, `$1${value}$2`);
  }

  /**
   * Rewrites one flavor's id and/or label, leaving every other flavor and the
   * base config untouched. The label is written as `resValue "string",
   * "app_name"`, which is what a per-flavor launcher name reads.
   */
  public static setFlavorIdentity(
    content: string,
    flavor: string,
    change: { appId?: string; displayName?: string }
  ): string {
    const flavors = AppIdentityStudio.findBlock(content, /productFlavors\s*\{/);
    if (!flavors) return content;
    const body = content.slice(flavors.bodyStart, flavors.bodyEnd);
    const header = new RegExp(
      `(?:create|register|maybeCreate)\\s*\\(\\s*["']${AppIdentityStudio.escapeRegExp(flavor)}["']\\s*\\)\\s*\\{|(?:^|\\n)[ \\t]*${AppIdentityStudio.escapeRegExp(flavor)}[ \\t]*\\{`
    );
    const found = header.exec(body);
    if (!found) return content;
    const openInBody = body.indexOf('{', found.index + found[0].length - 1);
    const closeInBody = AppIdentityStudio.blockEnd(body, openInBody);
    if (openInBody < 0 || closeInBody < 0) return content;
    let flavorBody = body.slice(openInBody + 1, closeInBody);
    // `create("x") {` is Kotlin DSL; `x {` is Groovy.
    const kotlin = /(?:create|register|maybeCreate)\s*\(/.test(found[0]);
    if (change.appId) {
      if (/applicationId\s*(?:=)?\s*["']/.test(flavorBody)) {
        flavorBody = flavorBody.replace(/(applicationId\s*(?:=)?\s*["'])[^"']*(["'])/, `$1${change.appId}$2`);
      } else {
        const indent = (flavorBody.match(/\n([ \t]+)\S/) || [, '            '])[1] as string;
        flavorBody = `\n${indent}applicationId = "${change.appId}"` + flavorBody;
      }
    }
    if (change.displayName) {
      // The name itself goes into android/app/src/<flavor>/res/values/strings.xml.
      // It used to be written as `resValue "string", "app_name"` here, but AGP 9
      // with the legacy DSL refuses to configure a flavor that carries custom
      // resource values ("Product Flavor dev contains custom resource values, but
      // the feature is disabled"), so any line this tool wrote before is removed.
      flavorBody = flavorBody.replace(/\n[ \t]*resValue\s*\(?\s*["']string["']\s*,\s*["']app_name["'][^\n]*\n?/g, '\n');
    }
    return content.slice(0, flavors.bodyStart + openInBody + 1) + flavorBody + content.slice(flavors.bodyStart + closeInBody);
  }

  /**
   * Gives every build configuration that carries a bundle id the
   * APP_DISPLAY_NAME build setting, without touching one that already has it.
   * This is what keeps the plist's `$(APP_DISPLAY_NAME)` from rendering as a
   * literal for the configurations nobody named.
   */
  public static seedIosDisplayNameVariable(content: string, baseValue: string): string {
    const inserts: number[] = [];
    let idx = content.indexOf('= {');
    while (idx >= 0) {
      const open = content.indexOf('{', idx);
      if (open < 0) break;
      const close = AppIdentityStudio.blockEnd(content, open);
      if (close < 0) break;
      const block = content.slice(open, close);
      if (/isa\s*=\s*XCBuildConfiguration/.test(block) &&
          /PRODUCT_BUNDLE_IDENTIFIER\s*=/.test(block) &&
          !/APP_DISPLAY_NAME\s*=/.test(block)) {
        const settings = block.search(/buildSettings\s*=\s*\{/);
        if (settings >= 0) {
          inserts.push(open + settings + block.slice(settings).indexOf('{') + 1);
        }
      }
      idx = content.indexOf('= {', idx + 1);
    }
    let out = content;
    for (const at of inserts.sort((a, b) => b - a)) {
      out = out.slice(0, at) + `\n\t\t\t\tAPP_DISPLAY_NAME = "${baseValue}";` + out.slice(at);
    }
    return out;
  }

  /**
   * Sets APP_DISPLAY_NAME on one named build configuration. The app's Info.plist
   * has to read `$(APP_DISPLAY_NAME)` for the name to reach the home screen;
   * `iosPlistUsesDisplayNameVariable` reports whether it does.
   */
  public static setConfigurationDisplayName(content: string, config: string, value: string): string {
    if (!AppIdentityStudio.isUniqueIosConfiguration(content, config)) return content;
    const range = AppIdentityStudio.findIosConfigurationBlock(content, config);
    if (!range) return content;
    const block = content.slice(range.open, range.close);
    const patched = /APP_DISPLAY_NAME\s*=\s*"?/.test(block)
      ? block.replace(/(APP_DISPLAY_NAME\s*=\s*"?)[^";\r\n]*("?\s*;)/, `$1${value}$2`)
      : block.replace(/(buildSettings\s*=\s*\{)/, `$1\n\t\t\t\tAPP_DISPLAY_NAME = "${value}";`);
    return content.slice(0, range.open) + patched + content.slice(range.close);
  }

  /** True when the iOS Info.plist takes its display name from APP_DISPLAY_NAME. */
  public static iosPlistUsesDisplayNameVariable(projectPath: string): boolean {
    try {
      const plist = fs.readFileSync(path.join(projectPath, 'ios', 'Runner', 'Info.plist'), 'utf8');
      const value = AppIdentityStudio.extractPlistString(plist, 'CFBundleDisplayName') || '';
      return value.includes('$(APP_DISPLAY_NAME)') || value.includes('${APP_DISPLAY_NAME}');
    } catch {
      return false;
    }
  }

  /**
   * Rewrites the bundle id of one named build configuration, and only that one.
   * Returns the content unchanged when the name is ambiguous across targets.
   */
  public static setConfigurationBundleId(content: string, config: string, value: string): string {
    if (!AppIdentityStudio.isUniqueIosConfiguration(content, config)) return content;
    const range = AppIdentityStudio.findIosConfigurationBlock(content, config);
    if (!range) return content;
    const block = content.slice(range.open, range.close);
    const patched = block.replace(
      /(PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?)[^";\r\n]*("?\s*;)/,
      `$1${value}$2`
    );
    return content.slice(0, range.open) + patched + content.slice(range.close);
  }


}
