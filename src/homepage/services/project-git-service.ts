import { App, FileSystemAdapter, Platform } from "obsidian";
import type { SnapshotDiff } from "./snapshot-diff";

export interface ProjectGitCommit {
  hash: string;
  shortHash: string;
  timestamp: number;
  /** 提交标题（检查点名） */
  message: string;
  /** 提交备注说明（body） */
  body: string;
}

export type ProjectGitFileStatus = "M" | "U" | "D";

export interface ProjectGitChangedFile {
  path: string;
  status: ProjectGitFileStatus;
}

export interface ProjectGitState {
  available: boolean;
  initialized: boolean;
  archived: boolean;
  stagedFiles: string[];
  unstagedFiles: string[];
  pendingFiles?: ProjectGitChangedFile[];
  commits: ProjectGitCommit[];
  reason?: string;
}

export interface ProjectGitDiffResult extends SnapshotDiff {
  available: boolean;
  label: string;
  reason?: string;
}

interface GitRuntime {
  vaultBasePath: string;
  existsSync(target: string): boolean;
  readFileSync(target: string): string;
  writeFileSync(target: string, content: string): void;
  resolve(...parts: string[]): string;
  relative(from: string, to: string): string;
  execGit(args: string[], cwd: string): Promise<{ stdout: string; stderr: string }>;
}

interface FsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string, enc: "utf8"): string;
  writeFileSync(p: string, content: string, enc: "utf8"): void;
}
interface PathLike {
  resolve(...parts: string[]): string;
  relative(from: string, to: string): string;
}
interface ChildProcessLike {
  execFile(
    file: string,
    args: string[],
    options: { cwd: string; maxBuffer: number; timeout: number; encoding: "utf8"; windowsHide: boolean },
    callback: (error: (Error & { stderr?: string; code?: string | number }) | null, stdout: string, stderr: string) => void,
  ): void;
}

export type GitEnvironmentStatus = "ok" | "missing" | "error" | "unsupported";

export interface GitEnvironmentCheck {
  status: GitEnvironmentStatus;
  version?: string;
  execPath?: string;
  detail: string;
  installUrl: string;
  installCommand?: string;
  installHint: string;
  platform: "macos" | "windows" | "linux" | "mobile";
}

interface GitExecError extends Error {
  code?: string | number;
  stderr?: string;
}

function getGitInstallInfo(): Pick<GitEnvironmentCheck, "platform" | "installUrl" | "installCommand" | "installHint"> {
  if (!Platform?.isDesktopApp) {
    return {
      platform: "mobile",
      installUrl: "https://git-scm.com/downloads",
      installHint: "移动端暂不支持调用本机 Git，仅桌面端可用。",
    };
  }
  if (Platform.isMacOS) {
    return {
      platform: "macos",
      installUrl: "https://git-scm.com/download/mac",
      installCommand: "xcode-select --install",
      installHint: "可点击「安装 Git」前往官网下载，或在终端执行 xcode-select --install。",
    };
  }
  if (Platform.isWin) {
    return {
      platform: "windows",
      installUrl: "https://git-scm.com/download/win",
      installHint: "请下载安装 Git for Windows；安装完成后点击「重新检测」（若仍未识别请重启 Obsidian）。",
    };
  }
  return {
    platform: "linux",
    installUrl: "https://git-scm.com/download/linux",
    installHint: "请通过系统包管理器安装 git 后点击「重新检测」。",
  };
}

function isMissingGitError(error: unknown): boolean {
  const err = error as Partial<GitExecError> | null;
  if (err?.code === "ENOENT") return true;
  const text = `${err?.stderr ?? ""}\n${err?.message ?? ""}\n${String(error ?? "")}`;
  return /\bENOENT\b|command not found|不是内部或外部命令|not recognized as an internal or external command|xcode-select:\s*note|xcrun:\s*error|invalid active developer path/i.test(text);
}

/**
 * 检测本机 Git 是否已安装且功能正常。
 * 执行 `git --version` 与只读的 `git --exec-path`，不会修改仓库文件。
 */
