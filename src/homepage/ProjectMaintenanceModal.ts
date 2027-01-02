import { ProjectTool } from "./ProjectTools";
import { Notice, Setting, TFile } from "obsidian";
import { ProjectRegistry, type RegisteredProject } from "./services/ProjectRegistry";
import { mutateProjectHome } from "./services/ProjectHomeStore";
import { getPluginDataPath } from "../utils/plugin-paths";
import { ProjectFileInventory, type DiscoveredChange } from "./services/ProjectFileInventory";
import { getServiceManager } from "./services";
import { TaskFileLinkService } from "./services/TaskFileLinkService";
import { assertMissingProjectRelinkSafe } from "./services/project-relink";

/** Explicit, reviewable maintenance; discovery itself never modifies project content. */
export class ProjectMaintenanceModal extends ProjectTool {
  protected title = "项目检查与关联";
  protected caption = "核对项目身份、目录位置和文件变化";
  protected icon = "scan-search";
  private generation = 0;
  private busy = false;
  private returnToList?: () => void;

  protected onOpen(): void {
    const close = this.actions.createEl("button", { text: "关闭" });
    close.onclick = this.close;
    const scan = this.actions.createEl("button", { text: "重新扫描", cls: "mod-cta" });
    scan.onclick = async () => {
      if (this.busy) return;
      this.busy = scan.disabled = true;
      try { await this.onChanged(); await this.refresh(); }
      catch (error) { new Notice(`重新核对失败：${String(error)}`); }
      finally { this.busy = scan.disabled = false; }
    };
    close.focus();
    void this.refresh();
  }
  protected onClose(): void { this.generation++; this.returnToList = undefined; }
  protected back(): boolean {
    if (!this.returnToList) return false;
    if (!this.busy) this.returnToList();
    return true;
  }

  private preview(title: string, message: string, label: string, apply: () => Promise<boolean>): void {
    if (this.busy || this.returnToList) return;
    const main = this.contentEl;
    const scroll = main.parentElement!;
    const y = scroll.scrollTop;
    const focus = main.ownerDocument.activeElement as HTMLElement | null;
    const generation = this.generation;
    const review = scroll.createDiv({ cls: "zd-panel-main" });
    const group = review.createDiv({ cls: "zd-tool-group" });
    group.createEl("h3", { text: title });
    group.createEl("p", { text: message });
    const footer = this.actions.parentElement!.createEl("footer", { cls: "zd-panel-actions" });
    const cancel = footer.createEl("button", { text: "取消" });
    const confirm = footer.createEl("button", { text: label, cls: "mod-cta" });
    main.hide();
    this.actions.hide();
    scroll.scrollTop = 0;
    cancel.focus();
    this.returnToList = () => {
      this.returnToList = undefined;
      review.remove();
      footer.remove();
      main.show();
      this.actions.show();
      scroll.scrollTop = y;
      if (focus?.isConnected) focus.focus({ preventScroll: true });
      else this.actions.querySelector("button")?.focus();
    };
    cancel.onclick = () => this.back();
    confirm.onclick = async () => {
      if (confirm.disabled || generation !== this.generation || !this.returnToList) return;
      confirm.disabled = cancel.disabled = true;
      try {
        if (await apply()) this.returnToList?.();
      } catch (error) { new Notice(String(error)); }
      finally { confirm.disabled = cancel.disabled = false; }
    };
  }

  private async refresh(): Promise<void> {
    try { await this.render(); }
    catch (error) { new Notice(`项目检查失败，原数据已保留：${String(error)}`); }
  }

  private async notifyChanged(): Promise<void> {
    try { await this.onChanged(); }
    catch (error) { console.error("[ProjectMaintenance] 身份已保存，重新核对失败", error); new Notice("项目身份已保存，但重新核对失败；请点击重新扫描"); }
  }

