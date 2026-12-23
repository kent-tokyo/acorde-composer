// Practice mode: repeat a passage, starting slowly and speeding up. The
// settings and a short history are kept in the browser.
(function initPractice(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordePractice = api;
})(typeof globalThis === 'object' ? globalThis : this, function practiceFactory() {
  'use strict';

  const SETTINGS_KEY = 'acorde-composer.practice.v1';
  const HISTORY_KEY = 'acorde-composer.practice-history.v1';
  const DEFAULTS = Object.freeze({ start: 60, step: 10, repeats: 1, hand: 'both', countIn: 0 });
  const HANDS = ['both', 'right', 'left'];

  const clamp = (value, fallback, min, max) => (Number.isFinite(Number(value)) && value !== '' ? Math.min(max, Math.max(min, Math.round(Number(value)))) : fallback);
  const settings = (value = {}) => ({
    start: clamp(value.start, DEFAULTS.start, 20, 100),
    step: clamp(value.step, DEFAULTS.step, 0, 40),
    repeats: clamp(value.repeats, DEFAULTS.repeats, 1, 20),
    hand: HANDS.includes(value.hand) ? value.hand : DEFAULTS.hand,
    countIn: clamp(value.countIn, DEFAULTS.countIn, 0, 12),
  });
  const percent = (pass, { start, step, repeats } = DEFAULTS) => Math.min(100, start + step * Math.floor(pass / repeats));
  const tempo = (base, pass, options) => Math.round((base * percent(pass, options)) / 100);

  // The right hand is the first staff of the first part, the left hand the
  // staves below it. Other parts and the metronome keep playing.
  function handEvents(events, hand) {
    if (hand === 'both') return events;
    return events.filter((event) => {
      const [part, staff] = String(event.address || '')
        .split(':')
        .map(Number);
      if (!event.address || part !== 0) return true;
      return hand === 'right' ? staff === 0 : staff > 0;
    });
  }

  // Puts `beats` metronome clicks in front of the passage.
  function withCountIn(events, beats, bpm) {
    const length = beats * (60 / bpm);
    const clicks = Array.from({ length: beats }, (_, index) => ({ is_metronome: true, time_secs: index * (60 / bpm), duration_secs: 0.05, pitch_midi: 76, velocity: 100 }));
    return { length, events: [...clicks, ...events.map((event) => ({ ...event, time_secs: event.time_secs + length }))] };
  }

  const addHistory = (history, entry, max = 20) => [entry, ...history].slice(0, max);
  const historyLine = (entry) => `${entry.date.slice(0, 10)} ${entry.name}（${entry.measures}）${entry.passes}回、最高${entry.reached}%`;

  // The settings dialog. `storage` has read(key) and write(key, value).
  function install({ document: page, storage }) {
    const read = (key, fallback) => {
      try {
        return JSON.parse(storage.read(key) || 'null') ?? fallback;
      } catch {
        return fallback;
      }
    };
    let current = settings(read(SETTINGS_KEY, {}));
    const dialog = page.createElement('dialog');
    dialog.id = 'practice-dialog';
    dialog.setAttribute('aria-labelledby', 'practice-title');
    dialog.innerHTML = `<form method="dialog" class="ui-dialog-form">
      <h2 id="practice-title">練習の設定</h2>
      <label>開始の速さ（%） <input id="practice-start" type="number" min="20" max="100"></label>
      <label>上げ幅（%） <input id="practice-step" type="number" min="0" max="40"></label>
      <label>同じ速さでの回数 <input id="practice-repeats" type="number" min="1" max="20"></label>
      <label>弾く手 <select id="practice-hand"><option value="both">両手の音を鳴らす</option><option value="right">右手（上の段）だけ鳴らす</option><option value="left">左手（下の段）だけ鳴らす</option></select></label>
      <label>カウントイン（拍。0でなし） <input id="practice-countIn" type="number" min="0" max="12"></label>
      <h3>練習履歴</h3>
      <ul id="practice-history"></ul>
      <div class="dialog-actions"><button value="cancel" class="quiet">閉じる</button><button type="button" id="practice-apply" class="primary">保存</button></div></form>`;
    page.body.append(dialog);
    const field = (id) => dialog.querySelector(`#practice-${id}`);
    field('apply').addEventListener('click', () => {
      current = settings(Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, field(key).value])));
      storage.write(SETTINGS_KEY, JSON.stringify(current));
      dialog.close();
    });
    return {
      settings: () => current,
      record: (entry) => storage.write(HISTORY_KEY, JSON.stringify(addHistory(read(HISTORY_KEY, []), entry))),
      open() {
        for (const key of Object.keys(DEFAULTS)) field(key).value = current[key];
        field('history').replaceChildren(
          ...read(HISTORY_KEY, []).map((entry) => {
            const item = page.createElement('li');
            item.textContent = historyLine(entry);
            return item;
          }),
        );
        dialog.showModal();
      },
    };
  }

  return { DEFAULTS, settings, percent, tempo, handEvents, withCountIn, addHistory, install };
});
