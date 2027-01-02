import { flowError } from "../services/task-flow";
import { ContentPanels } from "../ui/popout-form";
import { type App, Notice } from "obsidian";
import type { Task, TaskSyncService } from "../services/TaskSyncService";
import { isTaskScheduleValid } from "../services/task-schedule";
import { renderTaskDetailDrawer, type TaskDetailDraft } from "./components/TaskDetailDrawer";
import { fromDrawerPriority, toDrawerPriority } from "./services/task-views";

export interface TaskDrawerModalOptions {
  mode: "create" | "edit";
  task?: Task;
  suggestion?: { title?: string; startDate?: string; notes?: string };
  projects: readonly { key: string; name: string; projectId?: string | null }[];
  defaultProjectKey?: string;
  taskSyncService: TaskSyncService;
  onSaved: () => Promise<void> | void;
  canWrite?: () => boolean;
  linkedFiles?: () => string[];
  onOpenFile?: (projectPath: string, relPath: string) => void;
}

/** Each source view owns its windows. Only implicit dismissal keeps a draft. */
export class TaskDetailPanels {
  private panels = new ContentPanels();
  private editors = new Map<string, TaskDrawerController>();

  closeAll(): void { this.panels.closeAll(); }

  open(app: App, newWindow: boolean, options: TaskDrawerModalOptions, trigger = activeDocument.activeElement as HTMLElement || activeDocument.body): void {
    const { task, defaultProjectKey, projects } = options;
    const project = projects.find(p => p.key === defaultProjectKey) ?? (projects.length === 1 ? projects[0] : undefined);
    const key = task
      ? JSON.stringify(["edit", task.projectPath, task.projectId, task.id || [task.line, task.raw]])
      : JSON.stringify(["create", project?.key, project?.projectId, options.suggestion]);
    let editor: TaskDrawerController | undefined;
    void this.panels.open(app, {
      key, newWindow, trigger, size: { width: 560, height: 650 },
      title: task ? "任务详情" : "新建任务",
      render: (host, close) => {
        const finish = () => {
          if (this.editors.get(key) === editor) this.editors.delete(key);
          if (host.isConnected) close();
        };
        editor = this.editors.get(key) ?? new TaskDrawerController(host, options, finish);
        this.editors.set(key, editor);
        editor.attach(host, options, finish);
        return () => editor?.back() ?? false;
      },
      onClose: () => {
        if (editor && this.editors.get(key) === editor && !editor.detach()) this.editors.delete(key);
      },
    });
  }
}

