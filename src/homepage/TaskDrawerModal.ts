import { flowError } from "../services/task-flow";
import { App, Modal, Notice } from "obsidian";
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
  onOpenFile?: (projectPath: string, relPath: string) => void;
}

/**
 * 统一任务详情/新建抽屉弹窗（供首页 WeekPlan、跨项目任务中心与项目控制台共用）。
 * - 创建模式通过 requestId 防双击重复提交；
 * - 编辑模式保留乐观并发冲突检测与草稿，支持备注与子任务增删。
 */
export class TaskDrawerModal extends Modal {
  constructor(app: App, private options: TaskDrawerModalOptions) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    new TaskDrawerController(this.contentEl, this.options, () => this.close()).render();
  }
}

/** 同一份草稿和保存逻辑可挂载到工作区侧栏或独立弹窗。 */
export class TaskDrawerController {
  private draft: TaskDetailDraft;
  private subtasks: Array<{ text: string; completed: boolean }>;
  private dirty = false;
  private saving = false;
  private validationError = "";
  private conflictNotice = "";
  private readonly requestId = `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  constructor(
    private host: HTMLElement,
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

  render(): void {
    const { mode, task, projects, taskSyncService } = this.options;
    const scrollTop = this.host.querySelector(".zd-task-drawer__body")?.scrollTop ?? 0;
    const pending = this.host.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input")?.value ?? "";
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
      projects: projects.map((p) => ({ key: p.key, name: p.name })),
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
        this.host.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input")?.focus();
      },
      validationError: this.validationError || undefined,
      conflictNotice: this.conflictNotice || undefined,
      dirty: this.dirty,
      saving: this.saving,
      onChange: (patch) => {
        if ("projectKey" in patch && patch.projectKey !== this.draft.projectKey) this.draft.requires = [];
        this.draft = { ...this.draft, ...patch };
        this.dirty = true;
        const hadBanner = Boolean(this.validationError || this.conflictNotice);
        this.validationError = "";
        this.conflictNotice = "";
        if (hadBanner || "priority" in patch || "projectKey" in patch || "linkedFile" in patch) {
          this.render();
        }
      },
      onOpenLinkedFile: this.draft.linkedFile && this.draft.projectKey && this.options.onOpenFile
        ? () => {
            this.options.onOpenFile?.(this.draft.projectKey, this.draft.linkedFile!);
            this.close();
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
              if (task.successors?.length) return void new Notice("请先解除后续任务的前置关系：" + task.successors.join("、"));
              const deleted = await taskSyncService.deleteTaskWithUndo(task);
              if (!deleted) {
                new Notice("删除失败，任务可能已被外部修改");
                return;
              }
              await this.options.onSaved();
              this.close();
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
      onCancel: () => this.close(),
      onSave: () => {
        if (this.saving) return;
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
              await this.options.onSaved();
              new Notice("任务已创建");
              this.close();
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
            await this.options.onSaved();
            new Notice("任务已更新");
            this.close();
          } catch (error) {
            this.validationError = `保存失败：${error instanceof Error ? error.message : String(error)}`;
            this.saving = false;
            this.render();
          }
        })();
      },
    });
    const input = this.host.querySelector<HTMLInputElement>(".zd-task-drawer__subtask-add input");
    if (input) input.value = pending;
    const body = this.host.querySelector(".zd-task-drawer__body");
    if (body) body.scrollTop = scrollTop;
  }
}
