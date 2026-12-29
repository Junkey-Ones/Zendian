import type { Task } from "../../services/TaskSyncService";
import { isTaskScheduleValid } from "../../services/task-schedule";
import { formatDate } from "../../utils/date";
import type { MonthCalendarDay, MonthCalendarItem, MonthCalendarModel } from "../components/MonthCalendar";
import type { TaskListFilterChip, TaskListGroup, TaskListPriority, TaskListRow } from "../components/TaskListPanel";

export type TaskListFilterKey = "all" | "active" | "scheduled" | "unscheduled" | "completed";

export function toDrawerPriority(priority?: Task["priority"]): TaskListPriority {
  if (priority === "urgent") return "urgent";
  if (priority === "high") return "high";
  if (priority === "low") return "low";
  return "normal";
}

export function fromDrawerPriority(priority: TaskListPriority): NonNullable<Task["priority"]> {
  if (priority === "normal") return "medium";
  return priority;
}

export function taskIdentityKey(task: Task): string {
  return `${task.projectId ?? task.projectPath}::${task.id || task.raw || task.line}`;
}

export function getTaskScheduleRange(task: Task): { from: string; to: string; point: boolean } | null {
  const from = task.startDate || task.due;
  const to = task.due || task.startDate;
  if (!from || !to || !isTaskScheduleValid(task.due, task.dueTime, task.startDate)) {
    return null;
  }
  return { from, to, point: from === to };
}

export function formatTaskScheduleLabel(task: Pick<Task, "startDate" | "due" | "dueTime">): string | undefined {
  const parts: string[] = [];
  if (task.startDate && task.due) {
    parts.push(`${task.startDate.slice(5)} – ${task.due.slice(5)}${task.dueTime ? ` ${task.dueTime}` : ""}`);
  } else if (task.due) {
    parts.push(`${task.due.slice(5)}${task.dueTime ? ` ${task.dueTime}` : ""} 截止`);
  } else if (task.startDate) {
    parts.push(`${task.startDate.slice(5)} 开始（截止未定）`);
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function deduplicateTasks(tasks: readonly Task[]): Task[] {
  const seen = new Set<string>();
  const result: Task[] = [];
  for (const task of tasks) {
    const key = taskIdentityKey(task);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(task);
  }
  return result;
}

export interface ProjectTaskListOptions {
  tasks: readonly Task[];
  now: Date;
  filter: TaskListFilterKey;
  groupName?: string;
  onSelectFilter: (key: TaskListFilterKey) => void;
  onToggleTask: (task: Task, completed: boolean) => void;
  onToggleSubtask?: (task: Task, index: number) => Promise<void>;
  expandedTasks?: Set<string>;
  onOpenTask: (task: Task) => void;
}

export function projectTaskList(options: ProjectTaskListOptions): {
  scheduledCount: number;
  unscheduledCount: number;
  filters: TaskListFilterChip[];
  groups: TaskListGroup[];
} {
  const today = formatDate(options.now);
  const unique = deduplicateTasks(options.tasks);
  let scheduledCount = 0;
  let unscheduledCount = 0;
  let activeCount = 0;
  let completedCount = 0;

  for (const task of unique) {
    if (task.completed) completedCount++;
    else activeCount++;
    if (getTaskScheduleRange(task)) scheduledCount++;
    else unscheduledCount++;
  }

  const matchesFilter = (task: Task): boolean => {
    switch (options.filter) {
      case "active":
        return !task.completed;
      case "scheduled":
        return Boolean(getTaskScheduleRange(task));
      case "unscheduled":
        return !getTaskScheduleRange(task);
      case "completed":
        return task.completed;
      default:
        return true;
    }
  };

  const buckets = new Map<string, TaskListRow[]>();
  const priorityWeight: Record<TaskListPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

  const visible = unique
    .filter(matchesFilter)
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const pw = priorityWeight[toDrawerPriority(a.priority)] - priorityWeight[toDrawerPriority(b.priority)];
      if (pw !== 0) return pw;
      const ra = getTaskScheduleRange(a)?.from ?? "9999-99-99";
      const rb = getTaskScheduleRange(b)?.from ?? "9999-99-99";
      return ra.localeCompare(rb) || a.line - b.line;
    });

  for (const task of visible) {
    const range = getTaskScheduleRange(task);
    const groupKey = task.projectPath || "default";
    const groupRows = buckets.get(groupKey) ?? [];
    const dateLabel = formatTaskScheduleLabel(task);
    const priority = toDrawerPriority(task.priority);
    const overdue = Boolean(!task.completed && task.due && task.due < today);
    groupRows.push({
      id: taskIdentityKey(task),
      title: task.text,
      flow: task,
      completed: task.completed,
      dateLabel,
      priority,
      overdue,
      point: range?.point ?? false,
      startOnly: Boolean(task.startDate && !task.due),
      label: [task.text, dateLabel ?? "未排期", overdue ? "已逾期" : ""].filter(Boolean).join("，"),
      onToggle: (completed) => options.onToggleTask(task, completed),
      expandedTasks: options.expandedTasks,
      onToggleSubtask: options.onToggleSubtask ? index => options.onToggleSubtask!(task,index) : undefined,
      onOpen: () => options.onOpenTask(task),
    });
    buckets.set(groupKey, groupRows);
  }

  const groups: TaskListGroup[] = Array.from(buckets.entries()).map(([key, rows]) => ({
    key,
    name: options.groupName ?? (key.split("/").pop() || key),
    rows,
  }));

  const filters: TaskListFilterChip[] = [
    { key: "all", label: "全部", count: unique.length, active: options.filter === "all", onSelect: () => options.onSelectFilter("all") },
    { key: "active", label: "待办", count: activeCount, active: options.filter === "active", onSelect: () => options.onSelectFilter("active") },
    { key: "scheduled", label: "已排期", count: scheduledCount, active: options.filter === "scheduled", onSelect: () => options.onSelectFilter("scheduled") },
    { key: "unscheduled", label: "未排期", count: unscheduledCount, active: options.filter === "unscheduled", onSelect: () => options.onSelectFilter("unscheduled") },
    { key: "completed", label: "已完成", count: completedCount, active: options.filter === "completed", onSelect: () => options.onSelectFilter("completed") },
  ];

  return { scheduledCount, unscheduledCount, filters, groups };
}

