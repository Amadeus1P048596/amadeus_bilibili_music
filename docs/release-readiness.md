# Amadeus 发布准备状态

更新时间：2026-08-20

## 当前发布决策

- 源码在 GitHub 公开，采用 `AGPL-3.0-only`，公开署名为 `Amadeus1P048596`。
- 当前 Logo 经项目所有者明确授权随源码发布；归档 worldline 主题、私人备份、运行截图和
  本地构建产物不进入公开仓库。
- 除源码外，GitHub prerelease 可提供明确标注的 unsigned macOS community test DMG；不公开
  Windows 安装包，也不把社区测试包描述为正式发行物。
- macOS 11+ Universal 是主要开发目标；Windows 保持实验性，CI 成功也不能替代真机验证。
- 项目不进入应用商店、不接自动更新；大模型推荐入口在 0.1 关闭。
- Amadeus 是非官方客户端，不代表 Bilibili、《命运石之门》或其权利方。

## 已完成的源码门禁

- 前端 TypeScript、Vitest 和 Vite 生产构建已在本机通过。
- Rust 格式、测试与 `cargo check` 已在当前 macOS 开发机验证。
- macOS arm64 与 Universal release `.app`/DMG 曾成功构建，Universal 可执行文件包含
  `x86_64` 与 `arm64`，最低系统版本为 macOS 11.0。
- Bilibili CDN URL 只存在于 Rust 内存，WebView 使用 `127.0.0.1` loopback 临时地址。
- 第三方依赖许可证事实与本地 NOTICE 文本覆盖情况分别记录在
  `third-party-license-inventory.md` 和 `third-party-notices-coverage.md`。

这些证据证明当前源码可以构建和测试，不证明所有真实账号、设备、网络与远端接口都可用。

## 公开二进制仍被阻断

当前主机没有可用于正式分发的 Developer ID Application 身份和 Apple 公证凭据。unsigned
应用可能被 Gatekeeper 阻止，用户需要手动“仍要打开”，企业受管设备还可能完全禁止。

`v0.1.0-alpha.1` 社区测试包只证明 DMG 校验和有效、内部 App 为 macOS 11+ Universal，以及
Gatekeeper 确实拒绝未签名 App；Release 同时提供 SHA-256 文件和手动打开说明。

若未来公开 macOS 二进制，至少需要：

1. 冻结生产 Bundle ID，并处理现有 Keychain service 身份迁移。
2. 准备 Developer ID Application 证书和 hardened runtime。
3. 使用 Apple notary service 公证并 staple ticket。
4. 执行 `codesign --verify --deep --strict`、Gatekeeper 和干净设备安装验证。
5. 根据实际二进制依赖生成并人工复核完整第三方 notices。
6. 明确下载渠道、更新机制、隐私说明和支持范围。

## 外部依赖边界

- Bilibili 接口不是本项目控制的稳定契约，可能出现 412、验证要求、字段变化或能力下线。
- 公开源码不授予任何 Bilibili 内容、音乐、视频、作品角色、商标或第三方素材权利。
- `AGPL-3.0-only` 只覆盖 Amadeus 自有代码；第三方组件和素材适用各自条款。
