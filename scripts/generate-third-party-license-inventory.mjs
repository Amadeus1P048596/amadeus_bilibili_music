#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "..");
const packageLockPath = resolve(repositoryRoot, "app/package-lock.json");
const cargoLockPath = resolve(repositoryRoot, "app/src-tauri/Cargo.lock");
const cargoManifestPath = resolve(repositoryRoot, "app/src-tauri/Cargo.toml");
const outputPath = resolve(repositoryRoot, "docs/third-party-license-inventory.md");

const cargoMetadataTargets = [
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "x86_64-pc-windows-msvc",
  "x86_64-unknown-linux-gnu",
];

function compareText(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function markdownCell(value) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("|", "\\|")
    .replaceAll("\r", " ")
    .replaceAll("\n", "<br>");
}

function nodePackageName(lockPath, packageRecord) {
  if (typeof packageRecord.name === "string" && packageRecord.name !== "") {
    return packageRecord.name;
  }

  const nodeModulesMarker = "node_modules/";
  const markerIndex = lockPath.lastIndexOf(nodeModulesMarker);
  if (markerIndex < 0) return lockPath;

  const packagePath = lockPath.slice(markerIndex + nodeModulesMarker.length);
  const pathParts = packagePath.split("/");
  return pathParts[0]?.startsWith("@")
    ? pathParts.slice(0, 2).join("/")
    : pathParts[0];
}

function parseNodePackages(packageLockText) {
  const packageLock = JSON.parse(packageLockText);
  if (packageLock.lockfileVersion !== 3 || typeof packageLock.packages !== "object") {
    throw new Error("Expected an npm lockfileVersion 3 packages table.");
  }

  return Object.entries(packageLock.packages)
    .filter(([lockPath]) => lockPath !== "")
    .map(([lockPath, packageRecord]) => ({
      lockPath,
      name: nodePackageName(lockPath, packageRecord),
      version:
        typeof packageRecord.version === "string" ? packageRecord.version : null,
      license:
        typeof packageRecord.license === "string" ? packageRecord.license : null,
      licenseFile:
        typeof packageRecord.license_file === "string"
          ? packageRecord.license_file
          : typeof packageRecord.licenseFile === "string"
            ? packageRecord.licenseFile
            : null,
      source:
        typeof packageRecord.resolved === "string"
          ? packageRecord.resolved
          : packageRecord.link === true
            ? `lockfile-link:${lockPath}`
            : null,
    }))
    .sort(
      (left, right) =>
        compareText(left.name, right.name) ||
        compareText(left.version ?? "", right.version ?? "") ||
        compareText(left.lockPath, right.lockPath),
    );
}

function parseTomlString(rawValue) {
  try {
    return JSON.parse(rawValue);
  } catch {
    return null;
  }
}

function parseCargoLock(cargoLockText) {
  const packages = [];
  let currentPackage = null;

  const finishPackage = () => {
    if (currentPackage?.name && currentPackage.version) {
      packages.push(currentPackage);
    }
    currentPackage = null;
  };

  for (const line of cargoLockText.split(/\r?\n/u)) {
    if (line === "[[package]]") {
      finishPackage();
      currentPackage = { name: null, version: null, source: null };
      continue;
    }
    if (!currentPackage) continue;

    const fieldMatch = /^(name|version|source) = ("(?:[^"\\]|\\.)*")$/u.exec(line);
    if (!fieldMatch) continue;
    currentPackage[fieldMatch[1]] = parseTomlString(fieldMatch[2]);
  }
  finishPackage();

  return packages;
}

function parseCargoWorkspacePackage(cargoManifestText) {
  const packageSection = /^\[package\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/mu.exec(
    cargoManifestText,
  )?.[1];
  if (!packageSection) return null;

  const name = /^name\s*=\s*("(?:[^"\\]|\\.)*")\s*$/mu.exec(
    packageSection,
  )?.[1];
  const version = /^version\s*=\s*("(?:[^"\\]|\\.)*")\s*$/mu.exec(
    packageSection,
  )?.[1];
  if (!name || !version) return null;

  return {
    name: parseTomlString(name),
    version: parseTomlString(version),
  };
}

function cargoPackageKey({ name, version, source }) {
  return `${name}\u0000${version}\u0000${source ?? ""}`;
}