export interface ProjectMonthCalendarOptions {
  tasks: readonly Task[];
  now: Date;
  year: number;
  month: number; // 0-indexed
  selectedDateKey: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectDay: (key: string) => void;
  onOpenTask: (task: Task) => void;
  onOpenUnscheduled?: () => void;
}

const MAX_CELL_BARS = 3;

export function projectMonthCalendar(options: ProjectMonthCalendarOptions): MonthCalendarModel {
  const unique = deduplicateTasks(options.tasks);
  const todayKey = formatDate(options.now);
  const scheduled = unique
    .map((task) => ({ task, range: getTaskScheduleRange(task) }))
    .filter((entry): entry is { task: Task; range: NonNullable<ReturnType<typeof getTaskScheduleRange>> } => entry.range !== null);
  const unscheduledCount = unique.length - scheduled.length;

  const projectToneMap = new Map<string, number>();
  for (const task of unique) {
    const key = task.projectPath || "default";
    if (!projectToneMap.has(key)) projectToneMap.set(key, projectToneMap.size % 5);
  }
  const toneOfProject = (projectPath: string) => projectToneMap.get(projectPath || "default") ?? 0;

  const firstOfMonth = new Date(options.year, options.month, 1, 12);
  // 周一起始：周日(0)->6，周一(1)->0
  const leadingDays = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(options.year, options.month + 1, 0, 12).getDate();
  const totalCells = Math.ceil((leadingDays + daysInMonth) / 7) * 7;

  const days: MonthCalendarDay[] = [];
  for (let i = 0; i < totalCells; i++) {
    const date = new Date(options.year, options.month, 1 - leadingDays + i, 12);
    const key = formatDate(date);
    const dayHits = scheduled
      .filter(({ range }) => range.from <= key && range.to >= key)
      .sort((a, b) => a.range.from.localeCompare(b.range.from) || a.task.line - b.task.line);

    const bars = dayHits.slice(0, MAX_CELL_BARS).map(({ task, range }) => ({
      id: taskIdentityKey(task),
      title: task.text,
      tone: toneOfProject(task.projectPath),
      point: range.point,
      startOnly: Boolean(task.startDate && !task.due),
      continuesStart: range.from < key,
      continuesEnd: range.to > key,
      label: [task.text, formatTaskScheduleLabel(task)].filter(Boolean).join("，"),
      onOpen: () => options.onOpenTask(task),
    }));

    days.push({
      key,
      day: date.getDate(),
      inMonth: date.getMonth() === options.month && date.getFullYear() === options.year,
      today: key === todayKey,
      selected: key === options.selectedDateKey,
      bars,
      overflowCount: Math.max(0, dayHits.length - MAX_CELL_BARS),
    });
  }

  const selectedHits = scheduled
    .filter(({ range }) => range.from <= options.selectedDateKey && range.to >= options.selectedDateKey)
    .sort((a, b) => a.range.from.localeCompare(b.range.from) || a.task.line - b.task.line);

  const selectedItems: MonthCalendarItem[] = selectedHits.map(({ task, range }) => ({
    id: taskIdentityKey(task),
    title: task.text,
    project: task.projectPath.split("/").pop() || task.projectPath,
    dateLabel: formatTaskScheduleLabel(task),
    priority: toDrawerPriority(task.priority),
    tone: toneOfProject(task.projectPath),
    point: range.point,
    completed: task.completed,
    label: [task.text, formatTaskScheduleLabel(task)].filter(Boolean).join("，"),
    onOpen: () => options.onOpenTask(task),
  }));

  const [sy, sm, sd] = options.selectedDateKey.split("-").map(Number);
  const selectedDateLabel = Number.isFinite(sy) && Number.isFinite(sm) && Number.isFinite(sd)
    ? `${sy} 年 ${sm} 月 ${sd} 日`
    : options.selectedDateKey;

  const shiftDay = (delta: number) => {
    if (!Number.isFinite(sy) || !Number.isFinite(sm) || !Number.isFinite(sd)) return;
    const next = new Date(sy, sm - 1, sd + delta, 12);
    options.onSelectDay(formatDate(next));
  };

  return {
    monthLabel: `${options.year} 年 ${options.month + 1} 月`,
    days,
    selectedDateLabel,
    selectedItems,
    unscheduledCount,
    onPrevMonth: options.onPrevMonth,
    onNextMonth: options.onNextMonth,
    onToday: options.onToday,
    onSelectDay: options.onSelectDay,
    onPrevDay: () => shiftDay(-1),
    onNextDay: () => shiftDay(1),
    onOpenUnscheduled: options.onOpenUnscheduled,
  };
}

