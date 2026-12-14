/**
 * The splash screen studio section of the icon & splash view.
 *
 * Extracted verbatim from iconSplashViewHtml.ts. Its only interpolations are the
 * shared field builders, so it takes no parameters and holds no state.
 */
import {
  IMAGE_ACCEPT, splashPreviewCard, splashOptionField, splashOptionGroup,
  iconOptionField, iconOptionGroup, platformOverrideFields, previewCard, optTip
} from './iconSplashFieldsHtml';

export function getSplashStudioSectionHtml(): string {
  return `            <section class="ff-section is-splash-studio" aria-labelledby="splashPhaseHeading">
                <div class="ff-section-head">
                    <div>
                        <h2 id="splashPhaseHeading">Splash screen studio</h2>
                        <p class="is-kicker">Preview Android 12, legacy Android, and iOS before flutter_native_splash changes platform files.</p>
                    </div>
                    <span class="ff-section-note">Independent workflow</span>
                </div>

                <div class="is-splash-grid">
                    <div class="is-splash-controls">
                        <label class="is-switch-row is-splash-source-row">
                            <input type="checkbox" id="useAppIconForSplashCheckbox" checked>
                            <span>Reuse the app-icon foreground for the splash</span>
                        </label>
                        <p class="is-layer-status" id="splashSourceHint">Uncheck to give the splash its own artwork, independent of the app icon.</p>
                        <p class="is-layer-warning" id="splashScaleWarning" hidden></p>
                        <button class="btn btn-quiet btn-xs" id="fitSplashScaleBtn" type="button" hidden>Fit artwork to the Android 12 safe circle</button>
                        <div class="is-secondary-upload" id="splashUploadRow" hidden>
                            <div>
                                <strong>Dedicated splash artwork</strong>
                                <span>Used only by the splash. The app icon keeps its own foreground.</span>
                            </div>
                            <label class="btn btn-quiet btn-xs">
                                <input type="file" id="splashFileInput" accept="${IMAGE_ACCEPT}" hidden>
                                <span>Choose splash image</span>
                            </label>
                        </div>
                        <div class="is-transform-scope" id="splashTransformScope">
                            <span class="is-transform-scope-label">Artwork transform</span>
                            <span class="is-transform-scope-badge mono" id="splashTransformScopeBadge" hidden>Linked to All</span>
                            <button class="btn btn-quiet btn-xs" id="syncSplashTransformBtn" type="button" hidden disabled>Sync with All</button>
                        </div>
                        <p class="is-transform-scope-hint" id="splashTransformScopeHint">All edits every platform. Pick Android 12+ or Legacy / iOS to give that platform its own artwork scale.</p>
                        <fieldset class="is-layer-choice is-splash-corner-choice">
                            <legend>Artwork corners</legend>
                            <label><input type="radio" name="splashCornerMode" value="original" checked> Original</label>
                            <label><input type="radio" name="splashCornerMode" value="uniform"> Uniform rounded</label>
                            <label><input type="radio" name="splashCornerMode" value="custom"> Per-corner</label>
                        </fieldset>
                        <div id="splashUniformCornerControls" class="is-splash-corner-panel" hidden>
                            <label class="is-range-control">
                                <span>Corner radius <output id="splashUniformRadiusOutput" class="mono">16%</output></span>
                                <input type="range" id="splashUniformRadiusInput" min="0" max="50" value="16" step="1">
                            </label>
                        </div>
                        <div id="splashCustomCornerControls" class="is-splash-corner-panel" hidden>
                            <div class="is-splash-corner-grid" role="group" aria-label="Individual splash artwork corner radii">
                                <label><span>Top left</span><span><input type="number" id="splashCornerTopLeftInput" min="0" max="50" value="16" step="1">%</span></label>
                                <label><span>Top right</span><span><input type="number" id="splashCornerTopRightInput" min="0" max="50" value="16" step="1">%</span></label>
                                <label><span>Bottom left</span><span><input type="number" id="splashCornerBottomLeftInput" min="0" max="50" value="16" step="1">%</span></label>
                                <label><span>Bottom right</span><span><input type="number" id="splashCornerBottomRightInput" min="0" max="50" value="16" step="1">%</span></label>
                            </div>
                            <p class="is-layer-status">Radius is measured against the visible artwork square, not the full screen.</p>
                        </div>

                        <div class="is-secondary-upload is-splash-background-row">
                            <div>
                                <strong>Background image <span class="is-optional">optional</span></strong>
                                <span>Full-screen layer behind the artwork. Applies to legacy Android and iOS.</span>
                            </div>
                            <div class="is-splash-bg-actions">
                                <label class="btn btn-quiet btn-xs">
                                    <input type="file" id="splashBackgroundFileInput" accept="${IMAGE_ACCEPT}" hidden>
                                    <span>Choose background</span>
                                </label>
                                <button class="btn btn-quiet btn-xs" id="clearSplashBackgroundBtn" type="button" hidden>
                                    <i class="fas fa-times"></i> Remove
                                </button>
                            </div>
                        </div>
                        <label class="is-range-control" id="splashBackgroundFitRow" hidden>
                            <span>Background fit</span>
                            <select id="splashBackgroundFitSelect">
                                <option value="cover" selected>Cover — fill the screen</option>
                                <option value="contain">Contain — whole image visible</option>
                                <option value="center">Center — original size</option>
                            </select>
                        </label>
                        <p class="is-layer-status" id="splashBackgroundStatus" hidden></p>

                        <label class="is-switch-row">
                            <input type="checkbox" id="splashFullscreenCheckbox" checked>
                            <span>Generate fullscreen native splash</span>
                        </label>
                        <p class="is-layer-status" id="splashSourceStatus">Upload a valid app icon or choose dedicated splash artwork.</p>

                        <div class="is-splash-theme-block" id="splashDarkControls" hidden>
                            <div class="is-transform-scope">
                                <span class="is-transform-scope-label">Dark mode overrides</span>
                                <button class="btn btn-quiet btn-xs" id="resetSplashDarkBtn" type="button">Reset to light</button>
                            </div>
                            <p class="is-transform-scope-hint" id="splashDarkInheritHint">Everything here inherits from Light until you change it.</p>
                            <div class="is-color-row">
                                <label for="splashBgColorDarkInput">Splash background (dark)</label>
                                <input type="color" id="splashBgColorDarkInput" value="#000000">
                                <input type="text" id="splashBgColorDarkText" class="mono" data-splash-key="color_dark" data-splash-kind="color" data-splash-for="color_dark" maxlength="7" aria-label="Dark splash background color hex">
                            </div>
                            <div class="is-secondary-upload is-splash-background-row">
                                <div>
                                    <strong>Background image (dark) <span class="is-optional">optional</span></strong>
                                    <span>Full-screen layer behind the artwork in dark mode.</span>
                                </div>
                                <div class="is-splash-bg-actions">
                                    <label class="btn btn-quiet btn-xs">
                                        <input type="file" id="splashDarkBackgroundFileInput" accept="${IMAGE_ACCEPT}" hidden>
                                        <span>Choose background</span>
                                    </label>
                                    <button class="btn btn-quiet btn-xs" id="clearSplashDarkBackgroundBtn" type="button" hidden>
                                        <i class="fas fa-times"></i> Remove
                                    </button>
                                </div>
                            </div>
                            <div class="is-secondary-upload is-splash-background-row">
                                <div>
                                    <strong>Logo artwork (dark) <span class="is-optional">optional</span></strong>
                                    <span>Replaces the light logo in dark mode.</span>
                                </div>
                                <div class="is-splash-bg-actions">
                                    <label class="btn btn-quiet btn-xs">
                                        <input type="file" id="splashDarkFileInput" accept="${IMAGE_ACCEPT}" hidden>
                                        <span>Choose artwork</span>
                                    </label>
                                    <button class="btn btn-quiet btn-xs" id="clearSplashDarkArtworkBtn" type="button" hidden>
                                        <i class="fas fa-times"></i> Remove
                                    </button>
                                </div>
                            </div>
                            <label class="is-range-control">
                                <span>Artwork scale (dark) <output id="splashDarkScaleOutput" class="mono">45%</output></span>
                                <input type="range" id="splashDarkScaleInput" min="20" max="100" value="45" step="1">
                            </label>
                            <fieldset class="is-layer-choice is-splash-corner-choice">
                                <legend>Artwork corners (dark)</legend>
                                <label><input type="radio" name="splashDarkCornerMode" value="original" checked> Original</label>
                                <label><input type="radio" name="splashDarkCornerMode" value="uniform"> Uniform rounded</label>
                                <label><input type="radio" name="splashDarkCornerMode" value="custom"> Per-corner</label>
                            </fieldset>
                            <div id="splashDarkUniformCornerControls" class="is-splash-corner-panel" hidden>
                                <label class="is-range-control">
                                    <span>Corner radius <output id="splashDarkUniformRadiusOutput" class="mono">16%</output></span>
                                    <input type="range" id="splashDarkUniformRadiusInput" min="0" max="50" value="16" step="1">
                                </label>
                            </div>
                            <div id="splashDarkCustomCornerControls" class="is-splash-corner-panel" hidden>
                                <div class="is-splash-corner-grid" role="group" aria-label="Individual dark splash artwork corner radii">
                                    <label><span>Top left</span><span><input type="number" id="splashDarkCornerTopLeftInput" min="0" max="50" value="16" step="1">%</span></label>
                                    <label><span>Top right</span><span><input type="number" id="splashDarkCornerTopRightInput" min="0" max="50" value="16" step="1">%</span></label>
                                    <label><span>Bottom left</span><span><input type="number" id="splashDarkCornerBottomLeftInput" min="0" max="50" value="16" step="1">%</span></label>
                                    <label><span>Bottom right</span><span><input type="number" id="splashDarkCornerBottomRightInput" min="0" max="50" value="16" step="1">%</span></label>
                                </div>
                                <p class="is-layer-status">Radius is measured against the visible artwork square, not the full screen.</p>
                            </div>
                            <input type="hidden" id="splashDarkPathInput" data-splash-key="image_dark" data-splash-kind="string">
                            <input type="hidden" id="splashDarkBackgroundPathInput" data-splash-key="background_image_dark" data-splash-kind="string">
                        </div>
                    </div>
                    <div class="is-splash-preview-column" id="splashPreviewBlock" tabindex="0" role="group"
                        aria-label="Splash preview. Use plus and minus to resize the artwork, zero to reset the size.">
                        <div class="is-splash-preview-toolbar">
                            <fieldset class="is-layer-choice is-splash-preview-choice">
                                <legend>Preview platform</legend>
                                <label title="Show and edit one artwork scale shared by every platform"><input type="radio" name="splashPreviewPlatform" value="all" checked> All</label>
                                <label title="Edit only the Android 12+ artwork scale (192 dp circle inside the 288 dp asset)"><input type="radio" name="splashPreviewPlatform" value="android12"> Android 12+</label>
                                <label title="Edit only the Legacy Android and iOS artwork scale (full 4x asset, never clipped)"><input type="radio" name="splashPreviewPlatform" value="legacy"> Legacy / iOS</label>
                            </fieldset>
                            <fieldset class="is-layer-choice is-splash-preview-choice">
                                <legend>Preview theme</legend>
                                <label><input type="radio" name="splashPreviewTheme" value="light" checked> Light</label>
                                <label><input type="radio" name="splashPreviewTheme" value="dark"> Dark</label>
                            </fieldset>
                            <label class="is-switch-row is-splash-preview-guide">
                                <input type="checkbox" id="showSplashSafeZoneCheckbox" checked>
                                <span>Safe zone guide</span>
                            </label>
                        </div>
                        <p class="is-layer-status" id="splashPreviewCaption">360 × 780 dp reference viewport</p>
                        <div class="is-preview-control-strip is-splash-control-strip">
                            <label class="is-range-control is-preview-scale">
                                <span>Artwork scale <output id="splashScaleOutput" class="mono">45%</output></span>
                                <input type="range" id="splashScaleInput" min="20" max="100" value="45" step="1">
                            </label>
                            <div class="is-color-row">
                                <label for="splashBgColorInput">Splash background</label>
                                <input type="color" id="splashBgColorInput" value="#FFFFFF">
                                <input type="text" id="splashBgColorText" class="mono" value="#FFFFFF" maxlength="7" aria-label="Splash background color hex">
                            </div>
                            <div class="is-preview-kbd" id="splashPreviewKbdHint">
                                <span class="is-kbd-readout mono" id="splashPreviewTransformReadout">scale 45%</span>
                                <span class="is-kbd-keys"><kbd>&larr;</kbd><kbd>&uarr;</kbd><kbd>&darr;</kbd><kbd>&rarr;</kbd> move · <kbd>+</kbd><kbd>-</kbd> resize · <kbd>0</kbd> reset · Shift 10%</span>
                            </div>
                        </div>
                        <div class="is-splash-previews">
                            ${splashPreviewCard('android12', 'Android 12+', '288 dp asset · 192 dp circle')}
                            ${splashPreviewCard('androidLegacy', 'Legacy Android', '4× density · 256 dp centred')}
                            ${splashPreviewCard('iosSplash', 'Apple iOS', '4× density launch screen')}
                        </div>
                    </div>
                </div>

                <details class="is-splash-options" id="splashOptionsPanel">
                    <summary>
                        <span><i class="fas fa-sliders"></i> All splash options</span>
                        <span class="is-splash-options-count mono" id="splashOptionsCount">0 set</span>
                    </summary>
                    <p class="is-opt-detail">Every flutter_native_splash setting, grouped. Leave a field blank to omit it from pubspec.yaml.</p>

                    ${splashOptionGroup({
                      id: 'splashOptGeneral',
                      title: 'Dark mode',
                      detail: 'Background colour, background image and logo for dark mode live in the splash controls above; the branding image stays here.',
                      open: true,
                      fields: [
                        splashOptionField({ key: 'branding_dark', label: 'Branding image (dark)', kind: 'path',
                          hint: 'Dark-mode variant.',
                          tooltip: 'Dark-mode variant of the branding image. Default: none — the light branding image is reused.' })
                      ].join('')
                    })}

                    ${splashOptionGroup({
                      id: 'splashOptBranding',
                      title: 'Branding',
                      detail: 'A secondary image pinned to an edge of the splash.',
                      fields: [
                        splashOptionField({ key: 'branding', label: 'Branding image', kind: 'path', placeholder: 'assets/brand.png',
                          hint: 'Secondary image, e.g. a partner logo.',
                          tooltip: 'A secondary image pinned to an edge of the splash, typically a partner or studio logo. Default: none.' }),
                        splashOptionField({ key: 'branding_dark', label: 'Branding image (dark)', kind: 'path',
                          hint: 'Dark-mode variant.',
                          tooltip: 'Dark-mode variant of the branding image. Default: none — the light branding image is reused.' }),
                        splashOptionField({ key: 'branding_mode', label: 'Branding position', kind: 'select', options: [
                          { value: '', label: 'Default (bottom)' },
                          { value: 'bottom', label: 'Bottom' },
                          { value: 'bottomRight', label: 'Bottom right' },
                          { value: 'bottomLeft', label: 'Bottom left' }
                        ],
                          hint: 'Where the branding image is pinned.',
                          tooltip: 'Edge the branding image is pinned to. Default: bottom (centred).' }),
                        splashOptionField({ key: 'branding_bottom_padding', label: 'Bottom padding (px)', kind: 'number', min: 0, placeholder: '0',
                          hint: 'Space between branding and the bottom edge.',
                          tooltip: 'Gap in logical pixels between the branding image and the bottom edge, on all platforms. Default: 0.' }),
                        splashOptionField({ key: 'branding_bottom_padding_android', label: 'Bottom padding — Android (px)', kind: 'number', min: 0,
                          hint: 'Overrides the padding on Android.',
                          tooltip: 'Android-only override for the branding bottom padding. Default: uses branding_bottom_padding.' }),
                        splashOptionField({ key: 'branding_bottom_padding_ios', label: 'Bottom padding — iOS (px)', kind: 'number', min: 0,
                          hint: 'Overrides the padding on iOS.',
                          tooltip: 'iOS-only override for the branding bottom padding. Default: uses branding_bottom_padding.' })
                      ].join('')
                    })}

                    ${splashOptionGroup({
                      id: 'splashOptAlignment',
                      title: 'Alignment &amp; behaviour',
                      detail: 'How images sit on each platform, plus orientation and SDK floor. Fullscreen lives in the controls above.',
                      fields: [
                        splashOptionField({ key: 'android_gravity', label: 'Android image alignment', kind: 'select', options: [
                          { value: '', label: 'Default (center)' },
                          { value: 'center', label: 'center' },
                          { value: 'top', label: 'top' },
                          { value: 'bottom', label: 'bottom' },
                          { value: 'left', label: 'left' },
                          { value: 'right', label: 'right' },
                          { value: 'fill', label: 'fill' },
                          { value: 'fill_horizontal', label: 'fill_horizontal' },
                          { value: 'fill_vertical', label: 'fill_vertical' },
                          { value: 'center_horizontal', label: 'center_horizontal' },
                          { value: 'center_vertical', label: 'center_vertical' }
                        ],
                          hint: 'How the logo sits on the Android viewport.',
                          tooltip: 'Android gravity for the splash image: where it anchors and whether it stretches. Default: center.' }),
                        splashOptionField({ key: 'ios_content_mode', label: 'iOS content mode', kind: 'select', options: [
                          { value: '', label: 'Default (center)' },
                          { value: 'center', label: 'center' },
                          { value: 'scaleToFill', label: 'scaleToFill' },
                          { value: 'scaleAspectFit', label: 'scaleAspectFit' },
                          { value: 'scaleAspectFill', label: 'scaleAspectFill' },
                          { value: 'top', label: 'top' },
                          { value: 'bottom', label: 'bottom' },
                          { value: 'left', label: 'left' },
                          { value: 'right', label: 'right' },
                          { value: 'topLeft', label: 'topLeft' },
                          { value: 'topRight', label: 'topRight' },
                          { value: 'bottomLeft', label: 'bottomLeft' },
                          { value: 'bottomRight', label: 'bottomRight' }
                        ],
                          hint: 'How the logo scales on iOS.',
                          tooltip: 'iOS UIImageView content mode for the splash image (fit, fill, anchor). Default: center.' }),
                        splashOptionField({ key: 'web_image_mode', label: 'Web image mode', kind: 'select', options: [
                          { value: '', label: 'Default (center)' },
                          { value: 'center', label: 'center' },
                          { value: 'contain', label: 'contain' },
                          { value: 'stretch', label: 'stretch' },
                          { value: 'cover', label: 'cover' }
                        ],
                          hint: 'How the logo scales on web.',
                          tooltip: 'CSS object-fit behaviour for the splash image on web. Default: center.' }),
                        splashOptionField({ key: 'android_screen_orientation', label: 'Android screen orientation', kind: 'select', options: [
                          { value: '', label: 'Default' },
                          { value: 'portrait', label: 'portrait' },
                          { value: 'landscape', label: 'landscape' },
                          { value: 'sensorPortrait', label: 'sensorPortrait' },
                          { value: 'sensorLandscape', label: 'sensorLandscape' },
                          { value: 'fullSensor', label: 'fullSensor' },
                          { value: 'locked', label: 'locked' }
                        ],
                          hint: 'Locks splash orientation on Android.',
                          tooltip: 'Screen orientation Android uses while the splash is shown. Default: unset (follows the app).' }),
                        splashOptionField({ key: 'android_min_sdk', label: 'Minimum Android SDK', kind: 'number', min: 16, placeholder: '16',
                          hint: 'Android 12 splash needs API 31+.',
                          tooltip: 'Minimum Android SDK level written where relevant; Android 12 splash also needs API 31+. Default: 16.' }),
                        splashOptionField({ key: 'info_plist_files', label: 'Custom Info.plist files', kind: 'list', placeholder: 'ios/Runner/Info-Debug.plist',
                          hint: 'One path per line.',
                          tooltip: 'Extra Info.plist files to patch with splash settings, e.g. a debug variant. Default: none (only ios/Runner/Info.plist).' })
                      ].join('')
                    })}

                    ${splashOptionGroup({
                      id: 'splashOptPlatform',
                      title: 'Platform overrides',
                      detail: 'Per-platform values. When set, they replace the general value for that platform.',
                      fields: platformOverrideFields()
                    })}

                    ${splashOptionGroup({
                      id: 'splashOptAndroid12',
                      title: 'Android 12+',
                      detail: 'Android 12+ uses its own icon-window model. Background images are not supported here.',
                      fields: [
                        splashOptionField({ key: 'android_12.color', label: 'Window color', kind: 'color',
                          hint: 'Background of the icon window.',
                          tooltip: 'Background colour of the Android 12+ splash icon window (light mode). Default: none — falls back to the general background color.' }),
                        splashOptionField({ key: 'android_12.color_dark', label: 'Window color (dark)', kind: 'color',
                          hint: 'Icon-window background in dark mode.',
                          tooltip: 'Background colour of the Android 12+ icon window in dark mode. Default: none.' }),
                        splashOptionField({ key: 'android_12.image', label: 'Center icon', kind: 'path',
                          hint: '1152×1152 icon, fits inside a circle.',
                          tooltip: 'Icon shown inside the Android 12+ splash circle; supply 1152×1152 with the artwork in the middle 768×768. Default: built from your app icon foreground.' }),
                        splashOptionField({ key: 'android_12.image_dark', label: 'Center icon (dark)', kind: 'path',
                          hint: 'Dark-mode icon variant.',
                          tooltip: 'Dark-mode variant of the Android 12+ centre icon. Default: none — the light icon is reused.' }),
                        splashOptionField({ key: 'android_12.icon_background_color', label: 'Icon background', kind: 'color',
                          hint: 'Backdrop behind the icon.',
                          tooltip: 'Colour drawn behind the Android 12+ icon window. Default: transparent/none.' }),
                        splashOptionField({ key: 'android_12.icon_background_color_dark', label: 'Icon background (dark)', kind: 'color',
                          hint: 'Icon backdrop in dark mode.',
                          tooltip: 'Dark-mode colour drawn behind the Android 12+ icon window. Default: none.' }),
                        splashOptionField({ key: 'android_12.branding', label: 'Branding 800×320', kind: 'path',
                          hint: 'Bottom image, 800×320.',
                          tooltip: 'Android 12+ bottom branding image; must be 800×320. Default: none.' }),
                        splashOptionField({ key: 'android_12.branding_dark', label: 'Branding (dark) 800×320', kind: 'path',
                          hint: 'Dark-mode branding, 800×320.',
                          tooltip: 'Dark-mode variant of the Android 12+ bottom branding image (800×320). Default: none.' })
                      ].join('')
                    })}

                    ${splashOptionGroup({
                      id: 'splashOptPlatforms',
                      title: 'Platform selection',
                      detail: 'Turn generation on or off per platform. Android and iOS are on by default.',
                      fields: [
                        splashOptionField({ key: 'android', label: 'Generate for Android', kind: 'checkbox', checked: true,
                          tooltip: 'Write Android splash resources. Default: on.' }),
                        splashOptionField({ key: 'ios', label: 'Generate for iOS', kind: 'checkbox', checked: true,
                          tooltip: 'Write the iOS launch screen and asset catalog. Default: on.' }),
                        splashOptionField({ key: 'web', label: 'Generate for web', kind: 'checkbox',
                          tooltip: 'Write the web splash (index.html + icons). Default: off.' })
                      ].join('')
                    })}
                </details>

                <div class="is-splash-warning"><i class="fas fa-circle-info"></i><span>These previews model native composition. Device aspect ratio, status bars, and OEM launch animation can vary.</span></div>

                <fieldset class="is-layer-choice is-config-target" id="splashConfigTargetChoice">
                    <legend>Where to write <span class="mono">flutter_native_splash</span> config</legend>
                    <label><input type="radio" name="splashConfigTarget" value="pubspec" checked> pubspec.yaml</label>
                    <label><input type="radio" name="splashConfigTarget" value="file"> Separate flutter_native_splash.yaml</label>
                    <p class="is-layer-status">Only one source is honored. If the other already exists, the generate step stops so nothing is shadowed.</p>
                </fieldset>

                <button class="btn btn-primary btn-block" id="configNativeSplashBtn" type="button" disabled>
                    <i class="fas fa-clipboard-check"></i> Review &amp; Generate Splash
                </button>
                <button id="runNativeSplashCliBtn" type="button" hidden aria-hidden="true"></button>
                <div class="is-review-panel" id="splashReviewPanel" hidden>
                    <div class="is-review-head">
                        <div><h3>Review splash changes</h3><p>Android and iOS platform snapshots will be captured before generation.</p></div>
                        <button class="btn btn-quiet btn-xs" id="closeSplashReviewBtn" type="button">Close</button>
                    </div>
                    <ul class="is-review-list">
                        <li>Asset: assets/air_flutter_icon/splash.png</li>
                        <li id="splashReviewCornerNote">Artwork corners: original</li>
                        <li id="splashReviewConfigNote">Configuration: flutter_native_splash in pubspec.yaml</li>
                        <li id="splashReviewBackgroundNote" hidden></li>
                        <li>Command: flutter pub add --dev flutter_native_splash &amp;&amp; dart run flutter_native_splash:create</li>
                        <li>Snapshot: Android res + iOS Assets.xcassets and LaunchScreen.storyboard</li>
                    </ul>
                    <div class="is-btn-row">
                        <button class="btn btn-primary" id="confirmSplashApplyBtn" type="button">Generate Splash</button>
                        <button class="btn btn-quiet" id="cancelSplashApplyBtn" type="button">Cancel</button>
                    </div>
                </div>
                <div class="is-success-summary" id="splashApplySummary" hidden>
                    <div><i class="fas fa-circle-check"></i><strong>Splash screens generated</strong></div>
                    <p id="splashApplySummaryText"></p>
                </div>
            </section>`;
}
