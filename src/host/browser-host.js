// Browser host for Acorde Composer.
//
// Provides `window.acorde` with the same functions the Electron preload exposes
// (formerly electron/preload.cjs), backed by the WASM engine in a Web Worker and browser
// file APIs. Bundled to a classic script (scripts/build-web.cjs) so it is ready
// before src/app.js runs.

import { createEngineClient } from '../engine/engine-client.js';
import { registerAppUpdates } from './app-updates.js';
import { clearRecentFiles, fileFromHandle, pickFile, readRecentFiles, rememberRecentFile, saveFile } from './file-access.js';
import { musicXmlFromMxl } from './mxl.js';
import { createMenuBar, showContextMenu } from './menu.js';

const { assertScoreSize, assertEngineRequestSize } = require('../../lib/limits.cjs');
const { inspectSoundfontAsset } = require('../../lib/soundfont-asset.cjs');
const { buildNewScoreXml } = require('../../lib/templates.cjs');
const { contentChanges, notationLosses, uncheckedLoss } = require('../../lib/fidelity.cjs');
const { addComposerImportWarnings } = require('../../lib/import-diagnostics.cjs');
const { assertCommand, normalizeCommandForEngine } = require('../../lib/command-schema.cjs');
const { assessOmrProposal, createOmrReviewQueue, findOmrItemAtPoint, normalizeOmrRunResult, transitionOmrItem } = require('../../lib/omr-boundary.cjs');
const { buildAiRequest, normalizeAiResponse } = require('../../lib/ai-provider-boundary.cjs');
const { assessProviderConfig, normalizeProviderConfig } = require('../../lib/provider-config.cjs');
const { normalizeDecodedSample } = require('../../lib/sample-contract.cjs');
const { attachResolvedLayers, attachResolvedSample, attachResolvedSnapshot } = require('../../lib/soundfont-playback.cjs');
const { inspectOmrInputWithHeader } = require('../../lib/omr-input.cjs');
const { serializeSupportBundle } = require('../../lib/support-bundle.cjs');
const { buildApplicationMenuTemplate, normalizeMenuLanguage } = require('../../lib/application-menu.cjs');
const { buildScoreContextMenuTemplate } = require('../../lib/score-context-menu.cjs');
const { normalizeShortcutOverrides } = require('../command-registry.js');

const PDF_FILTERS = [{ name: 'PDF', extensions: ['pdf'], mime: 'application/pdf' }];
// Embedded in exported PDFs: Latin text first, Japanese as the fallback.
const PDF_FONTS = ['NotoSans-Regular.ttf', 'NotoSansJP-Regular.ttf'];
const SCORE_FILTERS = [{ name: 'Music score', extensions: ['musicxml', 'xml', 'mxl', 'mid', 'midi', 'abc'] }];
const MUSICXML_FILTERS = [{ name: 'MusicXML score', extensions: ['musicxml', 'xml'], mime: 'application/vnd.recordare.musicxml+xml' }];
const ZIP_FILTERS = [{ name: 'ZIP', extensions: ['zip'], mime: 'application/zip' }];
const MIDI_FILTERS = [{ name: 'MIDI', extensions: ['mid'], mime: 'audio/midi' }];
const SOUNDFONT_FILTERS = [{ name: 'SoundFont', extensions: ['sf2', 'sf3'] }];
const OMR_FILTERS = [{ name: 'OMR input', extensions: ['png', 'jpg', 'jpeg', 'pdf'] }];
const DEFAULT_MENU_STATE = Object.freeze({
  hasScore: false,
  hasSelection: false,
  canUndo: false,
  canRedo: false,
  palettesVisible: true,
  propertiesVisible: true,
  historyVisible: false,
  mixerVisible: false,
  playbackControlsVisible: true,
  noteInputVisible: true,
  statusBarVisible: true,
  navigatorVisible: true,
  sectionSelectionAvailable: false,
  shortcutOverrides: {},
});
const VERSION = typeof __ACORDE_COMPOSER_VERSION__ === 'string' ? __ACORDE_COMPOSER_VERSION__ : 'dev';

