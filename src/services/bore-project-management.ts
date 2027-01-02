import { TFolder, type App } from "obsidian";
import type { PluginSettings } from "../types/settings.types";
import type { BoreRequest } from "./bore-workspace";
import type { ZENdianAPIV1 } from "./zendian-api";
import type { ServiceManager } from "../homepage/services/ServiceManager";
import { getProjectCategoryFolder } from "../homepage/project-categories";
import { getProjectSubfolderName } from "../homepage/project-subfolders";
import { ProjectCreationService, previewProjectCreation } from "../homepage/services/ProjectCreationService";
import { ProjectRegistry } from "../homepage/services/ProjectRegistry";
import { registerProject } from "../homepage/services/register-project";
import { archiveProject, computeArchiveTargetPath } from "../homepage/services/project-archive-service";
import { PROJECT_HOME_FILENAME, findProjectHomeFile, isDirectVaultFile } from "../homepage/services/ProjectHomeFileResolver";
import { isPortableProjectPath } from "../utils/project-path";
import { hasSensitiveMaterial } from "./analysis-envelope";

export type ProjectManagement = {
  defaults: () => Pick<PluginSettings["homepage"], "projectCategories" | "projectSubfolders">;
  services: () => ServiceManager;
};
export const managementActions = ["createProject","registerProject","editProject","archiveProject"];
const busy = new WeakSet<App>();

// An unindexed file or dangling link must not be treated as an empty destination.
function hasDiskEntry(app: App, path: string): boolean {
  const adapter = app.vault.adapter as Partial<import("obsidian").FileSystemAdapter>;
  if (!adapter?.getBasePath) return false;
  try {
    const load = require;
    const fs: typeof import("node:fs") = load("fs");
    fs.lstatSync(adapter.getBasePath()+"/"+path);
    return true;
  } catch (error) { return (error as NodeJS.ErrnoException).code!=="ENOENT"; }
}

