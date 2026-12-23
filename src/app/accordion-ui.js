// The Accordion palette: bellows and register marks at the selected note, the
// left-hand buttons of its chord symbol, and left-hand fingering.
const BUTTON_ROWS = { counterbass: '対位', bass: 'ベース', major: 'M', minor: 'm', seventh: '7', diminished: 'd' };

async function runAccordionAction(action) {
  if (action === 'buttons') return toggleButtonPanel();
  if (!currentScore || !selectedAddress) return uiAlert('先に音符を選んでください。');
  const model = window.AcordeAccordion;
  const address = selectedAddress;
  const bar = currentScore.parts[address.part].staves[address.staff].measures[address.measure];
  const position = model.positionBeats(bar.voices[address.voice], address.note, window.AcordeScoreEditing.noteBeats);
  const target = { part_index: address.part, staff_index: address.staff, measure_index: address.measure };
  let command;
  if (action.startsWith('bellows-')) {
    command = { type: 'set_bellows_marks', ...target, marks: model.bellowsMarks(bar.bellows_marks, position, action.slice('bellows-'.length)) };
  } else if (action.startsWith('register-')) {
    const name = action.slice('register-'.length);
    command = { type: 'set_accordion_registrations', ...target, registrations: model.registrations(bar.accordion_registrations, position, name === 'none' ? null : name) };
  } else if (action === 'fingering') {
    command = { type: 'set_fingering', ...noteTarget(address), fingering: model.fingerFor(noteAt(address)) };
  }
  if (command) await attempt('アコーディオン記号を変更できませんでした', () => applyCommand(command, 'Accordion'));
}

// The chord symbol in force at the selected note: its own, or the last one before it.
function chordAt(address) {
  if (!address) return null;
  const measures = currentScore?.parts?.[address.part]?.staves?.[address.staff]?.measures;
  for (let index = address.measure; index >= 0; index -= 1) {
    const voices = measures?.[index]?.voices || [];
    const notes = voices[index === address.measure ? address.voice : 0] || [];
    const last = index === address.measure ? address.note : notes.length - 1;
    for (let at = last; at >= 0; at -= 1) if (notes[at]?.chord_symbol) return notes[at].chord_symbol;
  }
  return null;
}

function toggleButtonPanel() {
  const existing = $('accordion-buttons');
  if (existing) return existing.remove();
  const panel = document.createElement('section');
  panel.id = 'accordion-buttons';
  panel.className = 'accordion-buttons';
  panel.setAttribute('aria-label', 'Left hand buttons');
  document.body.append(panel);
  renderButtonPanel();
}

function renderButtonPanel() {
  const panel = $('accordion-buttons');
  if (!panel) return;
  const model = window.AcordeAccordion;
  const chord = chordAt(selectedAddress);
  const buttons = model.stradella(chord);
  const title = document.createElement('strong');
  title.textContent = chord ? `${chord.root} ${chord.kind}${chord.bass ? ` / ${chord.bass}` : ''}` : 'コード記号のある音符を選んでください';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'quiet';
  close.textContent = '閉じる';
  close.addEventListener('click', () => panel.remove());
  const table = document.createElement('table');
  const head = table.insertRow();
  head.insertCell();
  model.COLUMNS.forEach((name) => (head.insertCell().textContent = name));
  model.ROWS.forEach((row) => {
    const line = table.insertRow();
    line.insertCell().textContent = BUTTON_ROWS[row];
    model.COLUMNS.forEach((name, column) => {
      const cell = line.insertCell();
      const dot = document.createElement('span');
      const pressed = buttons?.findIndex((button) => button.column === column && button.row === row) ?? -1;
      dot.className = pressed < 0 ? 'button-dot' : 'button-dot pressed';
      // Fingers: ring finger on the bass, middle finger on the chord.
      if (pressed >= 0) dot.textContent = pressed === 0 ? '4' : '3';
      cell.append(dot);
    });
  });
  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = chord && !buttons ? 'この種類の和音は1つの和音ボタンでは出せません。' : '数字は指づかいの目安です。';
  panel.replaceChildren(title, close, table, note);
}

window.addEventListener('score-note-click', () => setTimeout(renderButtonPanel));
window.addEventListener('score-changed', renderButtonPanel);
