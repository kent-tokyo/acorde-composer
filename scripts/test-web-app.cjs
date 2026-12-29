// Browser E2E for the Composer web app: serves src/, loads index.html in
// Chromium with the browser host (no Electron), opens a MusicXML score through
// the file picker fallback, edits it, saves it as a download, and checks the
// in-page menu. Requires `npm run build:web -- --with-engine` (or build:engine-wasm + build:web).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startStaticServer } = require('./lib/static-server.cjs');

const root = path.resolve(__dirname, '..');
// --app-dir serves another copy of the app (for example the assembled site's _site/app).
const appDirArgument = process.argv.indexOf('--app-dir');
const srcDir = appDirArgument >= 0 ? path.resolve(root, process.argv[appDirArgument + 1]) : path.join(root, 'src');
const fixture = path.join(root, 'qa/fixtures/multivoice-ui.musicxml');

for (const required of ['engine/pkg/acorde_composer_engine_wasm_bg.wasm', 'host/dist/browser-host.js']) {
  if (!fs.existsSync(path.join(srcDir, required))) throw new Error(`Missing ${required}. Run \`npm run build:web -- --with-engine\`.`);
}

(async () => {
  const { server, url: base } = await startStaticServer(srcDir);
  const browser = await chromium.launch();
  const errors = [];
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    // Exercise the portable path (Firefox/Safari): no File System Access API.
    await context.addInitScript(() => {
      delete window.showOpenFilePicker;
      delete window.showSaveFilePicker;
    });
    const page = await context.newPage();
    // The app is local-first: nothing may be fetched from anywhere else.
    const elsewhere = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(base)) elsewhere.push(request.url());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(`${base}/index.html`);

    assert.equal(await page.evaluate(() => window.acorde?.host), 'browser');

    // In-page application menu built from the shared menu template.
    const menuLabels = await page.locator('.web-menubar .web-menubar-item').allTextContents();
    assert.ok(menuLabels.includes('File') && menuLabels.includes('Edit'), `menu bar: ${menuLabels.join(', ')}`);

    // Playback starts at the tempo written in the score.
    assert.equal(await page.locator('#bpm-select').inputValue(), '0');
    // The recorded accordion decodes and sounds.
    const accordionPeak = await page.evaluate(async () => {
      const offline = new OfflineAudioContext(2, 44100, 44100);
      const backend = new window.AcordeAudioBackend();
      backend.useContext(offline);
      await backend.loadInstruments([21]);
      backend.schedule([{ pitch_midi: 69, velocity: 80, time_secs: 0, duration_secs: 0.8 }], 0, { program: 21 });
      if (![...backend.nodes].every((node) => node instanceof AudioBufferSourceNode)) return 0;
      return Math.max(...(await offline.startRendering()).getChannelData(0));
    });
    assert.ok(accordionPeak > 0.02 && accordionPeak < 1, `accordion peak ${accordionPeak}`);

    // Every empty bar of the starting score can be clicked, on each line of the page.
    await page.waitForFunction(() => {
      const areas = [...document.querySelectorAll('#score .acorde-measure-hit-area')];
      return areas.length === 16 && areas.every((area) => area.getBBox().width > 20);
    });

    // Open a MusicXML score from File > Open… through the <input type=file> fallback.
    await page.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
    await chooser.setFiles(fixture);
    await page.waitForFunction(() => document.querySelector('#file-name')?.textContent === 'multivoice-ui.musicxml', null, { timeout: 30_000 });
    await page.waitForSelector('#score svg [data-acorde-kind="note"]', { timeout: 30_000 });
    const notes = await page.locator('#score svg [data-acorde-kind="note"]').count();
    assert.ok(notes > 0, 'opened score renders notes');
    // A short score opens on print pages that can be clicked.
    await page.waitForSelector('.score-paper.page-view #score .acorde-measure-hit-area', { state: 'attached', timeout: 30_000 });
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

    // Export PDF writes a real PDF without the print dialog.
    const [pdfDownload] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.evaluate(() => document.querySelector('#pdf-save-button').click())]);
    assert.match(pdfDownload.suggestedFilename(), /\.pdf$/);
    assert.equal(
      fs
        .readFileSync(await pdfDownload.path())
        .subarray(0, 4)
        .toString(),
      '%PDF',
    );

    // Arrange: an accompaniment is added under a melody and can be taken back.
    const melody = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list><part id="P1">${[1, 2].map((number) => `<measure number="${number}">${number === 1 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${'<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>'.repeat(4)}</measure>`).join('')}</part></score-partwise>`;
    const arranged = await context.newPage();
    arranged.on('pageerror', (error) => errors.push(error.message));
    await arranged.goto(`${base}/index.html`);
    await arranged.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [melodyChooser] = await Promise.all([arranged.waitForEvent('filechooser'), arranged.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
    await melodyChooser.setFiles({ name: 'melody.musicxml', mimeType: 'application/xml', buffer: Buffer.from(melody) });
    await arranged.waitForSelector('#score svg [data-acorde-kind="note"]', { timeout: 30_000 });
    const before = await arranged.locator('#score svg [data-acorde-kind="note"]').count();
    await arranged.evaluate(() => document.querySelector('#arrange-button').click());
    await arranged.locator('#arrange-preset').selectOption('bass-pulse');
    await arranged.locator('#arrange-chords').fill('C | Am');
    // A chord the preset cannot play is refused until replacing is allowed.
    await arranged.locator('#arrange-chords').fill('Csus4 | Am');
    await arranged.locator('#arrange-keep').click();
    await arranged.waitForFunction(() => document.querySelector('#arrange-status').textContent.includes('Csus4'));
    await arranged.locator('#arrange-simplify').check();
    await arranged.locator('#arrange-keep').click();
    await arranged.waitForFunction(() => document.querySelectorAll('#arrange-candidates li').length === 1);
    // Several patterns side by side, and a chord the instrument lacks.
    await arranged.locator('#arrange-chords').fill('C G7@4 | Am');
    await arranged.locator('#arrange-compare').click();
    await arranged.waitForFunction(() => document.querySelectorAll('#arrange-candidates li').length === 3);
    await arranged.locator('#arrange-bass').selectOption('12');
    await arranged.locator('#arrange-chords').fill('F# | Am');
    await arranged.locator('#arrange-keep').click();
    await arranged.waitForFunction(() => document.querySelector('#arrange-status').textContent.includes('12ベースの楽器'));
    await arranged.locator('#arrange-bass').selectOption('120');
    await arranged.locator('#arrange-chords').fill('C | Am');
    await arranged.locator('#arrange-apply').click();
    await arranged.waitForFunction((count) => document.querySelectorAll('#score svg [data-acorde-kind="note"]').length > count, before, { timeout: 30_000 });
    await arranged.evaluate(() => document.querySelector('#arrange-revert').click());
    await arranged.waitForFunction((count) => document.querySelectorAll('#score svg [data-acorde-kind="note"]').length === count, before, { timeout: 30_000 });
    // Removing and applying are Undo steps.
    await arranged.evaluate(() => document.querySelector('#undo-button').click());
    await arranged.waitForFunction((count) => document.querySelectorAll('#score svg [data-acorde-kind="note"]').length > count, before, { timeout: 30_000 });
    await arranged.evaluate(() => document.querySelector('#undo-button').click());
    await arranged.waitForFunction((count) => document.querySelectorAll('#score svg [data-acorde-kind="note"]').length === count, before, { timeout: 30_000 });
    await arranged.evaluate(() => document.querySelector('#practice-button').click());
    await arranged.waitForFunction(() => document.querySelector('#practice-button').textContent === '練習 60%');
    await arranged.waitForFunction(() => document.querySelector('#practice-button').textContent === '練習 70%', null, { timeout: 30_000 });
    await arranged.evaluate(() => document.querySelector('#practice-button').click());
    await arranged.waitForFunction(() => !document.querySelector('#play-button').classList.contains('playing'));
    // A graded pass: the keyboard is listened to, not typed with, and a pass
    // that falls short is played again at the same speed.
    await arranged.evaluate(() => {
      const keyboard = { id: 'fake', name: 'Fake keyboard', state: 'connected' };
      navigator.requestMIDIAccess = async () => ({ inputs: new Map([['fake', keyboard]]) });
      window.fakeKeyboard = keyboard;
    });
    await arranged.evaluate(() => document.querySelector('#midi-input-button').click());
    await arranged.locator('#practice-settings-button').click();
    await arranged.locator('#practice-grade').selectOption('both');
    await arranged.locator('#practice-apply').click();
    const written = await arranged.locator('#score svg [data-acorde-kind="note"]').count();
    await arranged.evaluate(() => document.querySelector('#practice-button').click());
    await arranged.waitForFunction(() => document.querySelector('#practice-button').textContent === '練習 60%');
    await arranged.evaluate(() => window.fakeKeyboard.onmidimessage({ data: [0x90, 1, 100], timeStamp: performance.now() }));
    await arranged.waitForFunction(() => document.querySelector('#practice-result').textContent.includes('正確さ 0%'), null, { timeout: 30_000 });
    assert.match(await arranged.locator('#practice-result').textContent(), /余分 1）/);
    assert.equal(await arranged.locator('#practice-button').textContent(), '練習 60%');
    assert.equal(await arranged.locator('#score svg [data-acorde-kind="note"]').count(), written);
    await arranged.evaluate(() => document.querySelector('#practice-button').click());
    await arranged.waitForFunction(() => !document.querySelector('#play-button').classList.contains('playing'));
    // Settings and history survive a reload.
    await arranged.locator('#practice-settings-button').click();
    assert.match(await arranged.locator('#practice-history li').first().textContent(), /最高60%/);
    await arranged.locator('#practice-start').fill('40');
    await arranged.locator('#practice-hand').selectOption('left');
    await arranged.locator('#practice-apply').click();
    await arranged.reload();
    await arranged.locator('#practice-settings-button').click();
    assert.equal(await arranged.locator('#practice-start').inputValue(), '40');
    assert.equal(await arranged.locator('#practice-hand').inputValue(), 'left');
    await arranged.close();

    // All parts at once, and a part rewritten for a transposing instrument.
    const ensemble = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Clarinet</part-name></score-part></part-list>${['P1', 'P2'].map((id) => `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>`).join('')}</score-partwise>`;
    const band = await context.newPage();
    band.on('pageerror', (error) => errors.push(error.message));
    await band.goto(`${base}/index.html`);
    await band.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [bandChooser] = await Promise.all([band.waitForEvent('filechooser'), band.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
    await bandChooser.setFiles({ name: 'band.musicxml', mimeType: 'application/xml', buffer: Buffer.from(ensemble) });
    await band.waitForSelector('#score svg [data-acorde-kind="note"]', { timeout: 30_000 });
    await band.evaluate(() => openScoreSettings());
    await band.locator('#instrument-key').selectOption('-2');
    await band.locator('#instrument-apply').click();
    await band.waitForFunction(() => currentScore.parts[0].staves[0].transpose_semitones === -2);
    await band.evaluate(() => openExportDialog('musicxml'));
    await band.locator('#export-target-list input[value="all-parts"]').check();
    const [archive] = await Promise.all([band.waitForEvent('download'), band.locator('#export-confirm').click()]);
    assert.equal(archive.suggestedFilename(), 'band - parts.zip');
    const zipped = fs.readFileSync(await archive.path()).toString();
    assert.match(zipped, /band - Flute\.musicxml/);
    assert.match(zipped, /band - Clarinet\.musicxml/);
    // Only the rewritten part reads in D and carries the transposition.
    assert.equal(zipped.match(/<chromatic>-2<\/chromatic>/g).length, 1);
    assert.match(zipped, /<fifths>2<\/fifths>/);
    await band.close();

    // A draft survives a tab that is closed without saving (no beforeunload).
    await page.locator('#score svg [data-acorde-kind="note"]').first().click();
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => /Unsaved/.test(document.querySelector('#save-status')?.textContent || ''), null, { timeout: 10_000 });
    await page.waitForTimeout(500);
    await page.close();
    const reopened = await context.newPage();
    reopened.on('pageerror', (error) => errors.push(error.message));
    await reopened.goto(`${base}/index.html`);
    await reopened.locator('#recover-button').click();
    await reopened.waitForSelector('#score svg [data-acorde-kind="note"]', { timeout: 30_000 });
    assert.equal(await reopened.locator('#file-name').textContent(), 'Recovered draft');

    // An edit made while the score is being written stays unsaved and in the draft.
    const raced = await reopened.evaluate(async () => {
      const write = window.acorde.saveDocument;
      let release;
      window.acorde.saveDocument = async () => {
        await new Promise((resolve) => (release = resolve));
        return 'raced.musicxml';
      };
      const saving = saveCurrentDocument();
      while (!release) await new Promise((resolve) => setTimeout(resolve, 10));
      markDirty();
      release();
      await saving;
      window.acorde.saveDocument = write;
      return { dirty, drafts: (await draftStore.list()).length };
    });
    assert.equal(raced.dirty, true);
    assert.ok(raced.drafts > 0, 'the edit is still in a draft');

    // Sibelius and other exporters write MusicXML as UTF-16.
    const wide = await context.newPage();
    wide.on('pageerror', (error) => errors.push(error.message));
    await wide.goto(`${base}/index.html`);
    await wide.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [wideChooser] = await Promise.all([wide.waitForEvent('filechooser'), wide.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
    const utf16 = Buffer.from('\ufeff' + fs.readFileSync(fixture, 'utf8').replace(/encoding="UTF-8"/i, 'encoding="UTF-16"'), 'utf16le');
    await wideChooser.setFiles({ name: 'utf16.musicxml', mimeType: 'application/xml', buffer: utf16 });
    await wide.waitForFunction(() => document.querySelector('#file-name')?.textContent === 'utf16.musicxml' && document.querySelector('#score [data-acorde-kind="note"]'), null, { timeout: 30_000 });
    await wide.close();

    // What is exported in another format opens again with the same notes.
    const source = await context.newPage();
    source.on('pageerror', (error) => errors.push(error.message));
    const openInto = async (target, file) => {
      await target.goto(`${base}/index.html`);
      await target.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
      const [chooser] = await Promise.all([target.waitForEvent('filechooser'), target.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
      await chooser.setFiles(file);
      await target.waitForFunction(() => document.querySelector('#score [data-acorde-kind="note"]') && !/Untitled/.test(document.querySelector('#file-name').textContent), null, { timeout: 30_000 });
    };
    const pitches = (target) => target.evaluate(() => currentScore.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.map((measure) => JSON.stringify(measure.voices.flat().filter((note) => !note.is_rest).map((note) => [note.pitches, note.duration]))))));
    await openInto(source, fixture);
    const original = await pitches(source);
    for (const format of ['mxl', 'mscz', 'mei', 'png']) {
      await source.evaluate((id) => openExportDialog(id), format);
      const [exported] = await Promise.all([source.waitForEvent('download', { timeout: 60_000 }), source.locator('#export-confirm').click()]);
      const buffer = fs.readFileSync(await exported.path());
      if (format === 'png') {
        assert.match(exported.suggestedFilename(), /\.(png|zip)$/);
        if (exported.suggestedFilename().endsWith('.png')) assert.equal(buffer.subarray(1, 4).toString(), 'PNG');
        continue;
      }
      assert.ok(exported.suggestedFilename().endsWith(`.${format}`), exported.suggestedFilename());
      const again = await context.newPage();
      again.on('pageerror', (error) => errors.push(error.message));
      await openInto(again, { name: `again.${format}`, mimeType: 'application/octet-stream', buffer });
      assert.deepEqual(await pitches(again), original, format);
      await again.close();
    }
    // The audio is as long as the playback and is not silent.
    await source.evaluate(() => openExportDialog('wav'));
    const [sound] = await Promise.all([source.waitForEvent('download', { timeout: 60_000 }), source.locator('#export-confirm').click()]);
    const wav = fs.readFileSync(await sound.path());
    assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
    const seconds = (wav.length - 44) / (44100 * 4);
    const playback = await source.evaluate(async () => Math.max(...(await timedPlaybackEvents(Number(document.querySelector("#bpm-select").value) || null)).filter((item) => !item.is_metronome).map((item) => item.time_secs + item.duration_secs)));
    assert.ok(Math.abs(seconds - playback - 1) < 0.1, `${seconds}s of audio for ${playback}s of playback`);
    let peak = 0;
    for (let at = 44; at < wav.length; at += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(at)));
    assert.ok(peak > 500, `peak ${peak}`);
    await source.close();

    // The other formats open and draw, whatever the file is called.
    for (const [fixtureName, shownName] of [
      ['jenny-linds-polka.mscz', 'polka.mscz'],
      ['alphatab_guitar_techniques.gp', 'guitar.gp'],
      ['interchange_subset.mei', 'misnamed.xml'],
      ['chorale_excerpt.krn', 'chorale.krn'],
      ['incipit_fields.pae', 'incipit.pae'],
    ]) {
      const imported = await context.newPage();
      imported.on('pageerror', (error) => errors.push(error.message));
      await imported.goto(`${base}/index.html`);
      await imported.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
      const [importChooser] = await Promise.all([imported.waitForEvent('filechooser'), imported.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
      await importChooser.setFiles({ name: shownName, mimeType: 'application/octet-stream', buffer: fs.readFileSync(path.join(root, 'acorde/tests/fixtures', fixtureName)) });
      await imported.waitForFunction((name) => document.querySelector('#file-name')?.textContent === name && document.querySelector('#score [data-acorde-kind="note"]'), shownName, { timeout: 30_000 });
      // Saving writes new MusicXML.
      await imported.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
      const [written] = await Promise.all([imported.waitForEvent('download'), imported.locator('.web-menu-list .web-menu-item', { hasText: /^Save/ }).first().click()]);
      assert.match(written.suggestedFilename(), /\.musicxml$/);
      assert.match(fs.readFileSync(await written.path(), 'utf8'), /<score-partwise/);
      await imported.close();
    }

    // A compressed score reports what saving would change and asks first.
    await reopened.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    await reopened.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click();
    // The recovered draft is unsaved, so Composer asks before replacing it.
    const [mxlChooser] = await Promise.all([reopened.waitForEvent('filechooser'), reopened.locator('dialog[open] button', { hasText: 'Continue' }).click()]);
    await mxlChooser.setFiles(path.join(root, 'acorde/tests/fixtures/openscore_lieder_webern_so_ich_traurig_bin.mxl'));
    await reopened.waitForFunction(() => /dynamics or hairpins would be written back differently/.test(document.querySelector('#diagnostics')?.textContent || ''), null, { timeout: 30_000 });
    await reopened.evaluate(() => document.querySelector('#save-button').click());
    await reopened.locator('dialog[open]', { hasText: '失われる記譜' }).waitFor({ timeout: 10_000 });

    // A long score shows the continuous drawing, where an edit replaces only
    // what changed and must give the same drawing as a whole redraw.
    const long = await context.newPage();
    long.on('pageerror', (error) => errors.push(error.message));
    long.on('dialog', (dialog) => dialog.accept());
    await long.goto(`${base}/index.html`);
    await long.locator('.web-menubar .web-menubar-item', { hasText: 'File' }).click();
    const [longChooser] = await Promise.all([long.waitForEvent('filechooser'), long.locator('.web-menu-list .web-menu-item', { hasText: 'Open…' }).first().click()]);
    await longChooser.setFiles(path.join(root, 'qa/fixtures/performance/1000-measures.musicxml'));
    await long.waitForFunction(() => document.querySelector('#file-name')?.textContent === '1000-measures.musicxml' && document.querySelectorAll('#score [data-acorde-kind="note"]').length > 900, null, { timeout: 60_000 });
    const patched = await long.evaluate(async () => {
      const drawing = () => document.querySelector('#score .acorde-score').innerHTML.replace(/ class="acorde-selected"| acorde-selected/g, '');
      const far = document.querySelector('#score .acorde-measure[data-measure="100"]');
      selectRenderedNote(document.querySelector('#score [data-acorde-kind="note"][data-measure="501"]'));
      await transposeSelected(2);
      const after = drawing();
      const kept = document.querySelector('#score .acorde-measure[data-measure="100"]') === far;
      shownScore = null;
      await renderAndUpdateCurrentScore();
      return { kept, same: drawing() === after };
    });
    assert.deepEqual(patched, { kept: true, same: true });
    await long.close();

    // The Playground works under its Content Security Policy too.
    const playground = await context.newPage();
    playground.on('pageerror', (error) => errors.push(error.message));
    playground.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await playground.goto(`${base}/playground/index.html`);
    await playground.waitForSelector('#score-view svg', { timeout: 60_000 });
    await playground.locator('#arrange-button').click();
    await playground.waitForFunction(() => document.querySelector('#play-arranged-button')?.disabled === false, null, { timeout: 30_000 });
    assert.deepEqual(elsewhere, []);
    assert.deepEqual(errors, []);
    console.log(`web app E2E passed (${notes} notes rendered, saved ${saved.length} bytes)`);
  } catch (error) {
    if (typeof errors !== 'undefined') console.error('page errors:', errors);
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
