# iOS & macOS App Identity — Authoritative Reference

Rewriting the **bundle identifier** and **display name** of a `flutter create`-generated
iOS and macOS app. Every claim below is grounded in one of:

- The literal `flutter create` templates on disk:
  `C:\src\flutter\packages\flutter_tools\templates\app\{ios.tmpl,macos.tmpl}`
  (Flutter **3.47.5**, stable channel, revision `6a19cca564`).
- Flutter tool source: `C:\src\flutter\packages\flutter_tools\lib\src\commands\{create.dart,create_base.dart}`,
  `...\lib\src\base\utils.dart`, `...\lib\src\xcode_project.dart`, `...\lib\src\build_ios.dart`.
- Apple docs: *Core Foundation Keys* Info.plist reference and the Xcode *Build settings reference*.
- Flutter docs: *Build and release a macOS app*, *Build and release an iOS app*.

> **Version flag.** Template line numbers and the exact default values are from Flutter
> 3.47.5 (`flutter create` templates). Older Flutter releases differ in ways called out
> inline. Apple key semantics and character rules are stable.

---

## 0. How the default values are derived (`flutter create`)

Both platforms get their default identifier from the **same** generator, so a freshly
created project has **identical** iOS and macOS bundle ids:

```dart
// create_base.dart:595
static String createUTIIdentifier(String organization, String name) {
  name = camelCase(name);
  var tmpIdentifier = '$organization.$name';
  final disallowed = RegExp(r'[^a-zA-Z0-9\-\.\u0080-\uffff]+');
  tmpIdentifier = tmpIdentifier.replaceAll(disallowed, '');
  // It must have at least two segments (one or more dots).
  final List<String> segments = tmpIdentifier.split('.')
      .where((String segment) => segment.isNotEmpty).toList();
  while (segments.length < 2) {
    segments.add('untitled');
  }
  return segments.join('.');
}
```

- Default organization: **`com.example`** (`create.dart:59`, help text `defaultsTo: 'com.example'`).
- `iosIdentifier` and `macosIdentifier` are both assigned `createUTIIdentifier(org, projectName)`
  (`create.dart:788`, `create.dart:792`) → default `com.example.<camelCasedProjectName>`.
- `camelCase` (`utils.dart:24`) only removes underscores and upper-cases the following char,
  so `my_app` → `myApp`, and the default id becomes `com.example.myApp`.
- iOS default fallback when reading metadata: `com.example.${appName}` (`xcode_project.dart:1184`,
  `project.dart:984`).

**Flutter itself refuses to silently ship the default id:** `flutter build ios` warns
`Your application still contains the default "com.example" bundle identifier.`
when `Bundle Identifier` starts with `com.example` (`build_ios.dart:461-466`).

---

## iOS

### iOS · Bundle identifier

**1. `ios/Runner.xcodeproj/project.pbxproj` — `PRODUCT_BUNDLE_IDENTIFIER`**

Template line numbers from `ios.tmpl/Runner.xcodeproj/project.pbxproj.tmpl`
(Flutter 3.47.5). **7 occurrences**, across **two** targets:

| Line | Configuration (block `name =`) | Target | Value |
|------|-------------------------------|--------|-------|
| 409 | Profile | Runner (app) | `{{iosIdentifier}}` |
| 425 | Debug | RunnerTests | `{{iosIdentifier}}.RunnerTests` |
| 442 | Release | RunnerTests | `{{iosIdentifier}}.RunnerTests` |
| 457 | Profile | RunnerTests | `{{iosIdentifier}}.RunnerTests` |
| 593 | Debug | Runner (app) | `{{iosIdentifier}}` |
| 618 | Release | Runner (app) | `{{iosIdentifier}}` |

- **Runner app target = 3 configs** (Debug 593, Release 618, Profile 409).
- **RunnerTests target = 3 configs** (Debug 425, Release 442, Profile 457).
- Total = **6** identifier entries. (The 7th regex hit in some greps is `PRODUCT_NAME`,
  not the identifier.)

