'use strict';
/**
 * Builds the scratch Flutter project the native writer runs against.
 *
 * By default it materialises the same tree `flutter create --platforms=android,ios`
 * produces for the files the splash writer touches (that is what makes the run
 * hermetic and fast). Pass `{ flutter: true }` to shell out to a real
 * `flutter create` instead, when a Flutter SDK is on PATH.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const png = require('./png');

const FLUTTER_STYLES = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="LaunchTheme" parent="@android:style/Theme.Light.NoTitleBar">
        <item name="android:windowBackground">@drawable/launch_background</item>
    </style>
    <style name="NormalTheme" parent="@android:style/Theme.Light.NoTitleBar">
        <item name="android:windowBackground">?android:colorBackground</item>
    </style>
</resources>
`;

const FLUTTER_LAUNCH_BACKGROUND = `<?xml version="1.0" encoding="utf-8"?>
<!-- Modify this file to customize your launch splash screen -->
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@android:color/white" />
</layer-list>
`;

const FLUTTER_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="scratch">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

const FLUTTER_STORYBOARD = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<document type="com.apple.InterfaceBuilder3.CocoaTouch.Storyboard.XIB" version="3.0" launchScreen="YES" initialViewController="01J-lp-oVM">
    <scenes>
        <scene sceneID="EHf-IW-A2E">
            <objects>
                <viewController id="01J-lp-oVM" sceneMemberID="viewController">
                    <view key="view" contentMode="scaleToFill" id="Ze5-6b-2t3">
                        <autoresizingMask key="autoresizingMask" widthSizable="YES" heightSizable="YES"/>
                        <subviews>
                            <imageView opaque="NO" clipsSubviews="YES" multipleTouchEnabled="YES" contentMode="center" image="LaunchImage" translatesAutoresizingMaskIntoConstraints="NO" id="YRO-k0-Ey4"></imageView>
                        </subviews>
                        <color key="backgroundColor" red="1" green="1" blue="1" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>
                        <constraints>
                            <constraint firstItem="YRO-k0-Ey4" firstAttribute="centerX" secondItem="Ze5-6b-2t3" secondAttribute="centerX" id="1a2-6s-vTC"/>
                            <constraint firstItem="YRO-k0-Ey4" firstAttribute="centerY" secondItem="Ze5-6b-2t3" secondAttribute="centerY" id="4X2-HB-R7a"/>
                        </constraints>
                    </view>
                </viewController>
                <placeholder placeholderIdentifier="IBFirstResponder" id="iYj-Kq-Ea1" sceneMemberID="firstResponder"/>
            </objects>
        </scene>
    </scenes>
    <resources>
        <image name="LaunchImage" width="168" height="185"/>
    </resources>
</document>
`;

const FLUTTER_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDisplayName</key>
	<string>Scratch</string>
	<key>UILaunchStoryboardName</key>
	<string>LaunchScreen</string>
</dict>
</plist>
`;

function write(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function launchImageContents(entries) {
  return `${JSON.stringify({ images: entries, info: { author: 'xcode', version: 1 } }, null, 2)}\n`;
}

/**
 * @param {string} root
 * @param {object} options
 * @param {boolean} [options.flutter]      use a real `flutter create`
 * @param {object}  [options.existing]     seed pre-existing project state
 */
function createScratchProject(root, options = {}) {
  fs.mkdirSync(root, { recursive: true });
  const existing = options.existing || {};

  if (options.flutter) {
    execFileSync('flutter', ['create', '--platforms=android,ios', '--org', 'dev.airflutter', '--project-name', 'native_splash_scratch', '.'], {
      cwd: root,
      stdio: 'pipe'
    });
  } else {
    write(root, 'pubspec.yaml', 'name: native_splash_scratch\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\ndependencies:\n  flutter:\n    sdk: flutter\n');
    write(root, 'android/app/build.gradle', 'android {\n    defaultConfig {\n        minSdkVersion 21\n    }\n}\n');
    write(root, 'android/app/src/main/AndroidManifest.xml', FLUTTER_MANIFEST);
    write(root, 'android/app/src/main/res/values/styles.xml', FLUTTER_STYLES);
    write(root, 'android/app/src/main/res/drawable/launch_background.xml', FLUTTER_LAUNCH_BACKGROUND);
    write(root, 'ios/Runner/Info.plist', FLUTTER_PLIST);
    write(root, 'ios/Runner/Base.lproj/LaunchScreen.storyboard', FLUTTER_STORYBOARD);
    write(root, 'ios/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json', `${JSON.stringify({ images: [], info: { author: 'xcode', version: 1 } }, null, 2)}\n`);
  }

  const launchSet = 'ios/Runner/Assets.xcassets/LaunchImage.imageset';
  const existingEntries = existing.iosLaunchImageEntries;
  if (existingEntries) {
    // A project that only ships some scales, e.g. the "iOS 1x only" edge case.
    for (const entry of existingEntries) {
      write(root, `${launchSet}/${entry.filename}`, png.solidPng(entry.width, entry.height, '#FFFFFF'));
    }
    write(root, `${launchSet}/Contents.json`, launchImageContents(existingEntries.map(entry => ({
      filename: entry.filename,
      idiom: 'universal',
      scale: entry.scale
    }))));
  } else {
    write(root, `${launchSet}/LaunchImage.png`, png.solidPng(1, 1, '#FFFFFF'));
    write(root, `${launchSet}/LaunchImage@2x.png`, png.solidPng(1, 1, '#FFFFFF'));
    write(root, `${launchSet}/LaunchImage@3x.png`, png.solidPng(1, 1, '#FFFFFF'));
    write(root, `${launchSet}/Contents.json`, launchImageContents([
      { filename: 'LaunchImage.png', idiom: 'universal', scale: '1x' },
      { filename: 'LaunchImage@2x.png', idiom: 'universal', scale: '2x' },
      { filename: 'LaunchImage@3x.png', idiom: 'universal', scale: '3x' }
    ]));
  }

  if (existing.androidNightOnly) {
    // A project that only has dark resources today (the "dark-only project" edge case).
    write(root, 'android/app/src/main/res/values-night/styles.xml', FLUTTER_STYLES);
    write(root, 'android/app/src/main/res/drawable-night/launch_background.xml', FLUTTER_LAUNCH_BACKGROUND);
  }

  return root;
}

module.exports = { createScratchProject, FLUTTER_STYLES, FLUTTER_LAUNCH_BACKGROUND };
