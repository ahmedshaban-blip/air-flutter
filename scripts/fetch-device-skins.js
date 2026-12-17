#!/usr/bin/env node
/**
 * Downloads open-source realistic device frame PNGs into media/device-skins/
 * so both Embedded Studio (Mode 2) and Floating Device Window (Mode 3) render
 * real hardware bezels (Galaxy S24 Ultra, Pixel 8 Pro, iPhone 15 Pro Max, Galaxy S23).
 *
 * Sources:
 * - oursky/mockuphone.com (Apache-2.0)
 * - larskristianhaga/Android-emulator-skins (AOSP)
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const OUTPUT_DIR = path.join(__dirname, '..', 'media', 'device-skins');

const SKIN_SOURCES = [
  {
    id: 's24-ultra',
    fileName: 's24-ultra.png',
    urls: [
      'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/samsung-galaxys24ultra-titaniumblack-portrait.png',
      'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/samsung-galaxys24ultra-titaniumgray-portrait.png'
    ]
  },
  {
    id: 'pixel-8-pro',
    fileName: 'pixel-8-pro.png',
    urls: [
      'https://raw.githubusercontent.com/larskristianhaga/Android-emulator-skins/main/pixel_8_pro/back.png',
      'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/google-pixel8-obsidian-portrait.png'
    ]
  },
  {
    id: 'iphone-15-pro-max',
    fileName: 'iphone-15-pro-max.png',
    urls: [
      'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/apple-iphone15promax-blacktitanium-portrait.png',
      'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/apple-iphone15pro-blacktitanium-portrait.png'
    ]
  },
  {
    id: 'galaxy-s23',
    fileName: 'galaxy-s23.png',
    urls: [
      'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/samsung-galaxys23-phantomblack-portrait.png'
    ]
  }
];

function downloadBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error('Too many redirects'));
      return;
    }
    https
      .get(url, { headers: { 'User-Agent': 'air-flutter-skin-fetcher' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          resolve(downloadBuffer(res.headers.location, redirects + 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

async function fetchOne(skin) {
  for (const url of skin.urls) {
    try {
      const buf = await downloadBuffer(url);
      if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50) {
        const dest = path.join(OUTPUT_DIR, skin.fileName);
        fs.writeFileSync(dest, buf);
        return { id: skin.id, fileName: skin.fileName, bytes: buf.length, url };
      }
    } catch {
      // Try next mirror URL
    }
  }
  return { id: skin.id, fileName: skin.fileName, bytes: 0, error: 'All URLs failed' };
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const manifest = [];

  for (const skin of SKIN_SOURCES) {
    process.stdout.write(`Fetching ${skin.id}... `);
    const result = await fetchOne(skin);
    manifest.push(result);
    if (result.bytes > 0) {
      console.log(`OK (${Math.round(result.bytes / 1024)} KB)`);
    } else {
      console.log(`SKIPPED (${result.error})`);
    }
  }

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'skins-manifest.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), skins: manifest }, null, 2)
  );
  console.log(`\nDone. Skins saved to ${OUTPUT_DIR}`);
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
