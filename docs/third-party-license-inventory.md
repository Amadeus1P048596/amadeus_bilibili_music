# 第三方依赖许可证事实清单

> 本文由 `scripts/generate-third-party-license-inventory.mjs` 确定性生成。
> 它只记录锁文件和本机离线 `cargo metadata` 可见的事实，不是法律意见，不代表完整合规，
> 也不建立许可证 allow/deny 策略。Amadeus 自身许可证被有意排除，仍需由项目所有者决定。

## 输入与边界

从工程根目录运行 `node scripts/generate-third-party-license-inventory.mjs` 重新生成本文。生成器只执行离线元数据读取，不下载依赖。

- `app/package-lock.json` SHA-256：`27e72d11491339954d3de2c0f42d4419cc371eaeca531f65e024072087d2c98b`。
- `app/src-tauri/Cargo.lock` SHA-256：`839238aa34865cb0c0d5513aecc364b24041500923a5bf384aa4507a0b372c19`。
- Node 表逐条覆盖 `package-lock.json.packages` 中除根项目 `""` 外的锁定条目；同名同版本的嵌套安装仍分别保留。
- Rust 表以 Cargo.lock 为全集，再用成功的、带目标过滤的 `cargo metadata --offline --locked` 补充许可证事实。
- `license_file` 只记录锁文件或 Cargo metadata 明确给出的值；空值不等同于没有许可证。
- Cargo metadata 失败的目标不会被推断为已覆盖；对应锁定包仍保留，并将未知字段显式留空。

## 覆盖摘要

| 生态 | 锁定条目 | license 未知 | license_file 未提供 | source 未知 | 仅锁文件、未被成功 metadata 目标解析 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Node | 244 | 0 | 244 | 0 | 不适用 |
| Rust | 541 | 81 | 541 | 0 | 81 |

### Cargo metadata 目标状态

| 目标 | 状态 | 已解析第三方包数 | 诊断 |
| --- | --- | ---: | --- |
| aarch64-apple-darwin | 可用 | 334 | — |
| x86_64-apple-darwin | 可用 | 335 | — |
| x86_64-pc-windows-msvc | 可用 | 325 | — |
| x86_64-unknown-linux-gnu | 可用 | 391 | — |

目标状态只说明当前机器能否离线取得元数据。尤其是 Windows 或 Linux 目标不可用时，
不得用 macOS 元数据替代其平台专属依赖的许可证事实。

## 未知项摘要

- Node license 未知（0）：无。
- Node source 未知（0）：无。
- Node license_file 未由锁文件提供：244/244。
- Rust license 未知（81）：`android_system_properties@0.1.6`、`bumpalo@3.20.3`、`bytemuck@1.25.2`、`cesu8@1.1.0`、`combine@4.6.7`、`hermit-abi@0.5.2`、`iana-time-zone-haiku@0.1.2`、`jiff-static@0.2.35`、`jni-sys-macros@0.4.1`、`jni-sys@0.3.1`、`jni-sys@0.4.1`、`jni@0.21.1`、`js-sys@0.3.104`、`kqueue-sys@1.1.2`、`kqueue@1.2.1`、`libredox@0.1.19`、`ndk-sys@0.6.0+11769913`、`ndk@0.9.0`、`num_enum@0.7.6`、`num_enum_derive@0.7.6`、`objc2-cloud-kit@0.3.2`、`objc2-core-data@0.3.2`、`objc2-core-image@0.3.2`、`objc2-core-location@0.3.2`、`objc2-core-text@0.3.2`、`objc2-quartz-core@0.3.2`、`objc2-ui-kit@0.3.2`、`objc2-user-notifications@0.3.2`、`portable-atomic-util@0.2.7`、`portable-atomic@1.15.0`、`r-efi@5.3.0`、`r-efi@6.0.0`、`redox_syscall@0.5.18`、`redox_users@0.5.2`、`reqwest@0.13.4`、`rustversion@1.0.23`、`tao-macros@0.1.4`、`uds_windows@1.2.1`、`wasi@0.11.1+wasi-snapshot-preview1`、`wasip2@1.0.4+wasi-0.2.12`、`wasm-bindgen-futures@0.4.77`、`wasm-bindgen-macro-support@0.2.127`、`wasm-bindgen-macro@0.2.127`、`wasm-bindgen-shared@0.2.127`、`wasm-bindgen@0.2.127`、`wasm-streams@0.4.2`、`wasm-streams@0.5.0`、`web-sys@0.3.104`、`web-time@1.1.0`、`winapi-i686-pc-windows-gnu@0.4.0`、`winapi-x86_64-pc-windows-gnu@0.4.0`、`winapi@0.3.9`、`windows-core@0.62.2`、`windows-result@0.4.1`、`windows-strings@0.5.1`、`windows-sys@0.45.0`、`windows-sys@0.52.0`、`windows-targets@0.42.2`、`windows@0.44.0`、`windows_aarch64_gnullvm@0.42.2`、`windows_aarch64_gnullvm@0.52.6`、`windows_aarch64_gnullvm@0.53.1`、`windows_aarch64_msvc@0.42.2`、`windows_aarch64_msvc@0.52.6`、`windows_aarch64_msvc@0.53.1`、`windows_i686_gnu@0.42.2`、`windows_i686_gnu@0.52.6`、`windows_i686_gnu@0.53.1`、`windows_i686_gnullvm@0.52.6`、`windows_i686_gnullvm@0.53.1`、`windows_i686_msvc@0.42.2`、`windows_i686_msvc@0.52.6`、`windows_i686_msvc@0.53.1`、`windows_x86_64_gnu@0.42.2`、`windows_x86_64_gnu@0.52.6`、`windows_x86_64_gnu@0.53.1`、`windows_x86_64_gnullvm@0.42.2`、`windows_x86_64_gnullvm@0.52.6`、`windows_x86_64_gnullvm@0.53.1`、`windows_x86_64_msvc@0.42.2`、`wit-bindgen@0.57.1`
- Rust source 未知（0）：无。
- Rust license_file 未由成功的 Cargo metadata 提供：541/541。
- Rust 仅见于 Cargo.lock、未被成功 metadata 目标解析：81/541。

## Node 锁定包

