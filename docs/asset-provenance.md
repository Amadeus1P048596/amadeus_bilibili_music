# Amadeus Logo 资产来源与派生清单

更新时间：2026-08-11

本文盘点仓库中的当前工程 Logo、两个品牌 master、前端派生图、桌面平台图标和已归档
主题图标。本文只记录能够由当前文件、代码引用和既有品牌文档证明的事实；SHA-256 只能
证明文件身份与一致性，不能证明作者身份、原创性、授权或商标权利。

## 1. 证据口径

- SHA-256 使用 `shasum -a 256` 对当前工作树文件计算。
- PNG、ICNS 和 ICO 的尺寸使用 macOS `sips` 读取；ICNS/ICO 是多尺寸容器，表中记录
  工具报告的最大画布尺寸，ICO 文件识别结果同时显示其包含 6 个图标帧。
- “当前工程使用”与“归档”的状态依据 `docs/brand-assets.md` 和
  `docs/visual-design-system.md`；归档内容清单依据
  `backups/visual/2026-08-11-steins-gate-theme/README.md`。
- `docs/brand-assets.md` 记录了当前平台图标的目标生成命令，但仓库没有保留该次生成的
  命令输出、工具版本、提示词或操作者记录。因此本文将它标为“文档声明的派生链路”，
  不把它升级为已独立复现的生成证据。

## 2. 当前工程派生链路

```text
assets/brand/amadeus-icon-master.png
  └─ 文档声明：npx tauri icon <master> -o <temporary-directory>/icons
      ├─ app/src-tauri/icons/（桌面/通用平台派生集）
      │   ├─ tauri.conf.json 直接列出的 bundle 图标
      │   └─ 当前未被配置直接引用的通用/Windows Store 派生图
      └─ app/src/assets/amadeus-icon.png
          ├─ App.tsx 侧栏品牌标志
          └─ index.html favicon
```

可以额外证明的二进制关系：

- `app/src/assets/amadeus-icon.png` 与
  `app/src-tauri/icons/128x128.png` 完全相同，SHA-256 均为
  `6329b709c54fd287fcc49355e50c575c73dbc16705264428c3e281cd3e488b4c`。
- `app/src-tauri/tauri.conf.json` 直接列出 `32x32.png`、`128x128.png`、
  `128x128@2x.png`、`icon.icns` 和 `icon.ico`。其他图标仍在平台派生集中，但当前配置
  没有直接引用它们。
- 当前文件与 master 的像素派生关系只由既有品牌文档声明；本次没有重新生成图片进行
  对照，也没有修改任何图片。

## 3. 两个 master 与当前前端 Logo

| 文件 | 状态 | 尺寸/格式 | SHA-256 | 已证明用途 |
| --- | --- | --- | --- | --- |
| `assets/brand/amadeus-icon-master.png` | 当前公开品牌 master | 1254×1254 PNG RGB | `bb1396c419ef6df02e2d45c447944549851230fb7889a1bda71207bf56f8489c` | `docs/brand-assets.md` 指定为当前前端与桌面图标的唯一派生源；运行时不直接读取 |
| `assets/brand/amadeus-icon-worldline-master.png` | 已归档 master，仍保留在品牌目录 | 1254×1254 PNG RGB | `8a62686dc60d60a5858e3a39f723cf3971e50f376388ea1d480a2d2d62fd5b5a` | 私人历史追溯；与归档目录内同名 master 二进制完全相同，不是当前工程输入 |
| `app/src/assets/amadeus-icon.png` | 当前公开前端 Logo | 128×128 PNG RGBA | `6329b709c54fd287fcc49355e50c575c73dbc16705264428c3e281cd3e488b4c` | `app/src/App.tsx` 导入并用于侧栏品牌标志；`app/index.html` 用作 favicon；与当前 `128x128.png` 完全相同 |

## 4. 当前平台派生图标

