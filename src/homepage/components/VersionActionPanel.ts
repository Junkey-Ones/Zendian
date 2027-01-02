import { createContentPanel } from "../../ui/content-panel";
import type { GitRestorePreview, ProjectGitCommit } from "../services/project-git-service";

export type VersionAction = "create" | "rules" | "restore";
export interface VersionDraft {
  name: string;
  text: string;
  base: string[];
}

export const versionForms = {
  create: { title: "新建检查点", icon: "flag", save: "提交检查点", height: 386 },
  rules: { title: "忽略规则", icon: "list-filter", save: "保存并同步", height: 392 },
  restore: { title: "预览恢复", icon: "history", save: "确认恢复", height: 428 },
};

export function renderVersionAction(root: HTMLElement, kind: VersionAction, draft: VersionDraft, options: {
  path: string;
  commit?: ProjectGitCommit;
  preview: () => Promise<GitRestorePreview>;
  focus: (el: HTMLElement) => void;
  cancel: () => void;
  submit: (preview?: GitRestorePreview) => Promise<void>;
}) {
  const spec = versionForms[kind];
  const { panel, main, actions } = createContentPanel(root, {
    title: spec.title, subtitle: options.path, icon: spec.icon, actions: true,
  });
  panel.addClass("zd-overview-editor", "zd-version-action");
  panel.dataset.action = kind;
  const cancel = actions!.createEl("button", { text: "取消" });
  cancel.onclick = options.cancel;
  const save = actions!.createEl("button", { text: spec.save, cls: kind === "restore" ? "mod-warning" : "mod-cta" });
  let preview: GitRestorePreview | undefined;
  let busy = false;
  let focus: HTMLElement = cancel;
  if (kind === "restore" && options.commit) {
    const commit = options.commit;
    main.createEl("strong", { text: commit.shortHash + " · " + commit.message });
    main.createDiv({ cls: "zd-version-note", text: "有未提交的改动时先创建备份检查点。仅恢复目标中的文件，其他文件保留。" });
    const list = main.createDiv({ text: "正在核对工作区…", attr: { "aria-live": "polite" } });
    save.disabled = true;
    void options.preview().then(plan => {
      preview = plan;
      list.empty();
      for (const [label, paths] of [["覆盖", plan.overwrite], ["补回", plan.create], ["保留", plan.preserve]] as const) {
        if (!paths.length) continue;
        const group = list.createEl("details");
        group.open = label !== "保留";
        group.createEl("summary", { text: label + " · " + paths.length });
        for (const path of paths) group.createDiv({ text: path });
      }
      save.disabled = !plan.overwrite.length && !plan.create.length;
      if (save.disabled) list.createDiv({ text: "目标文件与当前内容一致，无需恢复。" });
    }).catch(error => list.setText(error instanceof Error ? error.message : String(error)));
  } else {
    const rules = kind === "rules";
    if (!rules) {
      const input = main.createEl("label", { cls: "zd-overview-field", text: "提交名" })
        .createEl("input", { attr: { type: "text", placeholder: "例如 完成第九章初稿" } });
      input.value = draft.name;
      input.oninput = () => { draft.name = input.value; save.disabled = !draft.name.trim(); };
      save.disabled = !draft.name.trim();
      focus = input;
    }
    const area = main.createEl("label", { cls: "zd-overview-field", text: rules ? "项目自定义规则" : "备注说明（可选）" })
      .createEl("textarea", { attr: { placeholder: rules ? "*.pdf\n*.dwg\n导出缓存/" : "记录修改要点或注意事项" } });
    area.value = draft.text;
    area.oninput = () => { draft.text = area.value; };
    if (rules) focus = area;
    main.createDiv({ cls: "zd-version-note", text: rules
      ? "每行一条。与默认规则合并后仅更新 .gitignore 受管区块，保留手写规则。"
      : "自动暂存并提交当前项目的改动，仅保存在本机。" });
  }
  const error = main.createDiv({ attr: { role: "alert" } });
  error.hidden = true;
  save.onclick = async () => {
    if (busy || save.disabled) return;
    busy = main.inert = save.disabled = cancel.disabled = true;
    try { await options.submit(preview); }
    catch (e) {
      busy = main.inert = save.disabled = cancel.disabled = false;
      error.hidden = false;
      error.setText(e instanceof Error ? e.message : String(e));
      error.scrollIntoView({ block: "nearest" });
      save.focus();
    }
  };
  options.focus(focus);
}
