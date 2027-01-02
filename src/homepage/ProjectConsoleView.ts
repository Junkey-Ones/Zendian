import { applyOverviewDraft, overviewDraft, overviewTrigger, renderOverviewEditor, type OverviewDraft, type OverviewEdit } from "./components/OverviewEditor";
import { renderSnapshot } from "./components/ProjectSnapshot";
import { Platform } from "obsidian";
import { planWeek } from "../services/assistant-brief";
import { canStart, completionHint, flowLabel } from "../services/task-flow";
import { renderAssistantBrief } from "./components/AssistantBrief";
import { recordProjectVisit } from "./utils/ProjectVisits";
import { projectIdentityTags, supplementProjectTags } from "./services/project-tag-service";
import { addTaskStartDate } from "./components/TaskStartDate";
import {
  renderVersionHistoryPanel,
  type VersionDiffPreview,
  type VersionEntry,
} from "./components/VersionHistoryPanel";
import { renderProjectDirectoryTree } from "./components/ProjectDirectoryTree";
import { buildProjectDirectoryNodes } from "./services/directory-tree";
import { renderTaskListPanel } from "./components/TaskListPanel";
import { renderMonthCalendar } from "./components/MonthCalendar";
import {
  projectFullProjectTimeline,
  projectMonthCalendar,
  projectTaskList,
  type TaskListFilterKey,
  type TimelineZoomScale,
} from "./services/task-views";
import { renderProjectTimelineView } from "./components/ProjectTimelineView";
import { TaskDetailPanels } from "./TaskDrawerModal";
import {
  renderProjectOverviewPanel,
  type OverviewMainCard,
  type OverviewPlanGantt,
  type OverviewResourceItem,
  type OverviewRichRow,
  type OverviewSideCard,
  type ProjectCategoryKind,
  type ProjectOverviewPanelModel,
} from "./components/ProjectOverviewPanel";
import { renderProjectFormPanel, type ProjectFormDraft } from "./components/ProjectFormPanel";
import { renderSearchResultsPanel, type SearchHitKind as PanelSearchKind } from "./components/SearchResultsPanel";
import { searchWorkspaceContent, type SearchHit } from "./services/search-service";
import { ExternalFolderService, type ResolvedExternalFolder } from "./services/external-folder-service";
import { detectProjectCategoryKind } from "./services/project-overview-service";
import { versionForms, renderVersionAction, type VersionAction, type VersionDraft } from "./components/VersionActionPanel";
import { parseGitIgnoreList, ProjectGitService, type ProjectGitCommit, type ProjectGitChangedFile } from "./services/project-git-service";
import { archiveProject, computeArchiveTargetPath, unarchiveProject } from "./services/project-archive-service";
import { changeProjectStage } from "./services/project-stage";
import { projectFileStem } from "../utils/project-path";
import type { ActivityLogService } from "../services/ActivityLogService";
import type { ReadingPositionService } from "../services/ReadingPositionService";
import { analyzeCourseProject, cleanCourseTaskDisplayTitle } from "./services/course-project-service";
/**
 * ProjectConsoleView — 项目控制台视图（仪表盘风格）
 */

import { FileView, ItemView, type WorkspaceLeaf, type App, TFile, TFolder, Menu, Setting, Notice, MarkdownRenderer } from "obsidian";
import type {
  ProjectConsoleData,
  ProjectConsoleTask,
  ProjectRecentFile,
} from "./types";
import { getProjectTypeColor } from "./project-categories";
import {
  PROJECT_STATUS_OPTIONS,
  getProjectStatusOption,
  normalizeProjectStatus,
  normalizeStatusBeforePause,
  type ProjectStatus,
} from "./project-status";
import { getServiceManager } from "./services";
import type { ServiceManager, ProjectStatistics } from "./services";
import { LineChart } from "./components/charts";
import { mountActivityHeatmap } from "./components/ActivityHeatmap";
import type { Task } from "../services/TaskSyncService";
import { TaskSyncService } from "../services/TaskSyncService";
import type { DataChangeCallback, TaskStatistics } from "./services/types";
import { createTaskSchedulePicker } from "./components/TaskSchedulePicker";
import type { SettingsManager } from "../core/settings-manager";
import type { EventBus } from "../core/event-bus";
import { Events } from "../core/event-bus";
import { renderDeliveryPanel, type DeliveryDraft } from "./components/DeliveryPanel";
import { type ReleaseTarget, DeliverableReleasePendingRecordError, DeliverableReleaseService } from "./services/DeliverableReleaseService";
import { ProjectRegistry } from "./services/ProjectRegistry";
import {
  getProjectSystemDirectory,
  isDirectVaultFile,
  LEGACY_PROJECT_CONSOLE_FOLDER,
} from "./services/ProjectHomeFileResolver";
import { formatDate } from "../utils/date";
import { createContentPanel } from "../ui/content-panel";
import { ContentPanels, panelUsesWindow, revealReadyPanel } from "../ui/popout-form";
import { capturePanelAnchor, placePanelWindow } from "../ui/panel-placement";
import { resolveIconSvg } from "../utils/icon-renderer";
import { confirmAction } from "../ui/confirm-modal";

export const VIEW_TYPE_PROJECT_CONSOLE = "zendian-project-console";
export const VIEW_TYPE_PROJECT_TASK_CREATE = "zendian-project-task-create";

const SVG = {
  circle: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/></svg>`,
  checkCircle: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>`,
  fileText: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>`,
  folder: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
  calendar: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>`,
  plus: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
  trash: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
  clock: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  target: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
  checkSquare: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/></svg>`,
  package: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  fileStack: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7h-3a2 2 0 0 1-2-2V2"/><path d="M21 6v6.5c0 .8-.7 1.5-1.5 1.5h-7c-.8 0-1.5-.7-1.5-1.5v-9c0-.8.7-1.5 1.5-1.5H17Z"/><path d="M7 8v8.8c0 .3.2.6.4.8.2.2.5.4.8.4H15"/><path d="M3 12v8.8c0 .3.2.6.4.8.2.2.5.4.8.4H11"/></svg>`,
  filePlus: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="M9 15h6"/></svg>`,
  fileEdit: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 12h4"/><path d="M10 16h4"/></svg>`,
  check: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
  flag: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>`,
} as const;

function svg(key: keyof typeof SVG): HTMLSpanElement {
  const s = createSpan({ cls: "zc-icon" });
  s.innerHTML = SVG[key];
  return s;
}

function fmtDate(d: string): string {
  if (!d) return "";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, "0")}.${String(dt.getDate()).padStart(2, "0")}`;
}

function relTime(mtime: number): string {
  const d = Date.now() - mtime;
  const m = Math.floor(d / 60_000);
  if (m < 1) return "刚刚";
  if (m < 60) return `${m}分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}小时前`;
  const dy = Math.floor(h / 24);
  if (dy < 7) return `${dy}天前`;
  const dt = new Date(mtime);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

function rebasePath(path: string, oldBase: string, newBase: string): string {
  if (path === oldBase) return newBase;
  return path.startsWith(`${oldBase}/`) ? `${newBase}${path.slice(oldBase.length)}` : path;
}

// ── AddTaskModal ──────────────────────────────────────

import type { TaskPriority } from "./types";
import { TASK_PRIORITY_LABELS } from "./types";

interface ProjectTaskDraft {
  text: string;
  startDate: string;
  due: string;
  dueTime: string;
  priority: TaskPriority;
  tags: string[];
  pendingTag: string;
}
const PROJECT_TASK_SIZE = { width: 520, height: 580 };
const projectTaskDrafts = new Map<string, ProjectTaskDraft>();
const projectTaskSaving = new Set<string>();
const openingProjectTasks = new Set<string>();
const projectTaskTriggers = new WeakMap<WorkspaceLeaf, HTMLElement>();
const projectTaskKey = (path: string, id: string | null) => JSON.stringify([path, id]);

function mountProjectTask(host: HTMLElement, title: string, path: string, id: string | null, draft: ProjectTaskDraft,
  submitTask: (task: ProjectConsoleTask) => Promise<void>, close: () => void, persist: () => void) {
  const key = projectTaskKey(path, id);
  const { panel, main, actions } = createContentPanel(host, { title, subtitle: path, icon: "square-check-big", actions: true });
  panel.addClasses(["zd-project-tool", "zd-quick-task", "zd-fixed-task"]);
  const changed = () => { projectTaskDrafts.set(key, draft); persist(); };
  const fields = main.createDiv({ cls: "zd-quick-task-fields" });
  const tagField = fields.createDiv({ cls: "zc-tag-container" });
  const tagLabel = tagField.createEl("label");
  tagLabel.createSpan({ text: "标签" });
  const input = tagLabel.createEl("input", { type: "text", placeholder: "输入标签后回车" });
  input.value = draft.pendingTag;
  input.oninput = () => { draft.pendingTag = input.value; changed(); };
  const list = tagField.createDiv({ cls: "zc-tag-list" });
  const renderTags = () => {
    list.empty();
    for (const tag of draft.tags) {
      const remove = list.createEl("button", { cls: "zc-tag", text: tag + " ×", attr: { "aria-label": "移除标签 " + tag } });
      remove.onclick = () => {
        draft.tags = draft.tags.filter(t => t !== tag);
        changed();
        renderTags();
        input.focus();
      };
    }
  };
  input.onkeydown = e => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    const tag = input.value.trim();
    if (tag && !draft.tags.includes(tag)) draft.tags.push(tag);
    input.value = draft.pendingTag = "";
    changed();
    renderTags();
  };
  renderTags();
  const priority = fields.createEl("label");
  priority.createSpan({ text: "优先级" });
  const select = priority.createEl("select");
  for (const value of ["P0","P1","P2","P3"] as const) {
    select.createEl("option", { value, text: `${TASK_PRIORITY_LABELS[value]}（${value}）` });
  }
  select.value = draft.priority;
  select.onchange = () => { draft.priority = select.value as TaskPriority; changed(); };
  const label = fields.createEl("label");
  label.createSpan({ text: "任务内容" });
  const text = label.createEl("textarea", { placeholder: "输入任务内容，支持 Markdown 和换行" });
  text.value = draft.text;
  text.oninput = () => { draft.text = text.value; changed(); };
  const schedule = main.createDiv({ cls: "zd-quick-task-dates" });
  addTaskStartDate(schedule, draft.startDate, value => { draft.startDate = value; changed(); });
  const deadline = new Setting(schedule).setName("截止时间");
  deadline.controlEl.addClass("zendian-task-schedule-controls");
  const destroy = createTaskSchedulePicker(deadline.controlEl, { date: draft.due, time: draft.dueTime }, value => {
    draft.due = value.date; draft.dueTime = value.time; changed();
  });
  const error = main.createDiv({ attr: { role: "alert" } });
  const cancel = actions!.createEl("button", { text: "取消" });
  const submit = actions!.createEl("button", { text: title, cls: "mod-cta" });
  const finish = () => {
    projectTaskDrafts.delete(key);
    close();
  };
  cancel.onclick = () => { if (!projectTaskSaving.has(key)) finish(); };
  submit.onclick = async () => {
    if (projectTaskSaving.has(key)) return;
    if (!draft.text.trim()) { error.setText("请填写任务内容"); text.focus(); return; }
    if (draft.pendingTag.trim()) { error.setText("请按回车确认标签，或清空标签输入框"); input.focus(); return; }
    if (draft.startDate && draft.due && draft.startDate > draft.due) { error.setText("开始日期不能晚于截止日期"); return; }
    if (draft.dueTime && !draft.due) { error.setText("填写时间前请先选择截止日期"); return; }
    projectTaskSaving.add(key);
    main.inert = submit.disabled = cancel.disabled = true;
    try {
      await submitTask({
        text: draft.text.trim(), completed: false, created: formatDate(new Date()),
        startDate: draft.startDate || undefined, due: draft.due || undefined, dueTime: draft.dueTime || undefined,
        priority: draft.priority, tags: draft.tags.length ? [...draft.tags] : undefined,
      });
      finish();
    } catch (reason) {
      error.setText(reason instanceof Error ? reason.message : String(reason));
      error.scrollIntoView({ block: "nearest" });
    } finally {
      projectTaskSaving.delete(key);
      main.inert = submit.disabled = cancel.disabled = false;
    }
  };
  text.focus();
  return { destroy, back: () => {
    const picker = deadline.controlEl.querySelector<HTMLButtonElement>("[aria-expanded=true]");
    if (picker) { picker.click(); picker.focus(); return true; }
    return projectTaskSaving.has(key);
  }};
}

class AddTaskModal {
  constructor(private app: App, private submit: (task: ProjectConsoleTask) => Promise<void>) {}
  open(panels: ContentPanels, path: string, id: string | null, type?: string): void {
    const key = projectTaskKey(path, id);
    const title = detectProjectCategoryKind(type ?? "") === "course" ? "添加作业" : "添加任务";
    let form: ReturnType<typeof mountProjectTask> | undefined;
    void panels.open(this.app, {
      key: "add-task:" + key, title, size: PROJECT_TASK_SIZE, newWindow: false,
      trigger: activeDocument.activeElement as HTMLElement || activeDocument.body,
      render: (host, close) => {
        const draft = projectTaskDrafts.get(key) ?? { text: "", startDate: "", due: "", dueTime: "", priority: "P2", tags: [], pendingTag: "" };
        form = mountProjectTask(host, title, path, id, draft, this.submit, close, () => {});
        return form.back;
      },
      onClose: () => form?.destroy(),
    });
  }
}

export class ProjectTaskCreatePopoutView extends ItemView {
  private projectPath = "";
  private projectId: string | null = null;
  private saving = false;
  private pendingTag = "";
  private course = false;
  private text = "";
  private startDate = "";
  private due = "";
  private dueTime = "";
  private priority: TaskPriority = "P2";
  private tags: string[] = [];
  private destroySchedulePicker: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf, private taskSyncService: TaskSyncService) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_PROJECT_TASK_CREATE;
  }

  getDisplayText(): string {
    return this.course ? "添加作业" : "添加任务";
  }

  getIcon(): string {
    return "square-check-big";
  }

  getState(): Record<string, unknown> {
    return { projectPath: this.projectPath, projectId: this.projectId,
      text: this.text, ...(this.startDate ? { startDate: this.startDate } : {}), due: this.due, dueTime: this.dueTime,
      priority: this.priority, tags: [...this.tags], ...(this.pendingTag ? {pendingTag:this.pendingTag} : {}), ...(this.course ? {course:true} : {}) };
  }

  async setState(state: Record<string, unknown>, result: any): Promise<void> {
    if (this.saving) return;
    this.projectPath = typeof state.projectPath === "string" ? state.projectPath : "";
    this.projectId = typeof state.projectId === "string" && state.projectId ? state.projectId : null;
    this.course = state.course === true;
    this.pendingTag = typeof state.pendingTag === "string" ? state.pendingTag : "";
    this.text = typeof state.text === "string" ? state.text : "";
    this.startDate = typeof state.startDate === "string" ? state.startDate : "";
    this.due = typeof state.due === "string" ? state.due : "";
    this.dueTime = typeof state.dueTime === "string" ? state.dueTime : "";
    this.priority = ["P0", "P1", "P2", "P3"].includes(String(state.priority)) ? state.priority as TaskPriority : "P2";
    this.tags = Array.isArray(state.tags) ? state.tags.filter((tag): tag is string => typeof tag === "string") : [];
    await super.setState(state, result);
    await this.onOpen();
  }

  async onOpen(): Promise<void> {
    this.destroySchedulePicker?.();
    const content = this.containerEl.children[1] as HTMLElement;
    content.empty();
    content.addClass("zendian-popout-form");
    if (!this.projectPath) { content.createDiv({ text: "缺少项目路径，无法添加任务" }); return; }
    const host = content.createDiv({ cls: "zd-content-panel" });
    const draft: ProjectTaskDraft = { text: this.text, startDate: this.startDate, due: this.due,
      dueTime: this.dueTime, priority: this.priority, tags: [...this.tags], pendingTag: this.pendingTag };
    const form = mountProjectTask(host, this.getDisplayText(), this.projectPath, this.projectId, draft, async task => {
      this.saving = true;
      try {
        const success = await this.taskSyncService.addTask(this.projectPath, task.text, {
          expectedProjectId: this.projectId, created: task.created, startDate: task.startDate, due: task.due,
          dueTime: task.dueTime, priority: this.toStoragePriority(task.priority), tags: task.tags,
        });
        if (!success) throw new Error("任务未保存，项目可能已移动或身份发生变化，输入仍保留");
        new Notice("任务已添加");
      } finally { this.saving = false; }
    }, () => this.closeLeaf(), () => {
      Object.assign(this, draft);
      this.app.workspace.requestSaveLayout();
    });
    this.destroySchedulePicker = form.destroy;
    content.onkeydown = event => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      if (!form.back()) this.closeLeaf();
    };
  }

  async onClose(): Promise<void> {
    this.destroySchedulePicker?.();
    this.destroySchedulePicker = null;
    const content = this.containerEl.children[1] as HTMLElement | undefined;
    if (content) { content.onkeydown = null; content.empty(); }
    const trigger = projectTaskTriggers.get(this.leaf);
    projectTaskTriggers.delete(this.leaf);
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  private toStoragePriority(priority: TaskPriority | undefined): Task["priority"] {
    const map = { P0: "urgent", P1: "high", P2: "medium", P3: "low" } as const;
    return priority ? map[priority] : undefined;
  }

  private closeLeaf(): void {
    void this.leaf.detach();
  }
}

// ── 主视图 ──────────────────────────────────────────

function latestDeliverable<T extends { createdAt?: string }>(items: T[]): T | undefined {
  const dated = items.map(item => ({ item, time: item.createdAt ? Date.parse(item.createdAt) : NaN }))
    .filter(entry => Number.isFinite(entry.time)).sort((a, b) => b.time - a.time);
  return dated[0]?.item ?? items[items.length - 1];
}
void latestDeliverable;

export class ProjectConsoleView extends FileView {
  private data: ProjectConsoleData | null = null;
  private accessBlockedReason: string | null = null;
  private projPath = "";
  private layoutObserver: ResizeObserver | null = null;
  private tab: "overview" | "tasks" | "deliverables" | "recent" | "versions" = "overview";
  private readonly taskPanels = new TaskDetailPanels();
  private overviewReturn?: { trigger: HTMLElement; edit: OverviewEdit };
  private readonly overviewDrafts = new Map<string, OverviewDraft>();
  private readonly savingOverview = new Set<string>();
  private readonly pendingTransfers = new Set<string>();
  private readonly versionDrafts = new Map<string, VersionDraft>();
  private readonly versionSaving = new Set<string>();
  private versionFocus?: VersionAction;
  private readonly deliveryDrafts = new Map<string, DeliveryDraft>();
  private readonly projectPanels = new ContentPanels();
  private readonly propertyPanels = new ContentPanels();
  private readonly propertyDrafts = new Map<string, { base: ProjectFormDraft; draft: ProjectFormDraft }>();
  private readonly savingProperties = new Set<string>();
  private selectedGitCommit: string | null = null;
  private selectedGitFile: string | null = null;
  private gitCommitFilesCache = new Map<string, ProjectGitChangedFile[]>();
  private projectGitService: ProjectGitService;
  private externalFolderService: ExternalFolderService;
  private gitStageTimer: number | null = null;
  private fileViewMode: "tree" | "recent" = "tree";
  private expandedDirPaths = new Map<string, Set<string>>();
  private taskViewMode: "list" | "calendar" | "gantt" = "list";
  private taskTimelineZoom: TimelineZoomScale = "14d";
  private taskTimelineOffset = 0;
  private taskListFilter: TaskListFilterKey = "all";
  private calendarCursor = { year: new Date().getFullYear(), month: new Date().getMonth() };
  private calendarSelectedDate = formatDate(new Date());
  private analyticsView: "heatmap" | "trend" = "heatmap";
  private trendChart: LineChart | null = null;
  private services: ServiceManager;
  private timelineTasks: Task[] = [];
  private fileWatcherCallback: DataChangeCallback | null = null;
  /** The path currently registered in FileWatcher; this can lag behind projPath during an async rebase. */
  private watchedProjectPath = "";
  private projectStats: ProjectStatistics | null = null;

  private releaseService: DeliverableReleaseService;
  private unsubSettings: (() => void) | null = null;
  private renameListenerRegistered = false;
  private projectPathChangeQueue: Promise<void> = Promise.resolve();
  private readonly expandedTasks = new Set<string>();
  private fileEpoch = 0;
  private dataLoadGeneration = 0;
  private heatmapCleanup: (() => void) | null = null;

  constructor(
    l: WorkspaceLeaf,
    private taskSyncService: TaskSyncService,
    private settingsManager: SettingsManager,
    private events: EventBus,
    private activityLog?: ActivityLogService,
    private reading?: ReadingPositionService,
    private askProject?:(id:string,path:string,version:number,current:()=>boolean)=>Promise<void>,
  ) {
    super(l);
    this.services = getServiceManager(this.app, taskSyncService);
    this.projectGitService = new ProjectGitService(this.app);
    this.externalFolderService = new ExternalFolderService(this.app);
    this.releaseService = new DeliverableReleaseService(this.app, settingsManager);
  }

  private shouldOpenPanelsInNewWindow(): boolean {
    return this.settingsManager.getSettings().mobile.openPanelsInNewWindow ?? true;
  }

  getViewType() { return VIEW_TYPE_PROJECT_CONSOLE; }
  getDisplayText() { return this.data?.name || "项目控制台"; }
  getIcon() { return "layout-dashboard"; }
  getExtension() { return "home"; }

  private recordVisit(): void {
    if (this.data && !this.accessBlockedReason) recordProjectVisit(this.app, this.data.projectId || this.projPath);
  }