| 文件 | 尺寸/格式 | SHA-256 | 当前用途证据 |
| --- | --- | --- | --- |
| `app/src-tauri/icons/32x32.png` | 32×32 PNG RGBA | `030d07cde39eba52c2dd8dab2292011322cb691022a5fa3c871c5400a87a3d82` | `tauri.conf.json` 直接列入 bundle 图标 |
| `app/src-tauri/icons/64x64.png` | 64×64 PNG RGBA | `1e247fe9b8861a899fb6018feef2569f7d4f574e13bff563488b6f6856e819a8` | 通用桌面派生图；当前配置未直接引用 |
| `app/src-tauri/icons/128x128.png` | 128×128 PNG RGBA | `6329b709c54fd287fcc49355e50c575c73dbc16705264428c3e281cd3e488b4c` | `tauri.conf.json` 直接列入 bundle；也是前端 Logo 的二进制同源副本 |
| `app/src-tauri/icons/128x128@2x.png` | 256×256 PNG RGBA | `b70ed421bf90d6861ab55b05c65da5b86a51084ac4424b3070d1ad2e36b49b9b` | `tauri.conf.json` 直接列入 bundle |
| `app/src-tauri/icons/icon.png` | 512×512 PNG RGBA | `bed2d1a7ad77b320ea2602aba9075b380909a950ed8429bd65332f1d2c941790` | 通用全尺寸派生图；当前配置未直接引用 |
| `app/src-tauri/icons/icon.icns` | 最大 1024×1024 ICNS | `0b26dc5bfc5b6bf165c91aefea1563708ee42e476e0494f7661eccc610d2a657` | `tauri.conf.json` 直接列入 macOS bundle |
| `app/src-tauri/icons/icon.ico` | 最大 256×256 ICO，6 帧 | `795014bee38b3354f689f0735424e05ec8a66b07d3512bfe76036bfedfbbb0df` | `tauri.conf.json` 直接列入 Windows bundle |
| `app/src-tauri/icons/Square30x30Logo.png` | 30×30 PNG RGBA | `021561160ddcf429a957c7e3c096aca46c26dbab40afd757db4c98d155604bf8` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square44x44Logo.png` | 44×44 PNG RGBA | `9eebb7dc4c7312a3bc1c97cddb75cb3e39e101c9189589136ef3340333abe650` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square71x71Logo.png` | 71×71 PNG RGBA | `c0a4d818f8764a726eb9ce9b662976287c90eaa1ddd3002bbbcbd44ab3d7de56` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square89x89Logo.png` | 89×89 PNG RGBA | `9de4d7f4191e89adb67a09884d828277d79d8beb46cb79b3407fec8cbf841d7a` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square107x107Logo.png` | 107×107 PNG RGBA | `b7c0620f76b5c46267a6fbbc4b6bb6867ad2252b7457c85c42afd35b810f14e2` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square142x142Logo.png` | 142×142 PNG RGBA | `13e27491a0d9103c1cbe4e54376a5200482c304abf348166d0893c6076129cd9` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square150x150Logo.png` | 150×150 PNG RGBA | `16ebe5ef3dedb6222aca0e3767a43b054b679faaf941e87714cc8f20c07a4ea8` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square284x284Logo.png` | 284×284 PNG RGBA | `9e79c16dc3966340d5edfb8d81b166cbffd88e8f9806db700df62784e5ebc5ec` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/Square310x310Logo.png` | 310×310 PNG RGBA | `7eae015f6e581667babe35c58cd139cdfd525d0391b7423f4dd8f8bfbdbf1178` | Windows Square 派生图；当前配置未直接引用 |
| `app/src-tauri/icons/StoreLogo.png` | 50×50 PNG RGBA | `6e9036fcc0d858ac311f7279748503a6417595e758c1777404acc85d03fd1974` | Windows Store 派生图；当前配置未直接引用 |

## 5. 已归档主题资产与链路边界

归档根目录为 `backups/visual/2026-08-11-steins-gate-theme/`。归档 README 证明这些文件
是在恢复暖白界面之前保存的视觉快照；当前品牌文档明确规定它们不是工程输入。

可以证明的归档关系：

