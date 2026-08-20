# Amadeus 本地凭据安全存储调研

> 调研快照：2026-08-11
> 范围：B 站扫码登录后产生的 Cookie/会话材料，以及未来用户自行填写的 LLM API Key。只讨论本机保存，不讨论跨设备传输。
> 证据边界：本文只引用 Apple、Microsoft、Tauri、IOTA Stronghold 与 `keyring-rs` 上游的一手文档或仓库。版本号是调研日快照，不代表未来兼容承诺。

## 1. 结论

**MVP 推荐把操作系统安全存储作为信任根，并把凭据访问完全留在 Rust：**

- 在应用层保留单一 `CredentialVault` 端口；macOS 与 Windows 分别接原生安全存储。
- Rust 侧优先采用上游建议的 `keyring-core` + 明确的平台 store：macOS 使用 `apple-native-keyring-store`，Windows 使用 `windows-native-keyring-store`。`keyring` 的默认 `v1` API 可用于最小探针，但正式实现不应依赖它隐式选择 store。
- B 站网络适配器直接从 `CredentialVault` 取凭据并发请求。WebView 只能得到“已登录/已失效/需要重登”等窄化结果，不得得到 Cookie、API Key、Stronghold 密码或可逆的凭据 DTO。
- 凭据不得进入同步目录、普通配置、前端状态、`localStorage`、日志、崩溃报告、埋点或诊断包。安全存储不可用时失败关闭，不回退明文。
- **Tauri Stronghold 不作为 MVP 默认方案。** 它是仍在维护的官方跨平台加密库，但调用方仍必须解决 vault 密码从哪里来。硬编码或从公开设备信息推导密码不能形成有效的独立信任根；新增“用户每次输入主密码”又不在当前产品需求中。若把随机 Stronghold 密码存进 Keychain/Credential Manager，操作系统安全存储仍然是最终信任根，并额外增加一层实现与恢复复杂度。

Windows 还有一个必须先过探针的硬限制：`CRED_TYPE_GENERIC` 的 `CredentialBlob` 最大为 `5 * 512 = 2560` 字节。当前尚未冻结 B 站凭据序列化 schema 和最大长度，因此不能承诺把完整凭据包直接写成单个 Windows credential。MVP 可先完成 macOS Keychain；Windows 只有在真实凭据的**长度统计（只记录长度，不记录内容）**和 2559/2560/2561 字节边界探针通过后，才锁定直接保存方案。若超过限制，不建议静默截断或任意拆字段，应另行评审“系统 vault 只保存随机密钥、应用数据目录保存带版本且经认证加密的凭据 blob”的信封加密方案。

## 2. 已确认的项目边界

| 实现内容 | 依据来源 | 结论 |
| --- | --- | --- |
| B 站扫码登录，允许本机加密保存凭据 | 产品需求与决策记录 | 需要可持久恢复的本机安全存储 |
| 凭据不跨设备同步 | 产品需求与技术架构 | 每台设备单独登录；凭据不进入同步协议 |
| 敏感能力在 Rust Core | 技术架构 | UI 不持有完整 Cookie/API Key |
| macOS 优先，Windows 保留移植能力 | 产品需求 | 先验证 macOS；Windows 必须以真实 Windows 环境通过门禁 |
| 系统安全存储不可用时不得明文降级 | 技术架构 | 返回明确的安全存储错误并要求用户处理 |

本文没有新增“主密码”、凭据云同步、跨设备共享登录态或生物识别解锁需求。

## 3. 威胁边界

### 3.1 本方案要防什么

- 用户或同步软件直接浏览配置文件、同步目录、备份文件时看到明文凭据。
- 普通日志、崩溃上报、诊断导出或前端开发工具意外泄露凭据。
- 复制应用数据目录或离线读取磁盘时，仅凭应用文件恢复登录材料。
- WebView/XSS 只攻破前端展示层时，通过宽泛 IPC 直接读取完整凭据。
- 不同本机用户之间误共享 Amadeus 的登录材料。

### 3.2 本方案不承诺防什么

- Amadeus Rust 进程本身被注入、执行恶意代码或遭到内存读取。
- 已登录的操作系统账号、管理员/root 权限或操作系统安全边界已经失守。
- 凭据正在使用时的进程内存转储、键盘/屏幕窃取、扫码会话劫持。
- B 站服务端撤销、过期、风控或接口变化；这些必须按“登录失效后重新扫码”处理。
- 用户主动导出、抓包或把凭据交给第三方造成的泄露。

