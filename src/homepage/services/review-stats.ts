import type { ActivityRangeStats } from "../../services/ActivityLogService";
import type { Task } from "../../services/TaskSyncService";
import { formatDate } from "../../utils/date";
import type { DailyReviewPanelModel, ReviewActionKind, ReviewProjectGroup } from "../components/DailyReviewPanel";
import type { StatsPanelModel, StatsProjectRow, StatsTrendPoint } from "../components/StatsPanel";

/** 将 ISO UTC 时间戳安全转换为本地 YYYY-MM-DD（避免东八区凌晨 00:00–07:59 跨日错算到前一天）。 */
function toLocalDateKey(iso?: string): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const parsed = new Date(iso);
  return Number.isFinite(parsed.getTime()) ? formatDate(parsed) : null;
}

export interface ProjectRef {
  projectId?: string | null;
  name: string;
  folderPath: string;
}

function resolveProject(path: string, entryProjectId: string | undefined, projects: readonly ProjectRef[]): ProjectRef | null {
  if (entryProjectId) {
    const byId = projects.find((p) => p.projectId && p.projectId === entryProjectId);
    if (byId) return byId;
  }
  const normalized = path.replace(/\/+$/, "");
  const matches = projects
    .filter((p) => {
      const base = p.folderPath.replace(/\/+$/, "");
      return normalized === base || normalized.startsWith(`${base}/`);
    })
    .sort((a, b) => b.folderPath.length - a.folderPath.length);
  return matches[0] ?? null;
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatFocusDuration(seconds: number): string {
  if (seconds <= 0) return "未记录";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} 分钟`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
}

export interface BuildDailyReviewOptions {
  dateKey: string;
  dateLabel: string;
  range: ActivityRangeStats;
  projects: readonly ProjectRef[];
  tasks: readonly Task[];
  taskLoadError?: string;
  storageError?: string | null;
  resume?: DailyReviewPanelModel["resume"];
  onOpenPath: (path: string) => void;
  onOpenProject: (project: ProjectRef) => void;
  onPrevDay: () => void;
  onNextDay: () => void;
  onToday?: () => void;
  onRetry?: () => void;
}

export function buildDailyReviewModel(options: BuildDailyReviewOptions): DailyReviewPanelModel {
  const { dateKey, range, projects, tasks } = options;
  const error = options.storageError || options.taskLoadError || undefined;

  const taskNames = new Map(tasks.map(task => [JSON.stringify([task.projectPath, task.id]), task.text.trim()]));
  const groupMap = new Map<string, ReviewProjectGroup & { rows: NonNullable<ReviewProjectGroup["rows"][number]>[] }>();
  for (const entry of range.entries) {
    const project = resolveProject(entry.path, entry.projectId, projects);
    const key = project?.projectId || project?.folderPath || "__vault__";
    const name = project?.name || "其他笔记";
    const group = groupMap.get(key) ?? { key, name, rows: [] };
    const kind: ReviewActionKind =
      entry.type === "note_created"
        ? "create"
        : entry.type === "note_edited"
          ? "edit"
          : entry.type === "task_completed"
            ? "complete"
            : "file";
    const taskName = project && entry.taskId && (entry.type === "task_completed" || entry.type === "task_reopened")
      ? taskNames.get(JSON.stringify([project.folderPath, entry.taskId])) : undefined;
    const title = taskName || entry.path.split("/").pop()?.replace(/\.md$/i, "") || entry.path;
    const labelSuffix = entry.automated ? "（自动变更）" : entry.type === "task_reopened" ? "（重新打开）" : "";
    group.rows.push({
      id: `${entry.date}:${entry.type}:${entry.path}:${entry.taskId ?? ""}:${entry.automated ? "a" : "m"}`,
      time: formatClock(entry.lastAt),
      kind: entry.automated ? "file" : kind,
      title: `${title}${labelSuffix}${entry.count > 1 ? `（${entry.count} 次）` : ""}`,
      onOpen: () => {
        if ((entry.type === "task_completed" || entry.type === "task_reopened") && project) options.onOpenProject(project);
        else options.onOpenPath(entry.path);
      },
    });
    groupMap.set(key, group);
  }

  const completedOnDate = options.taskLoadError
    ? range.taskCompleted
    : tasks.filter((t) => t.completed && toLocalDateKey(t.completedAt) === dateKey).length;
  const dueItems = options.taskLoadError
    ? []
    : tasks
        .filter((t) => !t.completed && t.due === dateKey)
        .map((t) => {
          const project = resolveProject(t.projectPath, t.projectId ?? undefined, projects);
          return {
            id: `${t.projectId ?? t.projectPath}::${t.id}`,
            title: t.text,
            project: project?.name ?? t.projectPath.split("/").pop(),
            dueLabel: t.dueTime ? `${t.due} ${t.dueTime}` : `${t.due} 到期`,
            onOpen: () => {
              if (project) options.onOpenProject(project);
              else options.onOpenPath(t.projectPath);
            },
          };
        });
  const totalOpenCount = options.taskLoadError ? 0 : tasks.filter((t) => !t.completed).length;

  const dateLabel = range.hasLegacyOnlyDays && range.entries.length === 0
    ? `${options.dateLabel} · 仅有历史汇总，无单篇明细`
    : options.dateLabel;

  return {
    dateLabel,
    completedCount: completedOnDate,
    dueTodayCount: dueItems.length,
    totalOpenCount,
    groups: Array.from(groupMap.values()),
    dueItems,
    resume: options.resume,
    error,
    onPrevDay: options.onPrevDay,
    onNextDay: options.onNextDay,
    onToday: options.onToday,
    onRetry: options.onRetry,
  };
}

export interface BuildStatsPanelOptions {
  rangeLabel: string;
  ranges: StatsPanelModel["ranges"];
  range: ActivityRangeStats;
  projects: readonly ProjectRef[];
  tasks: readonly Task[];
  expandedProjectKeys: ReadonlySet<string>;
  focusSecondsByProject?: Record<string, number>;
  storageError?: string | null;
  onToggleExpand: (key: string) => void;
  onOpenProject: (project: ProjectRef) => void;
  onOpenPath: (path: string) => void;
  onPrevRange?: () => void;
  onNextRange?: () => void;
  onRetry?: () => void;
}

/** 以日历日期作索引，不按本地时钟跨夏令时累加。长区间最多绘制 31 列。 */
export function buildStatsTrend(range: ActivityRangeStats): StatsTrendPoint[] {
  const day = 86400000;
  const start = Date.parse(range.startDate);
  const days = (Date.parse(range.endDate) - start) / day + 1;
  if (!Number.isInteger(days) || days < 1) return [];
  const span = Math.ceil(days / 31);
  const key = (i: number) => new Date(start + i * day).toISOString().slice(0, 10);
  const bins = Array.from({ length: Math.ceil(days / span) }, (_, i) => ({
    start: key(i * span), end: key(Math.min(days, (i + 1) * span) - 1),
    task: 0, clock: 0, paths: new Set<string>(), incomplete: false,
  }));
  const binFor = (date: string) => bins[Math.floor((Date.parse(date) - start) / day / span)];
  const detailed = new Set<string>();
  for (const entry of range.entries) {
    if (entry.automated || !["note_created", "note_edited"].includes(entry.type)) continue;
    detailed.add(entry.date);
    binFor(entry.date)?.paths.add(entry.path);
  }
  for (const daily of range.daily ?? []) {
    const bin = binFor(daily.date);
    if (!bin) continue;
    bin.task += daily.taskCompleted;
    bin.clock += daily.focusSeconds ?? 0;
    if ((daily.noteEdited || daily.noteCreated) && !detailed.has(daily.date)) bin.incomplete = true;
  }
  return bins.map(({ paths, ...bin }) => ({ ...bin, note: paths.size }));
}

export function buildStatsPanelModel(options: BuildStatsPanelOptions): StatsPanelModel {
  const { range, projects, tasks, expandedProjectKeys } = options;
  const projectBuckets = new Map<string, { project: ProjectRef; files: Map<string, string>; completed: number }>();

  const ensureBucket = (project: ProjectRef) => {
    const key = project.projectId || project.folderPath;
    let bucket = projectBuckets.get(key);
    if (!bucket) {
      bucket = { project, files: new Map(), completed: 0 };
      projectBuckets.set(key, bucket);
    }
    return bucket;
  };

  for (const entry of [...range.entries].sort((a, b) => b.lastAt - a.lastAt)) {
    if (entry.automated || (entry.type !== "note_created" && entry.type !== "note_edited")) continue;
    const project = resolveProject(entry.path, entry.projectId, projects);
    if (!project) continue;
    const bucket = ensureBucket(project);
    const title = entry.path.split("/").pop()?.replace(/\.md$/i, "") || entry.path;
    bucket.files.set(entry.path, title);
  }

  for (const task of tasks) {
    if (!task.completed || !task.completedAt) continue;
    const completedDay = toLocalDateKey(task.completedAt);
    if (!completedDay || completedDay < range.startDate || completedDay > range.endDate) continue;
    const project = resolveProject(task.projectPath, task.projectId ?? undefined, projects);
    if (!project) continue;
    ensureBucket(project).completed++;
  }

  const focusMap = options.focusSecondsByProject ?? {};
  for (const [projectId, seconds] of Object.entries(focusMap)) {
    if (!seconds || seconds <= 0) continue;
    const project = projects.find((p) => p.projectId && p.projectId === projectId);
    if (project) ensureBucket(project);
  }

  const rows: StatsProjectRow[] = Array.from(projectBuckets.entries())
    .map(([key, bucket]) => {
      const fileEntries = Array.from(bucket.files.entries()).map(([filePath, title]) => ({
        title,
        relativePath: filePath.startsWith(`${bucket.project.folderPath}/`)
          ? filePath.slice(bucket.project.folderPath.length + 1)
          : filePath,
        onOpen: () => options.onOpenPath(filePath),
      }));
      const projectSeconds = bucket.project.projectId ? (focusMap[bucket.project.projectId] ?? 0) : 0;
      return {
        key,
        name: bucket.project.name,
        completedTasks: bucket.completed,
        updatedNotes: fileEntries.length,
        focusSeconds: projectSeconds,
        focusLabel: formatFocusDuration(projectSeconds),
        latestTitle: fileEntries[0]?.title,
        expanded: expandedProjectKeys.has(key),
        files: fileEntries,
        onToggleExpand: () => options.onToggleExpand(key),
        onOpenProject: () => options.onOpenProject(bucket.project),
      };
    })
    .sort((a, b) => (b.updatedNotes + b.completedTasks) - (a.updatedNotes + a.completedTasks));

  const footnoteParts: string[] = [];
  if (range.taskReopened > 0) footnoteParts.push(`区间内重新打开任务 ${range.taskReopened} 次`);
  if (range.detailSinceDate) footnoteParts.push(`文件级明细最早可追溯至 ${range.detailSinceDate}`);
  if (range.hasLegacyOnlyDays) footnoteParts.push("更早日期仅有汇总计数，无法下钻到单篇文件");

  return {
    rangeLabel: options.rangeLabel,
    ranges: options.ranges,
    trend: buildStatsTrend(range),
    completedTasks: range.taskCompleted,
    updatedNotes: range.uniqueFiles,
    focusLabel: formatFocusDuration(range.focusSeconds),
    rows,
    footnote: footnoteParts.length ? footnoteParts.join("；") : undefined,
    error: options.storageError || undefined,
    onPrevRange: options.onPrevRange,
    onNextRange: options.onNextRange,
    onRetry: options.onRetry,
  };
}