| 名称 | 版本 | license | license_file | source | package-lock 路径 |
| --- | --- | --- | --- | --- | --- |
| @asamuzakjp/css-color | 6.0.7 | MIT | — | https://registry.npmjs.org/@asamuzakjp/css-color/-/css-color-6.0.7.tgz | node_modules/@asamuzakjp/css-color |
| @asamuzakjp/dom-selector | 8.3.2 | MIT | — | https://registry.npmjs.org/@asamuzakjp/dom-selector/-/dom-selector-8.3.2.tgz | node_modules/@asamuzakjp/dom-selector |
| @babel/code-frame | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/code-frame/-/code-frame-7.29.7.tgz | node_modules/@babel/code-frame |
| @babel/compat-data | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/compat-data/-/compat-data-7.29.7.tgz | node_modules/@babel/compat-data |
| @babel/core | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/core/-/core-7.29.7.tgz | node_modules/@babel/core |
| @babel/generator | 7.29.8 | MIT | — | https://registry.npmjs.org/@babel/generator/-/generator-7.29.8.tgz | node_modules/@babel/generator |
| @babel/helper-compilation-targets | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-compilation-targets/-/helper-compilation-targets-7.29.7.tgz | node_modules/@babel/helper-compilation-targets |
| @babel/helper-globals | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-globals/-/helper-globals-7.29.7.tgz | node_modules/@babel/helper-globals |
| @babel/helper-module-imports | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-module-imports/-/helper-module-imports-7.29.7.tgz | node_modules/@babel/helper-module-imports |
| @babel/helper-module-transforms | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-module-transforms/-/helper-module-transforms-7.29.7.tgz | node_modules/@babel/helper-module-transforms |
| @babel/helper-plugin-utils | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-plugin-utils/-/helper-plugin-utils-7.29.7.tgz | node_modules/@babel/helper-plugin-utils |
| @babel/helper-string-parser | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-string-parser/-/helper-string-parser-7.29.7.tgz | node_modules/@babel/helper-string-parser |
| @babel/helper-validator-identifier | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-validator-identifier/-/helper-validator-identifier-7.29.7.tgz | node_modules/@babel/helper-validator-identifier |
| @babel/helper-validator-option | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helper-validator-option/-/helper-validator-option-7.29.7.tgz | node_modules/@babel/helper-validator-option |
| @babel/helpers | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/helpers/-/helpers-7.29.7.tgz | node_modules/@babel/helpers |
| @babel/parser | 7.29.8 | MIT | — | https://registry.npmjs.org/@babel/parser/-/parser-7.29.8.tgz | node_modules/@babel/parser |
| @babel/plugin-transform-react-jsx-self | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/plugin-transform-react-jsx-self/-/plugin-transform-react-jsx-self-7.29.7.tgz | node_modules/@babel/plugin-transform-react-jsx-self |
| @babel/plugin-transform-react-jsx-source | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/plugin-transform-react-jsx-source/-/plugin-transform-react-jsx-source-7.29.7.tgz | node_modules/@babel/plugin-transform-react-jsx-source |
| @babel/runtime | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/runtime/-/runtime-7.29.7.tgz | node_modules/@babel/runtime |
| @babel/template | 7.29.7 | MIT | — | https://registry.npmjs.org/@babel/template/-/template-7.29.7.tgz | node_modules/@babel/template |
| @babel/traverse | 7.29.8 | MIT | — | https://registry.npmjs.org/@babel/traverse/-/traverse-7.29.8.tgz | node_modules/@babel/traverse |
| @babel/types | 7.29.8 | MIT | — | https://registry.npmjs.org/@babel/types/-/types-7.29.8.tgz | node_modules/@babel/types |
| @bramus/specificity | 2.4.2 | MIT | — | https://registry.npmjs.org/@bramus/specificity/-/specificity-2.4.2.tgz | node_modules/@bramus/specificity |
| @csstools/color-helpers | 6.1.0 | MIT-0 | — | https://registry.npmjs.org/@csstools/color-helpers/-/color-helpers-6.1.0.tgz | node_modules/@csstools/color-helpers |
| @csstools/css-calc | 3.3.0 | MIT | — | https://registry.npmjs.org/@csstools/css-calc/-/css-calc-3.3.0.tgz | node_modules/@csstools/css-calc |
| @csstools/css-color-parser | 4.1.10 | MIT | — | https://registry.npmjs.org/@csstools/css-color-parser/-/css-color-parser-4.1.10.tgz | node_modules/@csstools/css-color-parser |
| @csstools/css-parser-algorithms | 4.0.0 | MIT | — | https://registry.npmjs.org/@csstools/css-parser-algorithms/-/css-parser-algorithms-4.0.0.tgz | node_modules/@csstools/css-parser-algorithms |
| @csstools/css-syntax-patches-for-csstree | 1.1.7 | MIT-0 | — | https://registry.npmjs.org/@csstools/css-syntax-patches-for-csstree/-/css-syntax-patches-for-csstree-1.1.7.tgz | node_modules/@csstools/css-syntax-patches-for-csstree |
| @csstools/css-tokenizer | 4.0.0 | MIT | — | https://registry.npmjs.org/@csstools/css-tokenizer/-/css-tokenizer-4.0.0.tgz | node_modules/@csstools/css-tokenizer |
| @esbuild/aix-ppc64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/aix-ppc64/-/aix-ppc64-0.28.2.tgz | node_modules/@esbuild/aix-ppc64 |
| @esbuild/android-arm | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/android-arm/-/android-arm-0.28.2.tgz | node_modules/@esbuild/android-arm |
| @esbuild/android-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/android-arm64/-/android-arm64-0.28.2.tgz | node_modules/@esbuild/android-arm64 |
| @esbuild/android-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/android-x64/-/android-x64-0.28.2.tgz | node_modules/@esbuild/android-x64 |
| @esbuild/darwin-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/darwin-arm64/-/darwin-arm64-0.28.2.tgz | node_modules/@esbuild/darwin-arm64 |
| @esbuild/darwin-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/darwin-x64/-/darwin-x64-0.28.2.tgz | node_modules/@esbuild/darwin-x64 |
| @esbuild/freebsd-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/freebsd-arm64/-/freebsd-arm64-0.28.2.tgz | node_modules/@esbuild/freebsd-arm64 |
| @esbuild/freebsd-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/freebsd-x64/-/freebsd-x64-0.28.2.tgz | node_modules/@esbuild/freebsd-x64 |
| @esbuild/linux-arm | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-arm/-/linux-arm-0.28.2.tgz | node_modules/@esbuild/linux-arm |
| @esbuild/linux-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-arm64/-/linux-arm64-0.28.2.tgz | node_modules/@esbuild/linux-arm64 |
| @esbuild/linux-ia32 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-ia32/-/linux-ia32-0.28.2.tgz | node_modules/@esbuild/linux-ia32 |
| @esbuild/linux-loong64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-loong64/-/linux-loong64-0.28.2.tgz | node_modules/@esbuild/linux-loong64 |
| @esbuild/linux-mips64el | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-mips64el/-/linux-mips64el-0.28.2.tgz | node_modules/@esbuild/linux-mips64el |
| @esbuild/linux-ppc64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-ppc64/-/linux-ppc64-0.28.2.tgz | node_modules/@esbuild/linux-ppc64 |
| @esbuild/linux-riscv64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-riscv64/-/linux-riscv64-0.28.2.tgz | node_modules/@esbuild/linux-riscv64 |
| @esbuild/linux-s390x | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-s390x/-/linux-s390x-0.28.2.tgz | node_modules/@esbuild/linux-s390x |
| @esbuild/linux-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/linux-x64/-/linux-x64-0.28.2.tgz | node_modules/@esbuild/linux-x64 |
| @esbuild/netbsd-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/netbsd-arm64/-/netbsd-arm64-0.28.2.tgz | node_modules/@esbuild/netbsd-arm64 |
| @esbuild/netbsd-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/netbsd-x64/-/netbsd-x64-0.28.2.tgz | node_modules/@esbuild/netbsd-x64 |
| @esbuild/openbsd-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/openbsd-arm64/-/openbsd-arm64-0.28.2.tgz | node_modules/@esbuild/openbsd-arm64 |
| @esbuild/openbsd-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/openbsd-x64/-/openbsd-x64-0.28.2.tgz | node_modules/@esbuild/openbsd-x64 |
| @esbuild/openharmony-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/openharmony-arm64/-/openharmony-arm64-0.28.2.tgz | node_modules/@esbuild/openharmony-arm64 |
| @esbuild/sunos-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/sunos-x64/-/sunos-x64-0.28.2.tgz | node_modules/@esbuild/sunos-x64 |
| @esbuild/win32-arm64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/win32-arm64/-/win32-arm64-0.28.2.tgz | node_modules/@esbuild/win32-arm64 |
| @esbuild/win32-ia32 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/win32-ia32/-/win32-ia32-0.28.2.tgz | node_modules/@esbuild/win32-ia32 |
| @esbuild/win32-x64 | 0.28.2 | MIT | — | https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz | node_modules/@esbuild/win32-x64 |
| @exodus/bytes | 1.15.1 | MIT | — | https://registry.npmjs.org/@exodus/bytes/-/bytes-1.15.1.tgz | node_modules/@exodus/bytes |
| @jridgewell/gen-mapping | 0.3.13 | MIT | — | https://registry.npmjs.org/@jridgewell/gen-mapping/-/gen-mapping-0.3.13.tgz | node_modules/@jridgewell/gen-mapping |
| @jridgewell/remapping | 2.3.5 | MIT | — | https://registry.npmjs.org/@jridgewell/remapping/-/remapping-2.3.5.tgz | node_modules/@jridgewell/remapping |
| @jridgewell/resolve-uri | 3.1.2 | MIT | — | https://registry.npmjs.org/@jridgewell/resolve-uri/-/resolve-uri-3.1.2.tgz | node_modules/@jridgewell/resolve-uri |
| @jridgewell/sourcemap-codec | 1.5.5 | MIT | — | https://registry.npmjs.org/@jridgewell/sourcemap-codec/-/sourcemap-codec-1.5.5.tgz | node_modules/@jridgewell/sourcemap-codec |
| @jridgewell/trace-mapping | 0.3.31 | MIT | — | https://registry.npmjs.org/@jridgewell/trace-mapping/-/trace-mapping-0.3.31.tgz | node_modules/@jridgewell/trace-mapping |
| @napi-rs/lzma-linux-x64-gnu | 1.5.1 | MIT | — | https://registry.npmjs.org/@napi-rs/lzma-linux-x64-gnu/-/lzma-linux-x64-gnu-1.5.1.tgz | node_modules/@napi-rs/lzma-linux-x64-gnu |
| @rolldown/pluginutils | 1.0.0-beta.27 | MIT | — | https://registry.npmjs.org/@rolldown/pluginutils/-/pluginutils-1.0.0-beta.27.tgz | node_modules/@rolldown/pluginutils |
| @rollup/rollup-android-arm-eabi | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-android-arm-eabi/-/rollup-android-arm-eabi-4.62.4.tgz | node_modules/@rollup/rollup-android-arm-eabi |
| @rollup/rollup-android-arm64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-android-arm64/-/rollup-android-arm64-4.62.4.tgz | node_modules/@rollup/rollup-android-arm64 |
| @rollup/rollup-darwin-arm64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-darwin-arm64/-/rollup-darwin-arm64-4.62.4.tgz | node_modules/@rollup/rollup-darwin-arm64 |
| @rollup/rollup-darwin-x64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-darwin-x64/-/rollup-darwin-x64-4.62.4.tgz | node_modules/@rollup/rollup-darwin-x64 |
| @rollup/rollup-freebsd-arm64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-freebsd-arm64/-/rollup-freebsd-arm64-4.62.4.tgz | node_modules/@rollup/rollup-freebsd-arm64 |
| @rollup/rollup-freebsd-x64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-freebsd-x64/-/rollup-freebsd-x64-4.62.4.tgz | node_modules/@rollup/rollup-freebsd-x64 |
| @rollup/rollup-linux-arm-gnueabihf | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-arm-gnueabihf/-/rollup-linux-arm-gnueabihf-4.62.4.tgz | node_modules/@rollup/rollup-linux-arm-gnueabihf |
| @rollup/rollup-linux-arm-musleabihf | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-arm-musleabihf/-/rollup-linux-arm-musleabihf-4.62.4.tgz | node_modules/@rollup/rollup-linux-arm-musleabihf |
| @rollup/rollup-linux-arm64-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-arm64-gnu/-/rollup-linux-arm64-gnu-4.62.4.tgz | node_modules/@rollup/rollup-linux-arm64-gnu |
| @rollup/rollup-linux-arm64-musl | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-arm64-musl/-/rollup-linux-arm64-musl-4.62.4.tgz | node_modules/@rollup/rollup-linux-arm64-musl |
| @rollup/rollup-linux-loong64-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-loong64-gnu/-/rollup-linux-loong64-gnu-4.62.4.tgz | node_modules/@rollup/rollup-linux-loong64-gnu |
| @rollup/rollup-linux-loong64-musl | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-loong64-musl/-/rollup-linux-loong64-musl-4.62.4.tgz | node_modules/@rollup/rollup-linux-loong64-musl |
| @rollup/rollup-linux-ppc64-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-ppc64-gnu/-/rollup-linux-ppc64-gnu-4.62.4.tgz | node_modules/@rollup/rollup-linux-ppc64-gnu |
| @rollup/rollup-linux-ppc64-musl | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-ppc64-musl/-/rollup-linux-ppc64-musl-4.62.4.tgz | node_modules/@rollup/rollup-linux-ppc64-musl |
| @rollup/rollup-linux-riscv64-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-riscv64-gnu/-/rollup-linux-riscv64-gnu-4.62.4.tgz | node_modules/@rollup/rollup-linux-riscv64-gnu |
| @rollup/rollup-linux-riscv64-musl | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-riscv64-musl/-/rollup-linux-riscv64-musl-4.62.4.tgz | node_modules/@rollup/rollup-linux-riscv64-musl |
| @rollup/rollup-linux-s390x-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-s390x-gnu/-/rollup-linux-s390x-gnu-4.62.4.tgz | node_modules/@rollup/rollup-linux-s390x-gnu |
| @rollup/rollup-linux-x64-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-x64-gnu/-/rollup-linux-x64-gnu-4.62.4.tgz | node_modules/@rollup/rollup-linux-x64-gnu |
| @rollup/rollup-linux-x64-musl | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-linux-x64-musl/-/rollup-linux-x64-musl-4.62.4.tgz | node_modules/@rollup/rollup-linux-x64-musl |
| @rollup/rollup-openbsd-x64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-openbsd-x64/-/rollup-openbsd-x64-4.62.4.tgz | node_modules/@rollup/rollup-openbsd-x64 |
| @rollup/rollup-openharmony-arm64 | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-openharmony-arm64/-/rollup-openharmony-arm64-4.62.4.tgz | node_modules/@rollup/rollup-openharmony-arm64 |
| @rollup/rollup-win32-arm64-msvc | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-win32-arm64-msvc/-/rollup-win32-arm64-msvc-4.62.4.tgz | node_modules/@rollup/rollup-win32-arm64-msvc |
| @rollup/rollup-win32-ia32-msvc | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-win32-ia32-msvc/-/rollup-win32-ia32-msvc-4.62.4.tgz | node_modules/@rollup/rollup-win32-ia32-msvc |
| @rollup/rollup-win32-x64-gnu | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-win32-x64-gnu/-/rollup-win32-x64-gnu-4.62.4.tgz | node_modules/@rollup/rollup-win32-x64-gnu |
| @rollup/rollup-win32-x64-msvc | 4.62.4 | MIT | — | https://registry.npmjs.org/@rollup/rollup-win32-x64-msvc/-/rollup-win32-x64-msvc-4.62.4.tgz | node_modules/@rollup/rollup-win32-x64-msvc |
| @standard-schema/spec | 1.1.0 | MIT | — | https://registry.npmjs.org/@standard-schema/spec/-/spec-1.1.0.tgz | node_modules/@standard-schema/spec |
| @tauri-apps/api | 2.11.1 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/api/-/api-2.11.1.tgz | node_modules/@tauri-apps/api |
| @tauri-apps/cli | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli/-/cli-2.11.4.tgz | node_modules/@tauri-apps/cli |
| @tauri-apps/cli-darwin-arm64 | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-darwin-arm64/-/cli-darwin-arm64-2.11.4.tgz | node_modules/@tauri-apps/cli-darwin-arm64 |
| @tauri-apps/cli-darwin-x64 | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-darwin-x64/-/cli-darwin-x64-2.11.4.tgz | node_modules/@tauri-apps/cli-darwin-x64 |
| @tauri-apps/cli-linux-arm-gnueabihf | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-linux-arm-gnueabihf/-/cli-linux-arm-gnueabihf-2.11.4.tgz | node_modules/@tauri-apps/cli-linux-arm-gnueabihf |
| @tauri-apps/cli-linux-arm64-gnu | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-linux-arm64-gnu/-/cli-linux-arm64-gnu-2.11.4.tgz | node_modules/@tauri-apps/cli-linux-arm64-gnu |
| @tauri-apps/cli-linux-arm64-musl | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-linux-arm64-musl/-/cli-linux-arm64-musl-2.11.4.tgz | node_modules/@tauri-apps/cli-linux-arm64-musl |
| @tauri-apps/cli-linux-riscv64-gnu | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-linux-riscv64-gnu/-/cli-linux-riscv64-gnu-2.11.4.tgz | node_modules/@tauri-apps/cli-linux-riscv64-gnu |
| @tauri-apps/cli-linux-x64-gnu | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-linux-x64-gnu/-/cli-linux-x64-gnu-2.11.4.tgz | node_modules/@tauri-apps/cli-linux-x64-gnu |
| @tauri-apps/cli-linux-x64-musl | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-linux-x64-musl/-/cli-linux-x64-musl-2.11.4.tgz | node_modules/@tauri-apps/cli-linux-x64-musl |
| @tauri-apps/cli-win32-arm64-msvc | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-win32-arm64-msvc/-/cli-win32-arm64-msvc-2.11.4.tgz | node_modules/@tauri-apps/cli-win32-arm64-msvc |
| @tauri-apps/cli-win32-ia32-msvc | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-win32-ia32-msvc/-/cli-win32-ia32-msvc-2.11.4.tgz | node_modules/@tauri-apps/cli-win32-ia32-msvc |
| @tauri-apps/cli-win32-x64-msvc | 2.11.4 | Apache-2.0 OR MIT | — | https://registry.npmjs.org/@tauri-apps/cli-win32-x64-msvc/-/cli-win32-x64-msvc-2.11.4.tgz | node_modules/@tauri-apps/cli-win32-x64-msvc |
| @tauri-apps/plugin-dialog | 2.7.2 | MIT OR Apache-2.0 | — | https://registry.npmjs.org/@tauri-apps/plugin-dialog/-/plugin-dialog-2.7.2.tgz | node_modules/@tauri-apps/plugin-dialog |
| @tauri-apps/plugin-opener | 2.5.4 | MIT OR Apache-2.0 | — | https://registry.npmjs.org/@tauri-apps/plugin-opener/-/plugin-opener-2.5.4.tgz | node_modules/@tauri-apps/plugin-opener |
| @testing-library/dom | 10.4.1 | MIT | — | https://registry.npmjs.org/@testing-library/dom/-/dom-10.4.1.tgz | node_modules/@testing-library/dom |
| @testing-library/react | 16.3.2 | MIT | — | https://registry.npmjs.org/@testing-library/react/-/react-16.3.2.tgz | node_modules/@testing-library/react |
| @testing-library/user-event | 14.6.3 | MIT | — | https://registry.npmjs.org/@testing-library/user-event/-/user-event-14.6.3.tgz | node_modules/@testing-library/user-event |
| @types/aria-query | 5.0.4 | MIT | — | https://registry.npmjs.org/@types/aria-query/-/aria-query-5.0.4.tgz | node_modules/@types/aria-query |
| @types/babel__core | 7.20.5 | MIT | — | https://registry.npmjs.org/@types/babel__core/-/babel__core-7.20.5.tgz | node_modules/@types/babel__core |
| @types/babel__generator | 7.27.0 | MIT | — | https://registry.npmjs.org/@types/babel__generator/-/babel__generator-7.27.0.tgz | node_modules/@types/babel__generator |
| @types/babel__template | 7.4.4 | MIT | — | https://registry.npmjs.org/@types/babel__template/-/babel__template-7.4.4.tgz | node_modules/@types/babel__template |
| @types/babel__traverse | 7.28.0 | MIT | — | https://registry.npmjs.org/@types/babel__traverse/-/babel__traverse-7.28.0.tgz | node_modules/@types/babel__traverse |
| @types/chai | 5.2.3 | MIT | — | https://registry.npmjs.org/@types/chai/-/chai-5.2.3.tgz | node_modules/@types/chai |
| @types/deep-eql | 4.0.2 | MIT | — | https://registry.npmjs.org/@types/deep-eql/-/deep-eql-4.0.2.tgz | node_modules/@types/deep-eql |
| @types/estree | 1.0.9 | MIT | — | https://registry.npmjs.org/@types/estree/-/estree-1.0.9.tgz | node_modules/@types/estree |
| @types/node | 26.2.0 | MIT | — | https://registry.npmjs.org/@types/node/-/node-26.2.0.tgz | node_modules/@types/node |
| @types/qrcode | 1.5.6 | MIT | — | https://registry.npmjs.org/@types/qrcode/-/qrcode-1.5.6.tgz | node_modules/@types/qrcode |
| @types/react | 19.2.18 | MIT | — | https://registry.npmjs.org/@types/react/-/react-19.2.18.tgz | node_modules/@types/react |
| @types/react-dom | 19.2.4 | MIT | — | https://registry.npmjs.org/@types/react-dom/-/react-dom-19.2.4.tgz | node_modules/@types/react-dom |
| @vitejs/plugin-react | 4.7.0 | MIT | — | https://registry.npmjs.org/@vitejs/plugin-react/-/plugin-react-4.7.0.tgz | node_modules/@vitejs/plugin-react |
| @vitest/expect | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/expect/-/expect-4.1.10.tgz | node_modules/@vitest/expect |
| @vitest/mocker | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/mocker/-/mocker-4.1.10.tgz | node_modules/@vitest/mocker |
| @vitest/pretty-format | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/pretty-format/-/pretty-format-4.1.10.tgz | node_modules/@vitest/pretty-format |
| @vitest/runner | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/runner/-/runner-4.1.10.tgz | node_modules/@vitest/runner |
| @vitest/snapshot | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/snapshot/-/snapshot-4.1.10.tgz | node_modules/@vitest/snapshot |
| @vitest/spy | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/spy/-/spy-4.1.10.tgz | node_modules/@vitest/spy |
| @vitest/utils | 4.1.10 | MIT | — | https://registry.npmjs.org/@vitest/utils/-/utils-4.1.10.tgz | node_modules/@vitest/utils |
| ansi-regex | 5.0.1 | MIT | — | https://registry.npmjs.org/ansi-regex/-/ansi-regex-5.0.1.tgz | node_modules/ansi-regex |
| ansi-styles | 4.3.0 | MIT | — | https://registry.npmjs.org/ansi-styles/-/ansi-styles-4.3.0.tgz | node_modules/ansi-styles |
| ansi-styles | 5.2.0 | MIT | — | https://registry.npmjs.org/ansi-styles/-/ansi-styles-5.2.0.tgz | node_modules/pretty-format/node_modules/ansi-styles |
| aria-query | 5.3.0 | Apache-2.0 | — | https://registry.npmjs.org/aria-query/-/aria-query-5.3.0.tgz | node_modules/aria-query |
| assertion-error | 2.0.1 | MIT | — | https://registry.npmjs.org/assertion-error/-/assertion-error-2.0.1.tgz | node_modules/assertion-error |
| axe-core | 4.13.0 | MPL-2.0 | — | https://registry.npmjs.org/axe-core/-/axe-core-4.13.0.tgz | node_modules/axe-core |
| baseline-browser-mapping | 2.11.13 | Apache-2.0 | — | https://registry.npmjs.org/baseline-browser-mapping/-/baseline-browser-mapping-2.11.13.tgz | node_modules/baseline-browser-mapping |
| bidi-js | 1.0.3 | MIT | — | https://registry.npmjs.org/bidi-js/-/bidi-js-1.0.3.tgz | node_modules/bidi-js |
| browserslist | 4.28.8 | MIT | — | https://registry.npmjs.org/browserslist/-/browserslist-4.28.8.tgz | node_modules/browserslist |
| camelcase | 5.3.1 | MIT | — | https://registry.npmjs.org/camelcase/-/camelcase-5.3.1.tgz | node_modules/camelcase |
| caniuse-lite | 1.0.30001809 | CC-BY-4.0 | — | https://registry.npmjs.org/caniuse-lite/-/caniuse-lite-1.0.30001809.tgz | node_modules/caniuse-lite |
| chai | 6.2.2 | MIT | — | https://registry.npmjs.org/chai/-/chai-6.2.2.tgz | node_modules/chai |
| cliui | 6.0.0 | ISC | — | https://registry.npmjs.org/cliui/-/cliui-6.0.0.tgz | node_modules/cliui |
| color-convert | 2.0.1 | MIT | — | https://registry.npmjs.org/color-convert/-/color-convert-2.0.1.tgz | node_modules/color-convert |
| color-name | 1.1.4 | MIT | — | https://registry.npmjs.org/color-name/-/color-name-1.1.4.tgz | node_modules/color-name |
| convert-source-map | 2.0.0 | MIT | — | https://registry.npmjs.org/convert-source-map/-/convert-source-map-2.0.0.tgz | node_modules/convert-source-map |
| css-tree | 3.2.1 | MIT | — | https://registry.npmjs.org/css-tree/-/css-tree-3.2.1.tgz | node_modules/css-tree |
| csstype | 3.2.3 | MIT | — | https://registry.npmjs.org/csstype/-/csstype-3.2.3.tgz | node_modules/csstype |
| data-urls | 7.0.0 | MIT | — | https://registry.npmjs.org/data-urls/-/data-urls-7.0.0.tgz | node_modules/data-urls |
| debug | 4.4.3 | MIT | — | https://registry.npmjs.org/debug/-/debug-4.4.3.tgz | node_modules/debug |
| decamelize | 1.2.0 | MIT | — | https://registry.npmjs.org/decamelize/-/decamelize-1.2.0.tgz | node_modules/decamelize |
| decimal.js | 10.6.0 | MIT | — | https://registry.npmjs.org/decimal.js/-/decimal.js-10.6.0.tgz | node_modules/decimal.js |
| dequal | 2.0.3 | MIT | — | https://registry.npmjs.org/dequal/-/dequal-2.0.3.tgz | node_modules/dequal |
| dijkstrajs | 1.0.3 | MIT | — | https://registry.npmjs.org/dijkstrajs/-/dijkstrajs-1.0.3.tgz | node_modules/dijkstrajs |
| dom-accessibility-api | 0.5.16 | MIT | — | https://registry.npmjs.org/dom-accessibility-api/-/dom-accessibility-api-0.5.16.tgz | node_modules/dom-accessibility-api |
| electron-to-chromium | 1.5.403 | ISC | — | https://registry.npmjs.org/electron-to-chromium/-/electron-to-chromium-1.5.403.tgz | node_modules/electron-to-chromium |
| emoji-regex | 8.0.0 | MIT | — | https://registry.npmjs.org/emoji-regex/-/emoji-regex-8.0.0.tgz | node_modules/emoji-regex |
| entities | 8.0.0 | BSD-2-Clause | — | https://registry.npmjs.org/entities/-/entities-8.0.0.tgz | node_modules/entities |
| es-module-lexer | 2.3.1 | MIT | — | https://registry.npmjs.org/es-module-lexer/-/es-module-lexer-2.3.1.tgz | node_modules/es-module-lexer |
| esbuild | 0.28.2 | MIT | — | https://registry.npmjs.org/esbuild/-/esbuild-0.28.2.tgz | node_modules/esbuild |
| escalade | 3.2.0 | MIT | — | https://registry.npmjs.org/escalade/-/escalade-3.2.0.tgz | node_modules/escalade |
| estree-walker | 3.0.3 | MIT | — | https://registry.npmjs.org/estree-walker/-/estree-walker-3.0.3.tgz | node_modules/estree-walker |
| expect-type | 1.4.0 | Apache-2.0 | — | https://registry.npmjs.org/expect-type/-/expect-type-1.4.0.tgz | node_modules/expect-type |
| fdir | 6.5.0 | MIT | — | https://registry.npmjs.org/fdir/-/fdir-6.5.0.tgz | node_modules/fdir |
| find-up | 4.1.0 | MIT | — | https://registry.npmjs.org/find-up/-/find-up-4.1.0.tgz | node_modules/find-up |
| fsevents | 2.3.3 | MIT | — | https://registry.npmjs.org/fsevents/-/fsevents-2.3.3.tgz | node_modules/fsevents |
| gensync | 1.0.0-beta.2 | MIT | — | https://registry.npmjs.org/gensync/-/gensync-1.0.0-beta.2.tgz | node_modules/gensync |
| get-caller-file | 2.0.5 | ISC | — | https://registry.npmjs.org/get-caller-file/-/get-caller-file-2.0.5.tgz | node_modules/get-caller-file |
| html-encoding-sniffer | 6.0.0 | MIT | — | https://registry.npmjs.org/html-encoding-sniffer/-/html-encoding-sniffer-6.0.0.tgz | node_modules/html-encoding-sniffer |
| is-fullwidth-code-point | 3.0.0 | MIT | — | https://registry.npmjs.org/is-fullwidth-code-point/-/is-fullwidth-code-point-3.0.0.tgz | node_modules/is-fullwidth-code-point |
| is-potential-custom-element-name | 1.0.1 | MIT | — | https://registry.npmjs.org/is-potential-custom-element-name/-/is-potential-custom-element-name-1.0.1.tgz | node_modules/is-potential-custom-element-name |
| js-tokens | 4.0.0 | MIT | — | https://registry.npmjs.org/js-tokens/-/js-tokens-4.0.0.tgz | node_modules/js-tokens |
| jsdom | 30.0.1 | MIT | — | https://registry.npmjs.org/jsdom/-/jsdom-30.0.1.tgz | node_modules/jsdom |
| jsesc | 3.1.0 | MIT | — | https://registry.npmjs.org/jsesc/-/jsesc-3.1.0.tgz | node_modules/jsesc |
| json5 | 2.2.3 | MIT | — | https://registry.npmjs.org/json5/-/json5-2.2.3.tgz | node_modules/json5 |
| locate-path | 5.0.0 | MIT | — | https://registry.npmjs.org/locate-path/-/locate-path-5.0.0.tgz | node_modules/locate-path |
| lru-cache | 11.5.2 | BlueOak-1.0.0 | — | https://registry.npmjs.org/lru-cache/-/lru-cache-11.5.2.tgz | node_modules/@asamuzakjp/css-color/node_modules/lru-cache |
| lru-cache | 11.5.2 | BlueOak-1.0.0 | — | https://registry.npmjs.org/lru-cache/-/lru-cache-11.5.2.tgz | node_modules/@asamuzakjp/dom-selector/node_modules/lru-cache |
| lru-cache | 11.5.2 | BlueOak-1.0.0 | — | https://registry.npmjs.org/lru-cache/-/lru-cache-11.5.2.tgz | node_modules/jsdom/node_modules/lru-cache |
| lru-cache | 5.1.1 | ISC | — | https://registry.npmjs.org/lru-cache/-/lru-cache-5.1.1.tgz | node_modules/lru-cache |
| lz-string | 1.5.0 | MIT | — | https://registry.npmjs.org/lz-string/-/lz-string-1.5.0.tgz | node_modules/lz-string |
| magic-string | 0.30.21 | MIT | — | https://registry.npmjs.org/magic-string/-/magic-string-0.30.21.tgz | node_modules/magic-string |
| mdn-data | 2.27.1 | CC0-1.0 | — | https://registry.npmjs.org/mdn-data/-/mdn-data-2.27.1.tgz | node_modules/mdn-data |
| ms | 2.1.3 | MIT | — | https://registry.npmjs.org/ms/-/ms-2.1.3.tgz | node_modules/ms |
| nanoid | 3.3.18 | MIT | — | https://registry.npmjs.org/nanoid/-/nanoid-3.3.18.tgz | node_modules/nanoid |
| node-releases | 2.0.53 | MIT | — | https://registry.npmjs.org/node-releases/-/node-releases-2.0.53.tgz | node_modules/node-releases |
| obug | 2.1.4 | MIT | — | https://registry.npmjs.org/obug/-/obug-2.1.4.tgz | node_modules/obug |
| p-limit | 2.3.0 | MIT | — | https://registry.npmjs.org/p-limit/-/p-limit-2.3.0.tgz | node_modules/p-limit |
| p-locate | 4.1.0 | MIT | — | https://registry.npmjs.org/p-locate/-/p-locate-4.1.0.tgz | node_modules/p-locate |
| p-try | 2.2.0 | MIT | — | https://registry.npmjs.org/p-try/-/p-try-2.2.0.tgz | node_modules/p-try |
| parse5 | 8.0.1 | MIT | — | https://registry.npmjs.org/parse5/-/parse5-8.0.1.tgz | node_modules/parse5 |
| path-exists | 4.0.0 | MIT | — | https://registry.npmjs.org/path-exists/-/path-exists-4.0.0.tgz | node_modules/path-exists |
| pathe | 2.0.3 | MIT | — | https://registry.npmjs.org/pathe/-/pathe-2.0.3.tgz | node_modules/pathe |
| picocolors | 1.1.1 | ISC | — | https://registry.npmjs.org/picocolors/-/picocolors-1.1.1.tgz | node_modules/picocolors |
| picomatch | 4.0.5 | MIT | — | https://registry.npmjs.org/picomatch/-/picomatch-4.0.5.tgz | node_modules/picomatch |
| pngjs | 5.0.0 | MIT | — | https://registry.npmjs.org/pngjs/-/pngjs-5.0.0.tgz | node_modules/pngjs |
| postcss | 8.5.26 | MIT | — | https://registry.npmjs.org/postcss/-/postcss-8.5.26.tgz | node_modules/postcss |
| pretty-format | 27.5.1 | MIT | — | https://registry.npmjs.org/pretty-format/-/pretty-format-27.5.1.tgz | node_modules/pretty-format |
| punycode | 2.3.1 | MIT | — | https://registry.npmjs.org/punycode/-/punycode-2.3.1.tgz | node_modules/punycode |
| qrcode | 1.5.4 | MIT | — | https://registry.npmjs.org/qrcode/-/qrcode-1.5.4.tgz | node_modules/qrcode |
| react | 19.2.8 | MIT | — | https://registry.npmjs.org/react/-/react-19.2.8.tgz | node_modules/react |
| react-dom | 19.2.8 | MIT | — | https://registry.npmjs.org/react-dom/-/react-dom-19.2.8.tgz | node_modules/react-dom |
| react-is | 17.0.2 | MIT | — | https://registry.npmjs.org/react-is/-/react-is-17.0.2.tgz | node_modules/react-is |
| react-refresh | 0.17.0 | MIT | — | https://registry.npmjs.org/react-refresh/-/react-refresh-0.17.0.tgz | node_modules/react-refresh |
| require-directory | 2.1.1 | MIT | — | https://registry.npmjs.org/require-directory/-/require-directory-2.1.1.tgz | node_modules/require-directory |
| require-from-string | 2.0.2 | MIT | — | https://registry.npmjs.org/require-from-string/-/require-from-string-2.0.2.tgz | node_modules/require-from-string |
| require-main-filename | 2.0.0 | ISC | — | https://registry.npmjs.org/require-main-filename/-/require-main-filename-2.0.0.tgz | node_modules/require-main-filename |
| rollup | 4.62.4 | MIT | — | https://registry.npmjs.org/rollup/-/rollup-4.62.4.tgz | node_modules/rollup |
| saxes | 6.0.0 | ISC | — | https://registry.npmjs.org/saxes/-/saxes-6.0.0.tgz | node_modules/saxes |
| scheduler | 0.27.0 | MIT | — | https://registry.npmjs.org/scheduler/-/scheduler-0.27.0.tgz | node_modules/scheduler |
| semver | 6.3.1 | ISC | — | https://registry.npmjs.org/semver/-/semver-6.3.1.tgz | node_modules/semver |
| set-blocking | 2.0.0 | ISC | — | https://registry.npmjs.org/set-blocking/-/set-blocking-2.0.0.tgz | node_modules/set-blocking |
| siginfo | 2.0.0 | ISC | — | https://registry.npmjs.org/siginfo/-/siginfo-2.0.0.tgz | node_modules/siginfo |
| source-map-js | 1.2.1 | BSD-3-Clause | — | https://registry.npmjs.org/source-map-js/-/source-map-js-1.2.1.tgz | node_modules/source-map-js |
| stackback | 0.0.2 | MIT | — | https://registry.npmjs.org/stackback/-/stackback-0.0.2.tgz | node_modules/stackback |
| std-env | 4.2.0 | MIT | — | https://registry.npmjs.org/std-env/-/std-env-4.2.0.tgz | node_modules/std-env |
| string-width | 4.2.3 | MIT | — | https://registry.npmjs.org/string-width/-/string-width-4.2.3.tgz | node_modules/string-width |
| strip-ansi | 6.0.1 | MIT | — | https://registry.npmjs.org/strip-ansi/-/strip-ansi-6.0.1.tgz | node_modules/strip-ansi |
| symbol-tree | 3.2.4 | MIT | — | https://registry.npmjs.org/symbol-tree/-/symbol-tree-3.2.4.tgz | node_modules/symbol-tree |
| tinybench | 2.9.0 | MIT | — | https://registry.npmjs.org/tinybench/-/tinybench-2.9.0.tgz | node_modules/tinybench |
| tinyexec | 1.3.0 | MIT | — | https://registry.npmjs.org/tinyexec/-/tinyexec-1.3.0.tgz | node_modules/tinyexec |
| tinyglobby | 0.2.17 | MIT | — | https://registry.npmjs.org/tinyglobby/-/tinyglobby-0.2.17.tgz | node_modules/tinyglobby |
| tinyrainbow | 3.1.1 | MIT | — | https://registry.npmjs.org/tinyrainbow/-/tinyrainbow-3.1.1.tgz | node_modules/tinyrainbow |
| tldts | 7.4.10 | MIT | — | https://registry.npmjs.org/tldts/-/tldts-7.4.10.tgz | node_modules/tldts |
| tldts-core | 7.4.10 | MIT | — | https://registry.npmjs.org/tldts-core/-/tldts-core-7.4.10.tgz | node_modules/tldts-core |
| tough-cookie | 6.0.2 | BSD-3-Clause | — | https://registry.npmjs.org/tough-cookie/-/tough-cookie-6.0.2.tgz | node_modules/tough-cookie |
| tr46 | 6.0.0 | MIT | — | https://registry.npmjs.org/tr46/-/tr46-6.0.0.tgz | node_modules/tr46 |
| typescript | 5.8.3 | Apache-2.0 | — | https://registry.npmjs.org/typescript/-/typescript-5.8.3.tgz | node_modules/typescript |
| undici | 8.10.0 | MIT | — | https://registry.npmjs.org/undici/-/undici-8.10.0.tgz | node_modules/undici |
| undici-types | 8.3.0 | MIT | — | https://registry.npmjs.org/undici-types/-/undici-types-8.3.0.tgz | node_modules/undici-types |
| update-browserslist-db | 1.3.1 | MIT | — | https://registry.npmjs.org/update-browserslist-db/-/update-browserslist-db-1.3.1.tgz | node_modules/update-browserslist-db |
| vite | 7.3.6 | MIT | — | https://registry.npmjs.org/vite/-/vite-7.3.6.tgz | node_modules/vite |
| vitest | 4.1.10 | MIT | — | https://registry.npmjs.org/vitest/-/vitest-4.1.10.tgz | node_modules/vitest |
| w3c-xmlserializer | 5.0.0 | MIT | — | https://registry.npmjs.org/w3c-xmlserializer/-/w3c-xmlserializer-5.0.0.tgz | node_modules/w3c-xmlserializer |
| webidl-conversions | 8.0.1 | BSD-2-Clause | — | https://registry.npmjs.org/webidl-conversions/-/webidl-conversions-8.0.1.tgz | node_modules/webidl-conversions |
| whatwg-mimetype | 5.0.0 | MIT | — | https://registry.npmjs.org/whatwg-mimetype/-/whatwg-mimetype-5.0.0.tgz | node_modules/whatwg-mimetype |
| whatwg-url | 16.0.1 | MIT | — | https://registry.npmjs.org/whatwg-url/-/whatwg-url-16.0.1.tgz | node_modules/data-urls/node_modules/whatwg-url |
| whatwg-url | 17.1.0 | MIT | — | https://registry.npmjs.org/whatwg-url/-/whatwg-url-17.1.0.tgz | node_modules/whatwg-url |
| which-module | 2.0.1 | ISC | — | https://registry.npmjs.org/which-module/-/which-module-2.0.1.tgz | node_modules/which-module |
| why-is-node-running | 2.3.0 | MIT | — | https://registry.npmjs.org/why-is-node-running/-/why-is-node-running-2.3.0.tgz | node_modules/why-is-node-running |
| wrap-ansi | 6.2.0 | MIT | — | https://registry.npmjs.org/wrap-ansi/-/wrap-ansi-6.2.0.tgz | node_modules/wrap-ansi |
| xml-name-validator | 5.0.0 | Apache-2.0 | — | https://registry.npmjs.org/xml-name-validator/-/xml-name-validator-5.0.0.tgz | node_modules/xml-name-validator |
| xmlchars | 2.2.0 | MIT | — | https://registry.npmjs.org/xmlchars/-/xmlchars-2.2.0.tgz | node_modules/xmlchars |
| y18n | 4.0.3 | ISC | — | https://registry.npmjs.org/y18n/-/y18n-4.0.3.tgz | node_modules/y18n |
| yallist | 3.1.1 | ISC | — | https://registry.npmjs.org/yallist/-/yallist-3.1.1.tgz | node_modules/yallist |
| yargs | 15.4.1 | MIT | — | https://registry.npmjs.org/yargs/-/yargs-15.4.1.tgz | node_modules/yargs |
| yargs-parser | 18.1.3 | ISC | — | https://registry.npmjs.org/yargs-parser/-/yargs-parser-18.1.3.tgz | node_modules/yargs-parser |

