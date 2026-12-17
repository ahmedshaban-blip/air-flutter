#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const OUTPUT_DIR = path.resolve(__dirname, '..', 'media', 'skins', 'assets');

const ASSETS = [
  {
    file: 'samsung-galaxy-s24-ultra-portrait.png',
    url: 'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/samsung-galaxy-s24-ultra-portrait.png',
  },
  {
    file: 'samsung-galaxy-s24-ultra-landscape.png',
    url: 'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/samsung-galaxy-s24-ultra-landscape.png',
  },
  {
    file: 'google-pixel-8-obsidian-portrait.png',
    url: 'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/google-pixel-8-obsidian-portrait.png',
  },
  {
    file: 'google-pixel-8-obsidian-landscape.png',
    url: 'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/google-pixel-8-obsidian-landscape.png',
  },
  {
    file: 'apple-iphone-15-pro-black-titanium-portrait.png',
    url: 'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/apple-iphone-15-pro-black-titanium-portrait.png',
  },
  {
    file: 'apple-iphone-15-pro-black-titanium-landscape.png',
    url: 'https://raw.githubusercontent.com/oursky/mockuphone.com/master/public/images/mockup_templates/apple-iphone-15-pro-black-titanium-landscape.png',
  },
  {
    file: 'pixel-8-pro-back.webp',
    url: 'https://raw.githubusercontent.com/larskristianhaga/Android-emulator-skins/main/pixel_8_pro/back.webp',
  },
];

function downloadFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      return reject(new Error(`Too many redirects for ${url}`));
    }
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return resolve(downloadFile(res.headers.location, dest, redirects + 1));
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        }
        const out = fs.createWriteStream(dest);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve()));
        out.on('error', reject);
      })
      .on('error', reject);
  });
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  let failed = 0;

  for (const asset of ASSETS) {
    const dest = path.join(OUTPUT_DIR, asset.file);
    try {
      await downloadFile(asset.url, dest);
      const sizeKb = (fs.statSync(dest).size / 1024).toFixed(1);
      console.log(`[ok] ${asset.file} (${sizeKb} KB)`);
    } catch (err) {
      failed += 1;
      console.error(`[fail] ${asset.file}: ${err.message}`);
    }
  }

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main();
