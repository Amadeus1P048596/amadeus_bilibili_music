#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import {
  basename,
  dirname as pathDirname,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = pathDirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "..");
const inventoryPath = resolve(
  repositoryRoot,
  "docs/third-party-license-inventory.md",
);
const outputPath = resolve(
  repositoryRoot,
  "docs/third-party-notices-coverage.md",
);
const packageLockPath = resolve(repositoryRoot, "app/package-lock.json");
const nodeModulesRoot = resolve(repositoryRoot, "app/node_modules");
const cargoHome = process.env.CARGO_HOME
  ? resolve(process.env.CARGO_HOME)
  : resolve(homedir(), ".cargo");
const cargoRegistrySourcesRoot = resolve(cargoHome, "registry/src");

const noticeFileNamePattern =
  /^(?:LICENSE|LICENCE|COPYING|NOTICE|COPYRIGHT)(?:$|[._-])/iu;
const excludedDirectoryNames = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  "target",
]);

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

function parseGeneratedTableRow(line) {
  if (!line.startsWith("| ") || !line.endsWith(" |")) return null;
  return line
    .slice(2, -2)
    .split(" | ")
    .map((cell) => (cell === "—" ? null : cell.replaceAll("\\|", "|")));
}

function parseGeneratedInventory(inventoryText) {
  const lines = inventoryText.split(/\r?\n/u);
  const targetStatusHeadingIndex = lines.indexOf("### Cargo metadata 目标状态");
  const nodeHeadingIndex = lines.indexOf("## Node 锁定包");
  const rustHeadingIndex = lines.indexOf("## Rust 锁定包");
  const limitsHeadingIndex = lines.indexOf("## 解释限制");
  if (
    targetStatusHeadingIndex < 0 ||
    nodeHeadingIndex < 0 ||
    rustHeadingIndex < 0 ||
    limitsHeadingIndex < 0 ||
    !(nodeHeadingIndex < rustHeadingIndex && rustHeadingIndex < limitsHeadingIndex)
  ) {
    throw new Error("The generated inventory tables were not found.");
  }

  const tableRows = (startIndex, endIndex, expectedColumns) =>
    lines
      .slice(startIndex, endIndex)
      .map(parseGeneratedTableRow)
      .filter(
        (row) =>
          row !== null &&
          row.length === expectedColumns &&
          row[0] !== "名称" &&
          row[0] !== "---",
      );

  const nodePackages = tableRows(nodeHeadingIndex + 1, rustHeadingIndex, 6).map(
    ([name, version, license, licenseFile, source, lockPath]) => ({
      ecosystem: "Node",
      name,
      version,
      license,
      licenseFile,
      source,
      lockPath,
      scope: "package-lock",
    }),
  );
  const rustPackages = tableRows(
    rustHeadingIndex + 1,
    limitsHeadingIndex,
    7,
  ).map(
    ([name, version, license, licenseFile, source, targets, inCargoLock]) => ({
      ecosystem: "Rust",
      name,
      version,
      license,
      licenseFile,
      source,
      targets: targets ? targets.split(", ").sort(compareText) : [],
      inCargoLock: inCargoLock === "是",
      scope: targets ? "selected-target" : "cargo-lock-only",
    }),
  );

  if (nodePackages.length === 0 || rustPackages.length === 0) {
    throw new Error("The generated inventory contained an empty package table.");
  }

  const targetStatusEndIndex = lines.findIndex(
    (line, lineIndex) =>
      lineIndex > targetStatusHeadingIndex && line.startsWith("目标状态只说明"),
  );
  if (targetStatusEndIndex < 0) {
    throw new Error("The generated inventory target status boundary was not found.");
  }
  const targetStatuses = tableRows(
    targetStatusHeadingIndex + 1,
    targetStatusEndIndex,
    4,
  )
    .filter(([target]) => target !== "目标")
    .map(([target, status, packages, diagnostic]) => ({
      target,
      status,
      packages,
      diagnostic,
    }));
  if (targetStatuses.length === 0) {
    throw new Error("The generated inventory contained no Cargo target status.");
  }

  return { nodePackages, rustPackages, targetStatuses };
}

