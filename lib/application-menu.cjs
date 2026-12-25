// The application menu, built from the command registry's menu tree.
const registry = require('../src/command-registry.js');

function safeRecentFileLabel(value, index) {
  const label = String(value || '')
    .replace(/[\r\n\t]/g, ' ')
    .trim()
    .slice(0, 120);
  return label || `Score ${index + 1}`;
}

function buildApplicationMenuTemplate({ send, platform = process.platform, language = 'en', recentFiles = [], menuState = {}, openDocumentation = () => {}, openMuseScoreReference = () => {} } = {}) {
  if (typeof send !== 'function') throw new TypeError('menu command sender is required');
  const resolvedLanguage = registry.normalizeMenuLanguage(language);
  const state = registry.normalizeMenuState(menuState);
  const commandItem = (id) => {
    const definition = registry.resolveCommand(id);
    if (!definition) throw new Error(`unknown menu command: ${id}`);
    const checked = registry.commandChecked(definition, state);
    const accelerator = registry.commandAccelerator(definition, platform, state.shortcutOverrides);
    return {
      id,
      label: registry.translate(definition.label, resolvedLanguage),
      enabled: registry.commandEnabled(definition, state),
      ...(definition.menuType !== 'normal' ? { type: definition.menuType } : {}),
      ...(checked === undefined ? {} : { checked }),
      ...(accelerator ? { accelerator } : {}),
      click: () => send(id),
    };
  };
  const recentItems = recentFiles.slice(0, 8).map((recent, index) => {
    const id = `file:recent:${index}`;
    return { id, label: safeRecentFileLabel(recent?.name, index), click: () => send(id) };
  });
  if (!recentItems.length) recentItems.push({ label: registry.translate('No Recent Scores', resolvedLanguage), enabled: false });
  else recentItems.push({ type: 'separator' }, commandItem('file:clear-recent'));
  const buildNode = (node) => {
    if (node.type === 'separator') return { type: 'separator' };
    if (node.type === 'command') return commandItem(node.id);
    if (node.type === 'recent') return { label: registry.translate('Open Recent', resolvedLanguage), submenu: recentItems };
    if (node.type === 'info') {
      const label = registry.translate(node.label, resolvedLanguage);
      if (node.label === 'Acorde Composer Documentation') return { label, click: openDocumentation };
      if (node.label === 'MuseScore UI Reference') return { label, click: openMuseScoreReference };
      return { label, enabled: false };
    }
    if (node.type === 'submenu') return { label: registry.translate(node.label, resolvedLanguage), submenu: node.children.map(buildNode) };
    throw new Error(`unknown menu node: ${node.type}`);
  };
  const ordered = registry.MENU_TREE.map(buildNode);
  if (platform === 'darwin') {
    return [
      {
        label: registry.translate('Acorde Composer', resolvedLanguage),
        submenu: [
          { role: 'about' },
          commandItem('app:preferences'),
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      ...ordered,
    ];
  }
  ordered[0].submenu.push({ type: 'separator' }, { role: 'quit' });
  ordered[1].submenu.push({ type: 'separator' }, commandItem('app:preferences'));
  ordered[7].submenu.push({ type: 'separator' }, { role: 'about' });
  ordered.forEach((menu, index) => {
    const mnemonic = registry.MUSESCORE_MENU_MNEMONICS[index];
    menu.label = resolvedLanguage === 'en' ? `&${menu.label}` : `${menu.label}(&${mnemonic})`;
  });
  return ordered;
}

module.exports = {
  MUSESCORE_MENU_ORDER: registry.MUSESCORE_MENU_ORDER,
  MUSESCORE_MENU_MNEMONICS: registry.MUSESCORE_MENU_MNEMONICS,
  MENU_LABELS: registry.MENU_LABELS,
  normalizeMenuLanguage: registry.normalizeMenuLanguage,
  safeRecentFileLabel,
  buildApplicationMenuTemplate,
};
