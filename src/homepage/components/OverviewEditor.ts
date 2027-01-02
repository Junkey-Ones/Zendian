import { setIcon } from "obsidian";
import type { ProjectConsoleData, ResearchQuestionStatus, ResearchStageItem } from "../types";
import type { ProjectGitCommit, ProjectGitState } from "../services/project-git-service";
import { createContentPanel } from "../../ui/content-panel";

export type OverviewEdit =
  | { kind: "date" }
  | { kind: "memo"; title: string }
  | { kind: "question"; id?: string }
  | { kind: "stages"; skill: boolean };

export function overviewDraft(data: ProjectConsoleData, edit: OverviewEdit) {
  switch (edit.kind) {
    case "date": {
      const base = data.metadata?.deadline ?? "";
      return { kind: edit.kind, title: "设置考试日期", icon: "calendar-days", base, value: base, width: 396, height: 262 };
    }
    case "memo": {
      const base = data.overview?.markdown ?? "";
      return { kind: edit.kind, title: edit.title, icon: "notebook-pen", base, value: base, width: 476, height: 380 };
    }
    case "question": {
      const base = data.researchQuestions?.find(q => q.id === edit.id);
      if (edit.id && !base) return null;
      return {
        kind: edit.kind, title: base ? "编辑待验证问题" : "添加待验证问题", icon: "circle-help",
        base: base && { ...base }, text: base?.text ?? "", status: base?.status ?? "open",
        conclusion: base?.conclusion ?? "", width: 472, height: 468,
      };
    }
    case "stages": {
      const base = (data.researchStages ?? []).map(s => ({ ...s }));
      return {
        kind: edit.kind, title: edit.skill ? "编辑技能路径" : "编辑研究路线", icon: "route",
        base, manual: base.filter(s => !s.commitHash).map(s => ({ ...s })),
        selected: new Set(base.flatMap(s => s.commitHash ? [s.commitHash] : [])),
        commits: [] as ProjectGitCommit[], width: 522, height: 392,
      };
    }
  }
}
export type OverviewDraft = NonNullable<ReturnType<typeof overviewDraft>>;