function addNodeLockMetadata(nodePackages) {
  const packageLock = JSON.parse(readFileSync(packageLockPath, "utf8"));
  if (!packageLock.packages || typeof packageLock.packages !== "object") {
    throw new Error("package-lock.json does not contain a packages map.");
  }

  return nodePackages.map((packageRecord) => {
    const lockEntry = packageLock.packages[packageRecord.lockPath];
    if (!lockEntry || typeof lockEntry !== "object") {
      throw new Error(
        `package-lock entry missing for inventory path: ${packageRecord.lockPath}`,
      );
    }
    return {
      ...packageRecord,
      optional: lockEntry.optional === true,
      developmentOnly: lockEntry.dev === true,
      operatingSystems: Array.isArray(lockEntry.os)
        ? [...lockEntry.os].sort(compareText)
        : [],
      processorArchitectures: Array.isArray(lockEntry.cpu)
        ? [...lockEntry.cpu].sort(compareText)
        : [],
    };
  });
}

function isPathInside(rootPath, candidatePath) {
  const candidateRelativePath = relative(rootPath, candidatePath);
  return (
    candidateRelativePath === "" ||
    (candidateRelativePath !== ".." &&
      !candidateRelativePath.startsWith(`..${sep}`) &&
      !candidateRelativePath.startsWith("../"))
  );
}

function safeDirectoryEntries(directoryPath) {
  try {
    return readdirSync(directoryPath, { withFileTypes: true }).sort((left, right) =>
      compareText(left.name, right.name),
    );
  } catch (error) {
    return { errorCode: error.code ?? "UNKNOWN" };
  }
}

function manifestDeclaredNodeNoticeFiles(packageRoot) {
  const packageJsonPath = resolve(packageRoot, "package.json");
  if (!existsSync(packageJsonPath)) return [];

  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
    return [packageJson.license_file, packageJson.licenseFile].filter(
      (value) => typeof value === "string" && value !== "",
    );
  } catch {
    return [];
  }
}

function parseTomlString(rawValue) {
  try {
    return JSON.parse(rawValue);
  } catch {
    return null;
  }
}

function manifestDeclaredCargoNoticeFiles(packageRoot) {
  const cargoManifestPath = resolve(packageRoot, "Cargo.toml");
  if (!existsSync(cargoManifestPath)) return [];

  try {
    const cargoManifest = readFileSync(cargoManifestPath, "utf8");
    const packageSection = /^\[package\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/mu.exec(
      cargoManifest,
    )?.[1];
    if (!packageSection) return [];
    const declaration = /^(?:license-file|license_file)\s*=\s*("(?:[^"\\]|\\.)*")\s*$/mu.exec(
      packageSection,
    )?.[1];
    const declaredPath = declaration ? parseTomlString(declaration) : null;
    return declaredPath ? [declaredPath] : [];
  } catch {
    return [];
  }
}

function inventoryDeclaredNoticeFiles(packageRecord) {
  if (!packageRecord.licenseFile) return [];
  if (packageRecord.licenseFile.startsWith("package-relative:")) {
    return [packageRecord.licenseFile.slice("package-relative:".length)];
  }
  return [packageRecord.licenseFile];
}

function safeDeclaredPath(packageRoot, declaredPath) {
  const candidatePath = resolve(packageRoot, declaredPath);
  return isPathInside(packageRoot, candidatePath) ? candidatePath : null;
}

function readNoticeText(filePath, packageRoot, discoveryReasons) {
  const packageRelativePath = relative(packageRoot, filePath).split(sep).join("/");
  let fileBytes;
  try {
    const fileStat = lstatSync(filePath);
    if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
      return {
        kind: "unreadable",
        path: packageRelativePath,
        diagnostic: fileStat.isSymbolicLink() ? "symbolic-link" : "not-a-regular-file",
      };
    }
    fileBytes = readFileSync(filePath);
  } catch (error) {
    return {
      kind: "unreadable",
      path: packageRelativePath,
      diagnostic: error.code ?? "READ_ERROR",
    };
  }

  if (fileBytes.includes(0)) {
    return {
      kind: "unreadable",
      path: packageRelativePath,
      diagnostic: "contains-nul-byte",
    };
  }

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(fileBytes);
  } catch {
    return {
      kind: "unreadable",
      path: packageRelativePath,
      diagnostic: "not-utf8-text",
    };
  }

  return {
    kind: "text",
    path: packageRelativePath,
    bytes: fileBytes.length,
    sha256: sha256(fileBytes),
    discoveryReasons: [...discoveryReasons].sort(compareText),
  };
}

