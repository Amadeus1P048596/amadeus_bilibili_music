# Amadeus 实现状态

更新时间：2026-08-12

本文记录当前工作树中已经落地且实际验证过的能力。需求目标仍以
`decision-log.md`、`product-requirements.md` 和 `test-strategy.md` 为准；本文件不把
未执行的测试或演示数据描述成真实能力。

## 当前已落地纵向能力

- Tauri 2 + React 19 + TypeScript + Rust 工程，应用标识为 `app.amadeus.music`。
- 扫码登录、OS 安全凭据存储、启动恢复、退出及服务端登录失效通知；Cookie 和
  refresh token 不进入 WebView、同步目录或日志。远端临时音频 URL 只保留在 Rust
  会话内存中，不跨 IPC、不写入 React 状态、同步目录、普通日志或推荐事件；WebView
  只接收短期 loopback 播放地址。
- 视频/UP 主搜索已切换到当前只读探针可用的 B 站搜索路径；HTTP 412 不再被臆测成登录或 WBI 问题，远端明确要求额外验证时使用独立错误类型。搜索支持真实上一页/下一页分页、明确选择分 P、DASH 音频解析、纯音频
  播放及浏览器打开对应 B 站视频页面；UP 主搜索结果可直接打开其 B 站主页。
- 收藏夹、合集各自拥有分页只读浏览入口和单条导入；也支持跨页任意多选或整表扫描，
  并将所选视频展开为全部有效分 P。用户明确选择目标歌单后逐项持久化；同歌单精确
  重复会跳过，部分成功保留，失败项可按原歌单重试，取消只停止尚未执行项。
- 普通歌单创建、重命名、删除、单条或显式多选批量移除；“我喜欢的音乐”固定存在且支持
  再次点击移除。新增与人工换源均追加到歌单末尾，换源只影响当前歌单；歌单内
  上移/下移通过 LWW position 操作持久化并参与多设备重放。
- 播放源探针、失效置灰和原因提示；网络或风控错误不会被误判为下架。人工换源
  必须经历建议词、视频、分 P 和最终确认，不自动选择候选。
- 搜索、发现、日推和本地歌单的有限播放列表统一使用三模式队列状态机：顺序队尾停止，
  随机播放保存会话真实历史且遍历前尽量不重复，上一首按真实历史回溯，单曲循环只处理
  自然结束。队列面板支持查看和点播；底栏显示无 seek 入口的只读时间与进度；Radio
  仍保持逐首上下文并只预取下一首；
  macOS 菜单栏、Now Playing 和显式 Play/Pause/上一首/下一首事件共用一个播放器状态。
  和播放源可用性；远程封面只接受受限的 B 站 HTTPS 图片域名。未播放和空音乐库
  均为真实空态，不使用可点击的演示歌曲伪造播放。
- 音频播放通过仅监听 `127.0.0.1` 随机端口的 Rust 流式代理完成：令牌随机且单会话
  撤销，只接受 GET/HEAD、Range/If-Range，向 B 站 CDN 补齐固定 UA/Referer，按顺序
  尝试合法备源并以 `no-store` 透传媒体响应。临时地址首次失效后自动重新解析一次，
  在元数据加载完成后恢复内部播放位置；不提供用户 seek，也不重复写推荐行为。
- 本地同步目录包含 manifest、LWW winner 快照和分设备日志；支持原子写、启动重放、
  tombstone、幂等去重和乱序收敛。原生递归 watcher 会监听协议文件变化并在当前
  写入结束后自动重新读取、重放外部设备日志，同时保留用户显式刷新入口。
- macOS/Windows 首次无目录偏好时自动初始化应用本地数据目录中的 `Amadeus Library`，macOS 默认不访问 Documents；旧 Documents 音乐库通过单次原生命令复制迁移且保留源目录；已有协议
  复用数据集身份，失败时不改用隐藏目录且保留手动选择入口。切换目录不自动搬迁旧库。
- 同步协议强制 manifest `64 KiB`、单快照/日志 `32 MiB`、受管累计 `128 MiB`、JSONL
  单行 `1 MiB` 和单目录 `4096` 项预算；保留当前及最近 5 份有效备份。损坏目录进入
  只读状态，启动失败也保留路径，用户可检查并显式选择有效快照恢复，不自动丢弃日志。
- 同步读取拒绝路径穿越、非规范快照名、目录或文件符号链接逃逸、超深 JSON 和非法
  version-vector 设备键；持久化内容造成的错误不会回显数据集 ID、敏感嵌套键或文件内容。
- 右上角齿轮位于账号头像旁并进入设置页；侧栏音乐库摘要也可进入设置。设置页已接入 B 站登录状态、扫码/退出、本地同步目录选择/更换/显式刷新；播放器提供仅保存在本机的客户端音量和静音控制，不修改系统音量；可选
  大模型不在 MVP 范围，当前不收集或存储模型配置或 Key。