export async function detectGitEnvironment(app: App, runtimeOverride?: GitRuntime): Promise<GitEnvironmentCheck> {
  const installInfo = getGitInstallInfo();
  const runtime = runtimeOverride ?? createDesktopRuntime(app);
  if (!runtime) {
    if (!Platform?.isDesktopApp) {
      return {
        status: "unsupported",
        detail: "当前平台不支持本机 Git（仅桌面端可用）",
        ...installInfo,
      };
    }
    return {
      status: "error",
      detail: "无法访问桌面端本地进程接口，Git 检测不可用",
      ...installInfo,
    };
  }

  let versionLine = "";
  try {
    const versionRes = await runtime.execGit(["--version"], runtime.vaultBasePath);
    versionLine = (versionRes.stdout || versionRes.stderr || "").trim();
  } catch (error) {
    if (isMissingGitError(error)) {
      return {
        status: "missing",
        detail: "未检测到本机 Git 环境",
        ...installInfo,
      };
    }
    const errText = error instanceof Error ? error.message : String(error);
    return {
      status: "error",
      detail: `Git 执行异常：${errText || "未知错误"}`,
      ...installInfo,
    };
  }

  if (/xcode-select:\s*note|xcrun:\s*error|invalid active developer path/i.test(versionLine)) {
    return {
      status: "missing",
      detail: "检测到 macOS Git 占位工具，尚未安装命令行工具",
      ...installInfo,
    };
  }

  const versionMatch = versionLine.match(/git version\s+\S+/i);
  if (!versionMatch) {
    return {
      status: "error",
      detail: `Git 返回结果异常：${versionLine.slice(0, 120) || "空输出"}`,
      ...installInfo,
    };
  }

  try {
    const execPathRes = await runtime.execGit(["--exec-path"], runtime.vaultBasePath);
    const execPath = (execPathRes.stdout || "").trim();
    if (!execPath) {
      return {
        status: "error",
        version: versionMatch[0],
        detail: "Git 组件自检失败：未返回 --exec-path",
        ...installInfo,
      };
    }
    return {
      status: "ok",
      version: versionMatch[0],
      execPath,
      detail: "本机 Git 功能正常，可用于项目检查点",
      ...installInfo,
    };
  } catch (error) {
    const errText = error instanceof Error ? error.message : String(error);
    return {
      status: "error",
      version: versionMatch[0],
      detail: `Git 组件自检异常：${errText || "未知错误"}`,
      ...installInfo,
    };
  }
}

const MAX_DIFF_PREVIEW = 200;
const COMMIT_HASH_RE = /^[0-9a-f]{4,40}$/i;
const IGNORE_START = "# >>> ZENdian managed ignore >>>";
const IGNORE_END = "# <<< ZENdian managed ignore <<<";
export const DEFAULT_PROJECT_GITIGNORE = [
  ".DS_Store",
  "Thumbs.db",
  "desktop.ini",
  "*.zip",
  "*.tmp",
  "*.swp",
  "~$*",
] as const;