function discoverNoticeFiles(packageRoot, declaredPaths) {
  const candidatesByAbsolutePath = new Map();
  const unsafeDeclaredPaths = [];
  const missingDeclaredPaths = [];
  const traversalErrors = [];

  const addCandidate = (filePath, reason) => {
    const reasons = candidatesByAbsolutePath.get(filePath) ?? new Set();
    reasons.add(reason);
    candidatesByAbsolutePath.set(filePath, reasons);
  };

  for (const declaredPath of [...new Set(declaredPaths)].sort(compareText)) {
    const candidatePath = safeDeclaredPath(packageRoot, declaredPath);
    if (!candidatePath) {
      unsafeDeclaredPaths.push(declaredPath);
    } else if (!existsSync(candidatePath)) {
      missingDeclaredPaths.push(declaredPath);
    } else {
      addCandidate(candidatePath, "manifest-or-inventory-declared");
    }
  }

  const visitDirectory = (directoryPath) => {
    const directoryEntries = safeDirectoryEntries(directoryPath);
    if (!Array.isArray(directoryEntries)) {
      traversalErrors.push({
        path: relative(packageRoot, directoryPath).split(sep).join("/") || ".",
        diagnostic: directoryEntries.errorCode,
      });
      return;
    }

    for (const directoryEntry of directoryEntries) {
      const entryPath = resolve(directoryPath, directoryEntry.name);
      if (!isPathInside(packageRoot, entryPath)) continue;
      if (directoryEntry.isSymbolicLink()) continue;
      if (directoryEntry.isDirectory()) {
        if (!excludedDirectoryNames.has(directoryEntry.name)) {
          visitDirectory(entryPath);
        }
        continue;
      }
      if (directoryEntry.isFile() && noticeFileNamePattern.test(basename(entryPath))) {
        addCandidate(entryPath, "recognized-filename");
      }
    }
  };

  visitDirectory(packageRoot);

  const discoveredFiles = [...candidatesByAbsolutePath.entries()]
    .map(([filePath, reasons]) => readNoticeText(filePath, packageRoot, reasons))
    .sort(
      (left, right) =>
        compareText(left.path, right.path) ||
        compareText(left.sha256 ?? "", right.sha256 ?? ""),
    );

  return {
    textFiles: discoveredFiles.filter((fileRecord) => fileRecord.kind === "text"),
    unreadableFiles: discoveredFiles.filter(
      (fileRecord) => fileRecord.kind === "unreadable",
    ),
    unsafeDeclaredPaths,
    missingDeclaredPaths,
    traversalErrors,
  };
}

function cargoRegistrySourceRoots() {
  if (!existsSync(cargoRegistrySourcesRoot)) return [];
  const entries = safeDirectoryEntries(cargoRegistrySourcesRoot);
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => resolve(cargoRegistrySourcesRoot, entry.name))
    .sort(compareText);
}

function localCargoPackageDirectories(packageRecord, registrySourceRoots) {
  if (!packageRecord.source?.startsWith("registry+")) {
    return { status: "unsupported-source", directories: [] };
  }

  const expectedDirectoryName = `${packageRecord.name}-${packageRecord.version}`;
  const directories = registrySourceRoots
    .map((registryRoot) => resolve(registryRoot, expectedDirectoryName))
    .filter((packageRoot) => existsSync(packageRoot))
    .sort(compareText);
  return {
    status: directories.length === 0 ? "missing" : "found",
    directories,
  };
}

