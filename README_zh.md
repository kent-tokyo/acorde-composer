# Acorde Composer

一款以本地处理为主、在浏览器中运行、支持 MusicXML、MIDI 和 ABC 的乐谱编辑器，也能打开 MuseScore、Guitar Pro、MEI、Humdrum `**kern` 和 Plaine & Easie 文件。音乐处理只使用 [`acorde`](https://github.com/kent-tokyo/acorde)；它以 WebAssembly 形式在 Web Worker 中运行，乐谱数据不会离开本机。

[English](README.md) · [日本語](README_ja.md) · **[打开 Acorde Composer](https://kent-tokyo.github.io/acorde-composer/app/)** · [浏览器 Playground](https://kent-tokyo.github.io/acorde-composer/playground/)

## 体验或安装

**桌面版（Electron）已停止。** 自 v1.0.0 起，Acorde Composer 成为浏览器应用：在 https://kent-tokyo.github.io/acorde-composer/app/ 打开（推荐 Chrome 或 Edge；Firefox 和 Safari 通过下载保存）。可以作为应用安装，首次访问后可离线使用。v0.2.5 是最后一个桌面版，保留在 [GitHub Releases](https://github.com/kent-tokyo/acorde-composer/releases)，但不再修复。

[浏览器 Playground](https://kent-tokyo.github.io/acorde-composer/playground/)提供简短的编曲演示。可以选择内置旋律或导入 MusicXML、ABC，加入低音与和弦或另一条旋律声部，比较编曲前后的乐谱和声音，再导出 MusicXML。

## 主要功能

- 编辑和交换 MusicXML、MIDI、ABC，生成 SVG，并提供 PDF／打印入口
- 编辑音符、休止符、文本、常用记谱、小节和 voice；撤销／重做；保存副本；导出并重新打开
- 接近 MuseScore 的 Home／Score／Publish、Palettes、Instruments、Properties、part、Navigator、Timeline、Piano、Mixer、workspace 和快捷键
- 使用`acorde`播放数据进行 oscillator 或已验证的 SF2／SF3 PCM 播放
- AI／OMR 建议经审核后才能作为已验证命令修改乐谱

## 当前限制

native VST、生产级 OMR／AI provider、MuseSounds 类内置音源、受信任的 Developer ID／Authenticode installer、Windows packaged QA 和 clean-machine QA 尚未完成。大型 SoundFont 仍需要 file／stream 传输路径。除 MuseScore 的手风琴录音（MIT）外，本仓库不内置 SoundFont、MuseSounds asset、VST binary、provider 凭据或 OMR binary。

准确范围请查看 [feature matrix](docs/feature-matrix.md)，外部资源义务请查看 [NOTICE.md](NOTICE.md)。

## 安全迁移MusicXML

1. 从原软件导出副本。
2. 打开文件并先检查 diagnostics。
3. 使用新文件名保存，再重新打开。
4. 检查 voice、rest、`backup`／`forward`、歌词、和弦和重要记谱元素。

不要覆盖原文件。完整流程请参阅[选型与迁移指南](docs/choosing-and-migrating.md)。

## 开发与验证

```sh
git clone https://github.com/kent-tokyo/acorde.git acorde && git -C acorde checkout bb6fadb86c6661785c32e5d1bd11969636960c4b
npm ci
npm start            # 构建引擎 WASM 和浏览器宿主，并在 http://127.0.0.1:5173/ 提供服务
npm test
npm run check
npm run test:engine-wasm
npm run test:web
npm run test:workspace
```

构建需要 Rust（`wasm32-unknown-unknown` target）和 `wasm-pack`。`npm run check:candidate:strict`检查测试和 Acorde provenance。

更多信息请从[文档索引](docs/README.md)、[QA指南](qa/README.md)和[CHANGELOG](CHANGELOG.md)开始。
