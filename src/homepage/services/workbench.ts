import type { ActivityDetailEntry } from "../../services/ActivityLogService";
import type { Task } from "../../services/TaskSyncService";
import { formatDate } from "../../utils/date";

export function todayFocus(tasks: readonly Task[], today: string) {
  return tasks.filter(task => {
    const scheduled = task.due === today ||
      (!!task.startDate && task.startDate <= today && (!task.due || task.due >= today));
    if (!scheduled || !task.completed) return scheduled;
    // 没有截止日的任务完成后，不再每天占用重点位置。
    if (!task.completedAt) return task.due === today;
    return formatDate(new Date(task.completedAt)) === today;
  });
}

export function focusSchedule(task: Task, today: string): string {
  if (task.completed) return "已完成";
  if (task.due === today) return task.dueTime || "今天截止";
  if (task.startDate === today) return "今天开始";
  return task.due ? task.due.slice(5).replace("-", "/") + " 截止" : "进行中";
}

const actions = { note_created: "新建", note_edited: "更新", task_completed: "完成", task_reopened: "重开", file_opened: "打开" };

export function recentActivity(entries: readonly ActivityDetailEntry[], tasks: readonly Task[]) {
  const events = entries.filter(entry => !entry.automated).sort((a, b) => b.lastAt - a.lastAt).slice(0, 5);
  return events.map(entry => {
    const parts = entry.path.split("/");
    const name = parts.pop() || entry.projectName || entry.path;
    const isTask = entry.type === "task_completed" || entry.type === "task_reopened";
    const task = isTask && entry.taskId ? tasks.find(item => item.id === entry.taskId &&
      (entry.projectId && item.projectId ? item.projectId === entry.projectId : item.projectPath === entry.path)) : undefined;
    let subject = task?.text || name;
    if (!isTask) {
      // 只补足区分同名笔记所需的目录层级。
      let suffix = name;
      while (parts.length && events.some(other => other.path !== entry.path &&
        (other.path === suffix || other.path.endsWith("/" + suffix)))) {
        suffix = parts.pop() + "/" + suffix;
      }
      subject = suffix.replace(/\.md$/i, "").split("/").join(" / ");
    }
    return { entry, action: actions[entry.type], subject };
  });
}
