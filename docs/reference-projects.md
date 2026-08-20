# 参考项目与使用边界

更新时间：2026-08-11

本文记录 Amadeus 需求阶段实际纳入本地核验的参考项目、核验快照和使用边界。这里的
commit 是本地 clone 在核验时的 `HEAD`，只标识本次查看的版本，不表示上游最新版本。
许可证名称来自对应快照中的 `LICENSE` 和 README；本文不是法律意见，也不证明 Amadeus
已经完成原创性、许可证兼容性、第三方 notices 或分发合规审查。

## 已核验项目

| 项目 | 上游 URL | 本地核验 commit | 快照中的许可证 | 本次可参考范围 | Amadeus 使用边界 |
| --- | --- | --- | --- | --- | --- |
| Biu | <https://github.com/wood3n/biu> | `7d499206f6b19876c2f2fd2a84580b1cee683101` | `PolyForm-Noncommercial-1.0.0` | 桌面音乐播放器的信息组织、B 站登录/收藏夹入口和只取音频的产品能力描述 | 许可证限定非商业用途；Amadeus 虽采用 AGPL-3.0-only，仍不复制其代码、文案或资产，只把公开能力作为需求研究材料 |
| BiliMusic（NaivG） | <https://github.com/NaivG/bilimusic> | `1500a0b75eefcbc338f575ac0ef81a770d8b11c8` | GNU AGPL v3.0；README 同时附有 “version 3 or any later version” 的项目声明 | 本地歌单、收藏夹导入、扫码登录、推荐/漫游和多设备同步的能力拆分 | 不复制代码或资产；如未来希望采用具体实现，必须先单独评估 AGPL 对完整应用源码提供、网络交互和分发方式的义务 |
| BBPlayer | <https://github.com/bbplayer-app/BBPlayer> | `50841578f13c381f335e7e08d000d75012db96e5` | MIT | 本地优先歌单、B 站扫码登录、收藏夹/合集入口、搜索与播放页的功能组织 | 当前只作产品和架构对照；即使 MIT 允许较宽使用，复制其代码或实质部分仍需保留许可证及版权通知，不能因许可证宽松而省略来源记录 |
| Azusa Player Mobile | <https://github.com/lovegaoshi/azusa-player-mobile> | `87a4d3851c80eff06e7b376d9f04b52fdea60eba` | GNU AGPL v3 | 从 B 站视频取得音频流、以歌单组织内容、登录互动和跨设备同步的公开能力描述 | 不复制代码或资产；移动端、云备份、缓存和歌词等能力不自动进入 Amadeus 范围，AGPL 相关义务需在任何实现复用前另行评估 |

上述四个本地 clone 在核验时均为干净工作树。项目能力只用于帮助拆分问题和比较交互，
不能代替 Amadeus 自己的需求依据；实际范围仍以 `decision-log.md` 和
`product-requirements.md` 中的用户确认内容为准。例如，Amadeus 当前明确不做下载/离线、
其他音乐平台歌单导入、移动端和自建云同步服务，即使参考项目提供这些能力也不随之引入。

## 未纳入或待核验

- `HanversionOvO/BiliMusic`：本地参考目录中没有对应 clone 或固定快照，本次未核验其
  commit、许可证、代码或资产，不在下述扫描结论范围内。
- 其他名称相近的 BiliMusic 项目、老版网易云音乐客户端及其视觉资产：没有固定本地
  快照，不在本次代码和资产扫描范围内。老版网易云仅是用户确认的交互方向，具体版本、
  页面和截图仍由问题卡片约束。

在补入新的参考项目之前，应先固定 URL、commit 和许可证原文，再决定是否扩大扫描范围；
不得根据项目名称、仓库简介或同类项目许可证猜测其授权条件。

## 规范化行精确扫描

2026-08-11 对当前工作树和上述四个固定快照做过一次只读、行级精确比较。扫描定义如下：

- Amadeus 范围：`app/src` 与 `app/src-tauri/src` 下的 `.ts`、`.tsx`、`.css`、`.rs`
  源文件，共 181 个文件；测试文件包含在内。
- 参考范围：Biu 的 `src`、`electron`、`shared`、`plugins`；NaivG BiliMusic 的 `lib`；
  BBPlayer 的 `apps/mobile/src`、`packages`；Azusa Player Mobile 的 `src`。分别扫描
  358、148、496、466 个源文件。
- 文件后缀集合为 `.ts`、`.tsx`、`.js`、`.jsx`、`.vue`、`.dart`、`.rs`、`.css`、
  `.scss`、`.kt`、`.swift`；排除 `.git`、`node_modules`、`target`、`build`、`dist`。
- 每行去除首尾空白并把连续空白折叠为一个空格；为排除单独括号、普通 import 和短模板
  噪声，只比较规范化后长度至少 80 个字符且至少含两个 ASCII 字母的“实质行”，然后进行
  完整字符串相等比较。

结果：Amadeus 得到 999 条去重后的实质规范化行；与 Biu、NaivG BiliMusic、BBPlayer、
Azusa Player Mobile 的精确匹配数均为 0。

这个 0 只表示上述固定目录、文件类型、规范化规则和长度阈值下没有完整相同行。它不能发现
短代码片段、重命名或改写后的代码、控制流/架构相似、生成代码来源、注释翻译、历史提交、
依赖包内部内容，也没有覆盖未 clone 的项目。因此不得把它表述为“没有借鉴”“全部原创”或
“不存在著作权风险”。

## 资产 SHA-256 精确扫描

同日对图片类资产做过内容级 SHA-256 精确比较：

- Amadeus 范围：`assets`、`app/src/assets`、`app/src-tauri/icons` 和
  `backups/visual`；排除 `node_modules`、`target`、`dist`、`build`、`.git`。扫描
  39 个文件，得到 36 个唯一 SHA-256。
- 参考范围：上述参考项目源代码目录中出现的图片，以及 Biu `screenshots`、NaivG
  BiliMusic `assets`、BBPlayer 根 `assets` 与 `apps/mobile/assets`、Azusa Player
  Mobile `assets`。扫描 44 个文件，得到 42 个唯一 SHA-256。
- 后缀集合：`.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`、`.svg`、`.ico`、`.icns`、
  `.bmp`、`.tif`、`.tiff`、`.avif`。

结果：两侧唯一 SHA-256 的交集为 0。

这个 0 只能排除扫描范围内字节完全相同的资产。缩放、重编码、裁切、调色、描摹、格式转换
或重新导出的相同/近似视觉不会保持 SHA-256；扫描也没有覆盖仓库历史、发布附件、远程资源、
依赖包、未列出的目录、字体、音频或视频。因此它不是视觉原创性、商标可用性或法律合规证明。

## 后续分发门禁

Amadeus 源码以 AGPL-3.0-only 公开。若未来分发二进制，仍需重新核验实际纳入的第三方代码、
资产、许可证文本和 notices，并单独完成平台条款、签名、公证与安装体验审查。
