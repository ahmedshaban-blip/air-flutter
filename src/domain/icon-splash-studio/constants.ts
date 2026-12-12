/**
 * Icon & splash studio constants - the density list, the icon slot list, the package
 * asset directory and the on-disk state layout the service writes.
 *
 * Extracted verbatim from ./index.ts. Not part of the package's public surface.
 */

import type { AndroidDensity } from './types';

const DENSITIES: AndroidDensity[] = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];

const PACKAGE_ASSET_DIR = 'assets/air_flutter_icon';

const STATE_DIR = '.air-flutter';

const STATE_FILE = 'icon-splash-state.json';

const STATE_IMAGE_DIR = 'icon-splash';

const IOS_ICON_SLOTS = [
  'iphone:20x20:2x', 'iphone:20x20:3x', 'iphone:29x29:2x', 'iphone:29x29:3x',
  'iphone:40x40:2x', 'iphone:40x40:3x', 'iphone:60x60:2x', 'iphone:60x60:3x',
  'ipad:20x20:1x', 'ipad:20x20:2x', 'ipad:29x29:1x', 'ipad:29x29:2x',
  'ipad:40x40:1x', 'ipad:40x40:2x', 'ipad:76x76:1x', 'ipad:76x76:2x',
  'ipad:83.5x83.5:2x', 'ios-marketing:1024x1024:1x'
];

export { DENSITIES, PACKAGE_ASSET_DIR, STATE_DIR, STATE_FILE, STATE_IMAGE_DIR, IOS_ICON_SLOTS };