- 根目录 `assets/brand/amadeus-icon-worldline-master.png` 与归档目录内同名文件二进制
  完全相同。
- 归档 `app/src/assets/amadeus-icon.png` 与归档
  `app/src-tauri/icons/128x128.png` 二进制完全相同，SHA-256 均为
  `51a1c6201fe04a65942370fa976e592f989dbff2bb5c929b99575a417a7fff84`。
- 归档 README 中列出的 master、前端 Logo、`icon.png`、`icon.icns` 和 `icon.ico`
  哈希与本次重新计算结果一致。
- 没有现有记录能证明归档平台图标由哪个工具、哪个版本或哪条完整命令从 worldline
  master 生成，因此不能把“worldline master → 全部归档平台图标”写成已证明事实。

| 归档文件（均相对于归档根目录） | 尺寸/格式 | SHA-256 | 用途/状态 |
| --- | --- | --- | --- |
| `assets/brand/amadeus-icon-worldline-master.png` | 1254×1254 PNG RGB | `8a62686dc60d60a5858e3a39f723cf3971e50f376388ea1d480a2d2d62fd5b5a` | 归档主题 master 副本；不进入当前工程链路 |
| `app/src/assets/amadeus-icon.png` | 128×128 PNG RGBA | `51a1c6201fe04a65942370fa976e592f989dbff2bb5c929b99575a417a7fff84` | 归档主题前端 Logo；只用于历史快照 |
| `app/src-tauri/icons/32x32.png` | 32×32 PNG RGBA | `78f12beebc26e7f6cad49928a7db16d9f78d64e239012034dd589f435c1975ac` | 归档主题平台派生图 |
| `app/src-tauri/icons/64x64.png` | 64×64 PNG RGBA | `f777d31f2b78e6d4a046ffd791754ae261dbb0bdb4d554a9a48bcf1f6bcff8cb` | 归档主题平台派生图 |
| `app/src-tauri/icons/128x128.png` | 128×128 PNG RGBA | `51a1c6201fe04a65942370fa976e592f989dbff2bb5c929b99575a417a7fff84` | 归档主题平台派生图；与归档前端 Logo 完全相同 |
| `app/src-tauri/icons/128x128@2x.png` | 256×256 PNG RGBA | `efbad367fbb9232d20cbd2a41c10bcabab6687047dee05bcec95d0a815bc0777` | 归档主题平台派生图 |
| `app/src-tauri/icons/icon.png` | 512×512 PNG RGBA | `5bf4f41ebf8773a0febd86060502c927a7e4e6c102562087f73ab394665c40a1` | 归档主题通用全尺寸派生图 |
| `app/src-tauri/icons/icon.icns` | 最大 1024×1024 ICNS | `e0a43ab1021570de106e7e0d242bf11f019b71e94a24b10e8533147aac13337d` | 归档主题 macOS 图标容器 |
| `app/src-tauri/icons/icon.ico` | 最大 256×256 ICO，6 帧 | `bd990aa86d0d9cbe021260e29aee0c7d192a5961778312a9931d59a63040ef01` | 归档主题 Windows 图标容器 |
| `app/src-tauri/icons/Square30x30Logo.png` | 30×30 PNG RGBA | `2d30011e5d68ae7cdccfc966ecc4a00edf40e447c5266b92048b56509488f05c` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square44x44Logo.png` | 44×44 PNG RGBA | `f47f107a49b704146f25df6f5911ff6ffddda85e8c7196fa879c0f1a5910d31b` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square71x71Logo.png` | 71×71 PNG RGBA | `2295d12467cd439463bd44663878d64efdf0bda61b346c0f0547623911093f67` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square89x89Logo.png` | 89×89 PNG RGBA | `2db52213a90614534d78fd66ed3b39131d1feb5618a8ee409a9e902506ec7b2c` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square107x107Logo.png` | 107×107 PNG RGBA | `52c6ed634364953c0d711967bac4b28539fb8baa82f705c699d03d6734c4ee26` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square142x142Logo.png` | 142×142 PNG RGBA | `c537fdc2f43e0d0deaf7c5e7202ae963a67c82ee1ece6a6a1a414a80a2877e04` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square150x150Logo.png` | 150×150 PNG RGBA | `940d361671234401477566db975c8ab6198484e0ff0026b68df0d5a332f2261b` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square284x284Logo.png` | 284×284 PNG RGBA | `92ea6f64cd63804a789d4307d17733bcf5949c2b0da5d52c704d3c2dedde97b0` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/Square310x310Logo.png` | 310×310 PNG RGBA | `c6f1154f6a2006a3360e6cf71423d82cc3bd94b015ba1db4f5de6acf50c96065` | 归档主题 Windows Square 派生图 |
| `app/src-tauri/icons/StoreLogo.png` | 50×50 PNG RGBA | `35750352f36040c6a66110968551f5e39326d4a4a58c8c62c7489597c0b00556` | 归档主题 Windows Store 派生图 |