function normalizeExternalPath(filePath, manifestPath) {
  const packageRoot = dirname(manifestPath);
  const packageRelativePath = relative(packageRoot, filePath);
  if (
    packageRelativePath !== "" &&
    packageRelativePath !== ".." &&
    !packageRelativePath.startsWith(`..${sep}`) &&
    !packageRelativePath.startsWith("../")
  ) {
    return `package-relative:${packageRelativePath.split(sep).join("/")}`;
  }

  const repositoryRelativePath = relative(repositoryRoot, filePath);
  if (
    repositoryRelativePath !== "" &&
    repositoryRelativePath !== ".." &&
    !repositoryRelativePath.startsWith(`..${sep}`) &&
    !repositoryRelativePath.startsWith("../")
  ) {
    return `repository-relative:${repositoryRelativePath.split(sep).join("/")}`;
  }

  return "external-path:unrecorded";
}

function normalizeCargoError(stderr) {
  const withoutAnsi = stderr.replace(/\u001B\[[0-9;]*m/gu, "");
  const withoutRepositoryPath = withoutAnsi.replaceAll(repositoryRoot, "<repository>");
  const homeDirectory = process.env.HOME;
  const withoutHome = homeDirectory
    ? withoutRepositoryPath.replaceAll(homeDirectory, "~")
    : withoutRepositoryPath;
  return withoutHome.trim().replace(/\s+/gu, " ").slice(0, 800);
}

function readCargoMetadata(target) {
  const result = spawnSync(
    "cargo",
    [
      "metadata",
      "--offline",
      "--locked",
      "--format-version",
      "1",
      "--filter-platform",
      target,
      "--manifest-path",
      cargoManifestPath,
    ],
    {
      cwd: repositoryRoot,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );

  if (result.error) {
    return {
      target,
      status: "unavailable",
      diagnostic: `${result.error.name}: ${result.error.message}`,
      packages: [],
    };
  }
  if (result.status !== 0) {
    return {
      target,
      status: "unavailable",
      diagnostic: normalizeCargoError(result.stderr ?? "cargo metadata failed"),
      packages: [],
    };
  }

  try {
    const metadata = JSON.parse(result.stdout);
    const workspaceMembers = new Set(metadata.workspace_members ?? []);
    const resolvedPackageIds = new Set(
      (metadata.resolve?.nodes ?? []).map((node) => node.id),
    );
    const packages = (metadata.packages ?? [])
      .filter(
        (packageRecord) =>
          resolvedPackageIds.has(packageRecord.id) &&
          !workspaceMembers.has(packageRecord.id),
      )
      .map((packageRecord) => ({
        name: packageRecord.name,
        version: packageRecord.version,
        license:
          typeof packageRecord.license === "string" ? packageRecord.license : null,
        licenseFile:
          typeof packageRecord.license_file === "string"
            ? normalizeExternalPath(
                packageRecord.license_file,
                packageRecord.manifest_path,
              )
            : null,
        source:
          typeof packageRecord.source === "string" ? packageRecord.source : null,
      }));

    return {
      target,
      status: "available",
      diagnostic: null,
      packages,
    };
  } catch (error) {
    return {
      target,
      status: "unavailable",
      diagnostic: `Invalid cargo metadata JSON: ${error.message}`,
      packages: [],
    };
  }
}

function singleMetadataFact(values) {
  const sortedValues = [...values].filter(Boolean).sort(compareText);
  if (sortedValues.length === 0) return null;
  if (sortedValues.length === 1) return sortedValues[0];
  return `CONFLICT: ${sortedValues.join(" ; ")}`;
}

function mergeRustPackages(cargoLockPackages, metadataResults, workspacePackage) {
  const packagesByKey = new Map();

  for (const lockPackage of cargoLockPackages) {
    if (
      lockPackage.source === null &&
      workspacePackage &&
      lockPackage.name === workspacePackage.name &&
      lockPackage.version === workspacePackage.version
    ) {
      continue;
    }

    const key = cargoPackageKey(lockPackage);
    packagesByKey.set(key, {
      ...lockPackage,
      licenses: new Set(),
      licenseFiles: new Set(),
      metadataTargets: new Set(),
      presentInCargoLock: true,
    });
  }

  for (const result of metadataResults) {
    if (result.status !== "available") continue;
    for (const metadataPackage of result.packages) {
      const key = cargoPackageKey(metadataPackage);
      const existing = packagesByKey.get(key) ?? {
        name: metadataPackage.name,
        version: metadataPackage.version,
        source: metadataPackage.source,
        licenses: new Set(),
        licenseFiles: new Set(),
        metadataTargets: new Set(),
        presentInCargoLock: false,
      };
      if (metadataPackage.license) existing.licenses.add(metadataPackage.license);
      if (metadataPackage.licenseFile) {
        existing.licenseFiles.add(metadataPackage.licenseFile);
      }
      existing.metadataTargets.add(result.target);
      packagesByKey.set(key, existing);
    }
  }

  return [...packagesByKey.values()]
    .map((packageRecord) => ({
      name: packageRecord.name,
      version: packageRecord.version,
      license: singleMetadataFact(packageRecord.licenses),
      licenseFile: singleMetadataFact(packageRecord.licenseFiles),
      source: packageRecord.source,
      metadataTargets: [...packageRecord.metadataTargets].sort(compareText),
      presentInCargoLock: packageRecord.presentInCargoLock,
    }))
    .sort(
      (left, right) =>
        compareText(left.name, right.name) ||
        compareText(left.version, right.version) ||
        compareText(left.source ?? "", right.source ?? ""),
    );
}

function packageIdentities(packages, predicate) {
  return packages
    .filter(predicate)
    .map((packageRecord) => `${packageRecord.name}@${packageRecord.version ?? "?"}`)
    .sort(compareText);
}

function renderIdentityList(identities) {
  if (identities.length === 0) return "无。";
  return identities.map((identity) => `\`${markdownCell(identity)}\``).join("、");
}

function renderDocument({
  packageLockText,
  cargoLockText,
  nodePackages,
  rustPackages,
  metadataResults,
}) {
  const nodeUnknownLicense = packageIdentities(
    nodePackages,
    (packageRecord) => packageRecord.license === null,
  );
  const nodeUnknownLicenseFile = nodePackages.filter(
    (packageRecord) => packageRecord.licenseFile === null,
  );
  const nodeUnknownSource = packageIdentities(
    nodePackages,
    (packageRecord) => packageRecord.source === null,
  );
  const rustUnknownLicense = packageIdentities(
    rustPackages,
    (packageRecord) => packageRecord.license === null,
  );
  const rustUnknownLicenseFile = rustPackages.filter(
    (packageRecord) => packageRecord.licenseFile === null,
  );
  const rustUnknownSource = packageIdentities(
    rustPackages,
    (packageRecord) => packageRecord.source === null,
  );
  const rustCargoLockOnly = rustPackages.filter(
    (packageRecord) => packageRecord.metadataTargets.length === 0,
  );

  const lines = [
    "# 第三方依赖许可证事实清单",
    "",
    "> 本文由 `scripts/generate-third-party-license-inventory.mjs` 确定性生成。",
    "> 它只记录锁文件和本机离线 `cargo metadata` 可见的事实，不是法律意见，不代表完整合规，",
    "> 也不建立许可证 allow/deny 策略。Amadeus 自身许可证被有意排除，仍需由项目所有者决定。",
    "",
    "## 输入与边界",
    "",
    "从工程根目录运行 `node scripts/generate-third-party-license-inventory.mjs` 重新生成本文。生成器只执行离线元数据读取，不下载依赖。",
    "",
    `- \`app/package-lock.json\` SHA-256：\`${sha256(packageLockText)}\`。`,
    `- \`app/src-tauri/Cargo.lock\` SHA-256：\`${sha256(cargoLockText)}\`。`,
    "- Node 表逐条覆盖 `package-lock.json.packages` 中除根项目 `\"\"` 外的锁定条目；同名同版本的嵌套安装仍分别保留。",
    "- Rust 表以 Cargo.lock 为全集，再用成功的、带目标过滤的 `cargo metadata --offline --locked` 补充许可证事实。",
    "- `license_file` 只记录锁文件或 Cargo metadata 明确给出的值；空值不等同于没有许可证。",
    "- Cargo metadata 失败的目标不会被推断为已覆盖；对应锁定包仍保留，并将未知字段显式留空。",
    "",
    "## 覆盖摘要",
    "",
    "| 生态 | 锁定条目 | license 未知 | license_file 未提供 | source 未知 | 仅锁文件、未被成功 metadata 目标解析 |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    `| Node | ${nodePackages.length} | ${nodeUnknownLicense.length} | ${nodeUnknownLicenseFile.length} | ${nodeUnknownSource.length} | 不适用 |`,
    `| Rust | ${rustPackages.length} | ${rustUnknownLicense.length} | ${rustUnknownLicenseFile.length} | ${rustUnknownSource.length} | ${rustCargoLockOnly.length} |`,
    "",
    "### Cargo metadata 目标状态",
    "",
    "| 目标 | 状态 | 已解析第三方包数 | 诊断 |",
    "| --- | --- | ---: | --- |",
    ...metadataResults.map(
      (result) =>
        `| ${markdownCell(result.target)} | ${result.status === "available" ? "可用" : "不可用"} | ${result.packages.length} | ${markdownCell(result.diagnostic)} |`,
    ),
    "",
    "目标状态只说明当前机器能否离线取得元数据。尤其是 Windows 或 Linux 目标不可用时，",
    "不得用 macOS 元数据替代其平台专属依赖的许可证事实。",
    "",
    "## 未知项摘要",
    "",
    `- Node license 未知（${nodeUnknownLicense.length}）：${renderIdentityList(nodeUnknownLicense)}`,
    `- Node source 未知（${nodeUnknownSource.length}）：${renderIdentityList(nodeUnknownSource)}`,
    `- Node license_file 未由锁文件提供：${nodeUnknownLicenseFile.length}/${nodePackages.length}。`,
    `- Rust license 未知（${rustUnknownLicense.length}）：${renderIdentityList(rustUnknownLicense)}`,
    `- Rust source 未知（${rustUnknownSource.length}）：${renderIdentityList(rustUnknownSource)}`,
    `- Rust license_file 未由成功的 Cargo metadata 提供：${rustUnknownLicenseFile.length}/${rustPackages.length}。`,
    `- Rust 仅见于 Cargo.lock、未被成功 metadata 目标解析：${rustCargoLockOnly.length}/${rustPackages.length}。`,
    "",
    "## Node 锁定包",
    "",
    "| 名称 | 版本 | license | license_file | source | package-lock 路径 |",
    "| --- | --- | --- | --- | --- | --- |",
    ...nodePackages.map(
      (packageRecord) =>
        `| ${markdownCell(packageRecord.name)} | ${markdownCell(packageRecord.version)} | ${markdownCell(packageRecord.license)} | ${markdownCell(packageRecord.licenseFile)} | ${markdownCell(packageRecord.source)} | ${markdownCell(packageRecord.lockPath)} |`,
    ),
    "",
    "## Rust 锁定包",
    "",
    "| 名称 | 版本 | license | license_file | source | 成功解析的 metadata 目标 | Cargo.lock |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rustPackages.map(
      (packageRecord) =>
        `| ${markdownCell(packageRecord.name)} | ${markdownCell(packageRecord.version)} | ${markdownCell(packageRecord.license)} | ${markdownCell(packageRecord.licenseFile)} | ${markdownCell(packageRecord.source)} | ${markdownCell(packageRecord.metadataTargets.join(", "))} | ${packageRecord.presentInCargoLock ? "是" : "否"} |`,
    ),
    "",
    "## 解释限制",
    "",
    "- SPDX 表达式按上游元数据原样记录，不在此处选择双许可证分支。",
    "- `license_file` 为空只代表 package-lock/Cargo metadata 没有提供该字段；本清单没有猜测标准文件名。",
    "- `source` 是锁文件或 Cargo metadata 的来源标识，不代表源码供应或再分发义务已经满足。",
    "- 间接依赖、平台条件依赖、静态链接、资源打包等实际义务仍需在每个发布目标上单独审阅。",
    "- 重新生成后若摘要或目标状态变化，应审阅差异，不能把生成成功等同于合规通过。",
    "",
  ];

  return lines.join("\n");
}

function main() {
  const packageLockText = readFileSync(packageLockPath, "utf8");
  const cargoLockText = readFileSync(cargoLockPath, "utf8");
  const cargoManifestText = readFileSync(cargoManifestPath, "utf8");
  const nodePackages = parseNodePackages(packageLockText);
  const cargoLockPackages = parseCargoLock(cargoLockText);
  const workspacePackage = parseCargoWorkspacePackage(cargoManifestText);
  const metadataResults = cargoMetadataTargets.map(readCargoMetadata);
  const rustPackages = mergeRustPackages(
    cargoLockPackages,
    metadataResults,
    workspacePackage,
  );

  const document = renderDocument({
    packageLockText,
    cargoLockText,
    nodePackages,
    rustPackages,
    metadataResults,
  });
  writeFileSync(outputPath, document, "utf8");
  process.stdout.write(
    `Generated ${relative(repositoryRoot, outputPath)} with ${nodePackages.length} Node entries and ${rustPackages.length} Rust entries.\n`,
  );
}

main();
