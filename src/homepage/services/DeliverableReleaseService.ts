import { App, normalizePath, TFile, TFolder } from "obsidian";
import type { SettingsManager } from "../../core/settings-manager";
import { ProjectRegistry } from "./ProjectRegistry";
import { findProjectHomeFile, isDirectVaultFile } from "./ProjectHomeFileResolver";
import type { ProjectConsoleData, ProjectConsoleDeliverable } from "../types";
import { getProjectCategoryFolder } from "../project-categories";
import { createStoreZip } from "../../utils/zip-writer";
import { registerDeliverableFolder, isDeliverablePath } from "./DeliverablePathRegistry";
import { loadProjectHome, mutateProjectHome } from "./ProjectHomeStore";
import { isPortableProjectPath } from "../../utils/project-path";
import { readStoreZip } from "../../utils/zip-reader";

const MANIFEST_NAME = ".zendian-release.json";

export interface ReleaseTarget {
  file: TFile;
  homePath: string;
  projectId: string | null;
  projectType?: string;
  current: () => boolean;
}

const activeReleases = new WeakMap<App, Set<string>>();

function matches(data: ProjectConsoleData, target: ReleaseTarget): boolean {
  return !data.archived && data.status !== "archived" && (data.projectId ?? null) === target.projectId &&
    (target.projectType === undefined || data.type === target.projectType);
}

export interface DeliverableReleaseInput {
  target?: ReleaseTarget;
  projectPath: string;
  projectType?: string;
  releaseName: string;
  description: string;
  sourcePaths: string[];
}

export interface ResolvedDeliverableFolder {
  categoryNumber: string;
  folderName: string;
  path: string;
}

/**
 * The archive is durable, but the project-home record was not committed.
 * Keeping this as a typed error lets the UI offer an exact recovery action
 * instead of asking the user to rediscover the generated ZIP manually.
 */
export class DeliverableReleasePendingRecordError extends Error {
  readonly name = "DeliverableReleasePendingRecordError";

  constructor(
    message: string,
    readonly archivePath: string,
  ) {
    super(message);
  }
}

export class DeliverableReleaseService {
  constructor(
    private app: App,
    private settingsManager: SettingsManager,
  ) {}

  resolveFolder(projectPath: string, projectType?: string): ResolvedDeliverableFolder | null {
    const settings = this.settingsManager.getSettings().homepage;
    const normalizedProject = normalizePath(projectPath);
    const parentPath = normalizedProject.includes("/")
      ? normalizedProject.slice(0, normalizedProject.lastIndexOf("/"))
      : "";
    const parentName = parentPath.includes("/") ? parentPath.slice(parentPath.lastIndexOf("/") + 1) : parentPath;
    const category = projectType ? settings.projectCategories.find(item => item.name === projectType) : settings.projectCategories.find((item) =>
      getProjectCategoryFolder(item) === parentName
    );

    const folderName = (category ? settings.projectDeliverableFolders[category.number]?.trim() : "") || "交付物";
    if (!this.isSafeDirectChild(folderName)) return null;
    registerDeliverableFolder(this.app, normalizedProject, folderName);
    return {
      categoryNumber: category?.number || "",
      folderName,
      path: normalizePath(`${normalizedProject}/${folderName}`),
    };
  }

  listSelectableFiles(projectPath: string, projectType?: string): TFile[] {
    const project = this.app.vault.getAbstractFileByPath(normalizePath(projectPath));
    if (!(project instanceof TFolder)) return [];
    const releaseFolder = this.resolveFolder(projectPath, projectType)?.path;
    const files: TFile[] = [];
    const visit = (folder: TFolder): void => {
      for (const child of folder.children) {
        if (isDeliverablePath(this.app, projectPath, child.path)) continue;
        if (releaseFolder && (child.path === releaseFolder || child.path.startsWith(`${releaseFolder}/`))) continue;
        if (child instanceof TFolder) visit(child);
        else if (child instanceof TFile && child.extension.toLowerCase() !== "home") files.push(child);
      }
    };
    visit(project);
    return files.sort((a, b) => a.path.localeCompare(b.path, "zh-CN"));
  }

  // 同一个库中的不同视图也不能同时生成或补写同一个项目的交付记录。
  private async exclusive<T>(path: string, run: () => Promise<T>): Promise<T> {
    const busy = activeReleases.get(this.app) ?? new Set<string>();
    if (busy.has(path)) throw new Error("正在处理此项目的交付物，请等待完成");
    activeReleases.set(this.app, busy);
    busy.add(path);
    try { return await run(); }
    finally { busy.delete(path); }
  }

