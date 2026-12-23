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
  for (const file of fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter((name) => /^(app[\\/])?[^\\/]+\.js$/.test(name))) {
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

test('the web app is installable and works offline after the first visit', () => {
  const index = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  assert.match(index, /<link rel="manifest" href="\.\/manifest\.webmanifest" \/>/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(root, 'src', icon.src)), `${icon.src} exists`);
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512'));
  const worker = fs.readFileSync(path.join(root, 'src/sw.js'), 'utf8');
  assert.match(worker, /const CACHE = 'acorde-composer-__BUILD_ID__';/, 'the site build stamps a per-build cache name');
  assert.match(fs.readFileSync(path.join(root, 'scripts/assemble-site.cjs'), 'utf8'), /replace\('__BUILD_ID__', buildId\)/);
  assert.match(fs.readFileSync(path.join(root, 'src/host/browser-host.js'), 'utf8'), /registerAppUpdates\(new URL\('\.\.\/\.\.\/sw\.js', scriptUrl\)\)/);
});

test('pages load code and assets only from the app itself', () => {
  for (const file of ['src/index.html', 'src/playground/index.html']) {
    const page = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(page, /http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'wasm-unsafe-eval';/, file);
    assert.doesNotMatch(page, /<script(?![^>]*\ssrc=)[^>]*>/, `${file} has no inline script`);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'src/style.css'), 'utf8'), /@import|url\(['"]?https?:/);
  assert.match(fs.readFileSync(path.join(root, 'src/playground/playground.js'), 'utf8'), /replaceChildren\(window\.sanitizedScoreSvg\(/);
});