## Rust 锁定包

| 名称 | 版本 | license | license_file | source | 成功解析的 metadata 目标 | Cargo.lock |
| --- | --- | --- | --- | --- | --- | --- |
| adler2 | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| aho-corasick | 1.1.5 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| alloc-no-stdlib | 2.0.4 | BSD-3-Clause | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| alloc-stdlib | 0.2.4 | BSD-3-Clause | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| android_system_properties | 0.1.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| anyhow | 1.0.104 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| apple-native-keyring-store | 1.0.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| async-broadcast | 0.7.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-channel | 2.5.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-executor | 1.14.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-io | 2.6.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-lock | 3.4.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-process | 2.5.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-recursion | 1.1.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-signal | 0.2.14 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-task | 4.7.1 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| async-trait | 0.1.92 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| atk | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| atk-sys | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| atomic-waker | 1.1.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| autocfg | 1.5.1 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| axum | 0.8.9 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| axum-core | 0.5.6 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| base64 | 0.21.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| base64 | 0.22.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bit-set | 0.8.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bit-vec | 0.8.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bitflags | 1.3.2 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bitflags | 2.13.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| block | 0.1.6 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| block-buffer | 0.10.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| block2 | 0.6.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| blocking | 1.6.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| brotli | 8.0.4 | BSD-3-Clause AND MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| brotli-decompressor | 5.0.3 | BSD-3-Clause/MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bs58 | 0.5.1 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bumpalo | 3.20.3 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| bytemuck | 1.25.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| byteorder | 1.5.0 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| bytes | 1.12.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cairo-rs | 0.18.5 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| cairo-sys-rs | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| camino | 1.2.5 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cargo-platform | 0.1.9 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cargo_metadata | 0.19.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cargo_toml | 0.22.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cc | 1.4.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cesu8 | 1.1.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| cfb | 0.7.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cfg-expr | 0.15.8 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| cfg-if | 1.0.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cfg_aliases | 0.2.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| chacha20 | 0.10.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| chrono | 0.4.45 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cocoa | 0.24.1 | MIT / Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| cocoa-foundation | 0.1.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| combine | 4.6.7 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| concurrent-queue | 2.5.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| cookie | 0.18.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| core-foundation | 0.10.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| core-foundation | 0.9.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| core-foundation-sys | 0.8.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| core-graphics | 0.22.3 | MIT / Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| core-graphics | 0.25.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| core-graphics-types | 0.1.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| core-graphics-types | 0.2.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| cpufeatures | 0.2.17 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cpufeatures | 0.3.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| crc32fast | 1.5.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| crossbeam-channel | 0.5.16 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| crossbeam-utils | 0.8.22 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| crypto-common | 0.1.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cssparser | 0.36.0 | MPL-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| cssparser-macros | 0.6.1 | MPL-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ctor | 0.8.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ctor-proc-macro | 0.0.7 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| darling | 0.23.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| darling_core | 0.23.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| darling_macro | 0.23.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dbus | 0.9.12 | Apache-2.0/MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| defmt | 1.1.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| defmt-macros | 1.1.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| defmt-parser | 1.0.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| deranged | 0.5.8 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| derive_more | 2.1.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| derive_more-impl | 2.1.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| digest | 0.10.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dirs | 6.0.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dirs-sys | 0.5.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dispatch | 0.2.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| dispatch2 | 0.3.1 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| displaydoc | 0.2.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dlopen2 | 0.8.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| dlopen2_derive | 0.4.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| dom_query | 0.27.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dpi | 0.1.2 | Apache-2.0 AND MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dtoa | 1.0.11 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dtoa-short | 0.3.5 | MPL-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dtor | 0.3.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dtor-proc-macro | 0.0.6 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dunce | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| dyn-clone | 1.0.20 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| embed-resource | 3.0.11 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| embed_plist | 1.2.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| endi | 1.1.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| enumflags2 | 0.7.12 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| enumflags2_derive | 0.7.12 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| equivalent | 1.0.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| erased-serde | 0.4.10 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| errno | 0.3.14 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-unknown-linux-gnu | 是 |
| event-listener | 5.4.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| event-listener-strategy | 0.5.4 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| fastrand | 2.5.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| fdeflate | 0.3.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| field-offset | 0.3.6 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| find-msvc-tools | 0.1.10 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| flate2 | 1.1.9 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| fnv | 1.0.7 | Apache-2.0 / MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| foldhash | 0.2.0 | Zlib | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| foreign-types | 0.3.2 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| foreign-types | 0.5.0 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| foreign-types-macros | 0.2.4 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| foreign-types-shared | 0.1.1 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| foreign-types-shared | 0.3.1 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| form_urlencoded | 1.2.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| fsevent-sys | 4.1.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| futures-channel | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| futures-core | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| futures-executor | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| futures-io | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| futures-lite | 2.6.1 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| futures-macro | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| futures-sink | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| futures-task | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| futures-util | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| gdk | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gdk-pixbuf | 0.18.5 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gdk-pixbuf-sys | 0.18.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gdk-sys | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gdkwayland-sys | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gdkx11 | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gdkx11-sys | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| generic-array | 0.14.7 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| getrandom | 0.2.17 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| getrandom | 0.3.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| getrandom | 0.4.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| gio | 0.18.4 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gio-sys | 0.18.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| glib | 0.18.5 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| glib-macros | 0.18.5 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| glib-sys | 0.18.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| glob | 0.3.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| gobject-sys | 0.18.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gtk | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gtk-sys | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| gtk3-macros | 0.18.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| hashbrown | 0.12.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| hashbrown | 0.17.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| heck | 0.4.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| heck | 0.5.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| hermit-abi | 0.5.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| hex | 0.4.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| html5ever | 0.38.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| http | 1.5.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| http-body | 1.1.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| http-body-util | 0.1.4 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| httparse | 1.10.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| httpdate | 1.0.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| hyper | 1.11.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| hyper-rustls | 0.27.9 | Apache-2.0 OR ISC OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| hyper-util | 0.1.20 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| iana-time-zone | 0.1.65 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-unknown-linux-gnu | 是 |
| iana-time-zone-haiku | 0.1.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| ico | 0.5.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_collections | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_locale_core | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_normalizer | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_normalizer_data | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_properties | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_properties_data | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| icu_provider | 2.2.0 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ident_case | 1.0.1 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| idna | 1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| idna_adapter | 1.2.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| indexmap | 1.9.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| indexmap | 2.14.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| infer | 0.19.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| inotify | 0.11.4 | ISC | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| inotify-sys | 0.1.8 | ISC | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| ipnet | 2.12.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| is-docker | 0.2.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| is-wsl | 0.4.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| itoa | 1.0.18 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| javascriptcore-rs | 1.1.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| javascriptcore-rs-sys | 1.1.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| jiff | 0.2.35 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| jiff-core | 0.1.0 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| jiff-static | 0.2.35 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| jiff-tzdb | 0.1.8 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| jiff-tzdb-platform | 0.1.3 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| jni | 0.21.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| jni-sys | 0.3.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| jni-sys | 0.4.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| jni-sys-macros | 0.4.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| js-sys | 0.3.104 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| json-patch | 3.0.1 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| jsonptr | 0.6.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| keyboard-types | 0.7.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| keyring-core | 1.0.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| kqueue | 1.2.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| kqueue-sys | 1.1.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| libappindicator | 0.9.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| libappindicator-sys | 0.9.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| libc | 0.2.189 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| libdbus-sys | 0.2.7 | Apache-2.0/MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| libloading | 0.7.4 | ISC | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| libredox | 0.1.19 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| linux-raw-sys | 0.12.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| litemap | 0.8.2 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| lock_api | 0.4.14 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| log | 0.4.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| lru-slab | 0.1.2 | MIT OR Apache-2.0 OR Zlib | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| malloc_buf | 0.0.6 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| markup5ever | 0.38.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| matchit | 0.8.4 | MIT AND BSD-3-Clause | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| md5 | 0.7.0 | Apache-2.0/MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| memchr | 2.8.3 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| memoffset | 0.9.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| mime | 0.3.17 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| miniz_oxide | 0.8.9 | MIT OR Zlib OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| mio | 1.2.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| muda | 0.19.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ndk | 0.9.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| ndk-sys | 0.6.0+11769913 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| new_debug_unreachable | 1.0.6 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| notify | 8.2.0 | CC0-1.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| notify-types | 2.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| num-conv | 0.2.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| num-traits | 0.2.19 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| num_enum | 0.7.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| num_enum_derive | 0.7.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc | 0.2.7 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2 | 0.6.4 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-app-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-cloud-kit | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-core-data | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-core-foundation | 0.3.2 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-core-graphics | 0.3.2 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-core-image | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-core-location | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-core-text | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-encode | 4.1.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-exception-helper | 0.1.1 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-foundation | 0.3.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-io-surface | 0.3.2 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| objc2-quartz-core | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-ui-kit | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-user-notifications | 0.3.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| objc2-web-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| once_cell | 1.21.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| open | 5.4.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| option-ext | 0.2.0 | MPL-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ordered-stream | 0.2.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| pango | 0.18.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| pango-sys | 0.18.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| parking | 2.2.1 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| parking_lot | 0.12.5 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| parking_lot_core | 0.9.12 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| percent-encoding | 2.3.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| phf | 0.13.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| phf_codegen | 0.13.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| phf_generator | 0.13.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| phf_macros | 0.13.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| phf_shared | 0.13.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| pin-project-lite | 0.2.17 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| piper | 0.2.5 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| pkg-config | 0.3.33 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| plist | 1.10.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| png | 0.17.16 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| png | 0.18.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-unknown-linux-gnu | 是 |
| polling | 3.11.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| portable-atomic | 1.15.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| portable-atomic-util | 0.2.7 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| potential_utf | 0.1.5 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| powerfmt | 0.2.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| precomputed-hash | 0.1.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| proc-macro-crate | 1.3.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| proc-macro-crate | 2.0.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| proc-macro-crate | 3.5.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| proc-macro-error | 1.0.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| proc-macro-error-attr | 1.0.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| proc-macro2 | 1.0.107 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| quick-xml | 0.41.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| quinn | 0.11.11 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| quinn-proto | 0.11.16 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| quinn-udp | 0.5.15 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| quote | 1.0.47 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| r-efi | 5.3.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| r-efi | 6.0.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| rand | 0.10.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rand_core | 0.10.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rand_pcg | 0.10.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| raw-window-handle | 0.6.2 | MIT OR Apache-2.0 OR Zlib | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| redox_syscall | 0.5.18 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| redox_users | 0.5.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| ref-cast | 1.0.26 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ref-cast-impl | 1.0.26 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| regex | 1.13.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| regex-automata | 0.4.18 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| regex-syntax | 0.8.11 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| reqwest | 0.12.28 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| reqwest | 0.13.4 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| rfd | 0.16.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| ring | 0.17.14 | Apache-2.0 AND ISC | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rustc-hash | 2.1.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rustc_version | 0.4.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rustix | 1.1.4 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-unknown-linux-gnu | 是 |
| rustls | 0.23.43 | Apache-2.0 OR ISC OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rustls-pki-types | 1.15.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rustls-webpki | 0.103.13 | ISC | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| rustversion | 1.0.23 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| ryu | 1.0.23 | Apache-2.0 OR BSL-1.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| same-file | 1.0.6 | Unlicense/MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| schemars | 0.8.22 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| schemars | 0.9.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| schemars | 1.2.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| schemars_derive | 0.8.22 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| scopeguard | 1.2.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| security-framework | 3.7.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| security-framework-sys | 2.17.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| selectors | 0.36.1 | MPL-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| semver | 1.0.28 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde | 1.0.229 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde-untagged | 0.1.9 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_core | 1.0.229 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_derive | 1.0.229 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_derive_internals | 0.29.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_json | 1.0.151 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_repr | 0.1.21 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_spanned | 0.6.9 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| serde_spanned | 1.1.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_urlencoded | 0.7.1 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_with | 3.22.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serde_with_macros | 3.22.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serialize-to-javascript | 0.1.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| serialize-to-javascript-impl | 0.1.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| servo_arc | 0.4.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| sha2 | 0.10.9 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| shlex | 2.0.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| signal-hook-registry | 1.4.8 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| simd-adler32 | 0.3.10 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| siphasher | 1.0.3 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| slab | 0.4.12 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| smallvec | 1.15.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| socket2 | 0.6.5 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| softbuffer | 0.4.8 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| soup3 | 0.5.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| soup3-sys | 0.5.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| souvlaki | 0.8.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| stable_deref_trait | 1.2.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| string_cache | 0.9.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| string_cache_codegen | 0.6.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| strsim | 0.11.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| subtle | 2.6.1 | BSD-3-Clause | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| swift-rs | 1.0.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin | 是 |
| syn | 1.0.109 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| syn | 2.0.119 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| syn | 3.0.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| sync_wrapper | 1.0.2 | Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| synstructure | 0.13.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| system-deps | 6.2.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| tao | 0.35.3 | Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tao-macros | 0.1.4 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| target-lexicon | 0.12.16 | Apache-2.0 WITH LLVM-exception | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| tauri | 2.11.5 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-build | 2.6.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-codegen | 2.6.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-macros | 2.6.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-plugin | 2.6.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-plugin-dialog | 2.7.2 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-plugin-fs | 2.5.1 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-plugin-opener | 2.5.4 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-runtime | 2.11.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-runtime-wry | 2.11.4 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-utils | 2.9.3 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tauri-winres | 0.3.6 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tempfile | 3.27.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tendril | 0.5.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| thiserror | 1.0.69 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| thiserror | 2.0.20 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| thiserror-impl | 1.0.69 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| thiserror-impl | 2.0.20 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| time | 0.3.55 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| time-core | 0.1.9 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| time-macros | 0.2.32 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tinystr | 0.8.3 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tinyvec | 1.12.0 | Zlib OR Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tinyvec_macros | 0.1.1 | MIT OR Apache-2.0 OR Zlib | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tokio | 1.53.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tokio-macros | 2.7.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tokio-rustls | 0.26.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tokio-util | 0.7.19 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| toml | 0.8.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| toml | 0.9.12+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| toml | 1.1.4+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| toml_datetime | 0.6.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| toml_datetime | 0.7.5+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| toml_datetime | 1.1.1+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| toml_edit | 0.19.15 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| toml_edit | 0.20.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| toml_edit | 0.25.13+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| toml_parser | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| toml_writer | 1.1.2+spec-1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tower | 0.5.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tower-http | 0.6.11 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tower-layer | 0.3.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tower-service | 0.3.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tracing | 0.1.44 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tracing-attributes | 0.1.31 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tracing-core | 0.1.36 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| tray-icon | 0.24.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| try-lock | 0.2.5 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| typeid | 1.0.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| typenum | 1.20.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| uds_windows | 1.2.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| unic-char-property | 0.9.0 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| unic-char-range | 0.9.0 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| unic-common | 0.9.0 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| unic-ucd-ident | 0.9.0 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| unic-ucd-version | 0.9.0 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| unicode-ident | 1.0.24 | (MIT OR Apache-2.0) AND Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| unicode-segmentation | 1.13.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| untrusted | 0.9.0 | ISC | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| url | 2.5.8 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| urlpattern | 0.3.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| utf8_iter | 1.0.4 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| uuid | 1.24.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| version-compare | 0.2.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| version_check | 0.9.5 | MIT/Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| vswhom | 0.1.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| vswhom-sys | 0.1.3 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| walkdir | 2.5.0 | Unlicense/MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| want | 0.3.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| wasi | 0.11.1+wasi-snapshot-preview1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasip2 | 1.0.4+wasi-0.2.12 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-bindgen | 0.2.127 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-bindgen-futures | 0.4.77 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-bindgen-macro | 0.2.127 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-bindgen-macro-support | 0.2.127 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-bindgen-shared | 0.2.127 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-streams | 0.4.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| wasm-streams | 0.5.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| web-sys | 0.3.104 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| web-time | 1.1.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| web_atoms | 0.2.6 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| webkit2gtk | 2.0.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| webkit2gtk-sys | 2.0.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| webpki-roots | 1.0.9 | CDLA-Permissive-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| webview2-com | 0.38.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| webview2-com-macros | 0.8.1 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| webview2-com-sys | 0.38.2 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| winapi | 0.3.9 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| winapi-i686-pc-windows-gnu | 0.4.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| winapi-util | 0.1.11 | Unlicense OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| winapi-x86_64-pc-windows-gnu | 0.4.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| window-vibrancy | 0.6.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc | 是 |
| windows | 0.44.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows | 0.61.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-collections | 0.2.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-core | 0.61.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-core | 0.62.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows-future | 0.2.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-implement | 0.60.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-interface | 0.59.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-link | 0.1.3 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-link | 0.2.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-native-keyring-store | 1.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-numerics | 0.2.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-result | 0.3.4 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-result | 0.4.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows-strings | 0.4.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-strings | 0.5.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows-sys | 0.45.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows-sys | 0.52.0 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows-sys | 0.59.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-sys | 0.60.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-sys | 0.61.2 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-targets | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows-targets | 0.52.6 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-targets | 0.53.5 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-threading | 0.1.0 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows-version | 0.1.7 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows_aarch64_gnullvm | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_aarch64_gnullvm | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_aarch64_gnullvm | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_aarch64_msvc | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_aarch64_msvc | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_aarch64_msvc | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_gnu | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_gnu | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_gnu | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_gnullvm | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_gnullvm | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_msvc | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_msvc | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_i686_msvc | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_gnu | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_gnu | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_gnu | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_gnullvm | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_gnullvm | 0.52.6 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_gnullvm | 0.53.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_msvc | 0.42.2 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| windows_x86_64_msvc | 0.52.6 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| windows_x86_64_msvc | 0.53.1 | MIT OR Apache-2.0 | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| winnow | 0.5.40 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| winnow | 0.7.15 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| winnow | 1.0.4 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| winreg | 0.55.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-pc-windows-msvc | 是 |
| wit-bindgen | 0.57.1 | — | — | registry+https://github.com/rust-lang/crates.io-index | — | 是 |
| writeable | 0.6.3 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| wry | 0.55.1 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| x11 | 2.21.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| x11-dl | 2.21.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| yoke | 0.8.3 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| yoke-derive | 0.8.2 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zbus | 5.19.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| zbus_macros | 5.19.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| zbus_names | 4.3.4 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| zcheapstr | 1.1.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| zerofrom | 0.1.8 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zerofrom-derive | 0.1.7 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zeroize | 1.9.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zeroize_derive | 1.5.0 | Apache-2.0 OR MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zerotrie | 0.2.4 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zerovec | 0.11.6 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zerovec-derive | 0.11.3 | Unicode-3.0 | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zmij | 1.0.23 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | aarch64-apple-darwin, x86_64-apple-darwin, x86_64-pc-windows-msvc, x86_64-unknown-linux-gnu | 是 |
| zvariant | 5.14.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| zvariant_derive | 5.14.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |
| zvariant_utils | 4.0.0 | MIT | — | registry+https://github.com/rust-lang/crates.io-index | x86_64-unknown-linux-gnu | 是 |

## 解释限制

- SPDX 表达式按上游元数据原样记录，不在此处选择双许可证分支。
- `license_file` 为空只代表 package-lock/Cargo metadata 没有提供该字段；本清单没有猜测标准文件名。
- `source` 是锁文件或 Cargo metadata 的来源标识，不代表源码供应或再分发义务已经满足。
- 间接依赖、平台条件依赖、静态链接、资源打包等实际义务仍需在每个发布目标上单独审阅。
- 重新生成后若摘要或目标状态变化，应审阅差异，不能把生成成功等同于合规通过。
