const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { appSource, code } = require('./app-source.cjs');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split(/\r?\n/);
const engineSource = fs.readFileSync(path.join(root, 'engine/src/main.rs'), 'utf8');

test('release metadata identifies the current Acorde Composer version', () => {
  assert.equal(packageJson.name, 'acorde-composer');
  assert.equal(packageJson.version, '2.18.0');
  assert.notEqual(packageJson.private, true);
  assert.equal(packageJson.build, undefined, 'no desktop packaging config remains');
  assert.equal(packageJson.main, undefined, 'no Electron entry point remains');
  for (const dependency of ['electron', 'electron-builder', '@electron/notarize']) assert.equal(packageJson.devDependencies[dependency], undefined, `${dependency} is removed`);
  assert.ok(fs.existsSync(path.join(root, 'NOTICE.md')));
});

test('standard check includes notation coverage validation', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(packageJson.scripts.check, /validate-notation-coverage\.cjs/);
  assert.match(packageJson.scripts.check, /verify-notation-roundtrip\.cjs/);
  assert.equal(packageJson.scripts['check:notation-roundtrip'], 'node scripts/verify-notation-roundtrip.cjs');
  assert.match(packageJson.scripts.check, /validate-release-qa-fixtures\.cjs/);
  assert.match(packageJson.scripts.check, /validate-performance-benchmark\.cjs/);
  assert.match(packageJson.scripts.check, /validate-performance-results\.cjs/);
  assert.match(packageJson.scripts.check, /validate-cold-start-results\.cjs/);
  assert.match(packageJson.scripts.check, /validate-playback-results\.cjs/);
  assert.match(packageJson.scripts.check, /validate-render-results\.cjs/);
});

test('internal roadmap and generated artifacts stay out of the repository', () => {
  assert.ok(gitignore.includes('ROADMAP.md'));
  assert.ok(gitignore.includes('engine/target/'));
  assert.ok(gitignore.includes('node_modules/'));
  assert.ok(fs.existsSync(path.join(root, 'package-lock.json')));
  assert.ok(fs.existsSync(path.join(root, 'qa', 'notation-coverage-matrix.json')));
});

test('browser engine client bounds pending requests and fails them when the worker dies', () => {
  const client = fs.readFileSync(path.join(root, 'src/engine/engine-client.js'), 'utf8');
  assert.match(client, /MAX_PENDING_ENGINE_REQUESTS = 64/);
  assert.match(client, /request queue is full/);
  assert.match(client, /addEventListener\('error'[\s\S]*restart\(/);
  assert.match(client, /const restart = [\s\S]*failPending\(message\)/);
  assert.match(client, /acorde engine session closed/);
});

test('engine exits cleanly when the parent closes its stdout pipe', () => {
  assert.match(engineSource, /stdout\.write_all\(response\.as_bytes\(\)\)\.is_err\(\)/);
  assert.match(engineSource, /stdout\.write_all\(b"\\n"\)\.is_err\(\)/);
  assert.match(engineSource, /stdout\.flush\(\)\.is_err\(\)/);
  assert.match(engineSource, /\{\s*break;\s*\}/);
  assert.doesNotMatch(engineSource, /expect\("write response"\)/);
});

test('engine benchmark bounds iterations and rejects child termination', () => {
  const benchmark = fs.readFileSync(path.join(root, 'scripts/benchmark-engine.cjs'), 'utf8');
  assert.match(benchmark, /requestedIterations < 3 \|\| requestedIterations > 1000/);
  assert.match(benchmark, /startEngine\(\{ command, cwd: root \}\)/);
  assert.match(fs.readFileSync(path.join(root, 'scripts/lib/engine-process.cjs'), 'utf8'), /engine exited before completing the benchmark/);
});

test('SoundFont playback stays behind an explicit resolved-zone host boundary', () => {
  const host = fs.readFileSync(path.join(root, 'src/host/browser-host.js'), 'utf8');
  for (const name of ['attachResolvedSample', 'attachResolvedSnapshot', 'attachResolvedLayers', 'prepareSoundfontPlayback'])
    assert.match(host, new RegExp(`\\n    ${name}: `), `browser host exposes ${name}`);
});

test('browser SoundFont playback validates the picked file and sends bytes out of band', () => {
  const host = fs.readFileSync(path.join(root, 'src/host/browser-host.js'), 'utf8');
  const app = appSource();
  assert.match(host, /async function soundfontBytes\(token\) \{[\s\S]*if \(!asset\.exists\) throw new Error/);
  assert.match(host, /inspectSoundfontFile: async[\s\S]*op: 'inspect_soundfont'[\s\S]*await soundfontBytes\(filePath\)\)/);
  assert.match(host, /prepareSoundfontPlaybackFile: async[\s\S]*op: 'prepare_soundfont_playback'[\s\S]*await soundfontBytes\(filePath\)\)/);
  assert.match(app, code('prepareSoundfontPlaybackFile({ filePath: soundfont.path'));
  assert.match(app, /inspectSoundfontFile\(mixerState\.soundfont\.path/);
  assert.doesNotMatch(app, /readSoundfont\(/);
});

test('provider configuration stays behind the normalized host boundary', () => {
  const host = fs.readFileSync(path.join(root, 'src/host/browser-host.js'), 'utf8');
  assert.match(host, /assessProviderConfig: async \(config, kind\) => assessProviderConfig\(config, kind\)/);
  assert.doesNotMatch(host, /runExternal/);
});
