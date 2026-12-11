const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const host = fs.readFileSync(path.join(root, 'src/host/browser-host.js'), 'utf8');

test('browser host implements every window.acorde function the renderer calls', () => {
  const block = host.slice(host.indexOf('window.acorde = {'), host.indexOf('\n  };', host.indexOf('window.acorde = {')));
  const provided = new Set([...block.matchAll(/\n    (\w+): /g)].map((match) => match[1]));
  const used = new Set();
  for (const file of fs.readdirSync(path.join(root, 'src')).filter((name) => name.endsWith('.js'))) {
    const source = fs.readFileSync(path.join(root, 'src', file), 'utf8');
    for (const match of source.matchAll(/window\.acorde\??\.(\w+)/g)) used.add(match[1]);
  }
  assert.ok(used.size > 20, `renderer uses the host API (${used.size} functions found)`);
  const missing = [...used].filter((name) => !provided.has(name));
  assert.deepEqual(missing, [], `browser host is missing: ${missing.join(', ')}`);
});

test('the web app loads the browser host before the renderer', () => {
  const index = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  const hostAt = index.indexOf('./host/dist/browser-host.js');
  assert.ok(hostAt >= 0 && hostAt < index.indexOf('./app.js'));
  assert.doesNotMatch(index, /electron|preload/i);
});