function createDesktopRuntime(app: App): GitRuntime | null {
  if (!Platform?.isDesktopApp || typeof FileSystemAdapter !== "function" || !(app.vault.adapter instanceof FileSystemAdapter)) return null;
  const g = globalThis as unknown as { require?: (id: string) => unknown; window?: { require?: (id: string) => unknown } };
  const req = g.window?.require ?? g.require;
  if (!req) return null;
  try {
    const fs = req("fs") as FsLike;
    const nodePath = req("path") as PathLike;
    const cp = req("child_process") as ChildProcessLike;
    if (!fs?.existsSync || !fs?.readFileSync || !fs?.writeFileSync || !nodePath?.resolve || !cp?.execFile) return null;
    return {
      vaultBasePath: app.vault.adapter.getBasePath(),
      existsSync: (t) => fs.existsSync(t),
      readFileSync: (t) => fs.readFileSync(t, "utf8"),
      writeFileSync: (t, content) => fs.writeFileSync(t, content, "utf8"),
      resolve: (...p) => nodePath.resolve(...p),
      relative: (a, b) => nodePath.relative(a, b),
      execGit: (args, cwd) => new Promise((resolve, reject) => {
        cp.execFile(
          "git",
          args,
          { cwd, maxBuffer: 2 * 1024 * 1024, timeout: 15000, encoding: "utf8", windowsHide: true },
          (err, stdout, stderr) => {
            if (err) {
              const wrapped = new Error((stderr || err.stderr || err.message || "").trim() || "git 执行失败") as GitExecError;
              wrapped.code = err.code;
              wrapped.stderr = stderr || err.stderr;
              reject(wrapped);
            } else {
              resolve({ stdout: stdout ?? "", stderr: stderr ?? "" });
            }
          },
        );
      }),
    };
  } catch {
    return null;
  }
}

function normalizeProjectPath(input: string): string | null {
  const clean = input.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!clean || /[\x00-\x1f:]/.test(clean)) return null;
  const parts = clean.split("/");
  return parts.some((p) => !p || p === "." || p === "..") ? null : parts.join("/");
}

function resolveProjectAbs(runtime: GitRuntime, projectPath: string): string | null {
  const clean = normalizeProjectPath(projectPath);
  if (!clean) return null;
  const vaultAbs = runtime.resolve(runtime.vaultBasePath);
  const projectAbs = runtime.resolve(vaultAbs, clean);
  const rel = runtime.relative(vaultAbs, projectAbs);
  if (!rel || rel.startsWith("..") || rel.startsWith("/") || /^[a-zA-Z]:/.test(rel)) return null;
  return projectAbs;
}

export interface ProjectGitOptions {
  enabled: boolean;
  autoStage: boolean;
  autoStageDelaySeconds: number;
  defaultIgnore: string[];
}

