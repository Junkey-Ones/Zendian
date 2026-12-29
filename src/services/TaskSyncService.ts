import { setCompletion, describeFlow, flowError, isTaskState, type FlowFields } from "./task-flow";
/**
 * TaskSyncService — 项目主页结构化待办服务
 *
 * 任务只读写 `项目主页.home` 的 tasks 数组。旧 Timeline.md 会在首次读取时
 * 由 ProjectHomeStore 安全迁入项目主页，之后不再扫描项目 Markdown 文件。
 */

import { App, TFile } from "obsidian";
import type { ProjectConsoleTask, TaskPriority as HomeTaskPriority } from "../homepage/types";
import { loadProjectHome, mutateProjectHome } from "../homepage/services/ProjectHomeStore";
import { ProjectRegistry } from "../homepage/services/ProjectRegistry";
import type { ActivityLogService } from "./ActivityLogService";

import { isTaskScheduleValid } from "./task-schedule";
export { isTaskScheduleValid };

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * “本周”采用今天至本周日（含首尾）的产品语义；周日的结束日仍是当天，
 * 不会因为 getDay() 为 0 而错误地延伸到下一周。
 */
export function getWeekDueRange(referenceDate = new Date()): { startDate: string; endDate: string } {
  const end = new Date(referenceDate);
  end.setDate(end.getDate() + ((7 - end.getDay()) % 7));
  return { startDate: formatLocalDate(referenceDate), endDate: formatLocalDate(end) };
}

/** “未来七天”滚动窗口：从本地今天起连续 7 天（含第 7 天）。 */
export function getNextSevenDaysRange(referenceDate = new Date()): { startDate: string; endDate: string } {
  const end = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() + 6, 12);
  return { startDate: formatLocalDate(referenceDate), endDate: formatLocalDate(end) };
}

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface Task extends FlowFields {
  chainLimit?: import("./task-flow").ChainLimit;
  blockedBy?: string[];
  successors?: string[];
  projectId?: string | null;
  linkedFile?: string;
  id: string;
  text: string;
  completed: boolean;
  created?: string;
  startDate?: string;
  subtasks?: ProjectConsoleTask["subtasks"];
  progress?: number;
  notes?: string;
  /** Immutable storage snapshot for conditional deletion and lossless undo, including future fields. */
  readonly storageSnapshot?: string;
  due?: string;
  dueTime?: string;
  priority?: TaskPriority;
  tags?: string[];
  completedAt?: string;
  line: number;                  // tasks 数组索引，保留旧调用接口
  raw: string;                   // 稳定任务 ID，用于并发校验
  projectPath: string;
}

export interface TaskStats {
  total: number;
  completed: number;
  pending: number;
  overdue: number;
  todayDue: number;
}

const TO_STORAGE_PRIORITY: Record<TaskPriority, HomeTaskPriority> = {
  urgent: "P0",
  high: "P1",
  medium: "P2",
  low: "P3",
};

