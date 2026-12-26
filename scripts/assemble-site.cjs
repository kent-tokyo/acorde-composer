// Assemble the GitHub Pages site in _site/:
//   /            -> redirect to the web app
//   /app/        -> the web app (src/, with the engine WASM and browser host bundle)
//   /playground/ -> the arrangement Playground (served from /app/playground/)
// Run `npm run build:web -- --with-engine` and `npm run build:playground` first.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const site = path.join(root, '_site');
const required = [
  'playground/index.html',
  'src/index.html',
  'src/sw.js',
  'src/manifest.webmanifest',
  'src/host/dist/browser-host.js',
  'src/engine/pkg/acorde_composer_engine_wasm.js',
  'src/engine/pkg/acorde_composer_engine_wasm_bg.wasm',
  'src/playground/index.html',
  'src/playground/playground.js',
  'src/playground/arrangement-data.js',
  'src/playground/analysis.js',
  'src/playground/copy.js',
  'src/playground/playback.js',
  'src/audio-backend.js',
  'src/svg-sanitize.js',
  'playground/redirect.js',
  'src/playground/acorde-wasm/acorde_wasm.js',
  'src/playground/acorde-wasm/acorde_wasm_bg.wasm',
  'src/playground/acorde-analysis-wasm/acorde_analysis_wasm.js',
  'src/playground/acorde-analysis-wasm/acorde_analysis_wasm_bg.wasm',
];

for (const relativePath of required) {
  if (!fs.existsSync(path.join(root, relativePath))) {
    throw new Error(`Site build input is missing: ${relativePath}`);
  }
}

const commit = spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim() || 'local';
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const buildId = `${version}-${commit}`;

fs.rmSync(site, { recursive: true, force: true });
fs.mkdirSync(site, { recursive: true });
fs.cpSync(path.join(root, 'src'), path.join(site, 'app'), {
  recursive: true,
  filter: (source) => !source.endsWith('.map') && path.basename(source) !== '.gitignore',
});
const swPath = path.join(site, 'app/sw.js');
const appDir = path.join(site, 'app');
const appFiles = fs
  .readdirSync(appDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(appDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  .filter((file) => file !== 'sw.js')
  // The Playground's engines (about 11 MB) are not part of the first download;
  // the service worker keeps them after the Playground is first opened.
  .filter((file) => !/^playground\/acorde(-analysis)?-wasm\//.test(file))
  // Nor are the Chinese and Korean fonts (about 17 MB), only used by scores in
  // those scripts.
  .filter((file) => !/^fonts\/NotoSans(SC|KR)-/.test(file))
  .sort();
// Directory URLs are what the browser actually navigates to.
const precache = ['./', 'playground/', ...appFiles];
fs.writeFileSync(
  swPath,
  fs
    .readFileSync(swPath, 'utf8')
    .replace('__BUILD_ID__', buildId)
    .replace('/* __PRECACHE__ */', precache.map((file) => JSON.stringify(file)).join(', ')),
);
fs.cpSync(path.join(root, 'playground'), path.join(site, 'playground'), { recursive: true });
fs.writeFileSync(
  path.join(site, 'index.html'),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="refresh" content="0; url=./app/" />
    <link rel="canonical" href="./app/" />
    <title>Acorde Composer</title>
  </head>
  <body><p><a href="./app/">Open Acorde Composer</a></p></body>
</html>
`,
);
fs.writeFileSync(path.join(site, '.nojekyll'), '');
console.log(`Assembled site (${buildId}): ${site}`);
