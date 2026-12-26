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
import { renderTaskDetailDrawer, type TaskDetailDraft } from "./components/TaskDetailDrawer";
import {
  fromDrawerPriority,
  projectFullProjectTimeline,
  projectMonthCalendar,
  projectTaskList,
  toDrawerPriority,
  type TaskListFilterKey,
  type TimelineZoomScale,
} from "./services/task-views";
import { renderProjectTimelineView } from "./components/ProjectTimelineView";
import { TaskDrawerModal } from "./TaskDrawerModal";
import { isTaskScheduleValid } from "../services/task-schedule";
import {
  renderProjectOverviewPanel,
  type OverviewMainCard,
  type OverviewPlanBar,
  type OverviewPlanGantt,
  type OverviewResourceItem,
  type OverviewRichRow,
  type OverviewSideCard,
  type OverviewStatsSummary,
  type ProjectCategoryKind,
  type ProjectOverviewPanelModel,
} from "./components/ProjectOverviewPanel";
import { renderProjectFormPanel, type ProjectFormDraft } from "./components/ProjectFormPanel";
import { renderSearchResultsPanel, type SearchHitKind as PanelSearchKind } from "./components/SearchResultsPanel";
import { searchWorkspaceContent, type SearchHit } from "./services/search-service";
import { ExternalFolderService, type ResolvedExternalFolder } from "./services/external-folder-service";
import { detectProjectCategoryKind } from "./services/project-overview-service";
import { applyProjectTagChanges, previewProjectTagChanges, type ProjectTagPlan } from "./services/project-tag-service";
import { parseGitIgnoreList, ProjectGitService } from "./services/project-git-service";
import { archiveProject, computeArchiveTargetPath, unarchiveProject } from "./services/project-archive-service";
import { changeProjectStage } from "./services/project-stage";
import { projectFileStem } from "../utils/project-path";
import type { ActivityLogService } from "../services/ActivityLogService";
import { TaskEditModal } from "./TaskEditModal";
/**
 * ProjectConsoleView — 项目控制台视图（仪表盘风格）
 */

import { FileView, ItemView, type WorkspaceLeaf, type App, TFile, TFolder, Menu, Modal, Setting, Notice, MarkdownRenderer } from "obsidian";
import type {
  ProjectConsoleData,
  ProjectConsoleTask,
  ProjectRecentFile,
} from "./types";
import { getProjectTypeColor } from "./project-categories";
import {
  calculateProjectProgress,
  PROJECT_STATUS_OPTIONS,
  getProjectStatusOption,
  normalizeProjectStatus,
  normalizeStatusBeforePause,
  type ProjectStatus,
} from "./project-status";
import { getServiceManager } from "./services";
import type { ServiceManager, ProjectStatistics, ProjectHealth, ProjectCheckpoint } from "./services";
import { LineChart } from "./components/charts";
import { mountActivityHeatmap } from "./components/ActivityHeatmap";
import type { Task } from "../services/TaskSyncService";
import { TaskSyncService } from "../services/TaskSyncService";
import type { DataChangeCallback, TaskStatistics, TimelineEvent } from "./services/types";
import { renderTaskPriorityLabel } from "./components/TaskPriorityLabel";
import { createTaskSchedulePicker } from "./components/TaskSchedulePicker";
import type { SettingsManager } from "../core/settings-manager";
import type { EventBus } from "../core/event-bus";
import { Events } from "../core/event-bus";
import { DeliverableReleasePendingRecordError, DeliverableReleaseService } from "./services/DeliverableReleaseService";
import { ProjectRegistry } from "./services/ProjectRegistry";
import {
  getProjectSystemDirectory,
  LEGACY_PROJECT_CONSOLE_FOLDER,
} from "./services/ProjectHomeFileResolver";
import { formatDate } from "../utils/date";
import { openPopoutForm } from "../ui/popout-form";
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

class DeliverableFilePickerModal extends Modal {
  private selected: Set<string>;

  constructor(
    app: App,
    private projectPath: string,
    private files: TFile[],
    initial: string[],
    private onConfirm: (paths: string[]) => void,
  ) {
    super(app);
    this.selected = new Set(initial);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    this.modalEl.addClass("zc-release-picker-modal");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "选择交付文件" });
    contentEl.createDiv({ cls: "zc-release-modal-hint", text: "ZIP 内为扁平文件合集；同名文件不能同时提交。" });
    const search = contentEl.createEl("input", {
      cls: "zc-release-search",
      type: "search",
      placeholder: "搜索文件名或路径",
    });
    const list = contentEl.createDiv("zc-release-file-list");
    const count = contentEl.createSpan("zc-release-selected-count");

    const render = (): void => {
      list.empty();
      const query = search.value.trim().toLocaleLowerCase();
      const visible = this.files.filter((file) => file.path.toLocaleLowerCase().includes(query));
      for (const file of visible) {
        const row = list.createEl("label", { cls: "zc-release-file-option" });
        const checkbox = row.createEl("input", { type: "checkbox" });
        checkbox.checked = this.selected.has(file.path);
        const copy = row.createDiv("zc-release-file-copy");
        copy.createSpan({ cls: "zc-release-file-name", text: file.name });
        copy.createSpan({
          cls: "zc-release-file-path",
          text: file.path.startsWith(`${this.projectPath}/`)
            ? file.path.slice(this.projectPath.length + 1)
            : file.path,
        });
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) this.selected.add(file.path);
          else this.selected.delete(file.path);
          count.textContent = `已选择 ${this.selected.size} 个文件`;
        });
      }
      if (!visible.length) list.createDiv({ cls: "zc-empty-sub", text: "没有匹配的文件" });
      count.textContent = `已选择 ${this.selected.size} 个文件`;
    };
    search.addEventListener("input", render);
    render();

    const actions = contentEl.createDiv("zc-release-modal-actions");
    const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", {
      cls: "mod-cta",
      text: "确认选择",
      attr: { type: "button" },
    });
    confirm.addEventListener("click", () => {
      this.onConfirm([...this.selected]);
      this.close();
    });
    window.setTimeout(() => search.focus(), 0);
  }
}

class SubmitDeliverableModal extends Modal {
  private releaseName = "";
  private description = "";
  private selectedPaths: string[] = [];
  private selectedEl!: HTMLElement;
  private submitButton!: HTMLButtonElement;

  constructor(
    app: App,
    private projectPath: string,
    private projectType: string,
    private releaseService: DeliverableReleaseService,
    private onSubmit: (name: string, description: string, paths: string[]) => Promise<void>,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    this.modalEl.addClass("zc-release-submit-modal");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "提交交付物" });
    contentEl.createDiv({
      cls: "zc-release-modal-hint",
      text: "选择的文件会复制到一个不可编辑的 ZIP 发布包，源文件不会受到影响。",
    });
    new Setting(contentEl)
      .setName("发布名称")
      .setDesc("将作为 ZIP 文件名，例如 v1.0-主页重构")
      .addText((text) => text
        .setPlaceholder("v1.0-发布名称")
        .onChange((value) => {
          this.releaseName = value;
          this.updateSubmitState();
        }));
    new Setting(contentEl)
      .setName("介绍")
      .setDesc("说明这个阶段完成了什么")
      .addTextArea((text) => text
        .setPlaceholder("发布说明")
        .onChange((value) => { this.description = value; }));

    const fileSection = contentEl.createDiv("zc-release-files-section");
    const fileHeader = fileSection.createDiv("zc-release-files-header");
    fileHeader.createDiv({ cls: "zc-release-files-title", text: "交付文件" });
    const choose = fileHeader.createEl("button", {
      text: "选择文件",
      attr: { type: "button" },
    });
    choose.addEventListener("click", () => {
      const files = this.releaseService.listSelectableFiles(this.projectPath, this.projectType);
      new DeliverableFilePickerModal(this.app, this.projectPath, files, this.selectedPaths, (paths) => {
        this.selectedPaths = paths;
        this.renderSelected();
        this.updateSubmitState();
      }).open();
    });
    this.selectedEl = fileSection.createDiv("zc-release-selected-files");
    this.renderSelected();

    const actions = contentEl.createDiv("zc-release-modal-actions");
    const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.close());
    this.submitButton = actions.createEl("button", {
      cls: "mod-cta",
      text: "生成 ZIP 并发布",
      attr: { type: "button" },
    });
    this.submitButton.addEventListener("click", async () => {
      this.submitButton.disabled = true;
      this.submitButton.textContent = "正在发布…";
      try {
        await this.onSubmit(this.releaseName, this.description, this.selectedPaths);
        this.close();
      } catch (error) {
        new Notice(error instanceof Error ? error.message : "交付物发布失败");
        this.submitButton.textContent = "生成 ZIP 并发布";
        this.updateSubmitState();
      }
    });
    this.updateSubmitState();
  }

  private renderSelected(): void {
    this.selectedEl.empty();
    if (!this.selectedPaths.length) {
      this.selectedEl.createDiv({ cls: "zc-release-no-files", text: "尚未选择文件" });
      return;
    }
    for (const path of this.selectedPaths) {
      const row = this.selectedEl.createDiv("zc-release-selected-row");
      row.createSpan({ text: path.slice(path.lastIndexOf("/") + 1) });
      const remove = row.createEl("button", {
        text: "×",
        attr: { type: "button", "aria-label": "移除文件" },
      });
      remove.addEventListener("click", () => {
        this.selectedPaths = this.selectedPaths.filter((item) => item !== path);
        this.renderSelected();
        this.updateSubmitState();
      });
    }
  }

  private updateSubmitState(): void {
    if (this.submitButton) this.submitButton.disabled = !this.releaseName.trim() || this.selectedPaths.length === 0;
  }
}

// ── AddTaskModal ──────────────────────────────────────

import type { TaskPriority } from "./types";
import { TASK_PRIORITY_LABELS } from "./types";

class AddTaskModal extends Modal {
  private text = "";
  private startDate = "";
  private due = "";
  private dueTime = "";
  private priority: TaskPriority = "P2";
  private tags: string[] = [];
  private destroySchedulePicker: (() => void) | null = null;
  private cb: (t: ProjectConsoleTask) => Promise<void>;

  constructor(app: App, cb: (t: ProjectConsoleTask) => Promise<void>) { super(app); this.cb = cb; }

  onOpen() {
    this.modalEl.addClass("zendian-shared-modal");
    const c = this.contentEl;
    c.createEl("h2", { text: "添加任务" });

    // 任务内容
    const taskContentSetting = new Setting(c).setName("任务内容");
    taskContentSetting.settingEl.addClass("zc-task-content-setting");
    taskContentSetting.addTextArea((t) => {
      t.setPlaceholder("输入任务内容，支持 Markdown 和换行").onChange((v) => (this.text = v));
      t.inputEl.addClass("zc-long-textarea");
    });

    // 截止日期
    addTaskStartDate(c, this.startDate, value => { this.startDate = value; });
    const scheduleSetting = new Setting(c).setName("截止时间");
    scheduleSetting.settingEl.addClass("zendian-task-schedule-setting");
    scheduleSetting.controlEl.addClass("zendian-task-schedule-controls");
    this.destroySchedulePicker = createTaskSchedulePicker(scheduleSetting.controlEl, { date: this.due, time: this.dueTime }, (value) => {
      this.due = value.date;
      this.dueTime = value.time;
    });

    // 优先级
    const prioritySetting = new Setting(c).setName("优先级");
    const prioritySelect = prioritySetting.controlEl.createEl("select");
    const priorities: TaskPriority[] = ["P0", "P1", "P2", "P3"];
    for (const p of priorities) {
      const option = prioritySelect.createEl("option", { value: p, text: `${TASK_PRIORITY_LABELS[p]} (${p})` });
      if (p === this.priority) option.selected = true;
    }
    prioritySelect.addEventListener("change", () => {
      this.priority = prioritySelect.value as TaskPriority;
    });

    // 标签
    const tagSetting = new Setting(c).setName("标签");
    const tagContainer = tagSetting.controlEl.createDiv({ cls: "zc-tag-container" });
    const tagInput = tagContainer.createEl("input", {
      cls: "zc-tag-input",
      attr: { type: "text", placeholder: "输入标签后回车" },
    });
    const tagList = tagContainer.createDiv({ cls: "zc-tag-list" });

    tagInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && tagInput.value.trim()) {
        const tag = tagInput.value.trim();
        if (!this.tags.includes(tag)) {
          this.tags.push(tag);
          this.renderTags(tagList);
        }
        tagInput.value = "";
        e.preventDefault();
      }
    });

    // 添加按钮
    new Setting(c).addButton((b) =>
      b.setButtonText("添加").setCta().onClick(async () => {
        const v = this.text.trim();
        if (!v) return;
        if (this.startDate && this.due && this.startDate > this.due) {
          new Notice("开始日期不能晚于截止日期");
          return;
        }
        if (this.dueTime && !this.due) {
          new Notice("填写时间前请先选择截止日期");
          return;
        }
        b.setDisabled(true);
        try {
        await this.cb({
          text: v,
          completed: false,
          created: formatDate(new Date()),
          startDate: this.startDate || undefined,
          due: this.due.trim() || undefined,
          dueTime: this.dueTime.trim() || undefined,
          priority: this.priority,
          tags: this.tags.length > 0 ? this.tags : undefined,
        });
        this.close();
        } catch (error) {
          new Notice(String(error));
          b.setDisabled(false);
        }
      })
    );

    setTimeout(() => {
      const i = c.querySelector("textarea") as HTMLTextAreaElement;
      i?.focus();
    }, 50);
  }

  private renderTags(container: HTMLElement) {
    container.empty();
    for (const tag of this.tags) {
      const tagEl = container.createDiv({ cls: "zc-tag" });
      tagEl.createSpan({ text: tag });
      const removeBtn = tagEl.createSpan({ cls: "zc-tag-remove", text: "×" });
      removeBtn.addEventListener("click", () => {
        this.tags = this.tags.filter((t) => t !== tag);
        this.renderTags(container);
      });
    }
  }

  onClose() {
    this.destroySchedulePicker?.();
    this.destroySchedulePicker = null;
    this.contentEl.empty();
  }
}

export class ProjectTaskCreatePopoutView extends ItemView {
  private projectPath = "";
  private projectId: string | null = null;
  private saving = false;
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
    return "添加任务";
  }

  getIcon(): string {
    return "square-check-big";
  }

  getState(): Record<string, unknown> {
    return { projectPath: this.projectPath, projectId: this.projectId,
      text: this.text, ...(this.startDate ? { startDate: this.startDate } : {}), due: this.due, dueTime: this.dueTime,
      priority: this.priority, tags: [...this.tags] };
  }

  async setState(state: Record<string, unknown>, result: any): Promise<void> {
    if (this.saving) return;
    this.projectPath = typeof state.projectPath === "string" ? state.projectPath : "";
    this.projectId = typeof state.projectId === "string" && state.projectId ? state.projectId : null;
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
    this.destroySchedulePicker = null;
    const c = this.containerEl.children[1] as HTMLElement;
    const persistDraft = () => this.app.workspace.requestSaveLayout();
    c.empty();
    c.addClass("zendian-popout-form");
    c.createEl("h2", { text: "添加任务" });

    if (!this.projectPath) {
      c.createDiv({ cls: "zc-empty-sub", text: "缺少项目路径，无法添加任务" });
      return;
    }

    const taskContentSetting = new Setting(c).setName("任务内容");
    taskContentSetting.settingEl.addClass("zc-task-content-setting");
    taskContentSetting.addTextArea((t) => {
      t.setPlaceholder("输入任务内容，支持 Markdown 和换行").setValue(this.text).onChange((v) => { this.text = v; persistDraft(); });
      t.inputEl.addClass("zc-long-textarea");
    });

    addTaskStartDate(c, this.startDate, value => { this.startDate = value; persistDraft(); });
    const scheduleSetting = new Setting(c).setName("截止时间");
    scheduleSetting.settingEl.addClass("zendian-task-schedule-setting");
    scheduleSetting.controlEl.addClass("zendian-task-schedule-controls");
    this.destroySchedulePicker = createTaskSchedulePicker(scheduleSetting.controlEl, { date: this.due, time: this.dueTime }, (value) => {
      this.due = value.date;
      this.dueTime = value.time;
      persistDraft();
    });

    const prioritySetting = new Setting(c).setName("优先级");
    const prioritySelect = prioritySetting.controlEl.createEl("select");
    const priorities: TaskPriority[] = ["P0", "P1", "P2", "P3"];
    for (const p of priorities) {
      const option = prioritySelect.createEl("option", { value: p, text: `${TASK_PRIORITY_LABELS[p]} (${p})` });
      if (p === this.priority) option.selected = true;
    }
    prioritySelect.addEventListener("change", () => {
      this.priority = prioritySelect.value as TaskPriority;
      persistDraft();
    });

    const tagSetting = new Setting(c).setName("标签");
    const tagContainer = tagSetting.controlEl.createDiv({ cls: "zc-tag-container" });
    const tagInput = tagContainer.createEl("input", {
      cls: "zc-tag-input",
      attr: { type: "text", placeholder: "输入标签后回车" },
    });
    const tagList = tagContainer.createDiv({ cls: "zc-tag-list" });
    this.renderTags(tagList);
    tagInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && tagInput.value.trim()) {
        const tag = tagInput.value.trim();
        if (!this.tags.includes(tag)) {
          this.tags.push(tag);
          persistDraft();
          this.renderTags(tagList);
        }
        tagInput.value = "";
        e.preventDefault();
      }
    });

    const actions = c.createDiv("zendian-popout-form-actions");
    const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.closeLeaf());
    const submit = actions.createEl("button", { cls: "mod-cta", text: "添加", attr: { type: "button" } });
    submit.addEventListener("click", async () => {
      if (this.saving) return;
      const v = this.text.trim();
      if (!v) {
        new Notice("请填写任务内容");
        return;
      }
      if (this.startDate && this.due && this.startDate > this.due) {
        new Notice("开始日期不能晚于截止日期");
        return;
      }
      if (this.dueTime && !this.due) {
        new Notice("填写时间前请先选择截止日期");
        return;
      }
      this.saving = true;
      submit.disabled = true;
      try {
      const success = await this.taskSyncService.addTask(this.projectPath, v, {
        expectedProjectId: this.projectId,
        created: formatDate(new Date()),
        startDate: this.startDate || undefined,
        due: this.due.trim() || undefined,
        dueTime: this.dueTime.trim() || undefined,
        priority: this.toStoragePriority(this.priority),
        tags: this.tags.length > 0 ? this.tags : undefined,
      });
      if (!success) {
        new Notice("添加任务失败，项目可能已移动或身份发生变化；输入仍保留，请重新打开原项目核对");
        return;
      }
      new Notice("任务已添加");
      this.text = ""; this.tags = []; this.startDate = ""; this.due = ""; this.dueTime = "";
      persistDraft();
      this.closeLeaf();
      } catch (error) {
        new Notice(`任务未保存：${String(error)}`);
      } finally {
        this.saving = false;
        submit.disabled = false;
      }
    });

    setTimeout(() => {
      const input = c.querySelector("textarea") as HTMLTextAreaElement | null;
      input?.focus();
    }, 50);
  }

  async onClose(): Promise<void> {
    this.destroySchedulePicker?.();
    this.destroySchedulePicker = null;
    const c = this.containerEl.children[1] as HTMLElement | undefined;
    c?.empty();
  }

  private renderTags(container: HTMLElement): void {
    container.empty();
    for (const tag of this.tags) {
      const tagEl = container.createDiv({ cls: "zc-tag" });
      tagEl.createSpan({ text: tag });
      const removeBtn = tagEl.createSpan({ cls: "zc-tag-remove", text: "×" });
      removeBtn.addEventListener("click", () => {
        this.tags = this.tags.filter((t) => t !== tag);
        this.app.workspace.requestSaveLayout();
        this.renderTags(container);
      });
    }
  }

  private toStoragePriority(priority: TaskPriority | undefined): Task["priority"] {
    const map = { P0: "urgent", P1: "high", P2: "medium", P3: "low" } as const;
    return priority ? map[priority] : undefined;
  }

  private closeLeaf(): void {
    void this.leaf.detach();
  }
}

