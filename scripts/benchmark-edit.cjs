// Times what a person waits for in the browser app: opening a score and
// changing one note, up to the next painted frame. Prints JSON.
// Usage: node scripts/benchmark-edit.cjs [--view page|continuous] [--edits N] [--app-dir DIR] score...
// Needs `npm run build:web -- --with-engine`.
const path = require('node:path');
const { chromium } = require('playwright');
const { startStaticServer } = require('./lib/static-server.cjs');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args.splice(at, 2)[1];
};
const view = option('--view', '');
const edits = Number(option('--edits', 11));
const appDir = path.resolve(root, option('--app-dir', 'src'));
const files = args.length ? args : ['100', '1000'].map((count) => path.join(root, `qa/fixtures/performance/${count}-measures.musicxml`));
if (!Number.isInteger(edits) || edits < 3) throw new Error('--edits must be an integer of at least 3');

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10;
};

// Runs in the page before the app: records how long each engine request takes.
function recordEngineTimes() {
  window.__ops = [];
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function timedPost(message, ...rest) {
    if (message?.request) {
      const started = performance.now();
      const listener = (event) => {
        if (event.data?.id !== message.id) return;
        this.removeEventListener('message', listener);
        window.__ops.push([message.request.op, performance.now() - started]);
      };
      this.addEventListener('message', listener);
    }
    return postMessage.call(this, message, ...rest);
  };
}

async function measure(browser, base, file) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('dialog', (dialog) => dialog.accept());
  await page.addInitScript(() => {
    delete window.showOpenFilePicker;
    delete window.showSaveFilePicker;
  });
  await page.addInitScript(recordEngineTimes);
  await page.goto(`${base}/index.html`);
  await page.waitForSelector('#score .acorde-measure-hit-area', { state: 'attached' });
  if (view)
    await page.evaluate((mode) => {
      $('score-view-mode').value = mode;
      $('score-view-mode').dispatchEvent(new Event('change', { bubbles: true }));
    }, view);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => void document.querySelector('#open-button').click())]);
  const opening = Date.now();
  await chooser.setFiles(file);
  const name = path.basename(file);
  await page.waitForFunction((expected) => document.querySelector('#file-name')?.textContent === expected && document.querySelector('#score [data-acorde-kind="note"]'), name, { timeout: 120_000 });
  const openMs = Date.now() - opening;
  await page.waitForTimeout(1000);
  const runs = await page.evaluate(async (count) => {
    const painted = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const notes = [...document.querySelectorAll('#score [data-acorde-kind="note"]')];
    // A note in the middle of a line, as most are: the first one of a line also moves the margin.
    selectRenderedNote(notes.slice(Math.floor(notes.length / 2)).find((note) => Number(note.dataset.measure) % 4 === 1));
    const results = [];
    for (let index = 0; index < count; index += 1) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      window.__ops.length = 0;
      const started = performance.now();
      await transposeSelected(index % 2 ? -1 : 1);
      const updated = performance.now() - started;
      await painted();
      results.push({ total: performance.now() - started, updated, ops: Object.fromEntries(window.__ops) });
    }
    return results;
  }, edits);
  const shown = await page.evaluate(() => ({ view: document.querySelector('.score-paper').classList.contains('page-view') ? 'page' : 'continuous', elements: document.querySelectorAll('#score *').length }));
  await page.close();
  const ops = Object.fromEntries(Object.keys(runs[0].ops).map((op) => [op, median(runs.map((run) => run.ops[op] || 0))]));
  return { file: name, ...shown, open_ms: openMs, edit_ms: { p50: median(runs.map((run) => run.total)), max: Math.round(Math.max(...runs.map((run) => run.total))) }, engine_ms: ops };
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const { server, url } = await startStaticServer(appDir);
  try {
    for (const file of files) console.log(JSON.stringify(await measure(browser, url, path.resolve(file))));
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