  private current(path: string, target: ReleaseTarget): boolean {
    return target.current() && target.file.path === target.homePath &&
      this.app.vault.getAbstractFileByPath(target.homePath) === target.file &&
      findProjectHomeFile(this.app, path) === target.file && isDirectVaultFile(this.app, target.homePath);
  }

  private async writable(path: string, expected?: ReleaseTarget) {
    if (!isPortableProjectPath(path) || (expected && !this.current(path, expected))) throw new Error("项目位置已变化，请重新打开交付物面板");
    const { projects } = await new ProjectRegistry(this.app).discover();
    const entry = projects.find(p => p.folderPath === path);
    if (!entry || (entry.state !== "ready" && entry.state !== "legacy")) throw new Error("项目身份或目录冲突，请重新检查项目");
    const record = await loadProjectHome(this.app, path);
    if (!record) throw new Error("项目主页不可读取，无法确认发布包归属");
    const target: ReleaseTarget = expected ?? {
      file: record.file, homePath: entry.homePath, projectId: entry.projectId, current: () => true,
    };
    if (entry.data.archived || record.data.archived || record.data.status === "archived") throw new Error("项目已归档，交付物只读");
    if (!this.current(path, target) || entry.homePath !== target.homePath || record.file !== target.file ||
        !matches(entry.data, target) || !matches(record.data, target)) throw new Error("项目身份已变化，请重新打开交付物面板");
    return { target, data: record.data };
  }

  publish(input: DeliverableReleaseInput): Promise<ProjectConsoleDeliverable> {
    return this.exclusive(input.projectPath, () => this.publishOnce({ ...input, sourcePaths: [...input.sourcePaths] }));
  }