  private async render(): Promise<void> {
    const { contentEl } = this;
    const generation = ++this.generation;
    contentEl.empty();
    const summary = contentEl.createDiv({ cls: "zd-tool-group" });
    summary.createEl("h3", { text: "项目身份" });
    summary.createEl("p", { text: "建立身份前会备份原文件，保留目录和笔记。为副本建立独立身份时不会合并历史。" });
    const result = await new ProjectRegistry(this.app).discover();
    if (generation !== this.generation) return;
    summary.querySelector("h3")?.setText(`项目身份 · ${result.projects.length}`);
    const locationsPath = getPluginDataPath(this.app, "project-locations.json");
    if (await this.app.vault.adapter.exists(locationsPath)) {
      try {
        const stored = JSON.parse(await this.app.vault.adapter.read(locationsPath));
        if (generation !== this.generation) return;
        const missing = (Object.values(stored.locations || {}) as Array<{ projectId: string; name: string; path: string; missing: boolean; conflict?: string }>).filter(entry => entry.missing);
        const candidates = result.projects.filter(project => project.state === "legacy");
        const group = contentEl.createEl("details");
        if (missing.length) {
          group.createEl("summary", { text: `位置不可用 · ${missing.length}` });
          group.open = candidates.length > 0;
          group.createEl("p", { text: candidates.length
            ? "选择无身份的项目主页可恢复原身份，不会按名称自动合并。"
            : "没有可关联的无身份项目。请先确认目录和项目主页是否已完成同步。若主页丢失，请从备份或历史恢复，避免误建新身份。" });
        } else group.remove();
        for (const entry of missing) {
          const row = new Setting(group).setName(entry.name).setDesc(`上次位置：${entry.path}`);
          if (entry.conflict) row.setDesc(entry.conflict + ` 原记录位置：${entry.path}`);
          let selected = "";
          if (candidates.length) {
            row.addDropdown(input => {
              input.addOption("", "选择要关联的项目主页");
              for (const project of candidates) input.addOption(project.homePath, `${project.name} · ${project.folderPath}`);
              input.onChange(value => { selected = value; });
            });
            row.addButton(button => button.setButtonText("预览关联").onClick(() => {
              const target = candidates.find(project => project.homePath === selected);
              if (!target) { new Notice("请先选择项目主页"); return; }
              this.preview("确认项目关联", `将“${target.name}”（${target.folderPath}）关联为“${entry.name}”（原位置 ${entry.path}）。原历史将跟随此身份，目录和任务不合并。`, "确认关联", async () => {
                if (!await this.relink(target, entry.projectId, entry.path)) return false;
                await this.refresh();
                return true;
              });
            }));
          }
        }
      } catch { contentEl.createEl("p", { text: "项目位置索引无法读取，原数据已保留。" }); }
    }
    for (const project of result.projects) {
      const labels = { ready: "已登记", legacy: "尚未建立身份", duplicate: "身份或目录冲突", nested: "嵌套项目，需调整目录", root: "位于知识库根目录，需移入独立文件夹" };
      const row = new Setting(contentEl).setName(project.name).setDesc(`${labels[project.state]} · ${project.homePath}`);
      if (project.state === "legacy") row.addButton(button => button.setButtonText("建立身份").onClick(() => { void this.assign(project, false); }));
      if (project.state === "duplicate" && project.projectId && result.projects.filter(other => other.folderPath === project.folderPath).length === 1) {
        row.addButton(button => button.setButtonText("将此副本设为独立项目").onClick(() => { void this.assign(project, true); }));
      }
    }
    for (const path of result.errors) contentEl.createEl("p", { text: `无法读取，已保留原文：${path}` });
    if (!result.projects.length) contentEl.createEl("p", { text: "尚未发现项目主页。可从首页创建项目。" });
    const inventoryPath = getPluginDataPath(this.app, "project-file-inventory.json");
    if (await this.app.vault.adapter.exists(inventoryPath)) {
      try {
        const stored = JSON.parse(await this.app.vault.adapter.read(inventoryPath));
        if (generation !== this.generation) return;
        contentEl.createEl("h3", { text: "文件核对记录" });
        contentEl.createEl("p", { text: "以下是扫描发现的状态差异，时间为发现时间。可读取的小文件结合内容指纹核对，大附件依据大小和修改时间；缺失也可能来自移动或同步，不代表删除事实。" });
        const labels: Record<string, string> = { added: "发现新增", changed: "检测到文件变化", missing: "原位置未找到" };
        for (const change of (stored.changes || []).slice(-50).reverse()) {
          const project = result.projects.find(entry => entry.projectId === change.projectId);
          const candidate = change.kind === "added" && change.possiblePreviousPath && !change.resolution
            ? change
            : null;
          if (candidate) {
            const fromPath = project ? `${project.folderPath}/${candidate.possiblePreviousPath}` : "";
            const toPath = project ? `${project.folderPath}/${candidate.path}` : "";
            const fromExists = !!fromPath && !!this.app.vault.getAbstractFileByPath(fromPath);
            const toFile = toPath ? this.app.vault.getAbstractFileByPath(toPath) : null;
            const missingPair = (stored.changes || []).find((entry: DiscoveredChange) => entry.projectId === candidate.projectId && entry.kind === "missing" && entry.path === candidate.possiblePreviousPath && entry.discoveredAt === candidate.discoveredAt && !entry.resolution);
            const fingerprintChanged = !candidate.hash || !missingPair?.hash || candidate.hash.toLowerCase() !== missingPair.hash.toLowerCase() || !stored.projects?.[candidate.projectId]?.[candidate.path]?.hash || stored.projects[candidate.projectId][candidate.path].hash!.toLowerCase() !== candidate.hash.toLowerCase();
            const stale = !project?.projectId || fromExists || !(toFile instanceof TFile) || fingerprintChanged;
            const row = new Setting(contentEl)
              .setName(`${project?.name || change.projectId} · 可能改名：${candidate.possiblePreviousPath} → ${candidate.path}`)
              .setDesc(stale
                ? `${new Date(candidate.discoveredAt).toLocaleString()} · 候选已变化（路径或内容指纹已变化），请重新扫描后再确认。`
                : `${new Date(candidate.discoveredAt).toLocaleString()} · 内容指纹一致。确认后会迁移文件历史和项目内任务关联；不会删除任何文件。`);
            if (stale) continue;
            row.addButton(button => button.setButtonText("确认同一文件").onClick(async () => {
              if (this.busy) return;
              this.preview("确认文件改名", `将“${candidate.possiblePreviousPath}”确认改名为“${candidate.path}”。确认后会把历史版本、检查点和项目内任务关联迁移到新路径；原文件不会被删除。`, "确认并迁移", async () => {
                await this.confirmOfflineRename(candidate, project, generation);
                return true;
              });
            }));
          } else if (!change.resolution) {
            contentEl.createEl("p", { text: `${new Date(change.discoveredAt).toLocaleString()} · ${project?.name || change.projectId} · ${labels[change.kind] || change.kind}：${change.path}` });
          }
        }
      } catch { contentEl.createEl("p", { text: "文件核对记录无法读取，原数据已保留。" }); }
    }
  }