function mergeDiscoveryResults(results) {
  const textFilesByIdentity = new Map();
  const unreadableFilesByIdentity = new Map();
  const unsafeDeclaredPaths = new Set();
  const missingDeclaredPaths = new Set();
  const traversalErrors = new Map();

  for (const result of results) {
    for (const fileRecord of result.textFiles) {
      const identity = `${fileRecord.path}\u0000${fileRecord.sha256}`;
      const existing = textFilesByIdentity.get(identity);
      if (existing) {
        existing.localCopies += 1;
        for (const reason of fileRecord.discoveryReasons) {
          existing.discoveryReasons.add(reason);
        }
      } else {
        textFilesByIdentity.set(identity, {
          ...fileRecord,
          discoveryReasons: new Set(fileRecord.discoveryReasons),
          localCopies: 1,
        });
      }
    }
    for (const fileRecord of result.unreadableFiles) {
      const identity = `${fileRecord.path}\u0000${fileRecord.diagnostic}`;
      unreadableFilesByIdentity.set(identity, fileRecord);
    }
    for (const declaredPath of result.unsafeDeclaredPaths) {
      unsafeDeclaredPaths.add(declaredPath);
    }
    for (const declaredPath of result.missingDeclaredPaths) {
      missingDeclaredPaths.add(declaredPath);
    }
    for (const traversalError of result.traversalErrors) {
      traversalErrors.set(
        `${traversalError.path}\u0000${traversalError.diagnostic}`,
        traversalError,
      );
    }
  }

  return {
    textFiles: [...textFilesByIdentity.values()]
      .map((fileRecord) => ({
        ...fileRecord,
        discoveryReasons: [...fileRecord.discoveryReasons].sort(compareText),
      }))
      .sort((left, right) => compareText(left.path, right.path)),
    unreadableFiles: [...unreadableFilesByIdentity.values()].sort((left, right) =>
      compareText(left.path, right.path),
    ),
    unsafeDeclaredPaths: [...unsafeDeclaredPaths].sort(compareText),
    missingDeclaredPaths: [...missingDeclaredPaths].sort(compareText),
    traversalErrors: [...traversalErrors.values()].sort((left, right) =>
      compareText(left.path, right.path),
    ),
  };
}

function discoverNodePackageNotices(packageRecord) {
  const packageRoot = resolve(repositoryRoot, "app", packageRecord.lockPath);
  if (!isPathInside(nodeModulesRoot, packageRoot)) {
    return {
      ...packageRecord,
      directoryStatus: "unsafe-lock-path",
      localDirectoryCount: 0,
      ...mergeDiscoveryResults([]),
    };
  }
  if (!existsSync(packageRoot)) {
    return {
      ...packageRecord,
      directoryStatus: "missing",
      localDirectoryCount: 0,
      ...mergeDiscoveryResults([]),
    };
  }

  const declaredPaths = [
    ...inventoryDeclaredNoticeFiles(packageRecord),
    ...manifestDeclaredNodeNoticeFiles(packageRoot),
  ];
  return {
    ...packageRecord,
    directoryStatus: "found",
    localDirectoryCount: 1,
    ...discoverNoticeFiles(packageRoot, declaredPaths),
  };
}

function discoverRustPackageNotices(packageRecord, registrySourceRoots) {
  const localPackages = localCargoPackageDirectories(
    packageRecord,
    registrySourceRoots,
  );
  if (localPackages.directories.length === 0) {
    return {
      ...packageRecord,
      directoryStatus: localPackages.status,
      localDirectoryCount: 0,
      ...mergeDiscoveryResults([]),
    };
  }

  const discoveryResults = localPackages.directories.map((packageRoot) => {
    const declaredPaths = [
      ...inventoryDeclaredNoticeFiles(packageRecord),
      ...manifestDeclaredCargoNoticeFiles(packageRoot),
    ];
    return discoverNoticeFiles(packageRoot, declaredPaths);
  });
  return {
    ...packageRecord,
    directoryStatus: "found",
    localDirectoryCount: localPackages.directories.length,
    ...mergeDiscoveryResults(discoveryResults),
  };
}

function countNoticeTextFiles(packages) {
  return packages.reduce(
    (total, packageRecord) => total + packageRecord.textFiles.length,
    0,
  );
}

function coverageSummary(packages) {
  return {
    packages: packages.length,
    directoriesFound: packages.filter(
      (packageRecord) => packageRecord.directoryStatus === "found",
    ).length,
    packagesWithText: packages.filter(
      (packageRecord) => packageRecord.textFiles.length > 0,
    ).length,
    packagesWithoutText: packages.filter(
      (packageRecord) =>
        packageRecord.directoryStatus === "found" &&
        packageRecord.textFiles.length === 0,
    ).length,
    directoriesMissing: packages.filter(
      (packageRecord) => packageRecord.directoryStatus === "missing",
    ).length,
    textFiles: countNoticeTextFiles(packages),
    unreadableFiles: packages.reduce(
      (total, packageRecord) => total + packageRecord.unreadableFiles.length,
      0,
    ),
  };
}

