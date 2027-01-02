import { setIcon, type TFile } from "obsidian";
import { createContentPanel } from "../../ui/content-panel";

export interface DeliveryDraft {
  name: string;
  description: string;
  paths: string[];
  archive?: string;
  pending?: boolean;
  busy?: boolean;
}

export function renderDeliveryPanel(root: HTMLElement, draft: DeliveryDraft, opts: {
  path: string;
  files: () => TFile[];
  focus: (el: HTMLElement) => void;
  submit: (draft: DeliveryDraft) => Promise<void>;
  cancel: () => void;
}) {
  let picking = false;
  const relative = (path: string) => path.slice(opts.path.length + 1);
  function layout(title: string, icon: string, toolbar = false) {
    root.empty();
    const ui = createContentPanel(root, { title, icon, toolbar, subtitle: opts.path, actions: true });
    ui.panel.addClass("zd-overview-editor", "zd-delivery");
    return ui;
  }
  function form(returning = false) {
    picking = false;
    const recovery = draft.archive !== undefined;
    const { main, actions } = layout(recovery ? "补登记发布包" : "提交交付物", "package");
    const cancel = actions!.createEl("button", { text: "取消" });
    cancel.onclick = opts.cancel;
    const save = actions!.createEl("button", { cls: "mod-cta", text: recovery ? "校验并补登记" : "生成 ZIP 并发布" });
    const update = () => {
      save.disabled = !!draft.busy || !(recovery ? draft.archive?.trim() : draft.name.trim() && draft.paths.length);
    };
    if (recovery) main.createDiv({ cls: "zd-delivery-note", text: draft.pending
      ? "ZIP 已生成，项目记录未保存。请校验并补登记，无需重新发布。"
      : "校验已有 ZIP 的清单和项目归属，只补写交付记录。不会重新打包或覆盖文件。" });
    const label = main.createEl("label", { cls: "zd-overview-field", text: recovery ? "项目内 ZIP 路径" : "发布名称" });
    const input = label.createEl("input", { attr: { type: "text", placeholder: recovery ? "交付物/版本名称.zip" : "例如 初稿 v1" } });
    input.value = draft.archive ?? draft.name;
    input.readOnly = !!draft.pending;
    input.oninput = () => {
      if (recovery) draft.archive = input.value;
      else draft.name = input.value;
      update();
    };
    let focus: HTMLElement = draft.pending ? save : input;
    if (!recovery) {
      const desc = main.createEl("label", { cls: "zd-overview-field", text: "版本说明（可选）" }).createEl("textarea");
      desc.value = draft.description;
      desc.oninput = () => { draft.description = desc.value; };
      const head = main.createDiv("zd-delivery-row");
      const count = head.createSpan();
      const choose = head.createEl("button", { text: "选择文件" });
      if (returning) focus = choose;
      choose.onclick = () => picker(opts.files());
      const list = main.createDiv("zd-delivery-list");
      const draw = () => {
        list.empty();
        count.setText("交付文件 · " + draft.paths.length);
        if (!draft.paths.length) list.createDiv({ cls: "zd-delivery-note", text: "从当前项目选择文件，ZIP 中不保留目录层级。" });
        draft.paths.forEach((path, index) => {
          const row = list.createDiv("zd-delivery-row");
          row.createSpan({ text: relative(path), attr: { title: path } });
          const remove = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "移除 " + relative(path) } });
          setIcon(remove, "x");
          remove.onclick = () => { draft.paths.splice(index, 1); draw(); choose.focus(); };
        });
        update();
      };
      draw();
    }
    const error = main.createDiv({ attr: { role: "alert" } });
    error.hidden = true;
    update();
    save.onclick = async () => {
      if (draft.busy || save.disabled) return;
      draft.busy = true;
      main.inert = cancel.disabled = save.disabled = true;
      try {
        await opts.submit(draft);
      } catch (e) {
        draft.busy = false;
        if (draft.pending && !recovery) { form(); return; }
        main.inert = cancel.disabled = false;
        update();
        error.hidden = false;
        error.setText(e instanceof Error ? e.message : String(e));
        error.scrollIntoView({ block: "nearest" });
        save.focus();
      }
    };
    opts.focus(focus);
  }
  function picker(files: TFile[]) {
    picking = true;
    const selected = new Set(draft.paths);
    const { main, actions, toolbar } = layout("选择交付文件", "files", true);
    const search = toolbar!.createEl("input", { attr: { type: "search", placeholder: "搜索文件名或路径", "aria-label": "搜索文件名或路径" } });
    main.createDiv({ cls: "zd-delivery-note", text: "文件会平铺在 ZIP 中，请避免同名。" });
    const list = main.createDiv("zd-delivery-list");
    actions!.createEl("button", { text: "返回" }).onclick = () => form(true);
    const confirm = actions!.createEl("button", { cls: "mod-cta" });
    const count = () => confirm.setText("确认选择（" + selected.size + "）");
    confirm.onclick = () => { draft.paths = [...selected]; form(true); };
    const draw = () => {
      list.empty();
      const term = search.value.trim().toLowerCase();
      for (const file of files) {
        const path = file.path;
        if (!relative(path).toLowerCase().includes(term)) continue;
        const row = list.createEl("label", { cls: "zd-delivery-row" });
        const box = row.createEl("input", { attr: { type: "checkbox" } });
        box.checked = selected.has(path);
        box.onchange = () => { if (box.checked) selected.add(path); else selected.delete(path); count(); };
        row.createSpan({ text: relative(path), attr: { title: path } });
      }
      if (!list.childElementCount) list.createDiv({ cls: "zd-delivery-note", text: term ? "没有匹配的文件" : "项目中暂无可选文件" });
    };
    search.oninput = draw;
    draw();
    count();
    opts.focus(search);
  }
  const back = () => {
    if (!picking) return false;
    form(true);
    return true;
  };
  root.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.isComposing && !event.defaultPrevented && back()) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  form();
  return back;
}
