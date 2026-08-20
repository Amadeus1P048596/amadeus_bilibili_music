# Amadeus 品牌资产

## 1. 当前工程方向与发布边界

自 2026-08-11 起，Amadeus 的当前工程方向为 **暖白音乐资料库与黑胶播放器**：

- 大面积暖白背景，墨黑正文与唱片；
- 网易云红用于品牌强调、主操作、喜欢和当前状态；
- 灰蓝用于次级入口和辅助信息；
- 黑胶唱片与唱针是首页的标志性视觉；
- 界面保持清晰的侧栏、内容区和底部播放器，不采用实验室控制台、CRT 或作品主题皮肤。

源码自 2026-08-20 起以 `AGPL-3.0-only` 公开，公开署名为 `Amadeus1P048596`。项目所有者
明确授权当前 Logo 与派生图随源码仓库公开；该授权不覆盖归档 worldline 主题。当前按没有
Bilibili 或《命运石之门》官方授权处理，平台名称仅用于说明真实数据来源和跳转目标。

完整视觉 token、组件语义和页面规则见 `docs/visual-design-system.md`。

## 2. 当前工程唯一品牌 master

`assets/brand/amadeus-icon-master.png` 是当前工程唯一品牌 master，也是所有工程图标的唯一
派生源。它采用暖白底、墨黑几何 `A`、网易云红与灰蓝音频波形。项目所有者已确认当前
master 与派生图可以随 AGPL 源码仓库公开；这一确认不构成第三方商标或作品授权。

| 文件 | 当前状态 | 来源与用途 |
| --- | --- | --- |
| `assets/brand/amadeus-icon-master.png` | 公开品牌 master | 所有前端和桌面图标的唯一派生源，必须保留 |
| `app/src/assets/amadeus-icon.png` | 公开前端派生图 | 由当前 master 生成的 `128x128.png`，用于应用内品牌标志 |
| `app/src-tauri/icons/` | 公开桌面图标集 | 由当前 master 生成的 PNG、ICNS、ICO 和 Windows Square/Store 图标 |

不得从已经缩小的 PNG、ICNS、ICO 或截图反向生成其他尺寸，也不得把归档 master
重新作为工程输入。

桌面图标更新以临时目录为中间产物：

```bash
npx tauri icon assets/brand/amadeus-icon-master.png -o <temporary-directory>/icons
```

只从生成结果中同步桌面/通用 PNG、`icon.icns`、`icon.ico`、Windows
`Square*Logo.png` 和 `StoreLogo.png`；移动端图标不属于当前交付范围。前端品牌图必须
与同批生成的 `128x128.png` 完全一致。

## 3. 标志使用规则

- 暖白底是图标组成部分，不替换为煤黑、CRT 绿或透明仪器面板；
- 在应用侧栏使用当前派生图，保持完整图形，不叠加状态灯、刻度、扫描线或文字；
- 图标不得被拉伸、裁切、旋转或重新着色；
- 小尺寸优先保持几何 `A`、红色轨迹和灰蓝/红色波形的可辨识度；
- 菜单栏单色模板图标如后续单独设计，应独立验收，不直接把彩色 App icon 缩成模板图标。

## 4. 已归档方向

以下内容已经归档，不是当前品牌或视觉实现依据：

- `assets/brand/amadeus-icon-worldline-master.png`；
- Steins;Gate-inspired / Future Gadget Lab 深色实验室控制台方向；
- 世界线数值、Signal Rail、CRT 扫描线、磷光绿、仪表琥珀、锈色机箱和伪设备标签；
- 深色控制台版品牌、界面文案和组件规则。

归档备份位于：

`backups/visual/2026-08-11-steins-gate-theme/`

归档文件只用于私人的历史追溯，不进入公开源码、二进制、网站或商店物料，也不能覆盖当前
master、工程图标、截图或视觉文档。若未来希望重新评估该方向，应作为新的明确设计决策
处理，不能以“恢复旧文件”的方式直接进入产品。

## 5. 版权与平台品牌边界

### 5.1 作品元素

当前方向不使用《命运石之门》的截图、角色、官方 logo、标题字形、台词、配乐、装置、
世界线数值或 Future Gadget Lab 标识。归档深色方案的存在不构成继续使用这些元素的授权。

### 5.2 Bilibili 元素

- 当前没有 Bilibili 官方授权，产品始终以非官方客户端口径说明自身身份；
- 不把 Bilibili 小电视、官方粉色、字标或吉祥物作为 Amadeus 主品牌资产；
- B 站名称和必要平台标识只用于真实产品语义；
- 不制作看似 Bilibili 官方客户端或官方联名产品的商店素材。

## 6. 资产校验

每次从 master 派生图标时至少确认：

1. master 未被覆盖，且仍是唯一输入；
2. PNG 尺寸和格式符合文件名；
3. `icon.icns`、`icon.ico` 与 Tauri bundle 引用存在；
4. Windows Square/Store 图标来自同一批生成结果；
5. 前端品牌图与桌面 `128x128.png` 二进制一致；
6. 未把 Android 或 iOS 生成目录带入当前桌面资产集。
