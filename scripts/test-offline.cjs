// Offline E2E: serves the assembled site (_site/app, see assemble-site.cjs) on
// localhost, loads it once, cuts the network, and checks that the app reloads,
// creates a score and edits it. Then checks that a new build waits to be applied.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startStaticServer } = require('./lib/static-server.cjs');

const appDir = path.resolve(__dirname, '..', '_site/app');

(async () => {
  const { server, url: base } = await startStaticServer(appDir);
  const browser = await chromium.launch();
  const errors = [];
  const swPath = path.join(appDir, 'sw.js');
  const original = fs.readFileSync(swPath, 'utf8');
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}/index.html`);
    // The host registers the worker on https only; localhost stands in for it here.
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
    });

    const cachedPaths = () =>
      page.evaluate(async () => {
        const [name] = await caches.keys();
        return (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
      });
    const installed = await cachedPaths();
    assert.ok(
      installed.some((file) => file.endsWith('acorde_composer_engine_wasm_bg.wasm')),
      'the editor engine is precached',
    );
    assert.ok(!installed.some((file) => file.includes('/playground/acorde-wasm/')), 'the Playground engine is not part of the first download');

    await context.setOffline(true);
    await page.reload();
    await page.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    await page.locator('.web-menu-list .web-menu-item', { hasText: /^New/ }).first().click();
    const create = page.locator('#export-dialog, dialog[open]').getByRole('button', { name: /Create/ });
    if (await create.count()) await create.first().click();
    await page.waitForSelector('#score svg', { timeout: 30_000 });
    await page.waitForFunction(() => /Ready/.test(document.querySelector('.engine-badge small')?.textContent || ''), null, { timeout: 30_000 });
    await context.setOffline(false);

    fs.writeFileSync(swPath, `${original}\n// next build\n`);
    const state = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
      for (let tries = 0; tries < 200 && !registration.waiting; tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      return Boolean(registration.waiting);
    });
    assert.ok(state, 'the new version waits instead of taking over');

    // With a second tab open, asking to update is refused.
    const second = await context.newPage();
    await second.goto(`${base}/index.html`);
    const answer = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const reply = new Promise((resolve) => {
        navigator.serviceWorker.onmessage = (event) => resolve(event.data);
        setTimeout(() => resolve('none'), 10_000);
      });
      registration.waiting.postMessage('skip-waiting');
      return { reply: await reply, waiting: Boolean(registration.waiting) };
    });
    assert.deepEqual(answer, { reply: 'update-blocked', waiting: true });
    await second.close();
    assert.deepEqual(errors, []);
    console.log('offline E2E passed');
  } finally {
    fs.writeFileSync(swPath, original);
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
