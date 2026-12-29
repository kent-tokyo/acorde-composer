# Evidence index

主要な製品主張を、実装・fixture・テストへ追跡するための一覧です。

| 主張 | 実装 | 検証 | artifact / fixture | 判定 |
| --- | --- | --- | --- | --- |
| Acordeだけを音楽処理依存にする | `engine/Cargo.toml`、`package.json` | `lib/package-contract.test.cjs` | `engine/Cargo.lock`（`acorde` 3.6.0） | local |
| MuseScore型のmenu、入力、panel配置を保つ | `src/command-registry.js`、`src/app.js`、`src/workspace-state.js` | command／menu／UI contract tests、`npm run test:workspace` | workspace schema v4 | development E2E |
| 複数voiceを保持して保存・再読込する | `src/app.js`、engine worker | `lib/ui-contract.test.cjs`、`npm run test:workspace` | `qa/fixtures/multivoice-ui.musicxml` | development E2E |
| cross-staffを編集する | Composer notation UI、Acorde staff materialization | `lib/ui-contract.test.cjs` | `qa/fixtures/notation/cross-staff.musicxml` | local。実機での手動確認は未実施 |
| 外部入力を直接Scoreへ適用しない | `lib/ai-provider-boundary.cjs`、`lib/omr-boundary.cjs` | provider / OMR boundary tests | deterministic fixtures | local |
| SoundFont sampleをboundedに再生する | `lib/soundfont-playback.cjs`、`src/audio-backend.js` | `lib/soundfont-playback.test.cjs`、`lib/audio-backend.test.cjs` | CC0 SF2 / SF3 fixture | local（64 MiBまで） |
| QAの未検証を合格扱いしない | `scripts/run-release-qa.cjs`、`lib/release-qa.cjs` | `lib/release-qa-cli.test.cjs` | `qa/release-qa-results.json` | local |
| 公開サイトがオフラインで動き、更新できる | `src/sw.js`、`src/host/app-updates.js`、`scripts/assemble-site.cjs` | `npm run test:offline`、`lib/app-updates.test.cjs` | 組み立てたサイト（`_site`） | CI E2E |

## 更新規則

- 実装だけでは判定を上げず、対応する検証と証跡を追加する。
- `local`はこのcheckoutで再実行できることを意味する。
- このindexはROADMAPの内部計画を公開済み機能として扱うためのものではない。
