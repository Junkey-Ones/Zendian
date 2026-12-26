import { App, TFile } from "obsidian";

export interface TagPreviewItem {
  path: string;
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
  failed: Array<{ path: string; reason: string }>;
}

function normalizeTag(raw?: string): string {
  return (raw ?? "").trim().replace(/^#+/, "");
}

function hasUnclosedFrontmatter(content: string): boolean {
  if (!content.startsWith("---\n") && !content.startsWith("---\r\n")) return false;
  const rest = content.slice(4);
  return !/\r?\n---(?:\r?\n|$)/.test(rest);
}

function readExistingTags(frontmatter: Record<string, unknown> | undefined): { valid: boolean; tags: string[]; reason?: string } {
  if (!frontmatter) return { valid: true, tags: [] };
  const raw = frontmatter.tags ?? frontmatter.tag;
  if (raw === undefined || raw === null) return { valid: true, tags: [] };
  if (typeof raw === "string") {
    return { valid: true, tags: raw.split(/[\s,]+/).map(normalizeTag).filter(Boolean) };
  }
  if (Array.isArray(raw)) {
    if (!raw.every((item) => typeof item === "string" || typeof item === "number")) {
      return { valid: false, tags: [], reason: "YAML tags 含非文本值，已跳过" };
    }
    return { valid: true, tags: raw.map((item) => normalizeTag(String(item))).filter(Boolean) };
  }
  return { valid: false, tags: [], reason: "YAML tags 格式异常，已跳过" };
}

/**
 * 预览项目内 Markdown 文件的原生 YAML tags 变更计划：
 * - 仅处理项目目录内的 .md 文件，不触碰附件、.home 或项目外文件；
 * - 保留所有手工标签与其它 YAML 属性；
 * - 不删除来源不明的旧标签（仅删除明确传入的 removeTag）；
 * - 重复执行严格幂等（零重复标签）；
 * - 遇到未闭合或异常 YAML 时跳过并记录原因。
 */
export async function previewProjectTagChanges(
  app: App,
  projectPath: string,
  options: { addTag?: string; removeTag?: string },
): Promise<ProjectTagPlan> {
  const cleanBase = projectPath.replace(/\/+$/, "");
  const addTag = normalizeTag(options.addTag);
  const removeTag = normalizeTag(options.removeTag);
  const files = app.vault
    .getMarkdownFiles()
    .filter((file) => file.path.startsWith(`${cleanBase}/`));

  const items: TagPreviewItem[] = [];
  const counts = { add: 0, remove: 0, replace: 0, unchanged: 0, skipped: 0 };

  for (const file of files) {
    let content = "";
    try {
      content = await app.vault.cachedRead(file);
    } catch {
      items.push({ path: file.path, file, action: "skipped", reason: "文件无法读取", beforeTags: [], afterTags: [] });
      counts.skipped++;
      continue;
    }

    if (hasUnclosedFrontmatter(content)) {
      items.push({ path: file.path, file, action: "skipped", reason: "YAML frontmatter 未闭合", beforeTags: [], afterTags: [] });
      counts.skipped++;
      continue;
    }

    const cache = app.metadataCache.getFileCache(file);
    const parsed = readExistingTags(cache?.frontmatter as Record<string, unknown> | undefined);
    if (!parsed.valid) {
      items.push({ path: file.path, file, action: "skipped", reason: parsed.reason, beforeTags: [], afterTags: [] });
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

    items.push({ path: file.path, file, action, beforeTags, afterTags });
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
 * 使用 Obsidian 官方 processFrontMatter 安全应用已预览的标签变更计划。
 */
export async function applyProjectTagChanges(
  app: App,
  plan: ProjectTagPlan,
): Promise<ProjectTagApplyResult> {
  const result: ProjectTagApplyResult = { updated: 0, skipped: 0, failed: [] };

  for (const item of plan.items) {
    if (item.action === "unchanged" || item.action === "skipped") {
      result.skipped++;
      continue;
    }
    try {
      await app.fileManager.processFrontMatter(item.file, (frontmatter: Record<string, unknown>) => {
        const current = readExistingTags(frontmatter);
        if (!current.valid) {
          throw new Error(current.reason || "YAML tags 格式异常");
        }
        const nextSet = new Set(current.tags);
        if (plan.removeTag && plan.removeTag !== plan.addTag) nextSet.delete(plan.removeTag);
        if (plan.addTag) nextSet.add(plan.addTag);
        frontmatter.tags = Array.from(nextSet);
        if ("tag" in frontmatter) delete frontmatter.tag;
      });
      result.updated++;
    } catch (error) {
      result.failed.push({
        path: item.path,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return result;
}
