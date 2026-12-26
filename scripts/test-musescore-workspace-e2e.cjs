// Browser E2E for the MuseScore-style workspace. Serves src/ and drives the
// web app in Chromium (fresh browser context = fresh profile).
// Requires `npm run build:web -- --with-engine`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startStaticServer } = require('./lib/static-server.cjs');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');

async function run() {
  for (const required of ['engine/pkg/acorde_composer_engine_wasm_bg.wasm', 'host/dist/browser-host.js']) {
    if (!fs.existsSync(path.join(srcDir, required))) throw new Error(`Missing ${required}. Run \`npm run build:web -- --with-engine\`.`);
  }
  const { server, url } = await startStaticServer(srcDir);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${url}/index.html`);
    const rendererErrors = [];
    page.on('pageerror', (error) => rendererErrors.push(error.message));
    await page.waitForLoadState('domcontentloaded');
    try {
      await page.waitForSelector('.sidebar-tabs');
    } catch (error) {
      const body = (
        await page
          .locator('body')
          .innerText()
          .catch(() => '')
      ).slice(0, 1200);
      throw new Error(`Workspace did not load at ${page.url()}. Renderer errors: ${rendererErrors.join(' | ') || 'none'}. Body: ${body}`, { cause: error });
    }

    assert.deepEqual(await page.locator('.sidebar-tabs button').allTextContents(), ['Palettes', 'Instruments', 'Properties']);
    assert.deepEqual(await page.locator('.note-input-group').evaluateAll((groups) => groups.map((group) => group.dataset.group)), [
      'input',
      'duration',
      'accidentals',
      'lines',
      'articulations',
      'rhythm',
      'voices',
    ]);
    assert.equal(await page.locator('#duration-buttons .duration-button').count(), 7);
    assert.equal(await page.locator('#recovery').isVisible(), false, 'a fresh profile has no recovered draft notice');
    assert.equal(await page.locator('#diagnostics').isVisible(), false, 'empty diagnostics stay hidden');
    assert.equal(await page.locator('#score-meta').isVisible(), false, 'score summary lives in the score tab row');
    assert.match(await page.locator('#score-tab-summary #project-title').innerText(), /\S/);
    assert.equal(await page.locator('#navigator-panel').isVisible(), false, 'Navigator is off by default, as in MuseScore 4');
    await page.evaluate(() => dispatchApplicationMenuCommand('view:navigator'));
    assert.equal(await page.locator('#navigator-panel').isVisible(), true);
    await page.evaluate(() => dispatchApplicationMenuCommand('view:navigator'));
    assert.equal(await page.locator('#navigator-panel').isVisible(), false, 'View > Navigator can hide the panel again');
    await page.evaluate(() => dispatchApplicationMenuCommand('view:playback-toolbar'));
    assert.equal(await page.locator('.musescore-playback').isVisible(), false, 'View > Playback toolbar hides the toolbar');
    await page.evaluate(() => dispatchApplicationMenuCommand('view:playback-toolbar'));
    assert.deepEqual(
      await page.locator('.musescore-playback > *').evaluateAll((elements) => elements.map((element) => element.id || element.className)),
      ['rewind-button', 'play-button', 'loop-button', 'metronome-button', 'playback-settings-button', 'playback-counters', 'bpm-select'],
      'MuseScore Studio playback toolbar order',
    );
    assert.equal(await page.locator('#playback-time').innerText(), '0:00:00.0');
    assert.equal(await page.locator('#playback-measure-beat').innerText(), '1.1');
    const metronomeBefore = await page.locator('#metronome-toggle').isChecked();
    await page.locator('#metronome-button').click();
    assert.equal(await page.locator('#metronome-toggle').isChecked(), !metronomeBefore, 'toolbar metronome drives the Mixer setting');
    assert.equal(await page.locator('#metronome-button').getAttribute('aria-pressed'), String(!metronomeBefore));
    await page.locator('#metronome-button').click();
    await page.locator('#playback-settings-button').click();
    assert.equal(await page.locator('#playback-settings-popover').isVisible(), true);
    assert.equal(await page.locator('#playback-settings-popover #transport-track').count(), 1, 'seek lives in Playback settings');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#playback-settings-popover').isVisible(), false);
    assert.equal(await page.locator('#duration-select').isVisible(), false, 'legacy duration select stays a hidden command source');
    assert.equal(await page.locator('.editor-toolbar .dot-toggle').count(), 0, 'no orphan Dot label remains in the toolbar');
    const firstToolBounds = await page.locator('#note-tool').boundingBox();
    const lastToolBounds = await page.locator('#configure-toolbar-button').boundingBox();
    assert.ok(firstToolBounds && lastToolBounds && Math.abs(firstToolBounds.y - lastToolBounds.y) < 8, 'note input toolbar must fit on one row');
    assert.equal(await page.locator('#select-tool').isVisible(), false, 'MuseScore has no Select button; Esc leaves note input');
    assert.equal(await page.locator('.topbar .musescore-history #undo-button').count(), 1, 'undo/redo sit in the top bar');
    assert.deepEqual(await page.locator('.voice-button').evaluateAll((buttons) => buttons.map((button) => button.getClientRects().length > 0)), [true, true, false, false], 'voices 3–4 are opt-in');
    assert.equal(await page.locator('.right-panel').isVisible(), false);
    assert.deepEqual(await page.locator('.composer-mode-button').allTextContents(), ['Home', 'Score', 'Publish']);
    assert.equal(await page.locator('.composer-mode-button[data-mode="score"]').getAttribute('aria-selected'), 'true');
    await page.locator('.composer-mode-button[data-mode="home"]').click();
    assert.equal(await page.locator('#composer-home').isVisible(), true);
    await page.locator('#home-recent-list').waitFor();
    await page.locator('.composer-mode-button[data-mode="publish"]').click();
    assert.equal(await page.locator('#composer-publish').isVisible(), true);
    assert.equal(await page.locator('.workspace').isVisible(), false);
    await page.locator('.composer-mode-button[data-mode="score"]').click();
    assert.equal(await page.locator('#sidebar-palettes-tab').getAttribute('aria-selected'), 'true');
    assert.ok((await page.locator('.palette-section').count()) >= 10);

    await page.locator('#sidebar-instruments-tab').click();
    assert.equal(await page.locator('#sidebar-instruments-tab').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#sidebar-instruments').isVisible(), true);

    await page.locator('#sidebar-properties-tab').click();
    assert.equal(await page.locator('#properties-panel').isVisible(), true);
    assert.equal(await page.locator('#selection-properties-editor select, #selection-properties-editor input').count(), 6);

    await page.keyboard.press('F9');
    assert.equal(await page.locator('#sidebar-palettes-tab').getAttribute('aria-selected'), 'true');
    await page.keyboard.press('F9');
    assert.equal(await page.locator('.left-rail').isVisible(), false);
    await page.keyboard.press('F9');
    assert.equal(await page.locator('.left-rail').isVisible(), true);

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+F9' : 'Control+F9');
    assert.equal(await page.locator('#palette-search').isVisible(), true);
    await page.keyboard.press('Shift+F9');
    assert.equal(await page.locator('#master-palette-dialog').getAttribute('open'), '');
    await page.keyboard.press('Escape');
    await page.keyboard.press('F10');
    assert.equal(await page.locator('#mixer-settings').getAttribute('open'), '');
    assert.equal(await page.locator('#mixer-settings').evaluate((element) => element.parentElement?.classList.contains('workspace')), true);
    await page.locator('#mixer-close').click();
    await page.locator('.document-title').click();
    await page.keyboard.press('p');
    assert.equal(await page.locator('#piano-panel').isVisible(), true);
    await page.locator('#piano-panel .utility-dock-toggle').click();
    assert.equal(await page.locator('#piano-panel').evaluate((element) => element.classList.contains('floating')), true);
    await page.locator('#piano-panel .utility-dock-toggle').click();
    await page.keyboard.press('p');
    assert.equal(await page.locator('#piano-panel').isVisible(), false);
    await page.locator('#workspace-select').selectOption('review');
    assert.equal(await page.locator('#timeline-panel').isVisible(), true);
    assert.equal(await page.locator('#sidebar-properties-tab').getAttribute('aria-selected'), 'true');
    await page.locator('#workspace-select').selectOption('default');

    // New draws the score asynchronously, so wait past the areas already on screen.
    await page.locator('#score .acorde-measure-hit-area').evaluateAll((areas) => areas.forEach((area) => { area.dataset.stale = '1'; }));
    await page.locator('#new-button').evaluate((button) => button.click());
    const measure = page.locator('#score .acorde-measure-hit-area:not([data-stale])').first();
    await measure.waitFor();
    await page.keyboard.press('N');
    assert.equal(await page.locator('#note-tool').getAttribute('aria-pressed'), 'true');
    const measureBounds = await measure.boundingBox();
    assert.ok(measureBounds, 'measure hit area must have screen geometry');
    await page.mouse.click(measureBounds.x + 24, measureBounds.y + 24);
    const notes = page.locator('#score [data-acorde-kind="note"]');
    await notes.first().waitFor();
    const initialNoteCount = await notes.count();
    await notes.first().click();
    await page.locator('#sidebar-properties-tab').click();
    await assert.doesNotReject(async () => {
      await page.locator('#selection-properties-summary').waitFor({ state: 'visible' });
      assert.doesNotMatch(await page.locator('#selection-properties-summary').innerText(), /^Select /);
    });

    await page.keyboard.press('5');
    assert.equal(await page.locator('#duration-select').inputValue(), 'quarter');
    assert.equal(await page.locator('#duration-quarter').getAttribute('aria-pressed'), 'true');
    await page.locator('#duration-eighth').click();
    assert.equal(await page.locator('#duration-select').inputValue(), 'eighth');
    assert.equal(await page.locator('#duration-eighth').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#duration-quarter').getAttribute('aria-pressed'), 'false');
    await page.locator('#dot-button').click();
    assert.equal(await page.locator('#dot-button').getAttribute('aria-pressed'), 'true');
    await page.locator('#dot-button').click();
    await page.locator('#duration-quarter').click();
    assert.equal(await page.locator('#duration-select').inputValue(), 'quarter');
    await notes.first().click();
    await page.locator('#tuplet-button').click();
    await page.waitForFunction(() => document.getElementById('tuplet-button')?.getAttribute('aria-pressed') === 'true');
    await notes.first().click();
    await page.locator('#tuplet-button').click();
    await page.waitForFunction(() => document.getElementById('tuplet-button')?.getAttribute('aria-pressed') === 'false');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      selectedAddress = null;
    });
    await page.locator('#tuplet-button').click();
    assert.equal(await page.locator('#tuplet-select').inputValue(), '3:2', 'without a selection the triplet button arms triplet input');
    await page.locator('#tuplet-button').click();
    assert.equal(await page.locator('#tuplet-select').inputValue(), '', 'and a second click disarms it');
    assert.equal(await page.locator('#tuplet-button').getAttribute('aria-pressed'), 'false');
    await notes.first().click();
    await page.keyboard.press('N');
    await page.keyboard.press('A');
    await page.waitForFunction((count) => document.querySelectorAll('#score [data-acorde-kind="note"]').length > count, initialNoteCount);

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+2' : 'Control+Alt+2');
    assert.equal(await page.locator('#voice-select').inputValue(), '1');
    assert.equal(await page.locator('.voice-button[data-voice="1"]').getAttribute('aria-pressed'), 'true');
    const refreshedMeasure = page.locator('#score .acorde-measure-hit-area').first();
    const refreshedBounds = await refreshedMeasure.boundingBox();
    assert.ok(refreshedBounds, 'rerendered measure must have screen geometry');
    await page.mouse.click(refreshedBounds.x + 48, refreshedBounds.y + 32);
    await page.locator('#score [data-acorde-kind="note"][data-voice="1"]').first().waitFor();
    assert.deepEqual(rendererErrors, [], 'workspace interactions must not raise renderer exceptions');

    assert.ok((await page.locator('#score-document-tabs .score-document-tab').count()) >= 2);
    await page.evaluate(() => dispatchApplicationMenuCommand('file:export'));
    assert.equal(await page.locator('#export-dialog').getAttribute('open'), '', 'File > Export… opens the export dialog');
    assert.deepEqual(await page.locator('#export-format option').evaluateAll((options) => options.map((option) => option.value)), ['pdf', 'svg', 'png', 'musicxml', 'mxl', 'mscz', 'mei', 'midi', 'abc', 'wav']);
    assert.equal(await page.locator('#export-page-options').isVisible(), true);
    await page.locator('#export-format').selectOption('midi');
    assert.equal(await page.locator('#export-page-options').isVisible(), false);
    assert.equal(await page.locator('#export-target-list input[value="score"]').isChecked(), true);
    await page.locator('#export-cancel').click();
    assert.equal(await page.locator('#export-dialog').getAttribute('open'), null);
    await page.evaluate(() => dispatchApplicationMenuCommand('file:new'));
    assert.equal(await page.locator('#template-dialog').getAttribute('open'), '');
    assert.equal(await page.locator('#new-score-key option').count(), 15);
    assert.equal(await page.locator('#new-score-measures').inputValue(), '32');
    await page.locator('#template-dialog button[value="cancel"]').click();
    assert.equal(await page.locator('#template-dialog').getAttribute('open'), null, 'Cancel closes New score without creating or prompting');
    assert.equal(await page.locator('#ui-dialog[open]').count(), 0);
    const measureCount = () => page.evaluate(() => currentScore.parts[0].staves[0].measures.length);
    const appendBase = await measureCount();
    await page.evaluate(() => dispatchApplicationMenuCommand('add:measure'));
    await page.waitForFunction((count) => currentScore.parts[0].staves[0].measures.length === count + 1, appendBase);
    await page.evaluate(() => {
      selectedRange = [1, 1];
      selectedAddress = { part: 0, staff: 0, measure: 1, voice: 0, note: 0 };
      void dispatchApplicationMenuCommand('add:measure-insert');
    });
    await page.waitForFunction((count) => currentScore.parts[0].staves[0].measures.length === count + 2, appendBase);
    await page.evaluate(() => {
      selectedRange = [1, 2];
      selectedAddress = { part: 0, staff: 0, measure: 1, voice: 0, note: 0 };
      void dispatchApplicationMenuCommand('tools:remove-range');
    });
    await page.waitForFunction((count) => currentScore.parts[0].staves[0].measures.length === count, appendBase);
    assert.equal(await page.evaluate(() => selectedRange), null, 'Remove selected range clears the removed selection');
    await page.evaluate(() => {
      selectedRange = null;
      selectedAddress = { part: 0, staff: 0, measure: 0, voice: 0, note: 0 };
      void dispatchApplicationMenuCommand('add:measure-insert');
    });
    await page.locator('#ui-dialog[open] .ui-dialog-message').waitFor();
    assert.match(await page.locator('#ui-dialog[open] .ui-dialog-message').innerText(), /before the first measure/, 'insert before measure 1 explains the Acorde limit');
    await page.locator('#ui-dialog[open] button[value="default"]').click();
    assert.equal(await measureCount(), appendBase);
    await page.evaluate(() => {
      selectedAddress = null;
    });
    await page.keyboard.press('F6');
    assert.ok(
      await page.evaluate(() => Boolean(document.activeElement?.closest('.composer-mode-tabs, .musescore-score-actions, .musescore-playback, .editor-toolbar, .sidebar-tabs, #score, .transport'))),
    );
    console.log(
      'MuseScore workspace E2E passed: modes, panels, palettes, docked Mixer, workspace presets, status controls, score tabs, icon note-input toolbar, playback toolbar, file export/new-score dialogs, score-editing measure commands, and note entry.',
    );
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
