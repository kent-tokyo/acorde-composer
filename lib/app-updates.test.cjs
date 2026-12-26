const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.resolve(__dirname, '../src/host/app-updates.js')));

function element() {
  const listeners = {};
  return { children: [], isConnected: false, hidden: false, textContent: '', setAttribute() {}, append(...items) { this.children.push(...items); }, remove() { this.isConnected = false; }, addEventListener: (type, listener) => { listeners[type] = listener; }, fire: (type, event) => listeners[type]?.(event) };
}

test('a waiting version is applied and reloaded only when the user asks', async () => {
  const { registerAppUpdates } = await load();
  const created = [];
  const page = { createElement: () => { const item = element(); created.push(item); return item; }, body: { append: (item) => { item.isConnected = true; } } };
  const messages = [];
  const serviceWorker = element();
  serviceWorker.controller = {};
  serviceWorker.ready = new Promise(() => {});
  serviceWorker.register = async () => ({ waiting: { postMessage: (message) => messages.push(message) }, addEventListener() {} });
  let reloads = 0;
  await registerAppUpdates('sw.js', { serviceWorker, document: page, reload: () => { reloads += 1; } });
  const [banner, , update] = created;
  assert.equal(banner.isConnected, true);
  assert.equal(update.hidden, false);
  serviceWorker.fire('controllerchange');
  assert.equal(reloads, 0);
  update.fire('click');
  // Refused while other tabs are open, so a later takeover is not one this tab asked for.
  serviceWorker.fire('message', { data: 'update-blocked' });
  serviceWorker.fire('controllerchange');
  assert.equal(reloads, 0);
  assert.match(created[1].textContent, /Close the other Composer tabs/);
  update.fire('click');
  serviceWorker.fire('controllerchange');
  assert.deepEqual(messages, ['skip-waiting', 'skip-waiting']);
  assert.equal(reloads, 1);
});