export type TimelineZoomScale = "7d" | "14d" | "30d";

export interface TimelineMilestoneInput {
  id: string;
  name: string;
  date: string;
  completed?: boolean;
  progress?: number;
}

export interface TimelineBarItem {
  id: string;
  title: string;
  projectKey: string;
  projectName: string;
  /** 相对于当前时间窗口的起止列索引（含首尾） */
  start: number;
  end: number;
  point: boolean;
  startOnly: boolean;
  dueOnly: boolean;
  continuesStart: boolean;
  continuesEnd: boolean;
  overdue: boolean;
  completed: boolean;
  priority: TaskListPriority;
  dateLabel?: string;
  onOpen: () => void;
}

export interface TimelineMilestoneMarker {
  id: string;
  name: string;
  date: string;
  column: number;
  completed: boolean;
}

export interface FullProjectTimelineResult {
  zoom: TimelineZoomScale;
  days: Array<{ key: string; label: string; weekday: string; today: boolean }>;
  bars: TimelineBarItem[];
  milestones: TimelineMilestoneMarker[];
  scheduledCount: number;
  unscheduledCount: number;
}

/** 明确区分「未来七天（今天起含第 7 天）」与「本周（今天至本周日）」。 */
export function getNextSevenDaysRange(referenceDate = new Date()): { startDate: string; endDate: string } {
  const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate(), 12);
  const end = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() + 6, 12);
  return { startDate: formatDate(start), endDate: formatDate(end) };
}

/**
 * 项目/跨项目统一甘特图投影（支持 7/14/30 天缩放与独立里程碑标记）。
 * - 里程碑与任务截止日严格分开展示；
 * - 仅开始日标记 `startOnly`，仅截止日标记 `dueOnly`，均无日期计入 `unscheduledCount`；
 * - 使用本地正午日期计算窗口，避免夏令时与跨午夜偏移。
 */
