// In-page replacements for alert, prompt and confirm.
function ensureUiDialog() {
  let dialog = $('ui-dialog');
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'ui-dialog';
  dialog.className = 'ui-dialog';
  document.body.append(dialog);
  return dialog;
}
function uiAlert(message) {
  return new Promise((resolve) => {
    const dialog = ensureUiDialog();
    dialog.returnValue = '';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', 'ui-dialog-title');
    dialog.innerHTML = `<form method="dialog" class="ui-dialog-form"><h2 id="ui-dialog-title">Notice</h2><p class="ui-dialog-message"></p><div class="dialog-actions"><button value="default" class="primary">OK</button></div></form>`;
    dialog.querySelector('.ui-dialog-message').textContent = String(message);
    dialog.addEventListener('close', resolve, { once: true });
    dialog.showModal();
  });
}
function uiPrompt(label, initial = '') {
  return new Promise((resolve) => {
    const dialog = ensureUiDialog();
    dialog.returnValue = '';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', 'ui-dialog-title');
    dialog.innerHTML = `<form method="dialog" class="ui-dialog-form"><h2 id="ui-dialog-title"></h2><label class="ui-dialog-label"><span></span><input class="ui-dialog-input" /></label><div class="dialog-actions"><button value="cancel" class="quiet">Cancel</button><button value="default" class="primary">OK</button></div></form>`;
    dialog.querySelector('h2').textContent = label;
    dialog.querySelector('.ui-dialog-label span').textContent = label;
    const input = dialog.querySelector('.ui-dialog-input');
    input.value = initial;
    const finish = () => resolve(dialog.returnValue === 'cancel' || !dialog.returnValue ? null : input.value);
    dialog.addEventListener('close', finish, { once: true });
    dialog.showModal();
    input.focus();
    input.select();
  });
}
function uiConfirm(message) {
  return new Promise((resolve) => {
    const dialog = ensureUiDialog();
    dialog.returnValue = '';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', 'ui-dialog-title');
    dialog.innerHTML = `<form method="dialog" class="ui-dialog-form"><h2 id="ui-dialog-title">Confirm</h2><p class="ui-dialog-message"></p><div class="dialog-actions"><button value="cancel" class="quiet">Cancel</button><button value="default" class="primary">Continue</button></div></form>`;
    dialog.querySelector('.ui-dialog-message').textContent = String(message);
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'default'), { once: true });
    dialog.showModal();
    dialog.querySelector('button[value="default"]').focus();
  });
}