- 本地实验推荐包含相关视频召回、全分 P 候选解析、候选预算、显式种子选择、
  可序列化在线模型、每日 30 首缓存、逐首 Radio、推荐拉黑和九类本地行为日志。日推
  排除最近 7 天精确曲目，跨日候选请求失败时显示并标记上一份 stale 缓存；Radio 会话
  排除最近 50 首，只预取 1 首，请求失败自动重试 2 次后暂停并允许复用同候选手动重试。
- 推荐排除已从 MusicLibrary Track 拆为隐藏 `RecommendationExclusion`；精确 `(bvid,cid)` 长期硬排除，标题/UP 主特征在第 30 天清理。日推当前页与 Radio 6 秒 Toast 提供即时撤销，设置页不提供历史管理。旧 blocklist 启动时迁移并清理未被歌单引用的孤立 Track。
- 推荐候选改为本机持久化 `RadioCandidateReservoirV1`：30/90 水位、启动/整点/消费补充、23:00 原子换代、搜索分页与种子批次轮换；日推部分失败不再清空页面，Radio 不再依赖日推满 30 首。
- 每日推荐与 Radio 均支持对精确 Track 执行“减少推荐”；离线指标可以重复计算
  7/30 日曲目重复率和九类原始行为计数。缺少曝光归因、阈值、热度或 UP 新颖性
  数据的指标会明确报告不可计算，不伪造推荐质量结论。
- Tauri 已启用显式 CSP 和受限外链权限；`media-src` 只额外允许 loopback 随机端口，
  不允许 WebView 直连远端媒体。B 站 HTTP 元数据请求统一使用连接/请求超时、禁止
  任意重定向和有界响应读取。
- B 站点赞/取消点赞、投币、关注/取关均要求用户显式触发并二次确认；不会联动
  本地歌单。网络中断、HTTP 或响应合同异常按“写入结果未确认”展示，要求先去 B 站
  核对实际状态，避免尤其是投币操作被盲目重复提交。
- Web 元数据已使用 `zh-CN`、Amadeus 标题和当前品牌图标；Vite/Tauri/React 模板图标
  不再进入生产构建。设置页与 README 均明确本项目不是 Bilibili 官方客户端。
- npm 锁文件与项目 `.npmrc` 使用公共 npm registry；使用独立空缓存、全新临时目录的
  `npm ci --ignore-scripts` 已成功安装全部 183 个包，不依赖公司内网镜像。
- 可重复生成的第三方许可证事实清单覆盖 244 个 Node 锁定条目与 540 个 Rust 锁定
  条目；macOS ARM/x64、Windows x64 和 Linux x64 的 Cargo metadata 均可离线解析。
  清单不替代工程自身许可证、完整第三方 license text/notices 或法律审查。
- 本机依赖目录的许可/NOTICE 文本覆盖报告共发现 1042 份文本证据；由于成功目标依赖
  仍有候选文本缺口且发布目标尚未冻结，当前不生成或打包伪装成完整的 notices。
- 当前/归档品牌资产与四个本地参考项目的来源证据、固定快照和精确扫描边界已经归档；
  未发现精确相同代码行或字节相同资产不等于原创性或授权证明。

## 2026-08-11 验证证据

- `npm exec tsc -- --noEmit`：通过。
- `npm test -- --run`：70 个测试文件、350 个测试通过；其中 App headless 集成回归覆盖启动空态、
  搜索、不可用喜欢条目与播放队列弹层的 axe 检查，并验证队列焦点与 Esc 关闭。
- `npm run build`：TypeScript 与 Vite 生产构建通过。
- `cargo test --locked`：99 个 Rust 测试通过，1 个真实外部音频探针默认忽略。
- 真实音频探针已单独执行：固定 BVID/CID 经实际 playurl 与 loopback 代理返回 `206`、
  `audio/mp4` 和精确的 1024 字节 Range。
- `cargo check --locked` 与 `cargo fmt --all -- --check`：通过。
- `npm run tauri build -- --debug`：后台生成 macOS `Amadeus.app` 和 arm64 DMG；本轮没有
  启动应用，构建后进程检查也没有 Amadeus、Vite 或 Tauri 进程。首次产物只有可执行文件的
  linker ad-hoc 签名，bundle 严格校验报资源未密封；已将内部 macOS 构建改为完整 bundle
  ad-hoc 测试签名。修复后 DMG 内的 App 通过 `codesign --verify --deep --strict`，DMG CRC
  校验通过，SHA-256 为
  `b49a291ad89621a93d81a10c06a380843145f9c32291ec25f0fcac0c3d773d1a`。
