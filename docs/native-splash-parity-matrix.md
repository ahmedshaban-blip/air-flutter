# Native splash mode: config parity matrix

What the studio exposes today, what `flutter_native_splash` does with each option, and
what the native (no-package) writer must emit to be equivalent.

Sources read for this matrix:

- Studio: `src/domain/icon-splash-studio/index.ts` - `SplashConfig` (line 160),
  `serializeSplashConfig` (1537), `mergeManagedSplashConfig` (1672),
  `buildDefaultSplashConfig` (1729), `prepareSplashStudio` (1742).
- Studio UI: `src/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml.ts`
  (the `data-splash-key` option fields) and `media/modules/iconSplashModule.js`
  (`collectSplashConfig`, `mergePlatformSplashPaths`, `splashAssetSize`, `bakeSplashAsset`).
- Package: `flutter_native_splash` 2.4.8 - `lib/cli_commands.dart`, `lib/android.dart`,
  `lib/ios.dart`, `lib/templates.dart`, `lib/flavor_helper.dart`, `README.md`.

Everything below is the package's actual behaviour, not its documentation, unless marked
otherwise. Where the package and the studio disagree, the studio's merged config wins
because the studio writes the config the package consumes.

## 1. Density math (the whole native pipeline in one rule)

Both platforms scale by `pixelDensity / 4`, independently per axis, truncating:

```
generated = { width: trunc(src.width * density / 4), height: trunc(src.height * density / 4) }
density   = mdpi 1, hdpi 1.5, xhdpi 2, xxhdpi 3, xxxhdpi 4
```

Consequences the native writer must reproduce:

- The master is treated as the 4x asset. A 1024x1024 master yields
  256 / 384 / 512 / 768 / 1024 px.
- Aspect ratio is preserved per axis, so a non-square master yields non-square PNGs
  (a 2048x512 master yields 512x128 at mdpi). No cropping, no padding, no squaring.
- Truncation, not rounding: a 129 px master is 48 px at hdpi (`trunc(129*1.5/4) = 48`).

## 2. Artifact inventory

Default config (`android: true`, `ios: true`, colour, one artwork, `fullscreen: true`,
`android_min_sdk` unset => 16):

| Platform | Path | Content |
| --- | --- | --- |
| Android | `android/app/src/main/res/drawable-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/splash.png` | artwork at density sizes |
| Android | `android/app/src/main/res/drawable/background.png` | 1x1 PNG of `color` (or a byte copy of `background_image`) |
| Android | `android/app/src/main/res/drawable-v21/background.png` | same as above (only while `android_min_sdk < 21`) |
| Android | `android/app/src/main/res/drawable/launch_background.xml` | layer-list: background bitmap (`gravity=fill`) + splash bitmap (`android:gravity` = `android_gravity`, default `center`) |
| Android | `android/app/src/main/res/drawable-v21/launch_background.xml` | same (only while `android_min_sdk < 21`) |
| Android | `android/app/src/main/res/values/styles.xml` | `LaunchTheme` with `android:windowBackground=@drawable/launch_background` (only while `android_min_sdk < 31`) |
| Android | `android/app/src/main/res/values-v31/styles.xml` | `LaunchTheme` with `android:windowSplashScreenBackground`, `...AnimatedIcon=@drawable/android12splash`, `...IconBackgroundColor`, `...BrandingImage` (only while `android_min_sdk < 31`) |
| Android | `android/app/src/main/res/drawable-{density}-v31/android12splash.png` | Android 12+ master at density sizes |
| iOS | `ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage.png` | artwork at 1x (256 px for a 1024 master) |
| iOS | `.../LaunchImage.imageset/LaunchImage@2x.png`, `@3x.png` | 512 / 768 px |
| iOS | `.../LaunchImage.imageset/Contents.json` | three `universal` entries, scales 1x/2x/3x |
| iOS | `.../LaunchBackground.imageset/background.png` | 1x1 colour PNG or byte copy of the background image |
| iOS | `.../LaunchBackground.imageset/Contents.json` | one entry per scale (the package lists 1x/2x/3x but only ships 1x) |
| iOS | `ios/Runner/Base.lproj/LaunchScreen.storyboard` | centred `LaunchImage` imageView with `contentMode` = `ios_content_mode`, background imageView pinned to all edges |
| iOS | `ios/Runner/Info.plist` | `UIStatusBarHidden` = `fullscreen`; `UIViewControllerBasedStatusBarAppearance` = `false` when fullscreen |

