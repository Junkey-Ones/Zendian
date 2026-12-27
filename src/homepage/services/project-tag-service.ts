import { App, TFile } from "obsidian";

export interface TagPreviewItem {
  path: string;
  /** 预览时的原始路径（执行前用于校验文件是否移动或改名） */
  originalPath: string;
  /** 预览时的目标项目路径（执行前用于防止跨项目误写） */
  originalProjectPath: string;
  /** 预览时的文件修改时间快照（用于检测并发手工编辑） */
  mtime?: number;
  file: TFile;
  action: "add" | "remove" | "replace" | "unchanged" | "skipped";
  reason?: string;
  beforeTags: string[];
  afterTags: string[];
}

export interface ProjectTagPlan {
  projectPath: string;
  addTag?: string;
  removeTag?: string;
  items: TagPreviewItem[];
  counts: {
    scanned: number;
    add: number;
    remove: number;
    replace: number;
    unchanged: number;
    skipped: number;
  };
}

export interface ProjectTagApplyResult {
  updated: number;
  skipped: number;
  conflicts: number;
  updatedPaths: string[];
  skippedItems: Array<{ path: string; reason: string }>;
  failed: Array<{ path: string; reason: string }>;
}

function normalizeTag(raw?: string): string {
  return (raw ?? "").trim().replace(/^#+/, "");
}

function normalizeDirPath(raw: string): string {
  return raw.replace(/\\/g, "/").replace(/\/+$/, "");
}

function isMarkdownInsideProject(filePath: string, cleanBase: string): boolean {
  const normalized = filePath.replace(/\\/g, "/");
  if (!cleanBase || !normalized.endsWith(".md")) return false;
  return normalized.startsWith(`${cleanBase}/`);
}

function hasUnclosedFrontmatter(content: string): boolean {
  if (!content.startsWith("---\n") && !content.startsWith("---\r\n")) return false;
  const rest = content.slice(4);
  return !/\r?\n---(?:\r?\n|$)/.test(rest);
}

function parseSingleTagField(
  raw: unknown,
  fieldName: "tags" | "tag",
): { valid: boolean; tags: string[]; reason?: string } {
  if (raw === undefined || raw === null) return { valid: true, tags: [] };
  if (typeof raw === "string") {
    return { valid: true, tags: raw.split(/[\s,]+/).map(normalizeTag).filter(Boolean) };
  }
  if (Array.isArray(raw)) {
    if (!raw.every((item) => typeof item === "string" || typeof item === "number")) {
      return { valid: false, tags: [], reason: `YAML ${fieldName} 含非文本值，已跳过` };
    }
    return { valid: true, tags: raw.map((item) => normalizeTag(String(item))).filter(Boolean) };
  }
  return { valid: false, tags: [], reason: `YAML ${fieldName} 格式异常，已跳过` };
}

/**
 * 合并读取 frontmatter 中的 tags 与 tag 字段，防止双字段共存时丢失手工标签。
 */
function readExistingTags(
  frontmatter: Record<string, unknown> | undefined,
): { valid: boolean; tags: string[]; reason?: string } {
  if (!frontmatter) return { valid: true, tags: [] };
  const fromTags = parseSingleTagField(frontmatter.tags, "tags");
  if (!fromTags.valid) return fromTags;
  const fromTag = parseSingleTagField(frontmatter.tag, "tag");
  if (!fromTag.valid) return fromTag;

  const merged = Array.from(new Set([...fromTags.tags, ...fromTag.tags]));
  return { valid: true, tags: merged };
}

function sameTagSet(a: readonly string[], b: readonly string[]): boolean {
  const sa = new Set(a.map(normalizeTag).filter(Boolean));
  const sb = new Set(b.map(normalizeTag).filter(Boolean));
  if (sa.size !== sb.size) return false;
  for (const tag of sa) {
    if (!sb.has(tag)) return false;
  }
  return true;
}

export function projectIdentityTags(category: string, name: string): string[] {
  return [...new Set([category.trim() || "通用", name.trim()].map(value => {
    const tag = value.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, "_");
    return /^\d+$/.test(tag) ? "_" + tag : tag;
  }).filter(Boolean))];
}