function commitDate(commit: ProjectGitCommit): string {
  const date = new Date(commit.timestamp);
  return [date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("/");
}

function stagesForSave(draft: Extract<OverviewDraft, { kind: "stages" }>): ResearchStageItem[] {
  const { base, commits, selected, manual } = draft;
  const loaded = new Set(commits.map(c => c.hash));
  // 未加载、超出 50 条或断开 Git 时仍保留之前选择的阶段。
  const earlier = base.filter(s => s.commitHash && selected.has(s.commitHash) && !loaded.has(s.commitHash));
  const linked = commits.filter(c => selected.has(c.hash)).sort((a,b) => a.timestamp - b.timestamp)
    .map(c => base.find(s => s.commitHash === c.hash) ?? {
      id: "git-" + c.shortHash, label: c.message, state: "done" as const,
      hint: commitDate(c), commitHash: c.hash, shortHash: c.shortHash,
    });
  return [...earlier, ...linked, ...manual.map(s => ({ ...s, label: s.label.trim() })).filter(s => s.label)];
}

/** 只比较本次编辑的字段；同一项目中其他任务或问题的更新可并存。 */
export function applyOverviewDraft(latest: ProjectConsoleData, projectId: string | null, type: string,
  draft: OverviewDraft, action: "save" | "clear" | "delete"): boolean {
  if (latest.archived || (latest.projectId ?? null) !== projectId || latest.type !== type) return false;
  const now = new Date().toISOString();
  switch (draft.kind) {
    case "date":
      if ((latest.metadata?.deadline ?? "") !== draft.base) return false;
      latest.metadata = { ...latest.metadata, deadline: action === "clear" ? undefined : draft.value || undefined };
      break;
    case "memo":
      if ((latest.overview?.markdown ?? "") !== draft.base) return false;
      latest.overview = { ...latest.overview, markdown: draft.value.trim(),
        ...(!draft.value.trim() && !latest.overview?.migratedAt ? { migratedAt: now } : {}) };
      break;
    case "stages":
      if (JSON.stringify(latest.researchStages ?? []) !== JSON.stringify(draft.base)) return false;
      latest.researchStages = stagesForSave(draft);
      break;
    case "question": {
      const list = latest.researchQuestions ?? [];
      const values = { text: draft.text.trim(), status: draft.status, conclusion: draft.conclusion.trim() || undefined, updatedAt: now };
      if (!values.text && action !== "delete") return false;
      if (draft.base) {
        const index = list.findIndex(q => q.id === draft.base?.id);
        if (index < 0 || JSON.stringify(list[index]) !== JSON.stringify(draft.base)) return false;
        if (action === "delete") list.splice(index, 1);
        else Object.assign(list[index], values);
      } else {
        if (action === "delete") return false;
        list.push({ ...values, id: "rq-" + crypto.randomUUID(), createdAt: now });
      }
      latest.researchQuestions = list;
      break;
    }
  }
  latest.updatedAt = now;
  return true;
}

type EditorOptions = {
  title: string;
  path: string;
  readonly: boolean;
  changed: () => void;
  cancel: () => void;
  submit: (action: "save" | "clear" | "delete") => Promise<string>;
  git: () => Promise<ProjectGitState>;
  focus: (el: HTMLElement) => void;
};

function choices(host: HTMLElement, label: string, values: Record<string,string>, value: string) {
  const select = host.createEl("select", { attr: { "aria-label": label } });
  for (const [key, text] of Object.entries(values)) select.createEl("option", { text, value: key });
  select.value = value;
  return select;
}

function renderStages(main: HTMLElement, draft: Extract<OverviewDraft, { kind: "stages" }>, opts: EditorOptions) {
  const head = main.createDiv({ cls: "zd-route-head" });
  head.createEl("h3", { text: "自定义阶段" });
  const add = head.createEl("button", { text: "添加阶段", attr: { type: "button" } });
  const rows = main.createDiv({ cls: "zd-route-rows" });
  const draw = () => {
    rows.empty();
    draft.manual.forEach((stage, index) => {
      const row = rows.createDiv({ cls: "zd-route-row" });
      const name = "阶段 " + (index + 1);
      row.createSpan({ text: String(index + 1) });
      const input = row.createEl("input", { attr: { type: "text", placeholder: "阶段名称", "aria-label": name } });
      input.value = stage.label;
      input.oninput = () => { stage.label = input.value; };
      const status = choices(row, name + "状态", { todo: "待开始", current: "进行中", done: "已完成" }, stage.state);
      status.onchange = () => { stage.state = status.value as ResearchStageItem["state"]; };
      const remove = row.createEl("button", { attr: { type: "button", "aria-label": "删除" + name, title: "删除此阶段" } });
      setIcon(remove, "trash-2");
      remove.onclick = () => { draft.manual.splice(index, 1); opts.changed(); draw(); add.focus(); };
    });
    if (!draft.manual.length) rows.createEl("p", { text: "暂未添加自定义阶段" });
  };
  add.onclick = () => {
    draft.manual.push({ id: "stage-" + crypto.randomUUID(), label: "", state: "todo" });
    opts.changed();
    draw();
    rows.querySelector<HTMLInputElement>(".zd-route-row:last-child input")?.focus();
  };
  draw();
  const git = main.createDiv({ cls: "zd-route-git" });
  git.createEl("h3", { text: "关联 Git 检查点" });
  const list = git.createDiv();
  list.createEl("p", { text: "正在读取本地记录…" });
  void opts.git().then(state => {
    if (!git.isConnected) return;
    list.empty();
    if (!state.available || !state.initialized || !state.commits.length) {
      list.createEl("p", { text: state.reason || "暂无检查点，可在「版本」中创建。已关联的阶段会保留。" });
      return;
    }
    draft.commits = state.commits;
    list.createEl("p", { text: "勾选后按提交时间从早到晚排列，排在自定义阶段之前。" });
    for (const commit of state.commits) {
      const row = list.createEl("label", { cls: "zd-route-commit" });
      const check = row.createEl("input", { attr: { type: "checkbox" } });
      check.checked = draft.selected.has(commit.hash);
      check.onchange = () => {
        if (check.checked) draft.selected.add(commit.hash);
        else draft.selected.delete(commit.hash);
      };
      row.createSpan({ text: commit.message });
      row.createEl("small", { text: commit.shortHash + " · " + commitDate(commit) });
    }
  }).catch(() => { if (git.isConnected) list.setText("未能读取检查点，已关联的阶段会保留。"); });
  return rows.querySelector("input") ?? add;
}

export function renderOverviewEditor(root: HTMLElement, draft: OverviewDraft, opts: EditorOptions) {
  const { panel, main, actions } = createContentPanel(root, {
    title: opts.title, subtitle: opts.path, icon: draft.icon, actions: true,
  });
  panel.addClasses(["zd-project-tool", "zd-overview-editor"]);
  panel.dataset.editor = draft.kind;
  const footer = actions!;
  const button = (text: string) => footer.createEl("button", { text, attr: { type: "button" } });
  const area = (name: string, value: string, placeholder: string, rows: number) => {
    const label = main.createEl("label", { text: name, cls: "zd-overview-field" });
    const el = label.createEl("textarea", { attr: { placeholder, rows: String(rows) } });
    el.value = value;
    el.readOnly = opts.readonly;
    return el;
  };
  let first: HTMLElement;
  let secondary: HTMLButtonElement | undefined;
  switch (draft.kind) {
    case "date": {
      const field = main.createEl("label", { text: "考试日期", cls: "zd-overview-field" });
      const date = field.createEl("input", { attr: { type: "date" } });
      date.value = draft.value;
      date.oninput = () => { draft.value = date.value; };
      main.createEl("p", { text: "留空后不显示考试倒计时。" });
      if (draft.base) secondary = button("清除日期");
      first = date;
      break;
    }
    case "question": {
      const text = area("问题 / 假设", draft.text, "填写要验证的问题或假设", 3);
      text.oninput = () => { draft.text = text.value; };
      const field = main.createEl("label", { text: "当前状态", cls: "zd-overview-field" });
      const status = choices(field, "当前状态", { open: "待验证", verifying: "验证中", verified: "已验证", rejected: "已排除" }, draft.status);
      status.disabled = opts.readonly;
      status.onchange = () => { draft.status = status.value as ResearchQuestionStatus; };
      const conclusion = area("阶段结论（可选）", draft.conclusion, "记录验证结果、证据或备注", 3);
      conclusion.oninput = () => { draft.conclusion = conclusion.value; };
      if (draft.base && !opts.readonly) secondary = button("删除");
      first = text;
      break;
    }
    case "memo": {
      const memo = area("备忘内容", draft.value, "记录约定、提醒或核对事项", 8);
      memo.oninput = () => { draft.value = memo.value; };
      first = memo;
      break;
    }
    case "stages": first = renderStages(main, draft, opts); break;
  }
  const cancel = button(opts.readonly ? "关闭" : "取消");
  cancel.onclick = opts.cancel;
  if (!opts.readonly) {
    const error = footer.createDiv({ attr: { role: "alert" } });
    const save = button(draft.kind === "stages" ? "保存路线" : draft.kind === "memo" ? "保存备忘" : "保存");
    save.addClass("mod-cta");
    const changed = () => { error.empty(); opts.changed(); };
    main.addEventListener("input", changed);
    main.addEventListener("change", changed);
    const submit = async (action: "save" | "clear" | "delete") => {
      if (save.disabled) return;
      if (action === "save" && draft.kind === "question" && !draft.text.trim()) {
        error.setText("请填写问题或假设内容");
        first.focus();
        return;
      }
      if (action === "save" && draft.kind === "date" && !main.querySelector("input")?.reportValidity()) return;
      error.empty();
      main.inert = true;
      save.disabled = cancel.disabled = true;
      if (secondary) secondary.disabled = true;
      try { error.setText(await opts.submit(action)); }
      finally {
        main.inert = false;
        save.disabled = cancel.disabled = false;
        if (secondary) secondary.disabled = false;
      }
    };
    if (secondary) {
      secondary.addClass("zd-overview-secondary");
      secondary.onclick = () => void submit(draft.kind === "date" ? "clear" : "delete");
    }
    save.onclick = () => void submit("save");
  }
  opts.focus(first);
}


// 概览保存和文件监听都会重建按钮，按编辑对象恢复，避免按同名文本错选。
export function overviewTrigger(root: HTMLElement, edit: OverviewEdit): HTMLElement | null {
  switch (edit.kind) {
    case "date": return root.querySelector(".zd-proj-overview__side-card.is-exam button");
    case "memo": return root.querySelector(".zd-proj-overview__side-card.is-notes .zd-proj-overview__ghost-btn");
    case "stages": return root.querySelector(".zd-proj-overview__stage-section .zd-proj-overview__ghost-btn");
    case "question": {
      const card = root.querySelector("[data-overview-questions]");
      if (!card) return null;
      return (edit.id && Array.from(card.querySelectorAll<HTMLElement>("[data-row-id]")).find(el => el.dataset.rowId === edit.id))
        || card.querySelector(".zd-proj-overview__secondary-btn");
    }
  }
}