class CreateCheckpointModal extends Modal {
  private name = "";
  private notes = "";

  constructor(app: App, private onCreate: (name: string, notes: string) => Promise<void>) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    const container = this.contentEl;
    container.createEl("h2", { text: "创建检查点（Git 提交）" });
    container.createDiv({ cls: "zc-modal-hint", text: "提交当前项目所有已暂存变更，形成一个可随时恢复的历史节点。" });
    new Setting(container)
      .setName("提交名")
      .addText((text) => text
        .setPlaceholder("例如：完成第九章初稿")
        .onChange((value) => { this.name = value; }));
    new Setting(container)
      .setName("备注说明（可选）")
      .addTextArea((area) => area
        .setPlaceholder("记录本次修改要点或注意事项…")
        .onChange((value) => { this.notes = value; }));
    new Setting(container).addButton((button) => button
      .setButtonText("提交检查点")
      .setCta()
      .onClick(async () => {
        button.setDisabled(true);
        try {
          await this.onCreate(this.name, this.notes);
          this.close();
        } catch (error) {
          new Notice(`检查点未创建：${String(error)}`);
          button.setDisabled(false);
        }
      }));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

function renderRestorePreview(container: HTMLElement, preview: { overwrite: string[]; create: string[]; preserve: string[] }): void {
  for (const [label, paths] of [["将覆盖", preview.overwrite], ["将补回", preview.create], ["保留新增文件", preview.preserve]] as const) {
    const details = container.createEl("details");
    details.createEl("summary", { text: `${label} ${paths.length} 个文件` });
    for (const path of paths) details.createEl("div", { text: path });
  }
}

class ConfirmCheckpointRestoreModal extends Modal {
  constructor(
    app: App,
    private checkpoint: ProjectCheckpoint,
    private onConfirm: () => Promise<void>,
    private preview: { overwrite: string[]; create: string[]; preserve: string[] },
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    const container = this.contentEl;
    container.addClass("zc-checkpoint-confirm");
    renderRestorePreview(container, this.preview);
    container.createEl("h2", { text: "退回检查点" });
    container.createEl("p", {
      text: `项目将恢复到“${this.checkpoint.name}”，共 ${Object.keys(this.checkpoint.versions).length} 个文件版本。`,
    });
    container.createDiv({
      cls: "zc-checkpoint-confirm-note",
      text: "恢复前会自动创建安全检查点；检查点之后新增的文件会保留。恢复范围为已记录的受支持文本文件；项目主页恢复工作内容，但保留已有操作历史。",
    });
    const actions = new Setting(container);
    actions.settingEl.addClass("zc-checkpoint-confirm-actions");
    actions.addButton((button) => button
      .setButtonText("取消")
      .onClick(() => this.close()));
    actions.addButton((button) => button
      .setButtonText("确认恢复")
      .setWarning()
      .onClick(async () => {
        button.setDisabled(true);
        await this.onConfirm();
        this.close();
      }));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

class ConfirmCheckpointDeleteModal extends Modal {
  constructor(
    app: App,
    private checkpoint: ProjectCheckpoint,
    private onConfirm: () => Promise<void>,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    const container = this.contentEl;
    container.addClass("zc-checkpoint-confirm");
    container.createEl("h2", { text: "删除检查点" });
    container.createEl("p", { text: `确定删除“${this.checkpoint.name}”吗？` });
    container.createDiv({
      cls: "zc-checkpoint-confirm-note",
      text: "只删除检查点记录，不会修改当前项目文件。",
    });
    const actions = new Setting(container);
    actions.settingEl.addClass("zc-checkpoint-confirm-actions");
    actions.addButton((button) => button
      .setButtonText("取消")
      .onClick(() => this.close()));
    actions.addButton((button) => button
      .setButtonText("删除")
      .setWarning()
      .onClick(async () => {
        button.setDisabled(true);
        await this.onConfirm();
        this.close();
      }));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

class ConfirmTaskDeleteModal extends Modal {
  constructor(
    app: App,
    private taskText: string,
    private onConfirm: () => Promise<void>,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    const container = this.contentEl;
    container.addClass("zc-checkpoint-confirm");
    container.createEl("h2", { text: "删除任务" });
    container.createEl("p", { text: `确定删除“${this.taskText}”吗？` });
    container.createDiv({
      cls: "zc-checkpoint-confirm-note",
      text: "任务会从项目主页移除，但删除记录会保留在项目动态中；完成后仍可在提示中撤销。",
    });
    const actions = new Setting(container);
    actions.settingEl.addClass("zc-checkpoint-confirm-actions");
    actions.addButton((button) => button
      .setButtonText("取消")
      .onClick(() => this.close()));
    actions.addButton((button) => button
      .setButtonText("删除")
      .setWarning()
      .onClick(async () => {
        button.setDisabled(true);
        await this.onConfirm();
        this.close();
      }));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

class ConfirmSnapshotRestoreModal extends Modal {
  constructor(
    app: App,
    private filePath: string,
    private onConfirm: () => Promise<void>,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    const container = this.contentEl;
    container.createEl("h2", { text: "恢复文件版本" });
    container.createEl("p", { text: `将 ${this.filePath} 恢复到所选版本。恢复前会自动保存当前内容；项目主页的已有操作历史会保留。` });
    const actions = new Setting(container);
    actions.addButton((button) => button.setButtonText("取消").onClick(() => this.close()));
    actions.addButton((button) => button
      .setButtonText("确认恢复")
      .setWarning()
      .onClick(async () => {
        button.setDisabled(true);
        await this.onConfirm();
        this.close();
      }));
  }
}

class SnapshotDiffModal extends Modal {
  constructor(
    app: App,
    private services: ServiceManager,
    private versionId: string,
    private onRestored: () => Promise<void>,
  ) {
    super(app);
  }

  async onOpen(): Promise<void> {
    this.modalEl.addClass("zendian-shared-modal");
    const container = this.contentEl;
    container.addClass("zc-snapshot-modal");
    const loading = container.createDiv({ cls: "zc-loading", text: "读取版本差异..." });
    const comparison = await this.services.snapshots.getComparison(this.versionId);
    loading.remove();
    if (!comparison) {
      container.createDiv({ cls: "zc-error", text: "无法读取该快照" });
      return;
    }

    container.createEl("h2", { text: comparison.version.filePath.split("/").pop() || comparison.version.filePath });
    container.createDiv({
      cls: "zc-snapshot-meta",
      text: `${new Date(comparison.version.timestamp).toLocaleString()} · ${comparison.approximate ? "大文件，仅显示部分差异" : `+${comparison.added} / -${comparison.removed}${comparison.truncated ? "（预览已截断）" : ""}`}`,
    });
    const diff = container.createDiv({ cls: "zc-snapshot-diff" });
    if (!comparison.preview.length) {
      diff.createDiv({ cls: "zc-snapshot-no-change", text: "该版本与当前内容一致" });
    } else {
      for (const line of comparison.preview) {
        const prefix = line.kind === "added" ? "+" : line.kind === "removed" ? "−" : " ";
        diff.createDiv({ cls: `zc-snapshot-diff-line is-${line.kind}`, text: `${prefix} ${line.text}` });
      }
    }

    const actions = new Setting(container);
    actions.settingEl.addClass("zc-snapshot-actions");
    actions.addButton((button) => button.setButtonText("关闭").onClick(() => this.close()));
    actions.addButton((button) => button
      .setButtonText("恢复此版本")
      .setWarning()
      .onClick(() => {
        new ConfirmSnapshotRestoreModal(this.app, comparison.version.filePath, async () => {
          const restored = await this.services.snapshots.restoreVersion(this.versionId, comparison.currentContent);
          if (!restored) {
            new Notice("未恢复。文件可能已变化，请重新打开差异预览后再试");
            return;
          }
          this.services.clearProjectCache(comparison.version.projectPath);
          await this.onRestored();
          new Notice("文件已恢复，恢复前版本已安全保存");
          this.close();
        }).open();
      }));
  }
}

// ── 主视图 ──────────────────────────────────────────

function sortPendingProjectTasks(tasks: ProjectConsoleTask[]): Array<{ t: ProjectConsoleTask; i: number }> {
    const priorityOrder: Record<string, number> = { "P0": 0, "P1": 1, "P2": 2, "P3": 3, "": 4 };
    const sortFn = (a: { t: ProjectConsoleTask; i: number }, b: { t: ProjectConsoleTask; i: number }) => {
      const pa = priorityOrder[a.t.priority || "P2"];
      const pb = priorityOrder[b.t.priority || "P2"];
      if (pa !== pb) return pa - pb;
      if (a.t.due && b.t.due) {
        const dueOrder = `${a.t.due}T${a.t.dueTime || "23:59"}`.localeCompare(`${b.t.due}T${b.t.dueTime || "23:59"}`);
        if (dueOrder !== 0) return dueOrder;
      } else if (a.t.due || b.t.due) {
        return a.t.due ? -1 : 1;
      }
      return (a.t.created || "").localeCompare(b.t.created || "") || a.t.text.localeCompare(b.t.text);
    };

    return tasks.map((t, i) => ({ t, i })).filter((x) => !x.t.completed).sort(sortFn);
}

function latestDeliverable<T extends { createdAt?: string }>(items: T[]): T | undefined {
  const dated = items.map(item => ({ item, time: item.createdAt ? Date.parse(item.createdAt) : NaN }))
    .filter(entry => Number.isFinite(entry.time)).sort((a, b) => b.time - a.time);
  return dated[0]?.item ?? items[items.length - 1];
}

export class ProjectConsoleView extends FileView {
  private data: ProjectConsoleData | null = null;
  private accessBlockedReason: string | null = null;
  private projPath = "";
  private layoutObserver: ResizeObserver | null = null;
  private quickTaskDraft = "";
  private tab: "overview" | "tasks" | "deliverables" | "recent" | "timeline" | "versions" = "overview";
  private showPropertiesDrawer = false;
  private propertiesDraft: ProjectFormDraft | null = null;
  private propertiesValidationError = "";
  private propertiesConflictNotice = "";
  private propertiesSaving = false;
  private overviewAnalyticsExpanded = false;
  private selectedGitCommit: string | null = null;
  private projectGitService: ProjectGitService;
  private externalFolderService: ExternalFolderService;
  private gitStageTimer: number | null = null;
  private fileViewMode: "tree" | "recent" = "tree";
  private expandedDirPaths = new Map<string, Set<string>>();
  private taskViewMode: "list" | "calendar" | "gantt" | "classic" = "list";
  private taskTimelineZoom: TimelineZoomScale = "14d";
  private taskTimelineOffset = 0;
  private taskListFilter: TaskListFilterKey = "all";
  private calendarCursor = { year: new Date().getFullYear(), month: new Date().getMonth() };
  private calendarSelectedDate = formatDate(new Date());
  private activeDrawerTask: Task | null = null;
  private taskDrawerDraft: TaskDetailDraft | null = null;
  private taskDrawerDirty = false;
  private taskDrawerError = "";
  private taskDrawerConflict = "";
  private taskDrawerSaving = false;
  private analyticsView: "heatmap" | "trend" = "heatmap";
  private trendChart: LineChart | null = null;
  private quickTaskSaving = false;
  private services: ServiceManager;
  private timelineTasks: Task[] = [];
  private fileWatcherCallback: DataChangeCallback | null = null;
  /** The path currently registered in FileWatcher; this can lag behind projPath during an async rebase. */
  private watchedProjectPath = "";
  private projectStats: ProjectStatistics | null = null;
  private health: ProjectHealth | null = null;
  private timelineFilter: "all" | "files" | "tasks" | "project" | "checkpoints" = "all";
  private releaseService: DeliverableReleaseService;
  private unsubSettings: (() => void) | null = null;
  private renameListenerRegistered = false;
  private projectPathChangeQueue: Promise<void> = Promise.resolve();
  private fileEpoch = 0;
  private dataLoadGeneration = 0;
  private heatmapCleanup: (() => void) | null = null;

  constructor(
    l: WorkspaceLeaf,
    private taskSyncService: TaskSyncService,
    private settingsManager: SettingsManager,
    private events: EventBus,
    private activityLog?: ActivityLogService,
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

  private async openProjectPopout(options: Parameters<typeof openPopoutForm>[1]): Promise<boolean> {
    if (!this.shouldOpenPanelsInNewWindow()) return false;
    return openPopoutForm(this.app, options);
  }

  getViewType() { return VIEW_TYPE_PROJECT_CONSOLE; }
  getDisplayText() { return this.data?.name || "项目控制台"; }
  getIcon() { return "layout-dashboard"; }
  getExtension() { return "home"; }

  async onLoadFile(file: TFile) {
    const epoch = ++this.fileEpoch;
    this.stopProjectWatch();
    this.projPath = this.resolveProjectPath(file);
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
    this.quickTaskDraft = "";
    this.showPropertiesDrawer = false;
    this.propertiesDraft = null;
    this.propertiesValidationError = "";
    this.propertiesConflictNotice = "";
    this.overviewAnalyticsExpanded = false;
    this.disposeHeatmap();
    const c = this.containerEl.children[1];
    if (c) { c.empty(); c.removeClass("zc-root"); }
    this.data = null;
    this.accessBlockedReason = null;
    this.projectStats = null;
    this.health = null;

    // 停止监听。目录移动期间 projPath 会先切到新路径，必须解除实际已注册的旧路径。
    this.stopProjectWatch();
  }

  async onOpen() {
    // onLoadFile 可能先于 onOpen 执行，此时 children[1] 不存在
    // onOpen 时 DOM 一定就绪，补渲染
    if (this.data || this.accessBlockedReason) this.render();
    this.unsubSettings ??= this.events.on(Events.SETTINGS_CHANGED, (changedKeys: string[]) => {
      if (!changedKeys.includes("iconSystem") || !this.data) return;
      const iconEl = this.containerEl.querySelector(".zc-hero-title-icon") as HTMLElement | null;
      if (iconEl) void this.renderIcon(iconEl, this.data.icon);
    });
    if (!this.renameListenerRegistered) {
      this.renameListenerRegistered = true;
      this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFolder) || !this.projPath) return;
        if (oldPath !== this.projPath && !this.projPath.startsWith(`${oldPath}/`)) return;
        const newProjectPath = rebasePath(this.projPath, oldPath, file.path);
        this.queueProjectPathChange(this.projPath, newProjectPath);
      }));
    }
  }

  async onClose() {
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

  private scheduleGitAutoStage(projectPath: string): void {
    const hp = this.settingsManager?.getSettings?.().homepage;
    if (this.data?.archived || hp?.gitEnabled === false || hp?.gitAutoStage === false) return;
    if (typeof this.gitStageTimer === "number") globalThis.clearTimeout(this.gitStageTimer);
    const delayMs = Math.min(Math.max(Number(hp?.gitAutoStageDelaySeconds) || 2, 1), 30) * 1000;
    this.gitStageTimer = globalThis.setTimeout(() => {
      this.gitStageTimer = null;
      const latestHp = this.settingsManager?.getSettings?.().homepage;
      if (this.data?.archived || projectPath !== this.projPath || latestHp?.gitEnabled === false || latestHp?.gitAutoStage === false) return;
      void this.projectGitService?.stageProjectChanges(projectPath, {
        archived: this.data?.archived,
        gitIgnore: this.data?.gitIgnore,
        defaultIgnore: parseGitIgnoreList(latestHp?.gitDefaultIgnore),
      });
    }, delayMs) as unknown as number;
  }

  private async loadProjectData() {
    const file = this.file;
    if (!(file instanceof TFile)) return;
    const projectPath = this.projPath;
    const generation = ++this.dataLoadGeneration;
    const isCurrent = () => generation === this.dataLoadGeneration && this.file === file && this.projPath === projectPath;
    const data = await this.services.projectData.getProjectConsoleData(projectPath);
    if (!isCurrent()) return;
    if (!data) { this.data = null; return; }
    const [tasks, projectStats, health] = await Promise.all([
      this.taskSyncService.getTasks(projectPath),
      this.services.projectData.getProjectStatistics(projectPath),
      this.services.projectData.getProjectHealth(projectPath),
    ]);
    if (!isCurrent()) return;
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
    this.health = health;
    if (nameChanged) this.refreshProjectTabTitle();
    if (!data.archived && this.settingsManager?.getSettings?.().homepage?.gitEnabled !== false) {
      void this.projectGitService?.ensureProjectRepo(projectPath, {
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

  private progress() {
    if (!this.data) {
      return { done: 0, total: 0, pct: 0, isPaused: false, status: normalizeProjectStatus(undefined), nodeIndex: 0 };
    }
    const t = this.data.tasks, total = t.length, done = t.filter((x) => x.completed).length;
    const progress = calculateProjectProgress(this.data.status, done, total);
    return { done, total, pct: progress.percent, isPaused: progress.isPaused, status: progress.status, nodeIndex: progress.nodeIndex };
  }

  // ── 渲染 ──────────────────────────────────────────

  private render() {
    this.disposeHeatmap();
    const c = this.containerEl.children[1];
    if (!c) return;
    c.empty();
    c.addClass("zc-root");
    c.addClass("zd-console-root");
    this.layoutObserver?.disconnect();
    const updateLayout = () => {
      const width = c.clientWidth;
      c.toggleClass("is-compact", width < 900);
      c.toggleClass("is-narrow", width < 620);
      const layoutEl = c.querySelector<HTMLElement>(".zd-console-layout");
      if (layoutEl) {
        layoutEl.toggleClass("is-drawer-stacked", width < 960);
      }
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
      const layout = shell.createDiv({
        cls: `zd-console-layout${this.showPropertiesDrawer ? " has-drawer" : ""}${c.clientWidth < 960 ? " is-drawer-stacked" : ""}`,
      });
      const primary = layout.createDiv({ cls: "zd-console-primary" });
      this.hero(primary);
      this.tabsArea(primary);
      if (this.showPropertiesDrawer) {
        const drawer = layout.createEl("aside", {
          cls: "zd-console-prop-drawer",
          attr: { "aria-label": "项目属性" },
        });
        this.renderPropertiesDrawer(drawer);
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

    const sec = p.createEl("header", {
      cls: "zd-console-hero",
      attr: { "data-kind": kind, "data-tone": String(tone) },
    });

    const topMeta = sec.createDiv({ cls: "zd-console-hero-meta" });
    const kindTag = topMeta.createSpan({
      cls: "zd-console-kind-pill",
      text: this.getCategoryBadgeLabel(kind, d.type),
    });
    kindTag.style.setProperty("--zd-kind-color", color);
    this.renderProjectStatusButton(topMeta);
    if (d.archived) {
      topMeta.createSpan({ cls: "zd-console-archived-pill", text: "已归档冻结" });
    }
    if (d.createdAt) {
      const date = topMeta.createSpan({ cls: "zd-console-date" });
      date.appendChild(svg("calendar"));
      date.createSpan({ text: fmtDate(d.createdAt) });
    }
    const pathChip = topMeta.createSpan({
      cls: "zd-console-path-chip",
      text: this.projPath,
      attr: { title: `项目物理目录：${this.projPath}` },
    });
    void pathChip;

    const titleRow = sec.createDiv({ cls: "zd-console-title-row" });
    const title = titleRow.createEl("h1", {
      cls: "zd-console-title",
      attr: { title: d.name },
    });
    const icon = title.createSpan({
      cls: "zd-console-title-icon zc-hero-title-icon",
      attr: { "aria-hidden": "true" },
    });
    void this.renderIcon(icon, d.icon);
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
    const details = heroActions.createEl("button", {
      cls: `zd-console-action-btn${this.showPropertiesDrawer ? " is-active" : ""}`,
      text: "项目属性",
      attr: { type: "button", "aria-pressed": String(this.showPropertiesDrawer) },
    });
    details.addEventListener("click", () => this.openProjectDetails());

    const tagBtn = heroActions.createEl("button", {
      cls: "zd-console-action-btn",
      text: "标签维护",
      attr: { type: "button" },
    });
    tagBtn.disabled = Boolean(this.data?.archived);
    tagBtn.addEventListener("click", () => {
      if (this.data?.archived) {
        new Notice("项目已归档冻结，请先取消归档");
        return;
      }
      this.openProjectTagMaintenanceModal();
    });

    const extBtn = heroActions.createEl("button", {
      cls: "zd-console-action-btn",
      text: "外部目录",
      attr: { type: "button" },
    });
    extBtn.addEventListener("click", () => this.openExternalFoldersModal());

    const searchBtn = heroActions.createEl("button", {
      cls: "zd-console-action-btn",
      text: "全文搜索",
      attr: { type: "button" },
    });
    searchBtn.addEventListener("click", () => this.openProjectSearchModal());

    if (this.data?.archived) {
      const unarchiveBtn = heroActions.createEl("button", {
        cls: "zd-console-action-btn",
        text: "取消归档",
        attr: { type: "button" },
      });
      unarchiveBtn.addEventListener("click", () => {
        void (async () => {
          const result = await unarchiveProject(this.app, this.services, this.projPath, this.projectGitService);
          new Notice(result.message);
          if (result.ok && result.targetPath) {
            this.queueProjectPathChange(this.projPath, result.targetPath);
          }
        })();
      });
    } else if (computeArchiveTargetPath(this.projPath)) {
      const archiveBtn = heroActions.createEl("button", {
        cls: "zd-console-action-btn",
        text: "归档",
        attr: { type: "button" },
      });
      archiveBtn.addEventListener("click", () => this.openArchiveProjectModal());
    }

    const exportBtn = heroActions.createEl("button", {
      cls: "zd-console-action-btn is-export",
      attr: { type: "button", "aria-label": "导出项目数据" },
    });
    exportBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`;
    exportBtn.createSpan({ text: "导出" });
    exportBtn.addEventListener("click", () => this.showExportMenu(exportBtn));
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

  private showExportMenu(anchor: HTMLElement) {
    const menu = document.createElement("div");
    menu.addClass("zc-export-menu");
    menu.innerHTML = `
      <div class="zc-export-option" data-format="package"><span class="zc-export-icon">📦</span><span class="zc-export-label">项目迁移包（文件与可选历史）</span></div>
      <div class="zc-export-option" data-format="markdown"><span class="zc-export-icon">📄</span><span class="zc-export-label">Markdown 报告</span></div>
      <div class="zc-export-option" data-format="json"><span class="zc-export-icon">📊</span><span class="zc-export-label">JSON 数据</span></div>
      <div class="zc-export-option" data-format="csv"><span class="zc-export-icon">📋</span><span class="zc-export-label">CSV 表格</span></div>
    `;
    const rect = anchor.getBoundingClientRect();
    menu.style.top = `${rect.bottom + 4}px`;
    menu.style.right = `${window.innerWidth - rect.right}px`;
    menu.querySelectorAll(".zc-export-option").forEach((option) => {
      option.addEventListener("click", async () => {
        if (option.getAttribute("data-format") === "package") {
          menu.remove();
          this.openPackageExport();
          return;
        }
        const format = option.getAttribute("data-format") as "markdown" | "json" | "csv";
        await this.exportProject(format);
        menu.remove();
      });
    });
    const closeMenu = (event: MouseEvent) => {
      if (!menu.contains(event.target as Node)) {
        menu.remove();
        document.removeEventListener("click", closeMenu);
      }
    };
    document.body.appendChild(menu);
    setTimeout(() => document.addEventListener("click", closeMenu), 10);
  }

  private openPackageExport(): void {
    const projectPath = this.projPath;
    const name = projectFileStem(this.data?.name || "项目");
    const epoch = this.fileEpoch;
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.contentEl.createEl("h2", { text: "导出项目迁移包" });
    modal.contentEl.createEl("p", { text: "包含项目目录内全部文件与项目身份。项目外链接文件不会打包；可选快照历史。导出到知识库根目录的 ZENdian_项目包 文件夹。" });
    let history = true;
    new Setting(modal.contentEl).setName("包含现有快照历史").addToggle(toggle => toggle.setValue(true).onChange(value => { history = value; }));
    new Setting(modal.contentEl).addButton(button => button.setButtonText("导出").setCta().onClick(async () => {
      button.setDisabled(true);
      try {
        if (epoch !== this.fileEpoch || projectPath !== this.projPath) throw new Error("项目已切换或移动，请重新打开导出表单");
        const { ProjectPackageService } = await import("./services/ProjectPackageService");
        const zip = await new ProjectPackageService(this.app, this.services.snapshots).export(projectPath, history);
        const folder = "ZENdian_项目包";
        if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
        const path = `${folder}/${name}_${Date.now()}.zip`;
        await this.app.vault.createBinary(path, zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer);
        new Notice(`项目包已保存：${path}`);
        modal.close();
      } catch (error) { new Notice(String(error)); button.setDisabled(false); }
    }));
    modal.open();
  }

  private async exportProject(format: "markdown" | "json" | "csv") {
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
      });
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
    const defs: Array<[typeof this.tab, string, number | undefined]> = [
      ["overview", "概览", undefined],
      ["tasks", "任务", pendingCount || undefined],
      ["deliverables", "交付", deliverableCount || undefined],
      ["timeline", "动态", undefined],
      ["versions", "版本", undefined],
      ["recent", "文件", fileCount || undefined],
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

  private renderNavExtraAction(container: HTMLElement, kind: ProjectCategoryKind): void {
    if (this.tab !== "overview") return;
    // 竞赛项目概览：提供导出提交包主操作（稿 04）
    if (kind === "competition") {
      const btn = container.createEl("button", {
        cls: "zd-console-nav-cta",
        attr: { type: "button" },
      });
      btn.appendChild(svg("package"));
      btn.createSpan({ text: "导出提交包" });
      btn.addEventListener("click", () => this.openPackageExport());
      return;
    }
    // 课程项目概览：若存在真实复习资料文件则提供直达入口（稿 03）
    if (kind === "course") {
      const allFiles = this.recent(Number.MAX_SAFE_INTEGER);
      const reviewFile = allFiles.find((f) => /综合复习|复习资料|复习总结|exam.*review/i.test(f.name));
      if (reviewFile) {
        const btn = container.createEl("button", {
          cls: "zd-console-nav-cta is-subtle",
          attr: { type: "button" },
        });
        btn.appendChild(svg("fileText"));
        btn.createSpan({ text: reviewFile.name.replace(/\.md$/i, "") });
        btn.addEventListener("click", () => void this.openRel(reviewFile.path));
      }
    }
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
    else if (this.tab === "timeline") this.timeline(c);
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

    const host = c.createDiv({ cls: "zc-project-overview-host" });
    renderProjectOverviewPanel(host, model);
  }

  private switchToTab(target: typeof this.tab): void {
    if (this.tab === target) return;
    this.tab = target;
    this.render();
  }

  private async toggleTaskFromOverview(task: Task): Promise<void> {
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

  private openTaskDrawerFromOverview(task: Task): void {
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "当前项目";
    const epoch = this.fileEpoch;
    new TaskDrawerModal(this.app, {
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
    }).open();
  }

  private openExamDateModal(): void {
    const projectPath = this.projPath;
    const projectId = this.data?.projectId ?? null;
    const epoch = this.fileEpoch;
    const current = this.data?.metadata?.deadline || "";
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.titleEl.setText("设置考试日期");
    let nextDate = current;
    new Setting(modal.contentEl)
      .setName("考试日期")
      .setDesc("仅使用真实日期；留空则不显示倒计时。")
      .addText((text) => {
        text.inputEl.type = "date";
        text.setValue(current).onChange((v) => { nextDate = v.trim(); });
      });
    const actions = new Setting(modal.contentEl);
    if (current) {
      actions.addButton((b) => b.setButtonText("清除日期").onClick(() => {
        void (async () => {
          const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
            if ((latest.projectId ?? null) !== projectId) return false;
            latest.metadata = { ...(latest.metadata ?? {}), deadline: undefined };
            latest.updatedAt = new Date().toISOString();
          });
          if (saved && epoch === this.fileEpoch && projectPath === this.projPath) {
            this.services.clearProjectCache(projectPath);
            await this.loadProjectData();
            this.render();
          }
          modal.close();
        })();
      }));
    }
    actions.addButton((b) => b.setButtonText("取消").onClick(() => modal.close()));
    actions.addButton((b) => b.setButtonText("保存").setCta().onClick(() => {
      void (async () => {
        const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
          if ((latest.projectId ?? null) !== projectId) return false;
          latest.metadata = { ...(latest.metadata ?? {}), deadline: nextDate || undefined };
          latest.updatedAt = new Date().toISOString();
        });
        if (!saved) {
          new Notice("保存失败，项目可能已变化，请刷新后重试");
          return;
        }
        this.services.clearProjectCache(projectPath);
        if (epoch === this.fileEpoch && projectPath === this.projPath) {
          await this.loadProjectData();
          if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
        }
        modal.close();
      })();
    }));
    modal.open();
  }

  private buildOverviewPlanGantt(
    title: string,
    tasks: readonly Task[],
    milestones: NonNullable<ProjectConsoleData["timeline"]>["milestones"],
  ): OverviewPlanGantt | undefined {
    const parseDay = (iso?: string): number | null => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
      const [y, m, d] = iso.split("-").map(Number);
      const dt = new Date(y, m - 1, d, 12);
      return Number.isNaN(dt.getTime()) ? null : dt.getTime();
    };
    const DAY_MS = 86_400_000;
    const todayIso = formatDate(new Date());
    const todayMs = parseDay(todayIso)!;

    type SpanItem = {
      id: string;
      title: string;
      startMs: number;
      endMs: number;
      point: boolean;
      milestone: boolean;
      completed: boolean;
      overdue: boolean;
      dateLabel: string;
      onOpen: () => void;
    };

    const items: SpanItem[] = [];
    for (const task of tasks) {
      const s = parseDay(task.startDate);
      const e = parseDay(task.due);
      if (s === null && e === null) continue;
      const startMs = s ?? e!;
      const endMs = e ?? s!;
      const point = s === null || e === null || s === e;
      const overdue = Boolean(task.due && !task.completed && task.due < todayIso);
      const dateLabel = task.startDate && task.due && task.startDate !== task.due
        ? `${task.startDate.slice(5)} — ${task.due.slice(5)}`
        : (task.due || task.startDate || "").slice(5);
      items.push({
        id: task.id || task.raw,
        title: task.text,
        startMs: Math.min(startMs, endMs),
        endMs: Math.max(startMs, endMs),
        point,
        milestone: false,
        completed: task.completed,
        overdue,
        dateLabel,
        onOpen: () => this.openTaskDrawerFromOverview(task),
      });
    }
    for (const ms of milestones) {
      const m = parseDay(ms.date);
      if (m === null) continue;
      items.push({
        id: `ms-${ms.id}`,
        title: ms.name,
        startMs: m,
        endMs: m,
        point: true,
        milestone: true,
        completed: ms.completed,
        overdue: false,
        dateLabel: ms.date.slice(5),
        onOpen: () => this.switchToTab("tasks"),
      });
    }
    if (items.length === 0) return undefined;

    items.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
    const visible = items.slice(0, 8);
    let minMs = Math.min(...visible.map((i) => i.startMs));
    let maxMs = Math.max(...visible.map((i) => i.endMs));
    if (todayMs >= minMs - 14 * DAY_MS && todayMs <= maxMs + 14 * DAY_MS) {
      minMs = Math.min(minMs, todayMs);
      maxMs = Math.max(maxMs, todayMs);
    }
    minMs -= 2 * DAY_MS;
    maxMs += 3 * DAY_MS;
    const spanMs = Math.max(7 * DAY_MS, maxMs - minMs);

    const tickCount = Math.min(6, Math.max(3, Math.round(spanMs / (14 * DAY_MS))));
    const ticks: string[] = [];
    const spanDays = spanMs / DAY_MS;
    for (let i = 0; i < tickCount; i++) {
      const dt = new Date(minMs + (spanMs * i) / (tickCount - 1));
      ticks.push(spanDays > 65 ? `${dt.getMonth() + 1}月` : `${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")}`);
    }

    const fmtDay = (ms: number) => {
      const dt = new Date(ms);
      return `${dt.getMonth() + 1}/${dt.getDate()}`;
    };

    const bars: OverviewPlanBar[] = visible.map((item, idx) => ({
      id: item.id,
      title: item.title,
      startPct: ((item.startMs - minMs) / spanMs) * 100,
      widthPct: item.point ? 0 : ((Math.max(item.endMs - item.startMs, DAY_MS) + DAY_MS) / spanMs) * 100,
      point: item.point && !item.milestone,
      milestone: item.milestone,
      completed: item.completed,
      overdue: item.overdue,
      dateLabel: item.dateLabel,
      tone: item.milestone ? 2 : idx % 3,
      onOpen: item.onOpen,
    }));

    const todayPct = todayMs >= minMs && todayMs <= maxMs ? ((todayMs - minMs) / spanMs) * 100 : undefined;

    return {
      title,
      rangeLabel: `${fmtDay(minMs)} — ${fmtDay(maxMs)}${items.length > visible.length ? ` · 展示前 ${visible.length}/${items.length}` : ""}`,
      todayPct,
      ticks,
      actionLabel: "全部计划",
      onOpenAll: () => {
        this.taskViewMode = "gantt";
        this.switchToTab("tasks");
      },
      bars,
    };
  }

  private buildRichOverviewModel(
    d: ProjectConsoleData,
    kind: ProjectCategoryKind,
    statusLabel: string,
    recentFiles: ProjectRecentFile[],
    externalFolders: ResolvedExternalFolder[],
  ): ProjectOverviewPanelModel {
    const naturalCompare = (a: string, b: string) => a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });
    const sortedByName = recentFiles.slice().sort((a, b) => naturalCompare(a.name, b.name));
    const milestones = d.timeline?.milestones ?? [];
    const latestDeliv = latestDeliverable(d.deliverables);
    const { done, total, pct } = this.progress();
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
          this.openExternalFoldersModal();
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
        checked: task.completed,
        meta: task.due ? (overdue ? `逾期 ${task.due.slice(5)}` : `${task.due.slice(5)}`) : undefined,
        statusLabel: overdue ? "逾期" : task.priority === "urgent" ? "紧急" : task.priority === "high" ? "高" : undefined,
        tone: task.completed ? "done" : overdue ? "urgent" : task.priority === "urgent" ? "urgent" : task.priority === "high" ? "warn" : "default",
        onToggle: () => void this.toggleTaskFromOverview(task),
        onOpen: () => this.openTaskDrawerFromOverview(task),
      };
    };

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

    const stagesDone = milestones.filter((m) => m.completed).length;
    const stages = milestones.length > 0 && kind !== "life"
      ? milestones.map((m) => ({
          label: m.name,
          state: m.completed ? ("done" as const) : m.progress > 0 ? ("current" as const) : ("todo" as const),
          hint: m.date ? m.date.slice(5) : undefined,
        }))
      : undefined;
    const stageSummary = stages ? `阶段完成 ${stagesDone}/${stages.length}（与任务完成率分开）` : undefined;

    const statsSummary: OverviewStatsSummary = {
      title: "项目统计",
      completionPct: pct,
      completionLabel: "任务完成率",
      rows: [
        { label: "阶段", value: statusLabel },
        { label: "任务", value: `${done} / ${total}` },
        { label: "项目文件", value: `${this.projectStats?.totalFiles ?? recentFiles.length} 个` },
        { label: "健康度", value: this.health ? String(this.health.score) : "暂无数据", warn: Boolean(this.health && this.health.score < 50) },
        { label: "最新交付", value: latestDeliv?.name || "暂无" },
      ],
    };

    const mainCards: OverviewMainCard[] = [];
    const sideCards: OverviewSideCard[] = [];
    let planGantt: OverviewPlanGantt | undefined;
    let resources: OverviewResourceItem[] = [];
    let resourcesTitle: string | undefined;

    if (kind === "research") {
      // 稿 02：科研 — 技术路线、研究计划（全项目任务+缩放入口）、数据与脚本（仅已配置）、最近实验记录、备忘
      planGantt = this.buildOverviewPlanGantt("研究计划", tasks, milestones);
      const expFiles = recentFiles.filter((f) => /实验|记录|核对|分析|日志|exp|log/i.test(f.path));
      const pickedExp = (expFiles.length > 0 ? expFiles : recentFiles).slice(0, 5);
      const resFiles = recentFiles
        .filter((f) => /数据|脚本|资源|资料|data|script/i.test(f.path))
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
      sideCards.push({
        id: "research-tasks",
        title: "待推进事项",
        meta: sortedPending.length ? `${sortedPending.length} 项` : undefined,
        kind: "checklist",
        actionLabel: "全部任务",
        onAction: () => this.switchToTab("tasks"),
        items: sortedPending.slice(0, 5).map(taskRow),
        emptyText: "暂无待推进事项",
      });
      if (pickedExp.length > 0) {
        sideCards.push({
          id: "research-exp",
          title: expFiles.length > 0 ? "最近实验记录" : "最近工作文档",
          kind: "list",
          actionLabel: "文件",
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
        actionLabel: "编辑",
        onAction: () => this.openProjectDetails(),
        text: memoText,
        emptyText: "点击编辑补充核心问题或核对备忘",
      });
    } else if (kind === "course") {
      // 稿 03：课程 — 章节自然数字序、定位当前章与继续阅读、作业关联原任务、无考试日期不倒数、课程资源
      const chapterRegex = /第\s*[零一二三四五六七八九十百\d]+\s*[章节讲课]|chapter\s*\d+|ch\s*\d+/i;
      const chapterFiles = sortedByName.filter((f) => chapterRegex.test(f.name));
      const allChapters = chapterFiles.length > 0 ? chapterFiles : sortedByName.filter((f) => f.path.endsWith(".md"));
      const recentChapter = recentFiles.find((f) => allChapters.some((ch) => ch.path === f.path)) ?? allChapters[0];
      const currentIdx = recentChapter ? allChapters.findIndex((ch) => ch.path === recentChapter.path) : -1;

      if (allChapters.length > 0) {
        const navHint = currentIdx >= 0
          ? `共 ${allChapters.length} 篇${currentIdx > 0 ? ` · 上一章可达` : ""}${currentIdx < allChapters.length - 1 ? ` · 下一章可达` : ""}`
          : `共 ${allChapters.length} 篇`;
        mainCards.push({
          id: "course-chapters",
          title: "课程章节",
          badge: navHint,
          searchable: true,
          searchPlaceholder: "搜索章节…",
          rows: allChapters.map((f) => {
            const isCurrent = recentChapter?.path === f.path;
            return {
              id: f.path,
              title: stripExt(f.name),
              meta: isCurrent ? undefined : relTime(f.mtime),
              active: isCurrent,
              actionLabel: isCurrent ? "继续阅读" : undefined,
              onOpen: () => void this.openRel(f.path),
            };
          }),
        });
      }

      const courseResFiles = sortedByName
        .filter((f) => !allChapters.some((ch) => ch.path === f.path))
        .slice(0, 6);
      resourcesTitle = "课程资源";
      resources = [
        ...courseResFiles.map((f) => ({
          title: stripExt(f.name),
          subtitle: relOf(f.path).split("/").slice(0, -1).join("/") || relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
        ...externalResources,
      ];

      sideCards.push({
        id: "course-homework",
        title: "作业安排",
        kind: "checklist",
        actionLabel: "计划",
        onAction: () => {
          this.taskViewMode = "list";
          this.switchToTab("tasks");
        },
        items: [...sortedPending.slice(0, 5), ...completedRecent.slice(0, 2)].map(taskRow),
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
      if (examDate && /^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
        const [y, m, day] = examDate.split("-").map(Number);
        const diffDays = Math.round((new Date(y, m - 1, day, 12).getTime() - new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate(), 12).getTime()) / 86_400_000);
        examText = diffDays > 0
          ? `${examDate}（距今 ${diffDays} 天）`
          : diffDays === 0
            ? `${examDate}（今天）`
            : `${examDate}（已过 ${Math.abs(diffDays)} 天）`;
      }
      sideCards.push({
        id: "course-exam",
        title: "期末考试",
        kind: "exam",
        text: examText,
        emptyText: "尚未设置考试日期",
        primaryButton: this.data?.archived
          ? undefined
          : {
              label: examDate ? "修改日期" : "设置日期",
              onClick: () => this.openExamDateModal(),
            },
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
        actionLabel: "提交包",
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
        emptyText: "暂无交付物，点击「提交包」选择文件并预览打包",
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
        actionLabel: "编辑",
        onAction: () => this.openProjectDetails(),
        text: planNoteLines.join("\n"),
      });

      resourcesTitle = "外部文件夹与资料入口";
      resources = [
        ...externalResources,
        ...recentFiles.slice(0, 4).map((f) => ({
          title: stripExt(f.name),
          subtitle: relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
      ];
    } else if (kind === "skill") {
      // 稿 05：技能 — 只保留练习旁一个继续按钮；无路径时直接展示最近练习；案例/最近文件卡片
      const latestPractice = recentFiles[0];
      const caseFiles = recentFiles
        .filter((f) => /案例|case|练习|demo|作品/i.test(f.path))
        .slice(0, 6);
      const pickedCases = caseFiles.length > 0 ? caseFiles : recentFiles.slice(1, 7);

      if (pickedCases.length > 0) {
        mainCards.push({
          id: "skill-cases",
          title: caseFiles.length > 0 ? "案例与练习" : "最近练习文件",
          layout: "cards",
          rows: pickedCases.map((f) => ({
            id: f.path,
            title: stripExt(f.name),
            meta: relOf(f.path).split("/").slice(0, -1).join("/") || relTime(f.mtime),
            onOpen: () => void this.openRel(f.path),
          })),
        });
      }

      if (latestPractice) {
        sideCards.push({
          id: "skill-continue",
          title: "继续练习",
          kind: "continue",
          text: stripExt(latestPractice.name),
          emptyText: `上次打开：${relTime(latestPractice.mtime)}`,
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
        actionLabel: "全部任务",
        onAction: () => this.switchToTab("tasks"),
        items: sortedPending.slice(0, 5).map(taskRow),
        emptyText: "暂无待练任务",
      });

      resourcesTitle = "常用资料与外部目录";
      resources = [
        ...externalResources,
        ...recentFiles.slice(0, 4).map((f) => ({
          title: stripExt(f.name),
          subtitle: relTime(f.mtime),
          icon: pickIcon(f.path),
          onOpen: () => void this.openRel(f.path),
        })),
      ];
    } else if (kind === "life") {
      // 稿 06：生活 — 普通生活项目默认任务与资料，无日期不强制填写行程
      const datedTasks = tasks.filter((t) => Boolean(t.due || t.startDate));
      const datedRows: OverviewRichRow[] = [];
      for (const task of datedTasks.slice(0, 10)) {
        const day = task.startDate || task.due || "未注明日期";
        datedRows.push({
          id: task.id || task.raw,
          groupLabel: day,
          meta: task.dueTime || (task.startDate && task.due && task.startDate !== task.due ? `至 ${task.due.slice(5)}` : undefined),
          title: task.text,
          checked: task.completed,
          onOpen: () => this.openTaskDrawerFromOverview(task),
        });
      }
      if (datedRows.length > 0) {
        mainCards.push({
          id: "life-itinerary",
          title: "日程与安排",
          layout: "timeline",
          rows: datedRows,
        });
      }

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
        actionLabel: "全部任务",
        onAction: () => this.switchToTab("tasks"),
        items: [...sortedPending.slice(0, 6), ...completedRecent.slice(0, 2)].map(taskRow),
        emptyText: "暂无待办事项",
        primaryButton: this.data?.archived
          ? undefined
          : {
              label: "+ 添加待办",
              onClick: () => void this.openAddTaskModal(),
            },
      });
      if (memoText) {
        sideCards.push({
          id: "life-memo",
          title: "项目备忘",
          kind: "notes",
          actionLabel: "编辑",
          onAction: () => this.openProjectDetails(),
          text: memoText,
        });
      }
    } else {
      // 通用项目
      const latest = recentFiles[0];
      if (latest) {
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
        onAction: () => this.switchToTab("tasks"),
        items: sortedPending.slice(0, 6).map(taskRow),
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
      stages,
      stageSummary,
      stageLayout: kind === "skill" ? "cards" : "track",
      planGantt,
      mainCards: mainCards.length > 0 ? mainCards : undefined,
      sideCards: sideCards.length > 0 ? sideCards : undefined,
      statsSummary,
      resources: resources.length > 0 ? resources : undefined,
      resourcesTitle,
      resourceAction: {
        label: "管理外部目录",
        onClick: () => this.openExternalFoldersModal(),
      },
      bottomSlot: (slotEl) => this.renderOverviewAnalyticsToggle(slotEl),
    };
  }

  private renderOverviewAnalyticsToggle(container: HTMLElement): void {
    const wrap = container.createDiv({ cls: "zd-console-analytics-fold" });
    const header = wrap.createDiv({ cls: "zd-console-analytics-bar" });
    const toggleBtn = header.createEl("button", {
      cls: "zd-console-analytics-toggle",
      attr: {
        type: "button",
        "aria-expanded": String(this.overviewAnalyticsExpanded),
      },
    });
    toggleBtn.createSpan({
      text: this.overviewAnalyticsExpanded ? "收起活动统计与热力图" : "展开活动统计与热力图（近一年活跃度 / 30天趋势）",
    });

    const panel = wrap.createDiv({ cls: "zd-console-analytics-panel" });
    const sync = () => {
      toggleBtn.setAttribute("aria-expanded", String(this.overviewAnalyticsExpanded));
      const label = toggleBtn.querySelector("span");
      if (label) {
        label.textContent = this.overviewAnalyticsExpanded
          ? "收起活动统计与热力图"
          : "展开活动统计与热力图（近一年活跃度 / 30天趋势）";
      }
      if (this.overviewAnalyticsExpanded) {
        panel.empty();
        panel.removeClass("is-collapsed");
        void this.analytics(panel);
      } else {
        this.disposeHeatmap();
        panel.empty();
        panel.addClass("is-collapsed");
      }
    };

    toggleBtn.addEventListener("click", () => {
      this.overviewAnalyticsExpanded = !this.overviewAnalyticsExpanded;
      sync();
    });
    sync();
  }

  /** P5 项目内限定范围全文搜索（标题/别名/小节/路径/任务/正文，可取消，支持分屏打开） */
  private openProjectSearchModal(): void {
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "当前项目";
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.titleEl.setText(`搜索「${projectName}」`);
    const content = modal.contentEl;
    const input = content.createEl("input", {
      attr: { type: "search", placeholder: "搜索标题、小节、任务或正文（如：换算截面）", "aria-label": "项目内全文搜索" },
    });
    const host = content.createDiv();
    let controller: AbortController | null = null;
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
      if (hit.file) {
        const leaf = split ? this.app.workspace.getLeaf("split") : this.app.workspace.getLeaf(false);
        const target = hit.heading ? `${hit.path}#${hit.heading}` : hit.path;
        if (split && leaf) {
          void leaf.openFile(hit.file, hit.line !== undefined ? { eState: { line: hit.line } } : undefined);
        } else {
          this.app.workspace.openLinkText(target, "");
        }
        modal.close();
      } else if (hit.task) {
        modal.close();
        new TaskDrawerModal(this.app, {
          mode: "edit",
          task: hit.task,
          projects: [{ key: projectPath, name: projectName, projectId: this.data?.projectId ?? null }],
          taskSyncService: this.taskSyncService,
          onSaved: async () => {
            this.services.clearProjectCache(projectPath);
            await this.loadProjectData();
            this.render();
          },
          onOpenFile: (p, rel) => void this.openRel(`${p}/${rel}`),
        }).open();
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
          onOpen: () => openHit(hit, false),
          onSplit: hit.file ? () => openHit(hit, true) : undefined,
        })),
      });
    };

    const runSearch = () => {
      controller?.abort();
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
          if (!next.signal.aborted) renderList(query, partial, true);
        },
      }).then((finalHits) => {
        if (!next.signal.aborted) renderList(query, finalHits, false);
      });
    };

    input.addEventListener("input", runSearch);
    modal.onClose = () => {
      controller?.abort();
    };
    renderList("", [], false);
    modal.open();
    window.setTimeout(() => input.focus(), 0);
  }

  /** P4 本机外部目录绑定管理（仅存 localStorage，不写入 .home，不入迁移包） */
  private openExternalFoldersModal(): void {
    const projectPath = this.projPath;
    const projectId = this.data?.projectId ?? null;
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.titleEl.setText("外部目录绑定（仅本机）");
    const content = modal.contentEl;

    const renderList = () => {
      content.empty();
      content.createEl("p", {
        text: "用于关联项目外的大型数据、图纸或模型目录。绑定仅保存在当前设备，不写入 .home，也不会随迁移包传输或标记为已备份。",
      });
      const bindings = this.externalFolderService.getBindings(projectId, projectPath);
      const list = content.createDiv({ cls: "zc-list" });
      if (bindings.length === 0) {
        list.createDiv({ cls: "zc-row-sub", text: "暂未绑定外部目录" });
      }
      for (const item of bindings) {
        const row = list.createDiv({ cls: "zc-row" });
        const main = row.createDiv({ cls: "zc-row-main" });
        main.createSpan({ cls: "zc-row-text", text: `${item.label}（${item.statusLabel}）` });
        main.createSpan({ cls: "zc-row-sub", text: item.localPath });
        const openBtn = row.createEl("button", { text: "打开", attr: { type: "button" } });
        openBtn.addEventListener("click", () => {
          if (!this.externalFolderService.openBinding(item.localPath)) {
            new Notice(`路径：${item.localPath}`);
          }
        });
        const rmBtn = row.createEl("button", { text: "移除", attr: { type: "button" } });
        rmBtn.addEventListener("click", () => {
          this.externalFolderService.removeBinding(projectId, projectPath, item.id);
          renderList();
        });
      }

      let label = "";
      let localPath = "";
      new Setting(content)
        .setName("显示名称")
        .addText((text) => text.setPlaceholder("例如：原始观测数据").onChange((v) => { label = v; }));
      new Setting(content)
        .setName("本机目录路径")
        .addText((text) => text.setPlaceholder("/Volumes/Data/Loess").onChange((v) => { localPath = v; }));
      new Setting(content).addButton((btn) =>
        btn.setButtonText("绑定目录").setCta().onClick(() => {
          const res = this.externalFolderService.addBinding(projectId, projectPath, { label, localPath });
          new Notice(res.message);
          if (res.ok) renderList();
        }),
      );
    };

    renderList();
    modal.open();
  }

  /** P4 原生 YAML 项目标签维护（先预览差异，确认后应用，异常 YAML 自动跳过） */
  private openProjectTagMaintenanceModal(): void {
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "项目";
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.titleEl.setText("原生 YAML 项目标签维护");
    const content = modal.contentEl;
    content.createEl("p", {
      text: `仅处理「${projectPath}」目录内的 Markdown 文件；保留所有手工标签与其他 YAML 属性，异常 YAML 自动跳过。`,
    });

    let addTag = `项目/${projectName}`;
    let removeTag = "";
    let currentPlan: ProjectTagPlan | null = null;

    new Setting(content)
      .setName("添加项目标签")
      .addText((text) => text.setValue(addTag).setPlaceholder("例如 项目/混凝土结构").onChange((v) => { addTag = v; }));
    new Setting(content)
      .setName("移除旧标签（可选）")
      .setDesc("用于项目改名或迁移时清理明确的旧标签；留空则不删除任何标签。")
      .addText((text) => text.setValue(removeTag).setPlaceholder("例如 项目/旧名称").onChange((v) => { removeTag = v; }));

    const previewBox = content.createDiv({ cls: "zc-list" });
    const actionBar = new Setting(content);
    const applyBtn = actionBar.addButton((btn) =>
      btn.setButtonText("应用变更").setCta().setDisabled(true).onClick(() => {
        if (!currentPlan) return;
        const plan = currentPlan;
        void (async () => {
          for (const item of plan.items) {
            if (item.action !== "unchanged" && item.action !== "skipped") {
              this.activityLog?.markAutomatedPath(item.path, 8000);
            }
          }
          const result = await applyProjectTagChanges(this.app, plan);
          new Notice(`已更新 ${result.updated} 篇，跳过 ${result.skipped} 篇${result.failed.length ? `，失败 ${result.failed.length} 篇` : ""}`);
          modal.close();
        })();
      }),
    );
    void applyBtn;

    const previewSetting = actionBar.addButton((btn) =>
      btn.setButtonText("生成预览").onClick(() => {
        void (async () => {
          previewBox.empty();
          const plan = await previewProjectTagChanges(this.app, projectPath, { addTag, removeTag });
          currentPlan = plan;
          previewBox.createDiv({
            text: `新增 ${plan.counts.add} · 替换 ${plan.counts.replace} · 移除 ${plan.counts.remove} · 无变化 ${plan.counts.unchanged} · 跳过 ${plan.counts.skipped}`,
          });
          for (const item of plan.items.slice(0, 60)) {
            if (item.action === "unchanged") continue;
            const detail = item.action === "skipped"
              ? `跳过（${item.reason}）`
              : `${item.beforeTags.join(", ") || "无"} → ${item.afterTags.join(", ") || "无"}`;
            previewBox.createDiv({ cls: "zc-row", text: `[${item.action}] ${item.path} · ${detail}` });
          }
          const btnEl = actionBar.settingEl.querySelector<HTMLButtonElement>(".mod-cta");
          if (btnEl) btnEl.disabled = plan.counts.add + plan.counts.replace + plan.counts.remove === 0;
        })();
      }),
    );
    void previewSetting;

    modal.open();
  }

  private openProjectDetails(): void {
    if (!this.data) return;
    const container = this.containerEl.children[1] as HTMLElement | undefined;
    const useInlineDrawer = Boolean(container && container.clientWidth >= 960);

    if (useInlineDrawer) {
      if (this.showPropertiesDrawer) {
        this.showPropertiesDrawer = false;
        this.propertiesDraft = null;
        this.propertiesValidationError = "";
        this.propertiesConflictNotice = "";
        this.render();
        return;
      }
      const snapshot = this.data;
      this.propertiesDraft = {
        name: snapshot.name || "",
        category: snapshot.type || "通用",
        summary: snapshot.description || "",
        notes: snapshot.overview?.markdown || "",
      };
      this.propertiesValidationError = "";
      this.propertiesConflictNotice = "";
      this.propertiesSaving = false;
      this.showPropertiesDrawer = true;
      this.render();
      return;
    }

    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const snapshot = structuredClone(this.data);
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    const host = modal.contentEl;
    let draft: ProjectFormDraft = {
      name: snapshot.name || "",
      category: snapshot.type || "通用",
      summary: snapshot.description || "",
      notes: snapshot.overview?.markdown || "",
    };
    let validationError = "";
    let conflictNotice = "";
    let saving = false;

    const categorySet = new Set<string>([
      "课程",
      "科研",
      "竞赛",
      "技能",
      "生活",
      "通用",
      ...this.settingsManager.getSettings().homepage.projectCategories.map((c) => c.name).filter(Boolean),
      draft.category,
    ]);

    const renderForm = () => {
      renderProjectFormPanel(host, {
        mode: "edit",
        draft,
        categories: Array.from(categorySet),
        readonlyPath: projectPath,
        validationError: validationError || undefined,
        conflictNotice: conflictNotice || undefined,
        saving,
        onChange: (patch) => {
          draft = { ...draft, ...patch };
          const hadBanner = Boolean(validationError || conflictNotice);
          validationError = "";
          conflictNotice = "";
          if (hadBanner) renderForm();
        },
        onCancel: () => modal.close(),
        onSubmit: () => {
          if (saving) return;
          const cleanName = draft.name.trim();
          if (!cleanName) {
            validationError = "项目名称不能为空";
            renderForm();
            return;
          }
          saving = true;
          renderForm();
          void (async () => {
            try {
              const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
                if ((latest.projectId ?? null) !== (snapshot.projectId ?? null)) return false;
                latest.name = cleanName;
                latest.type = draft.category.trim() || "通用";
                latest.description = draft.summary.trim();
                latest.overview = { ...(latest.overview ?? { markdown: "" }), markdown: draft.notes };
                latest.updatedAt = formatDate(new Date());
              });
              if (!saved) {
                conflictNotice = "保存未完成：项目身份变化或已被外部修改，你的草稿已保留";
                saving = false;
                renderForm();
                return;
              }
              this.services.clearProjectCache(projectPath);
              if (epoch === this.fileEpoch && projectPath === this.projPath) {
                await this.loadProjectData();
                if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
              }
              new Notice("项目属性已保存");
              modal.close();
            } catch (error) {
              validationError = `保存失败：${error instanceof Error ? error.message : String(error)}`;
              saving = false;
              renderForm();
            }
          })();
        },
      });
    };

    modal.open();
    renderForm();
  }

  /** 稿 14：宽屏右侧项目属性编辑抽屉，保留左侧项目上下文与只读物理路径 */
  private renderPropertiesDrawer(drawer: HTMLElement): void {
    const snapshot = this.data;
    if (!snapshot) return;
    const projectPath = this.projPath;
    const projectId = snapshot.projectId ?? null;
    const epoch = this.fileEpoch;
    if (!this.propertiesDraft) {
      this.propertiesDraft = {
        name: snapshot.name || "",
        category: snapshot.type || "通用",
        summary: snapshot.description || "",
        notes: snapshot.overview?.markdown || "",
      };
    }
    const categorySet = new Set<string>([
      "课程",
      "科研",
      "竞赛",
      "技能",
      "生活",
      "通用",
      ...this.settingsManager.getSettings().homepage.projectCategories.map((c) => c.name).filter(Boolean),
      this.propertiesDraft.category,
    ]);

    const closeDrawer = () => {
      this.showPropertiesDrawer = false;
      this.propertiesDraft = null;
      this.propertiesValidationError = "";
      this.propertiesConflictNotice = "";
      this.propertiesSaving = false;
      this.render();
    };

    const redraw = () => {
      if (!drawer.isConnected || !this.propertiesDraft) return;
      renderProjectFormPanel(drawer, {
        mode: "edit",
        draft: this.propertiesDraft,
        categories: Array.from(categorySet),
        readonlyPath: projectPath,
        validationError: this.propertiesValidationError || undefined,
        conflictNotice: this.propertiesConflictNotice || undefined,
        saving: this.propertiesSaving,
        onChange: (patch) => {
          if (!this.propertiesDraft) return;
          this.propertiesDraft = { ...this.propertiesDraft, ...patch };
          const hadBanner = Boolean(this.propertiesValidationError || this.propertiesConflictNotice);
          this.propertiesValidationError = "";
          this.propertiesConflictNotice = "";
          if (hadBanner) redraw();
        },
        onCancel: closeDrawer,
        onSubmit: () => {
          if (this.propertiesSaving || !this.propertiesDraft) return;
          const draft = this.propertiesDraft;
          const cleanName = draft.name.trim();
          if (!cleanName) {
            this.propertiesValidationError = "项目名称不能为空";
            redraw();
            return;
          }
          this.propertiesSaving = true;
          redraw();
          void (async () => {
            try {
              const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
                if ((latest.projectId ?? null) !== projectId) return false;
                latest.name = cleanName;
                latest.type = draft.category.trim() || "通用";
                latest.description = draft.summary.trim();
                latest.overview = { ...(latest.overview ?? { markdown: "" }), markdown: draft.notes };
                latest.updatedAt = formatDate(new Date());
              });
              if (!saved) {
                this.propertiesConflictNotice = "保存未完成：项目身份变化或已被外部修改，你的草稿已保留";
                this.propertiesSaving = false;
                redraw();
                return;
              }
              this.services.clearProjectCache(projectPath);
              this.propertiesSaving = false;
              this.showPropertiesDrawer = false;
              this.propertiesDraft = null;
              this.propertiesValidationError = "";
              this.propertiesConflictNotice = "";
              if (epoch === this.fileEpoch && projectPath === this.projPath) {
                await this.loadProjectData();
                if (epoch === this.fileEpoch && projectPath === this.projPath) this.render();
              }
              new Notice("项目属性已保存");
            } catch (error) {
              this.propertiesValidationError = `保存失败：${error instanceof Error ? error.message : String(error)}`;
              this.propertiesSaving = false;
              redraw();
            }
          })();
        },
      });
    };

    redraw();
  }

  /** 任务列表 */
  private tasks(c: HTMLElement, preview = false) {
    const d = this.data!;
    const remaining = d.tasks.filter((task) => !task.completed).length;
    const shell = this.createPanelShell(c, {
      eyebrow: "当前焦点",
      title: preview ? "任务与交付物" : "任务",
      meta: `${remaining} 项待处理`,
    });
    const add = shell.heading.createEl("button", {
      cls: "zc-add-btn zc-add-btn--inline",
      attr: { type: "button", "aria-label": "添加任务" },
    });
    add.appendChild(svg("plus"));
    add.createSpan({ text: "添加任务" });
    add.disabled = Boolean(this.data?.archived);
    add.addEventListener("click", () => {
      if (this.data?.archived) {
        new Notice("项目已归档冻结，请先取消归档");
        return;
      }
      this.openAddTaskModal();
    });
    if (preview) {
      const deliveries = shell.heading.createEl("button", { cls: "zc-panel-action", text: "交付物", attr: { type: "button" } });
      deliveries.addEventListener("click", () => { this.tab = "deliverables"; this.render(); });
    }

    this.renderQuickTaskForm(shell.body);

    if (!preview) {
      const modeBar = shell.body.createDiv({ cls: "zc-timeline-filters" });
      const modes: Array<{ id: "list" | "calendar" | "gantt" | "classic"; label: string }> = [
        { id: "list", label: "列表" },
        { id: "calendar", label: "月历" },
        { id: "gantt", label: "甘特" },
        { id: "classic", label: "经典" },
      ];
      for (const mode of modes) {
        const btn = modeBar.createEl("button", {
          cls: `zc-timeline-filter${this.taskViewMode === mode.id ? " is-active" : ""}`,
          text: mode.label,
          attr: { type: "button", "aria-pressed": String(this.taskViewMode === mode.id) },
        });
        btn.addEventListener("click", () => {
          if (this.taskViewMode === mode.id) return;
          this.taskViewMode = mode.id;
          c.empty();
          this.tasks(c, false);
        });
      }

      if (this.taskViewMode !== "classic") {
        this.renderUnifiedTasksView(shell.body, c);
        return;
      }
    }

    const list = shell.body.createDiv({ cls: "zc-list" });

    if (!d.tasks.length) {
      const e = list.createDiv({ cls: "zc-empty" });
      e.createDiv({ cls: "zc-empty-icon" }).innerHTML = SVG.checkSquare;
      e.createDiv({ cls: "zc-empty-title", text: "暂无任务" });
      e.createDiv({ cls: "zc-empty-sub", text: "添加第一个任务开始追踪进度" });
      return;
    }

    const pending = sortPendingProjectTasks(d.tasks);
    const done = d.tasks.map((t, i) => ({ t, i })).filter((x) => x.t.completed);

    for (const { t, i } of pending) this.taskRow(list, t, i);
    if (done.length && pending.length) list.createDiv({ cls: "zc-divider" });
    for (const { t, i } of done) this.taskRow(list, t, i);

  }

  /** P3 统一任务视图：列表 / 月历 / 详情抽屉共用同一任务集合 */
  private renderUnifiedTasksView(body: HTMLElement, tabContainer: HTMLElement): void {
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "当前项目";
    const epoch = this.fileEpoch;
    const tasks = this.timelineTasks;

    const workspace = body.createDiv({ cls: "zc-unified-tasks-host" });
    const panelHost = workspace.createDiv({ cls: "zc-unified-tasks-main" });
    const drawerHost = workspace.createDiv({ cls: "zc-unified-tasks-drawer" });

    const refreshAll = async () => {
      await this.loadProjectData();
      if (!tabContainer.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      tabContainer.empty();
      this.tasks(tabContainer, false);
    };

    const openDrawerForTask = (task: Task) => {
      this.activeDrawerTask = task;
      this.taskDrawerDraft = {
        title: task.text,
        projectKey: task.projectPath,
        startDate: task.startDate ?? "",
        due: task.due ?? "",
        dueTime: task.dueTime ?? "",
        priority: toDrawerPriority(task.priority),
        linkedFile: task.linkedFile,
        notes: task.notes ?? "",
      };
      this.taskDrawerDirty = false;
      this.taskDrawerError = "";
      this.taskDrawerConflict = "";
      renderDrawer();
    };

    const closeDrawer = () => {
      this.activeDrawerTask = null;
      this.taskDrawerDraft = null;
      this.taskDrawerDirty = false;
      this.taskDrawerError = "";
      this.taskDrawerConflict = "";
      drawerHost.empty();
    };

    const renderDrawer = () => {
      drawerHost.empty();
      const source = this.activeDrawerTask;
      const draft = this.taskDrawerDraft;
      if (!source || !draft) return;
      const persistSubtasks = async (nextSubtasks: NonNullable<Task["subtasks"]>, failMsg: string) => {
        if (this.data?.archived) {
          new Notice("项目已归档冻结，请先取消归档");
          renderDrawer();
          return;
        }
        const ok = await this.taskSyncService.updateTask(
          projectPath,
          source.id || source.raw,
          {
            text: source.text,
            due: source.due,
            dueTime: source.dueTime,
            priority: source.priority,
            tags: source.tags,
            linkedFile: source.linkedFile,
            notes: source.notes,
            subtasks: nextSubtasks,
          },
          source,
        );
        if (!ok) {
          new Notice(failMsg);
          renderDrawer();
          return;
        }
        this.services.clearProjectCache(projectPath);
        await this.loadProjectData();
        const refreshed = this.timelineTasks.find((item) => item.id === source.id);
        if (refreshed) this.activeDrawerTask = refreshed;
        renderPanel();
        renderDrawer();
      };
      renderTaskDetailDrawer(drawerHost, {
        mode: "edit",
        draft,
        projects: [{ key: projectPath, name: projectName }],
        subtasks: source.subtasks?.map((sub, idx) => ({
          id: String(idx),
          title: sub.text,
          completed: Boolean(sub.completed),
          onToggle: (completed) => {
            if (!source.subtasks) return;
            const nextSubtasks = source.subtasks.map((item, i) =>
              i === idx ? { text: item.text, completed } : { text: item.text, completed: Boolean(item.completed) },
            );
            void persistSubtasks(nextSubtasks, "子任务更新失败，任务可能已被外部修改");
          },
          onRemove: () => {
            if (!source.subtasks) return;
            const nextSubtasks = source.subtasks
              .filter((_, i) => i !== idx)
              .map((item) => ({ text: item.text, completed: Boolean(item.completed) }));
            void persistSubtasks(nextSubtasks, "子任务删除失败，任务可能已被外部修改");
          },
        })),
        onAddSubtask: (title) => {
          const nextSubtasks = [
            ...(source.subtasks ?? []).map((item) => ({ text: item.text, completed: Boolean(item.completed) })),
            { text: title, completed: false },
          ];
          void persistSubtasks(nextSubtasks, "子任务添加失败，任务可能已被外部修改");
        },
        validationError: this.taskDrawerError || undefined,
        conflictNotice: this.taskDrawerConflict || undefined,
        dirty: this.taskDrawerDirty,
        saving: this.taskDrawerSaving,
        onChange: (patch) => {
          const base = this.taskDrawerDraft ?? draft;
          this.taskDrawerDraft = { ...base, ...patch };
          this.taskDrawerDirty = true;
          const hadBanner = Boolean(this.taskDrawerError || this.taskDrawerConflict);
          this.taskDrawerError = "";
          this.taskDrawerConflict = "";
          // 避免每次输入替换 DOM 导致焦点丢失；仅在切换优先级、关联文件或需清除告警条时重绘
          if (hadBanner || "priority" in patch || "linkedFile" in patch) {
            renderDrawer();
          } else {
            const cancelBtn = drawerHost.querySelector<HTMLButtonElement>(".zd-task-drawer__actions .zd-task-drawer__secondary-btn");
            if (cancelBtn) cancelBtn.textContent = "返回";
          }
        },
        onOpenLinkedFile: draft.linkedFile
          ? () => {
              void this.openRel(draft.linkedFile!);
            }
          : undefined,
        onClearLinkedFile: draft.linkedFile
          ? () => {
              const base = this.taskDrawerDraft ?? draft;
              this.taskDrawerDraft = { ...base, linkedFile: undefined };
              this.taskDrawerDirty = true;
              renderDrawer();
            }
          : undefined,
        onPickLinkedFile: () => {
          const modal = new Modal(this.app);
          modal.titleEl.setText("选择关联笔记");
          const files = this.recent(Number.MAX_SAFE_INTEGER);
          const prefix = projectPath.endsWith("/") ? projectPath : `${projectPath}/`;
          const searchInput = modal.contentEl.createEl("input", {
            attr: { type: "search", placeholder: "输入文件名或相对路径筛选" },
          });
          searchInput.style.width = "100%";
          const listEl = modal.contentEl.createDiv({ cls: "zc-list" });
          const renderChoices = () => {
            listEl.empty();
            const q = searchInput.value.trim().toLocaleLowerCase();
            const matches = files
              .map((f) => ({ file: f, rel: f.path.startsWith(prefix) ? f.path.slice(prefix.length) : f.path }))
              .filter(({ rel, file }) => !q || rel.toLocaleLowerCase().includes(q) || file.name.toLocaleLowerCase().includes(q))
              .slice(0, 80);
            if (!matches.length) {
              listEl.createDiv({ text: "没有匹配的文件" });
              return;
            }
            for (const { rel } of matches) {
              const row = listEl.createDiv({ cls: "zc-row zc-clickable", text: rel });
              row.addEventListener("click", () => {
                const base = this.taskDrawerDraft ?? draft;
                this.taskDrawerDraft = { ...base, linkedFile: rel };
                this.taskDrawerDirty = true;
                renderDrawer();
                modal.close();
              });
            }
          };
          searchInput.addEventListener("input", renderChoices);
          renderChoices();
          modal.open();
        },
        onDelete: () => {
          if (this.data?.archived) {
            new Notice("项目已归档冻结，请先取消归档");
            return;
          }
          void (async () => {
            const deleted = await this.taskSyncService.deleteTaskWithUndo(source);
            if (!deleted) {
              new Notice("删除失败，任务可能已被外部修改");
              return;
            }
            closeDrawer();
            this.services.clearProjectCache(projectPath);
            await refreshAll();
            const notice = new Notice("任务已删除 — 点击此处撤销", 6000);
            notice.noticeEl.addEventListener("click", () => {
              void (async () => {
                if (await this.taskSyncService.restoreTask(deleted)) {
                  this.services.clearProjectCache(projectPath);
                  await refreshAll();
                  new Notice("已撤销删除");
                } else {
                  new Notice("撤销失败：项目或任务已变化");
                }
              })();
            });
          })();
        },
        onCancel: closeDrawer,
        onSave: () => {
          if (this.data?.archived) {
            this.taskDrawerError = "项目已归档冻结，请先取消归档后再修改任务";
            renderDrawer();
            return;
          }
          if (this.taskDrawerSaving) return;
          const currentDraft = this.taskDrawerDraft ?? draft;
          const title = currentDraft.title.trim();
          if (!title) {
            this.taskDrawerError = "请填写任务名称";
            renderDrawer();
            return;
          }
          if (!isTaskScheduleValid(currentDraft.due, currentDraft.dueTime, currentDraft.startDate)) {
            this.taskDrawerError = currentDraft.dueTime && !currentDraft.due
              ? "填写截止时刻前请先选择截止日期"
              : "开始日期不能晚于截止日期";
            renderDrawer();
            return;
          }
          this.taskDrawerSaving = true;
          renderDrawer();
          void (async () => {
            try {
              const ok = await this.taskSyncService.updateTask(
                projectPath,
                source.id || source.raw,
                {
                  text: title,
                  startDate: currentDraft.startDate,
                  due: currentDraft.due,
                  dueTime: currentDraft.dueTime,
                  priority: fromDrawerPriority(currentDraft.priority),
                  linkedFile: currentDraft.linkedFile,
                  notes: currentDraft.notes,
                },
                source,
              );
              if (!ok) {
                this.taskDrawerConflict = "保存未完成：任务可能已被其他窗口修改，你的草稿已保留";
                return;
              }
              this.services.clearProjectCache(projectPath);
              closeDrawer();
              await refreshAll();
              new Notice("任务已更新");
            } catch (error) {
              this.taskDrawerError = `保存失败：${error instanceof Error ? error.message : String(error)}`;
            } finally {
              this.taskDrawerSaving = false;
              if (this.activeDrawerTask) renderDrawer();
            }
          })();
        },
      });
    };

    const renderPanel = () => {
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
          onOpenTask: openDrawerForTask,
        });
        renderTaskListPanel(panelHost, {
          title: "任务列表",
          scheduledCount: listModel.scheduledCount,
          unscheduledCount: listModel.unscheduledCount,
          filters: listModel.filters,
          groups: listModel.groups,
          onCreate: () => {
            if (this.data?.archived) {
              new Notice("项目已归档冻结，请先取消归档");
              return;
            }
            new TaskDrawerModal(this.app, {
              mode: "create",
              defaultProjectKey: projectPath,
              projects: [{ key: projectPath, name: projectName, projectId: this.data?.projectId ?? null }],
              taskSyncService: this.taskSyncService,
              onSaved: refreshAll,
            }).open();
          },
        });
      } else if (this.taskViewMode === "gantt") {
        const timeline = projectFullProjectTimeline({
          tasks,
          milestones: this.data?.timeline?.milestones ?? [],
          now: new Date(),
          zoom: this.taskTimelineZoom,
          offsetPeriods: this.taskTimelineOffset,
          includeCompleted: true,
          onOpenTask: openDrawerForTask,
        });
        renderProjectTimelineView(panelHost, {
          timeline,
          onZoom: (zoom) => { this.taskTimelineZoom = zoom; this.taskTimelineOffset = 0; renderPanel(); },
          onShift: (delta) => { this.taskTimelineOffset += delta; renderPanel(); },
          onToday: () => { this.taskTimelineOffset = 0; renderPanel(); },
          onOpenUnscheduled: () => {
            this.taskViewMode = "list";
            this.taskListFilter = "unscheduled";
            tabContainer.empty();
            this.tasks(tabContainer, false);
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
          onOpenTask: openDrawerForTask,
          onOpenUnscheduled: () => {
            this.taskViewMode = "list";
            this.taskListFilter = "unscheduled";
            tabContainer.empty();
            this.tasks(tabContainer, false);
          },
        });
        renderMonthCalendar(panelHost, calModel);
      }
    };

    renderPanel();
    if (this.activeDrawerTask && !tasks.some((t) => t.id === this.activeDrawerTask?.id)) {
      closeDrawer();
    } else {
      renderDrawer();
    }
  }