  private async publishOnce(input: DeliverableReleaseInput): Promise<ProjectConsoleDeliverable> {
    const name = this.validateReleaseName(input.releaseName);
    const folder = this.resolveFolder(input.projectPath, input.projectType);
    if (!folder) throw new Error("交付物文件夹配置含有无效名称，请在设置中修正");
    if (!input.sourcePaths.length) throw new Error("请至少选择一个交付文件");

    const projectPrefix = `${normalizePath(input.projectPath)}/`;
    const selected: TFile[] = [];
    const basenames = new Set<string>();
    for (const sourcePath of input.sourcePaths) {
      const normalized = normalizePath(sourcePath);
      if (normalized !== sourcePath || !isPortableProjectPath(sourcePath) || !normalized.startsWith(projectPrefix) || normalized.startsWith(`${folder.path}/`) || isDeliverablePath(this.app, input.projectPath, normalized)) {
        throw new Error("只能选择当前项目内、交付物文件夹之外的文件");
      }
      const file = this.app.vault.getAbstractFileByPath(normalized);
      if (!(file instanceof TFile) || file.path !== normalized || !isDirectVaultFile(this.app, normalized) || file.extension.toLowerCase() === "home") {
        throw new Error(`无法交付该文件：${normalized}`);
      }
      if (file.name.toLocaleLowerCase() === MANIFEST_NAME) throw new Error(`${MANIFEST_NAME} 是系统保留文件名`);
      const key = file.name.normalize("NFC").toLowerCase();
      if (basenames.has(key)) throw new Error(`发现同名文件：${file.name}，请取消其中一个文件后再提交`);
      basenames.add(key);
      selected.push(file);
    }

    const zipPath = normalizePath(`${folder.path}/${name}.zip`);
    const { target, data: existingData } = await this.writable(input.projectPath, input.target);
    const current = () => this.current(input.projectPath, target);
    if (!target.projectId) {
      const assigned = globalThis.crypto.randomUUID();
      const migrated = await mutateProjectHome(this.app, input.projectPath, data => {
        if (!matches(data, target)) return false;
        data.projectId = assigned;
      }, current);
      if (!migrated) throw new Error("旧项目身份建立失败，未生成发布包");
      target.projectId = assigned;
    }
    const projectId = target.projectId;
    if (existingData.deliverables.some((item) => item.format === "zip" && item.name === name)) {
      throw new Error(`版本“${name}”已经存在，请修改发布名称`);
    }
    if (this.app.vault.getAbstractFileByPath(zipPath)) {
      throw new Error(`版本“${name}”已经存在，请修改发布名称`);
    }

    const createdAt = new Date().toISOString();
    const releaseId = `release-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const observed = selected.map(file => ({ file, path: file.path, name: file.name, size: file.stat.size, mtime: file.stat.mtime }));
    if (observed.reduce((sum, item) => sum + item.size, 0) > 256 * 1024 * 1024) throw new Error("单次交付文件超过 256 MB，请分批发布");
    const entries = [];
    for (const item of observed) {
      const data = new Uint8Array(await this.app.vault.readBinary(item.file));
      if (data.byteLength !== item.size) throw new Error("发布期间源文件发生变化，请重试");
      entries.push({ name: item.name, data, modifiedAt: new Date(item.mtime) });
    }
    const verifySources = () => {
      if (observed.some(item => item.file.path !== item.path || item.file.stat.size !== item.size || item.file.stat.mtime !== item.mtime || this.app.vault.getAbstractFileByPath(item.path) !== item.file)) throw new Error("发布期间源文件发生变化，请重试");
    };
    verifySources();
    const manifest = {
      schemaVersion: 1,
      releaseId,
      projectPath: normalizePath(input.projectPath),
      projectId,
      versionName: name,
      description: input.description.trim(),
      createdAt,
      files: observed.map((item) => ({
        sourcePath: item.path.slice(projectPrefix.length),
        releaseName: item.name,
        size: item.size,
      })),
    };
    entries.push({
      name: MANIFEST_NAME,
      data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
      modifiedAt: new Date(createdAt),
    });

    const latest = await this.writable(input.projectPath, target);
    if (latest.data.deliverables.some(item => item.path === zipPath.slice(projectPrefix.length) ||
        (item.format === "zip" && item.name === name))) throw new Error("版本已经存在，请修改发布名称");
    if (!this.app.vault.getAbstractFileByPath(folder.path)) {
      await this.app.vault.createFolder(folder.path);
      await this.writable(input.projectPath, target);
    }
    if (!current() || this.app.vault.getAbstractFileByPath(zipPath)) throw new Error("项目已变化或发布包已存在，请检查后重试");
    verifySources();
    const zip = createStoreZip(entries);
    const buffer = zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer;
    await this.app.vault.createBinary(zipPath, buffer);

    const release: ProjectConsoleDeliverable = {
      id: releaseId,
      name,
      path: zipPath.slice(projectPrefix.length),
      description: input.description.trim() || undefined,
      createdAt,
      format: "zip",
      fileCount: selected.length,
    };
    let committed = false;
    try {
      await this.writable(input.projectPath, target);
      committed = await mutateProjectHome(this.app, input.projectPath, data => {
        if (!matches(data, target) || data.deliverables.some(item => item.path === release.path || (item.format === "zip" && item.name === name))) return false;
        data.deliverables.push(release);
      }, current);
    } catch {
      // ZIP 已持久化，不能让调用方把登记异常当作可以直接重新发布的失败。
    }
    if (!committed) {
      throw new DeliverableReleasePendingRecordError(
        `ZIP 已生成在 ${zipPath}，但项目记录未保存；请使用“补登记已有发布包”，不要重复发布`,
        zipPath,
      );
    }
    return release;
  }

  deleteArchive(projectPath: string, _projectType: string, deliverable: ProjectConsoleDeliverable, expected?: ReleaseTarget): Promise<void> {
    return this.exclusive(projectPath, () => this.deleteOnce(projectPath, deliverable, expected));
  }

  private async deleteOnce(projectPath: string, deliverable: ProjectConsoleDeliverable, expected?: ReleaseTarget): Promise<void> {
    if (deliverable.format !== "zip") return;
    if (!isPortableProjectPath(deliverable.path) || deliverable.path.split("/").length !== 2 || !deliverable.path.toLowerCase().endsWith(".zip")) throw new Error("交付物路径无效，已停止删除");
    const projectPrefix = `${normalizePath(projectPath)}/`;
    const { target, data } = await this.writable(projectPath, expected);
    const registered = (d: ProjectConsoleData) => d.deliverables.some(item => item.format === "zip" &&
      item.id === deliverable.id && item.path === deliverable.path && item.name === deliverable.name &&
      (item.id || item.createdAt === deliverable.createdAt));
    if (!registered(data)) throw new Error("交付物身份与项目记录不一致，未删除");
    const archivePath = normalizePath(`${projectPrefix}${deliverable.path}`);
    const file = this.app.vault.getAbstractFileByPath(archivePath);
    if (!file) return;
    if (!(file instanceof TFile) || !isDirectVaultFile(this.app, archivePath)) throw new Error("交付物位置当前不是文件，已停止删除");
    const mtime = file.stat.mtime, size = file.stat.size;
    const entries = readStoreZip(new Uint8Array(await this.app.vault.readBinary(file)));
    const manifestBytes = entries.get(MANIFEST_NAME);
    if (!manifestBytes) throw new Error("ZIP 不包含发布清单，请核对文件后手动处理");
    const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes));
    if (manifest.schemaVersion !== 1 || manifest.versionName !== deliverable.name || (deliverable.id && manifest.releaseId !== deliverable.id)) throw new Error("ZIP 发布身份与项目记录不一致，未删除");
    if (manifest.projectId && manifest.projectId !== target.projectId) throw new Error("发布包项目身份不符，未删除");
    if (!registered((await this.writable(projectPath, target)).data)) throw new Error("交付物记录已变化，未删除");
    if (this.app.vault.getAbstractFileByPath(archivePath) !== file || file.path !== archivePath || file.stat.mtime !== mtime || file.stat.size !== size) throw new Error("校验期间 ZIP 已变化，未删除");
    await this.app.vault.trash(file, false);
  }

  recoverArchive(projectPath: string, relativePath: string, expected?: ReleaseTarget): Promise<ProjectConsoleDeliverable> {
    return this.exclusive(projectPath, () => this.recoverOnce(projectPath, relativePath, expected));
  }

  private async recoverOnce(projectPath: string, relativePath: string, expected?: ReleaseTarget): Promise<ProjectConsoleDeliverable> {
    const project = await this.writable(projectPath, expected);
    if (!isPortableProjectPath(relativePath) || relativePath.split("/").length !== 2 || !relativePath.toLowerCase().endsWith(".zip")) throw new Error("请选择项目内交付目录中的 ZIP");
    const path = `${normalizePath(projectPath)}/${relativePath}`;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || !isDirectVaultFile(this.app, path)) throw new Error("发布包不存在");
    const size = file.stat.size, mtime = file.stat.mtime;
    const entries = readStoreZip(new Uint8Array(await this.app.vault.readBinary(file)));
    const bytes = entries.get(MANIFEST_NAME);
    if (!bytes) throw new Error("文件不是可识别的发布包");
    const manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (manifest.schemaVersion !== 1 || typeof manifest.releaseId !== "string" || !manifest.releaseId || typeof manifest.versionName !== "string" || !Array.isArray(manifest.files) || !Number.isFinite(Date.parse(manifest.createdAt))) throw new Error("发布清单无效");
    if (manifest.projectId ? manifest.projectId !== project.data.projectId : manifest.projectPath !== normalizePath(projectPath)) throw new Error("发布包记录的项目归属不同，请先核对");
    const declared = new Set<string>();
    for (const item of manifest.files) {
      if (!item || typeof item.releaseName !== "string" || item.releaseName === MANIFEST_NAME || declared.has(item.releaseName) || !entries.has(item.releaseName) || entries.get(item.releaseName)!.byteLength !== item.size) throw new Error("发布清单与包内文件不一致");
      declared.add(item.releaseName);
    }
    if (!declared.size || entries.size !== declared.size + 1) throw new Error("发布清单未完整覆盖包内文件");
    const release: ProjectConsoleDeliverable = { id: manifest.releaseId, name: manifest.versionName, path: relativePath, format: "zip", createdAt: manifest.createdAt, description: typeof manifest.description === "string" ? manifest.description : undefined, fileCount: manifest.files.length };
    await this.writable(projectPath, project.target);
    const current = () => this.current(projectPath, project.target) && this.app.vault.getAbstractFileByPath(path) === file &&
      file.path === path && file.stat.mtime === mtime && file.stat.size === size;
    const saved = await mutateProjectHome(this.app, projectPath, data => {
      if (!matches(data, project.target)) return false;
      if (file.path !== path || file.stat.size !== size || file.stat.mtime !== mtime) return false;
      if (data.deliverables.some(item => item.id === release.id || item.path === relativePath || (item.format === "zip" && item.name === release.name))) return false;
      data.deliverables.push(release);
    }, current);
    if (!saved) throw new Error("记录已存在、文件已变化或主页保存失败，未重复登记");
    return release;
  }

  private validateReleaseName(value: string): string {
    const name = value.trim();
    if (!name) throw new Error("请填写发布名称");
    if (!isPortableProjectPath(name) || name.includes("/")) {
      throw new Error("发布名称不能以点开头，也不能包含 \\\\ / : * ? \" < > |");
    }
    return name;
  }

  private isSafeDirectChild(folderName: string | undefined): folderName is string {
    return !!folderName && !folderName.includes("/") && isPortableProjectPath(folderName);
  }
}