export async function supplementProjectTags(app: App, file: TFile, tags: string[], valid: () => boolean): Promise<boolean> {
  const path = file.path;
  const current = () => valid() && file.path === path && app.vault.getAbstractFileByPath(path) === file;
  if (!current() || file.extension !== "md") return false;
  const content = await app.vault.read(file);
  if (!current() || hasUnclosedFrontmatter(content)) return false;
  const cached = app.metadataCache.getFileCache(file)?.frontmatter;
  if (/^---\r?\n/.test(content) && !cached) return false;
  const existing = readExistingTags(cached);
  if (!existing.valid || tags.every(tag => existing.tags.includes(tag))) return false;
  await app.fileManager.processFrontMatter(file, fm => {
    const live = readExistingTags(fm);
    if (!current() || !live.valid || !sameTagSet(existing.tags, live.tags)) throw new Error("笔记已变更");
    fm.tags = [...new Set([...live.tags, ...tags])];
    delete fm.tag;
  });
  return true;
}

class TagConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TagConflictError";
  }
}

/**
 * 预览项目内 Markdown 文件的原生 YAML tags 变更计划：
 * - 仅处理项目目录内的 .md 文件，不触碰附件、.home 或项目外文件；
 * - 合并兼容 tag 与 tags 同时存在，保留所有手工标签与其它 YAML 属性；
 * - 不删除来源不明的旧标签（仅删除明确传入的 removeTag）；
 * - 重复执行严格幂等（零重复标签）；
 * - 遇到未闭合或异常 YAML 时跳过并记录原因。
 */
export async function previewProjectTagChanges(
  app: App,
  projectPath: string,
  options: { addTag?: string; removeTag?: string },
): Promise<ProjectTagPlan> {
  const cleanBase = normalizeDirPath(projectPath);
  const addTag = normalizeTag(options.addTag);
  const removeTag = normalizeTag(options.removeTag);
  const files = app.vault
    .getMarkdownFiles()
    .filter((file) => isMarkdownInsideProject(file.path, cleanBase));

  const items: TagPreviewItem[] = [];
  const counts = { scanned: files.length, add: 0, remove: 0, replace: 0, unchanged: 0, skipped: 0 };

  for (const file of files) {
    const mtime = typeof file.stat?.mtime === "number" ? file.stat.mtime : undefined;
    let content = "";
    try {
      content = await app.vault.cachedRead(file);
    } catch {
      items.push({
        path: file.path,
        originalPath: file.path,
        originalProjectPath: cleanBase,
        mtime,
        file,
        action: "skipped",
        reason: "文件无法读取",
        beforeTags: [],
        afterTags: [],
      });
      counts.skipped++;
      continue;
    }

    if (hasUnclosedFrontmatter(content)) {
      items.push({
        path: file.path,
        originalPath: file.path,
        originalProjectPath: cleanBase,
        mtime,
        file,
        action: "skipped",
        reason: "YAML frontmatter 未闭合",
        beforeTags: [],
        afterTags: [],
      });
      counts.skipped++;
      continue;
    }

    const cache = app.metadataCache.getFileCache(file);
    const parsed = readExistingTags(cache?.frontmatter as Record<string, unknown> | undefined);
    if (!parsed.valid) {
      items.push({
        path: file.path,
        originalPath: file.path,
        originalProjectPath: cleanBase,
        mtime,
        file,
        action: "skipped",
        reason: parsed.reason,
        beforeTags: [],
        afterTags: [],
      });
      counts.skipped++;
      continue;
    }

    const beforeTags = Array.from(new Set(parsed.tags));
    const afterSet = new Set(beforeTags);
    const willRemove = Boolean(removeTag && removeTag !== addTag && afterSet.has(removeTag));
    if (willRemove) afterSet.delete(removeTag);
    const willAdd = Boolean(addTag && !afterSet.has(addTag));
    if (willAdd) afterSet.add(addTag);
    const afterTags = Array.from(afterSet);

    let action: TagPreviewItem["action"] = "unchanged";
    if (willAdd && willRemove) action = "replace";
    else if (willAdd) action = "add";
    else if (willRemove) action = "remove";
    counts[action]++;

    items.push({
      path: file.path,
      originalPath: file.path,
      originalProjectPath: cleanBase,
      mtime,
      file,
      action,
      beforeTags,
      afterTags,
    });
  }

  return {
    projectPath: cleanBase,
    addTag: addTag || undefined,
    removeTag: removeTag || undefined,
    items,
    counts,
  };
}

