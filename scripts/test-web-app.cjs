// Browser E2E for the Composer web app: serves src/, loads index.html in
// Chromium with the browser host (no Electron), opens a MusicXML score through
// the file picker fallback, edits it, saves it as a download, and checks the
// in-page menu. Requires `npm run build:web -- --with-engine` (or build:engine-wasm + build:web).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const fixture = path.join(root, 'qa/fixtures/multivoice-ui.musicxml');
const MIME_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.svg', 'image/svg+xml'],
  ['.wasm', 'application/wasm'],
]);

for (const required of ['engine/pkg/acorde_composer_engine_wasm_bg.wasm', 'host/dist/browser-host.js']) {
  if (!fs.existsSync(path.join(srcDir, required))) throw new Error(`Missing ${required}. Run \`npm run build:web -- --with-engine\`.`);
}

const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  const target = path.resolve(srcDir, path.posix.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^\/+/, ''));
  if (!target.startsWith(`${srcDir}${path.sep}`) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    response.writeHead(404); response.end(); return;
  }
  response.writeHead(200, { 'cache-control': 'no-store', 'content-type': MIME_TYPES.get(path.extname(target)) || 'application/octet-stream' });
  fs.createReadStream(target).pipe(response);
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const errors = [];
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    // Exercise the portable path (Firefox/Safari): no File System Access API.
    await context.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(`${base}/index.html`);

    assert.equal(await page.evaluate(() => window.acorde?.host), 'browser');

    // In-page application menu built from the shared menu template.
    const menuLabels = await page.locator('.web-menubar .web-menubar-item').allTextContents();
    assert.ok(menuLabels.includes('File') && menuLabels.includes('Edit'), `menu bar: ${menuLabels.join(', ')}`);

    // Open a MusicXML score from File > Open… through the <input type=file> fallback.
    await page.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
    await chooser.setFiles(fixture);
    await page.waitForFunction(() => document.querySelector('#file-name')?.textContent === 'multivoice-ui.musicxml', null, { timeout: 30_000 });
    await page.waitForSelector('#score svg [data-acorde-kind="note"]', { timeout: 30_000 });
    const notes = await page.locator('#score svg [data-acorde-kind="note"]').count();
    assert.ok(notes > 0, 'opened score renders notes');
    await page.waitForFunction(() => /Ready/.test(document.querySelector('.engine-badge small')?.textContent || ''), null, { timeout: 10_000 });

    // Edit: transpose the first note up with the keyboard, then undo/redo through the engine.
    await page.locator('#score svg [data-acorde-kind="note"]').first().click();
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => !document.querySelector('#undo-button')?.disabled, null, { timeout: 10_000 });

    // File > Save falls back to a download in browsers without File System Access.
    await page.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.web-menu-list .web-menu-item', { hasText: /^Save/ }).first().click()]);
    const saved = fs.readFileSync(await download.path(), 'utf8');
    assert.match(saved, /<score-partwise/);
    assert.match(download.suggestedFilename(), /\.musicxml$/);

    assert.deepEqual(errors, []);
    console.log(`web app E2E passed (${notes} notes rendered, saved ${saved.length} bytes)`);
  } catch (error) {
    if (typeof errors !== 'undefined') console.error('page errors:', errors);
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
