// Build the Composer engine for the browser: engine-wasm -> src/engine/pkg.
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
if (!fs.existsSync(path.join(root, 'acorde/crates/core/Cargo.toml'))) {
  throw new Error('An Acorde checkout is required at ./acorde (see engine/Cargo.toml path dependencies).');
}
const outDir = path.join(root, 'src/engine/pkg');
// SIMD (Chrome 91, Firefox 89, Safari 16.4) speeds up engraving without changing it.
const env = { ...process.env, RUSTFLAGS: [process.env.RUSTFLAGS, '-C target-feature=+simd128'].filter(Boolean).join(' ') };
const result = spawnSync('wasm-pack', ['build', path.join(root, 'engine-wasm'), '--target', 'web', '--out-dir', outDir, '--release', '--no-typescript'], { cwd: root, stdio: 'inherit', env });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
fs.rmSync(path.join(outDir, '.gitignore'), { force: true });
const wasm = fs.statSync(path.join(outDir, 'acorde_composer_engine_wasm_bg.wasm'));
console.log(`Built engine WASM: ${(wasm.size / 1024 / 1024).toFixed(2)} MiB`);
