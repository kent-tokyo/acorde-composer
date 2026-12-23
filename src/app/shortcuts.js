// Editable keyboard shortcuts.
function saveShortcutOverrides(next = shortcutOverrides) {
  shortcutOverrides = window.AcordeCommandRegistry?.normalizeShortcutOverrides(next) || {};
  storeJson(SHORTCUTS_KEY, shortcutOverrides);
  syncApplicationMenuState();
  renderShortcutEditor();
  relabelNoteInputToolbar();
}
function installShortcutEditor() {
  const dialog = $('shortcuts-dialog');
  const host = $('shortcut-editor');
  if (!dialog || !host || host.dataset.bound === 'true') return;
  host.dataset.bound = 'true';
  host.addEventListener('keydown', async (event) => {
    const input = event.target.closest('.shortcut-binding-input');
    if (!input) return;
    event.preventDefault();
    const binding = window.AcordeCommandRegistry?.normalizeShortcutBinding({
      key: event.key === ' ' ? 'Space' : event.key,
      code: event.code,
      modifier: event.metaKey || event.ctrlKey,
      shift: event.shiftKey,
    });
    if (!binding) {
      input.closest('.shortcut-row')?.querySelector('.shortcut-message').replaceChildren(document.createTextNode('Use a letter, number, bracket, arrow, Enter, Escape, or Space.'));
      return;
    }
    const commandId = input.dataset.command;
    const conflict = window.AcordeCommandRegistry?.findShortcutConflict(commandId, binding, shortcutOverrides);
    if (conflict) {
      const label = window.AcordeCommandRegistry.resolveCommand(conflict)?.label || conflict;
      input
        .closest('.shortcut-row')
        ?.querySelector('.shortcut-message')
        .replaceChildren(document.createTextNode(`Already used by ${label}.`));
      return;
    }
    saveShortcutOverrides({ ...shortcutOverrides, [commandId]: binding });
    input.focus();
  });
  $('shortcut-reset-all')?.addEventListener('click', () => saveShortcutOverrides({}));
}
function renderShortcutEditor() {
  const host = $('shortcut-editor');
  if (!host) return;
  const platform = navigator.platform.includes('Mac') ? 'darwin' : 'default';
  const commands = (window.AcordeCommandRegistry?.COMMANDS || []).filter((definition) => definition.customizable);
  host.replaceChildren(
    ...commands.map((definition) => {
      const row = document.createElement('div');
      row.className = 'shortcut-row';
      const label = document.createElement('label');
      label.textContent = definition.label;
      const input = document.createElement('input');
      input.className = 'shortcut-binding-input';
      input.readOnly = true;
      input.dataset.command = definition.id;
      input.value = window.AcordeCommandRegistry.shortcutLabel(window.AcordeCommandRegistry.shortcutsForCommand(definition, shortcutOverrides)[0], platform);
      input.setAttribute('aria-label', `${definition.label} shortcut; press a new key combination to reassign`);
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'quiet shortcut-reset';
      reset.textContent = 'Reset';
      reset.addEventListener('click', () => {
        const next = { ...shortcutOverrides };
        delete next[definition.id];
        saveShortcutOverrides(next);
      });
      const message = document.createElement('small');
      message.className = 'shortcut-message';
      message.textContent = shortcutOverrides[definition.id] ? 'Custom' : 'Default';
      row.append(label, input, reset, message);
      return row;
    }),
  );
}
