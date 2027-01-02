import { planningDeadline } from "../../services/task-flow";
import type { planWeek } from "../../services/assistant-brief";
import type { Task } from "../../services/TaskSyncService";

/** Only resolve references against this prompt's snapshot, never by title or model-provided path. */
export function reviewRows(reply: string, tasks: Task[], week: ReturnType<typeof planWeek<Task>>["week"]) {
  const rows: unknown = JSON.parse(reply);
  if (!Array.isArray(rows) || !rows.length || rows.length > 3) throw Error("需要 1 至 3 项建议");
  const seen = new Set<number>();
  return rows.map(row => {
    if(!row||typeof row!=="object"||Object.keys(row).some(k=>!["ref","reason","day"].includes(k))) throw Error("未知排期字段");
    const ref = row?.ref;
    if (!Number.isInteger(ref) || ref < 1 || ref > tasks.length || seen.has(ref) ||
      typeof row.reason !== "string" || !row.reason.trim() || row.reason.length > 180) throw Error("任务编号或理由无效");
    seen.add(ref);
    const task = tasks[ref - 1];
    const day = row.day;
    const limit = planningDeadline(task).day;
    if (day != null && (task.startDate || !week.some(d => d.day === day && !d.unavailable) ||
        (limit && day > limit))) throw Error("建议日期与任务期限、已有排期或不可用日期冲突");
    return { task, day: day ?? undefined, reason: row.reason.trim() };
  });
}
