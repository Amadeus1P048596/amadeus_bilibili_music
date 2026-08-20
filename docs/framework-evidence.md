# 跨平台框架证据与验证计划

更新时间：2026-08-10

本文件记录当前官方资料能够证明的能力。它不是最终技术选型；最终结论必须经过最小技术验证。

## 目标能力

- macOS 正式支持，并保留 Windows 交付能力。
- 主窗口、macOS 菜单栏 / Windows 托盘。
- 音频流播放、系统媒体控制、全局快捷键。
- 二维码登录和 B 站 HTTP API。
- 本地文件协议、原子写入与跨设备合并。
- Cookie 和用户填写的大模型 API Key 安全存储。
- macOS 与 Windows 安装包、签名及升级能力。

## 候选方案

### Tauri 2 + Web 前端

官方资料已明确提供：

- 桌面系统托盘，支持 JavaScript 或 Rust 侧创建、菜单及点击事件：<https://v2.tauri.app/zh-cn/learn/system-tray/>
- Windows、macOS、Linux 的全局快捷键插件：<https://v2.tauri.app/plugin/global-shortcut/>
- 跨平台加密数据库 Stronghold，可保存敏感信息：<https://v2.tauri.app/plugin/stronghold/>
- macOS DMG / App Store 及 Windows 安装包分发指引：<https://v2.tauri.app/distribute/>

优势假设：前端交互开发效率高、安装体积通常较小、Rust 适合承载本地文件和同步核心。

必须验证：

- macOS 和 Windows 的系统媒体会话支持需要现成可靠插件还是自建原生桥。
- WebView 音频在睡眠唤醒、长期后台、音频 URL 刷新时的稳定性。
- 菜单栏弹出面板是否需要社区 `NSPopover` 插件或少量 macOS 原生代码。
- Stronghold 自身需要密钥派生输入，能否满足“无需用户另输主密码”的产品体验仍未证明。

### Electron + Web 前端

官方资料已明确提供：

- `Tray` 同时支持 macOS 与 Windows，并有各平台图标和持久标识规则：<https://www.electronjs.org/docs/latest/api/tray/>
- `safeStorage` 在 macOS 使用 Keychain、Windows 使用 DPAPI：<https://www.electronjs.org/docs/latest/api/safe-storage>
- 官方托盘教程覆盖关闭窗口后继续保持应用和托盘存活：<https://www.electronjs.org/docs/latest/tutorial/tray>

优势假设：桌面生态成熟、与已核查的 Biu 技术路径接近、跨平台 UI 和托盘实现风险较低。

必须验证：

- 安装包体积、内存和空闲 CPU 是否满足个人音乐播放器预期。
- Chromium 音频和系统媒体控制在 macOS/Windows 的行为一致性。
- Windows 端签名、自动更新和托盘标识细节可能带来的额外成本。
- `safeStorage` 在 Windows 只能保证同登录用户的数据保护，不能表述为对同用户其他进程完全隔离。

### Flutter Desktop

Flutter 官方资料确认可以直接构建 Windows、macOS 和 Linux 桌面应用，也支持按平台实现插件：<https://docs.flutter.dev/platform-integration/desktop>

优势假设：单套 UI 与业务代码覆盖桌面平台，跨平台控件和音频生态可复用参考项目 BiliMusic 的经验。

必须验证：

- 桌面菜单栏、系统媒体会话、全局快捷键和安全存储所需插件的维护状态及平台一致性。
- 老版网易云风格的高密度桌面交互实现成本。
- Windows 插件缺口是否会超过用户允许的 15% 增量成本。

### React Native Windows / macOS

React Native Windows 官方确认其面向 Windows SDK；官方同时提示社区模块未必具有 Windows 或 macOS 实现，需要逐项检查：<https://microsoft.github.io/react-native-windows/>、<https://microsoft.github.io/react-native-windows/docs/supported-community-modules/>

当前判断：Windows 与 macOS 分别依赖不同桌面扩展，插件可用性检查和原生模块成本较高，不应作为首轮优先候选，除非技术验证出现明确优势。

## 最小技术验证

在确定框架前，为 Tauri、Electron、Flutter 各做同样的短验证，不开发业务页面：

1. macOS 主窗口播放一个可控测试音频流。
2. 关闭主窗口后菜单栏继续显示播放状态并控制播放。
3. 系统播放/暂停/上一首/下一首事件能够回传应用。
4. 全局快捷键能够触发播放/暂停。
5. 凭据经过平台安全设施保存，普通配置文件中没有明文。
6. 本地 JSON 文件可以原子保存并读取。
7. 同一代码库能在 CI 生成 Windows 构建产物。
8. 记录安装包体积、冷启动、空闲内存和最小平台专属代码量。

## Windows 增量成本口径建议

15% 不应只比较代码行。建议以 macOS MVP 总工作量为基线，计算 Windows 新增的：

- 平台专属实现与调试时间；
- CI、打包、签名和安装器维护；
- Windows 专属自动化测试；
- 依赖或插件替换成本；
- 发布后问题维护预留。

由于当前没有 Windows 真机，CI 构建通过只能证明可编译，不能证明音频、托盘、媒体键、安装和升级在真实设备可用。

## 当前结论

- Tauri、Electron、Flutter 都保留为首轮候选。
- Electron 的桌面系统能力证据最直接；Tauri 的体积和后端边界有吸引力，但媒体控制与菜单栏弹出面板风险需验证；Flutter 的跨平台承诺明确，但关键桌面插件需核查。
- 不在完成最小技术验证前确定最终框架，也不据此承诺 Windows 增量成本低于 15%。
