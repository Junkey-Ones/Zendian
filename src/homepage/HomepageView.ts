import type { ReadingPositionService } from "../services/ReadingPositionService";
import { renderResumePanel } from "./components/ResumePanel";
import { renderWeekPlan } from "./components/WeekPlan";
import { projectWeek } from "./services/week-plan";
import { renderSearchResultsPanel, type SearchHitKind as PanelSearchKind } from "./components/SearchResultsPanel";
import { searchWorkspaceContent, type SearchHit } from "./services/search-service";
import { renderDailyReviewPanel } from "./components/DailyReviewPanel";
import { renderStatsPanel } from "./components/StatsPanel";
import { buildDailyReviewModel, buildStatsPanelModel, type ProjectRef } from "./services/review-stats";
import { renderProjectDirectoryTree } from "./components/ProjectDirectoryTree";
import { buildGlobalDirectoryNodes, type GlobalDirectoryProject } from "./services/directory-tree";
import { TaskDrawerController, TaskDrawerModal } from "./TaskDrawerModal";
import { renderTaskListPanel } from "./components/TaskListPanel";
import { renderMonthCalendar } from "./components/MonthCalendar";
import { createSelectMenu } from "./components/SelectMenu";
import { renderProjectTimelineView } from "./components/ProjectTimelineView";
import {
  projectCrossProjectTaskHub,
  type TaskListFilterKey,
  type TimelineZoomScale,
} from "./services/task-views";
import { addTaskStartDate } from "./components/TaskStartDate";
import { ProjectCreationService, previewProjectCreation } from "./services/ProjectCreationService";
import { renderProjectFormPanel, type ProjectFormDraft } from "./components/ProjectFormPanel";
import { ProjectImportModal } from "./ProjectImportModal";
import { RegisterProjectModal } from "./RegisterProjectModal";
import { ProjectMaintenanceModal } from "./ProjectMaintenanceModal";
/**
 * HomepageView — ZENdian 主页视图
 *
 * 首页和工作区各页共用项目、任务与活动数据。
 * 集成各数据服务，渲染完整主页。
 */

import { setIcon, ItemView, type WorkspaceLeaf, type App, TFile, TFolder, Modal, Setting, Notice, MarkdownRenderer, Menu } from "obsidian";
import { HomepageStatsService } from "./HomepageStatsService";
import { HomepageDataService } from "./HomepageDataService";
import { HomepageBookmarksService } from "./HomepageBookmarksService";
import { HomepageWeatherService } from "./HomepageWeatherService";
import { HomepageProjectScanService } from "./HomepageProjectScanService";
import { ActivityLogService } from "../services/ActivityLogService";
import { QuickNoteModal, renderQuickNoteForm } from "./QuickNoteModal";
import { ProjectRegistry } from "./services/ProjectRegistry";
import type { HomepageProject, HomepageQuickNote } from "./types";
import type { ProjectCategory } from "../types/settings.types";
import { getProjectCategoryFolder, getProjectTypeColor } from "./project-categories";
import {
  calculateProjectProgress,
  getProjectStatusOption,
  PROJECT_PROGRESS_STEPS,
  type ProjectStatus,
} from "./project-status";
import { Events } from "../core/event-bus";
import type { EventBus } from "../core/event-bus";
import type { SettingsManager } from "../core/settings-manager";
import { renderProjectFilterBar, DEFAULT_FILTER, type ProjectFilter } from "./components/ProjectFilterBar";
import { applyFilterAndSort } from "./utils/ProjectFilterUtils";
import type { ProjectOverviewStatistics } from "./services/StatisticsService";
import type { StatisticsService } from "./services/StatisticsService";
import type { Task } from "../services/TaskSyncService";
import type { TaskSyncService } from "../services/TaskSyncService";
import type { TaskPriority as StorageTaskPriority } from "../services/TaskSyncService";
import { renderTaskPriorityLabel } from "./components/TaskPriorityLabel";
import { createTaskSchedulePicker } from "./components/TaskSchedulePicker";
import { mountActivityHeatmap } from "./components/ActivityHeatmap";
import { getProjectSubfolderName } from "./project-subfolders";
import {
  findProjectHomeFile,
} from "./services/ProjectHomeFileResolver";
import { formatDate } from "../utils/date";
import { openPopoutForm, type PopoutFormOptions } from "../ui/popout-form";
import { bindPanelAnchor, capturePanelAnchor, placePanelWindow } from "../ui/panel-placement";
import { confirmAction } from "../ui/confirm-modal";
import { resolveIconSvg } from "../utils/icon-renderer";

export const VIEW_TYPE_HOMEPAGE = "zendian-homepage";
export const VIEW_TYPE_PROJECT_CREATE = "zendian-project-create";
export const VIEW_TYPE_HOMEPAGE_TASK_CREATE = "zendian-homepage-task-create";

export interface HomepageDependencies {
  reading: ReadingPositionService;
  settingsManager: SettingsManager;
  events: EventBus;
  activityLogService: ActivityLogService;
  taskSyncService: TaskSyncService;
  /** 主主页详情统计与项目控制台共用同一服务实例。 */
  statisticsService: StatisticsService;
  /** 首页项目入口与命令面板共用同一份身份/文件核对服务。 */
  reconcileProjects?: () => Promise<void>;
}