class TaskDrawerController {
  private pending = "";
  private scroll = 0;
  private draft: TaskDetailDraft;
  private subtasks: Array<{ text: string; completed: boolean }>;
  private dirty = false;
  private saving = false;
  private validationError = "";
  private conflictNotice = "";
  private readonly requestId = `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  constructor(
    private host: HTMLElement | undefined,
    private options: TaskDrawerModalOptions,
    private close: () => void,
  ) {
    const t = options.task;
    const initialProject = t?.projectPath
      ?? options.defaultProjectKey
      ?? (options.projects.length === 1 ? options.projects[0].key : "");
    this.draft = {
      state: t?.state ?? "todo", requires: t?.requires?.slice() ?? [],
      title: t?.text ?? options.suggestion?.title ?? "",
      projectKey: initialProject,
      startDate: t?.startDate || options.suggestion?.startDate || "",
      due: t?.due ?? "",
      dueTime: t?.dueTime ?? "",
      priority: toDrawerPriority(t?.priority),
      linkedFile: t?.linkedFile,
      notes: t?.notes ?? options.suggestion?.notes ?? "",
    };
    this.subtasks = (t?.subtasks ?? []).map((s) => ({ text: s.text, completed: Boolean(s.completed) }));
  }

  attach(host: HTMLElement, options: TaskDrawerModalOptions, close: () => void): void {
    this.host = host;
    this.close = close;
    // Keep the original task snapshot for optimistic conflict detection.
    const previous = this.options.projects.find(p => p.key === this.draft.projectKey);
    this.options = { ...options, task: this.options.task };
    if (!options.task && this.draft.projectKey && !options.projects.some(p => p.key === this.draft.projectKey && p.projectId === previous?.projectId)) {
      this.draft.projectKey = "";
      this.draft.requires = [];
      this.validationError = "项目已变化，请重新选择所属项目";
    }
    this.render();
    host.querySelector<HTMLInputElement>(".zd-task-drawer__input")?.focus({ preventScroll: true });
  }

  private leavePicker?: () => void;

  private pickFile(): void {
    if (!this.host || this.saving || this.leavePicker) return;
    const host = this.host;
    const editor = host.querySelector<HTMLElement>(".zd-task-drawer");
    if (!editor) return;
    const focus = host.ownerDocument.activeElement as HTMLElement | null;
    const files = this.options.linkedFiles?.() ?? [];
    const picker = host.createDiv({ cls: "zd-panel zd-project-tool" });
    const head = picker.createDiv({ cls: "zd-panel-head" });
    head.createDiv({ cls: "zd-panel-heading" }).createEl("h2", { text: "选择关联笔记" });
    const main = picker.createDiv({ cls: "zd-panel-main" });
    const input = main.createEl("input", { type: "search", placeholder: "输入文件名或相对路径筛选", attr: { "aria-label": "搜索项目笔记" } });
    const list = main.createDiv({ cls: "zd-folder-list" });
    const cancel = picker.createDiv({ cls: "zd-panel-actions" }).createEl("button", { text: "返回任务" });
    editor.hide();
    this.leavePicker = () => {
      this.leavePicker = undefined;
      picker.remove();
      editor.show();
      focus?.focus({ preventScroll: true });
    };
    cancel.onclick = this.leavePicker;
    const render = () => {
      list.empty();
      const query = input.value.trim().toLocaleLowerCase();
      for (const path of files.filter(path => path.toLocaleLowerCase().includes(query)).slice(0, 80)) {
        const row = list.createEl("button", { cls: "zd-panel-row", attr: { title: path } });
        row.createSpan({ text: "↳" });
        row.createSpan({ text: path });
        row.onclick = () => {
          if (!this.options.linkedFiles?.().includes(path)) {
            new Notice("文件位置已变化，请返回后重新选择");
            return;
          }
          this.leavePicker?.();
          this.draft.linkedFile = path;
          this.dirty = true;
          this.render();
          this.host?.querySelector<HTMLElement>(".zd-task-drawer__link-chip button")?.focus({ preventScroll: true });
        };
      }
      if (!list.childElementCount) list.createEl("p", { text: "没有匹配的文件" });
    };
    input.oninput = render;
    render();
    input.focus();
  }

  back(): boolean {
    if (this.leavePicker) { this.leavePicker(); return true; }
    const menu = this.host?.querySelector<HTMLButtonElement>(".zd-select-menu__trigger[aria-expanded=true]");
    if (menu) { menu.click(); menu.focus(); return true; }
    return this.saving;
  }

  private remember(): void {
    this.scroll = this.host?.querySelector(".zd-task-drawer__body")?.scrollTop ?? this.scroll;
    this.pending = this.host?.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input")?.value ?? this.pending;
  }

  detach(): boolean {
    this.leavePicker = undefined;
    this.remember();
    this.host = undefined;
    return this.saving || this.dirty || !!this.pending;
  }

  private async saved(): Promise<void> {
    this.close();
    try { await this.options.onSaved(); }
    catch { new Notice("任务已保存，列表刷新失败，请重新打开任务页"); }
  }

  render(): void {
    if (!this.host) return;
    const { mode, task, projects, taskSyncService } = this.options;
    this.remember();
    renderTaskDetailDrawer(this.host, {
      mode,
      draft: this.draft,
      flow: {
        completed: !!task?.completed, state: this.draft.state ?? "todo", requires: this.draft.requires ?? [],
        successors: task?.successors ?? [],
        load: this.draft.projectKey ? async () => {
          const all = await taskSyncService.getTasks(this.draft.projectKey);
          return all.filter(t => t.id !== task?.id).map(t => ({
            id: t.id, label: [t.completed ? "✓" : "○", t.text, t.due, "· #" + (t.line + 1)].filter(Boolean).join(" "),
          }));
        } : undefined,
        change: (state, requires) => {
          this.draft = { ...this.draft, state, requires };
          this.dirty = true;
        },
      },
      projects: projects.map((p) => ({ key: p.key, name: projects.some(other => other.key !== p.key && other.name === p.name) ? p.key : p.name })),
      subtasks: this.subtasks.map((sub, idx) => ({
        id: String(idx),
        title: sub.text,
        completed: sub.completed,
        onToggle: (completed) => {
          this.subtasks = this.subtasks.map((item, i) => (i === idx ? { ...item, completed } : item));
          this.dirty = true;
          this.render();
        },
        onRename: text => {
          this.subtasks[idx].text = text;
          this.dirty = true;
        },
        onRemove: () => {
          this.subtasks = this.subtasks.filter((_, i) => i !== idx);
          this.dirty = true;
          this.render();
        },
      })),
      onAddSubtask: (title) => {
        this.subtasks = [...this.subtasks, { text: title, completed: false }];
        this.dirty = true;
        this.render();
        this.host?.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input")?.focus();
      },
      validationError: this.validationError || undefined,
      conflictNotice: this.conflictNotice || undefined,
      dirty: this.dirty,
      saving: this.saving,
      onChange: (patch) => {
        if (this.saving) return;
        if ("projectKey" in patch && patch.projectKey !== this.draft.projectKey) this.draft.requires = [];
        this.draft = { ...this.draft, ...patch };
        this.dirty = true;
        this.host?.querySelectorAll(".zd-task-drawer__alert").forEach(el => el.remove());
        this.validationError = "";
        this.conflictNotice = "";
        if ("priority" in patch || "projectKey" in patch || "linkedFile" in patch) {
          this.render();
        }
      },
      onPickLinkedFile: this.options.linkedFiles ? () => this.pickFile() : undefined,
      onOpenLinkedFile: this.draft.linkedFile && this.draft.projectKey && this.options.onOpenFile
        ? () => {
            this.options.onOpenFile?.(this.draft.projectKey, this.draft.linkedFile!);
          }
        : undefined,
      onClearLinkedFile: this.draft.linkedFile
        ? () => {
            this.draft = { ...this.draft, linkedFile: undefined };
            this.dirty = true;
            this.render();
          }
        : undefined,
      onDelete: mode === "edit" && task
        ? () => {
            void (async () => {
              if (this.options.canWrite?.() === false) return void new Notice("项目已切换或归档，不能删除");
              if (task.successors?.length) return void new Notice("请先解除后续任务的前置关系：" + task.successors.join("、"));
              if (this.saving) return;
              this.saving = true;
              this.render();
              const deleted = await taskSyncService.deleteTaskWithUndo(task).catch(() => null);
              if (!deleted) {
                this.saving = false;
                this.render();
                new Notice("删除失败，任务可能已被外部修改");
                return;
              }
              await this.saved();
              const notice = new Notice("任务已删除 — 点击此处撤销", 6000);
              notice.noticeEl.addEventListener("click", () => {
                void (async () => {
                  if (await taskSyncService.restoreTask(deleted)) {
                    await this.options.onSaved();
                    new Notice("已撤销删除");
                  }
                })();
              });
            })();
          }
        : undefined,
      onCancel: () => { if (!this.saving) this.close(); },
      onSave: () => {
        if (this.saving) return;
        if (this.options.canWrite?.() === false) return void new Notice("项目已切换或归档，未保存");
        const title = this.draft.title.trim();
        if (!title) {
          this.validationError = "请填写任务名称";
          this.render();
          return;
        }
        if (!this.draft.projectKey) {
          this.validationError = "请选择所属项目";
          this.render();
          return;
        }
        if (!isTaskScheduleValid(this.draft.due, this.draft.dueTime, this.draft.startDate)) {
          this.validationError = this.draft.dueTime && !this.draft.due
            ? "填写截止时刻前请先选择截止日期"
            : "开始日期不能晚于截止日期";
          this.render();
          return;
        }
        if (this.subtasks.some(s => !s.text.trim())) {
          this.validationError = "请填写子任务名称，或移除空白子任务";
          this.render();
          return;
        }
        this.saving = true;
        this.render();

        void (async () => {
          try {
            if (this.draft.requires?.length || task?.completed) {
              const error = flowError(await taskSyncService.getTasks(this.draft.projectKey), {
                id: task?.id, text: title, completed: !!task?.completed,
                requires: this.draft.requires, subtasks: this.subtasks,
              });
              if (error) throw Error(error);
            }
            if (mode === "create") {
              const targetProj = projects.find((p) => p.key === this.draft.projectKey);
              if (!targetProj) throw new Error("请选择当前可用的项目");
              const res = await taskSyncService.createTaskWithDetails(this.draft.projectKey, {
                text: title,
                startDate: this.draft.startDate,
                due: this.draft.due,
                dueTime: this.draft.dueTime,
                priority: fromDrawerPriority(this.draft.priority),
                linkedFile: this.draft.linkedFile,
                notes: this.draft.notes,
                state: this.draft.state, requires: this.draft.requires,
                subtasks: this.subtasks,
                expectedProjectId: targetProj?.projectId,
                requestId: this.requestId,
              });
              if (!res.ok) {
                this.validationError = res.reason || "创建失败";
                this.saving = false;
                this.render();
                return;
              }
              await this.saved();
              new Notice("任务已创建");
              return;
            }

            if (!task) return;
            const ok = await taskSyncService.updateTask(
              task.projectPath,
              task.id || task.raw,
              {
                text: title,
                startDate: this.draft.startDate,
                due: this.draft.due,
                dueTime: this.draft.dueTime,
                priority: fromDrawerPriority(this.draft.priority),
                linkedFile: this.draft.linkedFile,
                notes: this.draft.notes,
                state: this.draft.state, requires: this.draft.requires,
                subtasks: this.subtasks,
              },
              task,
            );
            if (!ok) {
              this.conflictNotice = "保存未完成：任务可能已被其他窗口修改，草稿已保留";
              this.saving = false;
              this.render();
              return;
            }
            await this.saved();
            new Notice("任务已更新");
          } catch (error) {
            this.validationError = `保存失败：${error instanceof Error ? error.message : String(error)}`;
            this.saving = false;
            this.render();
          }
        })();
      },
    });
    const input = this.host?.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input");
    if (input) input.value = this.pending;
    const body = this.host?.querySelector(".zd-task-drawer__body");
    if (body) {
      body.scrollTop = this.scroll;
      (body as HTMLElement).inert = this.saving;
    }
  }
}