因此，“本机加密保存”只能证明静态数据和访问边界更安全，不能等同于防御已控制用户会话或应用进程的攻击者。

## 4. 方案对比

| 维度 | Tauri Stronghold | macOS Keychain / Windows Credential Manager |
| --- | --- | --- |
| 信任根 | 调用方提供的 vault 密码；插件把密码经 KDF 变成 32 字节 key | 当前操作系统用户、安全存储与应用身份/访问策略 |
| 跨平台一致性 | 官方插件声明支持 Windows、Linux、macOS、Android、iOS | 通过 Rust 端口统一语义，底层行为按平台分别实现和验证 |
| 静态存储 | IOTA Stronghold 加密 snapshot/vault 文件 | 系统原生安全存储 |
| 官方 API | `Stronghold.load(path, password)`、Store CRUD、`save()`；Rust Builder 可用 Argon2 | Apple `SecItemAdd`/查询/更新/删除；Windows `CredWriteW`/`CredReadW`/`CredDeleteW`；`keyring-core` 提供统一的二进制 secret CRUD |
| WebView 暴露面 | 官方 JS API 的 `load` 接收密码，Store `get` 会把字节返回 JS；只有 capability 获准后才能调用 | 可只在 Rust 中调用，前端完全不拿 secret |
| 容量边界 | 当前证据未发现等同 Windows 2560 字节的公开固定限制，仍需探针 | Windows generic credential 明确上限 2560 字节；Apple 文档定位为保存小块敏感数据，本文不臆造数值上限 |
| 用户体验 | 必须决定密码来源、解锁、遗忘和恢复；当前产品未要求主密码 | 跟随本机用户安全存储；可能受签名、沙箱、锁定状态和系统提示影响 |
| 备份/迁移 | snapshot 可以复制，但没有密码无法解锁；密码与 snapshot 一起存放会削弱意义 | 当前设计不迁移凭据，每台设备重新扫码 |
| 主要风险 | 密码生命周期未解决；默认 capability 包含读取 store；引入额外 vault 文件与损坏恢复 | 平台差异显著；Windows 容量限制；macOS 签名/沙箱/访问策略需要发行态验证 |
| MVP 判断 | 备选，不默认采用 | **推荐** |

## 5. API 与维护状态证据

### 5.1 Tauri Stronghold

