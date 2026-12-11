// Build the browser host bundle (src/host/dist/browser-host.js).
// Pass --with-engine to (re)build the engine WASM first.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const shims = path.join(root, 'src/host/shims');
const pkg = require(path.join(root, 'package.json'));

if (process.argv.includes('--with-engine')) {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'build-engine-wasm.cjs')], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const browserShims = {
  name: 'acorde-browser-shims',
  setup(build) {
    build.onResolve({ filter: /^node:path$/ }, () => ({ path: path.join(shims, 'path.js') }));
    build.onResolve({ filter: /^node:crypto$/ }, () => ({ path: path.join(shims, 'crypto.js') }));
    build.onResolve({ filter: /provider-runtime\.cjs$/ }, () => ({ path: path.join(shims, 'provider-runtime.js') }));
    build.onResolve({ filter: /^(node:|electron$)/ }, (args) => ({ errors: [{ text: `${args.path} is not available in the browser host (imported by ${args.importer})` }] }));
  },
};

esbuild.build({
  entryPoints: [path.join(root, 'src/host/browser-host.js')],
  outfile: path.join(root, 'src/host/dist/browser-host.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  sourcemap: true,
  logLevel: 'info',
  inject: [path.join(shims, 'buffer.js')],
  define: { __ACORDE_COMPOSER_VERSION__: JSON.stringify(pkg.version), 'process.platform': '"browser"' },
  plugins: [browserShims],
}).catch(() => process.exit(1));