归档中的 `App.tsx`、`App.css`、品牌文档和视觉设计文档是主题实现快照，不是 Logo
二进制派生物，因此不混入上面的图像资产表；它们的范围和备份时哈希仍由归档 README
维护。

## 6. 生成与消费证据

| 事项 | 能够证明的事实 | 证据位置 | 证据边界 |
| --- | --- | --- | --- |
| 当前 master 身份 | 暖白 master 被当前品牌文档指定为公开品牌 master | `docs/brand-assets.md` 第 2 节 | 项目所有者确认可随源码公开，不证明第三方商标权 |
| 当前派生命令 | 文档要求使用 `npx tauri icon ... -o <temporary-directory>/icons` | `docs/brand-assets.md` 第 2 节 | 没有本次生成日志，无法证明实际工具版本与操作者 |
| 前端消费 | 同一前端 Logo 被侧栏和 favicon 使用 | `app/src/App.tsx`、`app/index.html` | 只证明代码引用，不证明设计来源 |
| 平台 bundle 消费 | Tauri 配置直接列出 5 个图标文件 | `app/src-tauri/tauri.conf.json` 的 `bundle.icon` | 未列出的 Square/Store 图没有当前配置消费证据 |
| 归档身份 | 归档 README 记录主题快照范围与主要文件哈希 | `backups/visual/2026-08-11-steins-gate-theme/README.md` | 不证明生成工具、参考图授权或发布权 |
| 版权边界规则 | 品牌文档要求工程资产不使用作品或 Bilibili 官方视觉资产 | `docs/brand-assets.md` 第 5 节 | 这是项目规则，不是原创性鉴定或第三方授权证明 |

## 7. 已确认的公开源码边界

- 源码以 `AGPL-3.0-only` 公开，署名为 `Amadeus1P048596`。
- 项目所有者明确授权当前暖白 Logo、master 与平台派生图随源码仓库公开。
- worldline master、归档主题和全部归档派生资产只保留为私人备份，不进入公开仓库。
- 当前按没有 Bilibili 或《命运石之门》官方授权处理，保持非官方、描述性使用口径。
- 源码公开不等于授予名称、商标、Bilibili 内容或第三方作品素材的使用权。

## 8. 二进制与宣传材料仍需补充的资料

- 公开安装包前仍需完成 Developer ID 签名、公证、第三方 notices 和干净设备安装验证。
- 若进入商店或商业宣传，应另行完成名称、商标、平台条款和素材权利审查。
- 当前 Logo 公开授权来自项目所有者声明；本文件仍只记录工程身份和派生关系，不提供独立
  的原创性鉴定或第三方权利意见。

### 非当前门禁：归档派生链路

worldline master 到归档平台图标的实际生成命令和工具版本仍未知。由于归档已明确只作私人
备份且不公开；只有未来重新启用该方向时才需补证。

## 9. 当前使用结论

- 从工程引用和文件一致性看，当前暖白链路已经与归档主题隔离。
- 项目所有者已授权当前暖白 master 与派生图随 AGPL 源码公开。
- 该授权不自动扩展到二进制商店素材、第三方商标、Bilibili 内容或归档 worldline 主题。