/** SVG 图标工具 — 16x16 Lucide 风格 */
const SVG_ICON = {
  wave: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>`,
  search: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  sun: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
  mapPin: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
  calendar: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>`,
  checkCircle: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>`,
  circle: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/></svg>`,
  fileText: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>`,
  checkSquare: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/></svg>`,
  bookOpen: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
  clock: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  folder: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
  squareCheck: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/></svg>`,
  stickyNote: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M14 3v4a2 2 0 0 0 2 2h4"/></svg>`,
  flame: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  barChart: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/></svg>`,
  rocket: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>`,
  pencil: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`,
  tag: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>`,
  star: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  plus: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
  list: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg>`,
} as const;

function svgIcon(key: keyof typeof SVG_ICON, cls?: string): HTMLSpanElement {
  const span = createSpan({ cls: `homepage-icon${cls ? ` ${cls}` : ""}` });
  span.innerHTML = SVG_ICON[key];
  return span;
}

/** 待办 Tab 定义 */
const TODO_TABS = [
  { key: "all", label: "全部" },
  { key: "today", label: "今天" },
  { key: "week", label: "本周" },
  { key: "done", label: "已完成" },
] as const;

type TodoTabKey = (typeof TODO_TABS)[number]["key"];

function createPopoutContent(leaf: WorkspaceLeaf, cls: string): HTMLElement {
  const container = leaf.view.containerEl.children[1] as HTMLElement;
  container.empty();
  container.addClass(cls);
  return container;
}

function createCardIconButton(
  parent: HTMLElement,
  icon: "plus" | "list" | "folder",
  label: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = parent.createEl("button", {
    cls: `homepage-card-icon-btn${icon === "plus" ? " is-primary" : ""}`,
    attr: { type: "button", title: label, "aria-label": label },
  });
  button.innerHTML = SVG_ICON[icon];
  button.addEventListener("click", onClick);
  return button;
}

// ── 新建项目 Modal ─────────────────────────────────────────

export class ProjectCreatePopoutView extends ItemView {
  private selectedIcon = "lucide-folder";
  private nameValue = "";
  private numberValue = "";
  private descValue = "";
  private notesValue = "";
  private typeFolder: string | null = null;
  private parentPathValue = "";
  private creating = false;
  private scanService: HomepageProjectScanService;

  constructor(leaf: WorkspaceLeaf, private settingsManager: SettingsManager) {
    super(leaf);
    this.scanService = new HomepageProjectScanService(this.app);
  }

  getViewType(): string {
    return VIEW_TYPE_PROJECT_CREATE;
  }

  getDisplayText(): string {
    return "新建项目";
  }

  getIcon(): string {
    return "folder-plus";
  }

  getState(): Record<string, unknown> {
    return {
      version: 1,
      selectedIcon: this.selectedIcon,
      name: this.nameValue,
      number: this.numberValue,
      description: this.descValue,
      ...(this.notesValue ? { notes: this.notesValue } : {}),
      typeFolder: this.typeFolder ?? "",
      parentPath: this.parentPathValue,
    };
  }

  async setState(state: Record<string, unknown>, result: any): Promise<void> {
    this.selectedIcon = typeof state.selectedIcon === "string" && state.selectedIcon.trim() ? state.selectedIcon : "lucide-folder";
    this.nameValue = typeof state.name === "string" ? state.name : "";
    this.numberValue = typeof state.number === "string" ? state.number : "";
    this.notesValue = typeof state.notes === "string" ? state.notes : "";
    this.descValue = typeof state.description === "string" ? state.description : "";
    this.typeFolder = typeof state.typeFolder === "string" ? state.typeFolder : null;
    this.parentPathValue = typeof state.parentPath === "string" ? state.parentPath : "";
    await super.setState(state, result);
    await this.onOpen();
  }

  async onOpen(): Promise<void> {
    const contentEl = createPopoutContent(this.leaf, "zendian-popout-form");
    const persistDraft = () => this.app.workspace.requestSaveLayout();
    const settings = this.settingsManager.getSettings();
    const categories = settings.homepage.projectCategories;
    const categoryNames = categories.map((c) => c.name);
    const existingPaths = (await this.scanService.getProjects(categories, settings.homepage.projectArchiveFolder)).map((p) => p.folderPath);

    let validationError = "";
    let conflictNotice = "";

    const getCategoryByFolder = (folder: string | null) =>
      folder ? categories.find((c) => getProjectCategoryFolder(c) === folder) : undefined;
    const getCategoryByName = (name: string) =>
      categories.find((c) => c.name === name);
    const getSubfolders = (categoryName: string) => {
      const cat = getCategoryByName(categoryName);
      return (cat ? settings.homepage.projectSubfolders[cat.number] ?? [] : []).map((tpl) => ({
        name: getProjectSubfolderName(tpl),
        icon: tpl.icon,
      }));
    };

    const initialCat = getCategoryByFolder(this.typeFolder) ?? categories[0];
    if (this.typeFolder === null) this.typeFolder = initialCat ? getProjectCategoryFolder(initialCat) : "";
    let currentCategoryName = initialCat?.name || "未分类";

    const renderForm = () => {
      const cat = getCategoryByName(currentCategoryName);
      const effectiveParent = this.parentPathValue.trim() || (cat ? getProjectCategoryFolder(cat) : "");
      const subfolders = getSubfolders(currentCategoryName);
      const preview = previewProjectCreation(this.app, {
        name: this.nameValue,
        number: this.numberValue,
        parentPath: effectiveParent,
        subfolders,
        existingProjectPaths: existingPaths,
      });

      renderProjectFormPanel(contentEl, {
        mode: "create",
        draft: {
          name: this.nameValue,
          category: currentCategoryName,
          parentPath: this.parentPathValue || effectiveParent,
          summary: this.descValue,
          notes: this.notesValue,
        },
        categories: categoryNames.length ? categoryNames : ["课程", "研究", "竞赛", "技能", "生活", "通用"],
        previewTree: preview.tree,
        previewPath: (name, parentPath) => previewProjectCreation(this.app, {
          name, parentPath: parentPath.trim() || (cat ? getProjectCategoryFolder(cat) : ""),
          number: this.numberValue, subfolders, existingProjectPaths: existingPaths,
        }),
        conflictNotice: conflictNotice || preview.conflict,
        validationError: validationError || undefined,
        saving: this.creating,
        onChange: (patch) => {
          if ("name" in patch) this.nameValue = patch.name ?? "";
          if ("notes" in patch) this.notesValue = patch.notes ?? "";
          if ("summary" in patch) this.descValue = patch.summary ?? "";
          if ("parentPath" in patch) this.parentPathValue = patch.parentPath ?? "";
          if ("category" in patch && patch.category) {
            currentCategoryName = patch.category;
            const nextCat = getCategoryByName(patch.category);
            this.typeFolder = nextCat ? getProjectCategoryFolder(nextCat) : "";
            if (!("parentPath" in patch)) this.parentPathValue = this.typeFolder;
          }
          persistDraft();
          const hadBanner = Boolean(validationError || conflictNotice);
          validationError = "";
          conflictNotice = "";
          if (hadBanner || "category" in patch) renderForm();
        },
        onCancel: () => this.closeLeaf(),
        onSubmit: () => {
          if (this.creating) return;
          if (!this.nameValue.trim()) {
            validationError = "请输入项目名称";
            renderForm();
            return;
          }
          const latestCat = getCategoryByName(currentCategoryName);
          const targetParent = this.parentPathValue.trim() || (latestCat ? getProjectCategoryFolder(latestCat) : "");
          const check = previewProjectCreation(this.app, {
            name: this.nameValue,
            number: this.numberValue,
            parentPath: targetParent,
            subfolders: getSubfolders(currentCategoryName),
            existingProjectPaths: existingPaths,
          });
          if (check.conflict) {
            conflictNotice = check.conflict;
            renderForm();
            return;
          }
          this.creating = true;
          renderForm();
          void (async () => {
            try {
              const result = await new ProjectCreationService(this.app).create({
                name: this.nameValue,
                number: this.numberValue,
                parentPath: targetParent,
                category: currentCategoryName,
                description: this.descValue,
                notes: this.notesValue,
                icon: this.selectedIcon,
                subfolders: getSubfolders(currentCategoryName),
              });
              new Notice("项目已创建：" + result.path);
              this.closeLeaf();
            } catch (error) {
              validationError = error instanceof Error ? error.message : String(error);
              this.creating = false;
              renderForm();
            }
          })();
        },
      });
    };

    renderForm();
  }

  async onClose(): Promise<void> {
    const content = this.containerEl.children[1] as HTMLElement | undefined;
    content?.empty();
  }

  private closeLeaf(): void {
    void this.leaf.detach();
  }
}

class HomepageTaskCreateModal extends Modal {
  private projectPath = "";
  private text = "";
  private startDate = "";
  private due = "";
  private dueTime = "";
  private priority: StorageTaskPriority = "medium";
  private destroySchedulePicker: (() => void) | null = null;

  constructor(
    app: App,
    private projects: HomepageProject[],
    private onSubmit: (projectPath: string, text: string, due: string, dueTime: string, priority: StorageTaskPriority, startDate: string) => Promise<boolean>,
  ) {
    super(app);
    this.projectPath = projects.length === 1 ? projects[0].folderPath : "";
  }

  onOpen(): void {
    this.modalEl.addClass("zendian-shared-modal");
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: "添加待办" });

    new Setting(this.contentEl).setName("项目").addDropdown((dropdown) => {
      dropdown.addOption("", "请选择项目");
      for (const project of this.projects) dropdown.addOption(project.folderPath, project.name);
      dropdown.setValue(this.projectPath).onChange((value) => { this.projectPath = value; });
    });
    const taskContentSetting = new Setting(this.contentEl).setName("任务内容");
    taskContentSetting.settingEl.addClass("homepage-task-content-setting");
    taskContentSetting.addTextArea((input) => {
      input.setPlaceholder("输入任务内容，支持 Markdown 和换行").onChange((value) => { this.text = value; });
      input.inputEl.addClass("homepage-task-content-input");
    });
    const scheduleSetting = new Setting(this.contentEl).setName("截止时间");
    scheduleSetting.settingEl.addClass("zendian-task-schedule-setting");
    scheduleSetting.controlEl.addClass("zendian-task-schedule-controls");
    this.destroySchedulePicker = createTaskSchedulePicker(scheduleSetting.controlEl, { date: this.due, time: this.dueTime }, (value) => {
      this.due = value.date;
      this.dueTime = value.time;
    });
    new Setting(this.contentEl).setName("优先级").addDropdown((dropdown) => {
      dropdown
        .addOption("urgent", "紧急（P0）")
        .addOption("high", "重要（P1）")
        .addOption("medium", "普通（P2）")
        .addOption("low", "低优（P3）")
        .setValue(this.priority)
        .onChange((value) => { this.priority = value as StorageTaskPriority; });
    });
    new Setting(this.contentEl).addButton((button) => {
      button.setButtonText("添加").setCta().onClick(async () => {
        if (!this.projectPath || !this.text) {
          new Notice("请选择项目并填写任务内容");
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
        if (await this.onSubmit(this.projectPath, this.text, this.due, this.dueTime, this.priority, this.startDate)) this.close();
      });
    });
  }

  onClose(): void {
    this.destroySchedulePicker?.();
    this.destroySchedulePicker = null;
    this.contentEl.empty();
  }
}

export class HomepageTaskCreatePopoutView extends ItemView {
  private projectPath = "";
  private projectId: string | null = null;
  private saving = false;
  private text = "";
  private startDate = "";
  private due = "";
  private dueTime = "";
  private priority: StorageTaskPriority = "medium";
  private destroySchedulePicker: (() => void) | null = null;
  private scanService: HomepageProjectScanService;

  constructor(
    leaf: WorkspaceLeaf,
    private settingsManager: SettingsManager,
    private taskSyncService: TaskSyncService,
  ) {
    super(leaf);
    this.scanService = new HomepageProjectScanService(this.app);
  }

  getViewType(): string {
    return VIEW_TYPE_HOMEPAGE_TASK_CREATE;
  }

  getDisplayText(): string {
    return "新建待办";
  }

  getIcon(): string {
    return "square-check-big";
  }

  getState(): Record<string, unknown> {
    return {
      version: 1,
      projectPath: this.projectPath,
      projectId: this.projectId,
      text: this.text,
      ...(this.startDate ? { startDate: this.startDate } : {}), due: this.due,
      dueTime: this.dueTime,
      priority: this.priority,
    };
  }

  async setState(state: Record<string, unknown>, result: any): Promise<void> {
    if (this.saving) return;
    this.projectPath = typeof state.projectPath === "string" ? state.projectPath : "";
    this.projectId = typeof state.projectId === "string" && state.projectId ? state.projectId : null;
    this.text = typeof state.text === "string" ? state.text : "";
    this.startDate = typeof state.startDate === "string" ? state.startDate : "";
    this.due = typeof state.due === "string" ? state.due : "";
    this.dueTime = typeof state.dueTime === "string" ? state.dueTime : "";
    this.priority = ["urgent", "high", "medium", "low"].includes(String(state.priority)) ? state.priority as StorageTaskPriority : "medium";
    await super.setState(state, result);
    await this.onOpen();
  }

  async onOpen(): Promise<void> {
    const contentEl = createPopoutContent(this.leaf, "zendian-popout-form");
    const persistDraft = () => this.app.workspace.requestSaveLayout();
    contentEl.createEl("h2", { text: "添加待办" });

    const homepage = this.settingsManager.getSettings().homepage;
    const projects = await this.scanService.getProjects(homepage.projectCategories, homepage.projectArchiveFolder);
    const savedProjectPath = this.projectPath;
    const savedProjectId = this.projectId;
    const savedDraftBinding = Boolean(savedProjectPath || savedProjectId);
    const selected = projects.find(project => project.folderPath === savedProjectPath);
    if (!savedDraftBinding) {
      this.projectPath = projects.length === 1 ? projects[0].folderPath : "";
      this.projectId = projects.length === 1 && projects[0].id !== projects[0].folderPath ? projects[0].id : null;
    } else if (!selected || (savedProjectId && selected.id !== savedProjectId)) {
      // A restored draft must never silently move to another project. Keep the
      // old identity as the expected ID so a stale submit fails closed, while
      // clearing the selectable path forces an explicit user choice.
      this.projectPath = "";
      this.projectId = savedProjectId;
    } else {
      this.projectId = savedProjectId && selected.id === savedProjectId ? savedProjectId : selected.id !== selected.folderPath ? selected.id : null;
    }

    if (!projects.length) {
      contentEl.createDiv({ cls: "homepage-empty-text", text: "暂无可添加任务的项目" });
      return;
    }

    new Setting(contentEl).setName("项目").addDropdown((dropdown) => {
      dropdown.addOption("", "请选择项目");
      for (const project of projects) dropdown.addOption(project.folderPath, project.name);
      dropdown.setValue(this.projectPath).onChange((value) => {
        this.projectPath = value;
        const project = projects.find(item => item.folderPath === value);
        this.projectId = project && project.id !== project.folderPath ? project.id : null;
        persistDraft();
      });
    });

    const taskContentSetting = new Setting(contentEl).setName("任务内容");
    taskContentSetting.settingEl.addClass("homepage-task-content-setting");
    taskContentSetting.addTextArea((input) => {
      input.setPlaceholder("输入任务内容，支持 Markdown 和换行").setValue(this.text).onChange((value) => { this.text = value; persistDraft(); });
      input.inputEl.addClass("homepage-task-content-input");
    });

    addTaskStartDate(contentEl, this.startDate, value => { this.startDate = value; });
    const scheduleSetting = new Setting(contentEl).setName("截止时间");
    scheduleSetting.settingEl.addClass("zendian-task-schedule-setting");
    scheduleSetting.controlEl.addClass("zendian-task-schedule-controls");
    this.destroySchedulePicker = createTaskSchedulePicker(scheduleSetting.controlEl, { date: this.due, time: this.dueTime }, (value) => {
      this.due = value.date;
      this.dueTime = value.time;
      persistDraft();
    });

    new Setting(contentEl).setName("优先级").addDropdown((dropdown) => {
      dropdown
        .addOption("urgent", "紧急（P0）")
        .addOption("high", "重要（P1）")
        .addOption("medium", "普通（P2）")
        .addOption("low", "低优（P3）")
        .setValue(this.priority)
        .onChange((value) => { this.priority = value as StorageTaskPriority; persistDraft(); });
    });

    const actions = contentEl.createDiv("zendian-popout-form-actions");
    const cancel = actions.createEl("button", { text: "取消", attr: { type: "button" } });
    cancel.addEventListener("click", () => this.closeLeaf());
    const submit = actions.createEl("button", { cls: "mod-cta", text: "添加", attr: { type: "button" } });
    submit.addEventListener("click", async () => {
      if (this.saving) return;
      if (!this.projectPath || !this.text) {
        new Notice("请选择项目并填写任务内容");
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
        const success = await this.taskSyncService.addTask(this.projectPath, this.text, {
          created: formatDate(new Date()),
          startDate: this.startDate || undefined,
          due: this.due || undefined,
          dueTime: this.dueTime || undefined,
          priority: this.priority,
          expectedProjectId: this.projectId,
        });
        if (!success) {
          new Notice("添加失败，请检查项目主页文件；输入仍保留");
          return;
        }
        new Notice("待办已添加");
        this.text = "";
        this.startDate = ""; this.due = "";
        this.dueTime = "";
        persistDraft();
        this.closeLeaf();
      } catch (error) {
        new Notice(`待办未保存：${String(error)}`);
      } finally {
        this.saving = false;
        submit.disabled = false;
      }
    });

    setTimeout(() => {
      const input = contentEl.querySelector("textarea") as HTMLTextAreaElement | null;
      input?.focus();
    }, 50);
  }

  async onClose(): Promise<void> {
    this.destroySchedulePicker?.();
    this.destroySchedulePicker = null;
    const content = this.containerEl.children[1] as HTMLElement | undefined;
    content?.empty();
  }

  private closeLeaf(): void {
    void this.leaf.detach();
  }
}

export class HomepageView extends ItemView {
  private clockTimer: number | null = null;
  private heatmapCleanup: (() => void) | null = null;
  private statsService!: HomepageStatsService;
  private dataService!: HomepageDataService;
  private bookmarksService!: HomepageBookmarksService;
  private weatherService!: HomepageWeatherService;
  private projectScanService!: HomepageProjectScanService;
  private activityLogService!: ActivityLogService;
  private projectRefreshTimer: number | null = null;
  private projectRefreshRunning = false;
  private projectRefreshQueued = false;
  private currentTodoTab: TodoTabKey = "all";
  private currentStickyIndex = 0;
  private currentProjectFilter: ProjectFilter = DEFAULT_FILTER;
  private allProjects: HomepageProject[] = [];
  private unsubSettings: (() => void) | null = null;
  private unsubActivityStats: (() => void) | null = null;
  private searchBoxEl: HTMLElement | null = null;
  private searchPanelEl: HTMLElement | null = null;
  private searchDebounceTimer: number | null = null;
  private searchAbortController: AbortController | null = null;
  private animationObserver: IntersectionObserver | null = null;
  /** Invalidates in-flight loaders whenever the dashboard is rebuilt or closed. */
  private renderGeneration = 0;

  private tasksDirty = false;
  private weekOffset = 0;
  private currentPage = "home";
  private refreshPage?: () => void;

  private showPage(page: string): void {
    const main = this.containerEl.querySelector<HTMLElement>(".zd-workspace");
    if (!main) return;
    if (this.searchDebounceTimer !== null) window.clearTimeout(this.searchDebounceTimer);
    this.searchAbortController?.abort();
    this.searchPanelEl?.removeClass("is-visible");
    this.currentPage = page;
    main.dataset.page = page;
    main.querySelectorAll<HTMLElement>("[data-work-page]").forEach(section => {
      section.hidden = section.dataset.workPage !== page;
    });
    main.querySelectorAll<HTMLElement>("[data-work-link]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.workLink === page));
    });
    const surface = main.querySelector<HTMLElement>(".zd-page-body");
    if (!surface) return;
    this.refreshPage = undefined;
    surface.empty();
    const title = main.querySelector<HTMLElement>(".zd-page-heading");
    if (title) title.hidden = page === "home";
    if (title) title.textContent = main.querySelector<HTMLElement>(`[data-work-link="${page}"]`)?.textContent ?? "";
    main.scrollTop = 0;
    const host = surface.createDiv();
    const drawer = surface.createEl("aside", { cls: "zd-work-drawer" });
    drawer.hidden = true;
    if (page === "tasks") this.renderTaskCenter(host, drawer);
    if (page === "projects") this.renderDirectoryPage(host, drawer);
    if (page === "review") this.renderReviewPage(host);
    if (page === "stats") this.renderStatsPage(host);
    if (page === "search") this.renderSearchPage(host);
    if (page === "home") {
      this.showResume();
      this.showActivity();
    }
  }

  private renderSearchPage(host: HTMLElement): void {
    const input = host.createEl("input", {
      cls: "zd-query",
      attr: { type: "search", placeholder: "搜索笔记、小节、任务或正文", "aria-label": "全文搜索" },
    });
    const results = host.createDiv({ cls: "zd-query-results" });
    input.addEventListener("input", () => {
      this.searchAbortController?.abort();
      if (this.searchDebounceTimer !== null) window.clearTimeout(this.searchDebounceTimer);
      const query = input.value.trim();
      results.empty();
      if (!query) return;
      this.searchDebounceTimer = window.setTimeout(() => {
        this.searchDebounceTimer = null;
        if (host.isConnected && input.isConnected) this.renderSearchResults(results, query);
      }, 180);
    });
    input.focus();
  }

  private showActivity(): void {
    const host = this.containerEl.querySelector<HTMLElement>(".zd-activity");
    if (!host) return;
    host.empty();
    const labels = { note_created: "新建", note_edited: "更新", task_completed: "完成", task_reopened: "重开", file_opened: "打开" };
    const events = this.activityLogService.getDailyDetails(formatDate(new Date()))
      .filter(entry => !entry.automated).sort((a, b) => b.lastAt - a.lastAt).slice(0, 5);
    for (const entry of events) {
      const row = host.createEl("button", { cls: "zd-side-row", attr: { type: "button", title: entry.path } });
      row.createEl("time", { text: new Date(entry.lastAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) });
      row.createSpan({ text: labels[entry.type] + " · " + (entry.path.split("/").pop() || entry.projectName || entry.path) });
      row.onclick = () => {
        if (this.app.vault.getAbstractFileByPath(entry.path) instanceof TFile) void this.openFile(entry.path);
        else this.showPage("review");
      };
    }
    if (!events.length) host.createDiv({ cls: "zd-quiet", text: "今天暂无活动记录" });
  }
  private todoRequest = 0;

  private showResume(): void {
    const host = this.containerEl.querySelector<HTMLElement>(".zd-resume-host");
    if (!host) return;
    host.empty();
    const model = this.dependencies.reading.current();
    if (model) {
      renderResumePanel(host, model);
      return;
    }
    const recent = this.statsService.getRecentNotes(1)[0];
    if (recent) {
      renderResumePanel(host, {
        title: recent.title,
        path: recent.path,
        onResume: () => void this.openFile(recent.path),
        onSplit: () => {
          const file = this.app.vault.getAbstractFileByPath(recent.path);
          if (file instanceof TFile) void this.app.workspace.getLeaf("split").openFile(file);
        },
      });
    }
  }

  private showWeek(tasks: Task[]): void {
    const host = this.containerEl.querySelector<HTMLElement>(".zd-week-host");
    if (!host) return;
    const refresh = async () => {
      await Promise.all([this.loadTodos(), this.loadDailyReviewStats(), this.loadProjects()]);
    };
    const edit = (task: Task) => {
      const projects = this.allProjects.map((p) => ({
        key: p.folderPath,
        name: p.name,
        projectId: p.id !== p.folderPath ? p.id : null,
      }));
      new TaskDrawerModal(this.app, {
        mode: "edit",
        task,
        projects,
        taskSyncService: this.dependencies.taskSyncService,
        onSaved: refresh,
        onOpenFile: (projPath, rel) => this.app.workspace.openLinkText(`${projPath}/${rel}`, ""),
      }).open();
    };
    const focus = this.containerEl.querySelector<HTMLElement>(".zd-focus");
    if (focus) {
      focus.empty();
      const today = formatDate(new Date());
      const active = tasks.filter(task => task.due === today ||
        (!!task.startDate && task.startDate <= today && (!task.due || task.due >= today)));
      for (const task of this.dependencies.taskSyncService.sortTasks(active).slice(0, 6)) {
        const row = focus.createDiv({ cls: "zd-focus-row" });
        const check = row.createEl("input", { attr: { type: "checkbox", "aria-label": "完成状态 · " + task.text } });
        check.checked = task.completed;
        check.onchange = async () => {
          check.disabled = true;
          try {
            const saved = await this.dependencies.taskSyncService.toggleTask(task.projectPath, task.line, task.raw, task.completed, task.projectId);
            if (!saved) new Notice("任务已变更，请刷新后重试");
          } catch {
            new Notice("任务状态更新失败");
          } finally {
            check.checked = task.completed;
            await refresh();
            check.disabled = false;
          }
        };
        row.dataset.done = String(task.completed);
        const title = row.createEl("button", { cls: "zd-side-row", text: task.text, attr: { type: "button", title: task.projectPath } });
        title.onclick = () => edit(task);
      }
      if (!active.length) focus.createDiv({ cls: "zd-quiet", text: "今天没有已排期任务" });
    }
    renderWeekPlan(host, {
      ...projectWeek(tasks, new Date(), this.weekOffset, edit),
      onShift: delta => { this.weekOffset += delta; this.showWeek(tasks); },
      onToday: () => { this.weekOffset = 0; this.showWeek(tasks); },
    });
  }

  private renderTaskCenter(content: HTMLElement, drawer: HTMLElement): void {
    let projectFilter = "";
    let activeView: "list" | "calendar" | "gantt" = "list";
    let listFilter: TaskListFilterKey = "all";
    let calYear = new Date().getFullYear();
    let calMonth = new Date().getMonth();
    let selectedDateKey = formatDate(new Date());
    let timelineZoom: TimelineZoomScale = "14d";
    let timelineOffset = 0;

    let request = 0;
    const refreshHub = async () => {
      const token = ++request;
      const settings = this.dependencies.settingsManager.getSettings();
      let projects: HomepageProject[];
      let tasks: Task[];
      try {
        projects = await this.projectScanService.getProjects(settings.homepage.projectCategories, settings.homepage.projectArchiveFolder);
        if (!content.isConnected || token !== request) return;
        const paths = projects.map(project => project.folderPath);
        if (!paths.includes(projectFilter)) projectFilter = "";
        tasks = await this.dependencies.taskSyncService.getAllTasks(projectFilter ? [projectFilter] : paths);
      } catch (error) {
        if (!content.isConnected || token !== request) return;
        content.empty();
        content.createEl("p", { text: "任务读取失败，请检查项目文件后重试。" });
        content.createEl("button", { text: "重新加载" }).onclick = () => void refreshHub();
        console.error("[ZENdian] 任务中心读取失败", error);
        return;
      }
      if (!content.isConnected || token !== request) return;
      content.empty();

      const projectChoices = projects.map((p) => ({
        key: p.folderPath,
        name: projects.some(other => other.name === p.name && other.folderPath !== p.folderPath) ? p.folderPath : p.name,
        projectId: p.id !== p.folderPath ? p.id : null,
      }));
      const openEditor = (task?: Task) => {
        if (!drawer.hidden) {
          drawer.scrollIntoView({ block: "nearest" });
          new Notice("请先保存或关闭当前任务");
          return;
        }
        drawer.hidden = false;
        const editor = new TaskDrawerController(drawer, {
          mode: task ? "edit" : "create",
          task,
          defaultProjectKey: projectFilter || undefined,
          projects: projectChoices,
          taskSyncService: this.dependencies.taskSyncService,
          onSaved: async () => {
            await Promise.all([this.loadTodos(), this.loadDailyReviewStats(), this.loadProjects()]);
            await refreshHub();
          },
          onOpenFile: (projPath, rel) => this.app.workspace.openLinkText(`${projPath}/${rel}`, ""),
        }, () => {
          drawer.empty();
          drawer.hidden = true;
        });
        editor.render();
        drawer.scrollIntoView({ block: "nearest" });
      };
      const openCreate = () => openEditor();

      const modeBar = content.createDiv({ cls: "zc-timeline-filters" });
      const filter = modeBar.createDiv({ cls: "zd-task-project-filter" });
      filter.appendChild(createSelectMenu(content.ownerDocument, {
        value: projectFilter,
        ariaLabel: "按项目筛选任务",
        options: [
          { value: "", label: "全部项目" },
          ...projectChoices.map(project => ({ value: project.key, label: project.name })),
        ],
        onChange: value => {
          projectFilter = value;
          void refreshHub();
        },
      }));
      for (const m of [
        { id: "list" as const, label: "列表" },
        { id: "calendar" as const, label: "月历" },
        { id: "gantt" as const, label: "甘特" },
      ]) {
        const btn = modeBar.createEl("button", {
          cls: `zc-timeline-filter${activeView === m.id ? " is-active" : ""}`,
          text: m.label,
          attr: { type: "button", "aria-pressed": String(activeView === m.id) },
        });
        btn.addEventListener("click", () => {
          if (activeView === m.id) return;
          activeView = m.id;
          void refreshHub();
        });
      }
      const createBtn = modeBar.createEl("button", {
        cls: "mod-cta",
        text: "+ 新建任务",
        attr: { type: "button" },
      });
      createBtn.addEventListener("click", openCreate);

      const hub = projectCrossProjectTaskHub({
        tasks,
        now: new Date(),
        listFilter,
        calendarYear: calYear,
        calendarMonth: calMonth,
        selectedDateKey,
        timelineZoom,
        timelineOffset,
        onSelectFilter: (key) => { listFilter = key; void refreshHub(); },
        onToggleTask: (task) => {
          void (async () => {
            const ok = await this.dependencies.taskSyncService.toggleTask(task.projectPath, task.line, task.raw, task.completed, task.projectId);
            if (!ok) new Notice("状态更新失败，任务可能已变化");
            await Promise.all([this.loadTodos(), this.loadDailyReviewStats(), this.loadProjects()]);
            await refreshHub();
          })();
        },
        onOpenTask: openEditor,
        onPrevMonth: () => {
          const d = new Date(calYear, calMonth - 1, 1, 12);
          calYear = d.getFullYear(); calMonth = d.getMonth();
          void refreshHub();
        },
        onNextMonth: () => {
          const d = new Date(calYear, calMonth + 1, 1, 12);
          calYear = d.getFullYear(); calMonth = d.getMonth();
          void refreshHub();
        },
        onToday: () => {
          const now = new Date();
          calYear = now.getFullYear(); calMonth = now.getMonth();
          selectedDateKey = formatDate(now);
          void refreshHub();
        },
        onSelectDay: (key) => {
          selectedDateKey = key;
          const [y, m] = key.split("-").map(Number);
          if (Number.isFinite(y) && Number.isFinite(m)) { calYear = y; calMonth = m - 1; }
          void refreshHub();
        },
        onOpenUnscheduled: () => {
          activeView = "list";
          listFilter = "unscheduled";
          void refreshHub();
        },
      });

      const host = content.createDiv();
      if (activeView === "list") {
        renderTaskListPanel(host, {
          title: "跨项目任务列表",
          scheduledCount: hub.scheduledCount,
          unscheduledCount: hub.unscheduledCount,
          filters: hub.list.filters,
          groups: hub.list.groups,
        });
      } else if (activeView === "calendar") {
        renderMonthCalendar(host, hub.calendar);
      } else {
        renderProjectTimelineView(host, {
          timeline: hub.timeline,
          onZoom: (zoom) => { timelineZoom = zoom; timelineOffset = 0; void refreshHub(); },
          onShift: (delta) => { timelineOffset += delta; void refreshHub(); },
          onToday: () => { timelineOffset = 0; void refreshHub(); },
          onOpenUnscheduled: () => { activeView = "list"; listFilter = "unscheduled"; void refreshHub(); },
        });
      }
    };

    this.refreshPage = refreshHub;
    void refreshHub();
  }

  constructor(leaf: WorkspaceLeaf, private dependencies: HomepageDependencies) {
    super(leaf);
    this.activityLogService = dependencies.activityLogService;
  }

  private shouldOpenPanelsInNewWindow(): boolean {
    return this.dependencies.settingsManager.getSettings().mobile.openPanelsInNewWindow ?? true;
  }

  private async openHomepagePopout(options: PopoutFormOptions): Promise<boolean> {
    if (!this.shouldOpenPanelsInNewWindow()) return false;
    return openPopoutForm(this.app, options);
  }

  getViewType(): string {
    return VIEW_TYPE_HOMEPAGE;
  }

  getDisplayText(): string {
    return "主页";
  }

  getIcon(): string {
    return "layout-dashboard";
  }

  async onOpen(): Promise<void> {
    this.registerEvent(this.app.workspace.on("active-leaf-change", leaf => {
      if (leaf === this.leaf) this.showResume();
    }));
    const openGeneration = ++this.renderGeneration;
    this.heatmapCleanup?.();
    this.heatmapCleanup = null;
    // 初始化服务
    this.statsService = new HomepageStatsService(this.app);
    this.dataService = new HomepageDataService(this.app);
    this.bookmarksService = new HomepageBookmarksService(this.app);
    this.weatherService = new HomepageWeatherService();
    this.projectScanService = new HomepageProjectScanService(this.app);

    await this.dataService.load();
    if (openGeneration !== this.renderGeneration) return;

    // 监听 vault 文件变化，增量更新项目扫描
    this.registerEvent(this.app.vault.on("create", (file) => this.onProjectVaultChange(file.path)));
    this.registerEvent((this.app.workspace as any).on("zendian:project-changed", (path: string) => this.onProjectVaultChange(path)));
    this.registerEvent(this.app.vault.on("modify", (file) => this.onProjectVaultChange(file.path)));
    this.registerEvent(this.app.vault.on("delete", file => { this.showResume(); this.onProjectVaultChange(file.path); }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      this.onProjectVaultChange(file.path);
      this.onProjectVaultChange(oldPath);
      this.showResume();
    }));
    this.registerDomEvent(document, "click", (event) => {
      const searchBox = this.searchBoxEl;
      if (searchBox && !searchBox.contains(event.target as Node)) {
        this.searchPanelEl?.removeClass("is-visible");
      }
    });

    this.renderDashboard();

    // 主页设置变化重建面板；图标系统变化只重绘项目列表，保留当前筛选状态。
    this.unsubSettings = this.dependencies.events.on(Events.SETTINGS_CHANGED, (changedKeys: string[]) => {
      if (changedKeys.includes("homepage")) this.renderDashboard();
      else if (changedKeys.includes("iconSystem")) this.renderFilteredProjects();
    });
    this.unsubActivityStats = this.dependencies.events.on(Events.ACTIVITY_STATS_CHANGED, () => { this.showActivity(); void this.loadMonthlyStats(); });
  }

  private renderDashboard(): void {
    const generation = ++this.renderGeneration;
    this.stopClock();
    this.animationObserver?.disconnect();
    this.animationObserver = null;
    if (this.searchDebounceTimer !== null) window.clearTimeout(this.searchDebounceTimer);
    this.searchDebounceTimer = null;
    this.searchAbortController?.abort();
    this.searchAbortController = null;
    this.searchBoxEl = null;
    this.searchPanelEl = null;
    const settings = this.dependencies.settingsManager.getSettings().homepage;
    const container = this.containerEl.children[1] as HTMLElement | undefined;
    if (!container) return;

    container.empty();
    container.addClass("zendian-homepage");
    const workspace = container.createDiv({ cls: "zd-workspace" });
    const nav = workspace.createEl("nav", { cls: "zd-work-nav", attr: { "aria-label": "工作空间" } });
    for (const [id, label, icon] of [
      ["home", "主页", "house"], ["tasks", "任务中心", "list-checks"],
      ["projects", "项目管理", "folder-open"], ["search", "搜索", "search"],
      ["review", "每日回顾", "calendar-days"], ["stats", "数据统计", "chart-column"],
      ["notes", "速记与收藏", "notebook-pen"],
    ]) {
      const button = nav.createEl("button", { attr: { type: "button", "data-work-link": id } });
      setIcon(button.createSpan(), icon);
      button.createSpan({ text: label });
      button.onclick = async () => {
        if (this.currentPage === id) return;
        const drawer = workspace.querySelector<HTMLElement>(".zd-work-drawer:not([hidden])");
        if (drawer && !await confirmAction(this.app, {
          title: "关闭当前表单？",
          message: "切换页面将放弃未保存的内容。",
          confirmText: "放弃并切换",
          cancelText: "继续编辑",
          warning: true,
        })) return;
        if (button.isConnected) this.showPage(id);
      };
    }
    const main = workspace.createDiv({ cls: "zd-work-main" });
    const page = (id: string) => main.createEl("section", {
      cls: "zd-work-section", attr: { "data-work-page": id },
    });
    const masthead = main.createDiv({ cls: "zd-masthead", attr: { "data-work-page": "home" } });
    this.renderHeader(masthead);
    if (!settings.weatherEnabled) masthead.querySelector(".homepage-weather-card")?.remove();
    main.createEl("h1", { cls: "zd-page-heading" });
    main.appendChild(nav);
    main.createDiv({ cls: "zd-page-body" });
    const home = page("home");
    const layout = home.createDiv({ cls: "zd-plan-layout" });
    const agenda = layout.createDiv({ cls: "zd-agenda" });
    if (settings.projectBoardEnabled) this.renderProjects(agenda);
    agenda.createDiv({ cls: "zd-week-host" });
    const aside = layout.createEl("aside", { cls: "zd-work-stack" });
    aside.createDiv({ cls: "zd-resume-host" });
    for (const [name, target, cls] of [["今日重点", "tasks", "zd-focus"], ["工作动态", "review", "zd-activity"]]) {
      const card = aside.createEl("section", { cls: "zd-side-card" });
      const link = card.createEl("button", { cls: "zd-section-link", text: name, attr: { type: "button" } });
      setIcon(link.createSpan(), "arrow-up-right");
      link.onclick = () => this.showPage(target);
      card.createDiv({ cls });
    }
    const taskTools = page("tasks").createEl("details");
    taskTools.createEl("summary", { text: "待办速览与独立窗口" });
    this.renderTodo(taskTools);
    const review = page("review");
    this.renderDailyReview(review);
    const stats = page("stats");
    if (settings.heatmapEnabled) this.renderHeatmap(stats);
    if (settings.monthlyStatsEnabled) this.renderMonthlyStats(stats);
    const notes = page("notes");
    this.renderStickyNotes(notes);
    if (settings.bookmarksEnabled) this.renderBookmarks(notes);
    this.renderRecentNotes(notes);
    this.showPage(this.currentPage);

    this.startClock();
    void this.loadDataAsync(generation);
    this.initAnimations();
  }

  async onClose(): Promise<void> {
    this.refreshPage = undefined;
    ++this.renderGeneration;
    this.stopClock();
    this.heatmapCleanup?.();
    this.heatmapCleanup = null;
    this.animationObserver?.disconnect();
    this.animationObserver = null;
    if (this.searchDebounceTimer !== null) window.clearTimeout(this.searchDebounceTimer);
    this.searchDebounceTimer = null;
    this.searchAbortController?.abort();
    this.searchAbortController = null;
    this.searchBoxEl = null;
    this.searchPanelEl = null;
    if (this.projectRefreshTimer !== null) {
      window.clearTimeout(this.projectRefreshTimer);
      this.projectRefreshTimer = null;
    }
    this.projectRefreshQueued = false;
    if (this.unsubSettings) {
      this.unsubSettings();
      this.unsubSettings = null;
    }
    if (this.unsubActivityStats) {
      this.unsubActivityStats();
      this.unsubActivityStats = null;
    }
  }

  // ══════════════════════════════════════════════════════════
  // 渲染方法
  // ══════════════════════════════════════════════════════════

  // ── Header 区域 ────────────────────────────────────────────

  private renderHeader(parent: HTMLElement): void {
    const header = parent.createDiv({ cls: "homepage-header" });

    // 左侧：问候
    const left = header.createDiv({ cls: "homepage-header-left" });
    const h1 = left.createEl("h1", { cls: "homepage-header-greeting" });
    h1.createSpan({ cls: "homepage-header-greeting-text", text: "你好，加载中..." });
    left.createEl("p", { cls: "homepage-header-date", text: "加载中..." });

    // 右侧：搜索框 + 天气
    const right = header.createDiv({ cls: "homepage-header-right" });

    // 搜索框
    const searchBox = right.createDiv({ cls: "homepage-search-box" });
    const searchIcon = searchBox.createEl("span", { cls: "homepage-search-icon" });
    searchIcon.innerHTML = SVG_ICON.search;
    const searchInput = searchBox.createEl("input", {
      cls: "homepage-search-input",
      attr: { type: "text", placeholder: "搜索笔记..." },
    });
    const searchPanel = searchBox.createDiv({ cls: "homepage-search-panel" });
    this.searchBoxEl = searchBox;
    this.searchPanelEl = searchPanel;

    searchInput.addEventListener("input", () => {
      if (this.searchDebounceTimer !== null) window.clearTimeout(this.searchDebounceTimer);
      const query = searchInput.value.trim();
      if (!query) {
        this.searchDebounceTimer = null;
        this.searchAbortController?.abort();
        this.searchAbortController = null;
        searchPanel.removeClass("is-visible");
        searchPanel.empty();
        return;
      }
      this.searchDebounceTimer = window.setTimeout(() => {
        this.searchDebounceTimer = null;
        this.renderSearchResults(searchPanel, query);
      }, 200);
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        searchInput.value = "";
        searchPanel.removeClass("is-visible");
        searchPanel.empty();
      } else if (e.key === "Enter") {
        const query = searchInput.value.trim();
        if (query) {
          (this.app as any).internalPlugins?.getPluginById?.("global-search")?.instance?.openGlobalSearch(query);
        }
      }
    });

    const addTask = right.createEl("button", { cls: "zd-quick", text: "任务", attr: { type: "button", "aria-label": "新建任务" } });
    addTask.onclick = () => void this.openTaskCreateModal();
    const note = right.createEl("button", { cls: "zd-quick", text: "速记", attr: { type: "button", "aria-label": "新建速记" } });
    note.onclick = () => void this.openQuickNoteModal();

    // 天气卡片
    const weatherCard = left.createDiv({ cls: "homepage-weather-card" });
    const weatherIconWrap = weatherCard.createDiv({ cls: "homepage-weather-icon-wrap" });
    weatherIconWrap.innerHTML = SVG_ICON.sun;
    const weatherInfo = weatherCard.createDiv({ cls: "homepage-weather-info" });
    weatherInfo.createDiv({ cls: "homepage-weather-temp", text: "--°C" });
    weatherInfo.createDiv({ cls: "homepage-weather-desc", text: "加载中..." });
    weatherCard.createDiv({ cls: "homepage-weather-separator" });
    const weatherLoc = weatherCard.createDiv({ cls: "homepage-weather-location" });
    weatherLoc.createSpan({ cls: "homepage-weather-location-text", text: "" });
    const locIcon = weatherLoc.createSpan({ cls: "homepage-icon" });
    locIcon.innerHTML = SVG_ICON.mapPin;
  }

  // ── 每日回顾 (col-span-6) ──────────────────────────────────

  private renderDailyReview(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-col-7", attr: { "data-section": "daily-review" } });

    // 标题行
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("calendar"));
    titleLeft.createSpan({ text: "每日回顾" });
    // 主体：环形进度条 + 检查列表
    const body = card.createDiv({ cls: "homepage-review-body" });

    // 左侧：环形进度条 — 今日元气值
    const ringWrapper = body.createDiv({ cls: "homepage-review-ring-wrapper" });
    const svg = ringWrapper.createSvg("svg", {
      cls: "homepage-review-ring",
      attr: { viewBox: "0 0 100 100" },
    });
    // 底圈
    svg.createSvg("circle", {
      cls: "homepage-review-ring-bg",
      attr: { cx: "50", cy: "50", r: "45", fill: "none", stroke: "#f0f2f5", "stroke-width": "6" },
    });
    // 进度圈
    svg.createSvg("circle", {
      cls: "homepage-review-ring-fill",
      attr: {
        cx: "50", cy: "50", r: "45", fill: "none",
        stroke: "#5c5cff", "stroke-width": "6",
        "stroke-linecap": "round",
        "stroke-dasharray": "282.6",
        "stroke-dashoffset": "282.6",
        transform: "rotate(-90 50 50)",
      },
    });
    const ringCenter = ringWrapper.createDiv({ cls: "homepage-review-ring-center" });
    ringCenter.createDiv({ cls: "homepage-review-ring-value", text: "0" });
    ringCenter.createDiv({ cls: "homepage-review-ring-label", text: "今日元气值" });

    // 右侧：检查列表
    const checklist = body.createDiv({ cls: "homepage-review-checklist" });
    const items = [
      { key: "notes", icon: "fileText" as const, label: "记录笔记", value: "0 条" },
      { key: "tasks", icon: "checkSquare" as const, label: "完成待办", value: "0 项" },
      { key: "reading", icon: "bookOpen" as const, label: "编辑文件", value: "0 篇" },
      { key: "remaining", icon: "clock" as const, label: "剩余待办", value: "0 项" },
    ];
    for (const item of items) {
      const row = checklist.createDiv({ cls: "homepage-review-item", attr: { "data-review": item.key } });
      const left = row.createDiv({ cls: "homepage-review-item-left" });
      left.appendChild(svgIcon(item.icon));
      left.createSpan({ cls: "homepage-review-item-label", text: item.label });
      const right = row.createDiv({ cls: "homepage-review-item-right" });
      right.createSpan({ cls: "homepage-review-item-value", text: item.value, attr: { "data-review-value": item.key } });
      const statusIcon = right.createSpan({ cls: "homepage-review-item-status homepage-icon" });
      statusIcon.innerHTML = SVG_ICON.circle;
    }

  }

  // ── 进行中的项目 (col-span-5) ─────────────────────────────

  private renderProjects(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "zd-projects", attr: { "data-section": "projects" } });

    // 标题行
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("folder"));
    titleLeft.createSpan({ text: "进行中的项目" });
    const titleRight = titleRow.createDiv({ cls: "homepage-card-title-actions" });
    const projectActions = createCardIconButton(titleRight, "plus", "项目操作：新建、登记和检查", () => {
      const menu = new Menu();
      const refresh = async () => {
        await this.dependencies.reconcileProjects?.();
        this.projectScanService.markDirty();
        await this.loadProjects();
        await this.loadTodos();
      };
      menu.addItem(item => item.setTitle("新建项目").setIcon("plus").onClick(() => this.openProjectCreateModal()));
      menu.addItem(item => item.setTitle("将现有文件夹设为项目").setIcon("folder").onClick(() => new RegisterProjectModal(this.app, refresh).open()));
      menu.addItem(item => item.setTitle("项目检查与关联").setIcon("search").onClick(() => new ProjectMaintenanceModal(this.app, refresh).open()));
      menu.addItem(item => item.setTitle("导入项目迁移包").setIcon("download").onClick(() => new ProjectImportModal(this.app, refresh).open()));
      const rect = projectActions.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.bottom });
    });
    createCardIconButton(titleRight, "folder", "按目录逐层浏览项目与章节", () => this.showPage("projects"));
    createCardIconButton(titleRight, "list", "查看全部项目", () => this.showAllProjects());

    // 项目列表
    card.createDiv({ cls: "homepage-project-list" });
  }

  // ── 待办 (col-span-4) ─────────────────────────────────────

  private renderTodo(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-col-4", attr: { "data-section": "todo" } });

    // 标题行
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("checkSquare"));
    titleLeft.createSpan({ text: "待办" });
    const titleRight = titleRow.createDiv({ cls: "homepage-card-title-actions" });
    createCardIconButton(titleRight, "plus", "新建待办", () => this.openTaskCreateModal());
    createCardIconButton(titleRight, "list", "查看全部待办", () => this.showAllTodos());

    // Tabs
    const tabs = card.createDiv({ cls: "homepage-todo-tabs" });
    for (const tab of TODO_TABS) {
      const isActive = tab.key === this.currentTodoTab;
      const tabEl = tabs.createDiv({
        cls: `homepage-todo-tab${isActive ? " homepage-todo-tab--active" : ""}`,
        attr: { "data-tab": tab.key },
      });
      tabEl.createSpan({ text: tab.label });
      tabEl.createSpan({ cls: "homepage-todo-tab-count", text: "0" });
      tabEl.addEventListener("click", () => {
        this.currentTodoTab = tab.key;
        tabs.querySelectorAll(".homepage-todo-tab").forEach((t) => t.removeClass("homepage-todo-tab--active"));
        tabEl.addClass("homepage-todo-tab--active");
        this.loadTodos();
      });
    }

    // 待办列表
    card.createDiv({ cls: "homepage-todo-list" });
  }

  // ── 灵感速记 (col-span-4) ─────────────────────────────────

  private renderStickyNotes(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-col-4", attr: { "data-section": "sticky-notes" } });

    // 标题行
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("stickyNote"));
    titleLeft.createSpan({ text: "灵感速记" });
    const titleRight = titleRow.createDiv({ cls: "homepage-card-title-actions" });
    createCardIconButton(titleRight, "plus", "新建灵感速记", () => this.openQuickNoteModal());
    createCardIconButton(titleRight, "list", "查看全部灵感速记", () => this.showAllStickyNotes());

    const carousel = card.createDiv({ cls: "homepage-sticky-carousel" });
    carousel.createDiv({ cls: "homepage-sticky-grid homepage-sticky-stage" });
    const navigation = carousel.createDiv({ cls: "homepage-sticky-navigation" });
    const previousButton = navigation.createEl("button", {
      cls: "homepage-sticky-nav-button",
      text: "<",
      attr: { type: "button", "aria-label": "上一条灵感速记", "data-sticky-previous": "" },
    });
    previousButton.addEventListener("click", () => this.cycleStickyNote(-1));
    navigation.createSpan({ cls: "homepage-sticky-counter", attr: { "data-sticky-counter": "" }, text: "0 / 0" });
    const nextButton = navigation.createEl("button", {
      cls: "homepage-sticky-nav-button",
      text: ">",
      attr: { type: "button", "aria-label": "下一条灵感速记", "data-sticky-next": "" },
    });
    nextButton.addEventListener("click", () => this.cycleStickyNote(1));
  }

  private renderBookmarks(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-col-4", attr: { "data-section": "bookmarks" } });
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("star"));
    titleLeft.createSpan({ text: "书签" });
    card.createDiv({ cls: "homepage-recent-list homepage-bookmark-list" });
  }

  private async loadBookmarks(generation = this.renderGeneration): Promise<void> {
    const list = this.containerEl.querySelector('[data-section="bookmarks"] .homepage-bookmark-list');
    if (!(list instanceof HTMLElement)) return;

    const bookmarks = await this.bookmarksService.getBookmarks(6);
    if (generation !== this.renderGeneration || !list.isConnected) return;
    list.empty();
    if (!bookmarks.length) {
      list.createDiv({ cls: "homepage-empty-text", text: "暂无书签" });
      return;
    }

    for (const bookmark of bookmarks) {
      const item = list.createDiv({ cls: "homepage-recent-item" });
      const left = item.createDiv({ cls: "homepage-recent-item-left" });
      const icon = left.createDiv({ cls: "homepage-recent-icon" });
      icon.innerHTML = bookmark.type === "folder" ? SVG_ICON.folder : SVG_ICON.star;
      left.createSpan({ cls: "homepage-recent-title", text: bookmark.title });
      item.addEventListener("click", () => { void this.bookmarksService.openBookmark(bookmark); });
    }
  }

  // ── 创作节律 (col-span-8) ─────────────────────────────────

  private renderHeatmap(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-rhythm-card", attr: { "data-section": "heatmap" } });

    // 标题行
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("flame"));
    titleLeft.createSpan({ text: "创作节律" });
  }

  // ── 本月洞察 (col-span-5) ─────────────────────────────────

  private renderMonthlyStats(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-metrics-card", attr: { "data-section": "monthly-stats" } });

    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("barChart"));
    titleLeft.createSpan({ text: "本月洞察" });


    const metricsGrid = card.createDiv({ cls: "homepage-metrics-grid" });
    const metrics = [
      { key: "taskCompleted", label: "完成任务", value: "0", trend: "", icon: "checkSquare", tone: "green" },
      { key: "focusTime", label: "专注时长", value: "0", trend: "", icon: "clock", tone: "blue" },
      { key: "activeProjects", label: "活跃项目", value: "0", trend: "", icon: "folder", tone: "purple" },
      { key: "noteGrowth", label: "笔记增长", value: "0", trend: "", icon: "fileText", tone: "red" },
    ];

    for (const m of metrics) {
      const metricCard = metricsGrid.createDiv({ cls: `homepage-metric-card homepage-metric-card--${m.tone}`, attr: { "data-metric": m.key } });
      metricCard.createDiv({ cls: "homepage-metric-label", text: m.label });

      const iconWrap = metricCard.createDiv({ cls: "homepage-metric-icon" });
      iconWrap.innerHTML = SVG_ICON[m.icon as keyof typeof SVG_ICON];

      const valueRow = metricCard.createDiv({ cls: "homepage-metric-value-row" });
      valueRow.createSpan({ cls: "homepage-metric-value", text: m.value });
      valueRow.createSpan({ cls: "homepage-metric-trend", text: m.trend });
    }
  }

  // ── 最近笔记 (col-span-4) ─────────────────────────────────

  private renderRecentNotes(parent: HTMLElement): void {
    const card = parent.createDiv({ cls: "homepage-card homepage-col-4", attr: { "data-section": "recent-notes" } });

    // 标题行
    const titleRow = card.createDiv({ cls: "homepage-card-title-row" });
    const titleLeft = titleRow.createDiv({ cls: "homepage-card-title" });
    titleLeft.appendChild(svgIcon("fileText"));
    titleLeft.createSpan({ text: "最近笔记" });

    // 笔记列表
    card.createDiv({ cls: "homepage-recent-list" });
  }

  // ══════════════════════════════════════════════════════════
  // 搜索结果
  // ══════════════════════════════════════════════════════════

  private renderSearchResults(panel: HTMLElement, query: string): void {
    this.searchAbortController?.abort();
    const controller = new AbortController();
    this.searchAbortController = controller;
    panel.addClass("is-visible");

    const openHit = (hit: SearchHit, split: boolean) => {
      if (hit.file) {
        const leaf = split ? this.app.workspace.getLeaf("split") : this.app.workspace.getLeaf(false);
        const target = hit.heading ? `${hit.path}#${hit.heading}` : hit.path;
        if (split && leaf) {
          void leaf.openFile(hit.file, hit.line !== undefined ? { eState: { line: hit.line } } : undefined);
        } else {
          this.app.workspace.openLinkText(target, "");
        }
      } else if (hit.task) {
        void this.openProjectInNewTab(hit.path, hit.task.projectId ?? null);
      }
      panel.removeClass("is-visible");
    };

    const mapKind = (kind: SearchHit["kind"]): PanelSearchKind => {
      if (kind === "heading") return "heading";
      if (kind === "task") return "task";
      if (kind === "path") return "file";
      return "note";
    };

    let activeKindFilter: "all" | PanelSearchKind = "all";
    let lastHits: SearchHit[] = [];
    let lastLoading = true;

    const renderList = (hits: SearchHit[], loading: boolean) => {
      if (controller.signal.aborted || !panel.isConnected) return;
      lastHits = hits;
      lastLoading = loading;
      const filteredHits = activeKindFilter === "all"
        ? hits
        : hits.filter((hit) => mapKind(hit.kind) === activeKindFilter);
      renderSearchResultsPanel(panel, {
        query,
        totalCount: filteredHits.length,
        loading,
        filters: [
          { key: "all", label: "全部", active: activeKindFilter === "all", onSelect: () => { activeKindFilter = "all"; renderList(lastHits, lastLoading); } },
          { key: "note", label: "笔记", active: activeKindFilter === "note", onSelect: () => { activeKindFilter = "note"; renderList(lastHits, lastLoading); } },
          { key: "heading", label: "小节", active: activeKindFilter === "heading", onSelect: () => { activeKindFilter = "heading"; renderList(lastHits, lastLoading); } },
          { key: "task", label: "任务", active: activeKindFilter === "task", onSelect: () => { activeKindFilter = "task"; renderList(lastHits, lastLoading); } },
          { key: "file", label: "文件", active: activeKindFilter === "file", onSelect: () => { activeKindFilter = "file"; renderList(lastHits, lastLoading); } },
        ],
        indexingNotice: loading ? "正在分批扫描笔记正文…" : undefined,
        emptyText: "未找到匹配的标题、小节、任务或正文",
        hits: filteredHits.slice(0, 20).map((hit) => ({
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

    renderList([], true);
    void (async () => {
      let allTasks: import("../services/TaskSyncService").Task[] = [];
      try {
        const projectPaths = await this.getProjectPaths(this.dependencies.settingsManager.getSettings().homepage.projectCategories);
        if (!controller.signal.aborted) {
          allTasks = await this.dependencies.taskSyncService.getAllTasks(projectPaths);
        }
      } catch {
        // 任务读取失败不影响笔记搜索
      }
      if (controller.signal.aborted) return;
      const finalHits = await searchWorkspaceContent(this.app, {
        query,
        tasks: allTasks,
        limit: 20,
        signal: controller.signal,
        onProgress: (partial) => renderList(partial, true),
      });
      renderList(finalHits, false);
    })();
  }

  // ══════════════════════════════════════════════════════════
  // 异步数据加载
  // ══════════════════════════════════════════════════════════

  private async loadDataAsync(generation = this.renderGeneration): Promise<void> {
    try {
      const settings = this.dependencies.settingsManager.getSettings().homepage;
      const loaders: Array<Promise<unknown> | void> = [
        this.loadTodos(generation),
        this.loadStickyNotes(generation),
        this.loadDailyReviewStats(generation),
        this.loadRecentNotes(generation),
      ];
      if (settings.weatherEnabled) loaders.push(this.loadWeather(generation));
      if (settings.heatmapEnabled) loaders.push(this.loadHeatmap(generation));
      if (settings.monthlyStatsEnabled) loaders.push(this.loadMonthlyStats(generation));
      loaders.push(this.loadProjects(generation));
      if (settings.bookmarksEnabled) loaders.push(this.loadBookmarks(generation));
      await Promise.all(loaders);
    } catch (e) {
      console.error("[ZENdian Homepage] Data loading error:", e);
    }
  }

  // ── 天气 ──────────────────────────────────────────────────

  private async loadWeather(generation = this.renderGeneration): Promise<void> {
    try {
      const settings = this.dependencies.settingsManager.getSettings();
      const location = settings?.homepage?.weatherLocation;
      const enabled = settings?.homepage?.weatherEnabled;

      if (!enabled || !location) return;

      const weather = await this.weatherService.getWeather(location);
      if (!weather || generation !== this.renderGeneration) return;

      const iconWrap = this.containerEl.querySelector(".homepage-weather-icon-wrap") as HTMLElement | null;
      const tempEl = this.containerEl.querySelector(".homepage-weather-temp");
      const descEl = this.containerEl.querySelector(".homepage-weather-desc");
      const locTextEl = this.containerEl.querySelector(".homepage-weather-location-text");

      if (iconWrap) {
        iconWrap.innerHTML = weather.iconSvg;
        const isDark = document.body.classList.contains("theme-dark");
        iconWrap.style.background = isDark ? weather.iconBgDark : weather.iconBgLight;
        iconWrap.style.color = isDark ? weather.iconColorDark : weather.iconColorLight;
      }
      if (tempEl) tempEl.textContent = `${weather.temperature}°C`;
      if (descEl) descEl.textContent = weather.description;
      if (locTextEl) locTextEl.textContent = weather.location;
    } catch (e) {
      console.error("[ZENdian] Weather loading error:", e);
    }
  }

  // ── 热力图 ────────────────────────────────────────────────

  private loadHeatmap(generation = this.renderGeneration): void {
    if (generation !== this.renderGeneration) return;
    const data = this.statsService.getHeatmapData(364);
    const card = this.containerEl.querySelector('[data-section="heatmap"]') as HTMLElement | null;
    if (!card) return;

    const now = new Date();
    const currentYear = String(now.getFullYear());
    const yearActiveDays = data.filter((day) => day.count > 0 && day.date.startsWith(currentYear)).length;
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const currentMonthKey = `${currentMonthStart.getFullYear()}-${String(currentMonthStart.getMonth() + 1).padStart(2, "0")}`;
    const previousMonthKey = `${previousMonthStart.getFullYear()}-${String(previousMonthStart.getMonth() + 1).padStart(2, "0")}`;
    const currentMonthTotal = data
      .filter((day) => day.date.startsWith(currentMonthKey))
      .reduce((sum, day) => sum + day.count, 0);
    const previousMonthTotal = data
      .filter((day) => day.date.startsWith(previousMonthKey))
      .reduce((sum, day) => sum + day.count, 0);
    const trend = previousMonthTotal === 0
      ? (currentMonthTotal > 0 ? 100 : 0)
      : Math.round(((currentMonthTotal - previousMonthTotal) / previousMonthTotal) * 100);

    this.heatmapCleanup?.();
    this.heatmapCleanup = mountActivityHeatmap(
      card,
      data.map((day) => ({ date: day.date, value: day.count })),
      {
        tooltipUnit: "次修改",
        summary: [
          { label: "今年活跃天数", value: yearActiveDays, unit: "天" },
          { label: "本月趋势", value: `${trend > 0 ? "+" : ""}${trend}%`, unit: "较上月" },
        ],
      },
    );
  }

  // ── 月度统计 ──────────────────────────────────────────────

  private async loadMonthlyStats(generation = this.renderGeneration): Promise<void> {
    const stats = this.statsService.getMonthlyStats();
    const activityStats = this.activityLogService.getMonthlyStats();
    const lastMonthStats = this.activityLogService.getLastMonthStats();
    const lastMonthNoteCount = this.statsService.getLastMonthNoteCount();
    const lastMonthActiveDays = this.statsService.getLastMonthActiveDays();
    const taskCompletions = await this.getMonthlyTaskCompletionCounts();

    const projectPaths = await this.getProjectPaths(this.dependencies.settingsManager.getSettings().homepage.projectCategories);
    if (generation !== this.renderGeneration) return;

    const now = new Date();
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const curStart = fmt(new Date(now.getFullYear(), now.getMonth(), 1));
    const curEnd = fmt(now);
    const prevStart = fmt(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const prevEnd = fmt(new Date(now.getFullYear(), now.getMonth(), 0));
    const curRange = this.activityLogService.getRangeStats(curStart, curEnd);
    const prevRange = this.activityLogService.getRangeStats(prevStart, prevEnd);
    const curFocus = this.activityLogService.getProjectFocusSecondsInRange(curStart, curEnd);
    const prevFocus = this.activityLogService.getProjectFocusSecondsInRange(prevStart, prevEnd);

    const resolveActiveProjects = (entries: typeof curRange.entries, focusByProject: Record<string, number>): number => {
      const matched = new Set<string>();
      for (const entry of entries) {
        if (entry.projectId) {
          matched.add(entry.projectId);
          continue;
        }
        const hit = projectPaths
          .filter((p) => entry.path === p || entry.path.startsWith(`${p}/`))
          .sort((a, b) => b.length - a.length)[0];
        if (hit) matched.add(hit);
      }
      for (const [projectId, seconds] of Object.entries(focusByProject)) {
        if (seconds > 0) matched.add(projectId);
      }
      return matched.size;
    };

    const curActiveCount = resolveActiveProjects(curRange.entries, curFocus);
    const hasActiveComparison = !prevRange.hasLegacyOnlyDays && (prevRange.entries.length > 0 || Object.keys(prevFocus).length > 0);
    const prevActiveCount = hasActiveComparison ? resolveActiveProjects(prevRange.entries, prevFocus) : 0;

    const updates: Record<string, string> = {
      taskCompleted: String(taskCompletions.current),
      focusTime: this.formatFocusMinutes(activityStats.focusMinutes),
      activeProjects: String(curActiveCount),
      noteGrowth: String(stats.noteCount),
    };

    for (const [key, value] of Object.entries(updates)) {
      const el = this.containerEl.querySelector(`[data-metric="${key}"] .homepage-metric-value`);
      if (el) el.textContent = value;
    }

    const trends: Record<string, string> = {
      taskCompleted: this.formatMetricTrend(taskCompletions.current, taskCompletions.previous),
      focusTime: this.formatMetricTrend(activityStats.focusMinutes, lastMonthStats.focusMinutes),
      activeProjects: hasActiveComparison
        ? this.formatMetricTrend(curActiveCount, prevActiveCount)
        : "— 待积累",
      noteGrowth: this.formatMetricTrend(stats.noteCount, lastMonthNoteCount),
    };
    for (const [key, trend] of Object.entries(trends)) {
      const element = this.containerEl.querySelector(`[data-metric="${key}"] .homepage-metric-trend`);
      if (element) element.textContent = trend;
    }
    const monthlyTrendEl = this.containerEl.querySelector("[data-monthly-trend]");
    if (monthlyTrendEl) {
      monthlyTrendEl.textContent = this.formatMetricTrend(stats.activeDays, lastMonthActiveDays).replace(" 较上月", "");
    }
  }

  private async getMonthlyTaskCompletionCounts(): Promise<{ current: number; previous: number }> {
    const settings = this.dependencies.settingsManager.getSettings();
    const projectPaths = await this.getProjectPaths(settings.homepage.projectCategories);
    const tasks = await this.dependencies.taskSyncService.getAllTasks(projectPaths);
    const now = new Date();
    const currentStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const nextStart = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
    const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    let current = 0;
    let previous = 0;
    for (const task of tasks) {
      if (!task.completedAt) continue;
      const completedAt = new Date(task.completedAt).getTime();
      if (!Number.isFinite(completedAt)) continue;
      if (completedAt >= currentStart && completedAt < nextStart) current++;
      else if (completedAt >= previousStart && completedAt < currentStart) previous++;
    }
    return { current, previous };
  }

  private formatMetricTrend(current: number, previous: number): string {
    if (previous <= 0) return current > 0 ? "▲ 本月新增" : "— 暂无变化";
    const percent = Math.round((current - previous) / previous * 100);
    if (percent === 0) return "— 持平";
    return `${percent > 0 ? "▲" : "▼"} ${Math.abs(percent)}% 较上月`;
  }

  private formatFocusMinutes(minutes: number): string {
    const rounded = Math.round(minutes);
    if (rounded < 60) return `${rounded} 分`;
    return `${(rounded / 60).toFixed(1)} 小时`;
  }

  // ── 最近笔记 ──────────────────────────────────────────────

  private async loadRecentNotes(generation = this.renderGeneration): Promise<void> {
    if (generation !== this.renderGeneration) return;
    const count = this.dependencies.settingsManager.getSettings().homepage.recentNoteCount;
    const notes = this.statsService.getRecentNotes(count);
    const list = this.containerEl.querySelector('[data-section="recent-notes"] .homepage-recent-list');
    if (!list) return;

    list.empty();

    for (const note of notes) {
      const item = list.createDiv({ cls: "homepage-recent-item" });

      // 图标 + 内容；标题与元数据分行，避免窄屏互相挤压
      const left = item.createDiv({ cls: "homepage-recent-item-left" });
      const iconWrap = left.createDiv({ cls: "homepage-recent-icon" });
      iconWrap.innerHTML = SVG_ICON.fileText;
      const content = left.createDiv({ cls: "homepage-recent-content" });
      content.createSpan({ cls: "homepage-recent-title", text: note.title });

      const right = content.createDiv({ cls: "homepage-recent-item-right" });
      right.createSpan({ cls: "homepage-recent-time", text: this.formatTimestamp(note.mtime) });

      item.addEventListener("click", () => this.openFile(note.path));
    }
  }

  // ── 项目 ──────────────────────────────────────────────────

  private async loadProjects(generation = this.renderGeneration): Promise<void> {
    const section = this.containerEl.querySelector(".zd-workspace");
    if (!section) return;
    const settings = this.dependencies.settingsManager.getSettings();
    const categories = settings.homepage.projectCategories;
    const archiveFolder = settings.homepage.projectArchiveFolder || "99_归档";

    // 加载所有项目；过期渲染不能覆盖当前筛选/项目快照。
    const projects = await this.projectScanService.getProjects(categories, archiveFolder);
    if (generation !== this.renderGeneration || !section.isConnected) return;
    this.allProjects = projects;
    if (this.currentPage === "projects") this.refreshPage?.();
    if (!settings.homepage.projectBoardEnabled) return;

    // 渲染筛选器（首次加载时）
    let filterContainer = section.querySelector('.homepage-project-filter-bar') as HTMLElement;
    if (!filterContainer) {
      const header = section.querySelector('.homepage-section-header');
      if (header) {
        filterContainer = document.createElement('div');
        filterContainer.className = 'homepage-project-filter-bar';
        header.after(filterContainer);
      }
    }

    if (filterContainer) {
      const projectTypes = categories.map((category) => category.name);
      if (this.currentProjectFilter.type !== "all" && !projectTypes.includes(this.currentProjectFilter.type)) {
        this.currentProjectFilter = { ...this.currentProjectFilter, type: "all" };
      }
      renderProjectFilterBar(filterContainer, this.currentProjectFilter, projectTypes, (newFilter) => {
        this.currentProjectFilter = newFilter;
        this.renderFilteredProjects();
      });
    }

    // 渲染项目列表
    this.renderFilteredProjects();
  }

  private renderFilteredProjects(): void {
    const list = this.containerEl.querySelector('[data-section="projects"] .homepage-project-list');
    if (!list) return;

    list.empty();

    // 应用筛选和排序
    const filtered = applyFilterAndSort(this.allProjects, this.currentProjectFilter);

    if (filtered.length === 0) {
      list.createDiv({ cls: "homepage-empty-text", text: "暂无符合条件的项目" });
      return;
    }

    const ranked = [...filtered].sort((a, b) => Number(b.pendingTasks.length > 0) - Number(a.pendingTasks.length > 0));
    for (const project of ranked.slice(0, 3)) {
      this.renderProjectItem(list as HTMLElement, project);
    }
  }

  private renderProjectItem(parent: HTMLElement, project: HomepageProject): void {
    const item = parent.createDiv({ cls: "zd-project-tile", attr: { "data-project-id": project.id } });
    const open = item.createEl("button", {
      cls: "zd-project-open",
      attr: { type: "button", title: project.name + " · " + project.folderPath },
    });
    this.renderProjectIcon(open.createSpan({ cls: "zd-tile-icon" }), project);
    const info = open.createSpan({ cls: "zd-tile-text" });
    info.createSpan({ cls: "zd-tile-title", text: project.name });
    const duplicate = this.allProjects.some(other => other.name === project.name && other.folderPath !== project.folderPath);
    const task = project.pendingTasks[0];
    const subtitle = duplicate ? project.folderPath : task?.text || project.type;
    info.createSpan({ text: subtitle, attr: { title: subtitle } });
    open.onclick = () => void this.openProjectInNewTab(project.folderPath, project.id === project.folderPath ? null : project.id);
    const details = item.createEl("button", {
      cls: "zd-tile-details",
      attr: { type: "button", "aria-label": project.name + "详情" },
    });
    setIcon(details, "chevron-right");
    details.onclick = () => void this.openProjectDetailPanel(project);
  }

  // ── 图标集成 ──────────────────────────────────────────────

  /**
   * 渲染项目图标：路径级图标覆盖项目元数据图标，最后才降级为 folder。
   * 项目元数据是主页项目卡片的稳定数据源，避免依赖图标系统是否启用。
   */
  private renderProjectIcon(el: HTMLElement, project: Pick<HomepageProject, "folderPath" | "icon">): void {
    const settings = this.dependencies.settingsManager.getSettings();
    const customIcons: Record<string, string> = settings?.iconSystem?.customIcons || {};
    const iconId = customIcons[project.folderPath] || project.icon || "lucide-folder";

    el.innerHTML = SVG_ICON.folder;
    void resolveIconSvg(this.app, iconId).then((svg) => {
      if (!svg || !el.isConnected) return;
      el.empty();
      el.appendChild(svg);
    });
  }

  // ── 项目详情面板 ──────────────────────────────────────────

  private async openProjectDetailPanel(project: HomepageProject): Promise<void> {
    const tagColor = getProjectTypeColor(
      project.type,
      this.dependencies.settingsManager.getSettings().homepage.projectCategories,
    );

    // 异步加载统计数据
    const statsPromise = this.dependencies.statisticsService.getProjectOverviewStatistics(project.folderPath);

    const overlay = this.app.workspace.containerEl.createDiv({ cls: "hp-detail-overlay" });
    const panel = overlay.createDiv({ cls: "hp-detail-panel hp-detail-panel-enhanced" });

    // 头部
    const header = panel.createDiv({ cls: "hp-detail-header" });
    const iconWrap = header.createDiv({ cls: "hp-detail-icon" });
    this.renderProjectIcon(iconWrap, project);
    const headerInfo = header.createDiv({ cls: "hp-detail-header-info" });
    headerInfo.createEl("h2", { text: project.name, cls: "hp-detail-title" });
    const metaRow = headerInfo.createDiv({ cls: "hp-detail-meta" });
    metaRow.createSpan({ cls: "hp-detail-type-tag", text: project.type, attr: { style: `background: ${tagColor}18; color: ${tagColor}` } });
    this.renderProjectStatusTag(metaRow, project.status);
    metaRow.createSpan({ cls: "hp-detail-meta-text", text: `${project.taskDone}/${project.taskTotal} 任务完成` });

    // 关闭按钮
    const closeBtn = header.createDiv({ cls: "hp-detail-close", text: "×" });
    closeBtn.addEventListener("click", () => overlay.remove());
    overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });

    // 内容区域（可滚动）
    const body = panel.createDiv({ cls: "hp-detail-body" });

    const progressSection = body.createDiv({ cls: "hp-detail-progress" });
    this.renderProjectProgress(progressSection, project);

    // 描述
    if (project.description) {
      body.createDiv({ cls: "hp-detail-desc", text: project.description });
    }

    // 统计卡片（异步加载）
    const statsContainer = body.createDiv({ cls: "hp-detail-stats" });
    statsContainer.createDiv({ cls: "hp-detail-stats-loading", text: "加载统计数据..." });

    statsPromise.then((stats) => {
      if (!overlay.isConnected) return;
      statsContainer.empty();
      this.renderProjectStats(statsContainer, stats);
    });

    // 待完成任务
    if (project.pendingTasks.length > 0) {
      const section = body.createDiv({ cls: "hp-detail-section" });
      section.createDiv({ cls: "hp-detail-section-title", text: "待完成任务" });
      for (const task of project.pendingTasks.slice(0, 5)) {
        const row = section.createDiv({ cls: "hp-detail-task-row" });
        const ri = row.createSpan({ cls: "homepage-icon" }); ri.innerHTML = SVG_ICON.circle;
        row.createSpan({ cls: "hp-detail-task-text", text: task.text });
        if (task.due) {
          row.createSpan({
            cls: "hp-detail-task-due",
            text: task.dueTime ? `${task.due} ${task.dueTime}` : task.due,
          });
        }
        row.addEventListener("click", () => {
          overlay.remove();
          void this.openProjectInNewTab(project.folderPath, project.id !== project.folderPath ? project.id : null);
        });
      }
    }

    // 最近编辑
    if (project.recentFiles.length > 0) {
      const section = body.createDiv({ cls: "hp-detail-section" });
      section.createDiv({ cls: "hp-detail-section-title", text: "最近编辑" });
      for (const file of project.recentFiles.slice(0, 5)) {
        const row = section.createDiv({ cls: "hp-detail-file-row" });
        const fi = row.createSpan({ cls: "homepage-icon" }); fi.innerHTML = SVG_ICON.fileText;
        row.createSpan({ cls: "hp-detail-file-name", text: file.name });
        row.createSpan({ cls: "hp-detail-file-time", text: this.formatRelativeTime(file.mtime) });
        row.addEventListener("click", () => { overlay.remove(); this.openFile(file.path); });
      }
    }

    // 底部操作
    const actions = panel.createDiv({ cls: "hp-detail-actions" });
    const openBtn = actions.createEl("a", { cls: "hp-detail-open-btn", text: "打开项目" });
    openBtn.addEventListener("click", () => { overlay.remove(); void this.openProjectInNewTab(project.folderPath, project.id !== project.folderPath ? project.id : null); });

    if (!findProjectHomeFile(this.app, project.folderPath)) {
      const check = actions.createEl("button", { cls: "hp-detail-open-btn", text: "检查项目位置与身份", attr: { type: "button" } });
      check.addEventListener("click", () => {
        overlay.remove();
        new ProjectMaintenanceModal(this.app, async () => { this.projectScanService.markDirty(); await this.loadProjects(); }).open();
      });
    }

    setTimeout(() => closeBtn.focus(), 50);
  }

  /**
   * 渲染项目统计卡片
   */
  private renderProjectStats(container: HTMLElement, stats: ProjectOverviewStatistics): void {
    const grid = container.createDiv({ cls: "hp-detail-stats-grid" });

    const items = [
      { label: "文件", value: stats.totalFiles.toString(), icon: "fileText" },
      { label: "笔记", value: stats.totalNotes.toString(), icon: "bookOpen" },
      { label: "任务", value: `${stats.completedTasks}/${stats.totalTasks}`, icon: "checkSquare" },
      { label: "字数", value: this.formatNumber(stats.totalWords), icon: "pencil" },
      { label: "活跃天数", value: stats.activeDays.toString(), icon: "calendar" },
      { label: "最后活跃", value: stats.lastActiveDate, icon: "clock" },
    ];

    for (const item of items) {
      const card = grid.createDiv({ cls: "hp-detail-stat-card" });
      const iconEl = card.createDiv({ cls: "hp-detail-stat-icon" });
      iconEl.innerHTML = SVG_ICON[item.icon as keyof typeof SVG_ICON];
      const info = card.createDiv({ cls: "hp-detail-stat-info" });
      info.createDiv({ cls: "hp-detail-stat-value", text: item.value });
      info.createDiv({ cls: "hp-detail-stat-label", text: item.label });
    }
  }

  private formatNumber(num: number): string {
    if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
    return num.toString();
  }

  private renderAllProjectsPanel(host: HTMLElement, projects: HomepageProject[], close: () => void): void {
    host.addClass("zendian-homepage");
    const panel = host.createDiv({ cls: "hp-all-panel hp-all-projects-panel" });
    const activeProjects = projects.filter((project) => project.status !== "completed" && project.status !== "paused").length;
    const progressProjects = projects.filter((project) => project.status !== "paused");
    const averageProgress = progressProjects.length > 0
      ? Math.round(progressProjects.reduce((sum, project) => sum + project.progress, 0) / progressProjects.length)
      : 0;
    const totalPendingTasks = projects.reduce((sum, project) => sum + Math.max(0, project.taskTotal - project.taskDone), 0);

    const header = panel.createDiv({ cls: "hp-detail-header" });
    const icon = header.createDiv({ cls: "hp-detail-icon" });
    icon.innerHTML = SVG_ICON.folder;
    const info = header.createDiv({ cls: "hp-detail-header-info" });
    info.createEl("h2", { text: "全部项目", cls: "hp-detail-title" });
    info.createDiv({
      cls: "hp-detail-meta-text",
      text: projects.length > 0 ? `${projects.length} 个项目 · ${activeProjects} 个进行中 · ${totalPendingTasks} 个待办` : "还没有扫描到项目",
    });
    const closeBtn = header.createEl("button", {
      cls: "hp-detail-close",
      text: "×",
      attr: { type: "button", title: "关闭", "aria-label": "关闭全部项目" },
    });
    closeBtn.addEventListener("click", close);

    const overview = panel.createDiv({ cls: "hp-all-project-overview" });
    for (const item of [
      { value: projects.length.toString(), label: "项目总数" },
      { value: activeProjects.toString(), label: "推进中" },
      { value: `${averageProgress}%`, label: "平均完成" },
      { value: totalPendingTasks.toString(), label: "剩余待办" },
    ]) {
      const stat = overview.createDiv({ cls: "hp-all-project-stat" });
      stat.createDiv({ cls: "hp-all-project-stat-value", text: item.value });
      stat.createDiv({ cls: "hp-all-project-stat-label", text: item.label });
    }

    const body = panel.createDiv({ cls: "hp-all-body hp-all-project-body" });
    if (!projects.length) {
      body.createDiv({ cls: "homepage-empty-text", text: "暂无项目" });
      return;
    }

    const grouped = new Map<string, HomepageProject[]>();
    for (const project of projects) {
      if (!grouped.has(project.type)) grouped.set(project.type, []);
      grouped.get(project.type)!.push(project);
    }

    for (const [type, items] of grouped) {
      const tagColor = getProjectTypeColor(
        type,
        this.dependencies.settingsManager.getSettings().homepage.projectCategories,
      );
      const group = body.createDiv({ cls: "hp-all-project-group" });
      const groupHead = group.createDiv({ cls: "hp-all-group-head hp-all-project-group-head" });
      const label = groupHead.createDiv({ cls: "hp-all-project-group-label" });
      label.createSpan({ cls: "hp-all-group-dot", attr: { style: `background: ${tagColor}` } });
      label.createSpan({ text: type });
      groupHead.createSpan({ cls: "hp-all-project-group-count", text: `${items.length} 个` });

      const grid = group.createDiv({ cls: "hp-all-project-grid" });
      for (const project of items) {
        const card = grid.createEl("button", {
          cls: "hp-all-project-card",
          attr: { type: "button", "aria-label": `打开项目 ${project.name}` },
        });
        const cardTop = card.createDiv({ cls: "hp-all-project-card-top" });
        const iconEl = cardTop.createDiv({ cls: "homepage-project-icon" });
        this.renderProjectIcon(iconEl, project);
        const titleWrap = cardTop.createDiv({ cls: "hp-all-project-title-wrap" });
        titleWrap.createDiv({ cls: "hp-all-project-name", text: project.name });
        titleWrap.createDiv({ cls: "hp-all-project-path", text: project.folderPath });
        const metaRow = cardTop.createDiv({ cls: "hp-all-project-meta-row" });
        metaRow.createSpan({
          cls: "homepage-project-type-tag",
          text: project.type,
          attr: { style: `background: ${tagColor}20; color: ${tagColor};` },
        });
        this.renderProjectStatusTag(metaRow, project.status);
        const progress = card.createDiv({ cls: "hp-all-project-progress" });
        this.renderProjectProgress(progress, project, { compact: true });
        card.addEventListener("click", () => {
          close();
          this.openProjectDetailPanel(project);
        });
      }
    }
  }

  // ── 查看全部面板 ──────────────────────────────────────────

  private async showAllProjects(): Promise<void> {
    const anchor = capturePanelAnchor(this.containerEl.ownerDocument.defaultView);
    const settings = this.dependencies.settingsManager.getSettings();
    const categories = settings.homepage.projectCategories;
    const archiveFolder = settings?.homepage?.projectArchiveFolder || "99_归档";
    const projects = await this.projectScanService.getProjects(categories, archiveFolder);
    if (await this.openHomepagePopout({
      title: "全部项目",
      icon: "folder",
      anchor,
      size: { width: 620, height: 660 },
      className: "zendian-homepage",
      render: (container, api) => this.renderAllProjectsPanel(container, projects, api.close),
    })) return;
    let currentFilter: ProjectFilter = { ...DEFAULT_FILTER };
    let searchQuery = "";

      const projectTypes = Array.from(new Set(projects.map((project) => project.type))).filter(Boolean);
      const activeProjects = projects.filter((project) => project.status !== "completed" && project.status !== "paused").length;
      const progressProjects = projects.filter((project) => project.status !== "paused");
      const averageProgress = progressProjects.length > 0
        ? Math.round(progressProjects.reduce((sum, project) => sum + project.progress, 0) / progressProjects.length)
        : 0;
      const totalPendingTasks = projects.reduce((sum, project) => sum + Math.max(0, project.taskTotal - project.taskDone), 0);

    const overlay = this.app.workspace.containerEl.createDiv({ cls: "hp-detail-overlay zendian-homepage" });
    const panel = overlay.createDiv({ cls: "hp-all-panel hp-all-projects-panel" });
    bindPanelAnchor(panel, anchor);

    const header = panel.createDiv({ cls: "hp-detail-header" });
    const icon = header.createDiv({ cls: "hp-detail-icon" });
    icon.innerHTML = SVG_ICON.folder;
    const info = header.createDiv({ cls: "hp-detail-header-info" });
    info.createEl("h2", { text: "全部项目", cls: "hp-detail-title" });
    info.createDiv({
      cls: "hp-detail-meta-text",
      text: projects.length > 0 ? `${projects.length} 个项目 · ${activeProjects} 个进行中 · ${totalPendingTasks} 个待办` : "还没有扫描到项目",
    });
    const closeBtn = header.createEl("button", {
      cls: "hp-detail-close",
      text: "×",
      attr: { type: "button", title: "关闭", "aria-label": "关闭全部项目" },
    });
    closeBtn.addEventListener("click", () => overlay.remove());
    overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.remove(); });

    const overview = panel.createDiv({ cls: "hp-all-project-overview" });
    const overviewItems = [
      { value: projects.length.toString(), label: "项目总数" },
      { value: activeProjects.toString(), label: "推进中" },
      { value: `${averageProgress}%`, label: "平均完成" },
      { value: totalPendingTasks.toString(), label: "剩余待办" },
    ];
    for (const item of overviewItems) {
      const stat = overview.createDiv({ cls: "hp-all-project-stat" });
      stat.createDiv({ cls: "hp-all-project-stat-value", text: item.value });
      stat.createDiv({ cls: "hp-all-project-stat-label", text: item.label });
    }

    const tools = panel.createDiv({ cls: "hp-all-project-tools" });
    const searchWrap = tools.createDiv({ cls: "hp-all-project-search" });
    searchWrap.innerHTML = SVG_ICON.search;
    const searchInput = searchWrap.createEl("input", {
      cls: "hp-all-project-search-input",
      attr: {
        type: "search",
        placeholder: "搜索项目名称、分类或路径",
        "aria-label": "搜索项目",
      },
    });
    const filterWrap = tools.createDiv({ cls: "hp-all-project-filter-wrap" });
    const body = panel.createDiv({ cls: "hp-all-body hp-all-project-body" });

    const renderResults = () => {
      body.empty();
      let visibleProjects = applyFilterAndSort(projects, currentFilter);
      const query = searchQuery.trim().toLowerCase();
      if (query) {
        visibleProjects = visibleProjects.filter((project) => {
          const haystack = `${project.name} ${project.type} ${project.folderPath} ${project.description}`.toLowerCase();
          return haystack.includes(query);
        });
      }

      if (visibleProjects.length === 0) {
        const empty = body.createDiv({ cls: "hp-all-project-empty" });
        empty.createDiv({ cls: "homepage-empty-text", text: projects.length === 0 ? "暂无项目" : "没有符合条件的项目" });
        empty.createDiv({ cls: "homepage-empty-hint", text: projects.length === 0 ? "新建项目后会出现在这里" : "试着放宽筛选或换个关键词" });
        return;
      }

      const grouped = new Map<string, HomepageProject[]>();
      for (const project of visibleProjects) {
        if (!grouped.has(project.type)) grouped.set(project.type, []);
        grouped.get(project.type)!.push(project);
      }

      for (const [type, items] of grouped) {
        const tagColor = getProjectTypeColor(
          type,
          this.dependencies.settingsManager.getSettings().homepage.projectCategories,
        );
        const group = body.createDiv({ cls: "hp-all-project-group" });
        const groupHead = group.createDiv({ cls: "hp-all-group-head hp-all-project-group-head" });
        const label = groupHead.createDiv({ cls: "hp-all-project-group-label" });
        label.createSpan({ cls: "hp-all-group-dot", attr: { style: `background: ${tagColor}` } });
        label.createSpan({ text: type });
        groupHead.createSpan({ cls: "hp-all-project-group-count", text: `${items.length} 个` });

        const grid = group.createDiv({ cls: "hp-all-project-grid" });
        for (const project of items) {
          const card = grid.createEl("button", {
            cls: "hp-all-project-card",
            attr: { type: "button", "aria-label": `打开项目 ${project.name}` },
          });

          const cardTop = card.createDiv({ cls: "hp-all-project-card-top" });
          const iconEl = cardTop.createDiv({ cls: "homepage-project-icon" });
          this.renderProjectIcon(iconEl, project);
          const titleWrap = cardTop.createDiv({ cls: "hp-all-project-title-wrap" });
          const titleLine = titleWrap.createDiv({ cls: "hp-all-project-title-line" });
          titleLine.createDiv({ cls: "hp-all-project-name", text: project.name });
          const metaRow = cardTop.createDiv({ cls: "hp-all-project-meta-row" });
          metaRow.createSpan({
            cls: "homepage-project-type-tag",
            text: project.type,
            attr: { style: `background: ${tagColor}20; color: ${tagColor};` },
          });
          this.renderProjectStatusTag(metaRow, project.status);
          titleWrap.createDiv({ cls: "hp-all-project-path", text: project.folderPath });

          const progress = card.createDiv({ cls: "hp-all-project-progress" });
          this.renderProjectProgress(progress, project, { compact: true });

          card.addEventListener("click", () => {
            overlay.remove();
            this.openProjectDetailPanel(project);
          });
        }
      }
    };

    renderProjectFilterBar(filterWrap, currentFilter, projectTypes, (nextFilter) => {
      currentFilter = nextFilter;
      renderResults();
    });
    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value;
      renderResults();
    });

    renderResults();
    setTimeout(() => searchInput.focus(), 50);
  }

  // ── 新建项目弹窗 ──────────────────────────────────────────

  private async openProjectCreateModal(): Promise<void> {
    if (await this.openProjectCreateWindow()) return;
    const modal = new Modal(this.app);
    modal.modalEl.addClass("zendian-shared-modal");
    modal.open();
    this.renderProjectCreateForm(modal.contentEl, () => modal.close());
  }

  private renderProjectCreateForm(host: HTMLElement, close: () => void): void {
    const settings = this.dependencies.settingsManager.getSettings();
    const cats = settings.homepage.projectCategories;
    const categoryNames = cats.map((c) => c.name);

    let draft: ProjectFormDraft = {
      name: "",
      category: categoryNames[0] || "未分类",
      parentPath: cats[0] ? getProjectCategoryFolder(cats[0]) : "",
      summary: "",
      notes: "",
    };
    let validationError = "";
    let conflictNotice = "";
    let saving = false;

    const getSubfolders = (categoryName: string) => {
      const cat = cats.find((c) => c.name === categoryName);
      return (cat ? settings.homepage.projectSubfolders[cat.number] ?? [] : []).map((tpl) => ({
        name: getProjectSubfolderName(tpl),
        icon: tpl.icon,
      }));
    };

    const renderCreateForm = () => {
      const cat = cats.find((c) => c.name === draft.category);
      const parentPath = draft.parentPath ?? (cat ? getProjectCategoryFolder(cat) : "");
      const subfolders = getSubfolders(draft.category);
      const preview = previewProjectCreation(this.app, {
        name: draft.name,
        parentPath,
        subfolders,
        existingProjectPaths: this.allProjects.map((p) => p.folderPath),
      });
      renderProjectFormPanel(host, {
        mode: "create",
        draft: { ...draft, parentPath },
        categories: categoryNames.length ? categoryNames : ["课程", "研究", "竞赛", "技能", "生活", "通用"],
        previewTree: preview.tree,
        previewPath: (name, path) => previewProjectCreation(this.app, {
          name, parentPath: path, subfolders, existingProjectPaths: this.allProjects.map(project => project.folderPath),
        }),
        conflictNotice: conflictNotice || preview.conflict,
        validationError: validationError || undefined,
        saving,
        onChange: (patch) => {
          const nextCat = patch.category ? cats.find((c) => c.name === patch.category) : undefined;
          draft = {
            ...draft,
            ...patch,
            ...(nextCat && !("parentPath" in patch) ? { parentPath: getProjectCategoryFolder(nextCat) } : {}),
          };
          const hadBanner = Boolean(validationError || conflictNotice);
          validationError = "";
          conflictNotice = "";
          if (hadBanner || "category" in patch) renderCreateForm();
        },
        onCancel: () => close(),
        onSubmit: () => {
          if (saving) return;
          if (!draft.name.trim()) {
            validationError = "请输入项目名称";
            renderCreateForm();
            return;
          }
          const latestCat = cats.find((c) => c.name === draft.category);
          const targetParent = draft.parentPath ?? (latestCat ? getProjectCategoryFolder(latestCat) : "");
          const check = previewProjectCreation(this.app, {
            name: draft.name,
            parentPath: targetParent,
            subfolders: getSubfolders(draft.category),
            existingProjectPaths: this.allProjects.map((p) => p.folderPath),
          });
          if (check.conflict) {
            conflictNotice = check.conflict;
            renderCreateForm();
            return;
          }
          saving = true;
          renderCreateForm();
          void (async () => {
            try {
              const res = await new ProjectCreationService(this.app).create({
                name: draft.name,
                parentPath: targetParent,
                category: draft.category,
                description: draft.summary,
                notes: draft.notes,
                icon: "lucide-folder",
                subfolders: getSubfolders(draft.category),
              });
              this.projectScanService.markDirty();
              await this.loadProjects();
              new Notice(`项目已创建：${res.path}`);
              close();
            } catch (error) {
              validationError = error instanceof Error ? error.message : String(error);
              saving = false;
              renderCreateForm();
            }
          })();
        },
      });
    };

    renderCreateForm();
  }

  private async openProjectCreateWindow(): Promise<boolean> {
    if (!this.shouldOpenPanelsInNewWindow()) return false;
    const sourceWindow = activeWindow;
    const anchor = capturePanelAnchor(activeWindow);
    let createdLeaf: WorkspaceLeaf | null = null;
    try {
      const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_PROJECT_CREATE)[0];
      if (existing) {
        await this.app.workspace.revealLeaf(existing);
        return true;
      }
      const leaf = createdLeaf = this.app.workspace.getLeaf("window");
      await leaf.setViewState({ type: VIEW_TYPE_PROJECT_CREATE, active: true });
      try { placePanelWindow(leaf.view.containerEl.ownerDocument.defaultView, { width: 540, height: 650 }, anchor, undefined, sourceWindow); }
      catch (error) { console.warn("[Homepage] Could not position project window.", error); }
      void this.app.workspace.revealLeaf(leaf);
      return true;
    } catch (error) {
      if (createdLeaf) { try { await createdLeaf.detach(); } catch (cleanupError) { console.warn("[Homepage] Failed to close popout.", cleanupError); } }
      console.warn("[Homepage] Failed to open project create popout, falling back to modal.", error);
      return false;
    }
  }

  // ── 工具方法 ──────────────────────────────────────────────

  private async openProjectInNewTab(folderPath: string, projectId?: string | null): Promise<void> {
    try {
      const discovered = await new ProjectRegistry(this.app).discover();
      const matches = discovered.projects.filter(project => projectId === null ? project.folderPath === folderPath && !project.projectId : projectId ? project.projectId === projectId : project.folderPath === folderPath);
      if (matches.length !== 1 || !["ready", "legacy"].includes(matches[0].state)) throw new Error("项目缺失或存在身份冲突，请使用项目检查与关联");
      const file = this.app.vault.getAbstractFileByPath(matches[0].homePath);
      if (!(file instanceof TFile)) throw new Error("项目主页已变化，请刷新后重试");
      await this.app.workspace.getLeaf("tab").openFile(file);
    } catch (error) { new Notice(String(error)); this.projectScanService.markDirty(); }
  }

  private renderProjectStatusTag(container: HTMLElement, projectStatus: ProjectStatus): HTMLElement {
    const status = getProjectStatusOption(projectStatus);
    const tag = container.createSpan({
      cls: "zd-project-status-tag",
      attr: {
        "data-status": status.value,
        title: status.description,
        "aria-label": `项目状态：${status.label}`,
      },
    });
    tag.createSpan({ cls: "zd-project-status-dot", attr: { "aria-hidden": "true" } });
    tag.createSpan({ cls: "zd-project-status-label", text: status.label });
    return tag;
  }

  private renderProjectProgress(
    container: HTMLElement,
    project: Pick<HomepageProject, "status" | "taskDone" | "taskTotal">,
    options: { compact?: boolean } = {},
  ): void {
    const progress = calculateProjectProgress(project.status, project.taskDone, project.taskTotal);
    const wrap = container.createDiv({
      cls: `zd-project-progress${options.compact ? " is-compact" : ""}${progress.isPaused ? " is-paused" : ""}`,
      attr: {
        "data-status": progress.status,
        "aria-label": progress.isPaused
          ? "项目暂停中，进度未激活"
          : `项目进度 ${progress.percent}%`,
      },
    });

    const track = wrap.createDiv({ cls: "zd-project-progress-track" });
    for (let index = 0; index < PROJECT_PROGRESS_STEPS.length; index++) {
      const step = PROJECT_PROGRESS_STEPS[index];
      const state = progress.isPaused
        ? "inactive"
        : index < progress.nodeIndex || progress.status === "completed"
          ? "done"
          : index === progress.nodeIndex
            ? "current"
            : "todo";
      track.createSpan({
        cls: `zd-project-progress-node is-${state}`,
        attr: {
          title: step.label,
          "aria-label": step.label,
        },
      });
    }

    if (!progress.isPaused) {
      wrap.createSpan({ cls: "zd-project-progress-value", text: `${progress.percent}%` });
    }
  }

  private formatRelativeTime(mtime: number): string {
    const now = Date.now();
    const diffMs = now - mtime;
    const diffMin = Math.floor(diffMs / 60_000);
    const diffHour = Math.floor(diffMs / 3_600_000);
    const diffDay = Math.floor(diffMs / 86_400_000);

    if (diffMin < 1) return "刚刚";
    if (diffMin < 60) return `${diffMin} 分钟前`;
    if (diffHour < 24) return `${diffHour} 小时前`;
    if (diffDay < 7) return `${diffDay} 天前`;

    const d = new Date(mtime);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  private onProjectVaultChange(path: string): void {
    if (path === this.app.vault.configDir || path.startsWith(this.app.vault.configDir + "/")) return;
    if (path.endsWith(".home") || !path.split("/").pop()?.includes(".")) this.tasksDirty = true;
    this.projectScanService.markDirty();
    if (this.projectRefreshTimer !== null) window.clearTimeout(this.projectRefreshTimer);
    this.projectRefreshTimer = window.setTimeout(() => {
      this.projectRefreshTimer = null;
      void this.refreshProjectsAfterVaultChange();
    }, 250);
  }

  private async refreshProjectsAfterVaultChange(): Promise<void> {
    if (this.projectRefreshRunning) {
      this.projectRefreshQueued = true;
      return;
    }
    this.projectRefreshRunning = true;
    try {
      const tasksDirty = this.tasksDirty;
      this.tasksDirty = false;
      await Promise.all([this.loadProjects(), tasksDirty && this.loadTodos()]);
      if (tasksDirty && this.currentPage !== "projects") this.refreshPage?.();
      this.showActivity();
    } finally {
      this.projectRefreshRunning = false;
      if (this.projectRefreshQueued) {
        this.projectRefreshQueued = false;
        void this.refreshProjectsAfterVaultChange();
      }
    }
  }

  // ── 待办 ──────────────────────────────────────────────────

  private async getCurrentTodoTasks(generation = this.renderGeneration, request?: number): Promise<Task[]> {
    const settings = this.dependencies.settingsManager.getSettings();
    const projectPaths = await this.getProjectPaths(settings.homepage.projectCategories);
    let tasks = await this.dependencies.taskSyncService.getAllTasks(projectPaths);

    if (generation === this.renderGeneration && request === this.todoRequest) {
      this.updateTodoTabCountsNew(tasks);
      this.showWeek(tasks);
    }

    if (this.currentTodoTab === "done") {
      tasks = tasks.filter((task) => task.completed);
    } else if (this.currentTodoTab === "today") {
      tasks = this.dependencies.taskSyncService.filterTodayDue(tasks);
    } else if (this.currentTodoTab === "week") {
      tasks = this.dependencies.taskSyncService.filterWeekDue(tasks);
    } else {
      tasks = tasks.filter((task) => !task.completed);
    }

    return this.dependencies.taskSyncService.sortByDue(tasks);
  }

  private async loadTodos(generation = this.renderGeneration): Promise<void> {
    const list = this.containerEl.querySelector('[data-section="todo"] .homepage-todo-list');
    if (!list) return;

    try {
      const request = ++this.todoRequest;
      const allTasks = await this.getCurrentTodoTasks(generation, request);
      if (request !== this.todoRequest) return;
      if (generation !== this.renderGeneration || !list.isConnected) return;

      list.empty();
      if (allTasks.length === 0) {
        list.createDiv({ cls: "homepage-empty-text", text: "没有待办事项" });
        return;
      }

      // 渲染当前筛选条件下的全部任务，列表区域负责滚动
      for (const task of allTasks) {
        this.renderTodoItem(list as HTMLElement, task);
      }
    } catch (e) {
      console.error("[Homepage] 加载待办失败:", e);
      if (generation !== this.renderGeneration || !list.isConnected) return;
      list.empty();
      list.createDiv({ cls: "homepage-empty-text", text: "加载失败" });
    }
  }

  private async showAllTodos(): Promise<void> {
    const anchor = capturePanelAnchor(this.containerEl.ownerDocument.defaultView);
    const activeTab = TODO_TABS.find((tab) => tab.key === this.currentTodoTab);
    if (await this.openHomepagePopout({
      title: "全部待办",
      icon: "square-check-big",
      anchor,
      size: { width: 500, height: 610 },
      className: "zendian-homepage",
      render: async (container, api) => {
        const panel = container.createDiv({ cls: "hp-all-panel hp-all-todo-panel" });
        const header = panel.createDiv({ cls: "hp-detail-header" });
        const icon = header.createDiv({ cls: "hp-detail-icon" });
        icon.innerHTML = SVG_ICON.checkSquare;
        const info = header.createDiv({ cls: "hp-detail-header-info" });
        info.createEl("h2", { cls: "hp-detail-title", text: "全部待办" });
        const meta = info.createDiv({ cls: "hp-detail-meta-text", text: `当前筛选：${activeTab?.label || "全部"}` });
        const closeButton = header.createEl("button", {
          cls: "hp-detail-close",
          text: "×",
          attr: { type: "button", title: "关闭", "aria-label": "关闭全部待办" },
        });
        closeButton.addEventListener("click", api.close);
        const body = panel.createDiv({ cls: "hp-all-body hp-all-todo-body homepage-todo-list" });
        const renderTasks = async (): Promise<void> => {
          body.empty();
          body.createDiv({ cls: "homepage-empty-text", text: "加载中..." });
          try {
            const tasks = await this.getCurrentTodoTasks();
            if (!container.isConnected) return;
            body.empty();
            meta.textContent = `当前筛选：${activeTab?.label || "全部"} · ${tasks.length} 条`;
            if (tasks.length === 0) {
              body.createDiv({ cls: "homepage-empty-text", text: "没有待办事项" });
              return;
            }
            for (const task of tasks) this.renderTodoItem(body, task, renderTasks);
          } catch (error) {
            console.error("[Homepage] 加载全部待办失败:", error);
            body.empty();
            body.createDiv({ cls: "homepage-empty-text", text: "加载失败" });
          }
        };
        await renderTasks();
      },
    })) return;

    const overlay = this.app.workspace.containerEl.createDiv({ cls: "hp-detail-overlay zendian-homepage" });
    const panel = overlay.createDiv({ cls: "hp-all-panel hp-all-todo-panel" });
    bindPanelAnchor(panel, anchor);

    const header = panel.createDiv({ cls: "hp-detail-header" });
    const icon = header.createDiv({ cls: "hp-detail-icon" });
    icon.innerHTML = SVG_ICON.checkSquare;
    const info = header.createDiv({ cls: "hp-detail-header-info" });
    info.createEl("h2", { cls: "hp-detail-title", text: "全部待办" });
    const meta = info.createDiv({ cls: "hp-detail-meta-text", text: `当前筛选：${activeTab?.label || "全部"}` });
    const closeButton = header.createEl("button", {
      cls: "hp-detail-close",
      text: "×",
      attr: { type: "button", title: "关闭", "aria-label": "关闭全部待办" },
    });
    closeButton.addEventListener("click", () => overlay.remove());
    overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.remove(); });

    const body = panel.createDiv({ cls: "hp-all-body hp-all-todo-body homepage-todo-list" });
    const renderTasks = async () => {
      body.empty();
      body.createDiv({ cls: "homepage-empty-text", text: "加载中..." });
      try {
        const tasks = await this.getCurrentTodoTasks();
        if (!overlay.isConnected) return;
        body.empty();
        meta.textContent = `当前筛选：${activeTab?.label || "全部"} · ${tasks.length} 条`;
        if (tasks.length === 0) {
          body.createDiv({ cls: "homepage-empty-text", text: "没有待办事项" });
          return;
        }
        for (const task of tasks) {
          this.renderTodoItem(body, task, renderTasks);
        }
      } catch (error) {
        console.error("[Homepage] 加载全部待办失败:", error);
        body.empty();
        body.createDiv({ cls: "homepage-empty-text", text: "加载失败" });
      }
    };

    await renderTasks();
    setTimeout(() => closeButton.focus(), 50);
  }

  private async openTaskCreateModal(): Promise<void> {
    if (!this.allProjects.length) {
      new Notice("暂无可添加任务的项目");
      return;
    }

    if (await this.openTaskCreateWindow()) return;
    const projects = [...this.allProjects];
    const projectSnapshot = new Map(projects.map(project => [project.folderPath, project]));
    new HomepageTaskCreateModal(this.app, projects, async (projectPath, text, due, dueTime, priority, startDate) => {
      const project = projectSnapshot.get(projectPath);
      const success = await this.dependencies.taskSyncService.addTask(projectPath, text, {
        created: formatDate(new Date()),
        startDate: startDate || undefined,
        due: due || undefined,
        dueTime: dueTime || undefined,
        priority,
        expectedProjectId: project && project.id !== project.folderPath ? project.id : null,
      });
      if (!success) {
        new Notice("添加失败，请检查项目主页文件");
        return false;
      }
      new Notice("待办已添加");
      await Promise.all([this.loadTodos(), this.loadDailyReviewStats(), this.loadProjects()]);
      return true;
    }).open();
  }

  private async openTaskCreateWindow(): Promise<boolean> {
    if (!this.shouldOpenPanelsInNewWindow()) return false;
    const sourceWindow = activeWindow;
    const anchor = capturePanelAnchor(activeWindow);
    let createdLeaf: WorkspaceLeaf | null = null;
    try {
      const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_HOMEPAGE_TASK_CREATE)[0];
      if (existing) {
        await this.app.workspace.revealLeaf(existing);
        return true;
      }
      const leaf = createdLeaf = this.app.workspace.getLeaf("window");
      await leaf.setViewState({ type: VIEW_TYPE_HOMEPAGE_TASK_CREATE, active: true });
      try { placePanelWindow(leaf.view.containerEl.ownerDocument.defaultView, { width: 500, height: 520 }, anchor, undefined, sourceWindow); }
      catch (error) { console.warn("[Homepage] Could not position task window.", error); }
      void this.app.workspace.revealLeaf(leaf);
      return true;
    } catch (error) {
      if (createdLeaf) { try { await createdLeaf.detach(); } catch (cleanupError) { console.warn("[Homepage] Failed to close popout.", cleanupError); } }
      console.warn("[Homepage] Failed to open task create popout, falling back to modal.", error);
      return false;
    }
  }

  /**
   * 渲染单个待办项（新版 - 支持原地勾选）
   */
  private renderTodoItem(parent: HTMLElement, task: Task, onChanged?: () => void): void {
    const item = parent.createDiv({ cls: "homepage-todo-item" });

    // 设置 data 属性用于标识
    item.setAttribute("data-task-project", task.projectPath);
    item.setAttribute("data-task-line", String(task.line));

    const left = item.createDiv({ cls: "homepage-todo-item-left" });

    // 复选框（可点击）
    const checkbox = left.createDiv({
      cls: `homepage-todo-checkbox${task.completed ? " homepage-todo-checkbox--done" : ""}`,
    });
    if (task.completed) {
      checkbox.createDiv({ cls: "homepage-todo-checkmark", text: "✓" });
    }

    // 绑定点击事件 → 原地勾选
    checkbox.addEventListener("click", async (e) => {
      e.stopPropagation();
      await this.toggleTask(task, checkbox, onChanged);
    });

    // 任务文本（点击打开项目主页）
    const textSpan = left.createDiv({
      cls: `homepage-todo-text${task.completed ? " homepage-todo-text--done" : ""}`,
    });
    textSpan.addClass("markdown-preview-view", "markdown-rendered", "zc-inline-markdown");
    void MarkdownRenderer.render(this.app, task.text, textSpan, task.projectPath, this);
    textSpan.style.cursor = "pointer";
    textSpan.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.openProjectInNewTab(task.projectPath, task.projectId ?? null);
    });
    left.createDiv({ cls: "homepage-todo-meta", text: task.projectPath });

    // 右侧：优先级 + 截止日期
    const right = item.createDiv({ cls: "homepage-todo-item-right" });

    // 优先级标签
    if (task.priority) {
      renderTaskPriorityLabel(right, task.priority);
    }

    if (task.startDate) right.createSpan({ cls: "homepage-todo-date", text: task.startDate + " 起" });
    if (task.due) {
      const dueLabel = task.dueTime
        ? `${this.formatDueDate(task.due)} ${task.dueTime}`
        : this.formatDueDate(task.due);
      const dateSpan = right.createSpan({ cls: "homepage-todo-date", text: dueLabel });

      // 逾期标红
      const today = formatDate(new Date());
      if (task.due < today) {
        dateSpan.style.color = "var(--text-error)";
        dateSpan.style.fontWeight = "600";
      }
    }
  }

  /**
   * 切换任务完成状态（原地勾选）
   */
  private async toggleTask(task: Task, checkboxEl: HTMLElement, onChanged?: () => void): Promise<void> {
    // A single row must have at most one in-flight mutation. The service also
    // checks the expected raw line/project identity, but allowing a second
    // optimistic click here causes confusing double rollback when the first
    // request wins and the stale second request is rejected.
    if (checkboxEl.dataset.zendianUpdating === "true") return;
    checkboxEl.dataset.zendianUpdating = "true";
    checkboxEl.setAttribute("aria-busy", "true");
    checkboxEl.setAttribute("aria-disabled", "true");
    // 1. 乐观更新 UI（立即反馈）
    const wasCompleted = task.completed;
    checkboxEl.classList.toggle("homepage-todo-checkbox--done");

    if (!wasCompleted) {
      // 添加 ✓ 符号
      checkboxEl.createDiv({ cls: "homepage-todo-checkmark", text: "✓" });
    } else {
      // 移除 ✓ 符号
      const checkmark = checkboxEl.querySelector(".homepage-todo-checkmark");
      if (checkmark) checkmark.remove();
    }

    // 更新任务文本样式
    const item = checkboxEl.closest(".homepage-todo-item");
    if (item) {
      const textEl = item.querySelector(".homepage-todo-text");
      if (textEl) {
        if (!wasCompleted) {
          textEl.addClass("homepage-todo-text--done");
        } else {
          textEl.removeClass("homepage-todo-text--done");
        }
      }
    }

    // 2. 更新项目主页中的结构化任务
    try {
      const success = await this.dependencies.taskSyncService.toggleTask(task.projectPath, task.line, task.raw, wasCompleted, task.projectId);

      if (!success) {
        throw new Error("任务切换失败");
      }

      // 3. 记录活动日志
      // 3. 延迟重新加载列表（更新计数和排序）
      setTimeout(() => {
        void (async () => {
          try {
            await this.loadTodos();
            onChanged?.();
          } catch (error) {
            console.error("[Homepage] 任务状态已保存，但首页刷新失败", error);
            new Notice("任务状态已保存，但首页刷新失败，请重新打开主页；无需重复点击");
          }
        })();
      }, 300);

    } catch (e) {
      console.error("[Homepage] 切换任务失败:", e);

      // 回滚 UI
      checkboxEl.classList.toggle("homepage-todo-checkbox--done");

      if (wasCompleted) {
        checkboxEl.createDiv({ cls: "homepage-todo-checkmark", text: "✓" });
      } else {
        const checkmark = checkboxEl.querySelector(".homepage-todo-checkmark");
        if (checkmark) checkmark.remove();
      }

      if (item) {
        const textEl = item.querySelector(".homepage-todo-text");
        if (textEl) {
          if (wasCompleted) {
            textEl.addClass("homepage-todo-text--done");
          } else {
            textEl.removeClass("homepage-todo-text--done");
          }
        }
      }

      // 显示错误提示
      new Notice("任务状态更新失败");
    } finally {
      if (checkboxEl.isConnected) {
        delete checkboxEl.dataset.zendianUpdating;
        checkboxEl.removeAttribute("aria-busy");
        checkboxEl.removeAttribute("aria-disabled");
      }
    }
  }

  /**
   * 获取项目路径列表
   */
  private async getProjectPaths(categories: ProjectCategory[]): Promise<string[]> {
    const projects = await this.projectScanService.getProjects(categories, this.dependencies.settingsManager.getSettings().homepage.projectArchiveFolder);
    return projects.map(project => project.folderPath);
  }

  /**
   * 更新待办 Tab 计数（新版 - 使用 Task 类型）
   */
  private updateTodoTabCountsNew(tasks: Task[]): void {
    const allCount = tasks.filter((t) => !t.completed).length;
    const todayCount = this.dependencies.taskSyncService.filterTodayDue(tasks).length;
    const weekCount = this.dependencies.taskSyncService.filterWeekDue(tasks).length;
    const doneCount = tasks.filter((t) => t.completed).length;

    const counts: Record<string, number> = {
      all: allCount,
      today: todayCount,
      week: weekCount,
      done: doneCount,
    };

    const tabs = this.containerEl.querySelectorAll(".homepage-todo-tab");
    tabs.forEach((tab) => {
      const key = tab.getAttribute("data-tab");
      if (key && key in counts) {
        const countEl = tab.querySelector(".homepage-todo-tab-count");
        if (countEl) countEl.textContent = String(counts[key]);
      }
    });
  }

  /**
   * 格式化截止日期
   */
  private formatDueDate(due: string): string {
    const now = new Date();
    const tomorrowDate = new Date(now);
    tomorrowDate.setDate(now.getDate() + 1);
    const today = formatDate(now);
    const tomorrow = formatDate(tomorrowDate);

    if (due === today) return "今天";
    if (due === tomorrow) return "明天";
    if (due < today) return `逾期 ${due.slice(5)}`;

    return due.slice(5); // MM-DD
  }

  // ── 便签 ──────────────────────────────────────────────────

  private getInspirationNotesFolder(): string {
    return this.dependencies.settingsManager.getSettings().homepage.inspirationNotesFolder.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  }

  private getStickyNotes(): HomepageQuickNote[] {
    const folder = this.getInspirationNotesFolder();
    if (!folder) return this.dataService.getQuickNotes();
    const prefix = `${folder}/`;
    return this.app.vault.getMarkdownFiles()
      .filter((file) => file.path.startsWith(prefix))
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
      .map((file) => ({ id: file.path, label: file.basename, path: file.path, color: "default" }));
  }

  private async hydrateStickyNote(note: HomepageQuickNote): Promise<void> {
    if (note.content !== undefined) return;
    const file = this.app.vault.getAbstractFileByPath(note.path);
    if (file instanceof TFile) note.content = await this.app.vault.cachedRead(file);
  }

  private async loadStickyNotes(generation = this.renderGeneration): Promise<void> {
    const notes = this.getStickyNotes();
    const container = this.containerEl.querySelector('[data-section="sticky-notes"] .homepage-sticky-grid');
    if (!container) return;

    container.empty();
    const previousButton = this.containerEl.querySelector('[data-section="sticky-notes"] [data-sticky-previous]') as HTMLButtonElement | null;
    const nextButton = this.containerEl.querySelector('[data-section="sticky-notes"] [data-sticky-next]') as HTMLButtonElement | null;
    const counter = this.containerEl.querySelector('[data-section="sticky-notes"] [data-sticky-counter]');

    if (notes.length === 0) {
      const empty = container.createDiv({ cls: "homepage-sticky-empty" });
      empty.createDiv({ cls: "homepage-empty-text", text: "暂无灵感速记" });
      empty.createDiv({ cls: "homepage-empty-hint", text: "点击右上角「+」记录第一条灵感" });
      if (counter) counter.textContent = "0 / 0";
      if (previousButton) previousButton.disabled = true;
      if (nextButton) nextButton.disabled = true;
      return;
    }

    this.currentStickyIndex = Math.min(Math.max(this.currentStickyIndex, 0), notes.length - 1);
    await this.hydrateStickyNote(notes[this.currentStickyIndex]);
    if (generation !== this.renderGeneration || !container.isConnected) return;
    this.renderStickyNote(container as HTMLElement, notes[this.currentStickyIndex]);
    if (counter) counter.textContent = `${this.currentStickyIndex + 1} / ${notes.length}`;
    const navigationDisabled = notes.length <= 1;
    if (previousButton) previousButton.disabled = navigationDisabled;
    if (nextButton) nextButton.disabled = navigationDisabled;
  }

  private cycleStickyNote(direction: -1 | 1): void {
    const notes = this.getStickyNotes();
    if (notes.length <= 1) return;
    this.currentStickyIndex = (this.currentStickyIndex + direction + notes.length) % notes.length;
    void this.loadStickyNotes();
  }

  private renderStickyNote(
    parent: HTMLElement,
    note: HomepageQuickNote,
    onChanged?: () => void,
  ): void {
    const noteEl = parent.createDiv({
      cls: "homepage-sticky-note homepage-sticky-note--plain",
    });

    noteEl.createDiv({ cls: "homepage-sticky-label", text: note.label || "无标题" });
    const noteText = noteEl.createDiv({
      cls: `homepage-sticky-text zc-inline-markdown markdown-preview-view markdown-rendered${note.content ? "" : " is-placeholder"}`,
    });
    if (note.content) {
      void MarkdownRenderer.render(this.app, note.content, noteText, note.path || "", this);
    } else {
      noteText.textContent = "双击添加速记内容…";
    }

    let clickTimer: number | null = null;
    noteEl.addEventListener("dblclick", (event) => {
      if ((event.target as HTMLElement).closest(".homepage-sticky-delete")) return;
      if (clickTimer !== null) window.clearTimeout(clickTimer);
      if (note.path) void this.openFile(note.path);
    });

    noteEl.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest(".homepage-sticky-delete")) return;
      if (clickTimer !== null) window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => {
        clickTimer = null;
        this.beginStickyInlineEdit(note, noteEl, onChanged);
      }, 220);
    });

    const deleteButton = noteEl.createEl("button", {
      cls: "homepage-sticky-delete",
      text: "×",
      attr: { type: "button", title: "删除便签", "aria-label": `删除便签 ${note.label || "无标题"}` },
    });
    deleteButton.addEventListener("click", async (event) => {
      event.stopPropagation();
      const folder = this.getInspirationNotesFolder();
      if (folder) {
        if (!await confirmAction(this.app, {
          title: "删除灵感速记",
          message: `将笔记“${note.label || note.path}”移入 Obsidian 回收站？`,
          confirmText: "移入回收站",
        })) return;
        const file = this.app.vault.getAbstractFileByPath(note.path);
        if (file instanceof TFile) await this.app.vault.trash(file, false);
      } else {
        await this.dataService.deleteQuickNote(note.id);
      }
      void this.loadStickyNotes();
      onChanged?.();
    });
  }

  private beginStickyInlineEdit(note: HomepageQuickNote, noteEl: HTMLElement, onChanged?: () => void): void {
    if (noteEl.querySelector(".homepage-sticky-editor")) return;
    const textEl = noteEl.querySelector(".homepage-sticky-text") as HTMLElement | null;
    if (!textEl) return;
    const editor = document.createElement("textarea");
    editor.className = "homepage-sticky-editor";
    editor.value = note.content || "";
    editor.placeholder = "记录此刻的想法…";
    textEl.replaceWith(editor);
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);

    let finished = false;
    const finish = async (save: boolean): Promise<void> => {
      if (finished) return;
      finished = true;
      if (save && editor.value !== (note.content || "")) {
        note.content = editor.value;
        const file = this.app.vault.getAbstractFileByPath(note.path);
        if (file instanceof TFile) await this.app.vault.modify(file, editor.value);
        else await this.app.vault.create(note.path, editor.value);
        onChanged?.();
      }
      const replacement = noteEl.createDiv({
        cls: `homepage-sticky-text zc-inline-markdown markdown-preview-view markdown-rendered${note.content ? "" : " is-placeholder"}`,
      });
      if (note.content) {
        void MarkdownRenderer.render(this.app, note.content, replacement, note.path || "", this);
      } else {
        replacement.textContent = "双击添加速记内容…";
      }
      editor.replaceWith(replacement);
    };
    editor.addEventListener("blur", () => { void finish(true); });
    editor.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); void finish(false); }
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void finish(true); }
    });
  }

  private async showAllStickyNotes(): Promise<void> {
    const anchor = capturePanelAnchor(this.containerEl.ownerDocument.defaultView);
    if (await this.openHomepagePopout({
      title: "全部灵感速记",
      icon: "sticky-note",
      anchor,
      size: { width: 540, height: 630 },
      className: "zendian-homepage",
      render: (container, api) => {
        const panel = container.createDiv({ cls: "hp-all-panel hp-all-sticky-panel" });
        const header = panel.createDiv({ cls: "hp-detail-header" });
        const icon = header.createDiv({ cls: "hp-detail-icon" });
        icon.innerHTML = SVG_ICON.stickyNote;
        const info = header.createDiv({ cls: "hp-detail-header-info" });
        info.createEl("h2", { cls: "hp-detail-title", text: "全部灵感速记" });
        const meta = info.createDiv({ cls: "hp-detail-meta-text" });
        const closeButton = header.createEl("button", {
          cls: "hp-detail-close",
          text: "×",
          attr: { type: "button", title: "关闭", "aria-label": "关闭全部便签" },
        });
        closeButton.addEventListener("click", api.close);
        const body = panel.createDiv({ cls: "hp-all-body hp-all-sticky-body homepage-sticky-grid" });
        const renderNotes = async (): Promise<void> => {
          const notes = this.getStickyNotes();
          body.empty();
          meta.textContent = `${notes.length} 条速记`;
          if (notes.length === 0) {
            body.createDiv({ cls: "homepage-empty-text", text: "暂无灵感速记" });
            return;
          }
          for (const note of notes) {
            await this.hydrateStickyNote(note);
            this.renderStickyNote(body, note, () => { void renderNotes(); });
          }
        };
        void renderNotes();
      },
    })) return;

    const overlay = this.app.workspace.containerEl.createDiv({ cls: "hp-detail-overlay zendian-homepage" });
    const panel = overlay.createDiv({ cls: "hp-all-panel hp-all-sticky-panel" });
    bindPanelAnchor(panel, anchor);
    const header = panel.createDiv({ cls: "hp-detail-header" });
    const icon = header.createDiv({ cls: "hp-detail-icon" });
    icon.innerHTML = SVG_ICON.stickyNote;
    const info = header.createDiv({ cls: "hp-detail-header-info" });
    info.createEl("h2", { cls: "hp-detail-title", text: "全部灵感速记" });
    const meta = info.createDiv({ cls: "hp-detail-meta-text" });
    const closeButton = header.createEl("button", {
      cls: "hp-detail-close",
      text: "×",
      attr: { type: "button", title: "关闭", "aria-label": "关闭全部便签" },
    });
    closeButton.addEventListener("click", () => overlay.remove());
    overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.remove(); });

    const body = panel.createDiv({ cls: "hp-all-body hp-all-sticky-body homepage-sticky-grid" });
    const renderNotes = async () => {
      const notes = this.getStickyNotes();
      body.empty();
      meta.textContent = `${notes.length} 条速记`;
      if (notes.length === 0) {
        body.createDiv({ cls: "homepage-empty-text", text: "暂无灵感速记" });
        return;
      }
      for (const note of notes) {
        await this.hydrateStickyNote(note);
        this.renderStickyNote(body, note, () => { void renderNotes(); });
      }
    };

    void renderNotes();
    setTimeout(() => closeButton.focus(), 50);
  }

  private async saveQuickNote(data: Omit<HomepageQuickNote, "id">, existing?: HomepageQuickNote): Promise<void> {
      const existingFile = this.app.vault.getAbstractFileByPath(data.path);
      if (existingFile instanceof TFolder) {
        throw new Error("目标位置存在同名文件夹");
      }
      let content = data.content || "";
      if (existingFile instanceof TFile) {
        content = await this.app.vault.read(existingFile);
      } else {
        await this.app.vault.create(data.path, content);
      }
      const fixedFolder = this.getInspirationNotesFolder();
      if (existing && !fixedFolder) {
        await this.dataService.updateQuickNote(existing.id, { ...data, content });
      } else if (!existing && !fixedFolder) {
        await this.dataService.addQuickNote(data.label, data.path, data.color, content);
        this.currentStickyIndex = Math.max(0, this.dataService.getQuickNotes().length - 1);
      }
      if (fixedFolder) this.currentStickyIndex = 0;
      void this.loadStickyNotes();
  }

  private async openQuickNoteModal(existing?: HomepageQuickNote): Promise<void> {
    const fixedFolder = this.getInspirationNotesFolder();
    const opened = await this.openHomepagePopout({
      title: existing ? "编辑灵感速记" : "新建灵感速记",
      icon: "sticky-note",
      size: { width: 500, height: 480 },
      render: (container, api) => {
        const form = renderQuickNoteForm(
          this.app,
          container,
          (data) => this.saveQuickNote(data, existing),
          existing,
          fixedFolder,
          api.close,
        );
        return () => form.destroy();
      },
    });
    if (opened) return;
    new QuickNoteModal(this.app, (data) => this.saveQuickNote(data, existing), existing, fixedFolder).open();
  }

  // ── 每日回顾统计 ──────────────────────────────────────────

  private async loadDailyReviewStats(generation = this.renderGeneration): Promise<void> {
    // 获取今日真实活动与去重明细
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const todayActivity = this.activityLogService.getTodayActivity();
    const todayRange = this.activityLogService.getRangeStats(todayKey, todayKey);
    const activityError = this.activityLogService.hasStorageError();
    const monthlyStats = this.activityLogService.getMonthlyStats();

    // 待办统计（失败时绝不误报“全部完成”）
    let taskTotal = 0;
    let taskDone = 0;
    let taskLoadFailed = false;
    let todayCompleted = todayActivity.taskCompleted;
    try {
      const settings = this.dependencies.settingsManager.getSettings();
      const projectPaths = await this.getProjectPaths(settings.homepage.projectCategories);
      const tasks = await this.dependencies.taskSyncService.getAllTasks(projectPaths);
      if (generation !== this.renderGeneration) return;
      taskTotal = tasks.length;
      taskDone = tasks.filter((task) => task.completed).length;
      const today = now.toDateString();
      todayCompleted = tasks.filter(task => task.completed && task.completedAt && new Date(task.completedAt).toDateString() === today).length;
    } catch {
      taskLoadFailed = true;
      taskDone = todayActivity.taskCompleted;
    }

    const remaining = Math.max(0, taskTotal - taskDone);
    if (generation !== this.renderGeneration) return;

    const uniqueEdited = todayRange.entries.length > 0
      ? new Set(todayRange.entries.filter((e) => e.type === "note_edited").map((e) => e.path)).size
      : todayActivity.edited;
    const uniqueCreated = todayRange.entries.length > 0
      ? todayRange.createdFiles
      : todayActivity.created;

    // 更新检查列表数值
    const updates: Record<string, string> = {
      notes: activityError ? "活动日志读取异常" : `记录了 ${uniqueCreated} 篇笔记`,
      tasks: taskLoadFailed ? `任务读取失败（日志显示完成 ${todayCompleted} 项）` : `完成了 ${todayCompleted} 项待办`,
      reading: activityError ? "活动日志读取异常" : `编辑了 ${uniqueEdited} 篇文件`,
      remaining: taskLoadFailed
        ? "待办读取失败，请刷新重试"
        : remaining > 0
          ? `剩余 ${remaining} 项待办`
          : `太棒了，待办全部完成！`,
    };

    for (const [key, value] of Object.entries(updates)) {
      const el = this.containerEl.querySelector(`[data-review-value="${key}"]`);
      if (el) el.textContent = value;
    }

    // 根据数据更新状态图标
    const statusMap: Record<string, boolean> = {
      notes: !activityError && uniqueCreated > 0,
      tasks: !taskLoadFailed && todayCompleted > 0,
      reading: !activityError && uniqueEdited > 0,
      remaining: !taskLoadFailed && remaining === 0,
    };

    for (const [key, hasData] of Object.entries(statusMap)) {
      const row = this.containerEl.querySelector(`[data-review="${key}"]`);
      if (!row) continue;
      const statusEl = row.querySelector(".homepage-review-item-status") as HTMLElement | null;
      if (!statusEl) continue;
      if (hasData) {
        statusEl.innerHTML = SVG_ICON.checkCircle;
        statusEl.addClass("is-done");
        statusEl.removeClass("is-empty");
      } else {
        statusEl.innerHTML = SVG_ICON.circle;
        statusEl.addClass("is-empty");
        statusEl.removeClass("is-done");
      }
    }

    // ── 今日元气值 ──
    // 基于当日真实活动综合打分 (0-100)
    let energyScore = 0;
    energyScore += Math.min(todayActivity.created * 20, 40);        // 创建笔记：每条 20 分，上限 40
    energyScore += Math.min(todayCompleted * 10, 30);                     // 完成待办：每项 10 分，上限 30
    energyScore += Math.min(todayActivity.edited * 2, 20);          // 编辑文件：每次 2 分，上限 20
    energyScore += Math.min(monthlyStats.consecutiveDays * 2, 10);  // 连续活跃：每天 2 分，上限 10
    energyScore = Math.min(energyScore, 100);

    // 更新环形进度
    const ringValueEl = this.containerEl.querySelector(".homepage-review-ring-value");
    if (ringValueEl) ringValueEl.textContent = `${energyScore}`;

    const ringFill = this.containerEl.querySelector(".homepage-review-ring-fill") as SVGCircleElement | null;
    if (ringFill) {
      const circumference = 2 * Math.PI * 45; // r=45
      ringFill.setAttribute("stroke-dasharray", `${circumference}`);
      ringFill.setAttribute("stroke-dashoffset", `${circumference * (1 - energyScore / 100)}`);
    }
  }

  // ══════════════════════════════════════════════════════════
  // 动画
  // ══════════════════════════════════════════════════════════

  private initAnimations(): void {
    this.animationObserver?.disconnect();
    const sections = this.containerEl.querySelectorAll(".homepage-card");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.addClass("homepage-animate-in");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    this.animationObserver = observer;

    sections.forEach((section, i) => {
      (section as HTMLElement).style.animationDelay = `${i * 0.08}s`;
      observer.observe(section);
    });

    this.animateStatNumbers();
  }

  private animateStatNumbers(): void {
    const statValues = this.containerEl.querySelectorAll(".homepage-metric-value");

    statValues.forEach((el) => {
      const text = el.textContent || "0";
      const match = text.match(/(\d+)/);
      if (!match) return;
      const target = parseInt(match[1], 10);
      if (isNaN(target) || target === 0) return;

      const suffix = text.replace(match[1], "");
      let current = 0;
      const duration = 800;
      const steps = 25;
      const increment = target / steps;
      const stepTime = duration / steps;

      const timer = setInterval(() => {
        current += increment;
        if (current >= target) {
          current = target;
          clearInterval(timer);
        }
        el.textContent = `${Math.round(current)}${suffix}`;
      }, stepTime);
    });
  }

  // ══════════════════════════════════════════════════════════
  // 工具方法
  // ══════════════════════════════════════════════════════════

  private async openFile(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) {
      const leaf = this.app.workspace.getLeaf(false);
      await leaf.openFile(file);
    }
  }

  private formatTimestamp(ts: number): string {
    const now = new Date();
    const diffMs = now.getTime() - ts;
    const diffDays = Math.floor(diffMs / 86_400_000);

    if (diffDays === 0) {
      const d = new Date(ts);
      return `今天 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }
    if (diffDays === 1) return "昨天";
    if (diffDays < 7) return `${diffDays} 天前`;

    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  // ── 实时时钟 ──────────────────────────────────────────────

  private startClock(): void {
    this.updateClock();
    this.clockTimer = window.setInterval(() => this.updateClock(), 60_000);
  }

  private stopClock(): void {
    if (this.clockTimer !== null) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
  }

  private updateClock(): void {
    const now = new Date();
    const settings = this.dependencies.settingsManager.getSettings();
    const userName = settings?.homepage?.userName;

    // 问候语
    let greeting = "你好";
    if (userName) greeting += `，${userName}`;
    const greetingTextEl = this.containerEl.querySelector(".homepage-header-greeting-text");
    if (greetingTextEl) greetingTextEl.textContent = greeting;

    // 日期
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    const dateStr = `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekdays[now.getDay()]}`;
    const dateEl = this.containerEl.querySelector(".homepage-header-date");
    if (dateEl) dateEl.textContent = dateStr;
  }

  private renderReviewPage(host: HTMLElement): void {
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let cursor = new Date();
    cursor.setHours(12, 0, 0, 0);

    const renderReview = async () => {
      host.empty();
      const dateKey = fmt(cursor);
      const todayKey = fmt(new Date());
      const dateLabel = dateKey === todayKey ? `${dateKey}（今天）` : dateKey;
      const settings = this.dependencies.settingsManager.getSettings();
      let tasks: import("../services/TaskSyncService").Task[] = [];
      let taskLoadError: string | undefined;
      let projectRefs: ProjectRef[] = [];
      try {
        const projectPaths = await this.getProjectPaths(settings.homepage.projectCategories);
        projectRefs = projectPaths.map((folderPath) => {
          const matched = this.allProjects.find((p) => p.folderPath === folderPath);
          return {
            projectId: matched && matched.id !== matched.folderPath ? matched.id : null,
            name: matched?.name || folderPath.split("/").pop() || folderPath,
            folderPath,
          };
        });
        tasks = await this.dependencies.taskSyncService.getAllTasks(projectPaths);
      } catch (error) {
        taskLoadError = `任务数据读取失败：${error instanceof Error ? error.message : String(error)}`;
      }
      if (!host.isConnected) return;

      const resume = this.dependencies.reading.current();
      const model = buildDailyReviewModel({
        dateKey,
        dateLabel,
        range: this.activityLogService.getRangeStats(dateKey, dateKey),
        projects: projectRefs,
        tasks,
        taskLoadError,
        storageError: this.activityLogService.getStorageError(),
        resume: resume
          ? {
              title: resume.heading ? `${resume.title} · ${resume.heading}` : resume.title,
              path: resume.path,
              onResume: () => {
                resume.onResume();
              },
            }
          : undefined,
        onOpenPath: (path) => {
          this.app.workspace.openLinkText(path, "");
        },
        onOpenProject: (project) => {
          void this.openProjectInNewTab(project.folderPath, project.projectId ?? null);
        },
        onPrevDay: () => {
          cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1, 12);
          void renderReview();
        },
        onNextDay: () => {
          cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 12);
          void renderReview();
        },
        onToday: () => {
          cursor = new Date();
          cursor.setHours(12, 0, 0, 0);
          void renderReview();
        },
        onRetry: () => void renderReview(),
      });
      renderDailyReviewPanel(host, model);
    };

    this.refreshPage = renderReview;
    void renderReview();
  }

  private renderStatsPage(host: HTMLElement): void {
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let rangeKey: "7d" | "30d" | "month" | "custom" = "7d";
    let customStart = fmt(new Date(Date.now() - 6 * 86400000));
    let customEnd = fmt(new Date());
    let offset = 0;
    const expanded = new Set<string>();

    const computeWindow = () => {
      if (rangeKey === "custom") {
        const start = customStart <= customEnd ? customStart : customEnd;
        const end = customStart <= customEnd ? customEnd : customStart;
        return { start, end, label: `${start} 至 ${end}` };
      }
      const now = new Date();
      if (rangeKey === "month") {
        const start = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
        const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0, 12);
        return { start: fmt(start), end: fmt(end), label: `${start.getFullYear()} 年 ${start.getMonth() + 1} 月` };
      }
      const span = rangeKey === "7d" ? 7 : 30;
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset * span, 12);
      const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (span - 1), 12);
      return { start: fmt(start), end: fmt(end), label: `${fmt(start)} 至 ${fmt(end)}` };
    };

    const renderStats = async () => {
      host.empty();
      const win = computeWindow();
      const settings = this.dependencies.settingsManager.getSettings();
      let tasks: import("../services/TaskSyncService").Task[] = [];
      let projectRefs: ProjectRef[] = [];
      let errorMsg: string | null = this.activityLogService.getStorageError();
      try {
        const projectPaths = await this.getProjectPaths(settings.homepage.projectCategories);
        projectRefs = projectPaths.map((folderPath) => {
          const matched = this.allProjects.find((p) => p.folderPath === folderPath);
          return {
            projectId: matched && matched.id !== matched.folderPath ? matched.id : null,
            name: matched?.name || folderPath.split("/").pop() || folderPath,
            folderPath,
          };
        });
        tasks = await this.dependencies.taskSyncService.getAllTasks(projectPaths);
      } catch (error) {
        errorMsg = errorMsg || `任务读取失败：${error instanceof Error ? error.message : String(error)}`;
      }
      if (!host.isConnected) return;

      const model = buildStatsPanelModel({
        rangeLabel: win.label,
        ranges: [
          { key: "7d", label: "近 7 天", active: rangeKey === "7d", onSelect: () => { rangeKey = "7d"; offset = 0; void renderStats(); } },
          { key: "30d", label: "近 30 天", active: rangeKey === "30d", onSelect: () => { rangeKey = "30d"; offset = 0; void renderStats(); } },
          { key: "month", label: "按月", active: rangeKey === "month", onSelect: () => { rangeKey = "month"; offset = 0; void renderStats(); } },
          { key: "custom", label: "自定义", active: rangeKey === "custom", onSelect: () => { rangeKey = "custom"; offset = 0; void renderStats(); } },
        ],
        range: this.activityLogService.getRangeStats(win.start, win.end),
        projects: projectRefs,
        tasks,
        expandedProjectKeys: expanded,
        focusSecondsByProject: this.activityLogService.getProjectFocusSecondsInRange(win.start, win.end),
        storageError: errorMsg,
        onToggleExpand: (key) => {
          if (expanded.has(key)) expanded.delete(key);
          else expanded.add(key);
          void renderStats();
        },
        onOpenProject: (project) => {
          void this.openProjectInNewTab(project.folderPath, project.projectId ?? null);
        },
        onOpenPath: (path) => {
          this.app.workspace.openLinkText(path, "");
        },
        onPrevRange: () => { offset--; void renderStats(); },
        onNextRange: () => { if (offset < 0) offset++; void renderStats(); },
        onRetry: () => void renderStats(),
      });
      renderStatsPanel(host, model);
      if (rangeKey === "custom") {
        const rangeRow = host.createDiv({ cls: "zc-timeline-filters" });
        const startInput = rangeRow.createEl("input", { attr: { type: "date", "aria-label": "开始日期" } });
        startInput.value = customStart;
        const endInput = rangeRow.createEl("input", { attr: { type: "date", "aria-label": "结束日期" } });
        endInput.value = customEnd;
        const applyBtn = rangeRow.createEl("button", { text: "应用范围", attr: { type: "button" } });
        applyBtn.addEventListener("click", () => {
          if (startInput.value && endInput.value) {
            customStart = startInput.value;
            customEnd = endInput.value;
            void renderStats();
          }
        });
      }
      const footer = host.createDiv({ cls: "zendian-popout-form-actions" });
      const loggingEnabled = this.activityLogService.isDetailLoggingEnabled();
      const toggleBtn = footer.createEl("button", {
        text: loggingEnabled ? "暂停记录明细" : "恢复记录明细",
        attr: { type: "button" },
      });
      toggleBtn.addEventListener("click", () => {
        this.activityLogService.setDetailLoggingEnabled(!loggingEnabled);
        new Notice(!loggingEnabled ? "已恢复记录文件级活动明细" : "已暂停记录文件级活动明细（保留已有数据）");
        void renderStats();
      });
      const clearBtn = footer.createEl("button", { text: "清空文件明细", attr: { type: "button" } });
      clearBtn.addEventListener("click", async () => {
        if (!await confirmAction(this.app, {
          title: "清空文件明细？",
          message: "最近 90 天的文件级活动记录将被清空，历史汇总会保留。",
          confirmText: "清空明细",
          warning: true,
        })) return;
        this.activityLogService.clearDetailLog();
        new Notice("已清空近 90 天文件级活动明细（保留历史汇总）");
        void renderStats();
      });
    };

    this.refreshPage = renderStats;
    void renderStats();
  }

  /** P2 全局跨项目目录树：类别 → 项目 → 子文件夹 → 文件，可不经项目主页直达章节 */
  private renderDirectoryPage(content: HTMLElement, drawer: HTMLElement): void {
    const bar = content.createDiv({ cls: "zd-directory-tools" });
    const search = bar.createEl("input", {
      attr: { type: "search", placeholder: "搜索项目、文件夹或章节文件名", "aria-label": "搜索目录" },
    });
    const create = bar.createEl("button", { cls: "mod-cta", text: "+ 新建项目", attr: { type: "button" } });
    create.onclick = async () => {
      if (await this.openProjectCreateWindow()) return;
      if (drawer.hidden) {
        drawer.hidden = false;
        this.renderProjectCreateForm(drawer, () => {
          drawer.hidden = true;
          drawer.empty();
        });
      }
      drawer.scrollIntoView({ block: "nearest" });
    };
    const all = bar.createEl("button", { text: "项目清单", attr: { type: "button" } });
    all.onclick = () => void this.showAllProjects();
    const host = content.createDiv({ cls: "zc-dir-tree-host" });

    const loadExpanded = (): Set<string> => {
      try {
        const raw = this.app.loadLocalStorage?.("zendian:global-expanded-dirs");
        if (Array.isArray(raw)) return new Set(raw.filter((v): v is string => typeof v === "string"));
      } catch {
        // ignore storage error
      }
      return new Set();
    };
    const saveExpanded = (set: Set<string>) => {
      try {
        this.app.saveLocalStorage?.("zendian:global-expanded-dirs", Array.from(set).slice(0, 300));
      } catch {
        // ignore storage error
      }
    };

    const expandedIds = loadExpanded();
    let projects: GlobalDirectoryProject[] = [];
    const refreshDirectory = () => {
      const allVaultFiles = this.app.vault.getFiles();
      projects = this.allProjects.map((project) => {
        const prefix = project.folderPath.endsWith("/") ? project.folderPath : `${project.folderPath}/`;
        const projFiles = allVaultFiles
          .filter((f) => f.extension !== "home" && f.path.startsWith(prefix))
          .map((f) => ({
            name: f.extension && f.extension !== "md" ? f.name : f.basename,
            path: f.path,
            mtime: f.stat.mtime,
          }));
        return {
          id: project.id,
          name: project.name,
          category: project.type || "未分类",
          folderPath: project.folderPath,
          files: projFiles,
        };
      });
      renderTree();
    };

    const formatRel = (mtime: number) => {
      const diff = Date.now() - mtime;
      const mins = Math.floor(diff / 60000);
      if (mins < 60) return `${Math.max(1, mins)}m`;
      const hours = Math.floor(mins / 60);
      if (hours < 24) return `${hours}h`;
      return `${Math.floor(hours / 24)}d`;
    };

    const renderTree = () => {
      const nodes = buildGlobalDirectoryNodes({
        projects,
        expandedIds,
        query: search.value,
        formatTime: formatRel,
        onToggle: (id) => {
          if (expandedIds.has(id)) expandedIds.delete(id);
          else expandedIds.add(id);
          saveExpanded(expandedIds);
          renderTree();
        },
        onOpenFile: (filePath) => {
          this.app.workspace.openLinkText(filePath, "");
        },
        onOpenProjectOverview: (proj) => {
          void this.openProjectInNewTab(proj.folderPath, proj.id !== proj.folderPath ? proj.id : null);
        },
      });
      renderProjectDirectoryTree(host, {
        title: "类别 · 项目 · 文件",
        nodes,
        emptyText: search.value.trim() ? "没有匹配的项目或文件" : "暂无可浏览的项目",
      });
    };

    search.addEventListener("input", renderTree);
    this.refreshPage = refreshDirectory;
    refreshDirectory();
  }
}
