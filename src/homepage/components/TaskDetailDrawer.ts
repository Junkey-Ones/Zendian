import { renderFlowControls } from "./TaskFlow";
import type { FlowFields } from "../../services/task-flow";
/**
 * TaskDetailDrawer — 山隐任务详情与新建抽屉（纯展示控件）
 *
 * 支持 紧急/高/普通/低 四档优先级、可选计划开始日/截止日/时刻、单关联文件与子任务列表。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

import { createSelectMenu } from "./SelectMenu";

export type DrawerPriority = "urgent" | "high" | "normal" | "low";

export interface DrawerSubtask {
  id: string;
  title: string;
  completed: boolean;
  onToggle: (completed: boolean) => void;
  onRename?: (name: string) => void;
  onRemove?: () => void;
}

export interface TaskDetailDraft extends FlowFields {
  title: string;
  projectKey: string;
  startDate: string;
  due: string;
  dueTime: string;
  priority: DrawerPriority;
  linkedFile?: string;
  notes: string;
}

export interface TaskDetailDrawerModel {
  mode: "create" | "edit";
  draft: TaskDetailDraft;
  flow?: Parameters<typeof renderFlowControls>[1];
  projects: readonly { key: string; name: string }[];
  subtasks?: readonly DrawerSubtask[];
  durationHint?: string;
  validationError?: string;
  conflictNotice?: string;
  dirty?: boolean;
  saving?: boolean;
  onChange: (patch: Partial<TaskDetailDraft>) => void;
  onOpenLinkedFile?: () => void;
  onClearLinkedFile?: () => void;
  onPickLinkedFile?: () => void;
  onAddSubtask?: (title: string) => void;
  onDelete?: () => void;
  onCancel: () => void;
  onSave: () => void;
}

const PRIORITIES: readonly { key: DrawerPriority; label: string }[] = [
  { key: "urgent", label: "紧急" },
  { key: "high", label: "高" },
  { key: "normal", label: "普通" },
  { key: "low", label: "低" },
];

let uidCounter = 0;

function computeDurationHint(startDate: string, due: string): { text: string; invalid: boolean } | null {
  if (startDate && due) {
    if (startDate > due) {
      return { text: "开始日期不能晚于截止日期", invalid: true };
    }
    const [sy, sm, sd] = startDate.split("-").map(Number);
    const [ey, em, ed] = due.split("-").map(Number);
    if ([sy, sm, sd, ey, em, ed].every(Number.isFinite)) {
      const startMs = Date.UTC(sy, sm - 1, sd);
      const endMs = Date.UTC(ey, em - 1, ed);
      const days = Math.round((endMs - startMs) / 86400000) + 1;
      return { text: `共 ${days} 天（${startDate} 至 ${due}）`, invalid: false };
    }
  }
  if (startDate && !due) {
    return { text: `${startDate} 开始 · 截止未定`, invalid: false };
  }
  if (!startDate && due) {
    return { text: `仅截止日期：${due}`, invalid: false };
  }
  return null;
}

/**
 * 将山隐任务详情/新建抽屉渲染到目标容器。
 */