function renderFileEvidence(packageRecord) {
  if (packageRecord.textFiles.length === 0) return "—";
  return packageRecord.textFiles
    .map(
      (fileRecord) =>
        `${fileRecord.path} (${fileRecord.bytes} B, sha256:${fileRecord.sha256}, ${fileRecord.discoveryReasons.join("+")}${fileRecord.localCopies > 1 ? `, local-copies:${fileRecord.localCopies}` : ""})`,
    )
    .join("<br>");
}

function renderNodeLockScope(packageRecord) {
  const facts = [];
  if (packageRecord.optional) facts.push("optional");
  if (packageRecord.developmentOnly) facts.push("dev");
  if (packageRecord.operatingSystems.length > 0) {
    facts.push(`os=${packageRecord.operatingSystems.join(",")}`);
  }
  if (packageRecord.processorArchitectures.length > 0) {
    facts.push(`cpu=${packageRecord.processorArchitectures.join(",")}`);
  }
  return facts.length === 0 ? "通用/未标注" : facts.join("; ");
}

function renderDiscoveryIssues(packageRecord) {
  const issues = [];
  for (const fileRecord of packageRecord.unreadableFiles) {
    issues.push(`${fileRecord.path}:${fileRecord.diagnostic}`);
  }
  for (const declaredPath of packageRecord.unsafeDeclaredPaths) {
    issues.push(`unsafe-declared-path:${declaredPath}`);
  }
  for (const declaredPath of packageRecord.missingDeclaredPaths) {
    issues.push(`missing-declared-path:${declaredPath}`);
  }
  for (const traversalError of packageRecord.traversalErrors) {
    issues.push(`scan:${traversalError.path}:${traversalError.diagnostic}`);
  }
  return issues.length === 0 ? null : issues.sort(compareText).join("<br>");
}

