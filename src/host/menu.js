// In-page menus for the browser host. They render the same menu templates the
// desktop host passes to Electron's Menu, so labels, order, enablement and
// accelerators stay in one place (lib/application-menu.cjs,
// lib/score-context-menu.cjs). Keyboard shortcuts are already handled by
// the renderer (command-registry), so accelerators are shown, not bound.

const SKIPPED_ROLES = new Set(['about', 'services', 'hide', 'hideOthers', 'unhide', 'quit']);

function visibleItems(items = []) {
  const kept = items.filter((item) => !(item.role && SKIPPED_ROLES.has(item.role)));
  // Drop leading, trailing and doubled separators left behind by skipped roles.
  return kept.filter((item, index) => item.type !== 'separator' || (index > 0 && index < kept.length - 1 && kept[index - 1].type !== 'separator'));
}

// Electron marks mnemonics with `&` ("&File"); `&&` is a literal ampersand.
const menuLabel = (label) => String(label ?? '').replace(/&(&?)/g, (_match, literal) => literal);

function acceleratorLabel(accelerator, isMac) {
  if (!accelerator) return '';
  return accelerator.replace(/CmdOrCtrl|CommandOrControl/g, isMac ? '⌘' : 'Ctrl').replace(/\+/g, isMac ? '' : '+');
}

function buildList(items, close, isMac) {
  const list = document.createElement('div');
  list.className = 'web-menu-list';
  list.setAttribute('role', 'menu');
  for (const item of visibleItems(items)) {
    if (item.type === 'separator') {
      const separator = document.createElement('div');
      separator.className = 'web-menu-separator';
      separator.setAttribute('role', 'separator');
      list.append(separator);
      continue;
    }
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'web-menu-item';
    entry.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    if (item.checked !== undefined) entry.setAttribute('aria-checked', String(Boolean(item.checked)));
    entry.disabled = item.enabled === false;
    const label = document.createElement('span');
    label.textContent = `${item.checked ? '✓ ' : ''}${menuLabel(item.label)}`;
    entry.append(label);
    const accelerator = acceleratorLabel(item.accelerator, isMac);
    if (accelerator) {
      const hint = document.createElement('kbd');
      hint.textContent = accelerator;
      entry.append(hint);
    }
    if (Array.isArray(item.submenu)) {
      entry.classList.add('has-submenu');
      entry.setAttribute('aria-haspopup', 'menu');
      const submenu = buildList(item.submenu, close, isMac);
      submenu.classList.add('web-submenu');
      const wrapper = document.createElement('div');
      wrapper.className = 'web-menu-submenu-wrapper';
      wrapper.append(entry, submenu);
      list.append(wrapper);
      continue;
    }
    entry.addEventListener('click', () => {
      close();
      item.click?.();
    });
    list.append(entry);
  }
  return list;
}

export function createMenuBar({ isMac = false } = {}) {
  const bar = document.createElement('nav');
  bar.className = 'web-menubar';
  bar.setAttribute('role', 'menubar');
  bar.setAttribute('aria-label', 'Application menu');
  let openMenu = null;
  const close = () => {
    openMenu?.remove();
    openMenu = null;
    bar.querySelectorAll('[aria-expanded="true"]').forEach((item) => item.setAttribute('aria-expanded', 'false'));
  };
  document.addEventListener('click', (event) => {
    if (!bar.contains(event.target)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  return {
    element: bar,
    render(template) {
      // A refresh while a menu is open (recent files, enablement) keeps it open.
      const openLabel = bar.querySelector('[aria-expanded="true"]')?.textContent;
      close();
      bar.replaceChildren();
      for (const menu of template) {
        if (!Array.isArray(menu.submenu)) continue;
        const items = visibleItems(menu.submenu);
        if (!items.length) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'web-menubar-item';
        button.textContent = menuLabel(menu.label);
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          const wasOpen = button.getAttribute('aria-expanded') === 'true';
          close();
          if (wasOpen) return;
          openMenu = buildList(items, close, isMac);
          const rect = button.getBoundingClientRect();
          openMenu.style.left = `${rect.left}px`;
          openMenu.style.top = `${rect.bottom}px`;
          document.body.append(openMenu);
          button.setAttribute('aria-expanded', 'true');
        });
        bar.append(button);
      }
      [...bar.children].find((button) => button.textContent === openLabel)?.click();
    },
  };
}

let openContextMenu = null;
export function showContextMenu(template, { x, y, isMac = false }) {
  openContextMenu?.remove();
  const close = () => {
    openContextMenu?.remove();
    openContextMenu = null;
  };
  openContextMenu = buildList(template, close, isMac);
  openContextMenu.classList.add('web-context-menu');
  openContextMenu.style.left = `${Math.max(0, x)}px`;
  openContextMenu.style.top = `${Math.max(0, y)}px`;
  document.body.append(openContextMenu);
  setTimeout(() => {
    const dismiss = (event) => {
      if (!openContextMenu?.contains(event.target)) {
        close();
        document.removeEventListener('pointerdown', dismiss, true);
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
  });
}