Exact syntax (each is its own line inside a `buildSettings = { ... };` dict):

```
PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;
PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;
```

Standard Flutter template values for a project named `my_app` created with default `--org`:

```
com.example.myApp                 # Runner (all 3 configs)
com.example.myApp.RunnerTests     # RunnerTests (all 3 configs)
```

- **A naive single-occurrence replace is wrong.** `String.replaceFirst`, or any non-global
  regex, changes only the first hit — typically the **Profile/Runner** or the **Debug/RunnerTests**
  entry depending on ordering — leaving the app building with a **mixed** identity or leaving
  the test host pointed at the old id. You must replace **all** occurrences, and you must
  treat the **`.RunnerTests` suffix as a distinct value**, not as part of the app id.
- **Does a rename need to preserve the `.RunnerTests` suffix?** Yes. `RunnerTests` is a
  **separate target** with its own `TEST_HOST`, and the convention is
  `<appBundleId>.RunnerTests`. When you change the app id, rewrite the tests target to
  `"<newAppId>.RunnerTests"`. Do **not** collapse it to just `<newAppId>` (duplicate identity)
  and do **not** drop the tests target's entry (it would keep the stale old id).
- **Per-target / per-config differences** are real: in a *flavored* project the value is a
  build variable and each config differs, e.g. `$(PRODUCT_BUNDLE_IDENTIFIER_FREE)` /
  `$(PRODUCT_BUNDLE_IDENTIFIER_PAID)` (see Flutter flavors doc). A correct writer must be
  **config-aware** and must not blindly overwrite an entry that is a `$(...)` variable reference.

**2. Which exactly are Debug / Release / Profile?** Answered by the table above. Order inside the
pbxproj is: Profile(Runner) → Debug/Release/Profile(RunnerTests) → Debug/Release(Runner).
Never assume file order equals Debug→Release→Profile.

**3. Setting the id via `.xcconfig`?** On **iOS, no** — the app's
`PRODUCT_BUNDLE_IDENTIFIER` is defined **inline in the pbxproj**, not in any xcconfig.
Apple's Xcode inheritance order is: *project build settings → target build settings →
xcconfig `baseConfigurationReference`*, where a `baseConfigurationReference` provides
**defaults** that inline target settings **override**. The Flutter iOS xcconfigs are:

```
ios/Flutter/Debug.xcconfig     ->  #include "Generated.xcconfig"
ios/Flutter/Release.xcconfig   ->  #include "Generated.xcconfig"
```

