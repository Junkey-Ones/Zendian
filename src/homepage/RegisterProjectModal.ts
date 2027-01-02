import { ProjectTool } from "./ProjectTools";
import { Notice, setIcon, TFolder } from "obsidian";
import { registerProject } from "./services/register-project";

export class RegisterProjectModal extends ProjectTool {
  private submitting = false;
  protected size = { width: 560, height: 520 };
  protected title = "登记现有文件夹";
  protected caption = "只添加项目主页，保留原有文件和目录结构";
  protected icon = "folder-plus";
  private closed = false;
  protected onClose(): void { this.closed = true; }
  protected onOpen(): void {
    const field = this.contentEl.createEl("input", { type: "search", placeholder: "搜索文件夹名称或路径", attr: { "aria-label": "搜索文件夹" } });
    const status = this.actions.createSpan({ cls: "zd-folder-choice", attr: { role: "status" } });
    const list = this.contentEl.createDiv({ cls: "zd-folder-list" });
    const cancel = this.actions.createEl("button", { text: "取消" });
    cancel.onclick = this.close;
    const submit = this.actions.createEl("button", { text: "登记项目", cls: "mod-cta" });
    let selected: TFolder | undefined;
    let path = "";
    let rows: HTMLElement[] = [];
    let index = -1;
    const select = (i: number) => {
      if (!rows[i]) return;
      rows[index]?.setAttribute("aria-pressed", "false");
      index = i;
      rows[i].setAttribute("aria-pressed", "true");
      rows[i].scrollIntoView({ block: "nearest" });
      selected = folders[i];
      path = rows[i].title;
      status.setText(path);
      status.title = path;
      submit.disabled = false;
    };
    let folders: TFolder[];
    const render = () => {
      list.empty();
      status.empty();
      status.title = "";
      selected = undefined;
      index = -1;
      submit.disabled = true;
      folders = this.getSuggestions(field.value);
      rows = folders.map((folder, i) => {
        const row = list.createEl("button", { cls: "zd-panel-row", attr: { title: folder.path, "aria-pressed": "false" } });
        setIcon(row.createSpan(), "folder");
        row.createSpan({ text: folder.path });
        row.onclick = () => select(i);
        row.tabIndex = -1;
        return row;
      });
      if (!rows.length) list.createEl("p", { text: "没有匹配的文件夹" });
    };
    field.oninput = render;
    this.contentEl.onkeydown = e => {
      if (e.isComposing || this.submitting) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        select(Math.max(0, Math.min(rows.length - 1, index + (e.key === "ArrowDown" ? 1 : -1))));
        if (e.target !== field) rows[index]?.focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (selected && rows[index]?.title === path) submit.click();
        else select(0);
      }
    };
    submit.onclick = async () => {
      if (!selected || this.submitting) return;
      submit.disabled = cancel.disabled = field.disabled = true;
      list.inert = true;
      try { await this.register(selected, path); }
      finally { submit.disabled = cancel.disabled = field.disabled = list.inert = false; }
    };
    render();
    field.focus();
  }
  getSuggestions(query: string): TFolder[] {
    return this.app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder && file.path !== "/" && file.path.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0, 100);
  }
  private async register(folder: TFolder, originalPath: string): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    try {
      await registerProject(this.app, folder, originalPath, () => { if (this.closed) throw Error("已取消"); });
      if (this.closed) return;
      this.close();
      new Notice("已登记项目，原有文件和目录结构已保留");
      try { await this.onChanged(); }
      catch (error) { console.error("[RegisterProject] 已登记，重新核对失败", error); new Notice("项目已登记，但重新核对失败，请使用项目检查重新扫描"); }
    } catch (error) { if (!this.closed) new Notice(String(error)); }
    finally { this.submitting = false; }
  }
}