  private async relink(project: RegisteredProject, projectId: string, originalPath: string): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      const latest = await new ProjectRegistry(this.app).discover();
      assertMissingProjectRelinkSafe(originalPath, projectId, latest.projects);
      const target = latest.projects.find(entry => entry.homePath === project.homePath && entry.state === "legacy");
      if (!target) throw new Error("目标项目已变化，请重新检查");
      const file = this.app.vault.getAbstractFileByPath(target.homePath);
      if (!(file instanceof TFile)) return false;
      await this.app.vault.adapter.write(getPluginDataPath(this.app, `project-backup-${globalThis.crypto.randomUUID()}.json`), await this.app.vault.read(file));
      const saved = await mutateProjectHome(this.app, target.folderPath, data => {
        if (data.projectId) return false;
        data.projectId = projectId;
      });
      if (!saved) throw new Error("关联未保存，请刷新重试");
      await this.notifyChanged();
      new Notice("原项目身份已恢复");
      return true;
    } catch (error) { new Notice(String(error)); return false; }
    finally { this.busy = false; }
  }

  private async confirmOfflineRename(change: DiscoveredChange, project: RegisteredProject | undefined, generation: number): Promise<void> {
    if (!project?.projectId || !change.possiblePreviousPath || project.projectId !== change.projectId) throw new Error("项目身份已变化，请重新扫描");
    if (generation !== this.generation) throw new Error("项目检查界面已刷新，请重新打开");
    const fromRelative = change.possiblePreviousPath;
    const toRelative = change.path;
    const fromPath = `${project.folderPath}/${fromRelative}`;
    const toPath = `${project.folderPath}/${toRelative}`;
    const inventory = new ProjectFileInventory(this.app);
    const active = () => generation === this.generation && !!this.returnToList;
    if (this.busy || !active()) throw new Error("请重新检查文件状态");
    this.busy = true;
    try {
      const pair = await inventory.verifyRename(project, change);
      if (!active()) return;
      const rollbackHistory = await getServiceManager(this.app).rebaseFilePath(project.folderPath, fromPath, toPath);
      let rollbackLinks: (() => Promise<void>) | undefined;
      try {
        rollbackLinks = await new TaskFileLinkService(this.app, active).rename(fromPath, toPath, {
          folderPath: project.folderPath, projectId: project.projectId,
        });
        await inventory.verifyRename(project, change);
        if (!await inventory.confirmRename(project.projectId, fromRelative, toRelative, pair, active)) throw new Error("文件核对记录已变化，未确认改名");
      } catch (error) {
        const failures: string[] = [];
        try { await rollbackLinks?.(); } catch (rollbackError) { failures.push("任务关联回滚失败：" + String(rollbackError)); }
        try { await rollbackHistory(); } catch (rollbackError) { failures.push("历史回滚失败：" + String(rollbackError)); }
        if (failures.length) throw new Error([String(error), ...failures].join("；"));
        throw error;
      }
      try {
        await this.onChanged();
      } catch (error) {
        console.error("[ProjectMaintenance] 文件改名已确认，但重新核对失败", error);
        new Notice("文件改名已确认，但项目重新核对失败；请稍后点击重新扫描");
        return;
      }
      await this.refresh();
      new Notice("已确认文件改名，历史和任务关联已迁移");
    } finally {
      this.busy = false;
    }
  }

  private async assign(project: RegisteredProject, independent: boolean): Promise<void> {
    if (this.busy || this.returnToList) return;
    this.busy = true;
    try {
      const file = this.app.vault.getAbstractFileByPath(project.homePath);
      if (!(file instanceof TFile)) throw new Error("项目文件已移动，请重新检查");
      const original = await this.app.vault.read(file);
      const latestData = JSON.parse(original) as { projectId?: unknown };
      const latestProjectId = typeof latestData.projectId === "string" && latestData.projectId.trim()
        ? latestData.projectId
        : null;
      if (latestProjectId !== project.projectId) throw new Error("项目发生变化，请重新检查后再建立身份");
      const backup = getPluginDataPath(this.app, `project-backup-${globalThis.crypto.randomUUID()}.json`);
      await this.app.vault.adapter.write(backup, original);
      const success = await mutateProjectHome(this.app, project.folderPath, data => {
        if (data.projectId !== project.projectId && (data.projectId || project.projectId)) return false;
        if (independent) data.projectId = globalThis.crypto.randomUUID();
      });
      if (!success) throw new Error("项目发生变化，未更新；请刷新重试");
      await this.notifyChanged();
      new Notice("项目身份已保存，原始数据已备份");
      await this.refresh();
    } catch (error) { new Notice(String(error)); }
    finally { this.busy = false; }
  }
}