  async onLoadFile(file: TFile) {
    const epoch = ++this.fileEpoch;
    const now = new Date();
    this.tab = "overview";
    this.taskViewMode = "list";
    this.taskListFilter = "all";
    this.taskTimelineOffset = 0;
    this.calendarCursor = { year: now.getFullYear(), month: now.getMonth() };
    this.calendarSelectedDate = formatDate(now);
    this.stopProjectWatch();
    this.projPath = this.resolveProjectPath(file);
    this.selectedGitCommit = null;
    this.selectedGitFile = null;
    this.gitCommitFilesCache.clear();
    this.accessBlockedReason = null;
    try {
      const discovery = await new ProjectRegistry(this.app).discover();
      if (epoch !== this.fileEpoch) return;
      const entry = discovery.projects.find(project => project.homePath === file.path);
      if (!entry || !["ready", "legacy"].includes(entry.state)) {
        this.data = null;
        this.accessBlockedReason = entry?.state === "duplicate"
          ? "项目身份或目录存在重复，已停止读取；请从“项目检查与关联”处理冲突。"
          : entry?.state === "nested"
            ? "项目目录包含另一个项目或位于另一个项目内，已停止读取；请先拆分目录。"
            : entry?.state === "root"
              ? "项目主页位于知识库根目录，已停止读取；请将项目移入独立文件夹后重新扫描。"
            : "项目主页无法通过身份核对，已停止读取；请检查文件内容或从首页执行项目检查。";
        this.render();
        return;
      }
    } catch (error) {
      console.error("[ProjectConsoleView] 项目身份核对失败", error);
      this.data = null;
      this.accessBlockedReason = "项目身份暂时无法核对，已停止写入；请稍后重新打开或执行项目检查。";
      this.render();
      return;
    }
    await this.loadProjectData();
    if (epoch !== this.fileEpoch) return;
    if (this.app.workspace.getActiveFile() === file) this.recordVisit();
    await this.services.trackProjectSnapshots(this.projPath);
    if (epoch !== this.fileEpoch) return;
    this.services.timeline.clearCache(this.projPath);

    // 开始监听文件变更
    this.fileWatcherCallback = async (event) => {
      if (epoch !== this.fileEpoch) return;
      console.log("[ProjectConsoleView] 文件变更，刷新数据", event);
      this.services.clearProjectCache(this.projPath);
      this.services.timeline.clearCache(this.projPath);
      this.scheduleGitAutoStage(this.projPath);
      await this.loadProjectData();
      if (epoch === this.fileEpoch) this.render();
    };
    this.services.fileWatcher.watchProject(this.projPath, this.fileWatcherCallback);
    this.watchedProjectPath = this.projPath;

    this.render();
  }

  async onUnloadFile() {
    ++this.fileEpoch;
    ++this.dataLoadGeneration;
    this.overviewReturn = undefined;
    this.overviewDrafts.clear();
    this.projectPanels.closeAll();
    this.deliveryDrafts.clear();
    this.versionDrafts.clear();
    this.versionFocus = undefined;
    this.propertyPanels.closeAll();
    this.taskPanels.closeAll();
    this.disposeHeatmap();
    const c = this.containerEl.children[1];
    if (c) { c.empty(); c.removeClass("zc-root"); }
    this.data = null;
    this.accessBlockedReason = null;
    this.projectStats = null;

    // 停止监听。目录移动期间 projPath 会先切到新路径，必须解除实际已注册的旧路径。
    this.stopProjectWatch();
  }