export function parseGitIgnoreList(raw?: string | readonly string[]): string[] {
  if (!raw) return [];
  const items = typeof raw === "string" ? raw.split(/[\r\n,]+/) : raw;
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

/** 仅维护受管区块，绝不覆盖用户在 .gitignore 中手写的规则。 */
function syncManagedGitignore(
  runtime: GitRuntime,
  projectAbs: string,
  extraPatterns?: readonly string[],
  defaultPatterns?: readonly string[],
): void {
  const baseDefaults = defaultPatterns && defaultPatterns.length > 0 ? defaultPatterns : DEFAULT_PROJECT_GITIGNORE;
  const patterns = Array.from(new Set([
    ...baseDefaults,
    ...(extraPatterns ?? []).map((p) => p.trim()).filter(Boolean),
  ]));
  const managedBlock = [IGNORE_START, ...patterns, IGNORE_END].join("\n");
  const target = runtime.resolve(projectAbs, ".gitignore");
  const existing = runtime.existsSync(target) ? runtime.readFileSync(target) : "";
  const startIdx = existing.indexOf(IGNORE_START);
  const endIdx = existing.indexOf(IGNORE_END);
  let next: string;
  if (startIdx >= 0 && endIdx > startIdx) {
    next = `${existing.slice(0, startIdx)}${managedBlock}${existing.slice(endIdx + IGNORE_END.length)}`;
  } else {
    next = existing.trimEnd() ? `${existing.trimEnd()}\n\n${managedBlock}\n` : `${managedBlock}\n`;
  }
  if (next !== existing) {
    runtime.writeFileSync(target, next);
  }
}

function parsePatch(patch: string): SnapshotDiff {
  const result: SnapshotDiff = { added: 0, removed: 0, preview: [], truncated: false, approximate: false };
  if (!patch.trim()) return result;
  for (const line of patch.split(/\r?\n/)) {
    if (/^(diff --git |index |--- |\+\+\+ |new file mode|deleted file mode)/.test(line)) continue;
    let kind: "same" | "added" | "removed" = "same";
    let text = line;
    if (line.startsWith("+")) { kind = "added"; text = line.slice(1); result.added++; }
    else if (line.startsWith("-")) { kind = "removed"; text = line.slice(1); result.removed++; }
    else if (line.startsWith(" ")) { text = line.slice(1); }
    if (result.preview.length >= MAX_DIFF_PREVIEW) { result.truncated = true; continue; }
    result.preview.push({ kind, text: text.length > 500 ? `${text.slice(0, 500)}…` : text });
  }
  return result;
}

/**
 * 本地「无分支」每项目 Git 检查点引擎（取代原私有双轨快照）：
 * - 每个未归档项目自动拥有独立的 `<project>/.git` 和默认受管 `.gitignore`（可与 `.home` 的 `gitIgnore` 合并）；
 * - 编辑文件自动 `git add -A` 暂存；
 * - 手动提交时填写「提交名 + 备注说明」，写入 Git 标题与正文；
 * - 支持直接恢复到任意历史检查点（恢复前自动创建安全提交防丢）；
 * - 归档后冻结停管但保留 `.git` 历史，支持一键无损「取消归档」。
 */
export class ProjectGitService {
  private readonly runtimeOverride: GitRuntime | null;

  constructor(private app: App, runtime?: GitRuntime) {
    this.runtimeOverride = runtime ?? null;
  }

  private getRuntime(): GitRuntime | null {
    return this.runtimeOverride ?? createDesktopRuntime(this.app);
  }

  async ensureProjectRepo(
    projectPath: string,
    options: { archived?: boolean; gitIgnore?: readonly string[]; defaultIgnore?: readonly string[] } = {},
  ): Promise<{ ok: boolean; created: boolean; reason?: string }> {
    if (options.archived) return { ok: false, created: false, reason: "项目已归档冻结，暂停 Git 操作" };
    const runtime = this.getRuntime();
    if (!runtime) return { ok: false, created: false, reason: "当前平台不支持本地 Git" };
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs) return { ok: false, created: false, reason: "项目路径无效" };

    const gitDir = runtime.resolve(projectAbs, ".git");
    let created = false;
    try {
      if (!runtime.existsSync(gitDir)) {
        await runtime.execGit(["init"], projectAbs);
        created = true;
        try {
          await runtime.execGit(["config", "--get", "user.name"], projectAbs);
        } catch {
          await runtime.execGit(["config", "user.name", "ZENdian"], projectAbs);
        }
        try {
          await runtime.execGit(["config", "--get", "user.email"], projectAbs);
        } catch {
          await runtime.execGit(["config", "user.email", "zendian@local"], projectAbs);
        }
      }
      syncManagedGitignore(runtime, projectAbs, options.gitIgnore, options.defaultIgnore);
      return { ok: true, created };
    } catch (error) {
      return { ok: false, created: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  async stageProjectChanges(
    projectPath: string,
    options: { archived?: boolean; gitIgnore?: readonly string[]; defaultIgnore?: readonly string[] } = {},
  ): Promise<boolean> {
    if (options.archived) return false;
    const runtime = this.getRuntime();
    if (!runtime) return false;
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs) return false;
    const init = await this.ensureProjectRepo(projectPath, options);
    if (!init.ok) return false;
    try {
      await runtime.execGit(["add", "-A"], projectAbs);
      return true;
    } catch {
      return false;
    }
  }

  /** 手动提交（对应「创建检查点」）：支持提交名 + 可选备注说明。 */
  async commitCheckpoint(
    projectPath: string,
    title: string,
    options: { archived?: boolean; notes?: string; gitIgnore?: readonly string[]; defaultIgnore?: readonly string[] } = {},
  ): Promise<{ ok: boolean; hash?: string; message: string }> {
    if (options.archived) return { ok: false, message: "项目已归档冻结，无法提交" };
    const cleanTitle = title.trim();
    if (!cleanTitle) return { ok: false, message: "请填写提交名" };
    const runtime = this.getRuntime();
    if (!runtime) return { ok: false, message: "当前平台不支持本地 Git" };
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs) return { ok: false, message: "项目路径无效" };

    const init = await this.ensureProjectRepo(projectPath, options);
    if (!init.ok) return { ok: false, message: init.reason || "无法初始化项目 Git 仓库" };

    try {
      await runtime.execGit(["add", "-A"], projectAbs);
      const cached = await runtime.execGit(["diff", "--cached", "--name-only"], projectAbs);
      if (!cached.stdout.trim()) {
        return { ok: true, message: "当前内容与上次检查点一致，无需重复提交" };
      }
      const args = ["commit", "-m", cleanTitle];
      const cleanNotes = options.notes?.trim();
      if (cleanNotes) args.push("-m", cleanNotes);
      await runtime.execGit(args, projectAbs);
      const hash = (await runtime.execGit(["rev-parse", "--short", "HEAD"], projectAbs)).stdout.trim();
      return { ok: true, hash, message: `已创建检查点提交 ${hash}` };
    } catch (error) {
      return { ok: false, message: `提交失败：${error instanceof Error ? error.message : String(error)}` };
    }
  }

  /** 恢复项目到指定历史检查点（恢复前自动提交一份「恢复前自动备份」，可随时反悔）。 */
  async restoreToCommit(
    projectPath: string,
    commitHash: string,
    options: { archived?: boolean } = {},
  ): Promise<{ ok: boolean; backupHash?: string; message: string }> {
    if (options.archived) return { ok: false, message: "项目已归档冻结，请先取消归档再恢复" };
    if (!COMMIT_HASH_RE.test(commitHash)) return { ok: false, message: "提交哈希格式无效" };
    const runtime = this.getRuntime();
    if (!runtime) return { ok: false, message: "当前平台不支持本地 Git" };
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs || !runtime.existsSync(runtime.resolve(projectAbs, ".git"))) {
      return { ok: false, message: "未找到项目 Git 仓库" };
    }

    try {
      // 1. 先自动提交当前改动，保证可无损反悔
      let backupHash: string | undefined;
      await runtime.execGit(["add", "-A"], projectAbs);
      const dirty = await runtime.execGit(["diff", "--cached", "--name-only"], projectAbs);
      if (dirty.stdout.trim()) {
        await runtime.execGit(["commit", "-m", `恢复前自动备份（目标 ${commitHash.slice(0, 7)}）`], projectAbs);
        backupHash = (await runtime.execGit(["rev-parse", "--short", "HEAD"], projectAbs)).stdout.trim();
      }
      // 2. 从目标提交检出全部受管文件并提交为一次新检查点，保持线性无分支历史
      await runtime.execGit(["checkout", commitHash, "--", "."], projectAbs);
      await runtime.execGit(["add", "-A"], projectAbs);
      const changed = await runtime.execGit(["diff", "--cached", "--name-only"], projectAbs);
      if (changed.stdout.trim()) {
        await runtime.execGit(["commit", "-m", `恢复至检查点 ${commitHash.slice(0, 7)}`], projectAbs);
      }
      return {
        ok: true,
        backupHash,
        message: backupHash
          ? `已恢复至 ${commitHash.slice(0, 7)}（原内容已备份为 ${backupHash}）`
          : `已恢复至 ${commitHash.slice(0, 7)}`,
      };
    } catch (error) {
      return { ok: false, message: `恢复失败：${error instanceof Error ? error.message : String(error)}` };
    }
  }

  async getProjectState(
    projectPath: string,
    options: { archived?: boolean; limit?: number } = {},
  ): Promise<ProjectGitState> {
    const runtime = this.getRuntime();
    if (!runtime) {
      return { available: false, initialized: false, archived: Boolean(options.archived), stagedFiles: [], unstagedFiles: [], commits: [], reason: "当前平台不支持本地 Git" };
    }
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs) {
      return { available: false, initialized: false, archived: Boolean(options.archived), stagedFiles: [], unstagedFiles: [], commits: [], reason: "项目路径无效" };
    }
    const initialized = runtime.existsSync(runtime.resolve(projectAbs, ".git"));
    if (!initialized) {
      return { available: true, initialized: false, archived: Boolean(options.archived), stagedFiles: [], unstagedFiles: [], commits: [] };
    }

    const stagedFiles: string[] = [];
    const unstagedFiles: string[] = [];
    const pendingMap = new Map<string, ProjectGitFileStatus>();
    const mapPorcelainStatus = (x: string, y: string): ProjectGitFileStatus => {
      if (x === "D" || y === "D") return "D";
      if (x === "?" || x === "A" || y === "A") return "U";
      return "M";
    };
    try {
      const statusOut = await runtime.execGit(["status", "--porcelain=v1", "-z", "-uall"], projectAbs);
      const tokens = statusOut.stdout.split("\0").filter(Boolean);
      for (let i = 0; i < tokens.length; i++) {
        const entry = tokens[i];
        if (entry.length < 4) continue;
        const x = entry[0];
        const y = entry[1];
        const file = entry.slice(3);
        if ((x === "R" || x === "C") && i + 1 < tokens.length) i++;
        if (x !== " " && x !== "?") stagedFiles.push(file);
        if (y !== " " || x === "?") unstagedFiles.push(file);
        pendingMap.set(file, mapPorcelainStatus(x, y));
      }
    } catch (error) {
      return { available: false, initialized: true, archived: Boolean(options.archived), stagedFiles: [], unstagedFiles: [], commits: [], reason: error instanceof Error ? error.message : String(error) };
    }
    const pendingFiles: ProjectGitChangedFile[] = Array.from(pendingMap.entries())
      .map(([path, status]) => ({ path, status }))
      .sort((a, b) => a.path.localeCompare(b.path, "zh-CN", { numeric: true }));

    let commits: ProjectGitCommit[] = [];
    const limit = Math.min(Math.max(Math.trunc(options.limit ?? 30), 1), 100);
    try {
      const logOut = await runtime.execGit(["log", "-n", String(limit), "--format=%H%x1f%h%x1f%at%x1f%s%x1f%b%x1e"], projectAbs);
      commits = logOut.stdout
        .split("\x1e")
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => {
          const [hash, shortHash, at, message, body] = c.split("\x1f");
          return {
            hash: hash || "",
            shortHash: shortHash || "",
            timestamp: Number(at) * 1000 || 0,
            message: message || "(未命名检查点)",
            body: (body || "").trim(),
          };
        })
        .filter((c) => COMMIT_HASH_RE.test(c.hash));
    } catch {
      // 尚无首次提交
    }

    return { available: true, initialized: true, archived: Boolean(options.archived), stagedFiles, unstagedFiles, pendingFiles, commits };
  }

  /** 读取单次提交涉及的文件列表与 M / U / D 状态 */
  async getCommitChangedFiles(projectPath: string, commitHash: string): Promise<ProjectGitChangedFile[]> {
    const runtime = this.getRuntime();
    if (!runtime || !COMMIT_HASH_RE.test(commitHash)) return [];
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs || !runtime.existsSync(runtime.resolve(projectAbs, ".git"))) return [];
    try {
      const out = await runtime.execGit(
        ["diff-tree", "--no-commit-id", "--name-status", "-r", "--root", "-z", commitHash],
        projectAbs,
      );
      const tokens = out.stdout.split("\0").filter(Boolean);
      const files: ProjectGitChangedFile[] = [];
      for (let i = 0; i < tokens.length; i++) {
        const statusTok = tokens[i];
        const code = statusTok[0] || "M";
        if (code === "R" || code === "C") {
          const newPath = tokens[i + 2];
          if (newPath) {
            files.push({ path: newPath, status: "M" });
            i += 2;
            continue;
          }
        }
        const filePath = tokens[i + 1];
        if (!filePath) continue;
        i += 1;
        const status: ProjectGitFileStatus =
          code === "D" ? "D" : code === "A" ? "U" : "M";
        files.push({ path: filePath, status });
      }
      return files.sort((a, b) => a.path.localeCompare(b.path, "zh-CN", { numeric: true }));
    } catch {
      return [];
    }
  }

  async getProjectDiff(
    projectPath: string,
    commitHash?: string,
    filePath?: string,
  ): Promise<ProjectGitDiffResult> {
    const empty: ProjectGitDiffResult = { available: false, label: "差异预览", added: 0, removed: 0, preview: [], truncated: false, approximate: false };
    const runtime = this.getRuntime();
    if (!runtime) return { ...empty, reason: "当前平台不支持本地 Git" };
    const projectAbs = resolveProjectAbs(runtime, projectPath);
    if (!projectAbs || !runtime.existsSync(runtime.resolve(projectAbs, ".git"))) {
      return { ...empty, reason: "项目尚未初始化 Git" };
    }
    if (commitHash && !COMMIT_HASH_RE.test(commitHash)) {
      return { ...empty, reason: "提交哈希格式无效" };
    }
    const safeFilePath = filePath && !filePath.startsWith("-") && !filePath.startsWith("/") && !filePath.split("/").includes("..")
      ? filePath
      : undefined;

    try {
      if (commitHash) {
        const args = ["show", "--no-color", "--patch", "--unified=3", "--format=", commitHash];
        if (safeFilePath) args.push("--", safeFilePath);
        const out = await runtime.execGit(args, projectAbs);
        const label = safeFilePath ? safeFilePath : `检查点 ${commitHash.slice(0, 7)}`;
        return { available: true, label, ...parsePatch(out.stdout) };
      }
      // 首次提交前用摘要避免把大篇新增文件全部铺满预览
      let hasHead = true;
      try {
        await runtime.execGit(["rev-parse", "--verify", "HEAD"], projectAbs);
      } catch {
        hasHead = false;
      }
      if (!hasHead && !safeFilePath) {
        const statOut = await runtime.execGit(["diff", "--cached", "--stat"], projectAbs);
        const lines = statOut.stdout.trim().split(/\r?\n/).filter(Boolean);
        return {
          available: true,
          label: "首次检查点（待提交新文件摘要）",
          added: lines.length > 0 ? lines.length - 1 : 0,
          removed: 0,
          preview: lines.map((text) => ({ kind: "added" as const, text })),
          truncated: false,
          approximate: true,
        };
      }
      if (safeFilePath) {
        const args = hasHead
          ? ["diff", "HEAD", "--no-color", "--unified=3", "--", safeFilePath]
          : ["diff", "--cached", "--no-color", "--unified=3", "--", safeFilePath];
        const out = await runtime.execGit(args, projectAbs);
        if (out.stdout.trim()) {
          return { available: true, label: safeFilePath, ...parsePatch(out.stdout) };
        }
        // 未跟踪新文件（U）：直接读取文件内容作为新增行预览
        const fullAbs = runtime.resolve(projectAbs, safeFilePath);
        if (runtime.existsSync(fullAbs)) {
          const text = runtime.readFileSync(fullAbs);
          const allLines = text.split(/\r?\n/);
          const maxLines = 240;
          const sliced = allLines.slice(0, maxLines);
          return {
            available: true,
            label: `${safeFilePath}（新增）`,
            added: allLines.length,
            removed: 0,
            preview: sliced.map((line) => ({ kind: "added" as const, text: line })),
            truncated: allLines.length > maxLines,
            approximate: false,
          };
        }
        return { available: true, label: safeFilePath, added: 0, removed: 0, preview: [], truncated: false, approximate: false };
      }
      const out = await runtime.execGit(["diff", "--cached", "--no-color", "--unified=3"], projectAbs);
      return { available: true, label: "当前已暂存改动", ...parsePatch(out.stdout) };
    } catch (error) {
      return { ...empty, reason: error instanceof Error ? error.message : String(error) };
    }
  }
}