const FROM_STORAGE_PRIORITY: Record<HomeTaskPriority, TaskPriority> = {
  P0: "urgent",
  P1: "high",
  P2: "medium",
  P3: "low",
};

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export class TaskSyncService {
  private readonly submittedRequestIds = new Set<string>();

  constructor(private app: App, private activityLog?: ActivityLogService) {}

  async getTasks(projectPath: string): Promise<Task[]> {
    const record = await loadProjectHome(this.app, projectPath);
    if (!record) return [];
    return describeFlow(record.data.tasks.map((task, index) => this.toTask(task, index, projectPath, record.data.projectId ?? null)));
  }

  async getTaskStats(projectPath: string): Promise<TaskStats> {
    const tasks = await this.getTasks(projectPath);
    const today = this.getToday();
    const completed = tasks.filter((task) => task.completed).length;
    return {
      total: tasks.length,
      completed,
      pending: tasks.length - completed,
      overdue: tasks.filter((task) => !task.completed && task.due && task.due < today).length,
      todayDue: tasks.filter((task) => !task.completed && task.due === today).length,
    };
  }

  async toggleTask(projectPath: string, lineNumber: number, expectedRaw?: string, expectedCompleted?: boolean, expectedProjectId?: string | null): Promise<boolean> {
    let toggledTaskId: string | null = null;
    let nowCompleted = false;
    let resolvedProjectId: string | undefined;
    const saved = await mutateProjectHome(this.app, projectPath, (data) => {
      if (data.archived) return false;
      if (expectedProjectId !== undefined && (data.projectId ?? null) !== expectedProjectId) return false;
      const index = this.resolveTaskIndex(data.tasks, lineNumber, expectedRaw);
      if (index < 0) return false;
      const task = data.tasks[index];
      if (expectedCompleted !== undefined && task.completed !== expectedCompleted) return false;
      if (!setCompletion(data, task, !task.completed)) return false;
      toggledTaskId = task.id ?? expectedRaw ?? null;
      nowCompleted = task.completed;
      resolvedProjectId = data.projectId;
    });
    if (saved && toggledTaskId) this.logCompletion(projectPath, toggledTaskId, nowCompleted, resolvedProjectId);
    return saved;
  }

  logCompletion(projectPath: string, taskId: string, completed: boolean, projectId?: string) {
    this.activityLog?.logActivity(completed ? "task_completed" : "task_reopened",
      projectPath, { taskId, ...(projectId ? { projectId } : {}) });
  }

  async addTask(
    projectPath: string,
    text: string,
    options?: {
      startDate?: string;
      due?: string;
      dueTime?: string;
      priority?: TaskPriority;
      created?: string;
      state?: Task["state"];
      requires?: string[];
      subtasks?: Task["subtasks"];
      tags?: string[];
      notes?: string;
      expectedProjectId?: string | null;
    },
  ): Promise<boolean> {
    if (options?.state !== undefined || options?.requires !== undefined || options?.subtasks !== undefined) {
      return (await this.createTaskWithDetails(projectPath, { ...options, text })).ok;
    }
    const cleanText = text.trim();
    if (!cleanText || !isTaskScheduleValid(options?.due, options?.dueTime, options?.startDate)) return false;
    const now = new Date();
    const task: ProjectConsoleTask = {
      id: `task-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      text: cleanText,
      completed: false,
      created: options?.created || this.formatDate(now),
      startDate: options?.startDate || undefined,
      due: options?.due,
      dueTime: options?.dueTime,
      priority: options?.priority ? TO_STORAGE_PRIORITY[options.priority] : "P2",
      notes: options?.notes?.trim() || undefined,
      tags: options?.tags?.map((tag) => tag.trim()).filter(Boolean),
      updatedAt: now.toISOString(),
    };
    return mutateProjectHome(this.app, projectPath, (data) => {
      if (data.archived) return false;
      if (options?.expectedProjectId !== undefined && (data.projectId ?? null) !== options.expectedProjectId) return false;
      data.tasks.push(task);
      (data.activity ??= []).push({ id: globalThis.crypto.randomUUID(), kind: "task-created", taskId: task.id!, text: task.text, timestamp: now.toISOString() });
      data.updatedAt = this.formatDate(now);
    });
  }

  /**
   * 完整任务创建入口（供 TaskDetailDrawer 创建模式共用）：
   * - 支持 startDate / due / dueTime / priority / tags / linkedFile / notes / subtasks（自动算 progress）；
   * - 校验 linkedFile 相对路径安全且目标文件存在；
   * - 通过可选 `requestId` 保证双击提交只写入一次。
   */
  async createTaskWithDetails(
    projectPath: string,
    input: {
      text: string;
      startDate?: string;
      due?: string;
      dueTime?: string;
      priority?: TaskPriority;
      tags?: string[];
      linkedFile?: string;
      notes?: string;
      state?: Task["state"];
      requires?: string[];
      subtasks?: ProjectConsoleTask["subtasks"];
      expectedProjectId?: string | null;
      requestId?: string;
    },
  ): Promise<{ ok: boolean; taskId?: string; duplicate?: boolean; reason?: string }> {
    if (input.requestId && this.submittedRequestIds.has(input.requestId)) {
      return { ok: true, duplicate: true };
    }
    const cleanText = input.text.trim();
    if (!cleanText) return { ok: false, reason: "请填写任务名称" };
    if (!isTaskScheduleValid(input.due, input.dueTime, input.startDate)) {
      return { ok: false, reason: input.dueTime && !input.due ? "填写截止时刻前请先选择截止日期" : "开始日期不能晚于截止日期" };
    }
    const linked = input.linkedFile?.trim();
    if (linked && (linked.startsWith("/") || /[\\:]/.test(linked) || linked.split("/").some(part => !part || part === ".." || part === "."))) {
      return { ok: false, reason: "关联笔记路径无效" };
    }
    if (linked && !(this.app.vault.getAbstractFileByPath(`${projectPath}/${linked}`) instanceof TFile)) {
      return { ok: false, reason: "关联笔记不存在于当前项目中" };
    }

    const now = new Date();
    const id = `task-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const cleanSubtasks = input.subtasks?.map(sub => ({ text: sub.text.trim(), completed: Boolean(sub.completed) })).filter(sub => sub.text);
    const hasSubtasks = Boolean(cleanSubtasks && cleanSubtasks.length > 0);
    const progress = hasSubtasks
      ? Math.round((cleanSubtasks!.filter(sub => sub.completed).length / cleanSubtasks!.length) * 100)
      : undefined;
    const cleanNotes = input.notes?.trim();

    const task: ProjectConsoleTask = {
      id,
      text: cleanText,
      completed: false,
      created: this.formatDate(now),
      startDate: input.startDate || undefined,
      due: input.due || undefined,
      dueTime: input.dueTime || undefined,
      priority: input.priority ? TO_STORAGE_PRIORITY[input.priority] : "P2",
      tags: [...new Set(input.tags?.map(t => t.trim()).filter(Boolean) || [])],
      linkedFile: linked || undefined,
      notes: cleanNotes || undefined,
      state: input.state,
      requires: input.requires?.slice(),
      subtasks: hasSubtasks ? cleanSubtasks : undefined,
      progress,
      updatedAt: now.toISOString(),
    };

    const saved = await mutateProjectHome(this.app, projectPath, (data) => {
      if (data.archived) return false;
      if (input.expectedProjectId !== undefined && (data.projectId ?? null) !== input.expectedProjectId) return false;
      if ((task.state !== undefined && !isTaskState(task.state)) || flowError(data.tasks, task)) return false;
      data.tasks.push(task);
      (data.activity ??= []).push({ id: globalThis.crypto.randomUUID(), kind: "task-created", taskId: id, text: task.text, timestamp: now.toISOString() });
      data.updatedAt = this.formatDate(now);
    });
    if (!saved) return { ok: false, reason: "保存失败：项目身份变化或已被外部修改" };
    if (input.requestId) this.submittedRequestIds.add(input.requestId);
    return { ok: true, taskId: id };
  }

  async deleteTask(projectPath: string, lineNumber: number, expectedRaw?: string, expectedProjectId?: string | null): Promise<boolean> {
    return (await this.removeTask(projectPath, lineNumber, expectedRaw, expectedProjectId)) !== null;
  }

  /** Capture the actual row and identity inside the write queue; return them only after commit. */
  async deleteTaskWithUndo(source: Task): Promise<Task | null> {
    return this.removeTask(source.projectPath, source.line, source.id, source.projectId, source);
  }

  private async removeTask(
    projectPath: string,
    lineNumber: number,
    expectedRaw?: string,
    expectedProjectId?: string | null,
    expected?: Task,
  ): Promise<Task | null> {
    let deleted: Task | null = null;
    const saved = await mutateProjectHome(this.app, projectPath, (data) => {
      if (data.archived) return false;
      if (expectedProjectId !== undefined && (data.projectId ?? null) !== expectedProjectId) return false;
      const index = this.resolveTaskIndex(data.tasks, lineNumber, expectedRaw);
      if (index < 0) return false;
      const task = data.tasks[index];
      if (data.tasks.some(t => t.requires?.includes(task.id!))) return false;
      if (expected && expected.storageSnapshot !== JSON.stringify(task)) return false;
      // Assign the same identity that prepareWrite would generate for a legacy project.
      data.projectId ||= globalThis.crypto.randomUUID();
      deleted = this.toTask(task, index, projectPath, data.projectId);
      data.tasks.splice(index, 1);
      (data.activity ??= []).push({ id: globalThis.crypto.randomUUID(), kind: "task-deleted", taskId: task.id!, text: task.text, timestamp: new Date().toISOString() });
      data.updatedAt = this.getToday();
    });
    return saved ? deleted : null;
  }

  async toggleSubtask(source: Task, index: number): Promise<boolean> {
    if (source.completed || !source.subtasks?.[index]) return false;
    const subtasks = source.subtasks.map((sub,i) => i === index ? { ...sub, completed: !sub.completed } : sub);
    return this.updateTask(source.projectPath, source.id, {
      text: source.text, due: source.due, dueTime: source.dueTime, priority: source.priority, subtasks,
    }, source);
  }

  async updateTask(
    projectPath: string,
    id: string,
    updates: {
      text: string;
      startDate?: string;
      due?: string;
      dueTime?: string;
      priority?: TaskPriority;
      tags?: string[];
      linkedFile?: string;
      notes?: string;
      state?: Task["state"];
      requires?: string[];
      subtasks?: ProjectConsoleTask["subtasks"];
    },
    expected?: Task,
  ): Promise<boolean> {
    if (!updates.text.trim() || (expected && expected.id !== id)) return false;
    const linked = updates.linkedFile?.trim();
    if (linked && (linked.startsWith("/") || /[\\:]/.test(linked) || linked.split("/").some(part => !part || part === ".." || part === "."))) return false;
    return mutateProjectHome(this.app, projectPath, data => {
      if (data.archived) return false;
      if (expected?.projectId !== undefined && (data.projectId ?? null) !== expected.projectId) return false;
      const task = data.tasks.find(task => task.id === id);
      if (!task) return false;
      // Forms predating startDate omit the key. Explicit empty values clear the date.
      const startDate = "startDate" in updates ? updates.startDate : task.startDate;
      if (!isTaskScheduleValid(updates.due, updates.dueTime, startDate)) return false;
      // A missing existing attachment must not prevent editing the task itself.
      if (linked && linked !== task.linkedFile && !(this.app.vault.getAbstractFileByPath(projectPath + "/" + linked) instanceof TFile)) return false;
      if (expected) {
        const current = this.toTask(task, 0, projectPath);
        const editable = (value: Task) => JSON.stringify([
          value.text,
          value.startDate || "",
          value.due || "",
          value.dueTime || "",
          value.priority || "medium",
          value.linkedFile || "",
          value.tags || [],
          ...("state" in updates ? [value.state ?? "todo"] : []),
          ...("requires" in updates ? [value.requires ?? []] : []),
          ...("notes" in updates ? [value.notes || ""] : []),
          ...("subtasks" in updates ? [value.subtasks || []] : []),
        ]);
        if (editable(current) !== editable(expected)) return false;
      }
      if ("state" in updates) {
        if (!isTaskState(updates.state)) return false;
        task.state = updates.state;
      }
      if ("requires" in updates) task.requires = updates.requires?.slice();
      task.text = updates.text.trim();
      if ("linkedFile" in updates) task.linkedFile = linked || undefined;
      task.startDate = startDate || undefined;
      task.due = updates.due || undefined;
      task.dueTime = updates.dueTime || undefined;
      task.priority = updates.priority ? TO_STORAGE_PRIORITY[updates.priority] : "P2";
      if (updates.tags !== undefined) task.tags = [...new Set(updates.tags.map(tag => tag.trim()).filter(Boolean))];
      if ("notes" in updates) {
        const cleanNotes = updates.notes?.trim() ?? "";
        task.notes = cleanNotes || undefined;
      }
      if ("subtasks" in updates) {
        const hadChildren = task.subtasks?.length;
        const cleanSubtasks = updates.subtasks?.map(sub => ({ text: sub.text.trim(), completed: Boolean(sub.completed) })).filter(sub => sub.text);
        task.subtasks = cleanSubtasks && cleanSubtasks.length > 0 ? cleanSubtasks : undefined;
        if (task.subtasks) {
          const done = task.subtasks.filter(sub => sub.completed).length;
          task.progress = Math.round((done / task.subtasks.length) * 100);
        } else if (hadChildren) task.progress = undefined;
      }
      if (flowError(data.tasks, task)) return false;
      task.updatedAt = new Date().toISOString();
      (data.activity ??= []).push({ id: globalThis.crypto.randomUUID(), kind: "task-updated", taskId: task.id!, text: task.text, timestamp: task.updatedAt });
      data.updatedAt = this.getToday();
    });
  }

  async restoreTask(task: Task): Promise<boolean> {
    const projectPath = await this.resolveCurrentProjectPath(task);
    if (!projectPath) return false;
    return mutateProjectHome(this.app, projectPath, data => {
      if (data.archived) return false;
      if (task.projectId !== undefined && (data.projectId ?? null) !== task.projectId) return false;
      if (data.tasks.some(existing => existing.id === task.id)) return false;
      const restored: ProjectConsoleTask = task.storageSnapshot
        ? JSON.parse(task.storageSnapshot)
        : {
            id: task.id, text: task.text, linkedFile: task.linkedFile, completed: task.completed,
            completedAt: task.completedAt, created: task.created, startDate: task.startDate,
            due: task.due, dueTime: task.dueTime, tags: task.tags,
            priority: task.priority ? TO_STORAGE_PRIORITY[task.priority] : "P2",
            state: task.state, requires: task.requires, progress: task.progress, subtasks: task.subtasks, notes: task.notes,
          };
      if (restored.id !== task.id) return false;
      // A lossless undo must still work for historical rows with legacy deadline text.
      if (flowError(data.tasks, restored)) return false;
      if (!task.storageSnapshot && !isTaskScheduleValid(restored.due, restored.dueTime, restored.startDate)) return false;
      restored.updatedAt = new Date().toISOString();
      // Keep the user's original task order when the snapshot still carries a
      // usable index; an externally changed list may have shrunk, so clamp
      // rather than refusing a safe restore.
      const restoreIndex = Math.min(Math.max(Number.isInteger(task.line) ? task.line : data.tasks.length, 0), data.tasks.length);
      data.tasks.splice(restoreIndex, 0, restored);
      (data.activity ??= []).push({ id: globalThis.crypto.randomUUID(), kind: "task-restored", taskId: task.id, text: task.text, timestamp: new Date().toISOString() });
    });
  }

  async getAllTasks(projectPaths: string[]): Promise<Task[]> {
    return (await Promise.all(projectPaths.map((path) => this.getTasks(path)))).flat();
  }

  filterTodayDue(tasks: Task[]): Task[] {
    const today = this.getToday();
    return tasks.filter((task) => !task.completed && task.due === today);
  }

  filterWeekDue(tasks: Task[]): Task[] {
    const { startDate, endDate } = getWeekDueRange(new Date());
    return tasks.filter((task) => !task.completed && task.due && task.due >= startDate && task.due <= endDate);
  }

  filterOverdue(tasks: Task[]): Task[] {
    const today = this.getToday();
    return tasks.filter((task) => !task.completed && task.due && task.due < today);
  }

  /** 紧急程度优先；同级按截止时间；同级且无截止时间时按创建时间。 */
  sortTasks(tasks: Task[]): Task[] {
    return [...tasks].sort((a, b) => {
      const priorityOrder = PRIORITY_ORDER[a.priority || "medium"] - PRIORITY_ORDER[b.priority || "medium"];
      if (priorityOrder !== 0) return priorityOrder;
      if (a.due && b.due) {
        const dueOrder = `${a.due}T${a.dueTime || "23:59"}`.localeCompare(`${b.due}T${b.dueTime || "23:59"}`);
        if (dueOrder !== 0) return dueOrder;
      } else if (a.due || b.due) {
        return a.due ? -1 : 1;
      }
      return (a.created || "").localeCompare(b.created || "") || a.text.localeCompare(b.text);
    });
  }

  sortByPriority(tasks: Task[]): Task[] {
    return [...tasks].sort((a, b) =>
      PRIORITY_ORDER[a.priority || "medium"] - PRIORITY_ORDER[b.priority || "medium"],
    );
  }

  sortByDue(tasks: Task[]): Task[] {
    return this.sortTasks(tasks);
  }

  private toTask(task: ProjectConsoleTask, index: number, projectPath: string, projectId?: string | null): Task {
    const id = task.id || `task-${index}`;
    return {
      id,
      text: task.text,
      linkedFile: task.linkedFile,
      completed: Boolean(task.completed),
      created: task.created,
      storageSnapshot: JSON.stringify(task),
      startDate: task.startDate,
      state: isTaskState(task.state) ? task.state : "todo",
      requires: Array.isArray(task.requires) ? task.requires.slice() : [],
      subtasks: structuredClone(task.subtasks),
      progress: task.progress,
      notes: task.notes,
      due: task.due,
      dueTime: task.dueTime,
      priority: task.priority ? FROM_STORAGE_PRIORITY[task.priority] : undefined,
      tags: task.tags?.slice(),
      completedAt: task.completedAt,
      line: index,
      raw: id,
      projectPath,
      projectId,
    };
  }

  private resolveTaskIndex(tasks: ProjectConsoleTask[], fallbackIndex: number, expectedId?: string): number {
    if (expectedId) return tasks.findIndex((task) => task.id === expectedId);
    return fallbackIndex >= 0 && fallbackIndex < tasks.length ? fallbackIndex : -1;
  }

  /**
   * Undo may be clicked after the project was moved while Obsidian was closed.
   * Resolve by stable identity before writing; never fall back to an occupied
   * stale path when the identity is present but ambiguous or missing.
   */
  private async resolveCurrentProjectPath(task: Task): Promise<string | null> {
    if (typeof task.projectId !== "string" || !task.projectId.trim()) return task.projectPath;
    if (typeof this.app.vault.getFiles !== "function") return task.projectPath;
    try {
      const result = await new ProjectRegistry(this.app).discover();
      const matches = result.projects.filter((project) => project.projectId === task.projectId && project.state === "ready");
      return matches.length === 1 ? matches[0].folderPath : null;
    } catch (error) {
      console.error("[TaskSyncService] 无法按身份定位撤销目标", error);
      return null;
    }
  }

  private getToday(): string {
    return this.formatDate(new Date());
  }

  private formatDate(date: Date): string {
    return formatLocalDate(date);
  }
}
