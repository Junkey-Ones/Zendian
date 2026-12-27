import type { Task } from "../../services/TaskSyncService";
import { isTaskScheduleValid } from "../../services/task-schedule";
import { formatDate } from "../../utils/date";
import type { WeekPlanModel } from "../components/WeekPlan";

type Row = WeekPlanModel["groups"][number]["rows"][number];

export function projectWeek(tasks: readonly Task[], now: Date, offset: number, edit: (task: Task) => void) {
  const today = formatDate(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset + i, 12);
    const key = formatDate(date);
    return { key, label: String(date.getDate()), weekday: "周" + "日一二三四五六"[date.getDay()], today: key === today };
  });
  const buckets = new Map<string, Row[]>();
  const seen = new Set<string>();
  let unscheduled = 0;
  for (const task of tasks) {
    const stableId = task.id || task.raw || (Number.isInteger(task.line) ? String(task.line) : "");
    if (stableId) {
      const key = `${task.projectId ?? task.projectPath}::${stableId}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    if (task.completed) continue;
    const from = task.startDate || task.due;
    const to = task.due || task.startDate;
    if (!from || !to || !isTaskScheduleValid(task.due, task.dueTime, task.startDate)) {
      unscheduled++;
      continue;
    }
    if (from > days[6].key || to < days[0].key) continue;
    const rows = buckets.get(task.projectPath) ?? [];
    const schedule = [task.startDate && task.startDate + " 开始", task.due && task.due + " " + (task.dueTime || "") + " 截止"].filter(Boolean);
    rows.push({
      title: task.text, label: [task.projectPath, task.text, ...schedule].join("，"),
      start: days.findIndex(d => d.key >= from), end: days.filter(d => d.key <= to).length - 1,
      startDate: task.startDate, due: task.due, dueTime: task.dueTime,
      point: from === to, onOpen: () => edit(task),
    });
    buckets.set(task.projectPath, rows);
  }
  const names = new Map<string, number>();
  const basename = (path: string) => path.split("/").pop() || path;
  for (const path of buckets.keys()) {
    const name = basename(path);
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const groups = Array.from(buckets, ([path, rows]) => ({
    key: "project:" + path,
    name: names.get(basename(path)) === 1 ? basename(path) : path,
    rows: rows.sort((a, b) => a.start - b.start || a.end - b.end),
  }));
  return { days, groups, unscheduled };
}
