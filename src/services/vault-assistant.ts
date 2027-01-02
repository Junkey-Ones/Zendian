import { ownsProjectNote } from "../homepage/services/ProjectHomeFileResolver";
import type { App, TFile } from "obsidian";
import type { AiBridgeSettings } from "../types/settings.types";
import type { ApiProjectSummary, ApiResult } from "./zendian-api";
import { isPortableProjectPath } from "../utils/project-path";

export interface NoteRequest {
  projectRoot?: string;
  path?: string;
  folder?: string;
  keyword?: string;
  offset?: number;
  limit?: number;
  text?: string;
  find?: string;
  expectedMtime?: number;
}

export type NoteAction = "listFiles" | "searchNotes" | "readNote" | "inspectLinks" | "vaultHealth"
  | "createNote" | "appendNote" | "replaceText";

interface AssistantContext {
  allowContent?:(body:string)=>boolean;
  allowPath?:(path:string)=>boolean;
  app: App;
  settings: () => AiBridgeSettings;
  current: () => string | null;
  active: () => boolean;
  projects: (writePath?: string) => Promise<ApiProjectSummary[]>;
  confirm?: (title: string, message: string) => Promise<boolean>;
}

const under = (path: string, folder: string) => !folder || path.startsWith(folder + "/");
const summary = (f: TFile) => ({ path: f.path, mtime: f.stat.mtime, size: f.stat.size });
const denied = (error: string): ApiResult => ({ ok: false, error });
const success = (data: unknown): ApiResult => ({ ok: true, data });

