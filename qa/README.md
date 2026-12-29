# QA

## Automated checks

CI (`.github/workflows/ci.yml`) runs these on every pull request and on `main`:

| Command | What it checks |
| --- | --- |
| `cargo test --manifest-path engine/Cargo.toml` | the engine |
| `npm test` | Node tests in `lib/`, some of which drive the engine |
| `npm run test:engine-wasm` | the WebAssembly engine in Chromium |
| `npm run test:web` | opening, editing, saving and exporting in the web app |
| `npm run test:workspace` | the workspace, panels and note entry |
| `npm run test:offline` | offline use and updates on the assembled site |

Run `npm run check` as well before a pull request; it validates the fixtures and the recorded results in this directory. The browser tests use Chromium only. See the [README](../README.md#development-and-verification) for the setup they need.

## Manual QA

`release-qa-matrix.json` defines 20 scenarios, 10 for macOS arm64 and 10 for Windows x64. They were written for the discontinued desktop app, and all of them are `not-run` in `release-qa-results.json`. There is no manual scenario set for the web app yet.

`npm run release:qa` still reads a desktop artifact manifest (`dist/release-artifact-manifest.json`), which this repository no longer produces.

Only measured results with evidence may be `passed`; `not-run` is never a pass:

```json
{"status":"passed","evidence":[{"kind":"manual","source":"clean-mac-arm64","detail":"launch and first window verified"}]}
```

## Performance results

Performance results are valid only with the input, engine version, commit, machine, iteration count, and output JSON recorded. A local timing is not a cross-platform guarantee.
