// Arrow keys move and transpose the selection; other shortcuts go through the command registry.
function bindScoreKeys() {
  document.addEventListener('keydown', (event) => {
    // Ctrl/Cmd with an up or down arrow moves the selection by an octave.
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && /^Arrow(Up|Down)$/.test(event.key) && !event.target.matches('textarea, input, select')) {
      event.preventDefault();
      transposeSelected(event.key === 'ArrowUp' ? 12 : -12);
      return;
    }
    if (event.target.matches('textarea, input, select') || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      transposeSelected(1);
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      transposeSelected(-1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      navigateSelection(-1, null, event.shiftKey);
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      navigateSelection(1, null, event.shiftKey);
    }
    if (event.key === 'Home') {
      event.preventDefault();
      navigateSelection(0, 'first', event.shiftKey);
    }
    if (event.key === 'End') {
      event.preventDefault();
      navigateSelection(0, 'last', event.shiftKey);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (event.button === 0) contextTarget = null;
  });
  document.addEventListener('keydown', (event) => {
    if (event.target.matches('.shortcut-binding-input') || (event.target.matches('textarea, input, select') && !/^F(?:8|9|10)$/.test(event.key))) return;
    const platform = navigator.platform.includes('Mac') ? 'darwin' : 'default';
    const command = window.AcordeCommandRegistry?.commandForKeyboardEvent(event, platform, shortcutOverrides);
    if (!command) return;
    event.preventDefault();
    dispatchApplicationMenuCommand(command);
  });
}