export async function runNoteAction(ctx: AssistantContext, action: NoteAction, request: NoteRequest): Promise<ApiResult> {
  const { vault, metadataCache } = ctx.app;
  const { path = "", folder = "", offset = 0, limit = 30, text, find, expectedMtime } = request;
  const write = ["createNote", "appendNote", "replaceText"].includes(action);
  const initial = ctx.settings().scope;
  const root = initial === "current-project" ? ctx.current() : "";
  const authorized = () => {
    const s = ctx.settings();
    return ctx.active() && s.scope === initial && s.allowReadProject && s.allowReadNotes === true &&
      (initial === "current-project" ? !!root && ctx.current() === root : initial === "all-projects" || initial === "readonly") &&
      (!write || (initial !== "readonly" && s.allowEditNotes === true));
  };
  const allowed = (p: string) => isPortableProjectPath(p) && under(p, root || "") &&
    p !== vault.configDir && !under(p, vault.configDir) && (!ctx.allowPath || ctx.allowPath(p));
  if (!authorized()) return denied("未授权笔记操作或没有活动项目");
  if (folder && !isPortableProjectPath(folder)) return denied("目录路径无效");
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) return denied("分页范围无效");
  try {
    if (root && !(await ctx.projects()).some(p => p.path === root)) return denied("当前项目不可用");
    if (!authorized()) return denied("授权已变化");
    if (action === "listFiles" || action === "searchNotes" || action === "vaultHealth") {
      const files = vault.getFiles().filter(f => allowed(f.path) && under(f.path, folder))
        .sort((a,b) => a.path.localeCompare(b.path));
      const notes = files.filter(f => f.extension === "md");
      if (action === "vaultHealth") {
        const incoming = new Set<string>();
        const broken = [];
        const names = new Map<string, string[]>();
        for (const f of notes) {
          const paths = names.get(f.basename) ?? [];
          paths.push(f.path);
          names.set(f.basename, paths);
          for (const p of Object.keys(metadataCache.resolvedLinks[f.path] ?? {})) if (allowed(p)) incoming.add(p);
          const unresolved = Object.keys(metadataCache.unresolvedLinks[f.path] ?? {});
          if (unresolved.length) broken.push({ path: f.path, unresolved: unresolved.slice(0, 10) });
        }
        const orphans = notes.filter(f => !incoming.has(f.path)).map(f => f.path);
        const duplicates = [...names.values()].filter(paths => paths.length > 1);
        const page = <T>(items: T[]) => ({ count: items.length, items: items.slice(offset, offset + limit) });
        return success({ files: files.length, notes: notes.length, broken: page(broken), noIncomingInScope: page(orphans), duplicates: page(duplicates) });
      }
      if (action === "listFiles") return success({ total: files.length, files: files.slice(offset, offset + limit).map(summary), nextOffset:offset+limit<files.length?offset+limit:null });
      const keyword = request.keyword?.trim().toLowerCase();
      if (!keyword) return denied("搜索词不能为空");
      const hits = [];
      let cursor = offset;
      let skipped = 0;
      while (cursor < notes.length && cursor < offset + 200 && hits.length < limit) {
        const file = notes[cursor++];
        if (file.stat.size > 2_000_000) { skipped++; continue; }
        if (!authorized() || !allowed(file.path)) return denied("授权或文件路径发生变化");
        const original = file.path;
        const body = await vault.cachedRead(file);
        if (file.path !== original || !authorized() || !allowed(original)) return denied("授权或文件路径发生变化");
        if(ctx.allowContent && !ctx.allowContent(body)){skipped++;continue;}
        const at = body.toLowerCase().indexOf(keyword);
        if (at >= 0 || original.toLowerCase().includes(keyword)) {
          hits.push({ ...summary(file), excerpt: body.slice(Math.max(0, at - 64), at + 160) });
        }
      }
      return success({ hits, skipped, nextOffset: cursor < notes.length ? cursor : null });
    }

    if (!allowed(path) || !path.endsWith(".md")) return denied("请选择授权范围内的 Markdown 文件");
    const file = vault.getFileByPath(path);
    if (file && file.path !== path) return denied("请使用文件的准确路径");
    if (action === "inspectLinks" && file) {
      const outgoing = Object.keys(metadataCache.resolvedLinks[path] ?? {}).filter(allowed);
      const incoming = Object.entries(metadataCache.resolvedLinks).filter(([p, links]) => allowed(p) && Object.prototype.hasOwnProperty.call(links, path)).map(([p]) => p);
      const unresolved = Object.keys(metadataCache.unresolvedLinks[path] ?? {});
      const page = (list: string[]) => ({ total: list.length, items: list.slice(offset, offset + limit) });
      return success({ outgoing: page(outgoing), incoming: page(incoming), unresolved: page(unresolved) });
    }
    if (action === "readNote" && file) {
      const inScope = () => allowed(path) && (request.projectRoot === undefined ||
        (isPortableProjectPath(request.projectRoot) && ownsProjectNote(ctx.app, request.projectRoot, path)));
      if (!inScope()) return denied("笔记不属于当前项目");
      const mtime = file.stat.mtime;
      const body = await vault.read(file);
      if (!inScope() || vault.getFileByPath(path) !== file || !authorized() || file.path !== path || file.stat.mtime !== mtime) return denied("读取期间授权或文件发生变化");
      if(ctx.allowContent && !ctx.allowContent(body))return denied("笔记含敏感信息，未提供正文");
      const content = body.slice(offset, offset + 8000);
      return success({ ...summary(file), content, nextOffset: offset + content.length < body.length ? offset + content.length : null });
    }
    if (!write) return denied("未找到笔记或不支持此操作");
    if (!ctx.confirm || !text?.trim() || text.length > 8000) return denied("需要确认且内容应为 1–8000 个字符");
    const create = action === "createNote";
    if (create ? !!file : !file || file.stat.mtime !== expectedMtime) return denied("文件已存在、缺失或已变化，请重新读取");
    const before = file ? await vault.read(file) : "";
    if(ctx.allowContent && !ctx.allowContent(before))return denied("笔记含敏感信息，禁止修改");
    if (action === "replaceText" && (!find || before.indexOf(find) < 0 || before.indexOf(find) !== before.lastIndexOf(find))) {
      return denied("原文必须精确且唯一匹配");
    }
    const after = create ? text : action === "appendNote" ? before + (before && !before.endsWith("\n") ? "\n" : "") + text
      : before.replace(find!, () => text);
    const canCommit = async () => {
      const projects = await ctx.projects(path);
      if (root && !projects.some(p => p.path === root)) return false;
      return authorized() && allowed(path) && (!file || (file.path === path && file.stat.mtime === expectedMtime)) &&
        !projects.some(p => p.archived && under(path, p.path));
    };
    if (!await canCommit()) return denied("项目已归档、授权或文件发生变化");
    const title = create ? "新建笔记" : action === "appendNote" ? "追加笔记" : "替换笔记片段";
    const preview = path + "\n" + (action === "replaceText" ? "原文：\n" + find + "\n" : "") + "写入：\n" + text;
    if (!await ctx.confirm(title, preview)) return denied("用户取消了操作");
    if (!await canCommit()) return denied("确认期间授权或文件发生变化");
    if (file) {
      await vault.process(file, current => {
        if (current !== before || file.path !== path || !authorized() || !allowed(path)) throw Error("conflict");
        return after;
      });
    } else await vault.create(path, after);
    return success({ path, action });
  } catch {
    return denied("操作失败，请检查文件、父目录和版本后重试");
  }
}