  async onOpen() {
    // onLoadFile 可能先于 onOpen 执行，此时 children[1] 不存在
    // onOpen 时 DOM 一定就绪，补渲染
    if (this.data || this.accessBlockedReason) this.render();
    this.unsubSettings ??= this.events.on(Events.SETTINGS_CHANGED, (changedKeys: string[]) => {
      if (changedKeys.includes("aiBridge") && this.data && this.tab==="overview") this.render();
      if (!changedKeys.includes("iconSystem") || !this.data) return;
      const iconEl = this.containerEl.querySelector(".zc-hero-title-icon") as HTMLElement | null;
      if (iconEl) void this.renderIcon(iconEl, this.data.icon);
    });
    if (!this.renameListenerRegistered) {
      this.renameListenerRegistered = true;
      this.registerEvent(this.app.workspace.on("active-leaf-change", leaf => {
        if (leaf === this.leaf) this.recordVisit();
      }));
      this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFolder) || !this.projPath) return;
        if (oldPath !== this.projPath && !this.projPath.startsWith(`${oldPath}/`)) return;
        const newProjectPath = rebasePath(this.projPath, oldPath, file.path);
        this.queueProjectPathChange(this.projPath, newProjectPath);
      }));
    }
  }

  async onClose() {
    this.overviewReturn = undefined;
    this.overviewDrafts.clear();
    this.projectPanels.closeAll();
    this.deliveryDrafts.clear();
    this.versionDrafts.clear();
    this.versionFocus = undefined;
    this.propertyPanels.closeAll();
    this.taskPanels.closeAll();
    this.stopProjectWatch();
    this.layoutObserver?.disconnect();
    this.layoutObserver = null;
    this.disposeHeatmap();
    this.unsubSettings?.();
    this.unsubSettings = null;
  }

  private stopProjectWatch(): void {
    if (typeof this.gitStageTimer === "number") {
      globalThis.clearTimeout(this.gitStageTimer);
      this.gitStageTimer = null;
    }
    if (!this.fileWatcherCallback && !this.watchedProjectPath) return;
    this.services.fileWatcher.unwatchProject(this.watchedProjectPath || this.projPath, this.fileWatcherCallback || undefined);
    this.fileWatcherCallback = null;
    this.watchedProjectPath = "";
  }

  refreshBrief(path: string): void {
    if (path === this.activeProjectPath && this.tab === "overview") this.render();
  }

  get activeProjectPath(): string | null { return this.data && !this.accessBlockedReason ? this.projPath : null; }

  private resolveProjectPath(file: TFile | null): string {
    const parent = file?.parent;
    if (!parent) return "";
    if (parent.name === LEGACY_PROJECT_CONSOLE_FOLDER) return parent.parent?.path || parent.path;
    return parent.path;
  }

  private queueProjectPathChange(oldProjectPath: string, newProjectPath: string): void {
    // 立即更新观察位置，才能接住迁移尚未完成时发生的下一次改名。
    this.projPath = newProjectPath;
    ++this.dataLoadGeneration;
    const epoch = this.fileEpoch;
    this.projectPathChangeQueue = this.projectPathChangeQueue
      .then(async () => {
        if (epoch !== this.fileEpoch) return;
        await this.applyProjectPathChange(oldProjectPath, newProjectPath, epoch);
      })
      .catch(error => {
        console.error("[ProjectConsoleView] 目录变化后的刷新失败", error);
        if (epoch === this.fileEpoch) new Notice("项目位置已变化，页面刷新失败，请重新打开项目");
      });
  }

  private async applyProjectPathChange(
    oldProjectPath: string,
    newProjectPath: string,
    epoch: number,
  ): Promise<void> {
    if (!oldProjectPath || !newProjectPath || oldProjectPath === newProjectPath) return;
    try {
      await this.services.rebaseProjectPath(oldProjectPath, newProjectPath);
      if (this.watchedProjectPath === oldProjectPath) this.watchedProjectPath = newProjectPath;
    } catch (error) {
      console.error("[ProjectConsoleView] 项目历史路径迁移失败", error);
      if (epoch === this.fileEpoch) new Notice("项目位置已变化，但部分历史记录迁移失败");
      // Do not continue with icon/path migrations after the durable history
      // transaction failed. The moved file can still be reopened after the
      // conflict is resolved, but this view must not present a half-rebased
      // project as if all associations were current.
      return;
    }
    if (epoch !== this.fileEpoch) return;
    try {
      await this.migrateCustomIconPaths(oldProjectPath, newProjectPath);
    } catch (error) {
      console.error("[ProjectConsoleView] 项目图标路径迁移失败", error);
      if (epoch === this.fileEpoch) new Notice("项目位置已变化，但自定义图标路径迁移失败");
    }
    if (epoch !== this.fileEpoch || this.projPath !== newProjectPath) return;
    await this.loadProjectData();
    if (epoch === this.fileEpoch && this.projPath === newProjectPath) this.render();
  }

  private async migrateCustomIconPaths(oldProjectPath: string, newProjectPath: string): Promise<void> {
    const current = this.settingsManager.getSettings().iconSystem.customIcons;
    let changed = false;
    const migrated: Record<string, string> = {};
    for (const [path, iconId] of Object.entries(current)) {
      const nextPath = rebasePath(path, oldProjectPath, newProjectPath);
      if (nextPath !== path) changed = true;
      migrated[nextPath] = iconId;
    }
    if (changed) await this.settingsManager.update("iconSystem", { customIcons: migrated });
  }

  // ── 数据 ──────────────────────────────────────────

  private gitBackgroundGuard(file: TFile, projectId: string | undefined, rules: readonly string[] | undefined) {
    const path = file.path, epoch = this.fileEpoch;
    return async () => {
      const latest: ProjectConsoleData = JSON.parse(await this.app.vault.read(file));
      return this.fileEpoch === epoch && this.file === file && file.path === path && !this.accessBlockedReason &&
        this.app.vault.getAbstractFileByPath(path) === file && !latest.archived && latest.status !== "archived" &&
        latest.projectId === projectId && JSON.stringify(latest.gitIgnore ?? []) === JSON.stringify(rules ?? []) &&
        this.settingsManager?.getSettings().homepage.gitEnabled !== false;
    };
  }

  private scheduleGitAutoStage(projectPath: string): void {
    const hp = this.settingsManager?.getSettings?.().homepage;
    if (!this.file || !this.data || this.data.archived || hp?.gitEnabled === false || hp?.gitAutoStage === false) return;
    const guard = this.gitBackgroundGuard(this.file, this.data.projectId, this.data.gitIgnore);
    if (typeof this.gitStageTimer === "number") globalThis.clearTimeout(this.gitStageTimer);
    const delayMs = Math.min(Math.max(Number(hp?.gitAutoStageDelaySeconds) || 2, 1), 30) * 1000;
    this.gitStageTimer = globalThis.setTimeout(() => {
      this.gitStageTimer = null;
      const latestHp = this.settingsManager?.getSettings?.().homepage;
      if (this.data?.archived || projectPath !== this.projPath || latestHp?.gitEnabled === false || latestHp?.gitAutoStage === false) return;
      void this.projectGitService?.stageProjectChanges(projectPath, {
        guard,
        archived: this.data?.archived,
        gitIgnore: this.data?.gitIgnore,
        defaultIgnore: parseGitIgnoreList(latestHp?.gitDefaultIgnore),
      });
    }, delayMs) as unknown as number;
  }

  private loadedHomeVersion?: number;

  private async loadProjectData(retry = true): Promise<void> {
    const file = this.file;
    if (!(file instanceof TFile)) return;
    const projectPath = this.projPath;
    const generation = ++this.dataLoadGeneration;
    const isCurrent = () => generation === this.dataLoadGeneration && this.file === file && this.projPath === projectPath;
    const version = file.stat?.mtime;
    const data = await this.services.projectData.getProjectConsoleData(projectPath, true);
    if (!isCurrent()) return;
    if (!data) { this.data = null; return; }
    const [tasks, projectStats, health] = await Promise.all([
      this.taskSyncService.getTasks(projectPath),
      this.services.projectData.getProjectStatistics(projectPath),
      this.services.projectData.getProjectHealth(projectPath),
    ]);
    if (!isCurrent()) return;
    if (version !== file.stat?.mtime || tasks.some(t => t.projectId && t.projectId !== data.projectId)) {
      if (retry) return this.loadProjectData(false);
      this.data = null;
      this.timelineTasks = [];
      new Notice("项目读取期间发生变化，请重新打开项目");
      return;
    }
    this.loadedHomeVersion = version;
    data.tasks = tasks.map(task => ({
      id: task.id, linkedFile: task.linkedFile, text: task.text,
      startDate: task.startDate, subtasks: task.subtasks, progress: task.progress, notes: task.notes,
      completed: task.completed, created: task.created, due: task.due,
      dueTime: task.dueTime, priority: this.toDisplayPriority(task.priority),
      tags: task.tags, completedAt: task.completedAt,
    }));
    const nameChanged = this.data?.name !== data.name;
    this.data = data;
    this.timelineTasks = tasks;
    this.projectStats = projectStats;
    void health;
    if (nameChanged) this.refreshProjectTabTitle();
    if (!data.archived && this.settingsManager?.getSettings?.().homepage?.gitEnabled !== false) {
      void this.projectGitService?.ensureProjectRepo(projectPath, {
        guard: this.gitBackgroundGuard(file, data.projectId, data.gitIgnore),
        archived: false,
        gitIgnore: data.gitIgnore,
        defaultIgnore: parseGitIgnoreList(this.settingsManager?.getSettings?.().homepage?.gitDefaultIgnore),
      });
    }
  }

  private refreshProjectTabTitle(): void {
    // Verified in the installed Obsidian implementation; absent from public types.
    // Keep the method optional so a host change cannot invalidate a saved edit.
    const leaf = this.leaf as WorkspaceLeaf & { updateHeader?: () => void };
    try {
      if (typeof leaf?.updateHeader === "function") leaf.updateHeader();
    } catch (error) {
      console.warn("[ProjectConsoleView] 标签标题刷新失败", error);
    }
  }

  private recent(limit: number): ProjectRecentFile[] {
    // 使用数据服务获取最近文件
    const files = this.services.projectData.getRecentFiles(this.projPath, limit);
    return files.map(f => ({
      name: f.name,
      path: f.path,
      mtime: f.modified,
    }));
  }

  // ── 渲染 ──────────────────────────────────────────

  private render() {
    this.disposeHeatmap();
    const c = this.containerEl.children[1];
    if (!c) return;
    const active = c.ownerDocument.activeElement as HTMLElement | null;
    if (active && c.contains(active) && this.tab === "versions") {
      const action = active.dataset.versionAction;
      if (action === "rules" || action === "create" || action === "restore") this.versionFocus = action;
    }
    const deliveryFocus = active && c.contains(active) ? active.dataset.deliveryAction : undefined;
    const returning = this.overviewReturn;
    const restore = returning && c.contains(returning.trigger) && c.ownerDocument.activeElement === returning.trigger;
    this.overviewReturn = undefined;
    c.empty();
    c.addClass("zc-root");
    c.addClass("zd-console-root");
    this.layoutObserver?.disconnect();
    const updateLayout = () => {
      const width = c.clientWidth;
      c.toggleClass("is-compact", width < 900);
      c.toggleClass("is-narrow", width < 620);
    };
    updateLayout();
    this.layoutObserver = new ResizeObserver(updateLayout);
    this.layoutObserver.observe(c);

    if (!this.data) {
      c.createDiv({ cls: "zc-error", text: this.accessBlockedReason || "无法解析 .home 文件内容，请检查 JSON 格式" });
      return;
    }

    try {
      const shell = c.createDiv({ cls: "zd-console-shell" });
      const layout = shell.createDiv({ cls: "zd-console-layout" });
      const primary = layout.createDiv({ cls: "zd-console-primary" });
      this.hero(primary);
      this.tabsArea(primary);
      if (deliveryFocus === "recover" || deliveryFocus === "submit") {
        primary.querySelector<HTMLElement>(`[data-delivery-action="${deliveryFocus}"]`)?.focus({ preventScroll: true });
      }
      if (returning && restore && this.tab === "overview") {
        const trigger = overviewTrigger(primary, returning.edit);
        if (trigger) {
          this.overviewReturn = { trigger, edit: returning.edit };
          trigger.focus({ preventScroll: true });
        }
      }
    } catch (e) {
      console.error("[ZENdian] 控制台渲染失败:", e);
      c.createDiv({ cls: "zc-error", text: `渲染出错: ${e}` });
    }
  }

  private getCategoryBadgeLabel(kind: ProjectCategoryKind, rawType?: string): string {
    const map: Record<ProjectCategoryKind, string> = {
      course: "课程学习",
      research: "科研项目",
      competition: "学科竞赛",
      skill: "专业技能",
      life: "生活项目",
      generic: rawType?.trim() || "项目",
    };
    return map[kind];
  }

  private findCategoryToneIndex(rawType?: string): number {
    const kind = detectProjectCategoryKind(rawType);
    const map: Record<ProjectCategoryKind, number> = {
      research: 0,
      course: 1,
      competition: 2,
      skill: 3,
      life: 4,
      generic: 0,
    };
    return map[kind];
  }

  /** 项目身份区（山隐无框页眉：右侧微弱水墨山影装饰，长标题允许两行并显示全名） */
  private hero(p: HTMLElement) {
    const d = this.data!;
    const kind = detectProjectCategoryKind(d.type);
    const tone = this.findCategoryToneIndex(d.type);
    const color = getProjectTypeColor(
      d.type || "未分类",
      this.settingsManager.getSettings().homepage.projectCategories,
    );

    p.dataset.projectKind = kind;
    const sec = p.createEl("header", {
      cls: "zd-console-hero",
      attr: { "data-kind": kind, "data-tone": String(tone) },
    });

    const topMeta = sec.createDiv({ cls: "zd-console-hero-meta" });
    const kindTag = topMeta.createSpan({
      cls: "zd-console-kind-pill is-course-pill",
      text: this.getCategoryBadgeLabel(kind, d.type),
      attr: { title: `项目目录：${this.projPath}` },
    });
    // 全类型统一松绿山隐色相，与启动台及各类型页面视觉一致
    kindTag.style.setProperty("--zd-kind-color", "var(--zd-shanyin-pine)");
    // 直接点击状态胶囊就地切换项目状态，不再绕进「更多」或跳转「项目属性」
    this.renderProjectStatusButton(topMeta);
    if (d.archived) {
      topMeta.createSpan({ cls: "zd-console-archived-pill", text: "已归档冻结" });
    }

    const titleRow = sec.createDiv({ cls: "zd-console-title-row" });
    const title = titleRow.createEl("h1", {
      cls: "zd-console-title",
      attr: { title: d.name },
    });
    const titleText = title.createSpan({ cls: "zd-console-title-text", text: d.name });
    const renameButton = titleRow.createEl("button", {
      cls: "zd-console-icon-btn",
      attr: {
        type: "button",
        title: "修改项目名称",
        "aria-label": `修改项目名称：${d.name}`,
      },
    });
    renameButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`;
    renameButton.addEventListener("click", () => this.editProjectName(titleText, renameButton));

    const descEl = sec.createDiv({ cls: "zd-console-desc" });
    if (d.description) {
      const rendered = descEl.createDiv({
        cls: "zd-console-desc-text zc-row-markdown zc-inline-markdown markdown-preview-view markdown-rendered",
      });
      void MarkdownRenderer.render(this.app, d.description, rendered, this.projPath, this);
    } else {
      const placeholder = descEl.createSpan({
        cls: "zd-console-desc-placeholder",
        text: "点击添加项目简介…",
        attr: { role: "button", tabindex: "0", "aria-label": "添加项目简介" },
      });
      placeholder.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.editDescription(descEl);
      });
      placeholder.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        this.editDescription(descEl);
      });
    }
    const editBtn = descEl.createEl("button", {
      cls: "zd-console-desc-edit",
      attr: { type: "button", "aria-label": "编辑项目简介", title: "编辑项目简介" },
    });
    editBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`;
    editBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.editDescription(descEl);
    });

    const heroActions = sec.createDiv({ cls: "zd-console-actions" });
    // 全类型统一启动台同款简洁胶囊搜索栏（作用域锁定当前项目，回车即搜）
    const searchShell = heroActions.createDiv({ cls: "zd-console-search-bar" });
    const searchBox = searchShell.createDiv({ cls: "zd-console-search-box" });
    const searchIcon = searchBox.createSpan({
      cls: "zd-console-search-icon",
      attr: { "aria-hidden": "true" },
    });
    searchIcon.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m16.6 16.6 4.4 4.4"/></svg>`;
    const searchPlaceholder =
      kind === "course"
        ? "搜索本课程笔记与资料…"
        : kind === "skill"
          ? "搜索本技能笔记与案例…"
          : "搜索本项目笔记与资料…";
    const searchInput = searchBox.createEl("input", {
      cls: "zd-console-search-input",
      attr: {
        type: "search",
        placeholder: searchPlaceholder,
        "aria-label": searchPlaceholder,
      },
    });
    const triggerProjectSearch = () => {
      this.openProjectSearch(searchInput);
    };
    searchInput.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter" && !evt.isComposing) {
        evt.preventDefault();
        triggerProjectSearch();
      }
    });

    // 课程主入口：综合复习资料；竞赛主入口：导出项目迁移包
    if (kind === "course") {
      const courseMeta = analyzeCourseProject(
        this.projPath,
        this.recent(Number.MAX_SAFE_INTEGER),
        this.reading?.currentForProject(this.projPath) ?? null,
      );
      if (courseMeta.reviewFile) {
        const reviewBtn = heroActions.createEl("button", {
          cls: "zd-console-hero-cta",
          attr: { type: "button" },
        });
        reviewBtn.appendChild(svg("fileText"));
        reviewBtn.createSpan({ text: courseMeta.reviewFile.name.replace(/\.(?:md|markdown)$/i, "") });
        reviewBtn.createSpan({ cls: "zd-console-hero-cta-arrow", text: "›", attr: { "aria-hidden": "true" } });
        reviewBtn.addEventListener("click", () => void this.openRel(courseMeta.reviewFile!.path));
      }
    } else if (kind === "competition") {
      const exportPkgBtn = heroActions.createEl("button", {
        cls: "zd-console-hero-cta",
        attr: { type: "button" },
      });
      exportPkgBtn.appendChild(svg("package"));
      exportPkgBtn.createSpan({ text: "导出项目迁移包" });
      const current = this.captureExportTarget();
      exportPkgBtn.addEventListener("click", () => {
        if (exportPkgBtn.isConnected && current()) this.openPackageExport(current, exportPkgBtn);
      });
    }

    // 「更多」仅保留主界面没有入口的低频操作（不重复放置版本历史 / 资源目录 / 状态切换 / AI 助手）
    const moreBtn = heroActions.createEl("button", {
      cls: "zd-console-action-btn is-quiet",
      text: "更多 ▾",
      attr: { type: "button", "aria-haspopup": "menu", title: "更多项目操作" },
    });
    moreBtn.setAttribute("aria-expanded", "false");
    moreBtn.addEventListener("click", () => this.showProjectActions(moreBtn));
    void color;
  }

  private editProjectName(titleText: HTMLElement, renameButton: HTMLButtonElement): void {
    if (!this.data || titleText.querySelector("input")) return;
    const previousName = this.data.name;
    const projectPath = this.projPath;
    const projectId = this.data.projectId;
    const epoch = this.fileEpoch;
    const isCurrent = () => epoch === this.fileEpoch && projectPath === this.projPath;
    titleText.empty();
    titleText.addClass("is-editing");
    renameButton.disabled = true;
    const input = titleText.createEl("input", {
      cls: "zc-hero-title-input",
      attr: {
        type: "text",
        value: previousName,
        "aria-label": "项目名称",
      },
    });
    input.value = previousName;
    const syncInputWidth = () => {
      const units = Array.from(input.value || previousName).reduce(
        (total, character) => total + (/[^\x00-\xff]/.test(character) ? 2 : 1),
        0,
      );
      input.style.setProperty("--zc-title-input-units", String(Math.min(40, Math.max(8, units))));
    };
    syncInputWidth();
    input.addEventListener("input", syncInputWidth);
    input.focus();
    input.select();

    let finished = false;
    const cancel = () => {
      if (finished) return;
      finished = true;
      this.render();
    };
    const save = async () => {
      if (finished) return;
      const nextName = input.value.trim();
      if (!nextName) {
        new Notice("请填写项目显示名称");
        input.focus();
        return;
      }
      if (nextName === previousName) {
        cancel();
        return;
      }

      finished = true;
      input.disabled = true;
      let saved: boolean;
      try {
        if (!isCurrent()) throw new Error("项目已切换或移动，请重新打开项目后再修改名称");
        saved = await this.services.projectData.mutateProjectConsoleData(projectPath, latest => {
          if ((latest.projectId ?? null) !== (projectId ?? null) || latest.name !== previousName) return false;
          latest.name = nextName;
          latest.updatedAt = new Date().toISOString();
        });
      } catch (error) {
        finished = false;
        input.disabled = false;
        console.error("[ProjectConsoleView] 项目名称保存失败", error);
        new Notice(`名称未保存：${String(error)}`);
        input.focus();
        return;
      }
      if (!saved) {
        finished = false;
        input.disabled = false;
        new Notice("名称未保存，项目可能已变化；请刷新后重试，输入仍保留");
        input.focus();
        return;
      }
      new Notice(`显示名称已更新为 ${nextName}`);
      if (!isCurrent()) {
        new Notice("名称已保存，但项目位置已变化；请重新打开项目核对");
        return;
      }
      try {
        await this.loadProjectData();
        if (isCurrent()) this.render();
      } catch (error) {
        console.error("[ProjectConsoleView] 名称已保存，刷新失败", error);
        new Notice("显示名称已保存，请重新打开项目刷新页面");
      }
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void save();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    });
    input.addEventListener("blur", () => void save());
  }

  private renderProjectStatusButton(container: HTMLElement): void {
    const status = getProjectStatusOption(this.data?.status);
    const button = container.createEl("button", {
      cls: "zd-project-status-tag is-interactive",
      attr: {
        type: "button",
        "data-status": status.value,
        "aria-haspopup": "menu",
        "aria-label": `项目状态：${status.label}，点击更改`,
      },
    });
    button.createSpan({ cls: "zd-project-status-dot", attr: { "aria-hidden": "true" } });
    button.createSpan({ cls: "zd-project-status-label", text: status.label });
    button.createSpan({ cls: "zd-project-status-chevron", text: "⌄", attr: { "aria-hidden": "true" } });
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.showProjectStatusMenu(button);
    });
  }

  private showProjectStatusMenu(anchor: HTMLElement): void {
    const currentStatus = normalizeProjectStatus(this.data?.status);
    const statusBeforePause = normalizeStatusBeforePause(this.data?.statusBeforePause);
    const menu = new Menu().setParentElement(anchor);

    if (currentStatus === "paused" && statusBeforePause) {
      const resumeOption = getProjectStatusOption(statusBeforePause);
      menu.addItem((item) => item
        .setTitle(`恢复为${resumeOption.label}`)
        .setIcon("rotate-ccw")
        .onClick(() => void this.updateProjectStatus(statusBeforePause)));
      menu.addSeparator();
    }

    for (const option of PROJECT_STATUS_OPTIONS) {
      menu.addItem((item) => item
        .setTitle(option.label)
        .setIcon(option.icon)
        .setChecked(option.value === currentStatus)
        .onClick(() => void this.updateProjectStatus(option.value)));
    }

    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
  }

  private async updateProjectStatus(nextStatus: ProjectStatus): Promise<void> {
    if (!this.data) return;
    const previousStatus = normalizeProjectStatus(this.data.status);
    if (previousStatus === nextStatus) return;
    const projectPath = this.projPath;
    const projectId = this.data.projectId ?? null;
    const epoch = this.fileEpoch;
    const isCurrent = () => epoch === this.fileEpoch && projectPath === this.projPath;
    if (!isCurrent()) return;

    let saved: boolean;
    try {
      saved = await this.services.projectData.mutateProjectConsoleData(projectPath, latest => {
        if ((latest.projectId ?? null) !== projectId) return false;
        changeProjectStage(latest, nextStatus, previousStatus);
      });
    } catch (error) {
      console.error("[ProjectConsoleView] 项目状态保存失败", error);
      new Notice(`项目状态保存失败：${String(error)}`);
      return;
    }
    if (!saved) {
      new Notice("项目阶段保存失败或已被其他窗口更改，请刷新后重试");
      try {
        if (isCurrent()) {
          await this.loadProjectData();
          if (isCurrent()) this.render();
        }
      } catch (error) {
        console.error("[ProjectConsoleView] 项目状态冲突后刷新失败", error);
        new Notice("项目状态未确认，页面刷新失败，请重新打开项目");
      }
      return;
    }

    new Notice(`项目状态已改为${getProjectStatusOption(nextStatus).label}`);
    if (!isCurrent()) {
      new Notice("项目状态已保存，但项目位置已变化；请重新打开项目核对");
      return;
    }
    try {
      await this.loadProjectData();
      if (isCurrent()) this.render();
    } catch (error) {
      console.error("[ProjectConsoleView] 项目状态已保存，刷新失败", error);
      new Notice("项目状态已保存，页面刷新失败，请重新打开项目；无需重复点击");
    }
  }

  private captureExportTarget(): () => boolean {
    const file = this.file;
    const path = file?.path;
    const projectPath = this.projPath;
    const projectId = this.data?.projectId;
    const epoch = this.fileEpoch;
    return () => !!file && this.file === file && this.fileEpoch === epoch && file.path === path &&
      this.projPath === projectPath && !!this.data && this.data.projectId === projectId &&
      this.app.vault.getAbstractFileByPath(file.path) === file;
  }

  private showProjectActions(anchor: HTMLButtonElement): void {
    if (!this.file || !this.data || anchor.getAttribute("aria-expanded") === "true") return;
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const archived = this.data.archived;
    const isCurrent = this.captureExportTarget();

    const menu = new Menu().setUseNativeMenu(false).setParentElement(anchor);
    let consumed = false;
    const add = (title: string, icon: string, run: () => void) => {
      menu.addItem(item => item.setTitle(title).setIcon(icon).onClick(() => {
        if (consumed) return;
        consumed = true;
        if (!isCurrent() || !anchor.isConnected || !anchor.getClientRects().length || this.data?.archived !== archived) {
          new Notice("项目已变化，请重新打开菜单");
          return;
        }
        run();
      }));
    };
    add("项目属性", "sliders-horizontal", () => this.openProjectDetails(anchor));
    menu.addSeparator();
    add("导出 Markdown 报告", "file-text", () => void this.exportProject("markdown", isCurrent));
    add("导出 JSON 数据", "file-json", () => void this.exportProject("json", isCurrent));
    add("导出 CSV 表格", "table", () => void this.exportProject("csv", isCurrent));
    menu.addSeparator();
    add("导出项目迁移包…", "package", () => this.openPackageExport(isCurrent, anchor));
    if (archived) {
      menu.addSeparator();
      add("取消归档", "archive-restore", async () => {
        const result = await unarchiveProject(this.app, this.services, projectPath, this.projectGitService);
        new Notice(result.message);
        if (result.ok && result.targetPath && epoch === this.fileEpoch) {
          this.queueProjectPathChange(projectPath, result.targetPath);
        }
      });
    } else if (computeArchiveTargetPath(projectPath)) {
      menu.addSeparator();
      add("归档项目", "archive", () => this.openProjectTransfer("archive", isCurrent, anchor));
    }
    menu.onHide(() => {
      anchor.setAttribute("aria-expanded", "false");
      if (!consumed && anchor.ownerDocument.activeElement === anchor.ownerDocument.body) anchor.focus({ preventScroll: true });
      // Obsidian can hide the menu before dispatching the selected action.
      queueMicrotask(() => { consumed = true; });
    });
    anchor.setAttribute("aria-expanded", "true");
    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom }, anchor.ownerDocument);
  }

  private openPackageExport(isCurrent: () => boolean, trigger: HTMLButtonElement): void {
    this.openProjectTransfer("package", isCurrent, trigger);
  }

  private openProjectTransfer(kind: "package" | "archive", isCurrent: () => boolean, trigger: HTMLButtonElement): void {
    if (!isCurrent() || !this.file || !this.data || this.accessBlockedReason) return;
    const projectPath = this.projPath;
    const homePath = this.file.path;
    const projectId = this.data.projectId ?? null;
    const archived = !!this.data.archived;
    const projectName = this.data.name || projectPath.split("/").pop() || "项目";
    const archive = kind === "archive";
    const target = archive ? computeArchiveTargetPath(projectPath) : "ZENdian_项目包";
    if (!target || (archive && archived)) return;
    const title = archive ? "归档项目" : "导出项目迁移包";
    const key = JSON.stringify([kind, projectPath, projectId]);
    const valid = () => isCurrent() && !this.accessBlockedReason && !!this.data?.archived === archived;
    if (this.pendingTransfers.has(key)) return;
    void this.projectPanels.open(this.app, {
      key, title, trigger, newWindow: this.shouldOpenPanelsInNewWindow(),
      size: { width: 468, height: archive ? 308 : 332 },
      render: (root, close) => {
        if (!valid()) { close(); return; }
        const { panel, main, actions } = createContentPanel(root, {
          title, subtitle: projectName, icon: archive ? "archive" : "package", actions: true,
        });
        panel.addClasses(["zd-project-tool", "zd-transfer"]);
        const paths = main.createEl("dl");
        paths.createEl("dt", { text: "项目目录" });
        paths.createEl("dd", { text: projectPath });
        paths.createEl("dt", { text: archive ? "移动至" : "保存至" });
        paths.createEl("dd", { text: target });
        let history: HTMLInputElement | undefined;
        if (archive) {
          main.createEl("p", { text: "归档后项目标为已完成并冻结编辑，暂停 Git 自动暂存与提交。检查点历史保留，可从「更多」取消归档。" });
        } else {
          main.createEl("p", { text: "打包项目目录内的库文件及项目身份，不包含项目外的链接文件和本机绑定目录。" });
          const label = main.createEl("label");
          history = label.createEl("input", { attr: { type: "checkbox" } });
          history.checked = true;
          label.createSpan({ text: "包含现有快照历史" });
        }
        const error = main.createDiv({ attr: { role: "alert" } });
        const cancel = actions!.createEl("button", { text: "取消", attr: { type: "button" } });
        const submit = actions!.createEl("button", {
          text: archive ? "确认归档" : "导出迁移包", cls: archive ? "mod-warning" : "mod-cta", attr: { type: "button" },
        });
        cancel.onclick = close;
        const requireCurrent = () => {
          if (!valid() || !root.isConnected) throw Error("项目已变化或窗口已关闭，请重新打开");
        };
        submit.onclick = async () => {
          if (submit.disabled || this.pendingTransfers.has(key)) return;
          this.pendingTransfers.add(key);
          error.empty();
          submit.disabled = cancel.disabled = true;
          if (history) history.disabled = true;
          try {
            requireCurrent();
            const { projects } = await new ProjectRegistry(this.app).discover();
            requireCurrent();
            const entry = projects.find(p => p.homePath === homePath && p.folderPath === projectPath);
            if (!entry || entry.projectId !== projectId || !!entry.data.archived !== archived ||
                entry.state !== (projectId ? "ready" : "legacy")) throw Error("项目身份或位置已变化，请刷新项目");
            if (archive) {
              const result = await archiveProject(this.app, this.services, projectPath, projectId, valid);
              if (!result.ok) throw Error(result.message);
              new Notice(result.message);
              if (result.targetPath && projectPath === this.projPath) this.queueProjectPathChange(projectPath, result.targetPath);
            } else {
              if (!projectId) throw Error("请先为项目建立身份");
              const { ProjectPackageService } = await import("./services/ProjectPackageService");
              requireCurrent();
              const zip = await new ProjectPackageService(this.app, this.services.snapshots)
                .export(projectPath, !!history?.checked, projectId);
              requireCurrent();
              if (!this.app.vault.getAbstractFileByPath(target)) await this.app.vault.createFolder(target);
              const path = `${target}/${projectFileStem(projectName)}_${Date.now()}.zip`;
              requireCurrent();
              await this.app.vault.createBinary(path, zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer);
              new Notice(`项目包已保存：${path}`);
            }
            if (root.isConnected) close();
          } catch (cause) {
            if (root.isConnected) {
              error.setText(cause instanceof Error ? cause.message : String(cause));
              error.scrollIntoView({ block: "nearest" });
            }
          } finally {
            this.pendingTransfers.delete(key);
            submit.disabled = cancel.disabled = false;
            if (history) history.disabled = false;
          }
        };
        this.focusProjectControl(history ?? cancel);
        return () => submit.disabled;
      },
    });
  }

  private async exportProject(format: "markdown" | "json" | "csv", isCurrent: () => boolean) {
    const projectPath = this.projPath;
    const name = projectFileStem(this.data?.name || "项目");
    const systemDirectory = getProjectSystemDirectory(this.app, projectPath);
    try {
      const { ExportService } = await import("./services/ExportService");
      const exportService = new ExportService(this.app, this.services);
      const timestamp = formatDate(new Date());
      const fileName = `${name}_报告_${timestamp}`;
      const extension = format === "markdown" ? "md" : format;
      const outputPath = `${systemDirectory}/${fileName}.${extension}`;
      await exportService.exportToFile(projectPath, outputPath, {
        format,
        includeStats: true,
        includeTimeline: true,
        includeTasks: true,
        includeDeliverables: true,
      }, isCurrent);
    } catch (error) {
      console.error("[ProjectConsoleView] 导出失败:", error);
      new Notice("导出失败，请查看控制台日志");
    }
  }

  private editDescription(container: HTMLElement) {
    if (!this.data || container.querySelector("textarea")) return;
    const projectPath = this.projPath;
    const projectId = this.data.projectId;
    const previous = this.data.description || "";
    const epoch = this.fileEpoch;
    container.empty();
    container.classList.add("is-editing");
    const input = container.createEl("textarea", {
      cls: "zc-hero-desc-input",
      attr: { placeholder: "输入项目简介，支持 Markdown 和换行", rows: "4", "aria-label": "项目简介，Ctrl+Enter 保存，Escape 取消" },
    });
    const actions = container.createDiv({ cls: "zc-hero-desc-actions" });
    const cancelButton = actions.createEl("button", {
      cls: "zc-hero-desc-cancel",
      text: "取消",
      attr: { type: "button", "aria-label": "取消项目简介编辑" },
    });
    const saveButton = actions.createEl("button", {
      cls: "zc-hero-desc-save",
      text: "保存简介",
      attr: { type: "button", "aria-label": "保存项目简介" },
    });
    input.value = previous;
    input.focus();
    input.select();
    let saving = false, finished = false;
    const isCurrent = () => epoch === this.fileEpoch && projectPath === this.projPath;
    const setSaving = (value: boolean) => {
      input.disabled = value;
      cancelButton.disabled = value;
      saveButton.disabled = value;
      saveButton.textContent = value ? "保存中…" : "保存简介";
    };
    const cancel = () => {
      if (saving || finished) return;
      finished = true;
      this.render();
    };
    const save = async () => {
      if (saving || finished) return;
      if (!isCurrent()) { new Notice("项目已切换或移动，简介未保存"); return; }
      const description = input.value.trim();
      if (description === previous) { finished = true; this.render(); return; }
      saving = true;
      setSaving(true);
      let saved: boolean;
      try {
        saved = await this.services.projectData.mutateProjectConsoleData(projectPath, latest => {
          if (latest.projectId !== projectId || (latest.description || "") !== previous) return false;
          latest.description = description;
          latest.updatedAt = new Date().toISOString();
        });
      } catch (error) {
        saving = false;
        setSaving(false);
        new Notice(`简介保存失败：${String(error)}`);
        input.focus();
        return;
      }
      if (!saved) {
        saving = false;
        setSaving(false);
        new Notice("简介未保存，项目或简介可能已变化；输入仍保留，请核对后重试");
        input.focus();
        return;
      }
      finished = true;
      try {
        if (!isCurrent()) return;
        await this.loadProjectData();
        if (isCurrent()) this.render();
      } catch (error) {
        console.error("[ProjectConsoleView] 简介已保存，刷新失败", error);
        new Notice("简介已保存，页面刷新失败，请重新打开项目");
      }
    };
    input.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void save();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    });
    cancelButton.addEventListener("click", cancel);
    saveButton.addEventListener("click", () => void save());
  }

  /** 全宽横向导航栏与内容工作区（取代旧 dashboard 窄侧栏） */
  private tabsArea(p: HTMLElement) {
    const d = this.data!;
    const kind = detectProjectCategoryKind(d.type);
    const pendingCount = d.tasks.filter((t) => !t.completed).length;
    const deliverableCount = d.deliverables.length;
    const fileCount = this.projectStats?.totalFiles ?? 0;

    const section = p.createDiv({ cls: "zd-console-section" });
    const navBar = section.createEl("nav", {
      cls: "zd-console-nav",
      attr: { "aria-label": "项目视图" },
    });

    const tabBar = navBar.createDiv({
      cls: "zd-console-tabs",
      attr: { role: "tablist", "aria-label": "项目标签页" },
    });
    if ((kind === "course" || kind === "skill" || kind === "life" || kind === "generic") && this.tab === "deliverables") {
      this.tab = "overview";
    }
    const defs: Array<[typeof this.tab, string, number | undefined]> = kind === "course"
      ? [
          ["overview", "概览", undefined],
          ["recent", "资源", fileCount || undefined],
          ["tasks", "作业", pendingCount || undefined],
          ["versions", "版本", undefined],
        ]
      : kind === "research"
        ? [
            ["overview", "概览", undefined],
            ["recent", "资料", fileCount || undefined],
            ["tasks", "任务", pendingCount || undefined],
            ["deliverables", "交付", deliverableCount || undefined],
            ["versions", "版本", undefined],
          ]
        : kind === "competition"
          ? [
              ["overview", "概览", undefined],
              ["recent", "资料", fileCount || undefined],
              ["tasks", "任务", pendingCount || undefined],
              ["deliverables", "交付", deliverableCount || undefined],
              ["versions", "版本", undefined],
            ]
          : kind === "skill"
            ? [
                ["overview", "概览", undefined],
                ["recent", "资料", fileCount || undefined],
                ["tasks", "练习", pendingCount || undefined],
                ["versions", "版本", undefined],
              ]
            : kind === "life"
              ? [
                  ["overview", "概览", undefined],
                  ["recent", "资料", fileCount || undefined],
                  ["tasks", "待办", pendingCount || undefined],
                  ["versions", "版本", undefined],
                ]
              : [
                  ["overview", "概览", undefined],
                  ["recent", "资料", fileCount || undefined],
                  ["tasks", "任务", pendingCount || undefined],
                  ["versions", "版本", undefined],
                ];
    for (const [key, label, badge] of defs) {
      const btn = tabBar.createEl("button", {
        cls: `zd-console-tab${this.tab === key ? " is-active" : ""}`,
        attr: {
          type: "button",
          role: "tab",
          "aria-selected": String(this.tab === key),
        },
      });
      btn.createSpan({ cls: "zd-console-tab-label", text: label });
      if (typeof badge === "number" && badge > 0) {
        btn.createSpan({ cls: "zd-console-tab-count", text: String(badge) });
      }
      btn.addEventListener("click", () => {
        if (this.tab === key) return;
        this.versionFocus = undefined;
        this.tab = key;
        this.disposeHeatmap();
        tabBar.querySelectorAll<HTMLElement>(".zd-console-tab").forEach((e) => {
          e.removeClass("is-active");
          e.setAttribute("aria-selected", "false");
        });
        btn.addClass("is-active");
        btn.setAttribute("aria-selected", "true");
        const navExtra = navBar.querySelector<HTMLElement>(".zd-console-nav-extra");
        if (navExtra) {
          navExtra.empty();
          this.renderNavExtraAction(navExtra, kind);
        }
        const body = section.querySelector<HTMLElement>(".zd-console-body");
        if (body) {
          body.empty();
          this.tabBody(body);
        }
      });
    }

    const navExtra = navBar.createDiv({ cls: "zd-console-nav-extra" });
    this.renderNavExtraAction(navExtra, kind);

    const body = section.createDiv({ cls: "zd-console-body" });
    this.tabBody(body);
  }

  private renderNavExtraAction(_container: HTMLElement, _kind: ProjectCategoryKind): void {
    // 各类项目主入口已统一前置到页眉搜索栏旁，不再在 Tab 栏右侧重复放置
  }

  private createPanelShell(
    container: HTMLElement,
    options: { eyebrow: string; title: string; meta?: string; className?: string },
  ): { heading: HTMLElement; meta: HTMLElement | null; body: HTMLElement } {
    const heading = container.createDiv({
      cls: `zc-content-heading${options.className ? ` ${options.className}` : ""}`,
    });
    const headingText = heading.createDiv({ cls: "zc-content-heading-copy" });
    headingText.createDiv({ cls: "zc-content-eyebrow", text: options.eyebrow });
    const titleRow = headingText.createDiv({ cls: "zc-content-title-row" });
    const title = titleRow.createEl("h2", { cls: "zc-content-title" });
    const icons: Record<string, keyof typeof SVG> = { "任务": "checkSquare", "任务与交付物": "checkSquare", "交付物": "package", "项目活动": "clock", "版本历史": "fileStack", "项目文件": "folder", "数据": "target" };
    const icon = icons[options.title];
    if (icon) {
      const iconEl = svg(icon);
      iconEl.setAttribute("aria-hidden", "true");
      title.appendChild(iconEl);
    }
    title.createSpan({ text: options.title });
    const meta = options.meta
      ? titleRow.createSpan({ cls: "zc-content-count", text: options.meta })
      : null;
    const body = container.createDiv({ cls: "zc-scroll" });
    return { heading, meta, body };
  }

  private tabBody(c: HTMLElement) {
    if (this.tab === "overview") this.overview(c);
    else if (this.tab === "tasks") this.tasks(c);
    else if (this.tab === "deliverables") this.deliverables(c);
    else if (this.tab === "versions") void this.versions(c);
    else this.files(c);
  }

  /** 五类项目专属概览主页（稿 02–06）+ 统计收进概览 */
  private overview(c: HTMLElement): void {
    const d = this.data!;
    const kind = detectProjectCategoryKind(d.type);
    const recentFiles = this.recent(Number.MAX_SAFE_INTEGER);
    const statusOpt = getProjectStatusOption(normalizeProjectStatus(d.status));
    const externalFolders = this.externalFolderService.getBindings(d.projectId, this.projPath);
    const model = this.buildRichOverviewModel(d, kind, statusOpt.label, recentFiles, externalFolders);

    const path = this.projPath;
    const epoch = this.fileEpoch;
    const current = () => epoch === this.fileEpoch && path === this.projPath && this.data?.projectId === d.projectId;
    const homeVersion = this.loadedHomeVersion;
    if (Platform?.isDesktopApp && !Platform.isMobile && !d.archived && d.projectId && homeVersion===this.file?.stat.mtime) {
      model.nextAction = undefined;
      model.renderBrief = el => {
        const bridge=this.settingsManager.getSettings().aiBridge;
        const fresh=()=>current() && el.isConnected && el.getClientRects().length>0 &&
          this.data===d && !d.archived && this.file?.stat.mtime===homeVersion;
        renderSnapshot(el, {
          app:this.app,data:d,path,tasks:this.timelineTasks,kind,status:statusOpt.label,
          files:recentFiles.map(f=>f.path),version:homeVersion,
          ask: this.askProject && homeVersion && bridge?.allowReadProject && bridge.scope!=="current-project"
            ? ()=>this.askProject!(d.projectId!,path,homeVersion,()=>fresh() &&
              this.app.workspace.getActiveViewOfType(ProjectConsoleView)===this)
            : undefined,
          complete:async t=>{if(fresh()) await this.toggleTaskFromOverview(t);},
          edit:t=>{ if (fresh()) this.openTaskDrawerFromOverview(t); },
          question:q=>{ if (fresh()) this.openOverviewEditor({ kind: "question", id: q.id }); },
          stages:()=>{ if (fresh()) this.openOverviewEditor({ kind: "stages", skill: kind === "skill" }); },
          open:p=>{ if (fresh()) void this.openRel(p); },
          add:()=>{ if (fresh()) void this.openAddTaskModal(); },
        });
        const ai=this.settingsManager.getSettings().aiBridge;
        if (!ai?.legacyBriefEnabled) return;
        // The preview exports a snapshot, so bind it to the exact home file and project ID.
        const sameProject = this.captureExportTarget();
        const scope = ai.scope;
        const briefModel = ai.briefModel;
        renderAssistantBrief(el, {
          panels: this.projectPanels, newWindow: () => this.shouldOpenPanelsInNewWindow(),
          model:ai?.briefModel, reminder:ai?.reviewReminder, homeVersion,
          app: this.app, path, data: d, tasks: this.timelineTasks, files: recentFiles.map(f => f.path),
          authorized: preview => {
            const settings = this.settingsManager.getSettings().aiBridge;
            if (!fresh() || !sameProject() || !settings?.legacyBriefEnabled ||
                settings.scope !== scope || settings.briefModel !== briefModel ||
                !settings.allowReadProject || !settings.allowReadNotes) return false;
            if (scope !== "current-project") return scope === "readonly" || scope === "all-projects";
            // Only this project's own preview can stand in for its active source leaf.
            return this.app.workspace.getActiveViewOfType(ProjectConsoleView) === this ||
              (!!preview && preview.ownerDocument !== el.ownerDocument &&
                this.app.workspace.activeLeaf?.view.containerEl.contains(preview) === true);
          },
          open: file => { if (current()) void this.openRel(file); },
          refresh: () => { if (current()) this.render(); },
          schedule: brief => {
            if (!current() || this.data?.archived) return;
            this.taskPanels.open(this.app, this.shouldOpenPanelsInNewWindow(), {
              mode: "create", projects: [{ key: path, name: d.name, projectId: d.projectId }],
              suggestion: { title: brief.next, startDate: brief.suggestedDate && brief.suggestedDate >= formatDate(new Date()) ? brief.suggestedDate : undefined,
                notes: brief.reason + "\n[[" + brief.source + "]]" },
              taskSyncService: this.taskSyncService,
              onSaved: async () => {
                this.services.clearProjectCache(path);
                if (current()) await this.loadProjectData();
                if (current()) this.render();
              },
            });
          },
        });
      };
    }
    const host = c.createDiv({ cls: "zc-project-overview-host" });
    renderProjectOverviewPanel(host, model);
  }

  private switchToTab(target: typeof this.tab): void {
    if (this.tab === target) return;
    this.tab = target;
    this.render();
  }

  private showAllTasks(): void {
    this.taskListFilter = "all";
    this.taskViewMode = "list";
    this.switchToTab("tasks");
  }

  private async toggleTaskFromOverview(task: Task): Promise<void> {
    const hint = completionHint(task);
    if (hint) {
      new Notice(hint);
      this.openTaskDrawerFromOverview(task);
      return;
    }
    if (this.data?.archived) {
      new Notice("项目已归档冻结，请先取消归档");
      return;
    }
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    try {
      const ok = await this.taskSyncService.toggleTask(
        projectPath,
        task.line,
        task.raw,
        task.completed,
        task.projectId,
      );
      if (!ok) {
        new Notice("任务状态未确认，可能已被外部修改，请刷新后重试");
        return;
      }
      this.services.clearProjectCache(projectPath);
      if (epoch === this.fileEpoch && projectPath === this.projPath) {
        await this.loadProjectData();
        if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
      }
    } catch (error) {
      console.error("[ProjectConsoleView] 概览任务切换失败", error);
      new Notice("任务状态保存失败，请重试");
    }
  }

  openRecommendedTask(projectId:string, taskId:string): void {
    const matches=this.timelineTasks.filter(t=>t.id===taskId&&!t.completed);
    if(this.data?.projectId!==projectId||this.data.archived||matches.length!==1)throw Error("任务已变化");
    this.openTaskDrawerFromOverview(matches[0]);
  }

  private openTaskDrawerFromOverview(task: Task): void {
    if (this.data?.archived) {
      new Notice("项目已归档，请先取消归档再编辑任务");
      return;
    }
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "当前项目";
    const epoch = this.fileEpoch;
    this.taskPanels.open(this.app, this.shouldOpenPanelsInNewWindow(), {
      mode: "edit",
      task,
      projects: [{ key: projectPath, name: projectName, projectId: this.data?.projectId ?? null }],
      taskSyncService: this.taskSyncService,
      onSaved: async () => {
        this.services.clearProjectCache(projectPath);
        if (epoch === this.fileEpoch && projectPath === this.projPath) {
          await this.loadProjectData();
          if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
        }
      },
      onOpenFile: (p, rel) => void this.openRel(`${p}/${rel}`),
    });
  }

  private openOverviewEditor(edit: OverviewEdit): void {
    const { projectPath, projectId, current } = this.projectPanelContext();
    const data = this.data;
    if (!data || !current()) return;
    const readonly = !!data.archived;
    if (readonly && !(edit.kind === "question" && edit.id)) return;
    const type = data.type;
    const key = JSON.stringify(["overview", projectPath, projectId, type, edit.kind, edit.kind === "question" ? edit.id : null]);
    if (this.savingOverview.has(key)) return;
    const draft = (!readonly && this.overviewDrafts.get(key)) || overviewDraft(data, edit);
    if (!draft) { new Notice("问题已变动，请刷新项目"); return; }
    const trigger = this.containerEl.ownerDocument.activeElement as HTMLElement ?? this.containerEl;
    const title = readonly ? "查看待验证问题" : draft.title;
    const canWrite = () => current() && this.data?.type === type && !readonly && !this.data.archived;
    void this.projectPanels.open(this.app, {
      key, title, trigger, newWindow: this.shouldOpenPanelsInNewWindow(),
      size: { width: draft.width, height: draft.height },
      render: (root, close) => {
        if (!current() || this.data?.type !== type || !!this.data.archived !== readonly) { close(); return; }
        renderOverviewEditor(root, draft, {
          path: projectPath, readonly, title,
          focus: element => this.focusProjectControl(element),
          changed: () => { if (current()) this.overviewDrafts.set(key, draft); },
          cancel: () => { if (!readonly) this.overviewDrafts.delete(key); close(); },
          git: () => this.projectGitService.getProjectState(projectPath, { limit: 50 }),
          submit: async action => {
            if (this.savingOverview.has(key)) return "";
            if (!canWrite()) return "项目已变化或归档，未保存";
            this.savingOverview.add(key);
            try {
              if (action === "delete" && !await confirmAction(this.app, {
                title: "删除待验证问题", message: "确定删除这个问题及其阶段结论？", confirmText: "删除", warning: true,
              })) return "";
              if (!root.isConnected || !canWrite()) return "项目已变化，未保存";
              const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, latest =>
                canWrite() && applyOverviewDraft(latest, projectId, type, draft, action));
              if (!saved) return "未保存，请检查项目或字段是否已变动。输入已保留。";
            } catch {
              return "保存失败，输入已保留，请重试。";
            } finally {
              this.savingOverview.delete(key);
            }
            this.overviewDrafts.delete(key);
            if (root.isConnected) {
              this.overviewReturn = { trigger, edit };
              close();
            }
            this.services.clearProjectCache(projectPath);
            if (current()) {
              try {
                await this.loadProjectData();
                if (current()) this.render();
              } catch { new Notice("已保存，请刷新项目查看"); }
            }
            return "";
          },
        });
      },
    });
  }

  private buildOverviewPlanGantt(
    title: string,
    tasks: readonly Task[],
    milestones: NonNullable<ProjectConsoleData["timeline"]>["milestones"],
  ): OverviewPlanGantt | undefined {
    if (!tasks.length && !milestones.length) return undefined;
    return {
      title,
      onOpenAll: () => {
        this.taskViewMode = "gantt";
        this.switchToTab("tasks");
      },
      mount: (host) => {
        const draw = () => renderProjectTimelineView(host, {
          timeline: projectFullProjectTimeline({
            tasks, milestones, now: new Date(), zoom: this.taskTimelineZoom,
            offsetPeriods: this.taskTimelineOffset, includeCompleted: true,
            onOpenTask: task => this.openTaskDrawerFromOverview(task),
          }),
          singleProject: true,
          compactHeader: true,
          onZoom: zoom => { this.taskTimelineZoom = zoom; this.taskTimelineOffset = 0; draw(); },
          onShift: delta => { this.taskTimelineOffset += delta; draw(); },
          onToday: () => { this.taskTimelineOffset = 0; draw(); },
          onOpenUnscheduled: () => {
            this.taskListFilter = "unscheduled";
            this.taskViewMode = "list";
            this.switchToTab("tasks");
          },
        });
        draw();
      },
    };
  }

  private buildRichOverviewModel(
    d: ProjectConsoleData,
    kind: ProjectCategoryKind,
    statusLabel: string,
    recentFiles: ProjectRecentFile[],
    externalFolders: ResolvedExternalFolder[],
  ): ProjectOverviewPanelModel {
    const { current } = this.projectPanelContext();
    const editOverview = (edit: OverviewEdit) => {
      if (current() && this.data?.type === d.type && this.data.projectId === d.projectId) this.openOverviewEditor(edit);
    };
    const milestones = d.timeline?.milestones ?? [];
    const tasks = this.timelineTasks;
    const todayIso = formatDate(new Date());
    const memoText = d.overview?.markdown?.trim() || "";
    const prefix = this.projPath.endsWith("/") ? this.projPath : `${this.projPath}/`;
    const relOf = (path: string) => path.startsWith(prefix) ? path.slice(prefix.length) : path;
    const stripExt = (name: string) => name.replace(/\.md$/i, "");

    const externalResources: OverviewResourceItem[] = externalFolders.map((ext) => ({
      title: ext.label,
      subtitle: ext.statusLabel,
      external: true,
      disconnected: ext.status === "disconnected",
      icon: "folder",
      onOpen: () => {
        if (ext.status === "disconnected") {
          new Notice(`外部目录「${ext.label}」未连接，请检查磁盘或点击「管理外部目录」重新定位`);
          this.openExternalFolders();
          return;
        }
        if (!this.externalFolderService.openBinding(ext.localPath)) {
          new Notice(`本机路径：${ext.localPath}`);
        }
      },
    }));

    const pickIcon = (path: string): OverviewResourceItem["icon"] => {
      if (/脚本|script|\.py$|\.js$|\.ts$|\.r$|\.ipynb$/i.test(path)) return "script";
      if (/数据|data|\.csv$|\.xlsx$|\.nc$|\.h5$/i.test(path)) return "data";
      if (/教材|book|讲义/i.test(path)) return "book";
      if (/课件|ppt|slide|\.pptx$/i.test(path)) return "slides";
      if (/习题|作业|exercise|homework/i.test(path)) return "exercise";
      if (/规范|标准|spec|手册/i.test(path)) return "spec";
      if (/交付|release|\.zip$/i.test(path)) return "package";
      return "doc";
    };

    const taskRow = (task: Task): OverviewRichRow => {
      const overdue = Boolean(task.due && !task.completed && task.due < todayIso);
      return {
        id: task.id || task.raw,
        title: task.text,
        checked: task.completed, flow: task,
        meta: task.due ? (overdue ? `逾期 ${task.due.slice(5)}` : `${task.due.slice(5)}`) : undefined,
        statusLabel: overdue ? "逾期" : task.priority === "urgent" ? "紧急" : task.priority === "high" ? "高" : undefined,
        tone: task.completed ? "done" : overdue ? "urgent" : task.priority === "urgent" ? "urgent" : task.priority === "high" ? "warn" : "default",
        onToggle: () => void this.toggleTaskFromOverview(task),
        onOpen: () => this.openTaskDrawerFromOverview(task),
      };
    };

    const desktop = Platform?.isDesktopApp && !Platform.isMobile;
    const sortedPending = tasks.filter((t) => !t.completed).slice().sort((a, b) => {
      const pr: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, "": 4 };
      const pa = pr[a.priority || "medium"];
      const pb = pr[b.priority || "medium"];
      if (pa !== pb) return pa - pb;
      if (a.due && b.due) return a.due.localeCompare(b.due);
      if (a.due || b.due) return a.due ? -1 : 1;
      return a.text.localeCompare(b.text);
    });
    const completedRecent = tasks.filter((t) => t.completed).slice(0, 3);
    const suggestion = planWeek(tasks,todayIso).suggestions[0];
    const nextTask = suggestion?.task ?? sortedPending.find(canStart) ?? sortedPending[0];
    const nextAction: ProjectOverviewPanelModel["nextAction"] = nextTask
      ? {
          kind: "task",
          title: nextTask.text,
          meta: !canStart(nextTask) ? flowLabel(nextTask) : suggestion && nextTask.chainLimit ? suggestion.reason : nextTask.due
            ? (nextTask.due < todayIso ? `逾期 · 截止 ${nextTask.due.slice(5)}` : `截止 ${nextTask.due.slice(5)}`)
            : "未排期任务",
          buttonLabel: "打开任务",
          onOpen: () => this.openTaskDrawerFromOverview(nextTask),
        }
      : recentFiles[0]
        ? {
            kind: "file",
            title: stripExt(recentFiles[0].name),
            meta: "暂无待办 · 从最近资料继续",
            buttonLabel: "打开资料",
            onOpen: () => void this.openRel(recentFiles[0].path),
          }
        : {
            kind: "empty",
            title: "项目还没有下一步行动",
            meta: "添加任务或打开项目资料，工作台会在这里接着你",
            buttonLabel: "添加任务",
            onOpen: () => void this.openAddTaskModal(),
          };

    const stagesDone = milestones.filter((m) => m.completed).length;
    const stages = milestones.length > 0 && kind !== "life"
      ? milestones.map((m) => ({
          label: m.name,
          state: m.completed ? ("done" as const) : m.progress > 0 ? ("current" as const) : ("todo" as const),
          hint: m.date ? m.date.slice(5) : undefined,
        }))
      : undefined;
    const stageSummary = stages ? `阶段完成 ${stagesDone}/${stages.length}（与任务完成率分开）` : undefined;

    const mainCards: OverviewMainCard[] = [];
    const sideCards: OverviewSideCard[] = [];
    let planGantt: OverviewPlanGantt | undefined;
    let resources: OverviewResourceItem[] = [];
    let resourcesTitle: string | undefined;
    let researchStagesModel: ProjectOverviewPanelModel["stages"] | undefined;
    let researchStageAction: ProjectOverviewPanelModel["stageAction"] | undefined;
    let researchStageEmpty: ProjectOverviewPanelModel["stageEmpty"] | undefined;
    let researchStageSummary: string | undefined;
    let skillStageModel: ProjectOverviewPanelModel["stages"] | undefined;
    let skillStageAction: ProjectOverviewPanelModel["stageAction"] | undefined;
    let skillStageEmpty: ProjectOverviewPanelModel["stageEmpty"] | undefined;
    let skillStageSummary: string | undefined;

    if (kind === "research") {
      // 稿 02：科研 — 技术路线（独立阶段）、研究计划、数据与脚本、待验证问题（独立模型）、最近实验记录（真实目录）、研究备忘（轻量编辑）
      const rawStages = d.researchStages;
      if (rawStages && rawStages.length > 0) {
        const doneN = rawStages.filter((s) => s.state === "done").length;
        researchStageSummary = `${doneN}/${rawStages.length}`;
        researchStagesModel = rawStages.map((s) => ({
          label: s.label,
          state: s.state,
          hint: s.hint ?? s.shortHash,
          title: s.commitHash
            ? `点击在「版本」中查看提交「${s.label}」（${s.shortHash || s.commitHash.slice(0, 7)}）`
            : `点击切换「${s.label}」状态`,
          onClick: s.commitHash
            ? () => {
                this.selectedGitCommit = s.commitHash!;
                this.selectedGitFile = null;
                this.switchToTab("versions");
              }
            : this.data?.archived
              ? undefined
              : () => void this.cycleResearchStageState(s.id),
        }));
      } else if (stages && stages.length > 0) {
        researchStageSummary = stageSummary;
        researchStagesModel = stages;
      } else {
        researchStageEmpty = {
          text: "尚未定义研究阶段",
          buttonLabel: this.data?.archived ? undefined : "+ 定义研究阶段",
          onAction: this.data?.archived ? undefined : () => editOverview({ kind: "stages", skill: false }),
        };
      }
      if (!this.data?.archived) {
        researchStageAction = {
          label: "编辑路线",
          onClick: () => editOverview({ kind: "stages", skill: false }),
        };
      }

      planGantt = this.buildOverviewPlanGantt("研究计划", tasks, milestones);

      // 严格识别明确实验目录；无明确实验目录时诚实显示「最近工作文档」
      const expDirRe = /(?:^|\/)(?:\d+_)?(?:实验记录|实验|日志|exp|logs?)(?:\/|$)/i;
      const expFiles = recentFiles.filter((f) => expDirRe.test(relOf(f.path)));
      const pickedExp = (expFiles.length > 0 ? expFiles : recentFiles).slice(0, 6);

      // 数据与脚本：外部绑定目录优先，过滤断盘说明等纯说明文档以免冒充外部入口
      const dataScriptRe = /(?:^|\/)(?:\d+_)?(?:数据|脚本|代码|data|scripts?|code)(?:\/|$)|\.(?:py|r|m|ipynb|csv|xlsx|nc|h5|parquet)$/i;
      const resFiles = recentFiles
        .filter((f) => dataScriptRe.test(relOf(f.path)) && !/断盘说明|readme/i.test(f.name))
        .slice(0, 6);
      resourcesTitle = "数据与脚本";
      resources = [
        ...externalResources,
        ...resFiles.map((f) => ({
          title: stripExt(f.name),
          subtitle: relOf(f.path).split("/").slice(0, -1).join("/") || relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
      ];

      // 右 1：独立「待验证问题」（不与左侧任务清单重复）
      const questions = d.researchQuestions ?? [];
      const qStatusLabel: Record<string, string> = {
        open: "待验证",
        verifying: "验证中",
        verified: "已验证",
        rejected: "已排除",
      };
      sideCards.push({
        id: "research-questions",
        title: "待验证问题",
        meta: questions.length > 0 ? `${questions.filter((q) => q.status !== "verified" && q.status !== "rejected").length} 待解` : undefined,
        kind: "checklist",
        items: questions.map((q) => ({
          id: q.id,
          title: q.text,
          checked: q.status === "verified",
          statusLabel: qStatusLabel[q.status] || "待验证",
          tone: q.status === "verified" ? "done" : q.status === "verifying" ? "warn" : q.status === "rejected" ? "muted" : "default",
          onToggle: this.data?.archived
            ? undefined
            : () => void this.toggleResearchQuestion(q.id),
          onOpen: () => editOverview({ kind: "question", id: q.id }),
        })),
        emptyText: "暂无待验证问题，记录你的研究假设或疑问",
        primaryButton: this.data?.archived
          ? undefined
          : {
              label: "+ 添加问题",
              onClick: () => editOverview({ kind: "question" }),
            },
      });

      if (pickedExp.length > 0) {
        sideCards.push({
          id: "research-exp",
          title: expFiles.length > 0 ? "最近实验记录" : "最近工作文档",
          kind: "list",
          actionLabel: "资料",
          onAction: () => this.switchToTab("recent"),
          items: pickedExp.map((f) => ({
            title: stripExt(f.name),
            meta: relTime(f.mtime),
            onOpen: () => void this.openRel(f.path),
          })),
        });
      }

      sideCards.push({
        id: "research-memo",
        title: "研究备忘",
        kind: "notes",
        actionLabel: this.data?.archived ? undefined : "编辑",
        onAction: this.data?.archived ? undefined : () => editOverview({ kind: "memo", title: "研究备忘" }),
        text: memoText,
        emptyText: "点击编辑补充参数口径或核对备忘",
      });
    } else if (kind === "course") {
      // 稿 03：课程 — 真实章节自然序、同名目录消歧、真实阅读位置继续阅读、资源分类聚合（题库不刷屏）、作业与考试
      const readingPos = this.reading?.currentForProject(this.projPath) ?? null;
      const course = analyzeCourseProject(
        this.projPath,
        recentFiles,
        readingPos,
      );

      if (course.chapters.length > 0) {
        const navActions = course.chapters.length > 1
          ? [
              {
                label: "‹ 上一章",
                disabled: !course.prevChapter,
                title: course.prevChapter ? `打开：${course.prevChapter.title}` : "已是第一章",
                onClick: () => {
                  if (course.prevChapter) void this.openRel(course.prevChapter.file.path);
                },
              },
              {
                label: "下一章 ›",
                disabled: !course.nextChapter,
                title: course.nextChapter ? `打开：${course.nextChapter.title}` : "已是最后一章",
                onClick: () => {
                  if (course.nextChapter) void this.openRel(course.nextChapter.file.path);
                },
              },
            ]
          : undefined;

        mainCards.push({
          id: "course-chapters",
          title: "课程章节",
          badge: `共 ${course.chapters.length} 篇`,
          searchable: true,
          searchPlaceholder: "搜索章节…",
          actions: navActions,
          rows: course.chapters.map((ch) => {
            const metaParts: string[] = [];
            if (ch.isDuplicate && ch.relDir) metaParts.push(ch.relDir);
            if (ch.isCurrent && ch.readingHeading) {
              metaParts.push(`停留于 ${ch.readingHeading}`);
            } else if (!ch.isCurrent && !ch.isDuplicate) {
              metaParts.push(relTime(ch.file.mtime));
            }
            return {
              id: ch.file.path,
              title: ch.title,
              meta: metaParts.join(" · ") || undefined,
              active: ch.isCurrent,
              actionLabel: ch.isCurrent ? "继续阅读" : undefined,
              onOpen: () => void this.openRel(ch.file.path),
            };
          }),
        });
      }

      resourcesTitle = "课程资源";
      resources = [
        ...course.resources.map((res): OverviewResourceItem => ({
          title: res.title,
          subtitle: res.subtitle,
          icon: res.icon,
          tone: res.tone,
          onOpen: () => {
            if (res.filePath) {
              void this.openRel(res.filePath);
            } else {
              this.switchToTab("recent");
            }
          },
        })),
        ...externalResources,
      ];

      const courseTaskRow = (task: Task): OverviewRichRow => {
        const overdue = Boolean(task.due && !task.completed && task.due < todayIso);
        const cleanTitle = cleanCourseTaskDisplayTitle(task.text, {
          hasOverdueBadge: overdue,
          hasNoDate: !task.due,
        });
        return {
          id: task.id || task.raw,
          title: cleanTitle,
          checked: task.completed, flow: task,
          meta: task.due ? task.due.slice(5) : undefined,
          statusLabel: overdue ? "逾期" : task.priority === "urgent" ? "紧急" : task.priority === "high" ? "高" : undefined,
          tone: task.completed ? "done" : overdue ? "urgent" : task.priority === "urgent" ? "urgent" : task.priority === "high" ? "warn" : "default",
          onToggle: () => void this.toggleTaskFromOverview(task),
          onOpen: () => this.openTaskDrawerFromOverview(task),
        };
      };

      sideCards.push({
        id: "course-homework",
        title: "作业安排",
        kind: "checklist",
        actionLabel: "计划",
        onAction: () => this.showAllTasks(),
        items: [...(desktop ? sortedPending : sortedPending.slice(0, 5)), ...completedRecent.slice(0, 2)].map(courseTaskRow),
        emptyText: "暂无作业任务",
        primaryButton: this.data?.archived
          ? undefined
          : {
              label: "+ 添加作业",
              onClick: () => void this.openAddTaskModal(),
            },
      });

      const examDate = d.metadata?.deadline?.trim();
      let examText: string | undefined;
      let examMeta: string | undefined;
      if (examDate && /^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
        const [y, m, day] = examDate.split("-").map(Number);
        const diffDays = Math.round((new Date(y, m - 1, day, 12).getTime() - new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate(), 12).getTime()) / 86_400_000);
        examMeta = examDate;
        examText = diffDays > 0
          ? `距今 ${diffDays} 天`
          : diffDays === 0
            ? "今天考试"
            : "考试已结束";
      }
      sideCards.push({
        id: "course-exam",
        title: "期末考试",
        meta: examMeta,
        kind: "exam",
        text: examText,
        emptyText: "尚未设置考试日期",
        actionLabel: !this.data?.archived && examDate ? "修改日期" : undefined,
        onAction: !this.data?.archived && examDate ? () => editOverview({ kind: "date" }) : undefined,
        primaryButton: !this.data?.archived && !examDate
          ? {
              label: "设置日期",
              onClick: () => editOverview({ kind: "date" }),
            }
          : undefined,
      });

      sideCards.push({
        id: "course-rhythm",
        title: "学习节律",
        meta: `${new Date().getMonth() + 1}月`,
        kind: "slot",
        mountSlot: (slotEl) => this.renderCourseRhythmSlot(slotEl),
      });
    } else if (kind === "competition") {
      // 稿 04：竞赛 — 项目计划、交付清单（制作中/已完成/已导出分开）、竞赛阶段与备忘、外部文件夹入口
      planGantt = this.buildOverviewPlanGantt("项目计划", tasks, milestones);

      const producedCount = d.deliverables.filter((x) => x.status === "done" || x.format === "zip").length;
      const exportedCount = d.deliverables.filter((x) => x.format === "zip").length;
      sideCards.push({
        id: "comp-deliverables",
        title: "交付清单",
        meta: d.deliverables.length
          ? `完成 ${producedCount}/${d.deliverables.length} · 已导出 ${exportedCount}`
          : undefined,
        progressRatio: d.deliverables.length ? producedCount / d.deliverables.length : undefined,
        kind: "list",
        actionLabel: "管理交付",
        onAction: () => this.switchToTab("deliverables"),
        items: d.deliverables.slice(0, 6).map((item) => ({
          id: item.id || item.path,
          title: item.name,
          statusLabel: item.format === "zip"
            ? "已导出"
            : item.status === "done"
              ? "完成制作"
              : item.status === "in-progress"
                ? "制作中"
                : "待制作",
          tone: item.format === "zip" || item.status === "done" ? "done" : item.status === "in-progress" ? "warn" : "muted",
          onOpen: () => void this.openRel(item.path),
        })),
        emptyText: "暂无交付物，点击「管理交付」添加或打包",
      });

      const upcomingMs = milestones.filter((m) => !m.completed && m.date).slice(0, 4);
      const planNoteLines = [
        `当前阶段：${statusLabel}`,
        ...upcomingMs.map((m) => `• ${m.date.slice(5)}  ${m.name}`),
        ...(memoText ? ["", memoText] : []),
      ];
      sideCards.push({
        id: "comp-notes",
        title: "竞赛计划与备注",
        kind: "notes",
        actionLabel: this.data?.archived ? undefined : "编辑",
        onAction: this.data?.archived ? undefined : () => editOverview({ kind: "memo", title: "竞赛备注" }),
        text: planNoteLines.join("\n"),
      });

      resourcesTitle = "资源与工程目录";
      resources = [
        ...externalResources,
        ...recentFiles.slice(0, 6).map((f) => ({
          title: stripExt(f.name),
          subtitle: relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
      ];
    } else if (kind === "skill") {
      // 稿 05：技能 — 技能路径（复用 researchStages / milestones，空态引导）、精选案例库、继续练习、练习清单、常用笔记速览
      const rawStages = d.researchStages;
      if (rawStages && rawStages.length > 0) {
        const doneN = rawStages.filter((s) => s.state === "done").length;
        skillStageSummary = `${doneN}/${rawStages.length}`;
        skillStageModel = rawStages.map((s) => ({
          label: s.label,
          state: s.state,
          hint: s.hint ?? s.shortHash,
          onClick: this.data?.archived
            ? undefined
            : () => void this.cycleResearchStageState(s.id),
        }));
      } else if (stages && stages.length > 0) {
        skillStageSummary = stageSummary;
        skillStageModel = stages;
      } else {
        skillStageEmpty = {
          text: "尚未定义学习路径，可按阶段规划练习重点",
          buttonLabel: this.data?.archived ? undefined : "+ 定义路径",
          onAction: this.data?.archived ? undefined : () => editOverview({ kind: "stages", skill: true }),
        };
      }
      if (!this.data?.archived) {
        skillStageAction = {
          label: "编辑路径",
          onClick: () => editOverview({ kind: "stages", skill: true }),
        };
      }

      const readingPos = this.reading?.currentForProject(this.projPath) ?? null;
      const latestPractice = readingPos
        ? recentFiles.find((f) => f.path === readingPos.path) ?? recentFiles[0]
        : recentFiles[0];
      const remainingFiles = recentFiles.filter((f) =>
        f.path !== latestPractice?.path && (nextTask || f.path !== recentFiles[0]?.path),
      );
      const caseFiles = remainingFiles
        .filter((f) => /案例|case|练习|demo|作品/i.test(f.path))
        .slice(0, 6);
      const pickedCases = caseFiles.length > 0 ? caseFiles : remainingFiles.slice(0, 6);

      if (pickedCases.length) mainCards.push({
        id: "skill-cases",
        title: caseFiles.length > 0 ? "精选案例库" : "最近练习文件",
        layout: "cards",
        emptyText: "暂无案例或练习文件，放入项目目录或绑定外部目录后自动展示",
        rows: pickedCases.map((f) => ({
          id: f.path,
          title: stripExt(f.name),
          meta: relOf(f.path).split("/").slice(0, -1).join("/") || relTime(f.mtime),
          onOpen: () => void this.openRel(f.path),
        })),
      });

      if (latestPractice && (nextTask || latestPractice.path !== recentFiles[0]?.path)) {
        sideCards.push({
          id: "skill-continue",
          title: "继续练习",
          kind: "continue",
          text: stripExt(latestPractice.name),
          emptyText: readingPos?.heading
            ? `停留于 ${readingPos.heading}`
            : `上次更新：${relTime(latestPractice.mtime)}`,
          primaryButton: {
            label: "继续练习",
            onClick: () => void this.openRel(latestPractice.path),
          },
        });
      }

      sideCards.push({
        id: "skill-tasks",
        title: "练习清单",
        kind: "checklist",
        actionLabel: "全部练习",
        onAction: () => this.showAllTasks(),
        items: (desktop ? sortedPending : sortedPending.slice(0, 5)).map(taskRow),
        emptyText: "暂无待练任务",
        primaryButton: this.data?.archived
          ? undefined
          : {
              label: "+ 添加练习",
              onClick: () => void this.openAddTaskModal(),
            },
      });

      const notes = remainingFiles.filter((f) => !pickedCases.includes(f));
      if (notes.length) sideCards.push({
        id: "skill-notes",
        title: "常用笔记速览",
        kind: "list",
        actionLabel: "全部资料",
        onAction: () => this.switchToTab("recent"),
        emptyText: "暂无笔记文件",
        items: notes.slice(0, 5).map((f) => ({
          title: stripExt(f.name),
          meta: relTime(f.mtime),
          onOpen: () => void this.openRel(f.path),
        })),
      });

      resourcesTitle = "资源与工具目录";
      resources = externalResources;
    } else if (kind === "life") {
      // 稿 06：生活 — 轻量待办、按需时间线、关联笔记与生活备忘
      const datedTasks = tasks.filter((t) => Boolean(t.due || t.startDate));
      const datedRows: OverviewRichRow[] = [];
      for (const task of datedTasks.slice(0, 10)) {
        const day = task.startDate || task.due || "未注明日期";
        datedRows.push({
          id: task.id || task.raw,
          groupLabel: day,
          meta: task.dueTime || (task.startDate && task.due && task.startDate !== task.due ? `至 ${task.due.slice(5)}` : undefined),
          title: task.text,
          checked: task.completed, flow: task,
          onOpen: () => this.openTaskDrawerFromOverview(task),
        });
      }
      if (datedRows.length) mainCards.push({
        id: "life-itinerary",
        title: "日程与安排",
        layout: "timeline",
        emptyText: "暂无排期日程，为待办设置日期后自动生成时间线",
        rows: datedRows,
      });

      resourcesTitle = "关联笔记与资料";
      resources = [
        ...recentFiles.slice(0, 6).map((f) => ({
          title: stripExt(f.name),
          subtitle: relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
        ...externalResources,
      ];

      sideCards.push({
        id: "life-checklist",
        title: "待办清单",
        kind: "checklist",
        actionLabel: "全部待办",
        onAction: () => this.showAllTasks(),
        items: [...(desktop ? sortedPending : sortedPending.slice(0, 6)), ...completedRecent.slice(0, 2)].map(taskRow),
        emptyText: "暂无待办事项",
        primaryButton: this.data?.archived
          ? undefined
          : {
              label: "+ 添加待办",
              onClick: () => void this.openAddTaskModal(),
            },
      });
      sideCards.push({
        id: "life-memo",
        title: "生活备忘",
        kind: "notes",
        actionLabel: this.data?.archived ? undefined : "编辑",
        onAction: this.data?.archived ? undefined : () => editOverview({ kind: "memo", title: "生活备忘" }),
        text: memoText,
        emptyText: "点击编辑记录地点、预算或注意事项",
      });
    } else {
      // 通用项目
      const latest = recentFiles[0];
      if (latest && nextTask) {
        sideCards.push({
          id: "gen-continue",
          title: "最近打开",
          kind: "continue",
          text: stripExt(latest.name),
          emptyText: relTime(latest.mtime),
          primaryButton: {
            label: "打开文档",
            onClick: () => void this.openRel(latest.path),
          },
        });
      }
      sideCards.push({
        id: "gen-tasks",
        title: "待办事项",
        kind: "checklist",
        actionLabel: "全部任务",
        onAction: () => this.showAllTasks(),
        items: (desktop ? sortedPending : sortedPending.slice(0, 6)).map(taskRow),
        emptyText: "暂无待办事项",
      });
      if (memoText) {
        sideCards.push({
          id: "gen-memo",
          title: "项目备忘",
          kind: "notes",
          actionLabel: "编辑",
          onAction: () => this.openProjectDetails(),
          text: memoText,
        });
      }
      resources = [
        ...recentFiles.slice(0, 6).map((f) => ({
          title: stripExt(f.name),
          subtitle: relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
        ...externalResources,
      ];
    }

    return {
      kind,
      name: d.name,
      subtitle: d.description || undefined,
      statusLabel,
      tone: this.findCategoryToneIndex(d.type),
      hideHero: true,
      nextAction: d.archived && nextAction.kind !== "file" ? undefined : nextAction,
      stages: kind === "course"
        ? undefined
        : kind === "research"
          ? researchStagesModel
          : kind === "skill"
            ? skillStageModel
            : stages,
      stageSummary: kind === "course"
        ? undefined
        : kind === "research"
          ? researchStageSummary
          : kind === "skill"
            ? skillStageSummary
            : stageSummary,
      stageAction: kind === "research"
        ? researchStageAction
        : kind === "skill"
          ? skillStageAction
          : undefined,
      stageEmpty: kind === "research"
        ? researchStageEmpty
        : kind === "skill"
          ? skillStageEmpty
          : undefined,
      stageLayout: kind === "skill" ? "cards" : "track",
      planGantt,
      mainCards: mainCards.length > 0 ? mainCards : undefined,
      sideCards: sideCards.length > 0 ? sideCards : undefined,
      statsSummary: undefined,
      resources: resources.length > 0 ? resources : undefined,
      resourcesTitle,
      bindResource: d.archived ? undefined : () => this.openExternalFolders(),
      resourceAction: {
        label: "资源目录",
        onClick: () => this.switchToTab("recent"),
      },
      bottomSlot: undefined,
    };
  }

  /** 科研项目：点击技术路线节点循环切换 todo → current → done */
  private async cycleResearchStageState(stageId: string): Promise<void> {
    if (this.data?.archived) return;
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const nextState: Record<"todo" | "current" | "done", "todo" | "current" | "done"> = {
      todo: "current",
      current: "done",
      done: "todo",
    };
    const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
      const stages = latest.researchStages ?? [];
      const target = stages.find((s) => s.id === stageId);
      if (!target) return;
      target.state = nextState[target.state] ?? "current";
      latest.updatedAt = new Date().toISOString();
    });
    if (!saved) {
      new Notice("更新研究阶段失败，请刷新重试");
      return;
    }
    this.services.clearProjectCache(projectPath);
    await this.loadProjectData();
    if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
  }

  private async toggleResearchQuestion(questionId: string): Promise<void> {
    if (this.data?.archived) return;
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
      const target = (latest.researchQuestions ?? []).find((q) => q.id === questionId);
      if (!target) return;
      target.status = target.status === "verified" ? "open" : "verified";
      target.updatedAt = new Date().toISOString();
      latest.updatedAt = target.updatedAt;
    });
    if (!saved) {
      new Notice("更新问题状态失败");
      return;
    }
    this.services.clearProjectCache(projectPath);
    await this.loadProjectData();
    if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
  }

  /** 课程项目主页：本月日历式学习节律热力图（一行七天，按真实星期对齐） */
  private renderCourseRhythmSlot(slotEl: HTMLElement): void {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    slotEl.empty();
    const wrap = slotEl.createDiv({ cls: "zd-ov-mini-heat" });
    const loading = wrap.createDiv({ cls: "zd-ov-mini-heat__meta", text: "读取本月记录…" });
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const todayDate = now.getDate();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // 以周一为一周起始（0=周一 ... 6=周日）
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;

    void this.services.timeline.getActivityHeatmap(projectPath, 45).then((heatmap) => {
      if (!slotEl.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      loading.remove();

      const weekRow = wrap.createDiv({ cls: "zd-ov-mini-heat__weekdays" });
      for (const label of ["一", "二", "三", "四", "五", "六", "日"]) {
        weekRow.createSpan({ cls: "zd-ov-mini-heat__weekday", text: label });
      }

      const grid = wrap.createDiv({ cls: "zd-ov-mini-heat__grid" });
      for (let i = 0; i < firstWeekday; i++) {
        grid.createDiv({ cls: "zd-ov-mini-heat__cell is-pad", attr: { "aria-hidden": "true" } });
      }

      let activeDays = 0;
      let totalEvents = 0;
      for (let day = 1; day <= daysInMonth; day++) {
        const dt = new Date(year, month, day, 12);
        const key = formatDate(dt);
        const isFuture = day > todayDate;
        const count = isFuture ? 0 : (heatmap.get(key) ?? 0);
        if (count > 0) activeDays += 1;
        totalEvents += count;
        const level = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
        grid.createDiv({
          cls: `zd-ov-mini-heat__cell${isFuture ? " is-future" : ""}${day === todayDate ? " is-today" : ""}`,
          text: String(day),
          attr: {
            "data-level": String(level),
            title: isFuture ? `${key}（未来）` : `${key}：${count} 次学习活动`,
          },
        });
      }

      const meta = wrap.createDiv({ cls: "zd-ov-mini-heat__meta" });
      meta.createSpan({ text: activeDays > 0 ? `本月活跃 ${activeDays} 天 · ${totalEvents} 次活动` : "本月暂无活动记录" });
    }).catch(() => {
      if (!slotEl.isConnected) return;
      loading.textContent = "暂无法读取学习节律";
    });
  }

  private focusProjectControl(control: HTMLElement): void {
    control.focus({ preventScroll: true });
    // 独立窗在渲染后才接管节点，届时重新读取文档，不覆盖用户已选的控件。
    window.setTimeout(() => {
      const doc = control.ownerDocument;
      if (control.isConnected && doc !== this.containerEl.ownerDocument && doc.activeElement === doc.body) {
        control.focus({ preventScroll: true });
      }
    }, 150);
  }

  private projectPanelContext() {
    const projectPath = this.projPath;
    const projectId = this.data?.projectId ?? null;
    const epoch = this.fileEpoch;
    const current = () => !!projectPath && this.fileEpoch === epoch && this.projPath === projectPath &&
      !!this.data && (this.data.projectId ?? null) === projectId && !this.accessBlockedReason;
    return { projectPath, projectId, current };
  }

  /** P5 项目内限定范围全文搜索（标题/别名/小节/路径/任务/正文，可取消，支持分屏打开） */
  private openProjectSearch(trigger: HTMLInputElement): void {
    const { projectPath, projectId, current } = this.projectPanelContext();
    if (!current()) return;
    const projectName = this.data?.name || projectPath.split("/").pop() || "当前项目";
    let controller: AbortController | null = null;
    void this.projectPanels.open(this.app, {
      key: JSON.stringify(["search", projectId, projectPath]), title: "项目内搜索", trigger,
      newWindow: this.shouldOpenPanelsInNewWindow(), size: { width: 644, height: 532 },
      onClose: () => controller?.abort(),
      render: (root, close) => {
        if (!current()) { close(); return; }
        const { panel, toolbar, main: host } = createContentPanel(root, {
          title: "项目内搜索", subtitle: projectPath, icon: "search", toolbar: true,
        });
        panel.addClass("zd-project-search");
        const content = toolbar!;
        const input = content.createEl("input", {
          attr: { type: "search", placeholder: "搜索标题、小节、任务或正文（如：换算截面）", "aria-label": "项目内全文搜索" },
        });
        let activeFilter: "all" | PanelSearchKind = "all";
        let lastHits: SearchHit[] = [];
        let lastLoading = false;

        const mapKind = (kind: SearchHit["kind"]): PanelSearchKind => {
          if (kind === "heading") return "heading";
          if (kind === "task") return "task";
          if (kind === "path") return "file";
          return "note";
        };

        const openHit = (hit: SearchHit, split: boolean) => {
          if (!current() || !root.isConnected || controller?.signal.aborted) return;
          if (hit.file) {
            if (!hit.path.startsWith(projectPath + "/") || this.app.vault.getAbstractFileByPath(hit.path) !== hit.file) {
              new Notice("文件已变动，请重新搜索");
              runSearch();
              return;
            }
            close();
            const leaf = split ? this.app.workspace.createLeafBySplit(this.leaf, "vertical") : this.leaf;
            void leaf.openFile(hit.file, hit.line === undefined ? undefined : { eState: { line: hit.line } });
          } else if (hit.task) {
            if (this.data?.archived || hit.task.projectPath !== projectPath ||
                (hit.task.projectId && hit.task.projectId !== projectId)) {
              new Notice("该任务当前不可编辑");
              return;
            }
            close();
            this.taskPanels.open(this.app, this.shouldOpenPanelsInNewWindow(), {
              mode: "edit",
              task: hit.task,
              projects: [{ key: projectPath, name: projectName, projectId: this.data?.projectId ?? null }],
              taskSyncService: this.taskSyncService,
              onSaved: async () => {
                this.services.clearProjectCache(projectPath);
                if (!current()) return;
                await this.loadProjectData();
                if (current()) this.render();
              },
              onOpenFile: (p, rel) => void this.openRel(`${p}/${rel}`),
            });
          }
        };

        const renderList = (query: string, hits: SearchHit[], loading: boolean) => {
          lastHits = hits;
          lastLoading = loading;
          const filtered = activeFilter === "all" ? hits : hits.filter((h) => mapKind(h.kind) === activeFilter);
          renderSearchResultsPanel(host, {
            query,
            totalCount: filtered.length,
            loading,
            filters: [
              { key: "all", label: "全部", active: activeFilter === "all", onSelect: () => { activeFilter = "all"; renderList(query, lastHits, lastLoading); } },
              { key: "note", label: "笔记", active: activeFilter === "note", onSelect: () => { activeFilter = "note"; renderList(query, lastHits, lastLoading); } },
              { key: "heading", label: "小节", active: activeFilter === "heading", onSelect: () => { activeFilter = "heading"; renderList(query, lastHits, lastLoading); } },
              { key: "task", label: "任务", active: activeFilter === "task", onSelect: () => { activeFilter = "task"; renderList(query, lastHits, lastLoading); } },
              { key: "file", label: "文件", active: activeFilter === "file", onSelect: () => { activeFilter = "file"; renderList(query, lastHits, lastLoading); } },
            ],
            indexingNotice: loading ? "正在分批扫描当前项目正文…" : undefined,
            emptyText: query ? "当前项目内未找到匹配内容" : "输入关键词开始搜索",
            hits: filtered.slice(0, 30).map((hit) => ({
              id: hit.id,
              kind: mapKind(hit.kind),
              title: hit.title,
              relativePath: hit.projectLabel || hit.path,
              snippet: hit.snippet,
              query,
              onSelect: () => openHit(hit, false),
              onSplit: hit.file ? () => openHit(hit, true) : undefined,
            })),
          });
        };

        const runSearch = () => {
          controller?.abort();
          if (!current()) { close(); return; }
          const query = input.value.trim();
          if (!query) {
            renderList("", [], false);
            return;
          }
          const next = new AbortController();
          controller = next;
          renderList(query, [], true);
          void searchWorkspaceContent(this.app, {
            query,
            projectPath,
            tasks: this.timelineTasks,
            limit: 30,
            signal: next.signal,
            onProgress: (partial) => {
              if (!next.signal.aborted && current()) renderList(query, partial, true);
            },
          }).then((finalHits) => {
            if (!next.signal.aborted && current()) renderList(query, finalHits, false);
          }).catch(() => {
            if (!next.signal.aborted && current()) host.setText("搜索失败，请修改关键词后重试");
          });
        };

        input.addEventListener("input", runSearch);
        input.value = trigger.value.trim();
        runSearch();
        this.focusProjectControl(input);
      },
    });
  }

  /** 本机绑定不进入项目文件或迁移包。 */
  private openExternalFolders(): void {
    const { projectPath, projectId, current } = this.projectPanelContext();
    const writable = () => current() && !this.data?.archived;
    if (!current()) return;
    const trigger = this.containerEl.ownerDocument.activeElement as HTMLElement ?? this.containerEl;
    void this.projectPanels.open(this.app, {
      key: JSON.stringify(["folders", projectId, projectPath]), title: "本机资源目录", trigger,
      newWindow: this.shouldOpenPanelsInNewWindow(), size: { width: 488, height: 448 },
      render: (root, close) => {
        if (!current()) { close(); return; }
        const { panel, main, actions } = createContentPanel(root, {
          title: "本机资源目录", subtitle: projectPath, icon: "folder", actions: true,
        });
        panel.addClasses(["zd-project-tool", "zd-local-folders"]);
        const list = main.createDiv({ cls: "zd-local-list" });
        const renderList = () => {
          list.empty();
          const bindings = this.externalFolderService.getBindings(projectId, projectPath);
          if (!bindings.length) list.createEl("p", { text: "暂未绑定外部目录" });
          for (const item of bindings) {
            const row = list.createDiv({ cls: "zd-local-row" });
            const info = row.createDiv();
            info.createSpan({ text: item.label });
            info.createEl("small", { text: item.statusLabel });
            info.createEl("p", { text: item.localPath });
            const open = row.createEl("button", { text: "打开", attr: { type: "button" } });
            open.disabled = item.status === "disconnected";
            open.onclick = () => {
              if (!current() || !row.isConnected) return;
              const live = this.externalFolderService.getBindings(projectId, projectPath)
                .find(b => b.id === item.id && b.localPath === item.localPath);
              if (!live || live.status === "disconnected") { renderList(); return; }
              if (!this.externalFolderService.openBinding(live.localPath)) new Notice(live.localPath);
            };
            if (!writable()) continue;
            const remove = row.createEl("button", { text: "移除", attr: { type: "button", "aria-label": "移除绑定 " + item.label } });
            remove.onclick = () => {
              if (!writable() || !row.isConnected) return;
              if (!this.externalFolderService.removeBinding(projectId, projectPath, item.id)) new Notice("未能移除绑定，请重新检查");
              renderList();
              label.focus();
            };
          }
        };
        const form = main.createDiv({ cls: "zd-local-fields" });
        const field = (name: string, placeholder: string) => {
          const wrapper = form.createEl("label", { text: name });
          return wrapper.createEl("input", { attr: { type: "text", placeholder } });
        };
        const label = field("显示名称", "例如：原始观测数据");
        const path = field("本机目录路径", "例如：/Volumes/Data/Loess");
        form.createEl("p", { text: "仅保存在此设备，不写入项目主页，不随迁移包传输或备份。" });
        const error = form.createDiv({ attr: { role: "alert" } });
        const cancel = actions!.createEl("button", { text: "关闭", attr: { type: "button" } });
        cancel.onclick = close;
        const save = actions!.createEl("button", { text: "绑定目录", cls: "mod-cta", attr: { type: "button" } });
        const update = () => {
          error.empty();
          save.disabled = !writable() || !label.value.trim() || !path.value.trim();
        };
        form.oninput = update;
        save.onclick = () => {
          if (!writable() || save.disabled || !root.isConnected) return;
          const result = this.externalFolderService.addBinding(projectId, projectPath, { label: label.value, localPath: path.value });
          if (!result.ok) { error.setText(result.message); path.focus(); return; }
          label.value = path.value = "";
          update();
          renderList();
          label.focus();
        };
        renderList();
        update();
        if (!writable()) { form.hide(); save.hide(); }
        this.focusProjectControl(writable() ? label : cancel);
      },
    });
  }

  private async supplementTags(path: string, id: string | null): Promise<void> {
    try {
      const registry = await new ProjectRegistry(this.app).discover();
      const project = registry.projects.find(p => p.folderPath === path && p.projectId === id);
      if (!project || project.state !== "ready" || project.data.archived ||
          registry.errors.some(error => error.startsWith(path + "/"))) {
        new Notice("项目已归档或身份未确认，未补齐标签");
        return;
      }
      const home = this.app.vault.getAbstractFileByPath(project.homePath);
      if (!(home instanceof TFile)) return;
      const stamp = home.stat.mtime;
      const tags = projectIdentityTags(project.data.type, project.data.name);
      const valid = () => this.projPath === path && this.data?.projectId === id &&
        home.path === project.homePath && home.stat.mtime === stamp && this.app.vault.getAbstractFileByPath(home.path) === home;
      let count = 0, failed = 0;
      for (const file of this.app.vault.getMarkdownFiles().filter(f => f.path.startsWith(path + "/"))) {
        if (!valid()) { new Notice("项目已变化，停止补齐标签"); break; }
        try {
          if (await supplementProjectTags(this.app, file, tags, valid)) count++;
        } catch { failed++; }
      }
      new Notice(`标签已补齐 ${count} 篇，失败 ${failed} 篇`);
    } catch { new Notice("无法核对项目，未补齐标签"); }
  }

  private openProjectDetails(anchor?: HTMLElement): void {
    if (!this.data || this.accessBlockedReason) return;
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const id = this.data.projectId ?? null;
    const key = JSON.stringify([projectPath, id]);
    if (this.savingProperties.has(key)) return;
    const trigger = anchor ?? this.containerEl.querySelector<HTMLElement>(".zd-console-actions [aria-haspopup=menu]") ?? this.containerEl;
    const current = () => this.fileEpoch === epoch && this.projPath === projectPath &&
      !!this.data && (this.data.projectId ?? null) === id && !this.accessBlockedReason;
    const savedDraft = this.propertyDrafts.get(key);
    const base = savedDraft?.base ?? {
      name: this.data.name ?? "", category: this.data.type || "通用",
      summary: this.data.description ?? "", notes: this.data.overview?.markdown ?? "",
    };
    const draft: ProjectFormDraft = { ...(savedDraft?.draft ?? base) };
    const categories = Array.from(new Set([
      "课程", "科研", "竞赛", "技能", "生活", "通用",
      ...this.settingsManager.getSettings().homepage.projectCategories.map(c => c.name).filter(Boolean), draft.category,
    ]));
    void this.propertyPanels.open(this.app, {
      key, trigger, title: "项目属性", newWindow: this.shouldOpenPanelsInNewWindow(),
      render: (host, close) => {
        if (!current()) { close(); return; }
        let validationError = "";
        let conflictNotice = "";
        const discard = () => { this.propertyDrafts.delete(key); close(); };
        const draw = () => renderProjectFormPanel(host, {
          mode: "edit", draft, categories, readonlyPath: projectPath,
          readonly: !!this.data?.archived, validationError, conflictNotice, saving: this.savingProperties.has(key),
          onChange: patch => {
            if (!current() || this.savingProperties.has(key)) return;
            Object.assign(draft, patch);
            this.propertyDrafts.set(key, { base, draft });
            validationError = "";
          },
          onCancel: () => { if (!this.savingProperties.has(key)) discard(); },
          onSubmit: async () => {
            if (!current() || this.data?.archived || this.savingProperties.has(key)) return;
            const cleanName = draft.name.trim();
            if (!cleanName) {
              validationError = "项目名称不能为空";
              draw();
              return;
            }
            this.savingProperties.add(key);
            draw();
            let saved = false;
            try {
              saved = await this.services.projectData.mutateProjectConsoleData(projectPath, latest => {
                if (!current() || latest.archived || (latest.projectId ?? null) !== id ||
                    (latest.name || "未命名项目") !== base.name || (latest.type || "未分类") !== base.category ||
                    (latest.description ?? "") !== base.summary || (latest.overview?.markdown ?? "") !== base.notes) return false;
                latest.name = cleanName;
                latest.type = draft.category.trim() || "通用";
                latest.description = draft.summary.trim();
                latest.overview = { ...(latest.overview ?? { markdown: "" }), markdown: draft.notes };
                latest.updatedAt = formatDate(new Date());
              });
              if (!saved) conflictNotice = "项目已变化，草稿已保留。请先复制需要的内容，再取消并重新打开。";
            } catch (error) {
              validationError = "保存失败：" + (error instanceof Error ? error.message : String(error));
            } finally {
              this.savingProperties.delete(key);
            }
            if (!saved) {
              if (host.isConnected) draw();
              return;
            }
            discard();
            this.services.clearProjectCache(projectPath);
            new Notice("项目属性已保存");
            if (draft.supplementTags) void this.supplementTags(projectPath, id);
            if (current()) {
              try { await this.loadProjectData(); if (current()) this.render(); }
              catch { new Notice("项目属性已保存，请重新打开项目查看"); }
            }
          },
        });
        draw();
      },
    });
  }

  /** 统一任务视图（去除重复标题、经典旧视图与多余表单层，对齐启动台简洁工具栏） */
  private tasks(c: HTMLElement) {
    const d = this.data!;
    const isCourse = detectProjectCategoryKind(d.type) === "course";
    const remaining = d.tasks.filter((task) => !task.completed).length;

    const toolbar = c.createDiv({ cls: "zd-tab-toolbar" });
    const seg = toolbar.createDiv({ cls: "zd-tab-seg", attr: { role: "group", "aria-label": "任务视图切换" } });
    const modes: Array<{ id: "list" | "calendar" | "gantt"; label: string }> = [
      { id: "list", label: "列表" },
      { id: "calendar", label: "月历" },
      { id: "gantt", label: "甘特" },
    ];
    for (const mode of modes) {
      const btn = seg.createEl("button", {
        cls: `zd-tab-seg__btn${this.taskViewMode === mode.id ? " is-active" : ""}`,
        text: mode.label,
        attr: { type: "button", "aria-pressed": String(this.taskViewMode === mode.id) },
      });
      btn.addEventListener("click", () => {
        if (this.taskViewMode === mode.id) return;
        this.taskViewMode = mode.id;
        c.empty();
        this.tasks(c);
      });
    }

    const right = toolbar.createDiv({ cls: "zd-tab-toolbar__right" });
    right.createSpan({ cls: "zd-tab-toolbar__meta", text: `${remaining} 项待处理` });
    const add = right.createEl("button", {
      cls: "zd-tab-toolbar__cta",
      attr: { type: "button", "aria-label": isCourse ? "添加作业" : "添加任务" },
    });
    add.appendChild(svg("plus"));
    add.createSpan({ text: isCourse ? "添加作业" : "添加任务" });
    add.disabled = Boolean(this.data?.archived);
    add.addEventListener("click", () => {
      if (this.data?.archived) {
        new Notice("项目已归档冻结，请先取消归档");
        return;
      }
      this.openAddTaskModal();
    });

    this.renderUnifiedTasksView(c, c);
  }

  /** P3 统一任务视图：列表 / 月历 / 详情抽屉共用同一任务集合 */
  private renderUnifiedTasksView(body: HTMLElement, tabContainer: HTMLElement): void {
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "当前项目";
    const epoch = this.fileEpoch;
    const isCurrent = () => epoch === this.fileEpoch && projectPath === this.projPath && tabContainer.isConnected && this.tab === "tasks";
    const workspace = body.createDiv({ cls: "zc-unified-tasks-host" });
    const panelHost = workspace.createDiv({ cls: "zc-unified-tasks-main zd-task-workspace" });

    const refreshAll = async () => {
      if (!isCurrent()) return;
      await this.loadProjectData();
      if (!isCurrent()) return;
      tabContainer.empty();
      this.tasks(tabContainer);
    };

    const openEditor = (task: Task) => {
      if (!isCurrent() || this.data?.archived || task.projectPath !== projectPath) return;
      const projectId = this.data?.projectId ?? null;
      const valid = () => epoch === this.fileEpoch && projectPath === this.projPath &&
        !!this.data && !this.data.archived && (this.data.projectId ?? null) === projectId;
      this.taskPanels.open(this.app, this.shouldOpenPanelsInNewWindow(), {
        mode: "edit", task,
        projects: [{ key: projectPath, name: projectName, projectId }],
        taskSyncService: this.taskSyncService,
        canWrite: valid,
        linkedFiles: () => valid() ? this.recent(Number.MAX_SAFE_INTEGER)
          .filter(file => file.path.startsWith(projectPath + "/"))
          .map(file => file.path.slice(projectPath.length + 1)) : [],
        onOpenFile: (_, rel) => {
          if (valid() && !rel.split("/").includes("..")) void this.openRel(projectPath + "/" + rel);
        },
        onSaved: async () => {
          this.services.clearProjectCache(projectPath);
          if (!valid()) return;
          if (isCurrent()) await refreshAll();
          else { await this.loadProjectData(); if (valid()) this.render(); }
        },
      });
    };

    const renderPanel = () => {
      const tasks = this.timelineTasks;
      panelHost.empty();
      if (this.taskViewMode === "list") {
        const listModel = projectTaskList({
          tasks,
          now: new Date(),
          filter: this.taskListFilter,
          groupName: projectName,
          onSelectFilter: (key) => {
            this.taskListFilter = key;
            renderPanel();
          },
          onToggleTask: (task) => {
            if (this.data?.archived) {
              new Notice("项目已归档冻结，请先取消归档");
              renderPanel();
              return;
            }
            void (async () => {
              const ok = await this.taskSyncService.toggleTask(
                projectPath,
                task.line,
                task.raw,
                task.completed,
                task.projectId,
              );
              if (!ok) {
                new Notice("状态更新失败，任务可能已变化");
                return;
              }
              this.services.clearProjectCache(projectPath);
              await refreshAll();
            })();
          },
          expandedTasks: this.expandedTasks,
          onToggleSubtask: async (task,index) => {
            if (this.data?.archived) return void new Notice("项目已归档冻结");
            try {
              if (!await this.taskSyncService.toggleSubtask(task,index)) new Notice("子任务已变化，请核对后重试");
              this.services.clearProjectCache(projectPath);
              await refreshAll();
            } catch { new Notice("子任务更新异常，请刷新核对"); }
          },
          onOpenTask: openEditor,
        });
        renderTaskListPanel(panelHost, {
          title: "任务列表",
          compactMeta: true,
          singleProject: true,
          scheduledCount: listModel.scheduledCount,
          unscheduledCount: listModel.unscheduledCount,
          filters: listModel.filters,
          groups: listModel.groups,
        });
      } else if (this.taskViewMode === "gantt") {
        const timeline = projectFullProjectTimeline({
          tasks,
          milestones: this.data?.timeline?.milestones ?? [],
          now: new Date(),
          zoom: this.taskTimelineZoom,
          offsetPeriods: this.taskTimelineOffset,
          includeCompleted: true,
          onOpenTask: openEditor,
        });
        renderProjectTimelineView(panelHost, {
          timeline,
          singleProject: true,
          compactHeader: true,
          onZoom: (zoom) => { this.taskTimelineZoom = zoom; this.taskTimelineOffset = 0; renderPanel(); },
          onShift: (delta) => { this.taskTimelineOffset += delta; renderPanel(); },
          onToday: () => { this.taskTimelineOffset = 0; renderPanel(); },
          onOpenUnscheduled: () => {
            this.taskViewMode = "list";
            this.taskListFilter = "unscheduled";
            tabContainer.empty();
            this.tasks(tabContainer);
          },
        });
      } else {
        const calModel = projectMonthCalendar({
          tasks,
          now: new Date(),
          year: this.calendarCursor.year,
          month: this.calendarCursor.month,
          selectedDateKey: this.calendarSelectedDate,
          onPrevMonth: () => {
            const d = new Date(this.calendarCursor.year, this.calendarCursor.month - 1, 1, 12);
            this.calendarCursor = { year: d.getFullYear(), month: d.getMonth() };
            renderPanel();
          },
          onNextMonth: () => {
            const d = new Date(this.calendarCursor.year, this.calendarCursor.month + 1, 1, 12);
            this.calendarCursor = { year: d.getFullYear(), month: d.getMonth() };
            renderPanel();
          },
          onToday: () => {
            const now = new Date();
            this.calendarCursor = { year: now.getFullYear(), month: now.getMonth() };
            this.calendarSelectedDate = formatDate(now);
            renderPanel();
          },
          onSelectDay: (key) => {
            this.calendarSelectedDate = key;
            const [y, m] = key.split("-").map(Number);
            if (Number.isFinite(y) && Number.isFinite(m)) {
              this.calendarCursor = { year: y, month: m - 1 };
            }
            renderPanel();
          },
          onOpenTask: openEditor,
          onOpenUnscheduled: () => {
            this.taskViewMode = "list";
            this.taskListFilter = "unscheduled";
            tabContainer.empty();
            this.tasks(tabContainer);
          },
        });
        renderMonthCalendar(panelHost, {
          ...calModel,
          selectedItems: calModel.selectedItems.map(item => ({ ...item, project: undefined })),
        });
      }
    };

    renderPanel();
  }

  private async openAddTaskModal(): Promise<void> {
    const projectPath = this.projPath;
    const projectId = this.data?.projectId ?? null;
    const epoch = this.fileEpoch;
    if (this.data?.archived) { new Notice("项目已归档冻结，请先取消归档"); return; }
    if (await this.openAddTaskWindow()) return;
    if (epoch !== this.fileEpoch || projectPath !== this.projPath) return;
    new AddTaskModal(this.app, async (task) => {
      if (epoch !== this.fileEpoch || projectPath !== this.projPath) throw new Error("项目已切换或移动，请关闭表单并重新添加；输入仍保留");
      const success = await this.taskSyncService.addTask(projectPath, task.text, {
        expectedProjectId: projectId,
        created: task.created,
        startDate: task.startDate,
        due: task.due,
        dueTime: task.dueTime,
        priority: this.toStoragePriority(task.priority),
        tags: task.tags,
      });
      if (!success) {
        throw new Error("任务未保存，项目可能已变化；输入仍保留，请检查项目主页");
      }
      new Notice("任务已添加");
      try {
        if (epoch !== this.fileEpoch || projectPath !== this.projPath) return;
        await this.loadProjectData();
        if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
      } catch (error) {
        console.error("[ProjectConsoleView] 任务已添加，刷新失败", error);
        new Notice("任务已添加，页面刷新失败，请重新打开项目；无需重复添加");
      }
    }).open(this.propertyPanels, projectPath, projectId, this.data?.type);
  }

  private async openAddTaskWindow(): Promise<boolean> {
    const path = this.projPath;
    const id = this.data?.projectId ?? null;
    const key = projectTaskKey(path, id);
    if (openingProjectTasks.has(key) || projectTaskSaving.has(key)) return true;
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_PROJECT_TASK_CREATE).find(leaf => {
      const state = leaf.getViewState().state;
      return state?.projectPath === path && (state.projectId ?? null) === id;
    });
    if (existing) { await revealReadyPanel(this.app, existing); return true; }
    if (!panelUsesWindow(this.shouldOpenPanelsInNewWindow())) return false;
    openingProjectTasks.add(key);
    const trigger = activeDocument.activeElement as HTMLElement | null;
    const sourceWindow = activeWindow;
    const anchor = capturePanelAnchor(activeWindow);
    let createdLeaf: WorkspaceLeaf | null = null;
    try {
      const leaf = createdLeaf = this.app.workspace.getLeaf("window");
      if (trigger) projectTaskTriggers.set(leaf, trigger);
      await leaf.setViewState({
        type: VIEW_TYPE_PROJECT_TASK_CREATE, active: true,
        state: { projectPath: path, projectId: id, course: detectProjectCategoryKind(this.data?.type ?? "") === "course",
          ...projectTaskDrafts.get(key) },
      });
      if (leaf.view.getViewType() !== VIEW_TYPE_PROJECT_TASK_CREATE) throw new Error("任务窗口未就绪");
      try { placePanelWindow(leaf.view.containerEl.ownerDocument.defaultView, PROJECT_TASK_SIZE, anchor, undefined, sourceWindow); }
      catch (error) { console.warn("[ProjectConsoleView] Could not position task window.", error); }
      await revealReadyPanel(this.app, leaf);
      return true;
    } catch (error) {
      if (createdLeaf) {
        projectTaskTriggers.delete(createdLeaf);
        try { await createdLeaf.detach(); }
        catch (cleanupError) { console.warn("[ZENdian] Failed to close task window.", cleanupError); }
      }
      console.warn("[ProjectConsoleView] Failed to open task create popout, falling back to modal.", error);
      return false;
    } finally { openingProjectTasks.delete(key); }
  }

  private deliveryTarget(): ReleaseTarget | null {
    const file = this.file;
    const data = this.data;
    if (!file || !data) return null;
    const path = this.projPath;
    const epoch = this.fileEpoch;
    const id = data.projectId ?? null;
    const target: ReleaseTarget = {
      file, homePath: file.path, projectId: id, projectType: data.type,
      current: () => this.file === file && file.path === target.homePath && this.fileEpoch === epoch &&
        this.projPath === path && !this.accessBlockedReason && !!this.data && !this.data.archived &&
        this.data.status !== "archived" && this.data.type === target.projectType &&
        ((this.data.projectId ?? null) === target.projectId || (!id && !this.data.projectId)),
    };
    return target;
  }

  private openDeliveryPanel(trigger: HTMLElement, bound: ReleaseTarget | null, recover: boolean): void {
    if (!trigger.isConnected || !bound?.current()) return;
    const projectPath = this.projPath;
    const projectType = this.data!.type;
    const target = bound;
    const key = JSON.stringify(["delivery", projectPath, target.projectId, projectType, recover]);
    const draft: DeliveryDraft = this.deliveryDrafts.get(key) ??
      { name: "", description: "", paths: [], archive: recover ? "" : undefined };
    if (draft.busy) { new Notice("交付物正在保存，请稍候"); return; }
    this.deliveryDrafts.set(key, draft);
    let saving = false;
    const submit = async (value: DeliveryDraft) => {
      if (!target.current()) throw new Error("项目已切换或移动，或已归档，请重新打开项目");
      if (saving) throw new Error("正在发布，请等待完成");
      saving = true;
      try {
        const release = value.archive !== undefined
          ? await this.releaseService.recoverArchive(projectPath, value.archive.trim(), target)
          : await this.releaseService.publish({ projectPath, projectType, target, releaseName: value.name,
              description: value.description, sourcePaths: [...value.paths] });
        this.deliveryDrafts.delete(key);
        new Notice((value.archive !== undefined ? "已补登记：" : "已发布交付物：") + release.name);
      } catch (error) {
        if (error instanceof DeliverableReleasePendingRecordError) {
          value.archive = error.archivePath.slice(projectPath.length + 1);
          value.pending = true;
          new Notice(error.message);
        }
        throw error;
      } finally { saving = false; }
    };
    void this.projectPanels.open(this.app, {
      key, trigger, newWindow: this.shouldOpenPanelsInNewWindow(),
      title: draft.archive !== undefined ? "补登记发布包" : "提交交付物",
      size: { width: 464, height: draft.archive !== undefined ? 298 : 456 },
      onClose: () => {
        // 文件监听可能已更新了工具栏，只在原按钮消失且用户没有移焦时定位替代按钮。
        const doc = trigger.ownerDocument;
        if (!trigger.isConnected && target.current() && doc.activeElement === doc.body) {
          this.containerEl.querySelector<HTMLElement>(`[data-delivery-action="${recover ? "recover" : "submit"}"]`)?.focus({ preventScroll: true });
        }
      },
      render: (root, close) => {
        if (!target.current()) { close(); return; }
        return renderDeliveryPanel(root, draft, {
          path: projectPath,
          files: () => target.current() ? this.releaseService.listSelectableFiles(projectPath, projectType) : [],
          focus: el => this.focusProjectControl(el),
          cancel: () => { this.deliveryDrafts.delete(key); close(); },
          submit: async value => {
            await submit(value);
            close();
            try {
              this.services.clearProjectCache(projectPath);
              this.services.timeline.clearCache(projectPath);
              if (target.current()) {
                await this.loadProjectData();
                if (target.current()) this.render();
              }
            } catch (error) {
              console.error("[ProjectConsoleView] 交付记录已保存，刷新失败", error);
              new Notice("交付记录已保存，刷新失败，请重新打开项目，无需重复发布");
            }
          },
        });
      },
    });
  }

  /** 交付物（新版山隐卡片界面，去除重复标题栏，统一固定视口高度与内部滚动） */
  private deliverables(c: HTMLElement) {
    const d = this.data!;
    const releaseCount = d.deliverables.filter((item) => item.format === "zip").length;
    const configuredFolder = this.releaseService.resolveFolder(this.projPath, d.type);

    const toolbar = c.createDiv({ cls: "zd-tab-toolbar" });
    const leftMeta = toolbar.createDiv({ cls: "zd-tab-toolbar__left" });
    leftMeta.createSpan({
      cls: "zd-tab-toolbar__meta",
      text: d.deliverables.length
        ? `共 ${d.deliverables.length} 项 · ${releaseCount} 个发布包`
        : configuredFolder
          ? `发布目录：${configuredFolder.folderName}`
          : "交付物目录配置无效",
    });

    const right = toolbar.createDiv({ cls: "zd-tab-toolbar__right" });
    const recover = right.createEl("button", {
      cls: "zd-tab-toolbar__ghost",
      text: "补登记发布包",
      attr: { type: "button" },
    });
    const target = this.deliveryTarget();
    recover.dataset.deliveryAction = "recover";
    recover.disabled = !target?.current();
    recover.addEventListener("click", () => this.openDeliveryPanel(recover, target, true));

    const submit = right.createEl("button", {
      cls: "zd-tab-toolbar__cta",
      attr: { type: "button" },
    });
    submit.appendChild(svg("plus"));
    submit.createSpan({ text: "提交交付物" });
    submit.dataset.deliveryAction = "submit";
    submit.disabled = !configuredFolder || recover.disabled;
    submit.title = configuredFolder ? `发布到 ${configuredFolder.folderName}` : "交付物目录名称无效，请在设置中修正";
    submit.addEventListener("click", () => {
      if (!configuredFolder) {
        new Notice("请在设置 → 项目子文件夹中修正交付物目录名称");
        return;
      }
      this.openDeliveryPanel(submit, target, false);
    });

    const card = c.createDiv({ cls: "zd-deliv-card" });
    const head = card.createDiv({ cls: "zd-deliv-card__head" });
    head.createSpan({ text: "交付物" });
    head.createSpan({ cls: "zd-deliv-card__col-status", text: "状态" });
    head.createSpan({ cls: "zd-deliv-card__col-act", text: "操作" });

    if (!d.deliverables.length) {
      const empty = card.createDiv({ cls: "zd-deliv-card__empty" });
      const eIcon = empty.createDiv({ cls: "zd-deliv-card__empty-icon", attr: { "aria-hidden": "true" } });
      eIcon.innerHTML = SVG.package;
      empty.createDiv({ cls: "zd-deliv-card__empty-title", text: "还没有交付物" });
      empty.createDiv({
        cls: "zd-deliv-card__empty-sub",
        text: configuredFolder
          ? `点击右上角「提交交付物」将成果封装为 ZIP 并保存至 ${configuredFolder.folderName}`
          : "请在设置 → 项目子文件夹中修正交付物目录名称",
      });
      return;
    }

    const list = card.createDiv({ cls: "zd-deliv-card__list" });
    const statusLabelMap: Record<string, string> = {
      pending: "待制作",
      "in-progress": "制作中",
      done: "已完成",
      exported: "已导出",
      submitted: "已提交",
      confirmed: "已确认",
    };

    for (const item of d.deliverables) {
      const isRelease = item.format === "zip";
      const row = list.createDiv({ cls: "zd-deliv-card__row" });

      const ic = row.createSpan({ cls: "zd-deliv-card__icon", attr: { "aria-hidden": "true" } });
      ic.innerHTML = SVG.package;

      const main = row.createDiv({ cls: "zd-deliv-card__main" });
      const nameRow = main.createDiv({ cls: "zd-deliv-card__name-row" });
      nameRow.createSpan({ cls: "zd-deliv-card__name", text: item.name });
      if (isRelease) {
        nameRow.createSpan({ cls: "zd-deliv-card__tag is-zip", text: "ZIP" });
      }
      if (item.description) {
        const description = main.createDiv({
          cls: "zd-deliv-card__desc zc-row-markdown zc-inline-markdown markdown-preview-view markdown-rendered",
        });
        void MarkdownRenderer.render(this.app, item.description, description, this.projPath, this);
      }
      const meta = main.createDiv({ cls: "zd-deliv-card__meta" });
      if (isRelease) {
        meta.createSpan({ text: `${item.fileCount ?? 0} 个文件` });
        if (item.createdAt) meta.createSpan({ text: fmtDate(item.createdAt) });
      }
      meta.createSpan({ cls: "zd-deliv-card__path", text: item.path, attr: { title: item.path } });

      const rawStatus = String(item.status || "");
      const statusText = isRelease
        ? "已发布"
        : statusLabelMap[rawStatus] || rawStatus || "制作中";
      const statusTone = isRelease || rawStatus === "done" || rawStatus === "confirmed" || rawStatus === "submitted"
        ? "done"
        : rawStatus === "in-progress"
          ? "warn"
          : "default";
      row.createSpan({
        cls: "zd-deliv-card__status",
        text: statusText,
        attr: { "data-tone": statusTone },
      });

      const actions = row.createDiv({ cls: "zd-deliv-card__actions" });
      const open = actions.createEl("button", {
        cls: "zd-deliv-card__act-btn",
        attr: { type: "button", title: isRelease ? "打开 ZIP 文件" : "打开交付物", "aria-label": isRelease ? "打开 ZIP 文件" : "打开交付物" },
      });
      open.appendChild(svg("folder"));
      open.addEventListener("click", () => void this.openRel(item.path));

      if (isRelease) {
        const remove = actions.createEl("button", {
          cls: "zd-deliv-card__act-btn is-danger",
          attr: { type: "button", title: "删除交付物", "aria-label": "删除交付物" },
        });
        remove.disabled = recover.disabled;
        remove.appendChild(svg("trash"));
        remove.addEventListener("click", async () => {
          const projectPath = this.projPath;
          if (!remove.isConnected || !target?.current()) return;
          const isCurrent = target.current;
          if (!await confirmAction(this.app, {
            title: "删除交付物",
            message: `删除“${item.name}”？这会删除项目记录和对应 ZIP，但不会删除任何源文件。`,
            confirmText: "删除",
          })) return;
          if (!isCurrent()) {
            new Notice("项目已切换或移动，请刷新后重试");
            return;
          }
          remove.disabled = true;
          try {
            await this.releaseService.deleteArchive(projectPath, d.type, item, target);
          } catch (error) {
            remove.disabled = false;
            new Notice("删除未完成，项目记录已保留：" + String(error));
            return;
          }
          let recordSaved = false;
          try {
            recordSaved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
              if (!isCurrent() || latest.archived || latest.status === "archived" || latest.type !== target.projectType ||
                  (latest.projectId ?? null) !== target.projectId) return false;
              const matches = latest.deliverables.filter(candidate => item.id ? candidate.id === item.id
                : candidate.path === item.path && candidate.name === item.name && candidate.createdAt === item.createdAt);
              if (matches.length !== 1 || matches[0].path !== item.path || matches[0].name !== item.name) return false;
              latest.deliverables = latest.deliverables.filter(candidate => candidate !== matches[0]);
            });
          } catch (error) {
            console.error("[ProjectConsoleView] 交付物记录删除失败", error);
          }
          if (!recordSaved) {
            if (isCurrent()) remove.disabled = false;
            new Notice("ZIP 已移入回收站，但记录保存失败；请刷新后核对，必要时从回收站恢复 ZIP");
            return;
          }
          this.services.clearProjectCache(projectPath);
          this.services.timeline.clearCache(projectPath);
          if (!isCurrent()) {
            new Notice("交付物已删除，但项目位置已变化；请重新打开项目核对");
            return;
          }
          try {
            await this.loadProjectData();
            if (isCurrent()) this.render();
          } catch (error) {
            console.error("[ProjectConsoleView] 交付物已删除，刷新失败", error);
            new Notice("交付物已删除，页面刷新失败，请重新打开项目；无需重复点击");
            return;
          }
          new Notice(`已删除交付物：${item.name}`);
        });
      }
    }
  }

  private loadExpandedDirs(projectPath: string): Set<string> {
    try {
      const raw = this.app.loadLocalStorage?.("zendian:expanded-dirs");
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const list = (raw as Record<string, unknown>)[projectPath];
        if (Array.isArray(list)) {
          return new Set(list.filter((item): item is string => typeof item === "string"));
        }
      }
    } catch {
      // ignore storage errors
    }
    return new Set();
  }

  private saveExpandedDirs(projectPath: string, paths: Set<string>): void {
    try {
      const raw = this.app.loadLocalStorage?.("zendian:expanded-dirs");
      const map: Record<string, string[]> =
        raw && typeof raw === "object" && !Array.isArray(raw)
          ? { ...(raw as Record<string, string[]>) }
          : {};
      map[projectPath] = Array.from(paths).slice(0, 200);
      this.app.saveLocalStorage?.("zendian:expanded-dirs", map);
    } catch {
      // ignore storage errors
    }
  }

  /** 项目文件 / 课程资源（去除重复标题，目录树与最近修改统一山隐风格） */
  private files(c: HTMLElement) {
    const projectPath = this.projPath;
    const fs = this.recent(Number.MAX_SAFE_INTEGER);
    if (!fs.length) {
      const e = c.createDiv({ cls: "zc-empty" });
      e.createDiv({ cls: "zc-empty-icon" }).innerHTML = SVG.fileStack;
      e.createDiv({ cls: "zc-empty-title", text: "暂无文件" });
      return;
    }

    const toolbar = c.createDiv({ cls: "zd-tab-toolbar" });
    const seg = toolbar.createDiv({ cls: "zd-tab-seg", attr: { role: "group", "aria-label": "资源视图切换" } });
    const modes: Array<{ id: "tree" | "recent"; label: string }> = [
      { id: "tree", label: "目录树" },
      { id: "recent", label: "最近修改" },
    ];
    for (const mode of modes) {
      const btn = seg.createEl("button", {
        cls: `zd-tab-seg__btn${this.fileViewMode === mode.id ? " is-active" : ""}`,
        text: mode.label,
        attr: { type: "button", "aria-pressed": String(this.fileViewMode === mode.id) },
      });
      btn.addEventListener("click", () => {
        if (this.fileViewMode === mode.id) return;
        this.fileViewMode = mode.id;
        c.empty();
        this.files(c);
      });
    }

    const searchWrap = toolbar.createDiv({ cls: "zd-tab-search" });
    const sIcon = searchWrap.createSpan({ cls: "zd-tab-search__icon", attr: { "aria-hidden": "true" } });
    sIcon.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m16.6 16.6 4.4 4.4"/></svg>`;
    const search = searchWrap.createEl("input", {
      cls: "zd-tab-search__input",
      attr: { type: "search", placeholder: "搜索文件名或相对路径…", "aria-label": "搜索项目文件" },
    });

    const host = c.createDiv({ cls: this.fileViewMode === "tree" ? "zc-dir-tree-host" : "zd-recent-files-host" });

    const savedExpanded = this.loadExpandedDirs(projectPath);
    if (!this.expandedDirPaths.has(projectPath)) {
      this.expandedDirPaths.set(projectPath, savedExpanded);
    }
    const expanded = this.expandedDirPaths.get(projectPath)!;

    const renderFiles = () => {
      const query = search.value;
      if (this.fileViewMode === "tree") {
        const nodes = buildProjectDirectoryNodes({
          files: fs,
          projectPath,
          expandedPaths: expanded,
          query,
          formatTime: relTime,
          onToggleFolder: (folderRelPath) => {
            if (expanded.has(folderRelPath)) expanded.delete(folderRelPath);
            else expanded.add(folderRelPath);
            this.saveExpandedDirs(projectPath, expanded);
            renderFiles();
          },
          onOpenFile: (filePath) => {
            void this.openRel(filePath);
          },
        });
        renderProjectDirectoryTree(host, {
          title: "项目目录",
          nodes,
          columnLabels: {
            name: "文件 / 目录",
            status: "",
            meta: "数量 / 修改",
            action: "",
          },
          emptyText: query.trim() ? "没有匹配的文件" : "暂无可浏览的项目目录",
        });
        return;
      }

      // 新版山隐「最近修改」卡片列表（与目录树同一边框、圆角、表头与字号体系）
      host.empty();
      const needle = query.trim().toLocaleLowerCase();
      const filtered = needle
        ? fs.filter((file) => file.path.toLocaleLowerCase().includes(needle))
        : fs;

      const card = host.createDiv({ cls: "zd-recent-files" });
      const head = card.createDiv({ cls: "zd-recent-files__head" });
      head.createSpan({ text: "文件" });
      head.createSpan({ text: "修改时间" });

      if (!filtered.length) {
        card.createDiv({ cls: "zd-recent-files__empty", text: "没有匹配的文件" });
        return;
      }

      const list = card.createDiv({ cls: "zd-recent-files__list" });
      for (const f of filtered.slice(0, 200)) {
        const rel = f.path.startsWith(projectPath + "/") ? f.path.slice(projectPath.length + 1) : f.path;
        const slashIdx = rel.lastIndexOf("/");
        const relDir = slashIdx >= 0 ? rel.slice(0, slashIdx) : "";
        const row = list.createEl("button", {
          cls: "zd-recent-files__row",
          attr: { type: "button", title: rel },
        });
        const ic = row.createSpan({ cls: "zd-recent-files__icon", attr: { "aria-hidden": "true" } });
        ic.innerHTML = SVG.fileText;
        const copy = row.createSpan({ cls: "zd-recent-files__copy" });
        copy.createSpan({ cls: "zd-recent-files__name", text: f.name });
        if (relDir) {
          copy.createSpan({ cls: "zd-recent-files__dir", text: relDir });
        }
        row.createSpan({ cls: "zd-recent-files__time", text: relTime(f.mtime) });
        row.addEventListener("click", () => void this.openRel(f.path));
      }
      if (filtered.length > 200) {
        card.createDiv({
          cls: "zd-recent-files__more",
          text: `仅显示前 200 项（共 ${filtered.length} 项），请输入关键词缩小范围或切换到目录树`,
        });
      }
    };

    search.addEventListener("input", renderFiles);
    renderFiles();
  }

  /** 右侧近期活动 */
  private toDisplayPriority(priority: Task["priority"]): import("./types").TaskPriority | undefined {
    const map = { urgent: "P0", high: "P1", medium: "P2", low: "P3" } as const;
    return priority ? map[priority] : undefined;
  }

  private toStoragePriority(priority: import("./types").TaskPriority | undefined): Task["priority"] {
    const map = { P0: "urgent", P1: "high", P2: "medium", P3: "low" } as const;
    return priority ? map[priority] : undefined;
  }

  private async openRel(rel: string) {
    const direct = this.app.vault.getAbstractFileByPath(rel);
    const f = direct instanceof TFile
      ? direct
      : this.app.vault.getAbstractFileByPath(`${this.projPath}/${rel}`);
    if (f instanceof TFile) await this.app.workspace.getLeaf(false).openFile(f);
  }

  /** 版本历史（单轨本地 Git 检查点引擎，去除重复的旧顶部标题栏） */
  private async versions(c: HTMLElement): Promise<void> {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const body = c.createDiv({ cls: "zc-versions-unified" });
    await this.renderProjectGitSection(body, projectPath, epoch);
  }

  private openVersionAction(trigger: HTMLElement, kind: VersionAction, commit?: ProjectGitCommit): void {
    const { projectPath, projectId, current } = this.projectPanelContext();
    const file = this.file;
    const homePath = file?.path;
    const data = this.data;
    if (!file || !homePath || !data || !trigger.isConnected || !current()) return;
    const enabled = () => this.settingsManager?.getSettings().homepage.gitEnabled !== false;
    const valid = () => current() && enabled() && this.file === file && file.path === homePath &&
      this.app.vault.getAbstractFileByPath(homePath) === file && isDirectVaultFile(this.app, homePath) && !this.data?.archived && this.data?.status !== "archived";
    if (!valid()) { new Notice("项目已归档或 Git 已停用，当前仅可查看历史"); return; }
    const key = JSON.stringify(["version", projectPath, projectId, kind]);
    if (this.versionSaving.has(key)) { new Notice("正在保存，请稍候"); return; }
    const draft: VersionDraft = this.versionDrafts.get(key) ?? {
      name: "", text: kind === "rules" ? (data.gitIgnore ?? []).join("\n") : "", base: [...(data.gitIgnore ?? [])],
    };
    if (kind !== "restore") this.versionDrafts.set(key, draft);
    const matches = (latest: ProjectConsoleData) => !latest.archived && latest.status !== "archived" &&
      (latest.projectId ?? null) === projectId && (kind === "restore" ||
        JSON.stringify(latest.gitIgnore ?? []) === JSON.stringify(draft.base));
    const guard = async () => {
      if (!valid()) return false;
      const { projects } = await new ProjectRegistry(this.app).discover();
      const entry = projects.find(p => p.homePath === homePath && p.folderPath === projectPath);
      return valid() && !!entry && ["ready", "legacy"].includes(entry.state) && matches(entry.data);
    };
    const options = {
      guard, home: { path: homePath.slice(projectPath.length + 1), projectId },
      defaultIgnore: parseGitIgnoreList(this.settingsManager?.getSettings().homepage.gitDefaultIgnore),
    };
    const spec = versionForms[kind];
    void this.projectPanels.open(this.app, {
      key, title: spec.title, trigger, newWindow: this.shouldOpenPanelsInNewWindow(),
      size: { width: kind === "restore" ? 488 : 448, height: spec.height },
      render: (root, close) => {
        if (!valid()) { close(); return; }
        renderVersionAction(root, kind, draft, {
          path: projectPath, commit, focus: el => this.focusProjectControl(el),
          cancel: () => { this.versionDrafts.delete(key); close(); },
          preview: async () => {
            if (!commit || !await guard()) throw new Error("项目已变化，请重新打开版本页");
            return this.projectGitService.previewRestore(projectPath, commit.hash, options);
          },
          submit: async preview => {
            if (this.versionSaving.has(key)) throw new Error("正在保存，请稍候");
            this.versionSaving.add(key);
            try {
              if (!await guard()) throw new Error("项目已切换或移动、已归档或规则已变化，请取消后重新核对");
              let message: string;
              if (kind === "rules") {
                const patterns = parseGitIgnoreList(draft.text);
                const result = await this.projectGitService.saveIgnoreRules(projectPath, { ...options, gitIgnore: patterns }, async () => {
                  if (JSON.stringify(patterns) === JSON.stringify(draft.base)) return true;
                  const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, latest => {
                    if (!valid() || !matches(latest)) return false;
                    latest.gitIgnore = patterns.length ? patterns : undefined;
                  });
                  if (saved) draft.base = patterns;
                  return saved;
                });
                if (!result.ok) throw new Error(result.reason);
                message = "忽略规则已保存并同步到 .gitignore";
              } else if (kind === "create") {
                const result = await this.projectGitService.commitCheckpoint(projectPath, draft.name, {
                  ...options, notes: draft.text, gitIgnore: draft.base,
                });
                if (!result.ok) throw new Error(result.message);
                message = result.message;
              } else {
                if (!commit || !preview || commit.hash !== preview.hash) throw new Error("请重新预览检查点");
                const result = await this.projectGitService.restoreToCommit(projectPath, commit.hash, {
                  ...options, preview, beforeRestore: paths => {
                    for (const path of paths) this.activityLog?.markAutomatedPath(projectPath + "/" + path, 8000);
                  },
                });
                if (!result.ok) throw new Error(result.message);
                message = result.message;
              }
              this.versionDrafts.delete(key);
              close();
              new Notice(message);
              try {
                this.services.clearProjectCache(projectPath);
                this.services.timeline.clearCache(projectPath);
                if (!current()) return;
                await this.loadProjectData();
                if (current() && this.tab === "versions") {
                  const active = trigger.ownerDocument.activeElement;
                  if (active === trigger || active === trigger.ownerDocument.body) this.versionFocus = kind;
                  this.render();
                }
              } catch { new Notice("已保存，刷新失败，请重新打开版本页"); }
            } finally { this.versionSaving.delete(key); }
          },
        });
      },
    });
  }

  /** 列表与差异保留在版本页，只有写入操作打开二级面板。 */
  private async renderProjectGitSection(
    body: HTMLElement,
    projectPath: string,
    epoch: number,
  ): Promise<void> {
    const loading = body.createDiv({ cls: "zc-loading", text: "读取当前项目检查点记录..." });
    const state = await this.projectGitService.getProjectState(projectPath, { archived: this.data?.archived || this.data?.status === "archived" });
    if (!body.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
    loading.remove();

    if (!state.available) {
      body.createDiv({ cls: "zc-snapshot-meta", text: state.reason || "当前平台不支持本地 Git" });
      return;
    }

    const pendingFiles: ProjectGitChangedFile[] =
      state.pendingFiles ??
      Array.from(new Set([...state.stagedFiles, ...state.unstagedFiles])).map((path) => ({ path, status: "M" as const }));
    const disabled = this.settingsManager?.getSettings().homepage.gitEnabled === false;
    const readOnly = state.archived || disabled;
    const pendingCount = pendingFiles.length;

    const panelHost = body.createDiv({ cls: "zc-version-history-host" });
    const diffCache = new Map<string, VersionDiffPreview | undefined>();
    let renderToken = 0;

    const buildEntries = (): VersionEntry[] => {
      const list: VersionEntry[] = [];
      if (!state.archived && pendingCount > 0) {
        const isExpanded = this.selectedGitCommit === "__staged__";
        list.push({
          id: "__staged__",
          title: `待提交改动（${pendingCount}）`,
          timestamp: state.unstagedFiles.length > 0 ? "正在自动暂存…" : "已全部暂存，等待提交",
          source: "auto",
          sourceLabel: "工作区",
          recoverable: false,
          selected: isExpanded,
          expanded: isExpanded,
          files: isExpanded
            ? pendingFiles.map((f) => ({
                path: f.path,
                status: f.status,
                selected: this.selectedGitFile === f.path,
                onSelect: () => {
                  this.selectedGitCommit = "__staged__";
                  this.selectedGitFile = f.path;
                  void updateInPlace();
                },
              }))
            : undefined,
          onSelect: () => {
            if (this.selectedGitCommit === "__staged__") {
              this.selectedGitCommit = null;
              this.selectedGitFile = null;
            } else {
              this.selectedGitCommit = "__staged__";
              this.selectedGitFile = pendingFiles[0]?.path ?? null;
            }
            void updateInPlace();
          },
        });
      }
      for (const commit of state.commits) {
        const isExpanded = this.selectedGitCommit === commit.hash;
        const commitFiles = isExpanded ? this.gitCommitFilesCache.get(commit.hash) : undefined;
        list.push({
          id: commit.hash,
          title: commit.message,
          timestamp: new Date(commit.timestamp).toLocaleString(),
          path: commit.body ? `${commit.shortHash} · ${commit.body}` : commit.shortHash,
          source: "manual",
          sourceLabel: "检查点",
          recoverable: !readOnly,
          selected: isExpanded,
          expanded: isExpanded,
          filesLoading: isExpanded && !commitFiles,
          files: commitFiles?.map((f) => ({
            path: f.path,
            status: f.status,
            selected: this.selectedGitFile === f.path,
            onSelect: () => {
              this.selectedGitCommit = commit.hash;
              this.selectedGitFile = f.path;
              void updateInPlace();
            },
          })),
          onSelect: () => {
            if (this.selectedGitCommit === commit.hash) {
              this.selectedGitCommit = null;
              this.selectedGitFile = null;
            } else {
              this.selectedGitCommit = commit.hash;
              const cached = this.gitCommitFilesCache.get(commit.hash);
              this.selectedGitFile = cached?.[0]?.path ?? null;
            }
            void updateInPlace();
          },
        });
      }
      return list;
    };

    const paint = (diff?: VersionDiffPreview) => {
      if (!panelHost.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      // 保留列表与 Diff 内部滚动位置，避免点击文件时闪动和回顶
      const prevListScroll = panelHost.querySelector<HTMLElement>(".zd-ver-panel__list-col")?.scrollTop ?? 0;
      const prevDiffScroll = panelHost.querySelector<HTMLElement>(".zd-ver-panel__diff-col")?.scrollTop ?? 0;
      const focused = panelHost.ownerDocument.activeElement as HTMLElement | null;
      const action = focused && panelHost.contains(focused) ? focused.dataset.versionAction : null;
      if (action === "create" || action === "rules" || action === "restore") this.versionFocus = action;
      renderVersionHistoryPanel(panelHost, {
        title: "项目检查点（Git）",
        scopeNote: state.archived
          ? "已归档冻结 · 历史只读保留"
          : pendingCount > 0
            ? `已暂存 ${state.stagedFiles.length} 个 · 待提交`
            : "与最新检查点一致",
        entries: buildEntries(),
        diff,
        externalGuidance: disabled ? "本地 Git 检查点已停用，已有历史仅供查看。" : state.archived
          ? "项目已归档冻结，已暂停自动暂存与提交。点击右上角「取消归档」即可恢复管理。"
          : "仅本地独立 Git 管理（无分支，自动忽略默认临时与压缩包文件）；改完自动暂存，点击「新建检查点」手动提交。",
        headerActions: readOnly
          ? undefined
          : [
              {
                label: "忽略规则",
                onClick: trigger => this.openVersionAction(trigger, "rules"),
              },
            ],
        onCreateCheckpoint: readOnly ? undefined : trigger => this.openVersionAction(trigger, "create"),
      });
      if (this.versionFocus) {
        const button = panelHost.querySelector<HTMLElement>(`[data-version-action="${this.versionFocus}"]`);
        if (button) {
          this.versionFocus = undefined;
          const active = panelHost.ownerDocument.activeElement;
          if (active === panelHost.ownerDocument.body || panelHost.contains(active)) button.focus({ preventScroll: true });
        }
      }
      const nextList = panelHost.querySelector<HTMLElement>(".zd-ver-panel__list-col");
      const nextDiff = panelHost.querySelector<HTMLElement>(".zd-ver-panel__diff-col");
      if (nextList) nextList.scrollTop = prevListScroll;
      if (nextDiff) nextDiff.scrollTop = prevDiffScroll;
    };

    const updateInPlace = async () => {
      const myToken = ++renderToken;
      const activeCommit = this.selectedGitCommit;
      const activeFile = this.selectedGitFile;
      // 先立即用缓存状态更新选中态与展开态，绝不清空整个 Tab 导致闪烁
      const immediateKey = `${activeCommit ?? ""}::${activeFile ?? ""}`;
      paint(activeCommit ? diffCache.get(immediateKey) : undefined);

      if (activeCommit && activeCommit !== "__staged__" && !this.gitCommitFilesCache.has(activeCommit)) {
        const files = await this.projectGitService.getCommitChangedFiles(projectPath, activeCommit);
        if (myToken !== renderToken || !panelHost.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
        this.gitCommitFilesCache.set(activeCommit, files);
        if (!this.selectedGitFile && files.length > 0) {
          this.selectedGitFile = files[0].path;
        }
        paint(diffCache.get(`${activeCommit}::${this.selectedGitFile ?? ""}`));
      }

      if (!this.selectedGitCommit) return;
      const targetHash = this.selectedGitCommit === "__staged__" ? undefined : this.selectedGitCommit;
      const resolvedFile = this.selectedGitFile ?? undefined;
      const cacheKey = `${this.selectedGitCommit}::${resolvedFile ?? ""}`;
      if (diffCache.has(cacheKey)) {
        paint(diffCache.get(cacheKey));
        return;
      }

      const selectedCommit = this.selectedGitCommit !== "__staged__"
        ? state.commits.find((item) => item.hash === this.selectedGitCommit)
        : undefined;
      const d = await this.projectGitService.getProjectDiff(projectPath, targetHash, resolvedFile);
      if (myToken !== renderToken || !panelHost.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      const nextDiff: VersionDiffPreview | undefined = d.available
        ? {
            leftLabel: "上一检查点",
            rightLabel: `${d.label}（+${d.added} / -${d.removed}）`,
            lines: d.preview.map((line) => ({ kind: line.kind === "same" ? "context" : line.kind, text: line.text })),
            identical: d.preview.length === 0,
            truncated: d.truncated,
            onRestorePreview: selectedCommit && !readOnly
              ? trigger => this.openVersionAction(trigger, "restore", selectedCommit)
              : undefined,
          }
        : undefined;
      diffCache.set(cacheKey, nextDiff);
      paint(nextDiff);
    };

    void updateInPlace();
  }

  /** 数据可视化（旧底部折叠热力图已移除，保留方法签名避免外部引用断裂） */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public async analytics(c: HTMLElement) {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const shell = this.createPanelShell(c, {
      eyebrow: "项目脉搏",
      title: "数据",
      meta: "趋势与活跃度",
      className: "zc-analytics-heading",
    });
    shell.body.addClass("zc-analytics-scroll");
    const container = shell.body.createDiv({ cls: "zc-analytics-container" });

    const loading = container.createDiv({ cls: "zc-analytics-state" });
    const loadingIcon = loading.createDiv({ cls: "zc-analytics-state-icon" });
    loadingIcon.innerHTML = SVG.target;
    loading.createDiv({ cls: "zc-analytics-state-title", text: "正在整理项目数据" });
    loading.createDiv({ cls: "zc-analytics-state-copy", text: "任务趋势和年度活跃度即将就绪" });

    try {
      // 并行加载数据
      const [trend, heatmap, stats] = await Promise.all([
        this.services.statistics.getActivityTrend(projectPath, 30),
        this.services.timeline.getActivityHeatmap(projectPath, 365),
        this.services.statistics.getTaskStatistics(projectPath),
      ]);

      if (!container.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;

      // 移除加载提示
      loading.remove();

      // 概览卡片
      this.renderOverviewCards(container, stats);

      const visuals = container.createDiv({ cls: "zc-analytics-visuals" });
      const controls = container.createDiv({ cls: "zc-analytics-switch", attr: { role: "group", "aria-label": "选择活动图表" } });
      const choices: Array<["heatmap" | "trend", string]> = [["heatmap", "活动热力图"], ["trend", "活动趋势"]];
      const buttons = choices.map(([key, label]) => {
        const button = controls.createEl("button", { text: label, attr: { type: "button" } });
        button.addEventListener("click", () => { if (this.analyticsView !== key) { this.analyticsView = key; renderVisual(); } });
        return { key, button };
      });
      const renderVisual = () => {
        this.disposeHeatmap();
        visuals.empty();
        for (const { key, button } of buttons) {
          button.toggleClass("is-active", this.analyticsView === key);
          button.setAttribute("aria-pressed", String(this.analyticsView === key));
        }
        if (this.analyticsView === "heatmap") this.renderHeatmap(visuals, heatmap);
        else this.renderTrendChart(visuals, trend);
      };
      container.insertBefore(controls, visuals);
      renderVisual();

    } catch (error) {
      if (!container.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      loading.remove();
      const errorEl = container.createDiv({ cls: "zc-analytics-state is-error" });
      const errorIcon = errorEl.createDiv({ cls: "zc-analytics-state-icon" });
      errorIcon.innerHTML = SVG.fileStack;
      errorEl.createDiv({ cls: "zc-analytics-state-title", text: "无法加载项目数据" });
      errorEl.createDiv({ cls: "zc-analytics-state-copy", text: "请确认项目主页可读，然后重新打开项目重试" });
      console.error("[ProjectConsoleView] 数据加载失败:", error);
    }
  }

  /** 渲染概览卡片 */
  private renderOverviewCards(container: HTMLElement, stats: TaskStatistics) {
    const cards = container.createDiv({ cls: "zc-analytics-cards" });

    const items: Array<{
      label: string;
      value: string;
      icon: keyof typeof SVG;
      warning?: boolean;
    }> = [
      { label: "总任务", value: String(stats.total), icon: "fileStack" },
      { label: "已完成", value: String(stats.completed), icon: "checkCircle" },
      { label: "进行中", value: String(stats.pending), icon: "clock" },
      { label: "完成率", value: `${stats.completionRate.toFixed(1)}%`, icon: "target" },
      { label: "逾期", value: String(stats.overdue), icon: "flag", warning: stats.overdue > 0 },
    ];

    for (const item of items) {
      const card = cards.createDiv({ cls: "zc-analytics-card" });
      if (item.warning) {
        card.addClass("zc-analytics-card-warning");
      }

      const icon = card.createDiv({ cls: "zc-analytics-card-icon" });
      icon.innerHTML = SVG[item.icon];

      const content = card.createDiv({ cls: "zc-analytics-card-content" });
      content.createDiv({ cls: "zc-analytics-card-value", text: item.value });
      content.createDiv({ cls: "zc-analytics-card-label", text: item.label });
    }
  }

  /** 渲染趋势图 */
  private renderTrendChart(container: HTMLElement, trend: Array<{ date: string; count: number }>) {
    const section = container.createDiv({ cls: "zc-analytics-section zc-analytics-trend" });
    const heading = section.createDiv({ cls: "zc-analytics-section-heading" });
    heading.createDiv({ cls: "zc-analytics-section-title", text: "活动趋势" });
    heading.createDiv({ cls: "zc-analytics-section-copy", text: "最近 30 天的项目变更次数" });

    const chartContainer = section.createDiv({ cls: "zc-chart-container" });
    const palette = this.getAnalyticsPalette();

    // 准备数据
    const labels = trend.map((d) => {
      const date = new Date(d.date);
      return `${date.getMonth() + 1}/${date.getDate()}`;
    });
    const data = trend.map((d) => d.count);

    // 创建折线图
    this.trendChart = new LineChart(chartContainer, {
      labels,
      datasets: [{
        label: "活动次数",
        data,
        color: palette.accent,
        fillColor: palette.accent,
      }],
    }, {
      width: 640,
      height: 190,
      padding: { top: 12, right: 12, bottom: 30, left: 36 },
      showLegend: false,
      showGrid: true,
      showTooltip: true,
      animate: true,
      pointRadius: 2,
      pointHoverRadius: 4,
    });
  }

  /** 渲染热力图 */
  private renderHeatmap(container: HTMLElement, heatmap: Map<string, number>) {
    const section = container.createDiv({
      cls: "zc-analytics-section zc-analytics-heatmap homepage-rhythm-card",
    });
    const heading = section.createDiv({ cls: "zc-analytics-section-heading" });
    heading.createDiv({ cls: "zc-analytics-section-title", text: "活动热力图" });
    heading.createDiv({ cls: "zc-analytics-section-copy", text: "最近 365 天的持续投入节奏" });
    const data = Array.from(heatmap.entries()).map(([date, value]) => ({
      date,
      value,
    }));
    const activeDays = data.filter((day) => day.value > 0).length;
    const activityTotal = data.reduce((sum, day) => sum + day.value, 0);

    this.disposeHeatmap();
    this.heatmapCleanup = mountActivityHeatmap(section, data, {
      tooltipUnit: "次活动",
      summary: [
        { label: "活跃天数", value: activeDays, unit: "近一年" },
        { label: "活动总量", value: activityTotal, unit: "次" },
      ],
    });
  }

  private getAnalyticsPalette(): { accent: string } {
    const styles = getComputedStyle(document.body);
    const hue = styles.getPropertyValue("--accent-h").trim() || "220";
    const saturation = styles.getPropertyValue("--accent-s").trim() || "70%";
    const lightness = styles.getPropertyValue("--accent-l").trim() || "52%";
    return {
      accent: `hsl(${hue} ${saturation} ${lightness})`,
    };
  }

  private disposeHeatmap(): void {
    this.heatmapCleanup?.();
    this.heatmapCleanup = null;
    this.trendChart?.destroy();
    this.trendChart = null;
  }

  private async renderIcon(el: HTMLElement, id: string): Promise<void> {
    const projectPath = this.projPath;
    const projectFile = this.file;
    const epoch = this.fileEpoch;
    const customIcons = this.settingsManager.getSettings().iconSystem.customIcons;
    const customIcon = customIcons[projectPath] || customIcons[projectFile?.path || ""];
    const iconId = customIcon || id;
    let icon = await resolveIconSvg(this.app, iconId || "lucide-folder");
    if (!el.isConnected || epoch !== this.fileEpoch || projectPath !== this.projPath || projectFile !== this.file) return;

    el.empty();
    if (icon) {
      el.appendChild(icon);
    } else {
      el.innerHTML = SVG.folder;
      icon = el.querySelector("svg");
    }

    if (icon) {
      icon.classList.add("zc-project-title-svg");
      icon.setAttribute("aria-hidden", "true");
      icon.removeAttribute("width");
      icon.removeAttribute("height");

      // Border/Phycat 对内联 SVG 有全局规则；将项目图标转为元素级蒙版变量，
      // 由 CSS 负责着色，避免图标被主题级 SVG 样式隐藏。
      const iconData = encodeURIComponent(icon.outerHTML);
      el.style.setProperty(
        "--zc-project-icon-mask",
        `url("data:image/svg+xml,${iconData}")`,
      );
    }

    el.dataset.iconId = iconId || "lucide-folder";
  }

}