- unsigned arm64 release 构建成功；随后使用 `universal-apple-darwin` 生成同时包含
  `x86_64` 与 `arm64` 的 Universal `.app` 和 DMG。两种 Mach-O slice 与 `Info.plist`
  的最低系统版本均为 macOS 11.0，Universal DMG CRC 校验通过。
- macOS 启动、匿名播放与菜单栏冒烟是较早构建的历史证据；按用户要求，本轮最新构建
  未执行任何可见窗口验证，因此这些历史证据不能外推为当前二进制的运行回归。
- macOS WebView 匿名播放冒烟：应用内真实视频搜索返回 20 条结果；选择第一条后播放器
  进入播放状态、队列显示 20，WebKit 网络进程与 Amadeus 的随机 loopback 端口建立连接；
  观察后由测试主动暂停。该证据只覆盖一次短时匿名播放。
- macOS 菜单栏冒烟：在固定 BVID 的单曲播放中，菜单栏“播放/暂停”分别将底栏从
  “暂停”切换为“播放”、再切回“暂停”；最后由测试主动暂停。该证据验证当前 macOS
  菜单栏事件接线，不覆盖耳机按键、锁屏控制、睡眠唤醒或 Windows 托盘。
- Windows 实验性 GitHub Actions 工作流已写入工程，但尚未在 Windows runner 上执行，
  因此没有 Windows 构建成功证据。
- macOS 本机已安装 `x86_64-pc-windows-msvc` Rust 标准库目标；Windows Cargo 依赖树
  正确选择 `windows-native-keyring-store` 与 `notify`，且排除 macOS 专属 keychain/
  souvlaki。跨目标 `cargo check` 在第三方 `ring` 编译阶段因本机没有 MSVC CRT 与
  Windows SDK 停止，尚未编译到 Amadeus crate，因此不构成 Windows 编译成功或应用
  条件编译失败证据。
- 常规自动化、编译和打包默认只在后台执行且不启动应用；真实窗口、菜单栏和系统媒体
  控制等可见验证须在获得用户当次明确同意后执行。

构建产物：

- `app/src-tauri/target/debug/bundle/macos/Amadeus.app`
- `app/src-tauri/target/debug/bundle/dmg/Amadeus_0.1.0_aarch64.dmg`
- `app/src-tauri/target/release/bundle/macos/Amadeus.app`
- `app/src-tauri/target/release/bundle/dmg/Amadeus_0.1.0_aarch64.dmg`
- `app/src-tauri/target/universal-apple-darwin/release/bundle/macos/Amadeus.app`
- `app/src-tauri/target/universal-apple-darwin/release/bundle/dmg/Amadeus_0.1.0_universal.dmg`

当前 debug `.app` 使用完整的 ad-hoc 测试签名；既有 release/Universal 产物仍是此前的
本地未签名构建。release 只表示优化构建，ad-hoc 也不表示 Developer ID 签名、公证、
staple 或可通过 Gatekeeper 的公开发布版。上述证据不证明真实账号/API
联调成功、Keychain 在真实应用重启后的凭据恢复、长时间音频播放、休眠恢复、两个
真实设备之间的外部目录同步、WebView 长播与休眠、菜单栏/媒体键真机行为，或
Windows 编译、打包和真机行为。真实 Range 探针只证明本次请求路径成功，不证明
B 站公开接口长期稳定。

## 已实现但仍需外部条件验收

- 当前自动化已覆盖已确认 MVP 的领域、协议、桥接和 headless UI 主路径，但没有使用真实
  B 站账号验证扫码凭据恢复、私有收藏夹/合集、点赞/投币/关注的实际写入回执与风控边界。
- 没有执行两个真实设备经 iCloud/Syncthing 的长期并发编辑、冲突文件和离线设备回归；
  当前只能证明本地协议预算、LWW 重放、watcher 编排与恢复边界。
- 推荐质量仍需 30 天真实使用形成基线；当前只证明召回、避重、过滤、衰减、缓存、重试
  和离线指标链路，不能宣称达到网易云或任何外部产品的主观质量。
- 本轮遵守“不把软件放到前台”的要求，未对最新构建执行真实播放、菜单栏、系统媒体键、
  睡眠唤醒或窗口布局回归；这些仍需要获得用户当次明确同意后单独验收。
- 三连、大模型、歌词、评论、弹幕、下载、离线、移动端、自建云账号和其他音乐平台
  接入不在当前 MVP。
- Windows 已有未签名 debug NSIS 的实验性 CI 定义，但工作流尚未执行，也没有真机
  安装、播放、托盘或媒体键证据，只能称实验性准备。
- 工程尚未确定公开发布模式、根许可证、版权主体与第三方 notices；本机没有可用的
  Developer ID 签名身份。`app.amadeus.music` Bundle ID、Amadeus 名称和品牌资产权利
  来源需要在公开分发前冻结并完成确认。
