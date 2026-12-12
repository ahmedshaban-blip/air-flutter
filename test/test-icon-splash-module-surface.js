/**
 * Icon & splash module surface - pins the feature's method set.
 *
 * Wave 1 splits media/modules/iconSplashModule.js (5212 lines) by stage. The
 * split may move a method to another file, but no method may disappear or be
 * renamed: the panel's inline bridge, the dispatch table and every suite call
 * these by name.
 *
 * The test loads every file that makes up the feature, so it keeps passing as
 * the file is divided, and only fails when a method is actually lost.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const repoRoot = process.cwd();

const EXPECTED_METHODS = [
  "ICON_APPEARANCES", "ICON_TRANSFORM_PLATFORMS", "SPLASH_TRANSFORM_PLATFORMS", "adaptiveShapeForMask",
  "addGradientStop", "analyzeIconPixels", "applyIconPreviewPlatform", "applyIconStudio",
  "applyIconTransform", "applyPlatformAvailability", "applySavedAssets", "applySplashStudio",
  "bakeAppearanceIcon", "bakePlatformIcon", "bakeSplashAsset", "beginGradientStopDrag",
  "bindGradientStopRow", "bindIconInspectionInteraction", "bindIconSourceAndBackgroundControls",
  "bindLauncherIconsOptions", "bindSplashDarkControls",
  "bindSplashOptions", "bindSplashPreviewControls", "captureIconPreviewDeclaredSizes", "clampGradientAngle",
  "bindSplashSourceAndBackgroundControls",
  "bindAppearanceAndConversionControls",
  "bindPreviewControls",
  "clampGradientPosition", "clampIconOffset", "clampIconScale", "clampSplashCornerRadius",
  "clampSplashScale", "clearIconStudioForeground", "clipSplashArtwork", "closeIconConversion",
  "closeIconReview", "collectAppearanceRecord", "collectIconReusePaths", "collectLauncherIconsConfig",
  "collectPlatformBakedIcons", "collectSplashBakedAssets", "collectSplashConfig", "collectSplashReusePaths",
  "commitIconStudioSource", "computeAdaptiveIconLayout", "computeGradientEndpoints", "computeIconPreviewLayout",
  "computeSplashLayout", "configTargetLabel", "confirmIconConversion", "copyDefaultAppearanceTo",
  "createSplashAssetCanvas", "createSplashBackgroundCanvas", "currentAssetCardHtml", "currentAssetThumbnailDataUrl",
  "decodeDataUrlImage", "decodeIconImage", "drawGradientLayer", "drawGradientStrip",
  "drawIconBackground", "drawIconConversionStage", "drawIconDropShadow", "drawIconForeground",
  "drawIconPreview", "drawIconPreviewPlaceholder", "drawIconSafeZoneGuide", "drawMonochromeLayer",
  "drawSplashBackgroundImage", "drawSplashBranding", "drawSplashPlaceholder", "drawSplashPreview",
  "drawSplashSafeZoneGuide", "drawSplashSystemBars", "endGradientStopDrag", "endIconInspectionPointer",
  "escapeIconStudioHtml", "fitIconToSafeZone", "fitSplashArtworkBox", "fitSplashScaleToCircle",
  "flushIconStudioRender", "formatAssetTimestamp", "generateAndroidIconSet", "generateAndroidLayerSet",
  "generateDensityIcons", "generateIosIconSet", "getActiveIconTransformPlatform", "getActiveSplashTransformPlatform",
  "getIconConfigTarget", "getIconConversionWarning", "getIconInspectionSize", "getSplashArtworkBounds",
  "getSplashConfigTarget", "getSplashCornerPercentages", "getSplashPreviewAssetCanvas", "getSplashPreviewConfig",
  "getSplashSource", "gradientCssPreview", "gradientStopRowHtml", "handleCurrentAssetAction",
  "handleIconAssetValidated", "handleIconInspectionKeydown", "handleIconInspectionPointerDown", "handleIconInspectionPointerMove",
  "handleIconInspectionWheel", "handleIconSplashDeleteCancelled", "handleIconSplashDeleted", "handleIconStudioApplied",
  "handleIconStudioApplyCancelled", "handleIconStudioInputChange", "handleIconStudioProjectInfo", "handleIconStudioRestoreResult",
  "handleSplashStudioApplied", "handleSplashStudioApplyCancelled", "hideIconValidationError", "hydrateAppearancesFromRecord",
  "hydrateIconConfigTarget", "hydrateIconFromRecord", "hydrateSplashConfigTarget", "hydrateSplashFromRecord",
  "hydrateSplashPlatformTransforms", "iconInspectionShape", "iconRecordChoices", "iconRoleLabel",
  "initIconSplash", "inspectIconStudioSource", "isGradientPositionSliderActive", "isIconInsideSafeZone",
  "isIconPreviewVisible", "isIconTransformOverridden", "isSplashScaleOverflowing", "isSplashTransformOverridden",
  "isVariantAppearanceActive", "jumpToIconPreview", "loadIconStudioFile", "markSplashDarkTouched",
  "mergePlatformIconPaths", "mergePlatformSplashPaths", "moveGradientStop", "normalizeGradientStops",
  "normalizeIconAppearance", "normalizeIconTransformPlatform", "normalizeSplashImageSize", "normalizeSplashTransformPlatform",
  "openIconConversion", "openIconReview", "platformForLauncherMask", "populateLauncherIconsOptions",
  "populateSplashOptions", "prefersReducedMotion", "readIconFileAsDataUrl", "redrawSplashPreviews",
  "refreshLauncherIconsCount", "refreshSplashOptionsCount", "rejectIconStudioFile", "removeGradientStop",
  "renderCurrentAssets", "renderIconConversion", "renderIconConversionCanvas", "renderIconExport",
  "renderIconStudio", "requestIconAssetValidation", "requestIconStudioRender", "resetActiveAppearance",
  "resetAllAppearances", "resetIconConversionControls", "resetIconInspectionInteraction", "resetSplashDark",
  "resolveIconConversionReturnFocus", "resolveIconPreviewSize", "resolveIconTransform", "resolveSplashDarkTransform",
  "resolveSplashTransform", "resolveSplashTransformForTheme", "revealIconPreviewOnce", "roundedRectPath",
  "setActiveAppearance", "setGradientAngle", "setIconConversionBusy", "setIconStatus",
  "setIconStudioControlsEnabled", "setIconTransform", "setSplashDarkTransform", "setSplashTransform",
  "showIconConversionError", "signalIconPreviewChange", "splashArtworkOverflow", "splashAssetSize",
  "splashDarkHasOverrides", "splashDrawSize", "splashRecordChoices", "splashScaleCeiling",
  "splashTransformPlatformForKey", "splashVisibleFrame", "stashActiveAppearance", "syncGradientStopRows",
  "syncIconAppearanceControls", "syncIconTransformControls", "syncIconTransformOverrideControls", "syncIconTransformWithAll",
  "syncLauncherIconsVisibility", "syncSplashConfigTargetNote", "syncSplashCornerControls", "syncSplashDarkBlockVisibility",
  "syncSplashDarkControls", "syncSplashDarkPathFields", "syncSplashPreviewTheme", "syncSplashPreviewVisibility",
  "syncSplashSourceControls", "syncSplashTransformControls", "syncSplashTransformWithAll", "traceIconMask",
  "traceRoundedSquarePath", "traceSplashCircle", "traceSquirclePath", "traceSuperellipse",
  "traceTeardropPath", "updateGradientStopColor", "updateGradientStopPosition", "updateIconApplyAvailability",
  "updateIconValidationChecklist", "updateSplashAvailability", "updateSplashPreviewCaption", "updateSplashScaleWarning",
];

function featureFiles() {
  const files = [];
  const modulesDir = path.join(repoRoot, 'media', 'modules');
  for (const name of fs.readdirSync(modulesDir)) {
    if (/^iconSplash.*\.js$/.test(name)) files.push(path.join(modulesDir, name));
  }
  const sub = path.join(modulesDir, 'iconSplash');
  if (fs.existsSync(sub)) {
    for (const name of fs.readdirSync(sub)) {
      if (name.endsWith('.js')) files.push(path.join(sub, name));
    }
  }
  return files.sort();
}

const dom = new JSDOM('<body></body>', { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://localhost/' });
const win = dom.window;
const loaded = [];
for (const file of featureFiles()) {
  win.eval(fs.readFileSync(file, 'utf8'));
  loaded.push(path.relative(repoRoot, file));
}

const found = new Set();
for (const key of Object.getOwnPropertyNames(win)) {
  if (!/^AirFlutterIconSplash\w*Module$/.test(key)) continue;
  const moduleClass = win[key];
  const proto = moduleClass && moduleClass.prototype ? moduleClass.prototype : moduleClass;
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (name !== 'constructor') found.add(name);
  }
  // static members (the SPLASH_TRANSFORM_PLATFORMS-style getters) live on the class
  if (moduleClass && moduleClass.prototype) {
    for (const name of Object.getOwnPropertyNames(moduleClass)) {
      if (!['prototype', 'length', 'name'].includes(name)) found.add(name);
    }
  }
}

const actual = [...found].sort();
const missing = EXPECTED_METHODS.filter(name => !found.has(name));
const added = actual.filter(name => !EXPECTED_METHODS.includes(name));

assert.deepStrictEqual(missing, [], 'methods disappeared from the icon & splash feature');
assert.deepStrictEqual(added, [], 'methods appeared without being recorded here');

console.log(`✅ icon splash module surface pinned: ${actual.length} methods across ${loaded.length} file(s)`);
