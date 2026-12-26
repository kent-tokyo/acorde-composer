#!/usr/bin/env node
// Renders the Composer page view and MuseScore 3 output of the same files as PNGs,
// for side-by-side reading. Usage: node engraving.cjs <out_dir> <file.xml>...
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright');
const { startStaticServer } = require('../lib/static-server.cjs');

const PAGES = 3;

async function main() {
  const [out, ...files] = process.argv.slice(2);
  if (!out || files.length === 0) {
    console.error('usage: engraving.cjs <out_dir> <file.xml>...');
    process.exit(2);
  }
  fs.mkdirSync(out, { recursive: true });
  const { server, url } = await startStaticServer(path.join(__dirname, '..', '..', 'src'));
  const browser = await chromium.launch();
  try {
    for (const file of files.map((f) => path.resolve(f))) {
      const name = path.basename(file);
      const context = await browser.newContext({ viewport: { width: 1400, height: 1500 } });
      // Without the file system access API the page opens a plain file chooser.
      await context.addInitScript(() => {
        delete window.showOpenFilePicker;
        delete window.showSaveFilePicker;
      });
      const page = await context.newPage();
      await page.goto(`${url}/index.html`);
      await page.waitForSelector('#score .acorde-measure-hit-area', { state: 'attached' });
      await page.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
      await chooser.setFiles(file);
      await page.waitForFunction((n) => document.querySelector('#file-name')?.textContent === n, name);
      await page.waitForSelector('.score-paper.page-view #score svg', { timeout: 60000 });
      const pages = await page.$$('#score svg');
      for (let i = 0; i < Math.min(PAGES, pages.length); i += 1) {
        await pages[i].screenshot({ path: path.join(out, `${name}.composer-${i + 1}.png`) });
      }
      await context.close();
      const mscore = spawnSync('mscore3', ['-o', path.join(out, `${name}.musescore.png`), '-r', '100', file], { env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' }, stdio: 'ignore' });
      if (mscore.status !== 0) console.error(`mscore3 failed for ${name}`);
      console.log(`${name}: ${pages.length} Composer page(s)`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