export function projectFullProjectTimeline(options: {
  tasks: readonly Task[];
  milestones?: readonly TimelineMilestoneInput[];
  now: Date;
  zoom: TimelineZoomScale;
  offsetPeriods?: number;
  includeCompleted?: boolean;
  onOpenTask: (task: Task) => void;
}): FullProjectTimelineResult {
  const span = options.zoom === "7d" ? 7 : options.zoom === "14d" ? 14 : 30;
  const offsetDays = (options.offsetPeriods ?? 0) * span;
  const todayKey = formatDate(options.now);
  const days = Array.from({ length: span }, (_, i) => {
    const d = new Date(options.now.getFullYear(), options.now.getMonth(), options.now.getDate() + offsetDays + i, 12);
    const key = formatDate(d);
    return {
      key,
      label: d.getDate() === 1 || i === 0 ? `${d.getMonth() + 1}/${d.getDate()}` : String(d.getDate()),
      weekday: "周" + "日一二三四五六"[d.getDay()],
      today: key === todayKey,
    };
  });
  const winStart = days[0].key;
  const winEnd = days[days.length - 1].key;

  const unique = deduplicateTasks(options.tasks);
  let scheduledCount = 0;
  let unscheduledCount = 0;
  const bars: TimelineBarItem[] = [];

  for (const task of unique) {
    const range = getTaskScheduleRange(task);
    if (!range) {
      unscheduledCount++;
      continue;
    }
    scheduledCount++;
    if (!options.includeCompleted && task.completed) continue;
    if (range.from > winEnd || range.to < winStart) continue;

    const clampedStart = days.findIndex((d) => d.key >= range.from);
    const clampedEnd = days.filter((d) => d.key <= range.to).length - 1;
    bars.push({
      id: taskIdentityKey(task),
      title: task.text,
      projectKey: task.projectPath,
      projectName: task.projectPath.split("/").pop() || task.projectPath,
      start: Math.max(0, clampedStart),
      end: Math.max(0, clampedEnd),
      point: range.point,
      startOnly: Boolean(task.startDate && !task.due),
      dueOnly: Boolean(!task.startDate && task.due),
      continuesStart: range.from < winStart,
      continuesEnd: range.to > winEnd,
      overdue: Boolean(!task.completed && task.due && task.due < todayKey),
      completed: task.completed,
      priority: toDrawerPriority(task.priority),
      dateLabel: formatTaskScheduleLabel(task),
      onOpen: () => options.onOpenTask(task),
    });
  }

  bars.sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title, "zh-CN"));

  const milestones: TimelineMilestoneMarker[] = [];
  for (const ms of options.milestones ?? []) {
    if (!ms.date || ms.date < winStart || ms.date > winEnd) continue;
    const col = days.findIndex((d) => d.key === ms.date);
    if (col < 0) continue;
    milestones.push({
      id: ms.id,
      name: ms.name,
      date: ms.date,
      column: col,
      completed: Boolean(ms.completed),
    });
  }

  return { zoom: options.zoom, days, bars, milestones, scheduledCount, unscheduledCount };
}

export interface CrossProjectTaskHubOptions {
  tasks: readonly Task[];
  milestones?: readonly TimelineMilestoneInput[];
  now: Date;
  /** 可选项目路径过滤集合（为空则展示全部项目） */
  projectPaths?: readonly string[];
  listFilter: TaskListFilterKey;
  calendarYear: number;
  calendarMonth: number;
  selectedDateKey: string;
  timelineZoom: TimelineZoomScale;
  timelineOffset?: number;
  onSelectFilter: (key: TaskListFilterKey) => void;
  onToggleTask: (task: Task, completed: boolean) => void;
  onToggleSubtask?: (task: Task, index: number) => Promise<void>;
  expandedTasks?: Set<string>;
  onOpenTask: (task: Task) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectDay: (key: string) => void;
  onOpenUnscheduled?: () => void;
}

/**
 * 统一跨项目任务中心投影：一次去重、一次过滤，同时产出列表、月历与甘特三套一致视图。
 */
export function projectCrossProjectTaskHub(options: CrossProjectTaskHubOptions) {
  const allowSet = options.projectPaths && options.projectPaths.length > 0
    ? new Set(options.projectPaths)
    : null;
  const scoped = deduplicateTasks(
    allowSet ? options.tasks.filter((t) => allowSet.has(t.projectPath)) : options.tasks,
  );
  const list = projectTaskList({
    tasks: scoped,
    now: options.now,
    filter: options.listFilter,
    onSelectFilter: options.onSelectFilter,
    onToggleTask: options.onToggleTask,
    expandedTasks: options.expandedTasks,
    onToggleSubtask: options.onToggleSubtask,
    onOpenTask: options.onOpenTask,
  });
  const calendar = projectMonthCalendar({
    tasks: scoped,
    now: options.now,
    year: options.calendarYear,
    month: options.calendarMonth,
    selectedDateKey: options.selectedDateKey,
    onPrevMonth: options.onPrevMonth,
    onNextMonth: options.onNextMonth,
    onToday: options.onToday,
    onSelectDay: options.onSelectDay,
    onOpenTask: options.onOpenTask,
    onOpenUnscheduled: options.onOpenUnscheduled,
  });
  const timeline = projectFullProjectTimeline({
    tasks: scoped,
    milestones: options.milestones,
    now: options.now,
    zoom: options.timelineZoom,
    offsetPeriods: options.timelineOffset,
    includeCompleted: options.listFilter === "all" || options.listFilter === "completed",
    onOpenTask: options.onOpenTask,
  });

  return {
    totalCount: scoped.length,
    scheduledCount: list.scheduledCount,
    unscheduledCount: list.unscheduledCount,
    list,
    calendar,
    timeline,
  };
}