export function renderTaskDetailDrawer(
  container: HTMLElement,
  model: TaskDetailDrawerModel,
): void {
  const doc = container.ownerDocument;
  const heading = model.mode === "create" ? "新建任务" : "任务详情";
  const uid = `zd-td-${++uidCounter}`;

  let currentStart = model.draft.startDate;
  let currentDue = model.draft.due;
  let currentTime = model.draft.dueTime;

  const root = doc.createElement("aside");
  root.className = "zd-task-drawer";
  root.setAttribute("aria-label", heading);

  // ── 顶部栏 ──
  const header = doc.createElement("header");
  header.className = "zd-task-drawer__header";

  const titleEl = doc.createElement("h3");
  titleEl.className = "zd-task-drawer__title";
  titleEl.textContent = heading;

  const closeBtn = doc.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "zd-task-drawer__close-btn";
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", "关闭");
  closeBtn.addEventListener("click", () => model.onCancel());

  header.appendChild(titleEl);
  header.appendChild(closeBtn);
  root.appendChild(header);

  // ── 提示条 ──
  if (model.conflictNotice) {
    const notice = doc.createElement("div");
    notice.className = "zd-task-drawer__alert zd-task-drawer__alert--warn";
    notice.setAttribute("role", "alert");
    notice.textContent = model.conflictNotice;
    root.appendChild(notice);
  }

  if (model.validationError) {
    const err = doc.createElement("div");
    err.className = "zd-task-drawer__alert zd-task-drawer__alert--error";
    err.setAttribute("role", "alert");
    err.textContent = model.validationError;
    root.appendChild(err);
  }

  // ── 表单主体 ──
  const form = doc.createElement("div");
  form.className = "zd-task-drawer__body";

  // 任务名称
  const nameField = doc.createElement("label");
  nameField.className = "zd-task-drawer__field";
  const nameLbl = doc.createElement("span");
  nameLbl.className = "zd-task-drawer__label";
  nameLbl.textContent = "任务名称";
  const nameInput = doc.createElement("input");
  nameInput.type = "text";
  nameInput.className = "zd-task-drawer__input";
  nameInput.value = model.draft.title;
  nameInput.placeholder = "输入任务名称";
  nameInput.addEventListener("input", () => model.onChange({ title: nameInput.value }));
  nameField.appendChild(nameLbl);
  nameField.appendChild(nameInput);
  const identity = doc.createElement("div");
  identity.className = "zd-task-drawer__identity";
  identity.appendChild(nameField);
  form.appendChild(identity);

  // 所属项目
  const projField = doc.createElement("div");
  projField.className = "zd-task-drawer__field";
  const projLbl = doc.createElement("span");
  projLbl.className = "zd-task-drawer__label";
  projLbl.id = `${uid}-proj`;
  projLbl.textContent = "所属项目";
  projField.appendChild(projLbl);
  if (model.mode === "edit") {
    const project = doc.createElement("span");
    project.className = "zd-task-drawer__project-name";
    project.textContent = model.projects.find(item => item.key === model.draft.projectKey)?.name || model.draft.projectKey;
    project.title = model.draft.projectKey;
    projField.appendChild(project);
  } else {
    projField.appendChild(createSelectMenu(doc, {
      value: model.draft.projectKey,
      placeholder: "请选择所属项目",
      ariaLabel: "所属项目",
      options: model.projects.map((p) => ({ value: p.key, label: p.name })),
      onChange: (value) => model.onChange({ projectKey: value }),
    }));
  }
  identity.appendChild(projField);

  // 日期行（计划开始日 + 截止日）
  const dateRow = doc.createElement("div");
  dateRow.className = "zd-task-drawer__row-2";

  const makeClearBtn = (ariaLabel: string, initialVisible: boolean, onClear: () => void): HTMLButtonElement => {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-task-drawer__date-clear";
    btn.textContent = "×";
    btn.setAttribute("aria-label", ariaLabel);
    btn.hidden = !initialVisible;
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      onClear();
    });
    return btn;
  };

  const hintEl = doc.createElement("div");
  hintEl.className = "zd-task-drawer__hint";
  const syncDurationHint = (useModelFallback: boolean) => {
    const computed = computeDurationHint(currentStart, currentDue);
    const text = useModelFallback && model.durationHint
      ? model.durationHint
      : (computed?.text ?? "");
    hintEl.textContent = text;
    hintEl.hidden = !text;
    if (computed?.invalid) {
      hintEl.dataset.invalid = "true";
    } else {
      delete hintEl.dataset.invalid;
    }
  };

  const startField = doc.createElement("label");
  startField.className = "zd-task-drawer__field";
  const startLbl = doc.createElement("span");
  startLbl.className = "zd-task-drawer__label";
  startLbl.textContent = "计划开始日";
  const startWrap = doc.createElement("div");
  startWrap.className = "zd-task-drawer__date-wrap";
  const startInput = doc.createElement("input");
  startInput.type = "date";
  startInput.className = "zd-task-drawer__input";
  startInput.value = currentStart;
  const startClearBtn = makeClearBtn("清除计划开始日", Boolean(currentStart), () => {
    currentStart = "";
    startInput.value = "";
    startClearBtn.hidden = true;
    syncDurationHint(false);
    model.onChange({ startDate: "" });
  });
  startInput.addEventListener("change", () => {
    currentStart = startInput.value;
    startClearBtn.hidden = !currentStart;
    syncDurationHint(false);
    model.onChange({ startDate: currentStart });
  });
  startWrap.append(startInput, startClearBtn);
  startField.append(startLbl, startWrap);

  const dueField = doc.createElement("label");
  dueField.className = "zd-task-drawer__field";
  const dueLbl = doc.createElement("span");
  dueLbl.className = "zd-task-drawer__label";
  dueLbl.textContent = "计划截止日";
  const dueWrap = doc.createElement("div");
  dueWrap.className = "zd-task-drawer__date-wrap";
  const dueInput = doc.createElement("input");
  dueInput.type = "date";
  dueInput.className = "zd-task-drawer__input";
  dueInput.value = currentDue;

  // 预先声明 timeInput / timeClearBtn，便于截止日变更时实时联动
  const timeInput = doc.createElement("input");
  timeInput.type = "time";
  timeInput.className = "zd-task-drawer__input";
  timeInput.value = currentTime;
  timeInput.disabled = !currentDue;
  const timeClearBtn = makeClearBtn("清除截止时刻", Boolean(currentTime), () => {
    currentTime = "";
    timeInput.value = "";
    timeClearBtn.hidden = true;
    model.onChange({ dueTime: "" });
  });

  const syncTimeState = () => {
    const enabled = Boolean(currentDue);
    timeInput.disabled = !enabled;
    if (!enabled && currentTime) {
      currentTime = "";
      timeInput.value = "";
    }
    timeClearBtn.hidden = !currentTime;
  };

  const dueClearBtn = makeClearBtn("清除计划截止日", Boolean(currentDue), () => {
    currentDue = "";
    dueInput.value = "";
    dueClearBtn.hidden = true;
    const hadTime = Boolean(currentTime);
    syncTimeState();
    syncDurationHint(false);
    model.onChange(hadTime ? { due: "", dueTime: "" } : { due: "" });
  });
  dueInput.addEventListener("change", () => {
    currentDue = dueInput.value;
    dueClearBtn.hidden = !currentDue;
    const clearedTime = !currentDue && Boolean(currentTime);
    syncTimeState();
    syncDurationHint(false);
    model.onChange(clearedTime ? { due: currentDue, dueTime: "" } : { due: currentDue });
  });
  dueWrap.append(dueInput, dueClearBtn);
  dueField.append(dueLbl, dueWrap);

  dateRow.appendChild(startField);
  dateRow.appendChild(dueField);
  form.appendChild(dateRow);

  syncDurationHint(true);
  form.appendChild(hintEl);

  // 截止时刻（依附截止日）
  const timeField = doc.createElement("label");
  timeField.className = "zd-task-drawer__field";
  const timeLbl = doc.createElement("span");
  timeLbl.className = "zd-task-drawer__label";
  timeLbl.textContent = "截止时刻（可选）";
  const timeWrap = doc.createElement("div");
  timeWrap.className = "zd-task-drawer__date-wrap";
  timeInput.addEventListener("change", () => {
    currentTime = timeInput.value;
    timeClearBtn.hidden = !currentTime;
    model.onChange({ dueTime: currentTime });
  });
  timeWrap.append(timeInput, timeClearBtn);
  timeField.append(timeLbl, timeWrap);
  dateRow.appendChild(timeField);

  // 四档优先级
  const priField = doc.createElement("div");
  priField.className = "zd-task-drawer__field";
  const priLbl = doc.createElement("span");
  priLbl.className = "zd-task-drawer__label";
  priLbl.id = `${uid}-pri`;
  priLbl.textContent = "优先级";
  const priSeg = doc.createElement("div");
  priSeg.className = "zd-task-drawer__segmented";
  priSeg.setAttribute("role", "group");
  priSeg.setAttribute("aria-labelledby", priLbl.id);
  for (const p of PRIORITIES) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-task-drawer__seg-btn";
    btn.dataset.priority = p.key;
    btn.setAttribute("aria-pressed", model.draft.priority === p.key ? "true" : "false");
    if (model.draft.priority === p.key) btn.dataset.active = "true";
    btn.textContent = p.label;
    btn.addEventListener("click", () => model.onChange({ priority: p.key }));
    priSeg.appendChild(btn);
  }
  priField.appendChild(priLbl);
  priField.appendChild(priSeg);
  form.appendChild(priField);
  if (model.flow) renderFlowControls(form, model.flow);

  // 单关联文件
  if (model.draft.linkedFile || model.onPickLinkedFile) {
    const linkField = doc.createElement("div");
    linkField.className = "zd-task-drawer__field";
    const linkLbl = doc.createElement("span");
    linkLbl.className = "zd-task-drawer__label";
    linkLbl.textContent = "关联笔记";
    linkField.appendChild(linkLbl);

    if (model.draft.linkedFile) {
      const chip = doc.createElement("div");
      chip.className = "zd-task-drawer__link-chip";

      const openLink = doc.createElement("button");
      openLink.type = "button";
      openLink.className = "zd-task-drawer__link-open";
      openLink.textContent = model.draft.linkedFile;
      openLink.title = model.draft.linkedFile;
      openLink.disabled = !model.onOpenLinkedFile;
      if (model.onOpenLinkedFile) {
        openLink.addEventListener("click", () => model.onOpenLinkedFile?.());
      }
      chip.appendChild(openLink);

      if (model.onClearLinkedFile) {
        const rmBtn = doc.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "zd-task-drawer__link-rm";
        rmBtn.textContent = "×";
        rmBtn.setAttribute("aria-label", "移除关联笔记");
        rmBtn.addEventListener("click", () => model.onClearLinkedFile?.());
        chip.appendChild(rmBtn);
      }

      linkField.appendChild(chip);
    } else if (model.onPickLinkedFile) {
      const pickBtn = doc.createElement("button");
      pickBtn.type = "button";
      pickBtn.className = "zd-task-drawer__secondary-btn";
      pickBtn.textContent = "+ 选择关联笔记";
      pickBtn.addEventListener("click", () => model.onPickLinkedFile?.());
      linkField.appendChild(pickBtn);
    }

    form.appendChild(linkField);
  }

  // 子任务（支持勾选、新增与移除）
  if ((model.subtasks && model.subtasks.length > 0) || model.onAddSubtask) {
    const subtasks = model.subtasks ?? [];
    const doneCount = subtasks.filter((s) => s.completed).length;
    const subField = doc.createElement("div");
    subField.className = "zd-task-drawer__field";
    const subLbl = doc.createElement("span");
    subLbl.className = "zd-task-drawer__label";
    subLbl.textContent = subtasks.length > 0 ? `子任务（${doneCount}/${subtasks.length}）` : "子任务";
    subField.appendChild(subLbl);

    if (subtasks.length > 0) {
      const progress = doc.createElement("progress");
      progress.className = "zd-flow-progress";
      progress.max = subtasks.length;
      progress.value = doneCount;
      progress.setAttribute("aria-label","子任务进度");
      subField.appendChild(progress);
      const subList = doc.createElement("div");
      subList.className = "zd-task-drawer__subtasks";
      for (const sub of subtasks) {
        const sRow = doc.createElement("label");
        sRow.className = "zd-task-drawer__subtask";
        if (sub.completed) sRow.dataset.completed = "true";

        const cb = doc.createElement("input");
        cb.type = "checkbox";
        cb.checked = sub.completed;
        cb.setAttribute("aria-label","完成子任务 " + sub.title);
        cb.addEventListener("change", () => sub.onToggle(cb.checked));

        const txt = doc.createElement("input");
        txt.className = "zd-task-drawer__subtask-text";
        txt.type = "text";
        txt.value = sub.title;
        txt.readOnly = !sub.onRename;
        txt.setAttribute("aria-label","子任务名称 " + sub.title);
        txt.oninput = () => sub.onRename?.(txt.value);

        sRow.appendChild(cb);
        sRow.appendChild(txt);
        if (sub.onRemove) {
          const rmBtn = doc.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "zd-task-drawer__link-rm";
          rmBtn.textContent = "×";
          rmBtn.setAttribute("aria-label", `删除子任务 ${sub.title}`);
          rmBtn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            sub.onRemove?.();
          });
          sRow.appendChild(rmBtn);
        }
        subList.appendChild(sRow);
      }
      subField.appendChild(subList);
    }

    if (model.onAddSubtask) {
      const addRow = doc.createElement("div");
      addRow.className = "zd-task-drawer__subtask-add";
      const addInput = doc.createElement("input");
      addInput.type = "text";
      addInput.className = "zd-task-drawer__input";
      addInput.placeholder = "添加子任务，回车确认";
      addInput.setAttribute("aria-label", "新子任务名称");
      const submitSubtask = () => {
        const val = addInput.value.trim();
        if (!val) return;
        addInput.value = "";
        model.onAddSubtask?.(val);
      };
      addInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229 && !event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          submitSubtask();
        }
      });
      const addBtn = doc.createElement("button");
      addBtn.type = "button";
      addBtn.className = "zd-task-drawer__secondary-btn";
      addBtn.textContent = "添加";
      addBtn.addEventListener("click", submitSubtask);
      addRow.appendChild(addInput);
      addRow.appendChild(addBtn);
      subField.appendChild(addRow);
    }

    form.appendChild(subField);
  }

  // 备注
  const notesField = doc.createElement("label");
  notesField.className = "zd-task-drawer__field";
  const notesLbl = doc.createElement("span");
  notesLbl.className = "zd-task-drawer__label";
  notesLbl.textContent = "备注与事项";
  const notesArea = doc.createElement("textarea");
  notesArea.className = "zd-task-drawer__textarea";
  notesArea.rows = 2;
  notesArea.value = model.draft.notes;
  notesArea.placeholder = "补充细节或执行提醒…";
  notesArea.addEventListener("input", () => model.onChange({ notes: notesArea.value }));
  notesField.appendChild(notesLbl);
  notesField.appendChild(notesArea);
  form.appendChild(notesField);

  root.appendChild(form);

  // ── 底部操作栏（保持 .zd-task-drawer__actions .zd-task-drawer__secondary-btn 结构契约） ──
  const footer = doc.createElement("footer");
  footer.className = "zd-task-drawer__footer";

  if (model.mode === "edit" && model.onDelete) {
    const delBtn = doc.createElement("button");
    delBtn.type = "button";
    delBtn.className = "zd-task-drawer__danger-btn";
    delBtn.textContent = "删除";
    delBtn.disabled = Boolean(model.saving);
    delBtn.addEventListener("click", () => model.onDelete?.());
    footer.appendChild(delBtn);
  }

  const actions = doc.createElement("div");
  actions.className = "zd-task-drawer__actions";

  const cancelBtn = doc.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "zd-task-drawer__secondary-btn";
  cancelBtn.textContent = "取消";
  cancelBtn.addEventListener("click", () => model.onCancel());

  const saveBtn = doc.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "zd-task-drawer__primary-btn";
  saveBtn.textContent = model.saving
    ? "保存中…"
    : model.mode === "create"
      ? "创建任务"
      : "保存修改";
  saveBtn.disabled = Boolean(model.saving);
  saveBtn.title = "保存（⌘ / Ctrl + Enter）";
  saveBtn.setAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");
  saveBtn.addEventListener("click", () => {
    const pending = form.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input");
    if (pending?.value.trim()) {
      pending.setCustomValidity("请先添加子任务，或清空输入框再保存");
      pending.reportValidity();
      pending.setCustomValidity("");
      return;
    }
    model.onSave();
  });
  root.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    event.stopPropagation();
    saveBtn.click();
  });

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  footer.appendChild(actions);

  root.appendChild(footer);
  container.replaceChildren(root);
}
