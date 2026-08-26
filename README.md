# Amadeus

<p align="center">
  <img src="app/src/assets/amadeus-icon.png" width="112" alt="Amadeus Logo" />
</p>

> 在视频、分 P 与专辑交错形成的世界线中，观测、收束并保存属于你的音乐记忆。
>
> 世界线仍在漂移，音乐记忆不会消失。

Amadeus 是一个 local-first、跨平台的非官方 Bilibili 音乐客户端。它从视频、分 P 和 UGC
合集读取音乐元数据，通过 Rust loopback 代理只播放音频，并把喜欢、专辑收藏、播放列表、
最近播放和推荐偏好保存在 Amadeus 自己的本地音乐库中。

项目与 Bilibili、《命运石之门》及其权利方没有官方关联或授权。Bilibili 名称仅用于说明
数据来源和跳转目标；请在使用前自行确认当地法律、平台条款和内容授权边界。

## 功能

- 搜索歌曲、专辑和 UP 主，识别单分 P、多分 P 视频与 UGC 合集。
- 播放纯音频，支持 Range、备用 CDN、临时流恢复和 64K/132K/192K/Hi-Res 音质选择。
- 本地“我喜欢的音乐”、收藏专辑、普通歌单、批量复制/移动/删除和拖拽排序。
- 临时播放队列、下一首播放、顺序/随机/单曲循环、最近 100 首与听歌统计。
- 每日推荐和猜你喜欢电台，以及只影响推荐的“减少推荐”。
- Bilibili 扫码登录仅用于账号实际拥有的音质权益；Cookie 保存在系统凭据存储中。
- macOS 菜单栏迷你播放器、系统媒体控制和 Windows 实验性构建工作流。
- local-first 协议目录、快照、操作日志、LWW 合并和损坏只读恢复。

## 当前状态

项目处于 `0.1.0-alpha.2` 开发阶段：macOS 11+ Universal 是主要开发目标；Windows 支持仍为
实验性，必须经过 GitHub Actions 和真实设备验证。Bilibili 是非公开稳定契约，搜索、播放
和登录能力可能因远端接口或风控变化而失效。

## macOS 社区测试包

[GitHub Releases](https://github.com/Amadeus1P048596/amadeus_bilibili_music/releases)
提供明确标注的 unsigned community test DMG。它没有 Developer ID 签名，也没有经过 Apple
公证，不是正式发行物；Gatekeeper 会阻止首次启动。

如果你信任本仓库并确认下载文件的 SHA-256：先尝试打开一次，然后进入“系统设置 → 隐私与
安全性”，在安全区域选择“仍要打开”。企业受管设备可能不允许覆盖该策略。不要从第三方镜像
下载，也不要通过关闭系统安全机制来运行。

## 本地开发

要求：Node.js 22+、Rust stable，以及 Tauri 2 对应的平台构建依赖。

```bash
git clone https://github.com/Amadeus1P048596/amadeus_bilibili_music.git
cd amadeus_bilibili_music/app
npm ci
npm run dev
```

检查与测试：

```bash
cd app
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo check --manifest-path src-tauri/Cargo.toml --locked
```

本机 Tauri 开发：

```bash
cd app
npm run tauri -- dev
```

## 数据与安全边界

- Bilibili Cookie、刷新凭据、临时 CDN URL 和 loopback token 不写入同步协议或前端状态。
- 音频 CDN URL 仅在 Rust 内存中存在，WebView 只接触 `127.0.0.1` 的短期会话 URL。
- 本地音乐库不等于 Bilibili 收藏夹；所有收藏和歌单写操作只发生在 Amadeus。
- 项目不提供规避平台限制、DRM、付费权益或访问控制的功能。

## 文档

- [`docs/product-requirements.md`](docs/product-requirements.md)：产品范围与验收边界。
- [`docs/technical-architecture.md`](docs/technical-architecture.md)：领域模型、播放、同步与安全设计。
- [`docs/test-strategy.md`](docs/test-strategy.md)：测试分层与证据边界。
- [`docs/decision-log.md`](docs/decision-log.md)：已确认产品决策。
- [`docs/reference-projects.md`](docs/reference-projects.md)：参考项目和许可证边界。
- [`docs/third-party-license-inventory.md`](docs/third-party-license-inventory.md)：第三方依赖许可证事实清单。
- [`docs/third-party-notices-coverage.md`](docs/third-party-notices-coverage.md)：本地许可证文本覆盖情况。

## 贡献

欢迎 Issue 和 Pull Request。提交前请运行前端测试、构建与相关 Rust 检查；不要提交 Cookie、
账号信息、临时播放 URL、个人音乐库、构建产物或未经授权的作品素材。

## License

Copyright © 2026 Amadeus1P048596.

本项目以 [GNU Affero General Public License v3.0](LICENSE)（`AGPL-3.0-only`）发布。
第三方依赖和素材仍分别适用各自许可证与权利条款。
