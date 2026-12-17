# Mirroring Studio Modes — Local Wiring & Build Guide

This branch (`feat/mirroring-studio-modes`) adds the standalone domain modules, Embedded Webview Studio, Windows Floating Wrapper source, and device skin fetcher without touching existing files.

## 1. Download Real Device Skins (Open-Source PNG/WebP)
```bash
node scripts/fetch-device-skins.js
```
Populates `media/skins/assets/` with real frames for:
- Samsung Galaxy S24 Ultra (portrait & landscape)
- Google Pixel 8 Pro (AOSP WebP)
- Google Pixel 8 Obsidian (portrait & landscape)
- Apple iPhone 15 Pro Black Titanium (portrait & landscape)

## 2. Build Windows Floating Wrapper (Mode 3 — Windows Only)
```bash
dotnet publish native/mirror-wrapper/AirFlutterMirrorWrapper.csproj -c Release -r win-x64 -o bin/win32
```

## 3. Wire into Existing Extension Files
1. **`src/domain/mirror-profile/index.ts`**:
   - Extend `MirrorLaunchPreferences` with `displayMode: MirrorDisplayMode`, `skinId: DeviceSkinId`, `alwaysOnTop: boolean`, `borderless: boolean` (imported from `../mirror-skins`).
2. **`src/domain/screen-mirror/index.ts`**:
   - In `getScrcpyArguments`, append `buildClassicWindowFlags(deviceName, options)` from `../mirror-skins`.
3. **`src/controllers/flutter-panel-controller/views/modals/mirrorSetupModalHtml.ts`** + **`media/modules/mirrorSetupModule.js`**:
   - Add 3 mode radio cards (`Classic scrcpy`, `Embedded Studio`, `Floating Device Window`) + Device Skin selector (`Galaxy S24 Ultra`, `Pixel 8 Pro`, `Pixel 8`, `iPhone 15 Pro`, `Frameless`).
   - Hide or disable `Floating Device Window` when `process.platform !== 'win32'`.
4. **`src/controllers/flutter-panel-controller/FlutterPanelController.ts`**:
   - Route `displayMode === 'embedded'` to `MirrorStudioController.open(...)`.
   - Route `displayMode === 'floating'` to `FloatingMirrorWrapperManager.launch(...)`.
   - Keep `displayMode === 'classic'` on `ScreenMirrorManager.start(...)`.
5. **Embedded Video Stream (`@yume-chan/scrcpy`)**:
   - Run `npm install @yume-chan/scrcpy @yume-chan/scrcpy-decoder-webcodecs` to stream live H.264 frames into `#msVideoCanvas` inside `MirrorStudioController`.
