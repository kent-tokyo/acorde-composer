# Acorde Composer feature matrix

この表は、実装済みと未検証を分ける基準です。公開版v0.2.5はAcorde 2.0.0を利用します。`release-ready`は、同一commitのartifact・実機・外部条件まで満たした場合にだけ使います。

| 領域 | 現在の状態 | ローカル証拠 | 未完了の境界 |
| --- | --- | --- | --- |
| Score編集 | MuseScore型shell、menu、入力／再生toolbar、新規作成／Export、小節操作、voice 1〜4、3つの主要sidebar、utility panel、part tab、Mixer、workspaceを実装 | command／menu／UI contract tests、`npm run test:workspace` | breve／longa（Acorde #83）、全記譜要素の完全coverage、packaged manual UI QA |
| 複数voice／staff | fixtureとdevelopment UI E2Eでvoice保持とvoice交換を検証。Acordeは宣言済みstaffとcross-staffをmaterialize | `qa/fixtures/multivoice-ui.musicxml`、`qa/fixtures/notation/cross-staff.musicxml` | v0.2.4 packaged manual E2E、Windows、信頼済み署名artifact、clean machine |
| 他形式の読み込み | MuseScore（.mscz/.mscx）、Guitar Pro 3〜8、MEI、Humdrum **kern、Plaine & Easieを開き、MusicXMLとして保存 | `lib/formats.test.cjs`、`npm run test:web` | Guitar Pro 6の一部の打楽器、要素ごとの完全round-trip |
| 他形式の書き出し | 圧縮MusicXML、MuseScore（.mscz）、MEI、ページごとのPNG | `lib/zip.test.cjs`、`npm run test:web` | MSCZ／MEIは音の高さと長さ以外の記譜を未照合 |
| 音声の書き出し | 再生と同じ音のWAV（20分まで） | `lib/wav.test.cjs`、`npm run test:web` | MP3などの圧縮形式、SoundFont使用時の聴感 |
| MusicXML／MIDI／ABC | 入出力とloss diagnosticsを実装。Acorde v2.0.0を利用 | `lib/notation-coverage.test.cjs`、`lib/import-diagnostics.test.cjs` | 汎用corpusと要素ごとの完全round-trip |
| Playback | oscillatorと検証済みsample PCMを再生 | `lib/audio-backend.test.cjs`、`lib/soundfont-playback.test.cjs` | 長時間・聴感・production asset QA |
| SoundFont | 検証済みfile pathをengineへ渡して64 MiBまで読み込み（JSON byte配列を経由しない）。sample・resolved-zone boundary | `lib/soundfont-asset.test.cjs`、`lib/soundfont-playback.test.cjs` | 64 MiB超のasset（Acorde #507）と配布license |
| AI / OMR | proposal・license・timeout・redaction boundary | `lib/ai-provider-boundary.test.cjs`、`lib/omr-boundary.test.cjs` | 実provider binary、認証、契約、品質評価 |
| Packaging | v0.2.4のmacOS arm64 DMGはapp bundle全体をad-hoc署名し、DMG内のappをstrict検証。manifest生成scriptあり | `npm run pack`、`npm run dist:mac:unsigned-dmg` | Developer ID署名、notarization、Windows、clean-machine QA |
| Release QA | 20シナリオmatrixとschema検証 | `qa/release-qa-matrix.json` | 現在は20件`not-run`。同一artifactの実機evidenceが必要 |

## 表の使い方

公開文書では「現在の状態」と「未完了の境界」を併記します。`qa/release-qa-results.json`の`not-run`をpassedへ変更する場合は、対象platform、artifact、操作手順、日時を含むevidenceを追加してください。