function renderReport(
  inventoryText,
  nodePackages,
  rustPackages,
  targetStatuses,
) {
  const selectedRustPackages = rustPackages.filter(
    (packageRecord) => packageRecord.scope === "selected-target",
  );
  const cargoLockOnlyPackages = rustPackages.filter(
    (packageRecord) => packageRecord.scope === "cargo-lock-only",
  );
  const nodeSummary = coverageSummary(nodePackages);
  const selectedRustSummary = coverageSummary(selectedRustPackages);
  const cargoLockOnlySummary = coverageSummary(cargoLockOnlyPackages);
  const allSummary = coverageSummary([...nodePackages, ...rustPackages]);
  const missingOptionalPlatformNodePackages = nodePackages.filter(
    (packageRecord) =>
      packageRecord.directoryStatus === "missing" &&
      packageRecord.optional &&
      (packageRecord.operatingSystems.length > 0 ||
        packageRecord.processorArchitectures.length > 0),
  ).length;
  const unavailableTargets = targetStatuses.filter(
    (targetStatus) => targetStatus.status !== "可用",
  );
  const targetEvidenceSentence =
    unavailableTargets.length === 0
      ? "inventory 中记录的 Cargo metadata 目标当前均可离线解析。"
      : `inventory 中仍有不可用的 Cargo metadata 目标：${unavailableTargets.map((targetStatus) => targetStatus.target).join("、")}。`;

  const lines = [
    "# 第三方许可与通知文本覆盖报告",
    "",
    "> 本文由 `scripts/generate-third-party-notices.mjs` 确定性生成。它只记录本机依赖目录中实际存在、",
    "> 文件名命中固定规则或被包清单明确声明、且可按 UTF-8 读取的文本证据。本文不是法律意见，",
    "> 不建立许可证 allow/deny 策略，也不选择 Amadeus 自身许可证。",
    "",
    "## 输入与发现规则",
    "",
    "从工程根目录运行 `node scripts/generate-third-party-notices.mjs` 重新生成本文。脚本不下载依赖。",
    "",
    `- 输入 \`docs/third-party-license-inventory.md\` SHA-256：\`${sha256(inventoryText)}\`。`,
    "- Node 目录只按 inventory 中的 package-lock 路径定位；不会搜索未锁定 npm 包。",
    "- Rust 目录只按 inventory 的 `name@version` 在本机 Cargo registry source roots 中精确定位；输出不保存 registry root、用户名或绝对路径。",
    "- 固定文件名规则：`LICENSE*`、`LICENCE*`、`COPYING*`、`NOTICE*`、`COPYRIGHT*`。",
    "- 除固定文件名外，只接受包内 `package.json`/`Cargo.toml` 或 inventory 明确声明的 `license_file`。",
    "- 符号链接、非普通文件、含 NUL 或非 UTF-8 文件不合并为文本，只记录诊断。",
    "- 文件证据只输出包内相对路径、字节数与原始字节 SHA-256。",
    "",
    "## 为什么没有生成 THIRD_PARTY_NOTICES",
    "",
    `本次只生成覆盖报告，没有拼接 \`THIRD_PARTY_NOTICES\`：${targetEvidenceSentence}`,
    `仍有 ${cargoLockOnlySummary.packages} 个 Rust 包仅存在于 Cargo.lock、没有成功目标归属；在已解析目标范围内，也有 ${selectedRustSummary.packagesWithoutText} 个本地 Rust 包未发现候选文本，`,
    `Node 锁定表中另有 ${nodeSummary.directoriesMissing} 个本机未安装条目（其中 ${missingOptionalPlatformNodePackages} 个由锁文件明确标为 optional 且限定 OS/CPU）和 ${nodeSummary.packagesWithoutText} 个本地存在但未发现候选文本的条目。当前文本集合不能证明 notices 完整，`,
    "直接合并会制造“已经完整收录”的错误印象。这个决定只反映当前证据完整性，不是许可证政策或法律结论。",
    "",
    "## 覆盖摘要",
    "",
    "| 范围 | 包条目 | 本地目录存在 | 至少一个文本证据 | 本地存在但未发现文本 | 本地目录缺失 | 文本文件 | 不可读取候选 |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    `| Node package-lock | ${nodeSummary.packages} | ${nodeSummary.directoriesFound} | ${nodeSummary.packagesWithText} | ${nodeSummary.packagesWithoutText} | ${nodeSummary.directoriesMissing} | ${nodeSummary.textFiles} | ${nodeSummary.unreadableFiles} |`,
    `| Rust：成功 metadata 目标依赖 | ${selectedRustSummary.packages} | ${selectedRustSummary.directoriesFound} | ${selectedRustSummary.packagesWithText} | ${selectedRustSummary.packagesWithoutText} | ${selectedRustSummary.directoriesMissing} | ${selectedRustSummary.textFiles} | ${selectedRustSummary.unreadableFiles} |`,
    `| Rust：仅 Cargo.lock、目标未归属 | ${cargoLockOnlySummary.packages} | ${cargoLockOnlySummary.directoriesFound} | ${cargoLockOnlySummary.packagesWithText} | ${cargoLockOnlySummary.packagesWithoutText} | ${cargoLockOnlySummary.directoriesMissing} | ${cargoLockOnlySummary.textFiles} | ${cargoLockOnlySummary.unreadableFiles} |`,
    `| 合计 | ${allSummary.packages} | ${allSummary.directoriesFound} | ${allSummary.packagesWithText} | ${allSummary.packagesWithoutText} | ${allSummary.directoriesMissing} | ${allSummary.textFiles} | ${allSummary.unreadableFiles} |`,
    "",
    "## 问题卡片",
    "",
    "### 问题 #1：Cargo.lock-only 包没有成功目标归属",
    "",
    "**模块：** 第三方 notices",
    "",
    `**缺失信息：** inventory 中有 ${cargoLockOnlySummary.packages} 个 Cargo.lock-only 包没有出现在任何成功解析的目标依赖图中。${unavailableTargets.length > 0 ? `另有 ${unavailableTargets.length} 个目标 metadata 不可用。` : "已记录目标 metadata 当前均可用。"}`,
    "",
    "**已检索内容：** 已扫描当前本机 Cargo registry 中可精确匹配的包目录，但本地存在不等于某目标实际选中。",
    "",
    "**需要确认：** 发布目标集合冻结后，仅以该目标的完整依赖图生成目标级 notices；若 inventory 中出现不可用目标，应先在依赖完整的目标环境重新生成。",
    "",
    "**影响范围：** 目标级 notices 范围；不影响本报告中的文件哈希事实。",
    "",
    "### 问题 #2：未发现候选文件不代表没有通知义务",
    "",
    "**模块：** 第三方 notices",
    "",
    "**缺失信息：** 部分本地包目录没有命中固定文件名，也没有 manifest/inventory 声明的 license_file。",
    "",
    "**已检索内容：** 没有根据 license 字段、项目惯例或标准文件名之外的文件内容做猜测。",
    "",
    "**需要确认：** 后续如需完整 notices，应从上游发布源或包注册表补充权威文本，再以可审计方式纳入。",
    "",
    "**影响范围：** 候选文本覆盖率；不改变 inventory 已记录的 license 字段。",
    "",
    "## Node 包文件证据",
    "",
    "| 名称 | 版本 | license | package-lock 范围事实 | 本地目录 | 文本证据 | 发现问题 | package-lock 路径 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...nodePackages.map(
      (packageRecord) =>
        `| ${markdownCell(packageRecord.name)} | ${markdownCell(packageRecord.version)} | ${markdownCell(packageRecord.license)} | ${markdownCell(renderNodeLockScope(packageRecord))} | ${markdownCell(packageRecord.directoryStatus)} | ${markdownCell(renderFileEvidence(packageRecord))} | ${markdownCell(renderDiscoveryIssues(packageRecord))} | ${markdownCell(packageRecord.lockPath)} |`,
    ),
    "",
    "## Rust 包文件证据",
    "",
    "| 名称 | 版本 | license | 范围 | 成功解析目标 | 本地目录 | 本地目录副本数 | 文本证据 | 发现问题 |",
    "| --- | --- | --- | --- | --- | --- | ---: | --- | --- |",
    ...rustPackages.map(
      (packageRecord) =>
        `| ${markdownCell(packageRecord.name)} | ${markdownCell(packageRecord.version)} | ${markdownCell(packageRecord.license)} | ${packageRecord.scope === "selected-target" ? "成功 metadata 目标依赖" : "仅 Cargo.lock、目标未归属"} | ${markdownCell(packageRecord.targets.join(", "))} | ${markdownCell(packageRecord.directoryStatus)} | ${packageRecord.localDirectoryCount} | ${markdownCell(renderFileEvidence(packageRecord))} | ${markdownCell(renderDiscoveryIssues(packageRecord))} |`,
    ),
    "",
    "## 解释限制",
    "",
    "- 文件名命中只证明本地包中存在候选文本，不判断它是否必须展示、如何组合或是否满足再分发义务。",
    "- 同一文本的 SHA-256 可用于去重核对，但本报告没有跨包合并版权归属。",
    "- Cargo registry 本地缓存可能包含未被当前目标选择的包，因此报告单独保留 Cargo.lock-only 范围。",
    "- Node 的 optional、dev、OS 与 CPU 标记直接来自 package-lock；本地缺失的跨平台可选包不能据此推断最终 bundle 是否包含，需在对应发布目标重新安装并生成报告。",
    "- 只有在具体发布目标依赖闭包完整、问题卡关闭后，才有足够事实决定是否机械生成候选 notices；生成成功本身仍不代表法律合规。",
    "",
  ];

  return lines.join("\n");
}

function main() {
  const inventoryText = readFileSync(inventoryPath, "utf8");
  const inventory = parseGeneratedInventory(inventoryText);
  const registrySourceRoots = cargoRegistrySourceRoots();
  const nodePackages = addNodeLockMetadata(inventory.nodePackages).map(
    discoverNodePackageNotices,
  );
  const rustPackages = inventory.rustPackages.map((packageRecord) =>
    discoverRustPackageNotices(packageRecord, registrySourceRoots),
  );
  const report = renderReport(
    inventoryText,
    nodePackages,
    rustPackages,
    inventory.targetStatuses,
  );
  writeFileSync(outputPath, report, "utf8");
  process.stdout.write(
    `Generated ${relative(repositoryRoot, outputPath)} from ${nodePackages.length} Node and ${rustPackages.length} Rust locked entries.\n`,
  );
}

main();
