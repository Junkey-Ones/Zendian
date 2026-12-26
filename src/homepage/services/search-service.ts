import { App, TFile } from "obsidian";
import type { Task } from "../../services/TaskSyncService";

export type SearchHitKind = "title" | "heading" | "alias" | "path" | "task" | "body";

export interface SearchHit {
  id: string;
  kind: SearchHitKind;
  score: number;
  title: string;
  path: string;
  projectLabel?: string;
  heading?: string;
  snippet?: string;
  line?: number;
  file?: TFile;
  task?: Task;
}

export interface SearchQueryOptions {
  query: string;
  /** 可选：限定当前项目目录前缀 */
  projectPath?: string;
  /** 可选：参与检索的任务列表 */
  tasks?: readonly Task[];
  /** 最大返回条数，默认 40 */
  limit?: number;
  /** 可取消信号（快速换词时终止旧扫描） */
  signal?: AbortSignal;
  /** 跳过正文扫描，仅返回标题/别名/路径/任务命中 */
  quickOnly?: boolean;
  /** 分批扫描完成后的增量回调 */
  onProgress?: (hits: SearchHit[]) => void;
}

const BATCH_SIZE = 16;

function extractSnippet(content: string, needleLower: string): { snippet: string; line: number } | null {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const idx = raw.toLocaleLowerCase().indexOf(needleLower);
    if (idx < 0) continue;
    const start = Math.max(0, idx - 24);
    const end = Math.min(raw.length, idx + needleLower.length + 48);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < raw.length ? "…" : "";
    return {
      snippet: `${prefix}${raw.slice(start, end).trim()}${suffix}`,
      line: i,
    };
  }
  return null;
}

function projectPrefixMatches(filePath: string, projectPath?: string): boolean {
  if (!projectPath) return true;
  const clean = projectPath.replace(/\/+$/, "");
  return filePath === clean || filePath.startsWith(`${clean}/`);
}

function rankHits(hits: SearchHit[], limit: number): SearchHit[] {
  return hits
    .slice()
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path, "zh-CN", { numeric: true }))
    .slice(0, limit);
}

/**
 * 分批可取消全文搜索服务：
 * 排序优先级：标题精准命中 > 别名/小节命中 > 路径/文件名 > 任务 > 正文内容。
 * 仅对 Markdown 做正文读取；PDF 等二进制仅匹配文件名与路径。
 */
export async function searchWorkspaceContent(
  app: App,
  options: SearchQueryOptions,
): Promise<SearchHit[]> {
  const rawQuery = options.query.trim();
  if (!rawQuery) return [];
  const needle = rawQuery.toLocaleLowerCase();
  const limit = options.limit ?? 40;
  const signal = options.signal;

  const hits: SearchHit[] = [];
  const matchedFilePaths = new Set<string>();
  const allFiles = app.vault.getFiles().filter((file) => projectPrefixMatches(file.path, options.projectPath));

  // 1. 标题精准、别名、小节与路径命中（同步快路径）
  for (const file of allFiles) {
    if (signal?.aborted) return [];
    const baseLower = file.basename.toLocaleLowerCase();
    const pathLower = file.path.toLocaleLowerCase();
    const projectLabel = options.projectPath
      ? file.path.slice(options.projectPath.replace(/\/+$/, "").length + 1)
      : undefined;

    if (baseLower === needle) {
      hits.push({
        id: `title:${file.path}`,
        kind: "title",
        score: 100,
        title: file.basename,
        path: file.path,
        projectLabel,
        file,
      });
      matchedFilePaths.add(file.path);
      continue;
    }

    if (file.extension === "md") {
      const cache = app.metadataCache.getFileCache(file);
      const rawAliases = cache?.frontmatter?.aliases ?? cache?.frontmatter?.alias;
      const aliases: string[] = Array.isArray(rawAliases)
        ? rawAliases.map(String)
        : typeof rawAliases === "string"
          ? [rawAliases]
          : [];
      const aliasHit = aliases.find((a) => a.toLocaleLowerCase().includes(needle));
      // A partial alias should not hide a direct jump to a matching section.
      const headingHit = cache?.headings?.find((h) => h.heading.toLocaleLowerCase().includes(needle));
      if (aliasHit && (!headingHit || aliasHit.toLocaleLowerCase() === needle)) {
        hits.push({
          id: `alias:${file.path}`,
          kind: "alias",
          score: aliasHit.toLocaleLowerCase() === needle ? 90 : 80,
          title: file.basename,
          path: file.path,
          projectLabel,
          snippet: `别名：${aliasHit}`,
          file,
        });
        matchedFilePaths.add(file.path);
        continue;
      }

      if (headingHit) {
        hits.push({
          id: `heading:${file.path}#${headingHit.heading}`,
          kind: "heading",
          score: 82,
          title: file.basename,
          path: file.path,
          projectLabel,
          heading: headingHit.heading,
          snippet: `小节：${headingHit.heading}`,
          line: headingHit.position.start.line,
          file,
        });
        matchedFilePaths.add(file.path);
        continue;
      }
    }

    if (baseLower.includes(needle) || pathLower.includes(needle)) {
      hits.push({
        id: `path:${file.path}`,
        kind: "path",
        score: baseLower.includes(needle) ? 68 : 60,
        title: file.extension === "md" ? file.basename : file.name,
        path: file.path,
        projectLabel,
        file,
      });
      matchedFilePaths.add(file.path);
    }
  }

  // 2. 任务命中
  if (options.tasks) {
    for (const task of options.tasks) {
      if (signal?.aborted) return [];
      if (!projectPrefixMatches(task.projectPath, options.projectPath)) continue;
      if (task.text.toLocaleLowerCase().includes(needle) || task.notes?.toLocaleLowerCase().includes(needle)) {
        hits.push({
          id: `task:${task.projectId ?? task.projectPath}:${task.id}`,
          kind: "task",
          score: task.text.toLocaleLowerCase().includes(needle) ? 55 : 45,
          title: task.text,
          path: task.projectPath,
          projectLabel: task.projectPath.split("/").pop() || task.projectPath,
          snippet: task.due ? `截止 ${task.due}` : "未排期任务",
          task,
        });
      }
    }
  }

  const quickResults = rankHits(hits, limit);
  options.onProgress?.(quickResults);

  if (options.quickOnly || signal?.aborted) {
    return quickResults;
  }

  // 3. 正文分批异步扫描（仅扫描尚未命中的 Markdown 文件）
  const candidates = allFiles.filter((file) => file.extension === "md" && !matchedFilePaths.has(file.path));
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    if (signal?.aborted) return [];
    const batch = candidates.slice(i, i + BATCH_SIZE);
    let addedInBatch = false;
    await Promise.all(batch.map(async (file) => {
      if (signal?.aborted) return;
      try {
        const content = await app.vault.cachedRead(file);
        if (signal?.aborted) return;
        const found = extractSnippet(content, needle);
        if (found) {
          hits.push({
            id: `body:${file.path}`,
            kind: "body",
            score: 25,
            title: file.basename,
            path: file.path,
            snippet: found.snippet,
            line: found.line,
            file,
          });
          addedInBatch = true;
        }
      } catch {
        // skip unreadable file
      }
    }));
    if (addedInBatch && !signal?.aborted) {
      options.onProgress?.(rankHits(hits, limit));
    }
    if (i + BATCH_SIZE < candidates.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return signal?.aborted ? [] : rankHits(hits, limit);
}
