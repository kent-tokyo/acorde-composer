// Tabs of the right-hand panel.
function installPanelTabs() {
  const panelTabs = [...document.querySelectorAll('.panel-tab:not([data-panel="properties"])')];
  panelTabs.forEach((tab, index) => {
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `${tab.dataset.panel}-panel`);
    tab.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End');
    tab.setAttribute('aria-selected', String(tab.classList.contains('active')));
    tab.tabIndex = tab.classList.contains('active') ? 0 : -1;
    tab.addEventListener('click', () => {
      panelTabs.forEach((item) => {
        item.classList.remove('active');
        item.setAttribute('aria-selected', 'false');
        item.tabIndex = -1;
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      tab.tabIndex = 0;
      ['ai', 'omr'].forEach((name) => $(`${name}-panel`)?.classList.toggle('hidden', tab.dataset.panel !== name));
      syncApplicationMenuState();
    });
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? panelTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + panelTabs.length) % panelTabs.length;
      panelTabs[next].focus();
      panelTabs[next].click();
    });
  });
  const panelTabList = document.querySelector('.panel-tabs');
  if (panelTabList) panelTabList.setAttribute('role', 'tablist');
  panelTabs.forEach((tab) => {
    const panel = $(tab.getAttribute('aria-controls'));
    tab.id = `${tab.dataset.panel}-tab`;
    if (panel) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      panel.tabIndex = 0;
    }
  });
}