export async function manageProject(
  app: App, api: ZENdianAPIV1, config: ProjectManagement, request: BoreRequest,
  selected: {id:string;path:string} | undefined, live: () => boolean,
  approve: (title:string, message:string, force:boolean) => Promise<boolean>,
) {
  const {action,expectedRevision} = request;
  const create = action === "createProject", register = action === "registerProject";
  const archive = action === "archiveProject";
  const keys = ["action", ...(register ? ["path"] : [
    ...(create ? [] : ["projectId","expectedRevision"]), ...(archive ? [] : ["name","category","description"])
  ])];
  if (Object.keys(request).some(k=>!keys.includes(k)) || hasSensitiveMaterial(JSON.stringify(request)))
    throw Error("项目参数无效或含敏感信息");
  const defaults = config.defaults();
  const snapshot = JSON.stringify(defaults);
  const categories = defaults.projectCategories;
  const name = request.name?.trim(), description = request.description?.trim();
  const category = request.category?.trim() ?? (create ? categories[0]?.name ?? "未分类" : undefined);
  const matches = categories.filter(c=>c.name===category);
  const cat = matches[0];
  if (category !== undefined && matches.length!==1 && !(category==="未分类"&&!categories.length))
    throw Error("分类不存在或不唯一，请核对 listProjects");
  if ((create && !name) || (request.name!==undefined && (!name || name.length>100 || name.includes("/") || !isPortableProjectPath(name))) ||
      (request.description!==undefined && !description)) throw Error("请提供有效项目名称或简介");
  const parent = cat ? getProjectCategoryFolder(cat) : "";
  const templates = cat ? defaults.projectSubfolders[cat.number] ?? [] : [];
  const options = {name:name??"",category:category??"未分类",description:description??"",parentPath:parent,
    icon:"lucide-folder",subfolders:templates.map(t=>({name:getProjectSubfolderName(t),icon:t.icon}))};
  if (create && parent.includes("/")) throw Error("分类目录无效");
  const preview = create ? previewProjectCreation(app,options) : undefined;
  if (preview?.conflict) throw Error(preview.conflict);
  const path = preview?.targetPath ?? (register ? request.path : selected?.path);
  const validPath = (p:string) => isPortableProjectPath(p) && !hasSensitiveMaterial(p) &&
    !p.split("/").some(part=>part===app.vault.configDir || part==="00 控制台" || /^ZENdian-project-staging-/i.test(part));
  if (!path || !validPath(path) || path.split("/").includes("归档")) throw Error("项目位置无效或已归档");
  const folder = app.vault.getAbstractFileByPath(path);
  const home = selected && findProjectHomeFile(app,path);
  const target = archive ? computeArchiveTargetPath(path) : path;
  if (!target || !validPath(target)) throw Error("目标路径无效");
  const direct = (p:string) => !p || isDirectVaultFile(app,p,true) ||
    (!app.vault.getAbstractFileByPath(p) && !hasDiskEntry(app,p));
  const vacant = (p:string) => !app.vault.getAbstractFileByPath(p) && !hasDiskEntry(app,p);
  if ((create || archive) && !vacant(target)) throw Error("目标目录已存在");
  if (register && !vacant(path+"/"+PROJECT_HOME_FILENAME)) throw Error("项目主页已存在");
  const current = () => live() && api.getCapabilities().allowManageProject && snapshot===JSON.stringify(config.defaults()) &&
    (!(create || archive) || vacant(target)) &&
    (!register || vacant(path+"/"+PROJECT_HOME_FILENAME)) &&
    (create ? direct(parent) : folder instanceof TFolder && folder===app.vault.getAbstractFileByPath(path) && isDirectVaultFile(app,path,true)) &&
    (!selected || (!!home && findProjectHomeFile(app,path)===home && isDirectVaultFile(app,home.path))) &&
    (!archive || direct(target.slice(0,target.lastIndexOf("/"))));
  const unchanged = () => current() && (!selected || home?.stat.mtime===expectedRevision);
  const check = () => { if (!unchanged()) throw Error("授权、路径或版本已变化，请重新核对"); };
  check();
  if (selected && !archive && !name && !description && !category) throw Error("缺少要编辑的属性");
  const message = preview ? preview.tree.join("\n") + (description ? "\n"+description : "") :
    register ? path+"\n只新增项目主页，保留原目录内容。此目录将纳入已授权的项目访问范围。" :
    archive ? path+" → "+target+"\n标为已完成并冻结，移动整个目录，保留历史。" :
    path+"\n仅更新属性，不移动目录。\n"+JSON.stringify({name,category,description});
  if (hasSensitiveMaterial(message)) throw Error("项目参数含敏感信息");
  if (!await approve(create?"创建项目":register?"登记现有文件夹":archive?"归档项目":"编辑项目属性",message,register||archive))
    throw Error("用户已取消，请停止");
  check();
  if (busy.has(app)) throw Error("另一项项目管理操作正在执行，请稍后核对");
  busy.add(app);
  try {
    let id = selected?.id;
    if (create) {
      id = (await new ProjectCreationService(app).create(options,check)).projectId;
    } else if (register && folder instanceof TFolder) {
      id = await registerProject(app,folder,path,check);
    } else if (id && archive) {
      const registry = await new ProjectRegistry(app).discover(live);
      check();
      const overlaps = (p:string) => !p || p==="/" || target===p || target.startsWith(p+"/") || p.startsWith(target+"/");
      if (!registry.projects.some(p=>p.projectId===id && p.folderPath===path && p.state==="ready") ||
          registry.projects.some(p=>overlaps(p.folderPath)) ||
          registry.errors.some(p=>overlaps(p.split("/").slice(0,-1).join("/").replace(/\/00 控制台$/,""))))
        throw Error("项目身份或归档位置冲突");
      const result = await archiveProject(app,config.services(),path,id,unchanged,current);
      if (!result.ok) throw Error(result.message);
    } else if (id && action==="editProject") {
      const saved = await config.services().projectData.mutateProjectConsoleData(path,data=>{
        if (data.archived || data.projectId!==id || !unchanged()) return false;
        if (name) data.name=name;
        if (description) data.description=description;
        if (category) data.type=category;
      },unchanged);
      if (!saved) throw Error("属性未保存，请刷新核对");
    } else throw Error("项目或目录不可用");
    const failure = "操作已提交但无法验证，请在本地核对，勿重复提交";
    if (!live()) throw Error(failure);
    const list = await api.listProjects({includeArchived:true});
    const rows = list.data?.filter(p=>p.projectId===id);
    const file = findProjectHomeFile(app,target);
    if (!live() || !list.ok || !id || rows?.length!==1 || rows[0].path!==target || !file || !isDirectVaultFile(app,file.path)) throw Error(failure);
    const data = JSON.parse(await app.vault.read(file));
    if (!live() || data.projectId!==id || !!data.archived!==archive || (name && name!==data.name) ||
        (category && category!==data.type) || (description && description!==data.description)) throw Error(failure);
    return {verified:true,action,projectId:id,path:target,name:data.name,category:data.type,archived:archive,version:file.stat.mtime};
  } finally { busy.delete(app); }
}
