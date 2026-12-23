// Page settings, layout density and print settings.
function installPrintSettingsPersistence() {
  const defaults = { preset: 'a4', orientation: 'portrait', margin: 'standard' };
  const saved = { ...defaults, ...storedJson(PRINT_SETTINGS_KEY, {}) };
  const preset = $('page-preset');
  const orientation = $('page-orientation');
  const margin = $('page-margin');
  if (!preset || !orientation || !margin) return;
  const hasOption = (select, value) => Array.from(select.options).some((option) => option.value === value);
  if (hasOption(preset, saved.preset)) preset.value = saved.preset;
  if (hasOption(orientation, saved.orientation)) orientation.value = saved.orientation;
  if (hasOption(margin, saved.margin)) margin.value = saved.margin;
  const persist = () => storeJson(PRINT_SETTINGS_KEY, { preset: preset.value, orientation: orientation.value, margin: margin.value });
  [preset, orientation, margin].forEach((control) => control.addEventListener('change', persist));
  persist();
}
function copySelectValue(fromId, toId) {
  const from = $(fromId);
  const to = $(toId);
  if (from && to && Array.from(to.options).some((option) => option.value === from.value)) to.value = from.value;
}
function openPageSettings() {
  copySelectValue('page-preset', 'page-layout-preset');
  copySelectValue('page-orientation', 'page-layout-orientation');
  copySelectValue('page-margin', 'page-layout-margin');
  $('page-layout-dialog')?.showModal();
  $('page-layout-preset')?.focus();
}
function applyPageSettings() {
  [
    ['page-layout-preset', 'page-preset'],
    ['page-layout-orientation', 'page-orientation'],
    ['page-layout-margin', 'page-margin'],
  ].forEach(([fromId, toId]) => {
    const from = $(fromId);
    const to = $(toId);
    if (!from || !to || to.value === from.value) return;
    to.value = from.value;
    to.dispatchEvent(new Event('change', { bubbles: true }));
  });
  $('page-layout-dialog')?.close();
}
async function applyLayoutDensity(nextDensity) {
  const normalized = window.AcordeRenderPolicy?.normalizeDensity(nextDensity) || 'adaptive';
  const previous = layoutDensity;
  if (normalized === previous) return;
  layoutDensity = normalized;
  try {
    storeValue(LAYOUT_DENSITY_KEY, layoutDensity);
    if (currentScore) await renderAndUpdateCurrentScore();
  } catch (error) {
    layoutDensity = previous;
    storeValue(LAYOUT_DENSITY_KEY, previous);
    await uiAlert(`Layout density could not be applied: ${userFacingError(error)}`);
  }
}
function openLayoutDensity() {
  const select = $('layout-density-select');
  if (select) select.value = layoutDensity;
  $('layout-density-dialog')?.showModal();
  select?.focus();
}