  private renderQuickTaskForm(container: HTMLElement): void {
    if (this.data?.archived) {
      container.createDiv({ cls: "zc-snapshot-meta", text: "项目已归档冻结，暂不新增任务（点击右上角「取消归档」恢复编辑）。" });
      return;
    }
    const quick = container.createEl("form", { cls: "zc-task-quick-create" });
    const input = quick.createEl("input", { attr: { type: "text", placeholder: "输入下一步任务，回车添加", "aria-label": "新任务内容" } });
    input.value = this.quickTaskDraft;
    input.addEventListener("input", () => {
      this.quickTaskDraft = input.value;
      this.contentEl.querySelectorAll<HTMLInputElement>(".zc-task-quick-create input").forEach(other => { if (other !== input) other.value = input.value; });
    });
    const submit = quick.createEl("button", { text: "添加", cls: "mod-cta", attr: { type: "submit" } });
    const projectPath = this.projPath;
    const projectId = this.data?.projectId ?? null;
    const epoch = this.fileEpoch;
    const isCurrent = () => epoch === this.fileEpoch && projectPath === this.projPath;
    quick.addEventListener("submit", async event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text || this.quickTaskSaving) return;
      this.quickTaskSaving = true;
      submit.disabled = true;
      input.disabled = true;
      try {
        if (!isCurrent()) throw new Error("项目已切换或移动，请重新打开任务页后再添加");
        if (!await this.taskSyncService.addTask(projectPath, text, { expectedProjectId: projectId })) throw new Error("任务未保存，请重试");
        if (!isCurrent()) {
          new Notice("任务已写入原项目；当前页面已切换，请重新打开原项目核对");
          return;
        }
        this.quickTaskDraft = "";
        this.contentEl.querySelectorAll<HTMLInputElement>(".zc-task-quick-create input").forEach(field => { field.value = ""; });
        try {
          await this.loadProjectData();
        } catch (error) {
          console.error("[ProjectConsoleView] 任务已添加，刷新失败", error);
          new Notice("任务已添加，但页面刷新失败，请重新打开项目查看");
          input.disabled = false;
          submit.disabled = false;
          return;
        }
        if (!isCurrent()) return;
        this.render();
        (this.contentEl.querySelector(".zc-task-quick-create input") as HTMLInputElement | null)?.focus();
      } catch (error) {
        new Notice(String(error));
        input.disabled = false;
        submit.disabled = false;
        input.focus();
      } finally {
        this.quickTaskSaving = false;
      }
    });

  }

  private async openAddTaskModal(): Promise<void> {
    const projectPath = this.projPath;
    const projectId = this.data?.projectId ?? null;
    const epoch = this.fileEpoch;
    if (await this.openAddTaskWindow()) return;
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
    }).open();
  }

  private async openAddTaskWindow(): Promise<boolean> {
    if (!this.shouldOpenPanelsInNewWindow()) return false;
    const sourceWindow = activeWindow;
    const anchor = capturePanelAnchor(activeWindow);
    let createdLeaf: WorkspaceLeaf | null = null;
    try {
      const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_PROJECT_TASK_CREATE)[0];
      const leaf = existing || (createdLeaf = this.app.workspace.getLeaf("window"));
      await leaf.setViewState({
        type: VIEW_TYPE_PROJECT_TASK_CREATE,
        active: true,
        state: { projectPath: this.projPath, projectId: this.data?.projectId },
      });
      if (createdLeaf) {
        try { placePanelWindow(leaf.view.containerEl.ownerDocument.defaultView, { width: 500, height: 520 }, anchor, undefined, sourceWindow); }
        catch (error) { console.warn("[ProjectConsoleView] Could not position task window.", error); }
      }
      void this.app.workspace.revealLeaf(leaf);
      return true;
    } catch (error) {
      if (createdLeaf) { try { await createdLeaf.detach(); } catch (cleanupError) { console.warn("[ProjectConsoleView] Failed to close popout.", cleanupError); } }
      console.warn("[ProjectConsoleView] Failed to open task create popout, falling back to modal.", error);
      return false;
    }
  }

  private async openSubmitDeliverablePanel(projectType: string): Promise<void> {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    let publishing = false;
    const isCurrent = () => epoch === this.fileEpoch && projectPath === this.projPath;
    const publish = async (name: string, description: string, paths: string[]): Promise<void> => {
      if (!isCurrent()) throw new Error("项目已切换或移动，请关闭此表单并重新发布");
      if (publishing) throw new Error("正在发布，请等待完成");
      publishing = true;
      try {
        const release = await this.releaseService.publish({ projectPath, projectType, releaseName: name, description, sourcePaths: [...paths] });
        new Notice(`已发布交付物：${release.name}`);
        try {
          this.services.clearProjectCache(projectPath);
          if (isCurrent()) {
            await this.loadProjectData();
            if (isCurrent()) this.render();
          }
        } catch (error) {
          console.error("[ProjectConsoleView] 交付物已发布，刷新失败", error);
          new Notice("交付物已发布，页面刷新失败，请重新打开项目；无需重复发布");
        }
      } finally { publishing = false; }
    };
    const opened = await this.openProjectPopout({
      title: "提交交付物",
      icon: "package",
      size: { width: 580, height: 620 },
      render: (container, api) => {
        let releaseName = "";
        let description = "";
        let selectedPaths: string[] = [];
        let selectedEl!: HTMLElement;
        let submitButton!: HTMLButtonElement;

        const updateSubmitState = (): void => {
          if (submitButton) submitButton.disabled = publishing || !releaseName.trim() || selectedPaths.length === 0;
        };
        const renderSelected = (): void => {
          selectedEl.empty();
          if (!selectedPaths.length) {
            selectedEl.createDiv({ cls: "zc-release-no-files", text: "尚未选择文件" });
            return;
          }
          for (const path of selectedPaths) {
            const row = selectedEl.createDiv("zc-release-selected-row");
            row.createSpan({ text: path.slice(path.lastIndexOf("/") + 1) });
            const remove = row.createEl("button", {
              text: "×",
              attr: { type: "button", "aria-label": "移除文件" },
            });
            remove.addEventListener("click", () => {
              selectedPaths = selectedPaths.filter((item) => item !== path);
              renderSelected();
              updateSubmitState();
            });
          }
        };

        container.addClass("zc-release-submit-modal");
        container.createEl("h2", { text: "提交交付物" });
        container.createDiv({
          cls: "zc-release-modal-hint",
          text: "选择的文件会复制到一个不可编辑的 ZIP 发布包，源文件不会受到影响。",
        });
        new Setting(container)
          .setName("发布名称")
          .setDesc("将作为 ZIP 文件名，例如 v1.0-首页重构")
          .addText((text) => text
            .setPlaceholder("v1.0-发布名称")
            .onChange((value) => {
              releaseName = value;
              updateSubmitState();
            }));
        new Setting(container)
          .setName("介绍")
          .setDesc("说明这个阶段完成了什么")
          .addTextArea((text) => text
            .setPlaceholder("发布说明")
            .onChange((value) => { description = value; }));

        const fileSection = container.createDiv("zc-release-files-section");
        const fileHeader = fileSection.createDiv("zc-release-files-header");
        fileHeader.createDiv({ cls: "zc-release-files-title", text: "交付文件" });
        const choose = fileHeader.createEl("button", {
          text: "选择文件",
          attr: { type: "button" },
        });
        choose.addEventListener("click", () => {
          if (!isCurrent()) { new Notice("项目已切换或移动，请重新打开发布表单"); return; }
          const files = this.releaseService.listSelectableFiles(projectPath, projectType);
          void this.openDeliverableFilePickerPanel(files, selectedPaths, (paths) => {
            if (!isCurrent()) return;
            selectedPaths = paths;
            renderSelected();
            updateSubmitState();
          }, projectPath);
        });
        selectedEl = fileSection.createDiv("zc-release-selected-files");
        renderSelected();

        const actions = container.createDiv("zendian-popout-form-actions");
        const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
        cancel.addEventListener("click", () => api.close());
        submitButton = actions.createEl("button", {
          cls: "mod-cta",
          text: "生成 ZIP 并发布",
          attr: { type: "button" },
        });
        submitButton.addEventListener("click", async () => {
          submitButton.disabled = true;
          submitButton.textContent = "正在发布...";
          try {
            await publish(releaseName, description, selectedPaths);
            api.close();
          } catch (error) {
            if (error instanceof DeliverableReleasePendingRecordError) {
              const prefix = `${projectPath}/`;
              const relativePath = error.archivePath.startsWith(prefix)
                ? error.archivePath.slice(prefix.length)
                : "";
              const notice = new Notice(`${error.message}。`, 15000);
              const recover = notice.messageEl.createEl("button", {
                text: "立即补登记",
                attr: { type: "button", "aria-label": "立即补登记已生成的发布包" },
              });
              recover.addEventListener("click", () => {
                notice.hide();
                this.openRecoverDeliverablePanel(relativePath, projectPath, epoch);
              });
            } else {
              new Notice(error instanceof Error ? error.message : "交付物发布失败");
            }
            submitButton.textContent = "生成 ZIP 并发布";
            updateSubmitState();
          }
        });
        updateSubmitState();
      },
    });
    if (!opened) {
      new SubmitDeliverableModal(this.app, projectPath, projectType, this.releaseService, publish).open();
    }
  }

  private async openDeliverableFilePickerPanel(
    files: TFile[],
    initial: string[],
    onConfirm: (paths: string[]) => void,
    projectPath = this.projPath,
  ): Promise<void> {
    const opened = await this.openProjectPopout({
      title: "选择交付文件",
      icon: "files",
      size: { width: 560, height: 720 },
      render: (container, api) => {
        const selected = new Set(initial);
        container.addClass("zc-release-picker-modal");
        container.createEl("h2", { text: "选择交付文件" });
        container.createDiv({ cls: "zc-release-modal-hint", text: "ZIP 内为扁平文件合集；同名文件不能同时提交。" });
        const search = container.createEl("input", {
          cls: "zc-release-search",
          type: "search",
          placeholder: "搜索文件名或路径",
        });
        const list = container.createDiv("zc-release-file-list");
        const count = container.createSpan("zc-release-selected-count");

        const render = (): void => {
          list.empty();
          const query = search.value.trim().toLocaleLowerCase();
          const visible = files.filter((file) => file.path.toLocaleLowerCase().includes(query));
          for (const file of visible) {
            const row = list.createEl("label", { cls: "zc-release-file-option" });
            const checkbox = row.createEl("input", { type: "checkbox" });
            checkbox.checked = selected.has(file.path);
            const copy = row.createDiv("zc-release-file-copy");
            copy.createSpan({ cls: "zc-release-file-name", text: file.name });
            copy.createSpan({
              cls: "zc-release-file-path",
              text: file.path.startsWith(`${projectPath}/`)
                ? file.path.slice(projectPath.length + 1)
                : file.path,
            });
            checkbox.addEventListener("change", () => {
              if (checkbox.checked) selected.add(file.path);
              else selected.delete(file.path);
              count.textContent = `已选择 ${selected.size} 个文件`;
            });
          }
          if (!visible.length) list.createDiv({ cls: "zc-empty-sub", text: "没有匹配的文件" });
          count.textContent = `已选择 ${selected.size} 个文件`;
        };
        search.addEventListener("input", render);
        render();

        const actions = container.createDiv("zendian-popout-form-actions");
        const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
        cancel.addEventListener("click", () => api.close());
        const confirm = actions.createEl("button", { cls: "mod-cta", text: "确认选择", attr: { type: "button" } });
        confirm.addEventListener("click", () => {
          onConfirm([...selected]);
          api.close();
        });
        window.setTimeout(() => search.focus(), 0);
      },
    });
    if (!opened) new DeliverableFilePickerModal(this.app, projectPath, files, initial, onConfirm).open();
  }

  private async openCreateCheckpointPanel(targetContainer: HTMLElement): Promise<void> {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const create = async (name: string, notes = ""): Promise<void> => {
      if (epoch !== this.fileEpoch || projectPath !== this.projPath) {
        throw new Error("项目已切换或移动，请关闭此表单并重新创建");
      }
      if (this.data?.archived) {
        throw new Error("项目已归档冻结，请先取消归档");
      }
      // Git 单轨：桌面端可用时直接提交 Git 检查点，不再重复写入双份私有快照
      if (this.projectGitService) {
        const hp = this.settingsManager?.getSettings?.().homepage;
        const gitRes = await this.projectGitService.commitCheckpoint(projectPath, name, {
          archived: false,
          notes,
          gitIgnore: this.data?.gitIgnore,
          defaultIgnore: parseGitIgnoreList(hp?.gitDefaultIgnore),
        });
        if (!gitRes.ok) {
          throw new Error(gitRes.message);
        }
        new Notice(gitRes.message);
      } else {
        await this.services.snapshots.createCheckpoint(projectPath, name);
        new Notice("项目检查点已创建");
      }
      this.services.timeline.clearCache(projectPath);
      if (epoch !== this.fileEpoch || projectPath !== this.projPath || !targetContainer.isConnected) return;
      try {
        this.render();
      } catch (error) {
        console.error("[ProjectConsoleView] 检查点已创建，刷新失败", error);
        new Notice("检查点已创建，请重新打开版本页刷新");
      }
    };
    let checkpointName = "";
    let checkpointNotes = "";
    const opened = await this.openProjectPopout({
      title: "创建检查点（Git 提交）",
      icon: "flag",
      size: { width: 480, height: 400 },
      render: (container, api) => {
        container.createEl("h2", { text: "创建检查点（Git 提交）" });
        container.createDiv({ cls: "zc-modal-hint", text: "提交当前项目所有已暂存变更，形成一个可随时恢复的历史节点。" });
        new Setting(container)
          .setName("提交名")
          .addText((text) => text
            .setPlaceholder("例如：完成第九章初稿")
            .onChange((value) => { checkpointName = value; }));
        new Setting(container)
          .setName("备注说明（可选）")
          .addTextArea((area) => area
            .setPlaceholder("记录本次修改要点或注意事项…")
            .onChange((value) => { checkpointNotes = value; }));
        const actions = container.createDiv("zendian-popout-form-actions");
        const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
        cancel.addEventListener("click", () => api.close());
        const submit = actions.createEl("button", { cls: "mod-cta", text: "提交检查点", attr: { type: "button" } });
        submit.addEventListener("click", async () => {
          submit.disabled = true;
          try {
            await create(checkpointName, checkpointNotes);
            api.close();
          } catch (error) {
            new Notice(`检查点未创建：${String(error)}`);
            submit.disabled = false;
          }
        });
      },
    });
    if (!opened) {
      new CreateCheckpointModal(this.app, create).open();
    }
  }

  private async openSnapshotRestoreConfirmPanel(
    filePath: string,
    onConfirm: () => Promise<void>,
  ): Promise<void> {
    const opened = await this.openProjectPopout({
      title: "恢复文件版本",
      icon: "history",
      size: { width: 460, height: 300 },
      render: (container, api) => {
        container.createEl("h2", { text: "恢复文件版本" });
        container.createEl("p", { text: `将 ${filePath} 恢复到所选版本。恢复前会自动保存当前内容；项目主页的已有操作历史会保留。` });
        const actions = container.createDiv("zendian-popout-form-actions");
        const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
        cancel.addEventListener("click", () => api.close());
        const submit = actions.createEl("button", { cls: "mod-warning", text: "确认恢复", attr: { type: "button" } });
        submit.addEventListener("click", async () => {
          submit.disabled = true;
          await onConfirm();
          api.close();
        });
      },
    });
    if (!opened) new ConfirmSnapshotRestoreModal(this.app, filePath, onConfirm).open();
  }

  private async openSnapshotDiffPanel(versionId: string, onRestored: () => Promise<void>): Promise<void> {
    const opened = await this.openProjectPopout({
      title: "版本差异",
      icon: "file-diff",
      size: { width: 680, height: 800 },
      render: async (container, api) => {
        container.addClass("zc-snapshot-modal");
        const loading = container.createDiv({ cls: "zc-loading", text: "读取版本差异..." });
        const comparison = await this.services.snapshots.getComparison(versionId);
        loading.remove();
        if (!comparison) {
          container.createDiv({ cls: "zc-error", text: "无法读取该快照" });
          return;
        }

        container.createEl("h2", { text: comparison.version.filePath.split("/").pop() || comparison.version.filePath });
        container.createDiv({
          cls: "zc-snapshot-meta",
          text: `${new Date(comparison.version.timestamp).toLocaleString()} · ${comparison.approximate ? "大文件，仅显示部分差异" : `+${comparison.added} / -${comparison.removed}${comparison.truncated ? "（预览已截断）" : ""}`}`,
        });
        const diff = container.createDiv({ cls: "zc-snapshot-diff" });
        if (!comparison.preview.length) {
          diff.createDiv({ cls: "zc-snapshot-no-change", text: "该版本与当前内容一致" });
        } else {
          for (const line of comparison.preview) {
            const prefix = line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " ";
            diff.createDiv({ cls: `zc-snapshot-diff-line is-${line.kind}`, text: `${prefix} ${line.text}` });
          }
        }

        const actions = container.createDiv("zendian-popout-form-actions");
        const close = actions.createEl("button", { text: "关闭", attr: { type: "button" } });
        close.addEventListener("click", () => api.close());
        const restore = actions.createEl("button", { cls: "mod-warning", text: "恢复此版本", attr: { type: "button" } });
        restore.addEventListener("click", () => {
          void this.openSnapshotRestoreConfirmPanel(comparison.version.filePath, async () => {
            const restored = await this.services.snapshots.restoreVersion(versionId, comparison.currentContent);
            if (!restored) {
              new Notice("未恢复。文件可能已变化，请重新打开差异预览后再试");
              return;
            }
            this.services.clearProjectCache(comparison.version.projectPath);
            await onRestored();
            new Notice("文件已恢复，恢复前版本已安全保存");
            api.close();
          });
        });
      },
    });
    if (!opened) new SnapshotDiffModal(this.app, this.services, versionId, onRestored).open();
  }

  private async openCheckpointRestoreConfirmPanel(
    checkpoint: ProjectCheckpoint,
    onConfirm: () => Promise<void>,
  ): Promise<void> {
    const preview = await this.services.snapshots.previewCheckpoint(checkpoint.id);
    if (!preview) { new Notice("检查点或项目不存在"); return; }
    const opened = await this.openProjectPopout({
      title: "退回检查点",
      icon: "rotate-ccw",
      size: { width: 500, height: 420 },
      render: (container, api) => {
        container.addClass("zc-checkpoint-confirm");
        renderRestorePreview(container, preview);
        container.createEl("h2", { text: "退回检查点" });
        container.createEl("p", {
          text: `项目将恢复到“${checkpoint.name}”，共 ${Object.keys(checkpoint.versions).length} 个文件版本。`,
        });
        container.createDiv({
          cls: "zc-checkpoint-confirm-note",
          text: "恢复前会自动创建安全检查点；检查点之后新增的文件会保留。恢复范围为已记录的受支持文本文件；项目主页恢复工作内容，但保留已有操作历史。",
        });
        const actions = container.createDiv("zendian-popout-form-actions");
        const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
        cancel.addEventListener("click", () => api.close());
        const submit = actions.createEl("button", { cls: "mod-warning", text: "确认恢复", attr: { type: "button" } });
        submit.addEventListener("click", async () => {
          submit.disabled = true;
          await onConfirm();
          api.close();
        });
      },
    });
    if (!opened) new ConfirmCheckpointRestoreModal(this.app, checkpoint, onConfirm, preview).open();
  }

  private async openCheckpointDeleteConfirmPanel(
    checkpoint: ProjectCheckpoint,
    onConfirm: () => Promise<void>,
  ): Promise<void> {
    const opened = await this.openProjectPopout({
      title: "删除检查点",
      icon: "trash",
      size: { width: 460, height: 300 },
      render: (container, api) => {
        container.addClass("zc-checkpoint-confirm");
        container.createEl("h2", { text: "删除检查点" });
        container.createEl("p", { text: `确定删除“${checkpoint.name}”吗？` });
        container.createDiv({
          cls: "zc-checkpoint-confirm-note",
          text: "只删除检查点记录，不会修改当前项目文件。",
        });
        const actions = container.createDiv("zendian-popout-form-actions");
        const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
        cancel.addEventListener("click", () => api.close());
        const submit = actions.createEl("button", { cls: "mod-warning", text: "删除", attr: { type: "button" } });
        submit.addEventListener("click", async () => {
          submit.disabled = true;
          await onConfirm();
          api.close();
        });
      },
    });
    if (!opened) new ConfirmCheckpointDeleteModal(this.app, checkpoint, onConfirm).open();
  }

  private taskRow(p: HTMLElement, t: ProjectConsoleTask, i: number) {
    const projectPath = this.projPath;
    const projectEpoch = this.fileEpoch;
    const isCurrent = () => projectEpoch === this.fileEpoch && projectPath === this.projPath;
    const row = p.createDiv({ cls: `zc-row${t.completed ? " is-done" : ""}` });

    // 复选框
    const ck = row.createEl("button", { cls: "zc-check", attr: { type: "button", "aria-label": t.completed ? "取消完成任务" : "完成任务", "aria-pressed": String(t.completed) } });
    ck.innerHTML = t.completed ? SVG.checkCircle : SVG.circle;
    ck.addEventListener("click", async () => {
      const source = this.timelineTasks[i];
      if (!source) {
        new Notice("任务数据已变化，请刷新后重试");
        return;
      }
      ck.disabled = true;
      try {
        if (!isCurrent()) {
          new Notice("项目已切换或移动，请刷新后重试");
          return;
        }
        const success = await this.taskSyncService.toggleTask(projectPath, source.line, source.raw, source.completed, source.projectId);
        if (!success) {
          new Notice("任务已发生变化，请刷新后重试");
          try { await this.loadProjectData(); this.render(); }
          catch (error) { console.error("[ProjectConsoleView] 任务状态未确认，刷新失败", error); new Notice("任务状态未确认，页面刷新失败，请重新打开项目"); }
          return;
        }
        if (!isCurrent()) return;
        try {
          await this.loadProjectData();
          if (isCurrent()) this.render();
        } catch (error) {
          console.error("[ProjectConsoleView] 任务状态已保存，刷新失败", error);
          new Notice("任务状态已保存，页面刷新失败，请重新打开项目；无需重复点击");
        }
      } catch (error) {
        console.error("[ProjectConsoleView] 任务状态保存失败", error);
        new Notice("任务状态保存失败，请重试");
      } finally {
        if (ck.isConnected) ck.disabled = false;
      }
    });

    // 任务内容区域
    const content = row.createDiv({ cls: "zc-row-content" });

    // 第一行：任务文本 + 优先级标签
    const firstLine = content.createDiv({ cls: "zc-row-first-line" });
    const taskText = firstLine.createDiv({ cls: "zc-row-text zc-row-markdown zc-inline-markdown markdown-preview-view markdown-rendered" });
    void MarkdownRenderer.render(this.app, t.text, taskText, projectPath, this);

    // 优先级标签
    if (t.priority) {
      renderTaskPriorityLabel(firstLine, t.priority);
    }

    // 第二行：标签 + 截止日期
    const secondLine = content.createDiv({ cls: "zc-row-second-line" });
    if (t.linkedFile) {
      const linkedFile = t.linkedFile;
      const available = this.app.vault.getAbstractFileByPath(`${projectPath}/${linkedFile}`) instanceof TFile;
      const link = secondLine.createEl("button", { text: `${available ? "打开" : "关联文件缺失"}：${linkedFile}`, attr: { type: "button", title: available ? "打开关联文件" : "编辑任务可重新关联或解除关联；任务仍可正常修改" } });
      link.addEventListener("click", async () => {
        if (!isCurrent()) { new Notice("项目已切换或移动，请刷新后重试"); return; }
        const path = `${projectPath}/${linkedFile}`;
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) { new Notice("关联文件当前不存在，可能已移动或改名，请编辑任务重新关联"); return; }
        await this.app.workspace.getLeaf(false).openFile(file);
      });
    }

    // 标签
    if (t.tags && t.tags.length > 0) {
      const tagsContainer = secondLine.createDiv({ cls: "zc-tags" });
      for (const tag of t.tags) {
        tagsContainer.createSpan({ cls: "zc-tag", text: tag });
      }
    }

    if (t.startDate) secondLine.createSpan({ cls: "zc-due", text: t.startDate + " 起" });
    if (t.due) {
      const dueEl = secondLine.createSpan({ cls: "zc-due" });
      dueEl.appendChild(svg("clock"));
      dueEl.createSpan({ text: t.dueTime ? `${t.due} ${t.dueTime}` : t.due });

      // 检查是否逾期
      const today = formatDate(new Date());
      if (t.due < today && !t.completed) {
        dueEl.addClass("zc-due-overdue");
      }
    }

    const edit = row.createEl("button", { text: "编辑", attr: { type: "button", "aria-label": "编辑任务" } });
    edit.addEventListener("click", () => {
      const source = this.timelineTasks[i];
      if (!source) return;
      new TaskEditModal(this.app, source, this.taskSyncService, async () => {
        if (!isCurrent()) return;
        await this.loadProjectData();
        if (isCurrent()) this.render();
      }).open();
    });
    // 删除按钮
    const del = row.createEl("button", { cls: "zc-del", attr: { type: "button", "aria-label": "删除任务", title: "删除任务" } });
    del.innerHTML = SVG.trash;
    del.addEventListener("click", async () => {
      const source = this.timelineTasks[i];
      if (!source) {
        new Notice("任务数据已变化，请刷新后重试");
        return;
      }
      new ConfirmTaskDeleteModal(this.app, source.text, async () => {
        if (!isCurrent()) {
          new Notice("项目已切换或移动，请刷新后重试");
          return;
        }
        try {
          const deletedTask = await this.taskSyncService.deleteTaskWithUndo(source);
          if (!deletedTask) {
            new Notice("删除失败，任务内容可能已发生变化");
            return;
          }
          const undo = new Notice("任务已删除，可撤销", 10000);
          const button = undo.messageEl.createEl("button", { text: "撤销删除" });
          button.addEventListener("click", async () => {
            button.disabled = true;
            try {
              if (await this.taskSyncService.restoreTask(deletedTask)) {
                undo.hide();
                try { if (isCurrent()) { await this.loadProjectData(); if (isCurrent()) this.render(); } }
                catch (error) { console.error("[ProjectConsoleView] 任务已恢复，刷新失败", error); new Notice("任务已恢复，页面刷新失败，请重新打开项目"); }
              } else { new Notice("无法恢复，任务可能已存在或项目已移动"); button.disabled = false; }
            } catch (error) { console.error("[ProjectConsoleView] 撤销删除失败", error); new Notice("撤销删除失败，请重试"); button.disabled = false; }
          });
          try { if (isCurrent()) { await this.loadProjectData(); if (isCurrent()) this.render(); } }
          catch (error) { console.error("[ProjectConsoleView] 任务已删除，刷新失败", error); new Notice("任务已删除，页面刷新失败，请重新打开项目；可使用提示中的撤销"); }
        } catch (error) {
          console.error("[ProjectConsoleView] 删除任务失败", error);
          new Notice("删除任务失败，请重试");
        }
      }).open();
    });
  }

  private openRecoverDeliverablePanel(
    initialPath = "",
    boundProjectPath = this.projPath,
    boundEpoch = this.fileEpoch,
  ): void {
    const projectPath = boundProjectPath;
    const projectEpoch = boundEpoch;
    const isCurrent = () => projectEpoch === this.fileEpoch && projectPath === this.projPath;
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.contentEl.createEl("h2", { text: "补登记已有发布包" });
    modal.contentEl.createEl("p", { text: "用于 ZIP 已生成但项目记录未保存的情况。仅补写记录，不重新打包；会校验包内清单及当前项目路径。" });
    let path = initialPath;
    new Setting(modal.contentEl)
      .setName("项目内 ZIP 路径")
      .addText(input => input.setPlaceholder("交付物/版本名称.zip").setValue(initialPath).onChange(value => { path = value.trim(); }));
    new Setting(modal.contentEl).addButton(button => button.setButtonText("校验并补登记").setCta().onClick(async () => {
      if (!isCurrent()) {
        modal.close();
        new Notice("项目位置已变化，请重新打开交付物面板后再补登记");
        return;
      }
      button.setDisabled(true);
      try {
        await this.releaseService.recoverArchive(projectPath, path);
        if (!isCurrent()) {
          modal.close();
          new Notice("发布包已校验，但项目位置已变化；请重新打开项目核对记录");
          return;
        }
        modal.close();
        this.services.clearProjectCache(projectPath);
        this.services.timeline.clearCache(projectPath);
        await this.loadProjectData();
        if (isCurrent()) this.render();
        new Notice("发布包已补登记");
      } catch (error) {
        new Notice(String(error));
        button.setDisabled(false);
      }
    }));
    modal.open();
  }

  /** 交付物 */
  private deliverables(c: HTMLElement) {
    const d = this.data!;
    const releaseCount = d.deliverables.filter((item) => item.format === "zip").length;
    const shell = this.createPanelShell(c, {
      eyebrow: "阶段成果",
      title: "交付物",
      meta: d.deliverables.length ? `${releaseCount} 个已发布版本` : "将成果封装为 ZIP",
    });
    const submit = shell.heading.createEl("button", {
      cls: "zc-release-submit zc-panel-action",
      attr: { type: "button" },
    });
    submit.appendChild(svg("plus"));
    submit.createSpan({ text: "提交交付物" });
    const configuredFolder = this.releaseService.resolveFolder(this.projPath, d.type);
    const recover = shell.body.createEl("button", { text: "补登记已有发布包", attr: { type: "button" } });
    recover.addEventListener("click", () => this.openRecoverDeliverablePanel());
    submit.disabled = !configuredFolder;
    submit.title = configuredFolder ? `发布到 ${configuredFolder.folderName}` : "交付物目录名称无效，请在设置中修正";
    submit.addEventListener("click", () => {
      if (!configuredFolder) {
        new Notice("请在设置 → 项目子文件夹中修正交付物目录名称");
        return;
      }
      void this.openSubmitDeliverablePanel(d.type);
    });

    const list = shell.body.createDiv({ cls: "zc-release-list" });
    if (!d.deliverables.length) {
      const e = list.createDiv({ cls: "zc-empty" });
      e.createDiv({ cls: "zc-empty-icon" }).innerHTML = SVG.package;
      e.createDiv({ cls: "zc-empty-title", text: "还没有交付物" });
      e.createDiv({
        cls: "zc-empty-sub",
        text: configuredFolder ? `发布包将保存到 ${configuredFolder.folderName}` : "交付物目录配置无效",
      });
      return;
    }
    for (const item of d.deliverables) {
      const isRelease = item.format === "zip";
      const row = list.createDiv({ cls: `zc-release-row${isRelease ? "" : " is-legacy"}` });
      const ic = row.createDiv({ cls: "zc-release-icon" });
      ic.innerHTML = SVG.package;
      const main = row.createDiv("zc-release-main");
      const nameRow = main.createDiv("zc-release-name-row");
      nameRow.createSpan({ cls: "zc-release-name", text: item.name });
      if (!isRelease) nameRow.createSpan({ cls: "zc-release-legacy", text: "旧版交付物" });
    if (item.description) {
      const description = main.createDiv({ cls: "zc-release-description zc-row-markdown zc-inline-markdown markdown-preview-view markdown-rendered" });
      void MarkdownRenderer.render(this.app, item.description, description, this.projPath, this);
    }
      const meta = main.createDiv("zc-release-meta");
      if (isRelease) {
        meta.createSpan({ text: `${item.fileCount ?? 0} 个文件` });
        if (item.createdAt) meta.createSpan({ text: fmtDate(item.createdAt) });
      } else if (item.status) {
        meta.createSpan({ text: item.status });
      }
      meta.createSpan({ cls: "zc-release-path", text: item.path });

      const actions = row.createDiv("zc-release-actions");
      const open = actions.createEl("button", {
        attr: { type: "button", "aria-label": isRelease ? "打开 ZIP 文件" : "打开交付物" },
      });
      open.appendChild(svg("folder"));
      open.addEventListener("click", () => this.openRel(item.path));
      if (isRelease) {
        const remove = actions.createEl("button", {
          cls: "is-danger",
          attr: { type: "button", "aria-label": "删除交付物" },
        });
        remove.appendChild(svg("trash"));
        remove.addEventListener("click", async () => {
          const projectPath = this.projPath;
          const projectEpoch = this.fileEpoch;
          const isCurrent = () => projectEpoch === this.fileEpoch && projectPath === this.projPath;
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
            await this.releaseService.deleteArchive(projectPath, d.type, item);
          } catch (error) {
            remove.disabled = false;
            new Notice("删除未完成，项目记录已保留：" + String(error));
            return;
          }
          let recordSaved = false;
          try {
            recordSaved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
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

  /** 项目文件（支持目录树与最近修改双视图） */
  private files(c: HTMLElement) {
    const projectPath = this.projPath;
    const fs = this.recent(Number.MAX_SAFE_INTEGER);
    const shell = this.createPanelShell(c, {
      eyebrow: "工作记录",
      title: "项目文件",
      meta: `${fs.length} 个文件 · ${this.fileViewMode === "tree" ? "按目录层级" : "按修改时间"}`,
    });
    if (!fs.length) {
      const e = shell.body.createDiv({ cls: "zc-empty" });
      e.createDiv({ cls: "zc-empty-icon" }).innerHTML = SVG.fileStack;
      e.createDiv({ cls: "zc-empty-title", text: "暂无文件" });
      return;
    }

    const modeBar = shell.body.createDiv({ cls: "zc-timeline-filters" });
    const modes: Array<{ id: "tree" | "recent"; label: string }> = [
      { id: "tree", label: "目录树" },
      { id: "recent", label: "最近修改" },
    ];
    for (const mode of modes) {
      const btn = modeBar.createEl("button", {
        cls: `zc-timeline-filter${this.fileViewMode === mode.id ? " is-active" : ""}`,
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

    const search = shell.body.createEl("input", {
      attr: { type: "search", placeholder: "搜索文件名或相对路径", "aria-label": "搜索项目文件" },
    });
    const host = shell.body.createDiv({ cls: this.fileViewMode === "tree" ? "zc-dir-tree-host" : "zc-list" });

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
          emptyText: query.trim() ? "没有匹配的文件" : "暂无可浏览的项目目录",
        });
        return;
      }

      host.empty();
      const needle = query.toLocaleLowerCase();
      const filtered = fs.filter((file) => file.path.toLocaleLowerCase().includes(needle));
      if (!filtered.length) host.createDiv({ text: "没有匹配的文件" });
      for (const f of filtered.slice(0, 200)) {
        const row = host.createDiv({ cls: "zc-row zc-clickable" });
        const ic = row.createDiv({ cls: "zc-row-icon" });
        ic.innerHTML = SVG.fileText;
        const wrap = row.createDiv({ cls: "zc-row-main" });
        wrap.createSpan({ cls: "zc-row-text", text: f.name });
        const folder = f.path.split("/").slice(-2, -1)[0] || "";
        if (folder) wrap.createSpan({ cls: "zc-row-sub", text: f.path.replace(projectPath + "/", "") });
        row.createSpan({ cls: "zc-row-time", text: relTime(f.mtime) });
        row.addEventListener("click", () => this.openRel(f.path));
      }
      if (filtered.length > 200) host.createDiv({ text: "仅显示前 200 个结果，请输入关键词缩小范围或切换到目录树" });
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

  /** 时间轴列表 */
  private async timeline(c: HTMLElement) {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const shell = this.createPanelShell(c, {
      eyebrow: "版本记录",
      title: "项目活动",
      meta: "文件、任务与检查点",
    });
    const checkpointButton = shell.heading.createEl("button", {
      cls: "zc-timeline-checkpoint zc-panel-action",
      text: "创建检查点",
      attr: { type: "button" },
    });
    checkpointButton.prepend(svg("flag"));
    checkpointButton.addEventListener("click", () => {
      void this.openCreateCheckpointPanel(c);
    });

    const container = shell.body.createDiv({ cls: "zc-timeline-container" });

    const filters = [
      { id: "all", label: "全部" },
      { id: "files", label: "文件版本" },
      { id: "tasks", label: "任务" },
      { id: "project", label: "项目事件" },
      { id: "checkpoints", label: "检查点" },
    ] as const;
    const filterBar = container.createDiv({ cls: "zc-timeline-filters" });
    for (const filter of filters) {
      const button = filterBar.createEl("button", {
        cls: `zc-timeline-filter${this.timelineFilter === filter.id ? " is-active" : ""}`,
        text: filter.label,
        attr: { type: "button", "aria-pressed": String(this.timelineFilter === filter.id) },
      });
      button.addEventListener("click", () => {
        if (this.timelineFilter === filter.id) return;
        this.timelineFilter = filter.id;
        c.empty();
        void this.timeline(c);
      });
    }

    // 显示加载状态
    const loading = container.createDiv({ cls: "zc-loading", text: "加载时间轴..." });

    try {
      // 异步加载时间轴数据
      const timelineData = await this.services.timeline.getProjectTimeline(projectPath);
      if (!container.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;

      // 移除加载提示
      loading.remove();

      const visibleEvents = timelineData.events.filter((event) => this.matchesTimelineFilter(event));
      if (shell.meta) shell.meta.textContent = `${visibleEvents.length} 条记录`;

      if (!visibleEvents.length) {
        const e = container.createDiv({ cls: "zc-empty" });
        e.createDiv({ cls: "zc-empty-icon" }).innerHTML = SVG.clock;
        e.createDiv({ cls: "zc-empty-title", text: "当前分类暂无活动" });
        e.createDiv({ cls: "zc-empty-sub", text: "编辑项目文件或创建检查点后，记录会显示在这里" });
        return;
      }

      // 按日期分组
      const byDate = new Map<string, TimelineEvent[]>();
      for (const event of visibleEvents) {
        if (!byDate.has(event.date)) {
          byDate.set(event.date, []);
        }
        byDate.get(event.date)!.push(event);
      }

      // 渲染时间轴
      const sortedDates = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));

      for (const date of sortedDates.slice(0, 30)) { // 只显示最近30天
        const events = byDate.get(date)!;

        // 日期分隔
        const dateHeader = container.createDiv({ cls: "zc-timeline-date" });
        dateHeader.createDiv({ cls: "zc-timeline-date-text", text: this.formatTimelineDate(date) });

        // 事件列表
        const eventList = container.createDiv({ cls: "zc-timeline-events" });

        for (const event of events) {
          const eventEl = eventList.createDiv({ cls: "zc-timeline-event" });
          eventEl.dataset.eventType = event.type;
          if (event.snapshotId) eventEl.dataset.hasSnapshot = "true";
          if (event.checkpointId) eventEl.dataset.hasCheckpoint = "true";
          eventEl.title = new Date(event.timestamp).toLocaleString();

          const time = eventEl.createDiv({
            cls: `zc-timeline-time${event.approximateTime ? " is-approximate" : ""}`,
            text: `${event.approximateTime ? "约 " : ""}${this.formatTimelineClock(event.timestamp)}`,
          });
          time.setAttribute("aria-label", eventEl.title);

          // 连续轨道与事件节点
          const rail = eventEl.createDiv({ cls: "zc-timeline-rail" });
          const iconEl = rail.createDiv({ cls: "zc-timeline-icon" });
          iconEl.innerHTML = this.getTimelineIcon(event.type);

          // 事件内容
          const content = eventEl.createDiv({ cls: "zc-timeline-content" });
          content.createDiv({ cls: "zc-timeline-title", text: event.title });

          if (event.description) {
            content.createDiv({ cls: "zc-timeline-desc", text: event.description });
          }

          const actions = eventEl.createDiv({ cls: "zc-timeline-actions" });
          if (event.filePath) {
            const openButton = actions.createEl("button", {
              cls: "zc-timeline-action",
              text: "打开",
              attr: { type: "button" },
            });
            openButton.addEventListener("click", async () => {
              const file = this.app.vault.getAbstractFileByPath(event.filePath!);
              if (file instanceof TFile) {
                await this.app.workspace.getLeaf(false).openFile(file);
              } else {
                new Notice("文件当前不存在，可从历史版本恢复");
              }
            });
          }
          if (event.snapshotId) {
            const versionButton = actions.createEl("button", {
              cls: "zc-timeline-action is-version",
              attr: { type: "button", "aria-label": "查看文件版本详情" },
            });
            versionButton.appendChild(svg("fileStack"));
            versionButton.createSpan({ text: "版本" });
            versionButton.addEventListener("click", () => {
              void this.openSnapshotDiffPanel(event.snapshotId!, async () => {
                if (projectPath !== this.projPath || epoch !== this.fileEpoch) return;
                this.services.timeline.clearCache(projectPath);
                await this.loadProjectData();
                if (projectPath === this.projPath && epoch === this.fileEpoch) this.render();
              });
            });
          }
          if (event.checkpointId) {
            const checkpointId = event.checkpointId;
            const restoreButton = actions.createEl("button", {
              cls: "zc-timeline-action is-checkpoint-restore",
              attr: { type: "button", "aria-label": "退回到此检查点" },
            });
            restoreButton.appendChild(svg("checkCircle"));
            restoreButton.createSpan({ text: "恢复" });
            restoreButton.addEventListener("click", async () => {
              const checkpoint = await this.services.snapshots.getCheckpoint(checkpointId);
              if (!checkpoint) {
                new Notice("检查点不存在或已被删除");
                return;
              }
              void this.openCheckpointRestoreConfirmPanel(checkpoint, async () => {
                if (projectPath !== this.projPath || epoch !== this.fileEpoch) {
                  new Notice("项目已切换或移动，请重新打开动态页后再恢复");
                  return;
                }
                let result: Awaited<ReturnType<typeof this.services.snapshots.restoreCheckpoint>>;
                try {
                  result = await this.services.snapshots.restoreCheckpoint(checkpointId);
                } catch (error) {
                  console.error("[ProjectConsoleView] 检查点恢复写入失败", error);
                  new Notice(`检查点恢复未完成，当前文件已保留：${String(error)}`);
                  return;
                }
                if (!result) {
                  new Notice("检查点恢复失败");
                  return;
                }
                this.services.clearProjectCache(projectPath);
                this.services.timeline.clearCache(projectPath);
                try {
                  await this.loadProjectData();
                  if (projectPath === this.projPath && epoch === this.fileEpoch) this.render();
                } catch (error) {
                  console.error("[ProjectConsoleView] 检查点已恢复，页面刷新失败", error);
                  new Notice("检查点已恢复，但页面刷新失败，请重新打开项目");
                }
                const removedText = result.removed > 0 ? `，移除 ${result.removed} 个新增文件` : "";
                const failedText = result.failed.length > 0 ? `，${result.failed.length} 个文件失败` : "";
                new Notice(`已恢复 ${result.restored} 个文件${removedText}${failedText}`);
              });
            });

            const deleteButton = actions.createEl("button", {
              cls: "zc-timeline-action is-checkpoint-delete",
              attr: { type: "button", "aria-label": "删除此检查点" },
            });
            deleteButton.appendChild(svg("trash"));
            deleteButton.createSpan({ text: "删除" });
            deleteButton.addEventListener("click", async () => {
              const checkpoint = await this.services.snapshots.getCheckpoint(checkpointId);
              if (!checkpoint) {
                new Notice("检查点不存在或已被删除");
                return;
              }
              void this.openCheckpointDeleteConfirmPanel(checkpoint, async () => {
                if (projectPath !== this.projPath || epoch !== this.fileEpoch) {
                  new Notice("项目已切换或移动，请重新打开动态页后再删除");
                  return;
                }
                let deleted = false;
                try {
                  deleted = await this.services.snapshots.deleteCheckpoint(checkpointId);
                } catch (error) {
                  console.error("[ProjectConsoleView] 检查点删除写入失败", error);
                  new Notice(`检查点删除未完成：${String(error)}`);
                  return;
                }
                if (!deleted) {
                  new Notice("检查点删除失败");
                  return;
                }
                this.services.timeline.clearCache(projectPath);
                if (projectPath === this.projPath && epoch === this.fileEpoch) this.render();
                new Notice("检查点已删除");
              });
            });
          }
          if (!actions.childElementCount) actions.remove();
        }
      }

      // 统计信息
      const statsEl = container.createDiv({ cls: "zc-timeline-stats" });
      const now = Date.now();
      const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
      const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
      statsEl.createDiv({ text: `当前显示 ${visibleEvents.length} 个事件` });
      statsEl.createDiv({ text: `近 7 天 ${visibleEvents.filter((event) => event.timestamp >= weekAgo).length} 个` });
      statsEl.createDiv({ text: `近 30 天 ${visibleEvents.filter((event) => event.timestamp >= monthAgo).length} 个` });

    } catch (error) {
      if (!container.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      loading.remove();
      const errorEl = container.createDiv({ cls: "zc-error" });
      errorEl.createDiv({ text: "加载时间轴失败" });
      console.error("[ProjectConsoleView] 时间轴加载失败:", error);
    }
  }

  /** 版本历史（单轨本地 Git 检查点引擎，取代旧私有快照双轨） */
  private async versions(c: HTMLElement): Promise<void> {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const shell = this.createPanelShell(c, {
      eyebrow: "版本与检查点",
      title: "版本历史",
      meta: this.data?.archived ? "已归档冻结（只读）" : "本地 Git · 无分支",
    });
    if (!this.data?.archived) {
      const ignoreBtn = shell.heading.createEl("button", {
        cls: "zc-panel-action",
        text: "忽略规则",
        attr: { type: "button" },
      });
      ignoreBtn.addEventListener("click", () => this.openGitIgnoreModal(c));
    }
    await this.renderProjectGitSection(shell.body, c, projectPath, epoch);
  }

  /** 编辑项目级 `.home` gitIgnore 规则并同步到 `.gitignore` 受管区块 */
  private openGitIgnoreModal(tabContainer: HTMLElement): void {
    const projectPath = this.projPath;
    const epoch = this.fileEpoch;
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.titleEl.setText("Git 忽略规则（.home）");
    modal.contentEl.createEl("p", {
      text: "每行一条规则（例如 *.pdf、*.dwg、临时/）。保存后会与默认规则合并同步至 .gitignore 的受管区块，不覆盖手工规则。",
    });
    let text = (this.data?.gitIgnore ?? []).join("\n");
    new Setting(modal.contentEl)
      .setName("项目自定义忽略规则")
      .addTextArea((area) => {
        area.setPlaceholder("*.pdf\n*.dwg\n导出缓存/")
          .setValue(text)
          .onChange((v) => { text = v; });
      });
    const actions = new Setting(modal.contentEl);
    actions.addButton((b) => b.setButtonText("取消").onClick(() => modal.close()));
    actions.addButton((b) => b.setButtonText("保存并同步").setCta().onClick(() => {
      void (async () => {
        const patterns = Array.from(new Set(
          text.split(/\r?\n|,/).map((line) => line.trim()).filter(Boolean),
        ));
        const saved = await this.services.projectData.mutateProjectConsoleData(projectPath, (latest) => {
          latest.gitIgnore = patterns.length > 0 ? patterns : undefined;
        });
        if (!saved) {
          new Notice("保存失败，请刷新项目后重试");
          return;
        }
        this.services.clearProjectCache(projectPath);
        await this.loadProjectData();
        await this.projectGitService.ensureProjectRepo(projectPath, {
          archived: false,
          gitIgnore: patterns,
          defaultIgnore: parseGitIgnoreList(this.settingsManager?.getSettings?.().homepage?.gitDefaultIgnore),
        });
        new Notice("忽略规则已保存并同步到 .gitignore");
        modal.close();
        if (epoch === this.fileEpoch && projectPath === this.projPath && tabContainer.isConnected) {
          tabContainer.empty();
          void this.versions(tabContainer);
        }
      })();
    }));
    modal.open();
  }

  /** 项目归档确认弹窗：无损冻结、移入大分类下「归档」目录并保留历史（支持取消归档） */
  private openArchiveProjectModal(): void {
    const projectPath = this.projPath;
    const projectName = this.data?.name || projectPath.split("/").pop() || "项目";
    const targetPath = computeArchiveTargetPath(projectPath);
    if (!targetPath) {
      new Notice("项目已在归档目录中");
      return;
    }
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.titleEl.setText("归档项目");
    modal.contentEl.createEl("p", {
      text: `确定归档「${projectName}」吗？归档后将执行以下操作：`,
    });
    const list = modal.contentEl.createEl("ul");
    list.createEl("li", { text: "冻结项目状态为已完成，暂停自动暂存与 Git 提交" });
    list.createEl("li", { text: `将文件夹移动至「${targetPath}」` });
    list.createEl("li", { text: "保留完整检查点历史，随时可点击「取消归档」一键恢复" });

    const actions = new Setting(modal.contentEl);
    actions.addButton((btn) => btn.setButtonText("取消").onClick(() => modal.close()));
    actions.addButton((btn) => btn.setButtonText("确认归档").setWarning().onClick(() => {
      void (async () => {
        const result = await archiveProject(this.app, this.services, projectPath);
        new Notice(result.message);
        if (result.ok) {
          modal.close();
          if (result.targetPath && projectPath === this.projPath) {
            this.queueProjectPathChange(projectPath, result.targetPath);
          }
        }
      })();
    }));
    modal.open();
  }

  /** 极简无分支项目 Git 视图：自动建仓、改完自动暂存、创建检查点即提交、支持恢复到任意节点 */
  private async renderProjectGitSection(
    body: HTMLElement,
    tabContainer: HTMLElement,
    projectPath: string,
    epoch: number,
  ): Promise<void> {
    const loading = body.createDiv({ cls: "zc-loading", text: "读取当前项目检查点记录..." });
    const state = await this.projectGitService.getProjectState(projectPath, { archived: this.data?.archived });
    if (!body.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
    loading.remove();

    const rerender = () => {
      if (!tabContainer.isConnected || projectPath !== this.projPath || epoch !== this.fileEpoch) return;
      tabContainer.empty();
      void this.versions(tabContainer);
    };

    if (!state.available) {
      body.createDiv({ cls: "zc-snapshot-meta", text: state.reason || "当前平台不支持本地 Git" });
      return;
    }

    const pendingCount = state.stagedFiles.length + state.unstagedFiles.length;
    const entries: VersionEntry[] = [];
    if (!state.archived && pendingCount > 0) {
      const sample = [...state.stagedFiles, ...state.unstagedFiles].slice(0, 3).join(" · ");
      entries.push({
        id: "__staged__",
        title: `待提交改动（${pendingCount} 个文件）`,
        timestamp: state.unstagedFiles.length > 0 ? "正在自动暂存…" : "已全部暂存，等待创建检查点",
        path: sample,
        source: "auto",
        sourceLabel: "暂存区",
        recoverable: false,
        selected: this.selectedGitCommit === "__staged__",
        onSelect: () => {
          this.selectedGitCommit = "__staged__";
          rerender();
        },
      });
    }
    for (const commit of state.commits) {
      entries.push({
        id: commit.hash,
        title: commit.message,
        timestamp: new Date(commit.timestamp).toLocaleString(),
        path: commit.body ? `${commit.shortHash} · ${commit.body}` : commit.shortHash,
        source: "manual",
        sourceLabel: "检查点",
        recoverable: !state.archived,
        selected: this.selectedGitCommit === commit.hash,
        onSelect: () => {
          this.selectedGitCommit = commit.hash;
          rerender();
        },
      });
    }

    const selectedCommit = this.selectedGitCommit && this.selectedGitCommit !== "__staged__"
      ? state.commits.find((item) => item.hash === this.selectedGitCommit)
      : undefined;

    let diff: VersionDiffPreview | undefined;
    if (this.selectedGitCommit) {
      const targetHash = this.selectedGitCommit === "__staged__" ? undefined : this.selectedGitCommit;
      const d = await this.projectGitService.getProjectDiff(projectPath, targetHash);
      if (d.available) {
        diff = {
          leftLabel: "上一检查点",
          rightLabel: `${d.label}（+${d.added} / -${d.removed}）`,
          lines: d.preview.map((line) => ({ kind: line.kind === "same" ? "context" : line.kind, text: line.text })),
          identical: d.preview.length === 0,
          truncated: d.truncated,
          onRestorePreview: selectedCommit && !state.archived
            ? () => {
                const modal = new Modal(this.app);
                modal.modalEl.addClass("zendian-shared-modal");
                modal.titleEl.setText("恢复到此检查点");
                modal.contentEl.createEl("p", {
                  text: `将恢复项目到「${selectedCommit.message}」（${selectedCommit.shortHash}）。恢复前会自动为当前改动创建一份备份检查点，可随时反悔。`,
                });
                const bar = new Setting(modal.contentEl);
                bar.addButton((b) => b.setButtonText("取消").onClick(() => modal.close()));
                bar.addButton((b) => b.setButtonText("确认恢复").setWarning().onClick(() => {
                  void (async () => {
                    for (const file of this.recent(Number.MAX_SAFE_INTEGER)) {
                      this.activityLog?.markAutomatedPath(file.path, 8000);
                    }
                    const res = await this.projectGitService.restoreToCommit(projectPath, selectedCommit.hash, { archived: false });
                    new Notice(res.message);
                    modal.close();
                    if (res.ok) {
                      this.services.clearProjectCache(projectPath);
                      await this.loadProjectData();
                      if (projectPath === this.projPath && epoch === this.fileEpoch) this.render();
                    }
                  })();
                }));
                modal.open();
              }
            : undefined,
        };
      }
    }

    const panelHost = body.createDiv({ cls: "zc-version-history-host" });
    renderVersionHistoryPanel(panelHost, {
      title: "项目检查点（Git）",
      scopeNote: state.archived
        ? "已归档冻结 · 历史只读保留"
        : pendingCount > 0
          ? `已暂存 ${state.stagedFiles.length} 个 · 待提交`
          : "与最新检查点一致",
      entries,
      diff,
      externalGuidance: state.archived
        ? "项目已归档冻结，已暂停自动暂存与提交。点击右上角「取消归档」即可恢复管理。"
        : "仅本地独立 Git 管理（无分支，自动忽略默认临时与压缩包文件）；改完自动暂存，点击「新建检查点」手动提交。",
      onCreateCheckpoint: state.archived
        ? undefined
        : () => {
            void this.openCreateCheckpointPanel(tabContainer);
          },
    });
  }

  private matchesTimelineFilter(event: TimelineEvent, filter = this.timelineFilter): boolean {
    if (filter === "all") return true;
    if (filter === "files") return event.type.startsWith("file-");
    if (filter === "tasks") return event.type.startsWith("task-");
    if (filter === "checkpoints") return event.type === "checkpoint";
    return ["deliverable-added", "deliverable-updated", "deliverable-removed", "milestone", "status-changed", "project-restored", "project-moved"].includes(event.type);
  }

  private formatTimelineClock(timestamp: number): string {
    const date = new Date(timestamp);
    return [date.getHours(), date.getMinutes()]
      .map((part) => String(part).padStart(2, "0"))
      .join(":");
  }

  /** 格式化时间轴日期 */
  private formatTimelineDate(dateStr: string): string {
    const date = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const dateOnly = (d: Date) => formatDate(d);

    if (dateOnly(date) === dateOnly(today)) {
      return "今天";
    } else if (dateOnly(date) === dateOnly(yesterday)) {
      return "昨天";
    } else {
      return dateStr;
    }
  }

  /** 获取时间轴图标 */
  private getTimelineIcon(type: string): string {
    const icons: Record<string, string> = {
      "file-created": SVG.filePlus,
      "file-modified": SVG.fileEdit,
      "file-deleted": SVG.trash,
      "file-restored": SVG.checkCircle,
      "project-restored": SVG.checkCircle,
      "project-moved": SVG.folder,
      "task-created": SVG.plus,
      "task-updated": SVG.fileEdit,
      "task-completed": SVG.check,
      "task-reopened": SVG.circle,
      "task-deleted": SVG.trash,
      "task-restored": SVG.checkCircle,
      "deliverable-added": SVG.package,
      "deliverable-updated": SVG.package,
      "deliverable-removed": SVG.package,
      "milestone": SVG.flag,
      "status-changed": SVG.flag,
      "checkpoint": SVG.flag,
    };
    return icons[type] || SVG.circle;
  }

  /** 数据可视化 */
  private async analytics(c: HTMLElement) {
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