`android_min_sdk` is not cosmetic: at `>= 21` the package drops every `drawable-v21` file,
and at `>= 31` it stops writing `values/styles.xml` / `values-night/styles.xml` and writes
the v31 styles into `values/styles.xml` instead. The native writer must branch the same way
or it will emit resources the package would not (and, at `>= 31`, a `values-v31` file that
Android then prefers over the one the user's project already has).

## 3. Option by option

Legend: **Studio** = the `SplashConfig` key (or studio-managed payload field) exactly as the
panel sends it. **Native must** = what the native writer has to produce.

### 3.1 Studio-managed payload fields (not `SplashConfig`)

| Studio field | Package path equivalent | Native must |
| --- | --- | --- |
| `imageBase64` (1024x1024 Legacy/iOS master) | `image`, `image_android`, `image_ios` -> `assets/air_flutter_icon/splash_legacy_ios.png` | Use it as the source for every legacy Android and iOS density. Do not copy it into `assets/` (no package consumes it), unless it is also referenced from a user-pinned path. |
| `android12ImageBase64` + `android12ImageSize` (1152, or 960 with an icon background) | `android_12.image` | Source for `drawable-*-v31/android12splash.png`. Size comes from the PNG itself, `android12ImageSize` is only a sanity assertion. |
| `darkImageBase64` | `image_dark` | Source for `drawable-night-*/splash.png` and `LaunchImageDark*`. Absent => no night artwork at all (light artwork is the fallback, which Android/iOS get for free). |
| `darkAndroid12ImageBase64` + `darkAndroid12ImageSize` | `android_12.image_dark` | Source for `drawable-night-*-v31/android12splash.png`. |
| `backgroundImageBase64` / `darkBackgroundImageBase64` | `background_image` / `background_image_dark` | Full-screen layer: byte copy into `drawable*/background.png` and `LaunchBackground.imageset/background.png`, plus the night variants. The studio bakes the fit (`backgroundFit`) into the PNG, so the writer must not resize it. |
| `backgroundColorHex` | `color` / `color_android` / `color_ios` | 1x1 PNG fill for every `background.png`, `#RRGGBB` in the v31 styles. When a background image is set the studio clears `color` (`mergeManagedSplashConfig`), so the two never fight. |
| `fullscreen` | `fullscreen` | Android `LaunchTheme`: `android:windowFullscreen`, `android:windowDrawsSystemBarBackgrounds`, `android:forceDarkAllowed=false`, `android:windowLayoutInDisplayCutoutMode=shortEdges`. iOS `Info.plist`: `UIStatusBarHidden`. |
| `configTarget`, `reusePaths`, `reuseProjectImages` | none (pubspec plumbing) | Nothing to emit. Native mode has no config file; `configTarget` is meaningless and must be ignored, not rejected. |

### 3.2 Platform toggles

| Key | Package behaviour | Native must |
| --- | --- | --- |
| `android` | `false` (or absent `android/` dir) => skip Android entirely | Write no Android file at all. Do not create `res/` directories. |
| `ios` | same for `ios/` | Write no iOS file at all. |
| `web` | generates `web/` splash CSS/HTML | Out of scope for this mode (studio sends `web: false`). Native must not touch `web/`. |

Both disabled is legal: the run reports success and writes nothing.

### 3.3 Colour

| Key | Package behaviour | Native must |
| --- | --- | --- |
| `color` | `#RRGGBB`, stripped to `RRGGBB`. Drives `background.png` (1x1) and, in v31, `android:windowSplashScreenBackground` | `#RRGGBB` in XML, 1x1 sRGB PNG of exactly that colour elsewhere |
| `color_dark` | night `background.png`; also `values-night` styles | Night resources only. When only `color` is set the package does **not** mirror it into night; the studio does (`mergeManagedSplashConfig` copies `color` -> `color_dark`), so the native writer receives both keys and needs no fallback logic of its own. |
| `color_android`, `color_ios` (+ `_dark_`) | per-platform override of `color` | Prefer them over `color` for that platform only. |
| `color_web`, `color_dark_web` | web | ignore |

### 3.4 Artwork

| Key | Package behaviour | Native must |
| --- | --- | --- |
| `image` | legacy Android + iOS source | see 3.1 |
| `image_dark` | night source | see 3.1 |
| `image_android`, `image_ios` (+ `_dark_`) | per-platform override | honour them for that platform |
| `image_web` (+ `_dark_`) | web | ignore |
| `android_gravity` | written into the splash `<bitmap android:gravity="...">` in `launch_background.xml` | same attribute, default `center`. Accept the Android gravity constants including combinations (`fill|clip_vertical`). |
| `ios_content_mode` | `contentMode` on the storyboard imageView | same attribute, default `center` |
| `web_image_mode` | web | ignore |

### 3.5 Branding

| Key | Package behaviour | Native must |
| --- | --- | --- |
| `branding` | a second image: `drawable-*/branding.png` and `LaunchImage`-style `BrandingImage.imageset` (1x/2x/3x), plus a layer-list item | resize with the same density math, write the per-platform files and the catalogue |
| `branding_dark` | night variants (`drawable-night-*/branding.png`, `BrandingImageDark*`) | same |
| `branding_mode` | `bottom` (default) / `bottomRight` / `bottomLeft` | Android gravity `bottom` / `bottom\|right` / `bottom\|left`; iOS constraints (centre-bottom, right-bottom, left-bottom) |
| `branding_bottom_padding` | dp gap on Android, points on iOS | same, default 0 |
| `branding_bottom_padding_android`, `_ios` | per-platform override | same |
| `branding_android`, `branding_ios` (+ `_dark_`) | per-platform override | honour per platform |
| `android_12.branding`, `android_12.branding_dark` | `drawable-*-v31/android12branding.png` (800x320 artwork) and `android:windowSplashScreenBrandingImage` | same file and attribute |

### 3.6 Android 12+

| Key | Package behaviour | Native must |
| --- | --- | --- |
| `android_12.color` | `android:windowSplashScreenBackground` in `values-v31/styles.xml` | `#RRGGBB`; falls back to `color` (the studio already fills it) |
| `android_12.color_dark` | same in `values-night-v31` | same |
| `android_12.image` | `drawable-*-v31/android12splash.png` + `android:windowSplashScreenAnimatedIcon=@drawable/android12splash` | same |
| `android_12.image_dark` | night v31 variant | same |
| `android_12.icon_background_color` | `android:windowSplashScreenIconBackgroundColor` | `#RRGGBB`; when present the studio bakes a 960 px master (240 dp frame, 160 dp icon circle) instead of 1152 |
| `android_12.icon_background_color_dark` | night v31 | same |

Android 12+ has no background image, no gravity and no fullscreen knob: the window is
always the colour, and the icon is always centred and circle-masked.

### 3.7 Behaviour / platform plumbing

| Key | Package behaviour | Native must |
| --- | --- | --- |
| `fullscreen` | see 3.1 | see 3.1 |
| `android_screen_orientation` | sets `android:screenOrientation` on the launcher `<activity>` in `AndroidManifest.xml` | edit the manifest the same way, and remove the attribute when unset |
| `android_min_sdk` | chooses the file set (see section 2) | same branch |
| `info_plist_files` | patch each listed plist instead of only `ios/Runner/Info.plist` | same; default `ios/Runner/Info.plist` |

## 4. Android 12+ safe zone

The Android 12 icon window is masked to a circle. The studio bakes its master to match, and
the native writer must preserve that geometry instead of squaring or cropping:

| Master | Frame | Visible circle | Circle as a share of the master |
| --- | --- | --- | --- |
| 1152 px (no `icon_background_color`) | 288 dp | 192 dp = 768 px | 2/3 of the asset |
| 960 px (with `icon_background_color`) | 240 dp | 160 dp = 640 px | 2/3 of the asset |

So for any generated `android12splash.png` of side `S`, every pixel with alpha above the
noise floor must sit inside the centred circle of radius `S/3`. The verification harness
asserts this on the generated files, which catches a writer that stretches a non-square
master or pads it out to a square.

## 5. Deliberate differences from package mode

| Area | Package mode | Native mode |
| --- | --- | --- |
| Dependency | `flutter pub add --dev flutter_native_splash` then `dart run flutter_native_splash:create` | no pubspec change at all: no dependency, no `flutter_native_splash:` block, no `flutter_native_splash.yaml` |
| Config file | written to `pubspec.yaml` or `flutter_native_splash.yaml` | nothing written |
| Config conflict handling | n/a | n/a (no config file to shadow) |
| Snapshot/rollback | `createBackup` before writing | same, the platform files it touches must be in the backup set |
| Written file list | `writtenFiles` lists assets + config | `writtenFiles` lists every platform file it wrote |

Everything else (file paths, pixel sizes, XML attributes, storyboard structure, plist keys)
is identical, which is what makes the two modes swappable per run.

## 6. What the harness checks against this matrix

`test/native-splash/run.js` builds the expected artifact tree from this document and the
merged config, runs the native writer against a scratch Flutter project, and compares:

1. every expected path exists (missing => failure naming the path);
2. every PNG has the exact density size from section 1;
3. every Android 12 asset keeps the section 4 safe zone;
4. the iOS catalogue lists the right scale entries and files;
5. XML/plist attributes carry the config values;
6. a different source image changes the generated bytes (and the same source reproduces them);
7. `android`/`ios` disabled writes nothing, and `pubspec.yaml` is untouched.
