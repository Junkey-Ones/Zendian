import type { App, TFolder } from "obsidian";
import { ProjectRegistry } from "./ProjectRegistry";
import { createDefaultConsoleData } from "./project-factory";
import { PROJECT_HOME_FILENAME } from "./ProjectHomeFileResolver";

export async function registerProject(app: App, folder: TFolder, originalPath: string, check: () => void) {
  const result = await new ProjectRegistry(app).discover();
  const overlaps = (path: string) => !path || path === "/" || path === folder.path || folder.path.startsWith(path + "/") || path.startsWith(folder.path + "/");
  const conflict = result.projects.some(project => overlaps(project.folderPath));
  if (conflict) throw new Error("此目录已属于项目，或包含项目；请先处理现有项目关系");
  if (result.errors.some(path => overlaps(path.split("/").slice(0, -1).join("/").replace(/\/00 控制台$/, "")))) throw new Error("此目录涉及无法读取的项目主页，请先检查原文件，未创建新主页");
  check();
  if (folder.path !== originalPath || app.vault.getAbstractFileByPath(folder.path) !== folder) throw new Error("文件夹已移动或变化，请重新选择");
  const path = `${folder.path}/${PROJECT_HOME_FILENAME}`;
  if (app.vault.getAbstractFileByPath(path)) throw new Error("目标项目主页已存在，未覆盖");
  const data = createDefaultConsoleData(folder.name, "lucide-folder", "未分类");
  await app.vault.create(path, JSON.stringify(data, null, 2));
  return data.projectId!;
}