function installBrowserHost() {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const platform = isMac ? 'darwin' : 'linux';
  const scriptUrl = document.currentScript?.src || document.baseURI;
  const engine = createEngineClient({ workerUrl: new URL('../../engine/engine-worker.js', scriptUrl) });
  const encoder = new TextEncoder();
  const call = (request, bytes = null) => {
    if (!bytes) assertEngineRequestSize(encoder.encode(JSON.stringify(request)).byteLength);
    return engine.request(request, bytes);
  };

  // Files the user picked during this page session, addressed by a token the
  // renderer treats as an opaque path (SoundFonts, OMR inputs).
  const pickedFiles = new Map();
  let nextPickedFile = 1;
  const rememberPicked = (file) => {
    const token = `browser-file:${nextPickedFile++}/${file.name}`;
    pickedFiles.set(token, file);
    return token;
  };

  let documentHandle = null;
  // lastModified of the open file as this page last read or wrote it, to notice
  // changes made by another program before overwriting them.
  let documentModified = null;
  const modifiedAt = async (handle) => {
    try {
      return (await handle.getFile()).lastModified;
    } catch {
      return null;
    }
  };
  let menuLanguage = 'en';
  let menuState = DEFAULT_MENU_STATE;
  const menuListeners = new Set();
  const sendMenuCommand = (command) => {
    for (const listener of menuListeners) listener(command);
  };
  const menuBar = createMenuBar({ isMac });
  let lastPointer = { x: 0, y: 0 };
  document.addEventListener(
    'pointerdown',
    (event) => {
      lastPointer = { x: event.clientX, y: event.clientY };
    },
    true,
  );
  document.addEventListener(
    'contextmenu',
    (event) => {
      lastPointer = { x: event.clientX, y: event.clientY };
    },
    true,
  );

  let loadedFonts = null;
  const pdfFonts = () =>
    (loadedFonts ||= Promise.all(
      PDF_FONTS.map(async (name) => {
        const response = await fetch(new URL(`../../fonts/${name}`, scriptUrl));
        if (!response.ok) throw new Error(`could not load the PDF font ${name}`);
        return new Uint8Array(await response.arrayBuffer());
      }),
    ).catch((error) => {
      loadedFonts = null;
      throw error;
    }));

  async function renderMenu() {
    const recentFiles = (await readRecentFiles()).map(({ name, openedAt }) => ({ name, path: name, openedAt }));
    menuBar.render(
      buildApplicationMenuTemplate({
        send: sendMenuCommand,
        platform,
        language: menuLanguage,
        recentFiles,
        menuState,
        openDocumentation: () => window.open('https://github.com/kent-tokyo/acorde-composer#readme', '_blank', 'noopener'),
        openMuseScoreReference: () => window.open('https://handbook.musescore.org/navigation/the-user-interface', '_blank', 'noopener'),
      }),
    );
  }

  async function openScoreFile(file, handle) {
    assertScoreSize(file.size);
    const extension = (file.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
    const binary = extension === '.mid' || extension === '.midi' || extension === '.mxl';
    const bytes = binary ? new Uint8Array(await file.arrayBuffer()) : null;
    const content = binary ? null : await file.text();
    let report =
      extension === '.abc'
        ? await call({ op: 'parse_abc_report', text: content })
        : extension === '.mxl'
          ? await call({ op: 'parse_mxl_report' }, bytes)
          : binary
            ? await call({ op: 'parse_midi_report' }, bytes)
            : await call({ op: 'parse_musicxml_report', xml: content });
    if (!binary && extension !== '.abc') report = addComposerImportWarnings(report, content);
    const score = report.score;
    // If the new score cannot be drawn, the screen keeps the old one, and the engine must too.
    const previous = engine.sessionScore();
    await call({ op: 'load_score', score });
    let svg;
    try {
      svg = await call({ op: 'render_current', width: 900 });
    } catch (error) {
      if (previous) await call({ op: 'load_score', score: previous }).catch(() => {});
      throw error;
    }
    const isMusicXml = !binary && extension !== '.abc';
    // What writing the freshly opened score back would drop; editing is not involved.
    let losses = [];
    if (isMusicXml || extension === '.mxl') {
      try {
        const source = isMusicXml ? content : await musicXmlFromMxl(bytes);
        const written = await call({ op: 'serialize_musicxml', score });
        losses = [...notationLosses(source, written), ...contentChanges(source, written)];
        report = { ...report, diagnostics: [...losses, ...(report.diagnostics || [])] };
      } catch (error) {
        console.warn(`[acorde] could not compare the saved form: ${error?.message || error}`);
        losses = [uncheckedLoss(error)];
        report = { ...report, diagnostics: [...losses, ...(report.diagnostics || [])] };
      }
    }
    documentHandle = isMusicXml ? handle : null;
    documentModified = documentHandle ? file.lastModified : null;
    if (handle) {
      await rememberRecentFile(handle);
      void renderMenu();
    }
    return { filePath: file.name, content, format: extension === '.abc' ? 'abc' : extension === '.mxl' ? 'mxl' : binary ? 'midi' : 'musicxml', score, report, svg, losses };
  }

  function pickedFile(token) {
    const file = pickedFiles.get(token);
    const asset = inspectSoundfontAsset(token, file ? { isFile: true, size: file.size } : null);
    return { file, asset };
  }
  async function soundfontBytes(token) {
    const { file, asset } = pickedFile(token);
    if (!asset.exists) throw new Error(`SoundFont asset is not loadable: ${asset.reason}`);
    return new Uint8Array(await file.arrayBuffer());
  }
  const toBytes = (data) => (data instanceof Uint8Array ? data : Uint8Array.from(data || []));

  window.acorde = {
    host: 'browser',
    inspectEngine: () => call({ op: 'inspect_engine' }),
    clipboardRead: () => navigator.clipboard?.readText?.() ?? Promise.resolve(''),
    clipboardWrite: (text) => navigator.clipboard?.writeText?.(String(text ?? '')) ?? Promise.resolve(),
    onMenuCommand: (callback) => {
      if (typeof callback !== 'function') return () => {};
      menuListeners.add(callback);
      return () => menuListeners.delete(callback);
    },
    setApplicationLanguage: async (language) => {
      menuLanguage = normalizeMenuLanguage(language);
      await renderMenu();
      return menuLanguage;
    },
    setApplicationMenuState: async (state = {}) => {
      const next = {
        hasScore: state.hasScore === true,
        hasSelection: state.hasSelection === true,
        canUndo: state.canUndo === true,
        canRedo: state.canRedo === true,
        palettesVisible: state.palettesVisible !== false,
        propertiesVisible: state.propertiesVisible !== false,
        historyVisible: state.historyVisible === true,
        mixerVisible: state.mixerVisible === true,
        playbackControlsVisible: state.playbackControlsVisible !== false,
        noteInputVisible: state.noteInputVisible !== false,
        statusBarVisible: state.statusBarVisible !== false,
        navigatorVisible: state.navigatorVisible !== false,
        sectionSelectionAvailable: state.sectionSelectionAvailable === true,
        shortcutOverrides: normalizeShortcutOverrides(state.shortcutOverrides),
      };
      if (JSON.stringify(next) !== JSON.stringify(menuState)) {
        menuState = next;
        await renderMenu();
      }
      return next;
    },
    closeWindow: async () => false,
    clearRecentFiles: async () => {
      await clearRecentFiles();
      await renderMenu();
      return true;
    },
    showScoreContextMenu: async (state = {}) => {
      const target = document.activeElement?.getBoundingClientRect?.();
      const point = lastPointer.x || lastPointer.y ? lastPointer : { x: target?.left ?? 0, y: target?.bottom ?? 0 };
      showContextMenu(buildScoreContextMenuTemplate({ send: sendMenuCommand, state, language: menuLanguage, platform }), { ...point, isMac });
      return true;
    },
    arrangementPresets: () => call({ op: 'arrangement_presets' }),
    arrangeScore: ({ score, preset, chords, simplify = false }) => call({ op: 'arrange', score, preset, chords, simplify }),
    newScore: async (template = 'piano', options = {}) => {
      const xml = buildNewScoreXml(template, { fifths: options?.fifths, beats: options?.beats, beatType: options?.beatType, measures: options?.measures });
      const report = await call({ op: 'parse_musicxml_report', xml });
      await call({ op: 'load_score', score: report.score });
      const svg = await call({ op: 'render_current', width: 900 });
      documentHandle = null;
      return { score: report.score, report, svg };
    },
    openScore: async () => {
      const picked = await pickFile(SCORE_FILTERS);
      return picked ? openScoreFile(picked.file, picked.handle) : null;
    },
    openRecentScore: async (index) => {
      const items = await readRecentFiles();
      if (!Number.isInteger(index) || index < 0 || index >= items.length) throw new Error('Recent file index is invalid');
      const handle = items[index].handle;
      return openScoreFile(await fileFromHandle(handle), handle);
    },
    recentFiles: async () => (await readRecentFiles()).map(({ name, openedAt }) => ({ name, path: name, openedAt })),
    saveDocument: async ({ suggestedName, content, saveAs = false, copy = false } = {}) => {
      if (typeof content !== 'string') throw new TypeError('MusicXML document content is required');
      // "Save a copy" always asks for a target and never retargets the open document.
      const handle = saveAs || copy ? null : documentHandle;
      if (handle && documentModified !== null) {
        const current = await modifiedAt(handle);
        if (current !== null && current !== documentModified && !window.confirm(`${handle.name} was changed outside Composer. Overwrite it?`)) return null;
      }
      const saved = await saveFile({ suggestedName: suggestedName || 'score.musicxml', data: content, mime: MUSICXML_FILTERS[0].mime, filters: MUSICXML_FILTERS, handle });
      if (!saved) return null;
      if (!copy && saved.handle) {
        documentHandle = saved.handle;
        await rememberRecentFile(saved.handle);
        documentModified = await modifiedAt(saved.handle);
        void renderMenu();
      }
      return saved.name;
    },
    saveScore: async ({ suggestedName, content }) =>
      (await saveFile({ suggestedName: suggestedName || 'score.musicxml', data: content, mime: MUSICXML_FILTERS[0].mime, filters: MUSICXML_FILTERS }))?.name ?? null,
    saveSupportBundle: async ({ suggestedName, diagnostics, releaseQa } = {}) => {
      const content = serializeSupportBundle({ version: VERSION, platform: `browser-${platform}`, diagnostics, releaseQa });
      return (
        (
          await saveFile({
            suggestedName: suggestedName || 'acorde-support-bundle.json',
            data: content,
            mime: 'application/json',
            filters: [{ name: 'JSON', extensions: ['json'], mime: 'application/json' }],
          })
        )?.name ?? null
      );
    },
    renderCurrentPages: async ({ pageSize = 'A4', landscape = false, margin = 0.4 } = {}) => {
      const [font, fallback] = await pdfFonts();
      const data = new Uint8Array(font.length + fallback.length);
      data.set(font);
      data.set(fallback, font.length);
      return (await call({ op: 'render_current_pages', paper: pageSize.toLowerCase(), landscape, margin_mm: margin * 25.4, font_bytes: font.length }, data)).pages;
    },
    savePdf: async ({ score, suggestedName, pageSize = 'A4', landscape = false, margin = 0.4 } = {}) => {
      const [font, fallback] = await pdfFonts();
      const data = new Uint8Array(font.length + fallback.length);
      data.set(font);
      data.set(fallback, font.length);
      const result = await call({ op: 'export_pdf', score, paper: pageSize.toLowerCase(), landscape, margin_mm: margin * 25.4, font_bytes: font.length }, data);
      const pdf = Uint8Array.from(atob(result.pdf_base64), (character) => character.charCodeAt(0));
      return (await saveFile({ suggestedName: suggestedName || 'score.pdf', data: pdf, mime: 'application/pdf', filters: PDF_FILTERS }))?.name ?? null;
    },
    serializeMusicxml: (score) => call({ op: 'serialize_musicxml', score }),
    renderSvg: (score, width, options = {}) =>
      call({ op: 'render_svg', score, width, staff_size: options.staffSize, measures_per_system: options.measuresPerSystem, interactive: options.interactive }),
    renderSvgMetadata: (score, width, options = {}) =>
      call({ op: 'render_svg_metadata', score, width, staff_size: options.staffSize, measures_per_system: options.measuresPerSystem, interactive: options.interactive }),
    applyCommand: async (command, label) => {
      assertCommand(command);
      return call({ op: 'apply_command', command: normalizeCommandForEngine(command), label });
    },
    undo: () => call({ op: 'undo' }),
    redo: () => call({ op: 'redo' }),
    renderCurrent: (width, options = {}) => call({ op: 'render_current', width, staff_size: options.staffSize, measures_per_system: options.measuresPerSystem, interactive: options.interactive }),
    loadScore: (score) => call({ op: 'load_score', score }),
    replaceScore: (score) => call({ op: 'replace_score', score }),
    // The score on screen no longer comes from the opened file, so Save must ask where.
    detachDocument: () => {
      documentHandle = null;
      documentModified = null;
    },
    extractPart: (score, partIndex) => call({ op: 'extract_part', score, part_index: partIndex }),
    setInstrument: (score, partIndex, semitones) => call({ op: 'set_instrument', score, part_index: partIndex, semitones }),
    serializeCurrent: () => call({ op: 'serialize_current' }),
    serializeMidi: (score) => call({ op: 'serialize_midi', score }),
    serializeMusicxmlReport: (score) => call({ op: 'serialize_musicxml_report', score }),
    serializeAbcReport: (score) => call({ op: 'serialize_abc_report', score }),
    serializeMidiReport: (score) => call({ op: 'serialize_midi_report', score }),
    saveMidi: async ({ suggestedName, data }) => (await saveFile({ suggestedName: suggestedName || 'score.mid', data: toBytes(data), mime: 'audio/midi', filters: MIDI_FILTERS }))?.name ?? null,
    saveArchive: async ({ suggestedName, data }) => (await saveFile({ suggestedName: suggestedName || 'parts.zip', data: toBytes(data), mime: 'application/zip', filters: ZIP_FILTERS }))?.name ?? null,
    chooseSoundfont: async () => {
      const picked = await pickFile(SOUNDFONT_FILTERS);
      return picked ? rememberPicked(picked.file) : null;
    },
    chooseOmrInput: async () => {
      const picked = await pickFile(OMR_FILTERS);
      if (!picked) return null;
      const token = rememberPicked(picked.file);
      return inspectOmrInputWithHeader(token, { isFile: true, size: picked.file.size }, null);
    },
    validateSoundfont: async (filePath) => pickedFile(filePath).asset,
    readSoundfont: (filePath) => soundfontBytes(filePath),
    playbackEvents: (score, options = {}) => call({ op: 'playback_events', score, bpm: options.bpm, loop_region: options.loopRegion }),
    playbackPosition: (elapsedSecs, bpm) => call({ op: 'playback_position', elapsed_secs: elapsedSecs, bpm }),
    inspectSoundfont: (data, providerVersion, bank = null, program = null) => call({ op: 'inspect_soundfont', provider_version: providerVersion, bank, program }, toBytes(data)),
    decodeSoundfontSample: ({ format, data, startFrame, endFrame, sampleRate, channels } = {}) =>
      call({ op: 'decode_soundfont_sample', format, start_frame: startFrame, end_frame: endFrame, sample_rate: sampleRate, channels }, toBytes(data)),
    prepareSoundfontPlayback: ({ data, providerVersion, bank, program, channels, events } = {}) =>
      call({ op: 'prepare_soundfont_playback', provider_version: providerVersion, bank, program, channels, events }, toBytes(data)),
    inspectSoundfontFile: async (filePath, providerVersion, bank = null, program = null) =>
      call({ op: 'inspect_soundfont', provider_version: providerVersion, bank, program }, await soundfontBytes(filePath)),
    prepareSoundfontPlaybackFile: async ({ filePath, providerVersion, bank, program, channels, events } = {}) =>
      call({ op: 'prepare_soundfont_playback', provider_version: providerVersion, bank, program, channels, events }, await soundfontBytes(filePath)),
    normalizeDecodedSample: async (sample) => normalizeDecodedSample(sample),
    attachResolvedSample: async ({ events, zones, samplesById, bank, program } = {}) => attachResolvedSample(events, zones, samplesById, { bank, program }),
    attachResolvedSnapshot: async ({ events, snapshot, samplesById, bank, program } = {}) => attachResolvedSnapshot(events, snapshot, samplesById, { bank, program }),
    attachResolvedLayers: async ({ events, zones, samplesById, bank, program } = {}) => attachResolvedLayers(events, zones, samplesById, { bank, program }),
    assessOmrProposal: async (proposal) => assessOmrProposal(proposal),
    normalizeOmrRunResult: async (result) => normalizeOmrRunResult(result),
    listOmrReviewItems: async (proposal, status = null) => {
      const queue = createOmrReviewQueue(proposal);
      return { usable: queue.usable, diagnostics: queue.diagnostics, items: queue.list(status) };
    },
    transitionOmrItem: async (item, action, correction = null) => transitionOmrItem(item, action, correction),
    findOmrItemAtPoint: async (proposal, x, y) => findOmrItemAtPoint(proposal, x, y),
    buildAiRequest: async (payload) => buildAiRequest(payload),
    normalizeAiResponse: async (response, expectedContextFingerprint = null) => normalizeAiResponse(response, { expectedContextFingerprint }),
    normalizeProviderConfig: async (config, kind) => normalizeProviderConfig(config, kind),
    assessProviderConfig: async (config, kind) => assessProviderConfig(config, kind),
  };

  document.documentElement.classList.add('acorde-browser-host');
  // Offline support for the published site; skipped on local development servers.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    void registerAppUpdates(new URL('../../sw.js', scriptUrl));
  }
  // Installed app: open a score the OS launched us with (manifest file_handlers).
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async ({ files = [] } = {}) => {
      const handle = files[0];
      if (!handle) return;
      try {
        const result = await openScoreFile(await handle.getFile(), handle);
        window.applyOpenedScoreResult?.(result);
      } catch (error) {
        console.error(`[acorde] could not open the launched file: ${error?.message || error}`);
      }
    });
  }
  const mountMenuBar = () => {
    document.body.prepend(menuBar.element);
    void renderMenu();
  };
  if (document.body) mountMenuBar();
  else document.addEventListener('DOMContentLoaded', mountMenuBar, { once: true });
}

installBrowserHost();
