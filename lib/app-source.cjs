// The editor's scripts as one string, for tests that check what the UI does.
// Reading the list from index.html keeps those tests independent of which
// file a function lives in.
const fs = require('node:fs');
const path = require('node:path');

const src = path.resolve(__dirname, '../src');

function appScripts() {
  const index = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
  return [...index.matchAll(/<script src="\.\/((?:app\/)?[^"]+\.js)"><\/script>/g)]
    .map((match) => match[1])
    .filter((file) => file === 'app.js' || file.startsWith('app/'));
}

function appSource() {
  return appScripts().map((file) => fs.readFileSync(path.join(src, file), 'utf8')).join('\n');
}

module.exports = { appScripts, appSource };