`Generated.xcconfig` is **auto-generated by Flutter** on every build
(`FLUTTER_*`, `EXCLUDED_ARCHS`, **no bundle id**) — never hand-edit it, and it is not a
place to set the bundle id. (An advanced user *could* add
`PRODUCT_BUNDLE_IDENTIFIER = ...` to a new user xcconfig and delete the inline entries, but
**stock Flutter iOS does not**, so the extension's authoritative iOS source is the pbxproj.)

### iOS · Display name

**1. `ios/Runner/Info.plist` — `CFBundleDisplayName` vs `CFBundleName`**

Literal Flutter 3.47.5 template (`ios.tmpl/Runner/Info.plist.tmpl`) — both keys are
**literal strings**, not `$(PRODUCT_NAME)`:

```xml
<key>CFBundleDisplayName</key>
<string>{{titleCaseProjectName}}</string>
<key>CFBundleName</key>
<string>{{projectName}}</string>
```

- For project `my_app`: `CFBundleDisplayName = My App` (title-cased),
  `CFBundleName = my_app`.
- **Which iOS shows on the Home screen?** iOS uses **`CFBundleDisplayName`** when present;
  `CFBundleName` is the fallback. Apple (Core Foundation Keys): *`CFBundleDisplayName`
  … the user-visible name of the bundle; used by Siri and visible on the Home screen in iOS*;
  *`CFBundleName` … may be displayed … in the absence of a value for `CFBundleDisplayName`*.
- **Version flag / pitfall:** on iOS the Home-screen label is also constrained by icon-name
  length; and if you localize `CFBundleDisplayName`, Apple instructs you to localize
  `CFBundleName` too.
- Note `CFBundleIdentifier` in this plist is `$(PRODUCT_BUNDLE_IDENTIFIER)` — iOS gets its id
  from the **build setting**, not from a literal in the plist. So changing the display name
  is plist-only; changing the id is pbxproj-only.

**2. `ios/Runner.xcodeproj/project.pbxproj` — `PRODUCT_NAME`**

Every app/tests config has:

```
PRODUCT_NAME = "$(TARGET_NAME)";
```

`$(TARGET_NAME)` is `Runner` (or `RunnerTests`). `PRODUCT_NAME` drives `CFBundleName`
**only if** the plist used `$(PRODUCT_NAME)` — but the Flutter iOS template sets
`CFBundleName` to a **literal project name**, so `PRODUCT_NAME` does **not** feed the iOS
display name in a stock project. Do not attempt to change the iOS app name via
`PRODUCT_NAME`; change the plist literals (and note the executable/storyboard names depend
on the target name `Runner`, which should **not** be renamed).

**3. `InfoPlist.strings` localization**

- **Not present** in the Flutter template (`Get-ChildItem` for `*.strings` under the
  templates returns nothing). Localization is opt-in. If a project adds it, each locale lives
  at `ios/Runner/<lang>.lproj/InfoPlist.strings` and contains:
  ```
  "CFBundleDisplayName" = "Localized Name";
  "CFBundleName" = "Localized Name";
  ```
  A rewriter should **detect and offer/flag** these but not invent them.
- Apple: if you localize `CFBundleDisplayName`, include a localized `CFBundleName` as well.

**4. Is there a "Display Name" build setting?**

- Xcode's iOS **General → Identity → Display Name** field maps to the generated key
  **`INFOPLIST_KEY_CFBundleDisplayName`**, used only when `GENERATE_INFOPLIST_FILE = YES`.
  The Flutter **Runner app** target sets `GENERATE_INFOPLIST_FILE` **implicitly via a real
  `INFOPLIST_FILE = Runner/Info.plist`**, so the display name is read from that file, **not**
  from an `INFOPLIST_KEY_*` setting. (The **RunnerTests** target *does* use
  `GENERATE_INFOPLIST_FILE = YES`, but tests have no user-facing display name.)
- **Pitfall:** if a project was migrated to `GENERATE_INFOPLIST_FILE = YES` for the app
  target, then `INFOPLIST_KEY_CFBundleDisplayName` becomes authoritative and editing
  `Info.plist` alone would be ignored. Detect which mode the target uses before writing.

---

## macOS

### macOS · Bundle identifier

**1. `macos/Runner/Configs/AppInfo.xcconfig` — the single source of truth**

Literal Flutter 3.47.5 template (`macos.tmpl/Runner/Configs/AppInfo.xcconfig.tmpl`):

```
// Application-level settings for the Runner target.
//
// This may be replaced with something auto-generated from metadata (e.g., pubspec.yaml) in the
// future. If not, the values below would default to using the project name when this becomes a
// 'flutter create' template.

// The application's name. By default this is also the title of the Flutter window.
PRODUCT_NAME = {{projectName}}

// The application's bundle identifier
PRODUCT_BUNDLE_IDENTIFIER = {{macosIdentifier}}

// The copyright displayed in application information
PRODUCT_COPYRIGHT = Copyright Ac {{year}} {{organization}}. All rights reserved.
```

- **Yes, it is the single source of truth.** Flutter's official macOS deployment doc states:
  *"The configuration for the product identifiers are centralized in
  `macos/Runner/Configs/AppInfo.xcconfig`. For the app's name, set `PRODUCT_NAME`, for the
  copyright set `PRODUCT_COPYRIGHT`, and finally set `PRODUCT_BUNDLE_IDENTIFIER` for the
  app's bundle identifier."*

**2. `macos/Runner.xcodeproj/project.pbxproj` — app target does NOT define it**

- The **Runner app** target's 3 configs (Debug, Release, Profile) each carry:
  ```
  baseConfigurationReference = 33E5194F232828860026EE4D /* AppInfo.xcconfig */;
  ```
  and have **no** `PRODUCT_BUNDLE_IDENTIFIER` of their own → the value comes **only** from
  `AppInfo.xcconfig`.
- `PRODUCT_BUNDLE_IDENTIFIER` **does** appear in the pbxproj, but **only for the `RunnerTests`
  target**, once per config:
  ```
  PRODUCT_BUNDLE_IDENTIFIER = {{macosIdentifier}}.RunnerTests;   // lines 418, 432, 446
  ```
- **So macOS has 2 sources for the id:** `AppInfo.xcconfig` (app) and the pbxproj
  (RunnerTests, `<appId>.RunnerTests`). A rename must update **both**, preserving the
  `.RunnerTests` suffix.
- macOS `macos.tmpl/Runner/Configs/Debug.xcconfig` and `Release.xcconfig` only `#include`
  Flutter's `Flutter-Debug.xcconfig` / `Flutter-Release.xcconfig` + `Warnings.xcconfig` —
  they do not set the id.

**3. macOS sandbox entitlements referencing the bundle id**

`macos/Runner/DebugProfile.entitlements` and `macos/Runner/Release.entitlements` contain
**no bundle id** (only `com.apple.security.app-sandbox`, `...cs.allow-jit`,
`...network.server`). The bundle id appears only via the `com.apple.application-identifier`
/ provisioning at signing time, not in these files. If a project later adds App Groups
(`com.apple.security.application-groups`) or keychain sharing, those values often embed the
team/app identifier — **detect and warn**, do not blanket-rewrite.

### macOS · Display name

**1. `macos/Runner/Configs/AppInfo.xcconfig` — `PRODUCT_NAME` → `CFBundleName`**

```
PRODUCT_NAME = {{projectName}}
```

`macos/Runner/Info.plist` maps it straight through:

```xml
<key>CFBundleName</key>
<string>$(PRODUCT_NAME)</string>
```

So the macOS app name **is** `PRODUCT_NAME` in `AppInfo.xcconfig`. It is also the default
**window title** and the **menu-bar app name** (Xcode substitutes the `APP_NAME` token in
`macos/Runner/Base.lproj/MainMenu.xib` from `CFBundleName`/`PRODUCT_NAME` at build time).

**2. `macos/Runner/Info.plist` — `CFBundleName` / `CFBundleDisplayName`**

- `CFBundleName` = `$(PRODUCT_NAME)` — **present**.
- **`CFBundleDisplayName` is absent from the macOS template entirely.** macOS therefore falls
  back to `CFBundleName`. (Apple: `CFBundleName` is displayed *"in the absence of a value for
  CFBundleDisplayName"*.) To set the macOS app name, set `PRODUCT_NAME`.
- Apple macOS caveat: the Finder compares `CFBundleDisplayName` against the bundle's
  **file-system name**; if they differ it shows the *file-system* name. The `.app` bundle
  name is derived from `PRODUCT_NAME` (the assemble script writes
  `echo "$PRODUCT_NAME.app"` — `project.pbxproj.tmpl:340`), so keeping `PRODUCT_NAME` and the
  display name consistent avoids a mismatch. HFS/APFS normalizes Unicode but is otherwise
  case-*insensitive*, so name changes that differ only by case are risky.

**3. `PRODUCT_COPYRIGHT`**

```
PRODUCT_COPYRIGHT = Copyright Ac {{year}} {{organization}}. All rights reserved.
```
Feeds `macos/Runner/Info.plist`:
```xml
<key>NSHumanReadableCopyright</key>
<string>$(PRODUCT_COPYRIGHT)</string>
```

---

## Pitfalls (consolidated)

| # | Pitfall | Exact consequence / rule |
|---|---------|--------------------------|
| 1 | **Multiple pbxproj occurrences** | iOS: **6** `PRODUCT_BUNDLE_IDENTIFIER` entries (app ×3 + RunnerTests ×3). A non-global / `replaceFirst` changes one and corrupts identity. Always replace **all**; be **config- and target-aware**. |
| 2 | **`.RunnerTests` suffix** | App id and tests id are **different values**. Rename app → set app entries to `<newId>`, tests entries to `<newId>.RunnerTests`. Never give tests the bare app id, never drop the tests entries. Applies to **both iOS and macOS** (macOS tests id lives in the pbxproj). |
| 3 | **`.xcconfig` escaping** | `//` starts a comment (so a value containing `//` is illegal); values with spaces or special chars need no quotes but must avoid `//` and leading/trailing spaces; no trailing comments after a value on the same line unless separated correctly. `#include` paths are relative. `PRODUCT_BUNDLE_IDENTIFIER` has no spaces anyway. |
| 4 | **Bundle-id character rules (case sensitivity)** | Apple: *"must be a uniform type identifier (UTI) that contains only alphanumeric (`A–Z`,`a–z`,`0–9`), hyphen (`-`), and period (`.`) characters … in reverse-DNS format."* It is a **UTI-style** string; **do not** allow `_`, spaces, or other punctuation. Bundle IDs are treated as **case-sensitive** for code-signing/registration (`com.Ajax.Hello` ≠ `com.ajax.hello`); the safest output is **lowercase**. Every dot-separated segment must be non-empty; **must have ≥2 segments**; avoid a segment that is all digits (UTIs disallow a leading digit-only segment). ⚠️ The extension's current `isValidBundleId` (`index.ts:360`) allows `_` and is **Android-tuned**; for iOS/macOS use the stricter UTI rule. |
| 5 | **App Store Connect / provisioning** | Changing the bundle id creates a **new App ID**: you must register it in **Certificates, Identifiers & Profiles**, create/choose an **App Store Connect** app record, and refresh provisioning profiles. **Analytics state, IAPs, and App Groups do not carry over.** One line: *a bundle-id change is a new app identity to Apple and requires new provisioning.* |
| 6 | **`Info.plist` XML escaping** | Display names may contain `&`, `<`, `>`, `'`, `"`; escape as `&amp; &lt; &gt; &apos; &quot;`. On **read**, decode entities. The extension already does this (`escapeXml` / `decodeXmlEntities`, `setPlistString` at `index.ts:639`). Also: don't let a name contain a raw `</string>`; and the plist is **UTF-8**. |
| 7 | **`GENERATE_INFOPLIST_FILE` / `INFOPLIST_KEY_*`** | If the app target sets `GENERATE_INFOPLIST_FILE = YES`, `INFOPLIST_KEY_CFBundleDisplayName` overrides the file and editing `Info.plist` does nothing. Detect the mode. (Flutter's stock iOS app target uses a real `INFOPLIST_FILE`.) |
| 8 | **Flavors** | With Flutter flavors, `PRODUCT_BUNDLE_IDENTIFIER` is a `$(...)Variable` and differs per config; a blind literal replace destroys the flavor scheme. Detect `$(` and refuse/route to a manual path. |
| 9 | **`Generated.xcconfig`** | Auto-generated each build; never edit. Contains no bundle id. |
| 10 | **Names with spaces on iOS** | `CFBundleName` should be **< 16 characters** (Apple); `CFBundleDisplayName` is the user-visible one. Keep the *executable/target* named `Runner`; only edit display strings. |
| 11 | **Don't rename `Runner` itself** | `TEST_HOST`, `BUNDLE_LOADER`, storyboards, `SWIFT_OBJC_BRIDGING_HEADER`, and `$(TARGET_NAME)` all reference `Runner`. Renaming the target is out of scope and breaks the project. |

---

## Minimal correct write set

**iOS bundle id (`ios/Runner.xcodeproj/project.pbxproj`)** — replace all 6, target-aware:

```
PRODUCT_BUNDLE_IDENTIFIER = <newId>;                 (Runner: Debug, Release, Profile)
PRODUCT_BUNDLE_IDENTIFIER = <newId>.RunnerTests;     (RunnerTests: Debug, Release, Profile)
```
Skip/flag any entry whose value contains `$(` (flavor variable).

**iOS display name (`ios/Runner/Info.plist`)** — literal, XML-escaped:

```xml
<key>CFBundleDisplayName</key><string>New Name</string>
<key>CFBundleName</key><string>NewName</string>
```
(Also update localized `ios/Runner/<lang>.lproj/InfoPlist.strings` if present.)

**macOS bundle id** — two places:
```
macos/Runner/Configs/AppInfo.xcconfig :  PRODUCT_BUNDLE_IDENTIFIER = <newId>
macos/Runner.xcodeproj/project.pbxproj:  PRODUCT_BUNDLE_IDENTIFIER = <newId>.RunnerTests;  (×3)
```

**macOS display name** — one place:
```
macos/Runner/Configs/AppInfo.xcconfig :  PRODUCT_NAME = New Name
```
(`CFBundleName` follows via `$(PRODUCT_NAME)`; there is no `CFBundleDisplayName`.)

---

## Cross-check vs. the current extension implementation

`src/domain/app-identity-studio/index.ts`:

- **iOS bundle id is read/written in the pbxproj** (`extractBundleId` :291, `setBundleId` :624) — correct source.
- **`setBundleId` (:625) replaces *all* occurrences with the *same* value** — this **flattens the
  `.RunnerTests` suffix**: `com.example.myApp.RunnerTests` becomes `<newId>`. **Bug for iOS and
  macOS.** It needs a target-aware writer that keeps `<newId>.RunnerTests` for the tests target.
- **macOS display name** writes `PRODUCT_NAME` in `AppInfo.xcconfig` (:455, :593) — correct.
- **macOS bundle id** is read from `AppInfo.xcconfig` (:216) but the **pbxproj `RunnerTests`
  entry is not updated** in the plan (`:448-455` only touch the xcconfig) — **gap**; the tests
  target would keep the old id on macOS.
- **`isValidBundleId` (:360)** permits `_` and is Android-oriented; tighten for iOS/macOS (UTI
  rule: `[A-Za-z0-9-]` per segment, no `_`, ≥2 segments, no all-digit segment).
- `setPlistString` (:639) already handles XML escaping and insertion — good.

---

## Source URLs

- Apple — Core Foundation Keys (CFBundleDisplayName / CFBundleName / CFBundleIdentifier / UTI
  character rules, macOS Finder name-match rule):
  https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/CoreFoundationKeys.html
- Apple — Xcode Build settings reference (`PRODUCT_BUNDLE_IDENTIFIER`, `PRODUCT_NAME`,
  `INFOPLIST_KEY_CFBundleDisplayName`, setting inheritance/precedence):
  https://developer.apple.com/documentation/xcode/build-settings-reference
- Apple — CFBundleIdentifier:
  https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleidentifier
- Apple — CFBundleDisplayName:
  https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundledisplayname
- Apple — CFBundleName:
  https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundlename
- Flutter — Build and release a macOS app (AppInfo.xcconfig centralization):
  https://docs.flutter.dev/deployment/macos
- Flutter — Build and release an iOS app (Display Name / Bundle Identifier in Xcode):
  https://docs.flutter.dev/deployment/ios
- Flutter — Flavors for iOS and macOS (per-config bundle id):
  https://docs.flutter.dev/deployment/flavors-ios
- Flutter templates (source of truth for exact values/line numbers, Flutter 3.47.5):
  `C:\src\flutter\packages\flutter_tools\templates\app\ios.tmpl\...` and `...\macos.tmpl\...`
- Flutter tool identifier generation:
  `C:\src\flutter\packages\flutter_tools\lib\src\commands\create_base.dart` (`createUTIIdentifier`)
