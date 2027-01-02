import { App, TFolder, normalizePath } from "obsidian";
import { formatDate } from "../../utils/date";
import { loadProjectHome, mutateProjectHome } from "./ProjectHomeStore";
import { ProjectGitService } from "./project-git-service";
import type { ServiceManager } from "./ServiceManager";

export const ARCHIVE_FOLDER_NAME = "归档";

/**
 * 计算项目归档后的目标路径：
 * - `10_课程/混凝土结构` → `10_课程/归档/混凝土结构`
 * - `独立项目` → `归档/独立项目`
 * - 已位于 `.../归档/...` 下则返回 null，避免重复嵌套。
 */
export function computeArchiveTargetPath(projectPath: string): string | null {
  const clean = normalizePath(projectPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""));
  if (!clean) return null;
  const parts = clean.split("/").filter(Boolean);
  if (parts.length === 0 || parts.includes(ARCHIVE_FOLDER_NAME)) return null;
  if (parts.length === 1) return normalizePath(`${ARCHIVE_FOLDER_NAME}/${parts[0]}`);
  return normalizePath(`${parts[0]}/${ARCHIVE_FOLDER_NAME}/${parts[parts.length - 1]}`);
}

export interface ArchiveProjectResult {
  ok: boolean;
  targetPath?: string;
  message: string;
}

async function ensureFolder(app: App, folderPath: string): Promise<void> {
  const parts = normalizePath(folderPath).split("/").filter(Boolean);
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    const existing = app.vault.getAbstractFileByPath(current);
    if (!existing) await app.vault.createFolder(current);
    else if (!(existing instanceof TFolder)) throw new Error(`路径 ${current} 已被同名文件占用`);
  }
}

/**
 * 无损归档冻结：
 * - 标记 `archived: true`、`archivedFromPath`、`status: "completed"`（冻结停管）；
 * - 移动到 `大分类/归档/<项目名>`；
 * - **保留 `.git` 历史不删除**，随时可通过「取消归档」一键恢复。
 */
export async function archiveProject(
  app: App,
  services: ServiceManager,
  projectPath: string,
  expectedId?: string | null,
  current?: () => boolean,
  beforeMove?: () => boolean,
): Promise<ArchiveProjectResult> {
  if (current && !current()) return {ok:false,message:"授权或版本已变化"};
  const cleanSource = normalizePath(projectPath);
  const folder = app.vault.getAbstractFileByPath(cleanSource);
  if (!(folder instanceof TFolder)) return { ok: false, message: "找不到项目文件夹" };

  const targetPath = computeArchiveTargetPath(cleanSource);
  if (!targetPath) return { ok: false, message: "项目已在归档目录中" };
  if (app.vault.getAbstractFileByPath(targetPath)) {
    return { ok: false, message: `归档目标「${targetPath}」已存在，已停止归档以防覆盖` };
  }

  try {
    await ensureFolder(app, targetPath.slice(0, targetPath.lastIndexOf("/")));
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }

  const stamp = new Date().toISOString();
  let restore: (() => Promise<boolean>) | undefined;
  const marked = await mutateProjectHome(app, cleanSource, (data) => {
    if (data.archived || (expectedId !== undefined && (data.projectId ?? null) !== expectedId)) return false;
    const prior = {archived:data.archived,archivedAt:data.archivedAt,archivedFromPath:data.archivedFromPath,status:data.status,updatedAt:data.updatedAt};
    restore = () => mutateProjectHome(app, cleanSource, latest => {
      if (latest.projectId!==data.projectId || latest.archivedAt!==stamp || !latest.archived ||
          latest.archivedFromPath!==cleanSource || latest.status!=="completed") return false;
      Object.assign(latest,prior);
    });
    data.archived = true;
    data.archivedAt = stamp;
    data.archivedFromPath = cleanSource;
    data.status = "completed";
    data.updatedAt = formatDate(new Date());
  }, current);
  if (!marked) return { ok: false, message: "无法写入归档状态，请先刷新重试" };

  try {
    if ((beforeMove && !beforeMove()) || app.vault.getAbstractFileByPath(targetPath) ||
        app.vault.getAbstractFileByPath(cleanSource)!==folder) throw Error("授权或目录已变化");
    await app.fileManager.renameFile(folder, targetPath);
  } catch (error) {
    const restored = folder.path===cleanSource && app.vault.getAbstractFileByPath(cleanSource)===folder && await restore?.();
    return { ok: false, message: `移动项目目录失败（${restored?"已恢复归档前状态":"请核对目录及冻结状态"}）：${error instanceof Error ? error.message : String(error)}` };
  }

  try {
    await services.rebaseProjectPath(cleanSource, targetPath);
  } catch (error) {
    console.error("[archiveProject] 迁移项目路径失败", error);
  }

  return {
    ok: true,
    targetPath,
    message: `项目已归档冻结至「${targetPath}」（历史已保留，可随时取消归档）`,
  };
}

/**
 * 取消归档：将项目移回原路径（`archivedFromPath` 或去掉 `归档/` 段），
 * 解除冻结并恢复本地 Git 自动暂存。
 */
export async function unarchiveProject(
  app: App,
  services: ServiceManager,
  archivedPath: string,
  gitService?: ProjectGitService,
): Promise<ArchiveProjectResult> {
  const cleanSource = normalizePath(archivedPath);
  const folder = app.vault.getAbstractFileByPath(cleanSource);
  if (!(folder instanceof TFolder)) return { ok: false, message: "找不到归档项目文件夹" };

  const record = await loadProjectHome(app, cleanSource);
  const fallbackParts = cleanSource.split("/").filter((p) => p && p !== ARCHIVE_FOLDER_NAME);
  const targetPath = normalizePath(
    record?.data.archivedFromPath && !record.data.archivedFromPath.split("/").includes(ARCHIVE_FOLDER_NAME)
      ? record.data.archivedFromPath
      : fallbackParts.join("/"),
  );
  if (!targetPath || targetPath === cleanSource) {
    return { ok: false, message: "无法确定原项目位置" };
  }
  if (app.vault.getAbstractFileByPath(targetPath)) {
    return { ok: false, message: `原路径「${targetPath}」已被占用，请先清理或手动移动` };
  }

  const parent = targetPath.includes("/") ? targetPath.slice(0, targetPath.lastIndexOf("/")) : "";
  if (parent) {
    try {
      await ensureFolder(app, parent);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  try {
    await app.fileManager.renameFile(folder, targetPath);
  } catch (error) {
    return { ok: false, message: `恢复项目目录失败：${error instanceof Error ? error.message : String(error)}` };
  }

  await mutateProjectHome(app, targetPath, (data) => {
    data.archived = false;
    data.archivedAt = undefined;
    data.archivedFromPath = undefined;
    data.status = "implementing";
    data.updatedAt = formatDate(new Date());
  });

  try {
    await services.rebaseProjectPath(cleanSource, targetPath);
  } catch (error) {
    console.error("[unarchiveProject] 迁移项目路径失败", error);
  }

  const git = gitService ?? new ProjectGitService(app);
  void git.ensureProjectRepo(targetPath, { archived: false, gitIgnore: record?.data.gitIgnore });

  return {
    ok: true,
    targetPath,
    message: `项目已取消归档并恢复至「${targetPath}」`,
  };
}
