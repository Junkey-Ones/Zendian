import { ProjectTool } from "./ProjectTools";
import { Notice, Setting } from "obsidian";
import { ProjectPackageService } from "./services/ProjectPackageService";
import { getServiceManager } from "./services/ServiceManager";

export class ProjectImportModal extends ProjectTool {
  private selectionVersion = 0;
  protected size = { width: 560, height: 500 };
  protected title = "导入项目迁移包";
  protected icon = "package";
  protected caption = "选择 ZENdian 导出的 ZIP，仅导入到新目录";
  protected onOpen(): void {
    const c = this.contentEl;
    const cancel = this.actions.createEl("button", { text: "取消" });
    cancel.onclick = this.close;
    const submit = this.actions.createEl("button", { text: "确认导入到新目录", cls: "mod-cta" });
    submit.disabled = true;
    const source = c.createDiv({ cls: "zd-tool-group" });
    source.createEl("h3", { text: "项目迁移包" });
    const input = source.createEl("input", { attr: { type: "file", accept: ".zip", "aria-label": "项目迁移包" } });
    source.createEl("p", { text: "选择后可预览项目和历史信息。当前库已有原项目时，请使用独立副本。" });
    const preview = c.createDiv({ cls: "zd-tool-group" });
    const warning = c.createDiv({ attr: { role: "alert" } });
    input.focus();
    let bytes: Uint8Array | null = null, destination = "", independent = true;
    const serviceManager = getServiceManager(this.app);
    const service = new ProjectPackageService(this.app, serviceManager.snapshots);
    input.addEventListener("change", async () => {
      if (input.disabled) return;
      submit.disabled = true;
      warning.empty();
      const selection = ++this.selectionVersion;
      bytes = null; independent = true; preview.empty();
      try {
        const file = input.files?.[0]; if (!file) return;
        if (file.size > 512 * 1024 * 1024) throw new Error("项目包超过大小限制");
        const candidate = new Uint8Array(await file.arrayBuffer());
        if (selection !== this.selectionVersion) return;
        const data = service.inspect(candidate);
        bytes = candidate;
        preview.createEl("h3", { text: `${data.name} · ${data.entries.size} 个包条目 · ${data.historyIncluded ? "包含历史" : "不含历史"}` });
        destination = `${data.name.replace(/[\\/:*?"<>|]/g, "_")}_导入`;
        new Setting(preview).setName("新目录路径").addText(text => text.setValue(destination).onChange(value => { destination = value; }));
        new Setting(preview).setName("作为独立副本").setDesc("生成新项目 ID；关闭时保留原身份并检查冲突").addToggle(toggle => toggle.setValue(true).onChange(value => { independent = value; }));
        submit.disabled = false;
        submit.onclick = async () => {
          if (!bytes || submit.disabled || selection !== this.selectionVersion) return;
          const importedPath = destination.trim();
          submit.disabled = cancel.disabled = preview.inert = true;
          warning.empty();
          input.disabled = true;
          try {
            await service.import(bytes, importedPath, independent, serviceManager.snapshots);
          } catch (error) { warning.setText(String(error)); submit.disabled = cancel.disabled = preview.inert = false; input.disabled = false; return; }
          new Notice(`项目已导入：${importedPath}`); this.close();
          try { await this.onChanged(); }
          catch (error) { console.error("[ProjectImport] 导入已完成，索引刷新失败", error); new Notice("项目已导入，但索引刷新失败，请使用项目检查重新扫描"); }
        };
      } catch (error) { if (selection === this.selectionVersion) warning.setText(String(error)); }
    });
  }
  onClose(): void { this.selectionVersion++; this.contentEl.empty(); }
}