- Tauri 官方插件文档将其定义为基于 IOTA Stronghold 的 secrets/keys 存储，支持 Windows、Linux、macOS、Android、iOS，并要求 Rust 1.77.2 以上：[Tauri Stronghold guide](https://v2.tauri.app/plugin/stronghold/)。
- 调研日 `v2` 上游 `Cargo.toml` 为 `tauri-plugin-stronghold 2.3.1`，依赖 `iota_stronghold = "2"`，并包含 `zeroize` 与可选 Argon2 KDF：[Tauri plugin Cargo.toml](https://raw.githubusercontent.com/tauri-apps/plugins-workspace/v2/plugins/stronghold/Cargo.toml)。插件位于 Tauri 官方统一维护仓库：[plugins-workspace / stronghold](https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/stronghold)。
- 初始化函数必须把密码导出成正好 32 字节；官方 `with_argon2` 示例把 salt 放在应用本地数据目录：[Tauri Stronghold setup](https://v2.tauri.app/plugin/stronghold/#initialize-with-argon2-password-hash-function)。这解决 KDF，不解决原始密码的来源与恢复。
- 官方 JS 示例由 guest 调用 `Stronghold.load(vaultPath, vaultPassword)`，并可通过 Store 读取字节；Rust 源码中的 `initialize` command 也接收 `password: String` 后才清零：[JavaScript API](https://v2.tauri.app/reference/javascript/stronghold/)、[plugin source](https://raw.githubusercontent.com/tauri-apps/plugins-workspace/v2/plugins/stronghold/src/lib.rs)。因此直接照搬 guest API 会让密码和凭据跨过 WebView/IPC 边界。
- Tauri 默认阻止未授权插件命令，但一旦授予 `stronghold:default`，默认集合包含 initialize、get store record、save store record 等操作：[Stronghold permissions](https://v2.tauri.app/plugin/stronghold/#permissions)、[default permission source](https://raw.githubusercontent.com/tauri-apps/plugins-workspace/v2/plugins/stronghold/permissions/default.toml)。若未来采用，必须为专用窗口和命令重新收紧 capability，不能给主 WebView 通用读权限。
- 官方指南仍列出一个开发构建阶段的上游 `scrypt` 性能 workaround，需要在探针中记录对构建与启动耗时的影响：[Stronghold setup](https://v2.tauri.app/plugin/stronghold/#setup)。
- IOTA 上游将 Stronghold 描述为 Rust 的敏感数据安全软件存储，并使用加密 snapshot：[iotaledger/stronghold.rs](https://github.com/iotaledger/stronghold.rs)。该描述不能替代 Amadeus 对密码来源、IPC 和恢复路径的验证。

### 5.2 macOS Keychain

- Apple 将 Keychain Services 定位为在加密数据库中安全保存小块敏感数据：[Keychain Services](https://developer.apple.com/documentation/security/keychain-services)、[Adding a password to the keychain](https://developer.apple.com/documentation/security/adding-a-password-to-the-keychain)。
- 原生接口以 Keychain item 的增查改删为核心；创建、更新和删除分别参考 [SecItemAdd](https://developer.apple.com/documentation/security/secitemadd(_:_:)) 与 [Updating and deleting keychain items](https://developer.apple.com/documentation/security/updating-and-deleting-keychain-items)。同步调用可能阻塞，正式实现应放在 Rust 的阻塞任务边界，不能卡 UI 主线程。
- 当前 `apple-native-keyring-store 1.0.2` 同时提供 legacy Keychain 与 Protected Data 两个 store。legacy 默认使用用户 login Keychain；Protected Data 在 macOS 10.15+ 可用于沙箱应用，完整能力依赖 provisioning profile：[Apple native store overview](https://docs.rs/apple-native-keyring-store/latest/apple_native_keyring_store/)、[legacy Keychain module](https://docs.rs/apple-native-keyring-store/latest/apple_native_keyring_store/keychain/)、[Protected Data module](https://docs.rs/apple-native-keyring-store/latest/apple_native_keyring_store/protected/)。
- `keyring` 默认 `v1` feature 当前启用的是 Apple `keychain` store，而不是 `protected` store：[keyring Cargo.toml](https://raw.githubusercontent.com/open-source-cooperative/keyring-rs/main/Cargo.toml)。因此发行方式、App Sandbox、签名和 provisioning profile 未冻结前，不能把开发环境读写成功视为发行态验证。
- Protected Data 后端支持本机 store 与显式开启的 iCloud-synchronized store。Amadeus 当前要求凭据只留本机，**不得启用 `cloud-sync`**。
- service/account 等标识会出现在 Keychain 的可见属性或管理 UI 中，只能放非敏感命名；Cookie、UID、token、二维码材料均只能放 secret value。

### 5.3 Windows Credential Manager

- `CRED_TYPE_GENERIC` 是由应用定义内容的安全 generic credential；`TargetName + Type` 唯一标识条目，TargetName 不可原地更名：[CREDENTIALW](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw)。
- `CredentialBlob` 的硬上限为 `CRED_MAX_CREDENTIAL_BLOB_SIZE (5*512)`，即 2560 字节；超过时不能写入，不能通过“跨平台封装”绕开。
- `CredWriteW` 在目标不存在时创建、存在时替换；`CredReadW` 读取后要求 `CredFree`；`CredDeleteW` 删除：[CredWriteW](https://learn.microsoft.com/en-us/windows/win32/api/wincred/nf-wincred-credwritew)、[CredReadW](https://learn.microsoft.com/en-us/windows/win32/api/wincred/nf-wincred-credreadw)、[CredDeleteW](https://learn.microsoft.com/en-us/windows/win32/api/wincred/nf-wincred-creddeletew)。这些调用依赖当前用户的有效 logon session，网络登录会话可能没有 credential set。
- Windows 原生 API提供 Session、Local Machine、Enterprise 三种 persistence；当前需求不允许凭据跨设备同步，因此目标语义应为 **Local Machine**，而不是可漫游的 Enterprise。当前 `windows-native-keyring-store 1.1.0` 默认却是 Enterprise，正式适配必须显式传 `Local` 并验证结果：[Windows native keyring store](https://docs.rs/windows-native-keyring-store/latest/windows_native_keyring_store/)、[Windows persistence definitions](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw#members)。
- 该 Rust 后端还明确警告：同一 entry 跨线程操作的完成顺序不可靠。`CredentialVault` 应把同一条目的写入、读取、轮换和删除串行化，不能依赖调用发起顺序。

### 5.4 Rust 可移植封装

- `keyring-rs` 上游当前由 Open Source Cooperative 维护；调研日 `keyring 4.1.6`，`keyring-core 1.0.0`，依赖 Apple/Windows 独立 store。上游说明默认 `v1` 提供 macOS、Windows、\*nix 相同的字符串/二进制 secret 增查删 API：[upstream README](https://github.com/open-source-cooperative/keyring-rs)、[keyring docs](https://docs.rs/keyring/latest/keyring/)、[Cargo.toml](https://raw.githubusercontent.com/open-source-cooperative/keyring-rs/main/Cargo.toml)。
- 调研日 `keyring 4.1.6` 的 MSRV 是 Rust 1.88.0；采用前必须在 Amadeus 固定工具链上做编译探针，不能只根据 Tauri Stronghold 的 1.77.2 下限判断兼容。
- 上游明确建议：需要控制每个平台具体 store 的应用应依赖 `keyring-core` 与指定 store，而不是依赖 `keyring` 的 `cli` 聚合模式。Amadeus 正好需要显式决定 macOS legacy/protected 和 Windows Local persistence，因此正式实现采用指定 store 更符合边界。
- 可移植语义应只暴露 `set_secret`、`get_secret`、`delete_credential` 和可用性状态，不把平台枚举、Keychain 查询字典或 Win32 结构泄漏到应用层：[keyring v1 Entry API](https://docs.rs/keyring/latest/keyring/v1/struct.Entry.html)、[keyring-core Entry API](https://docs.rs/keyring-core/latest/keyring_core/struct.Entry.html)。

## 6. 推荐的最小边界

```text
React/WebView
  └─ auth_start_qr / auth_poll_status / auth_logout / auth_status
       └─ Rust AuthApplicationService
            ├─ BilibiliGateway（在 Rust 内组装鉴权请求）
            └─ CredentialVault
                 ├─ macOS: Keychain/Protected Data adapter
                 └─ Windows: Credential Manager adapter
```

约束如下：

1. `CredentialVault` 接收和返回 Rust 内部的敏感字节容器；序列化后的凭据 schema 必须带版本，但具体字段尚未冻结。
2. 前端 command 不提供 `credential_get`、`cookie_get`、`vault_export` 等通用能力；登录状态 DTO 不包含 secret。
3. service/account/target 由最终应用标识派生，值必须稳定且不包含 UID、Cookie 或 token；正式常量待 bundle identifier/package identity 冻结后确定。
4. 更新同一 credential 时在 Rust 服务中串行化。成功写入并回读校验后才切换内存会话；失败保留旧有效值并返回错误。
5. 注销显式删除凭据并清空内存会话；应用卸载是否自动删除不作承诺，必须单独验证卸载/重装行为。
6. 读取到无法解析、版本不支持或完整性不成立的数据时失败关闭并要求重新扫码，不尝试猜测字段或降级明文。

## 7. 最小技术探针

探针只使用带唯一 marker 的随机合成 secret；真实 B 站凭据仅允许统计序列化后的字节长度，不能打印内容。

### 7.1 共用探针

1. **Rust-only CRUD**：set/get/update/delete、应用重启后恢复、注销后读取为不存在；前端只接收布尔状态和稳定错误类别。
2. **泄漏扫描**：在前端 bundle、IPC trace、应用/同步目录、普通配置、日志、崩溃样本和诊断导出中搜索 marker，结果必须为零。
3. **错误边界**：安全存储不可用、条目不存在、权限拒绝、数据损坏和版本不支持均失败关闭，不创建明文回退文件。
4. **写入串行化**：并发更新/读取/删除同一 entry，结果符合服务层顺序；特别覆盖 Windows 后端已公开的跨线程顺序警告。
5. **身份隔离**：不同操作系统用户无法读取；更换应用标识/签名身份的负向结果被明确处理。
6. **轮换与退出**：模拟写入中断、重启和注销，证明不会返回半写入数据；内存中的临时字节尽快清零。清零只能缩短暴露窗口，不能宣称彻底消除进程内复制。

### 7.2 macOS 门禁

- 分别用开发构建与签名发行候选执行 CRUD、重启、升级覆盖安装、系统注销/登录。
- 根据最终发行方式验证 legacy Keychain 或 Protected Data；若选择 Protected Data，覆盖 provisioning profile、App Sandbox、应用锁定/解锁状态及可能出现的系统授权提示。
- 验证 service/account 可在 Keychain 管理 UI 中识别但不含秘密。
- 若改变 bundle identifier、签名团队或 access group，执行负向测试并记录是否需要重新扫码。
- 不启用、也不误触发 iCloud credential sync。

### 7.3 Windows 门禁

- 必须在真实 Windows 设备或受支持的 Windows VM 执行；CI 编译通过不等于 Credential Manager 行为通过。当前没有 Windows 真机证据时继续标为实验性。
- 对合成 secret 执行 2559、2560、2561 字节写入边界；2561 必须返回可识别错误，不能截断。
- 只记录多组代表性 B 站凭据序列化后的长度，评估是否能在 2560 字节内保留升级余量；余量阈值尚待确定。
- 显式验证 `Local` persistence：重启和注销/登录后同一用户可读，另一用户不可读，不向其他电脑漫游。
- 覆盖 Credential Manager 忙、无 credential set/logon session、更新、删除、卸载/重装和 target identity 变化。

### 7.4 Stronghold 对照探针

Stronghold 只作为对照，不因此进入 MVP：

- 使用每次安装独立 salt 的 Argon2 KDF；create/save/destroy/reload、正确/错误密码、snapshot 截断/损坏、复制 snapshot 到另一设备分别验证。
- 证明密码不在源码、JS bundle、`localStorage`、日志和同步目录中；如果通过 JS API 使用，还必须证明 capability 没有给普通主窗口读取 store 的权限。
- 测量首次 KDF、打开 vault、保存和开发构建耗时，并记录官方 `scrypt` workaround 是否仍需要。
- 只有产品确认主密码 UX，或另有可靠的原生根密钥保存方案时，才讨论替换默认推荐。

## 8. 通过标准

- 合成 secret 只能通过 Rust `CredentialVault` 在符合平台访问条件时取回。
- WebView、同步目录、普通配置、日志、崩溃样本和诊断包中找不到 marker。
- 注销后凭据不可读；损坏、超版本和权限错误均失败关闭。
- macOS 开发态与目标签名发行态均通过；不能用未签名开发态替代发行验证。
- Windows 2560 字节边界、Local persistence 和真实 Windows 用户隔离通过；未执行前仍是实验性 Windows 能力。
- 若完整凭据不能安全落入 Windows 单条 credential，必须先完成信封加密独立设计与安全评审，不能带着截断、拆分不一致或明文方案进入 MVP。

## 9. 问题卡片

### 问题 #1

**模块：** B 站凭据 schema
**缺失信息：** 登录成功后必须长期保存的字段集合、序列化格式、版本迁移和最大字节数尚未冻结。
**已检索内容：** 只确认允许本机加密保存 Cookie 或其他登录凭据；Windows 单条 generic credential 上限为 2560 字节。
**需要确认：** 完成扫码接口探针后冻结最小凭据 DTO，并只记录多组真实样本的序列化长度。
**影响范围：** Windows 是否可直接保存、凭据迁移、重新登录策略。

### 问题 #2

**模块：** macOS 发行身份与 store
**缺失信息：** 最终是否启用 App Sandbox、是否进入 Mac App Store、bundle identifier、签名团队和 provisioning profile 尚未冻结。
**已检索内容：** Apple 原生后端的 legacy Keychain 与 Protected Data 对签名/沙箱要求不同；`keyring v1` 默认选 legacy Keychain。
**需要确认：** 发行方案冻结后选择 store，并在同身份发行候选上验证。
**影响范围：** 凭据可访问性、系统提示、升级与重装后的登录恢复。

### 问题 #3

**模块：** Windows 超限兜底
**缺失信息：** 若凭据超过 2560 字节，信封加密所用算法、crate、文件格式、nonce/key 轮换与原子恢复协议尚未设计。
**已检索内容：** 原生 Credential Manager 上限明确；Stronghold 可作为加密文件候选，但仍需要密码来源且会扩大实现范围。
**需要确认：** 只有 Windows 容量探针失败时启动独立安全设计，不在本次调研中猜测算法和字段拆分。
**影响范围：** Windows 登录持久化、升级迁移、损坏恢复。

### 问题 #4

**模块：** 凭据生命周期
**缺失信息：** 覆盖安装、卸载/重装、切换 B 站账号和系统迁移时是否保留或清除凭据的产品规则尚未确认。
**已检索内容：** 当前只确认登录失效提示重登；操作系统 store 不应被假定随卸载自动清理。
**需要确认：** 技术探针给出各平台事实后，再确认产品期望；注销必须显式清除不受此问题影响。
**影响范围：** 注销、账号切换、卸载/重装体验与隐私说明。
