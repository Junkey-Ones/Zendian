import type { ProjectConsoleData, ProjectConsoleTask } from "../homepage/types";

export const taskMarks = {
  todo: [" ", "待办"], doing: ["/", "进行中"], waiting: [">", "等待"],
  question: ["?", "待确认"], important: ["!", "重点"], review: ["*", "待复核"],
} as const;
export type TaskState = keyof typeof taskMarks;
export type FlowFields = { state?: TaskState; requires?: string[] };

export function isTaskState(value: unknown): value is TaskState {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(taskMarks, value);
}

type Node = Pick<ProjectConsoleTask, "id" | "text" | "completed" | "requires" | "subtasks">;

/** Walk upstream iteratively. The target may be new or already in the project. */
export function flowError(tasks: readonly Node[], target: Node): string | undefined {
  const index = new Map(tasks.map(t => [t.id, t]));
  const ids = target.requires ?? [];
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) return "前置任务不能重复";
  const stack = [...ids];
  const visited = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === target.id) return "不能把自身或后续任务设为前置任务";
    if (visited.has(id)) continue;
    visited.add(id);
    const source = index.get(id);
    if (!source || !id) return "前置任务不存在，请重新选择";
    if (target.completed && !source.completed) return "请先完成前置任务「" + source.text + "」";
    if (source.requires !== undefined && !Array.isArray(source.requires)) return "前置任务数据异常";
    for (const parent of source.requires ?? []) stack.push(parent);
  }
  if (target.completed && target.subtasks?.some(s => !s.completed)) return "请先完成全部子任务";
  if (!target.completed && tasks.some(t => t.completed && t.requires?.includes(target.id!))) return "请先重新打开已完成的后续任务";
  return undefined;
}

export interface ChainLimit {
  id: string;
  title: string;
  day: string;
  time?: string;
  kind: "start" | "due";
  steps: number;
}

type ChainNode = Node & FlowFields & { id: string; due?: string; dueTime?: string; startDate?: string };
const limitKey = (limit: ChainLimit) => limit.day + "T" + (limit.time ?? "24:00");

/** Per project only. Walk from final tasks toward prerequisites in O(tasks + edges).
 * Never write derived dates into the user's task schedule. */
export function describeFlow<T extends ChainNode>(tasks: T[]) {
  const byId = new Map(tasks.map(t => [t.id,t]));
  const children = new Map<string,T[]>();
  const outstanding = new Map<string,number>();
  const limits = new Map<string,ChainLimit>();
  for (const t of tasks) for (const id of t.requires ?? []) {
    const list = children.get(id) ?? [];
    list.push(t);
    children.set(id,list);
    if (!t.completed) outstanding.set(id, (outstanding.get(id) ?? 0) + 1);
  }
  const queue = tasks.filter(t => !t.completed && !outstanding.has(t.id));
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    const downstream = limits.get(t.id);
    const day = t.startDate || t.due;
    const own: ChainLimit | undefined = day ? {
      id: t.id, title: t.text, day, time: day === t.due ? t.dueTime : undefined,
      kind: t.startDate && t.startDate !== t.due ? "start" : "due", steps: 0,
    } : undefined;
    const earliest = own && (!downstream || limitKey(own) < limitKey(downstream)) ? own : downstream;
    for (const id of t.requires ?? []) {
      const parent = byId.get(id);
      if (!parent || parent.completed) continue;
      const prior = limits.get(id);
      if (earliest && (!prior || limitKey(earliest) < limitKey(prior))) {
        limits.set(id,{ ...earliest, steps: earliest.steps + 1 });
      }
      const count = (outstanding.get(id) ?? 1) - 1;
      outstanding.set(id,count);
      if (!count) queue.push(parent);
    }
  }
  return tasks.map(t => ({
    ...t,
    blockedBy: (t.requires ?? []).filter(id => !byId.get(id)?.completed).map(id => byId.get(id)?.text ?? "缺失任务"),
    successors: (children.get(t.id) ?? []).map(child => child.text),
    chainLimit: limits.get(t.id),
  }));
}

export function planningDeadline(task: { due?: string; dueTime?: string; chainLimit?: ChainLimit }) {
  const limit = task.chainLimit;
  return limit && (!task.due || limitKey(limit) < task.due + "T" + (task.dueTime || "24:00"))
    ? { day: limit.day, time: limit.time, source: limit }
    : { day: task.due, time: task.dueTime, source: undefined };
}

/** Return only connected nodes and direct edges; names are never used for identity. */
export function taskChain(tasks: ChainNode[], id: string) {
  const index = new Map(tasks.map(t => [t.id,t]));
  if (!index.has(id)) return null;
  const children = new Map<string,string[]>();
  for (const t of tasks) for (const key of t.requires ?? []) {
    const list = children.get(key) ?? [];
    list.push(t.id);
    children.set(key,list);
  }
  function collect(reverse: boolean) {
    const seen = new Set([id]);
    const queue = [id];
    for (let i = 0; i < queue.length; i++) {
      const key = queue[i];
      for (const next of (reverse ? index.get(key)?.requires : children.get(key)) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return queue.slice(1);
  }
  const upstream = collect(true), downstream = collect(false);
  const nodes = [...new Set([id,...upstream,...downstream])].map(key => {
    const t = index.get(key);
    if (!t) return {id:key, missing:true};
    const {id,text,completed,state,requires,startDate,due,dueTime} = t;
    return {id,text,completed,state,requires,startDate,due,dueTime};
  });
  const ready = [id,...upstream].filter(key => {
    const t = index.get(key);
    return t && !t.completed && t.state !== "waiting" && t.requires?.every(parent => index.get(parent)?.completed) !== false;
  });
  return {id, upstream, downstream, ready, nodes};
}

export type FlowSummary = FlowFields & Pick<Node,"completed"|"subtasks"> & { blockedBy?: string[]; successors?: string[] };
export function flowLabel(t: FlowSummary): string {
  const parts: string[] = [];
  if (!t.completed && t.blockedBy?.length) parts.push("等待 " + t.blockedBy.join("、"));
  else if (!t.completed && t.state && t.state !== "todo") parts.push(taskMarks[t.state][1]);
  if (t.subtasks?.length) parts.push("子任务 " + t.subtasks.filter(s => s.completed).length + "/" + t.subtasks.length);
  if (t.successors?.length) parts.push("后续 " + t.successors.length);
  return parts.join(" · ");
}

export function completionHint(t: FlowSummary): string | undefined {
  if (t.completed) return;
  if (t.blockedBy?.length) return "请先完成前置任务：" + t.blockedBy.join("、");
  if (t.subtasks?.some(s => !s.completed)) return "请先完成全部子任务";
  return;
}

export function canStart(t: { blockedBy?: string[]; state?: TaskState }): boolean {
  return !t.blockedBy?.length && t.state !== "waiting";
}

/** Shared by TaskSyncService and a confirmed, atomic project handoff. */
export function setCompletion(data: ProjectConsoleData, task: ProjectConsoleTask, completed: boolean) {
  if (task.completed === completed || flowError(data.tasks, { ...task, completed })) return false;
  task.completed = completed;
  task.updatedAt = new Date().toISOString();
  task.completedAt = completed ? task.updatedAt : undefined;
  (data.activity ??= []).push({ id: crypto.randomUUID(), kind: completed ? "task-completed" : "task-reopened",
    taskId: task.id!, text: task.text, timestamp: task.updatedAt });
  return true;
}
