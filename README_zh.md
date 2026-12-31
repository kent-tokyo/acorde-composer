# Acorde Composer

[![Version](https://img.shields.io/github/package-json/v/kent-tokyo/acorde-composer?label=version)](CHANGELOG.md)
[![CI](https://github.com/kent-tokyo/acorde-composer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kent-tokyo/acorde-composer/actions/workflows/ci.yml?query=branch%3Amain)
[![codecov](https://codecov.io/gh/kent-tokyo/acorde-composer/graph/badge.svg?branch=main)](https://codecov.io/gh/kent-tokyo/acorde-composer)
[![License: MIT OR Apache-2.0](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue.svg)](#许可证)

一款以本地处理为主、在浏览器中运行、支持 MusicXML、MIDI 和 ABC 的乐谱编辑器，也能打开 MuseScore、Guitar Pro、MEI、Humdrum `**kern` 和 Plaine & Easie 文件。音乐处理只使用 [`acorde`](https://github.com/kent-tokyo/acorde)；它以 WebAssembly 形式在 Web Worker 中运行，乐谱数据不会离开本机。

[English](README.md) · [日本語](README_ja.md) · **[打开 Acorde Composer](https://kent-tokyo.github.io/acorde-composer/app/)** · [浏览器 Playground](https://kent-tokyo.github.io/acorde-composer/playground/)

## 体验或安装

**桌面版（Electron）已停止。** 自 v1.0.0 起，Acorde Composer 成为浏览器应用：在 https://kent-tokyo.github.io/acorde-composer/app/ 打开（推荐 Chrome 或 Edge；Firefox 和 Safari 通过下载保存）。可以作为应用安装，首次访问后可离线使用。v0.2.5 是最后一个桌面版本，不再修复；[GitHub Releases](https://github.com/kent-tokyo/acorde-composer/releases) 上可下载的最后一个桌面版是 v0.2.4。

[浏览器 Playground](https://kent-tokyo.github.io/acorde-composer/playground/)提供简短的编曲演示。可以选择内置旋律或导入 MusicXML、ABC，加入低音与和弦或另一条旋律声部，比较编曲前后的乐谱和声音，再导出 MusicXML。

## 主要功能

- 编辑和交换 MusicXML、MIDI、ABC；还可导出压缩 MusicXML、MuseScore、MEI、PDF、SVG、PNG 和 WAV
- 编辑音符、休止符、文本、常用记谱、小节和 voice；撤销／重做；保存副本；导出并重新打开
- 接近 MuseScore 的 Home／Score／Publish、Palettes、Instruments、Properties、part、Navigator、Timeline、Piano、Mixer、workspace 和快捷键
- 使用内置乐器音色、手风琴录音采样或自备的 SF2／SF3 SoundFont（最大 64 MiB）播放
- 为单声部旋律编配手风琴伴奏；逐步加速的循环练习，并可对 MIDI 键盘演奏评分
- AI／OMR 建议经审核后才能作为已验证命令修改乐谱

## 当前限制

没有 VST 宿主功能，没有 OMR／AI provider（只有审核其建议的界面），也没有 MuseSounds 级别的音源。超过 64 MiB 的 SoundFont 无法加载。部分记谱无法编辑，或在某些格式中无法保留；未能导入的内容会列在 diagnostics 中。除 MuseScore 的手风琴录音（MIT）外，本仓库不内置 SoundFont、MuseSounds asset、VST binary、provider 凭据或 OMR binary。

准确范围请查看 [feature matrix](docs/feature-matrix.md)，外部资源义务请查看 [NOTICE.md](NOTICE.md)。

## 安全迁移MusicXML

1. 从原软件导出副本。
2. 打开文件并先检查 diagnostics。
3. 使用新文件名保存，再重新打开。
4. 检查 voice、rest、`backup`／`forward`、歌词、和弦和重要记谱元素。

不要覆盖原文件。完整流程请参阅[选型与迁移指南](docs/choosing-and-migrating.md)。

## 开发与验证

```sh
git clone https://github.com/kent-tokyo/acorde.git acorde && git -C acorde checkout 736fc806c228338df2a4b1fda7a666af6f4f74d5
npm ci
npm start            # 构建引擎 WASM 和浏览器宿主，并在 http://127.0.0.1:5173/ 提供服务
npm test
npm run check
npm run test:engine-wasm
npm run test:web
npm run test:workspace
```

构建需要 Rust（`wasm32-unknown-unknown` target）和 `wasm-pack`。CI 会在每个 pull request 上运行引擎、Node 和浏览器测试。

更多信息请从[文档索引](docs/README.md)、[QA指南](qa/README.md)和[CHANGELOG](CHANGELOG.md)开始。

## 许可证

与 `acorde` 相同，可任选 [MIT License](LICENSE-MIT) 或 [Apache License 2.0](LICENSE-APACHE)。内置字体和录音采样适用各自的许可证，详见 [NOTICE.md](NOTICE.md)。