/**
 * 使用 Obsidian 官方 processFrontMatter 安全应用已预览的标签变更计划：
 * - 执行前重新校验文件仍在原项目、未被移动或删除；
 * - 校验当前标签集合与预览一致，防止覆盖用户手工修改；
 * - 支持传入 excludedPaths 排除预览列表中的指定文件。
 */
export async function applyProjectTagChanges(
  app: App,
  plan: ProjectTagPlan,
  options?: { excludedPaths?: ReadonlySet<string> },
): Promise<ProjectTagApplyResult> {
  const cleanBase = normalizeDirPath(plan.projectPath);
  const result: ProjectTagApplyResult = {
    updated: 0,
    skipped: 0,
    conflicts: 0,
    updatedPaths: [],
    skippedItems: [],
    failed: [],
  };

  for (const item of plan.items) {
    if (item.action === "unchanged" || item.action === "skipped") {
      result.skipped++;
      continue;
    }
    if (options?.excludedPaths?.has(item.path)) {
      result.skipped++;
      result.skippedItems.push({ path: item.path, reason: "已在预览中取消勾选" });
      continue;
    }

    // 1. 防止文件在预览后被移动、改名或跨项目转移
    const currentPath = (item.file?.path || "").replace(/\\/g, "/");
    if (!currentPath || currentPath !== item.originalPath.replace(/\\/g, "/")) {
      result.skipped++;
      result.conflicts++;
      result.skippedItems.push({
        path: item.path,
        reason: currentPath ? `文件已移动至 ${currentPath}，已跳过避免跨项目误写` : "文件已不存在，已跳过",
      });
      continue;
    }
    if (!isMarkdownInsideProject(currentPath, cleanBase)) {
      result.skipped++;
      result.conflicts++;
      result.skippedItems.push({ path: item.path, reason: "文件已不在目标项目目录内，已禁止写入" });
      continue;
    }

    // 若 vault 可按路径检索，确认文件仍存在且未失效
    if (typeof app.vault?.getAbstractFileByPath === "function") {
      const latest = app.vault.getAbstractFileByPath(currentPath);
      if (!latest || (latest !== item.file && latest.path !== currentPath)) {
        result.skipped++;
        result.conflicts++;
        result.skippedItems.push({ path: item.path, reason: "文件已被删除或替换，已跳过" });
        continue;
      }
    }

    try {
      await app.fileManager.processFrontMatter(item.file, (frontmatter: Record<string, unknown>) => {
        const current = readExistingTags(frontmatter);
        if (!current.valid) {
          throw new Error(current.reason || "YAML tags 格式异常");
        }
        // 2. 防止覆盖预览后被手工修改的标签
        if (!sameTagSet(current.tags, item.beforeTags)) {
          throw new TagConflictError("文件标签在预览后已被手工修改，已跳过避免覆盖");
        }
        const nextSet = new Set(current.tags);
        if (plan.removeTag && plan.removeTag !== plan.addTag) nextSet.delete(plan.removeTag);
        if (plan.addTag) nextSet.add(plan.addTag);
        frontmatter.tags = Array.from(nextSet);
        if ("tag" in frontmatter) delete frontmatter.tag;
      });
      result.updated++;
      result.updatedPaths.push(item.path);
    } catch (error) {
      if (error instanceof TagConflictError) {
        result.skipped++;
        result.conflicts++;
        result.skippedItems.push({ path: item.path, reason: error.message });
      } else {
        result.failed.push({
          path: item.path,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  return result;
}
