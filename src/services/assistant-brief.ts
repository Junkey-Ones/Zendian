import {findProjectHomeFile} from "../homepage/services/ProjectHomeFileResolver";
import { canStart, planningDeadline } from "./task-flow";
import type { App } from "obsidian";
import type { Task } from "./TaskSyncService";
import { formatDate } from "../utils/date";
import { isPortableProjectPath } from "../utils/project-path";

export interface BriefInput {
  projectPath: string;
  expectedProjectId: string;
  progress: string;
  blocker: string;
  next: string;
  reason: string;
  source: string;
  suggestedDate?: string;
}

export interface ProjectBrief extends BriefInput {
  acceptedAt: number;
  sourceMtime: number;
  expired?: boolean;
  home?: {path:string;mtime:number;size:number};
  sources?: Array<{path:string;mtime:number}>;
  window?:string;
  feedback?:"later"|"dismissed";
  baseline?:{done:string[];stages:string[];milestones:string[];questions:string[]};
}

function key(id: string): string {
  return "zendian:brief:v1:" + id;
}

export function validateBrief(app: App, input: BriefInput, now = Date.now()): ProjectBrief {
  const { projectPath, expectedProjectId, source, suggestedDate } = input;
  if (!isPortableProjectPath(projectPath) || !expectedProjectId || !isPortableProjectPath(source) ||
      !source.startsWith(projectPath + "/") || !source.endsWith(".md")) throw Error("依据必须是当前项目内的 Markdown 笔记");
  const file = app.vault.getFileByPath(source);
  if (!file || file.path !== source) throw Error("找不到依据笔记");
  if (suggestedDate !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(suggestedDate) ||
    formatDate(new Date(suggestedDate + "T12:00:00")) !== suggestedDate)) throw Error("建议日期无效");
  function field(s: string): string {
    if (typeof s !== "string" || !s.trim() || s.length > 350 || /[\r\n]/.test(s)) throw Error("简报各项应为 1–350 字单行文本");
    return s.trim();
  }
  const home=typeof app.vault.getAbstractFileByPath==="function" ? findProjectHomeFile(app,projectPath) : null;
  return { home:home?{path:home.path,mtime:home.stat.mtime,size:home.stat.size}:undefined,
    window:"v2/"+formatDate(new Date()),projectPath, expectedProjectId, source, suggestedDate, progress: field(input.progress),
    blocker: field(input.blocker), next: field(input.next), reason: field(input.reason),
    sourceMtime: file.stat.mtime, acceptedAt: now };
}

/** A matching title can rule out a suggestion, never authorize a write. */
export function validateNextAction(brief:Pick<BriefInput,"next"|"suggestedDate">,tasks:readonly Task[],today:string) {
  if(brief.suggestedDate && brief.suggestedDate<today) throw Error("建议开始日不能早于今天");
  const matches=tasks.filter(t=>t.text.trim()===brief.next.trim());
  if(matches.length>1) throw Error("同名任务无法确定，请先区分任务");
  const task=matches[0];
  if(!task) return;
  if(task.completed || !canStart(task) || task.state==="question") throw Error("建议任务已完成或需要先协调");
  const limit=planningDeadline(task).day;
  if(brief.suggestedDate && ((limit && brief.suggestedDate>limit) ||
    (task.startDate && brief.suggestedDate!==task.startDate))) throw Error("建议日期与已有安排或前置期限冲突");
}

export function readBrief(app: App, path: string, id?: string | null): ProjectBrief | null {
  if (!id || !app.loadLocalStorage) return null;
  const b = app.loadLocalStorage(key(id)) as ProjectBrief | null;
  if (b && b.expectedProjectId === id && !briefIds(app).has(id) && app.saveLocalStorage) {
    app.saveLocalStorage("zendian:brief:ids", [...briefIds(app), id]);
    indexes.get(app)?.update(id,b);
  }
  if (!b || b.expired || b.projectPath !== path || b.expectedProjectId !== id || !Number.isFinite(b.acceptedAt)) return null;
  try {
    const current = validateBrief(app, b, b.acceptedAt);
    if(current.sourceMtime!==b.sourceMtime || current.window!==b.window ||
      current.home?.path!==b.home?.path || current.home?.mtime!==b.home?.mtime || current.home?.size!==b.home?.size ||
      b.sources?.some(s=>!s.path.startsWith(path+"/") || app.vault.getFileByPath(s.path)?.stat.mtime!==s.mtime)) return null;
    return {...current,sources:b.sources,feedback:b.feedback,baseline:b.baseline};
  } catch { return null; }
}

export function workDelta(app:App,data:import("../homepage/types").ProjectConsoleData,tasks:readonly Task[],path:string){
  const prior=app.loadLocalStorage(key(data.projectId!)) as ProjectBrief|null;
  const prev=prior?.expectedProjectId===data.projectId && prior?.projectPath===path?prior.baseline:undefined;
  const done=tasks.filter(t=>t.completed && t.id);
  const stages=data.researchStages?.filter(s=>s.state==="current")??[];
  const milestones=data.timeline?.milestones.filter(m=>m.completed)??[];
  const questions=data.researchQuestions?.filter(q=>q.status==="open"||q.status==="verifying")??[];
  const within=[done,stages,milestones,questions].every(rows=>rows.length<=300);
  const baseline=within?{done:done.map(t=>t.id),stages:stages.map(s=>s.id),milestones:milestones.map(m=>m.id),questions:questions.map(q=>q.id)}:undefined;
  const changes=prev && baseline?{
    since:prior?.acceptedAt,
    newlyMarkedDone:done.filter(t=>!prev.done.includes(t.id)).slice(0,5).map(t=>t.text.slice(0,100)),
    newlyCurrent:stages.filter(s=>!prev.stages.includes(s.id)).map(s=>s.label.slice(0,100)).slice(0,3),
    newlyMarkedMilestones:milestones.filter(m=>!prev.milestones.includes(m.id)).slice(0,3).map(m=>m.name.slice(0,100)),
    newlyOpen:questions.filter(q=>!prev.questions.includes(q.id)).slice(0,3).map(q=>q.text.slice(0,100))
  }:undefined;
  return {baseline,changes};
}

export function saveBrief(app: App, id: string, brief: ProjectBrief | null): void {
  const ids = briefIds(app);
  if (brief) ids.add(id);
  else ids.delete(id);
  app.saveLocalStorage("zendian:brief:ids", [...ids]);
  app.saveLocalStorage(key(id), brief);
  indexes.get(app)?.update(id,brief);
}

const weights = { urgent: 4, high: 3, medium: 2, low: 1 };

/** Local calendar dates, no UTC conversion or inference of personal availability. */
type PlanningTask = Pick<Task, "chainLimit" | "state" | "blockedBy" | "completed" | "startDate" | "due" | "dueTime" | "priority">;
export function planWeek<T extends PlanningTask>(tasks: readonly T[], today: string, unavailable: readonly string[] = []) {
  const pending = tasks.filter(t => !t.completed);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today + "T12:00:00");
    date.setDate(date.getDate() + i);
    const day = formatDate(date);
    const scheduled = pending.filter(t => (t.startDate || t.due || "9999") <= day && (t.due || t.startDate || "") >= day).length;
    return { day, scheduled, deadlines: pending.filter(t => t.due === day).length, unavailable: unavailable.includes(day) };
  });
  const weight = (t: T) => weights[t.priority ?? "medium"];
  const urgency = (t: T) => {
    const {day} = planningDeadline(t);
    return day === today ? 6 : t.priority === "urgent" ? 5 :
      day && day < today ? 4 : day && day <= week[2].day ? 3 :
      t.startDate && t.startDate <= today ? 2 : day && day <= week[6].day ? 1 :
      t.priority === "high" || t.state === "doing" || t.state === "important" ? 0 : -1;
  };
  const compare = (a: T, b: T) => {
    const x = planningDeadline(a), y = planningDeadline(b);
    return urgency(b) - urgency(a) ||
      (x.day === today && y.day === today ? (x.time || "24:00").localeCompare(y.time || "24:00") : 0) ||
      weight(b) - weight(a) || (x.day || "9999").localeCompare(y.day || "9999");
  };
  const ranked = pending.filter(t => canStart(t) && t.state !== "question" && (!t.startDate || t.startDate <= today || (t.due && t.due <= today)))
    .sort(compare);
  const risks = pending.filter(t => {
    const {day,source} = planningDeadline(t);
    return day && ((source && t.startDate && t.startDate > day) ||
      (day <= week[6].day && (t.state === "waiting" || !!t.blockedBy?.length)));
  }).sort(compare);
  const load = new Map(week.map(d => [d.day, d.scheduled]));
  const suggestions = ranked.slice(0, 3).map(task => {
    const {day: limit, source} = planningDeadline(task);
    const overdue = !!limit && limit < today;
    const reason = source ? "前置于「" + source.title + "」 · " + source.day +
      (source.time ? " " + source.time : "") + (source.kind === "start" ? " 开始" : " 截止") :
      overdue ? "已逾期 " + task.due : task.due === today ? "今天截止 " + (task.dueTime || "") :
      task.priority === "urgent" ? "紧急" : task.due ? task.due + " 截止" : task.startDate ? "已开始" : "尚未排期";
    const options = week.filter(d => !d.unavailable && (!limit || d.day <= limit));
    const cost = (day: string) => load.get(day)! - Number(task.due === day);
    if (!source && task.priority !== "urgent") options.sort((a,b) => cost(a.day) - cost(b.day));
    const conflict = !options.length && !overdue && !task.startDate;
    const suggestStart = !task.startDate && !overdue && !conflict;
    const day = suggestStart ? options[0].day : today;
    const scheduled = week.find(d => d.day === day)!.scheduled;
    // A proposed start adds work on every day through the original deadline.
    if (suggestStart) for (const d of week) {
      if (d.day >= day && (task.due ? d.day < task.due : d.day === day)) load.set(d.day, load.get(d.day)! + 1);
    }
    return { task, day, reason: reason.trim(), scheduled, suggestStart, conflict };
  });
  return { week, suggestions, risks, overdue: pending.filter(t => t.due && t.due < today).length, ranked };
}

export function agendaSuggestions<T extends PlanningTask>(tasks: readonly T[], today: string) {
  return planWeek(tasks, today).suggestions;
}

/** Keep the same bounded planning fields for local drafts and external agents. */
export function planningContext(data: import("../homepage/types").ProjectConsoleData) {
  return {
    name: data.name, type: data.type, status: data.status, deadline: data.metadata?.deadline,
    priority: data.metadata?.priority,
    memory: data.workMemory?.filter(m=>!m.source).slice(-6).map(({state,text,updatedAt})=>({state,text,updatedAt})),
    stages: data.researchStages?.slice(0, 12).map(({label, state}) => ({label, state})),
    questions: data.researchQuestions?.filter(q => q.status === "open" || q.status === "verifying")
      .slice(0, 10).map(({text, status}) => ({text, status})),
    milestones: data.milestones?.filter(m => !m.completed).slice(0, 12).map(({title, deadline}) => ({title, deadline})),
    timeline: data.timeline?.milestones?.filter(m => !m.completed).slice(0, 12)
      .map(({name, date, progress}) => ({name, date, progress})),
    deliverables: data.deliverables?.slice(0, 12).map(({name, status}) => ({name, status})),
    taskCount: data.tasks.length, completedCount: data.tasks.filter(t => t.completed).length,
  };
}

/** Ignore undated routine backlog. Break equal priorities by identity, not file mtime. */
export function projectDecision<T extends PlanningTask & Pick<Task,"projectId"|"projectPath"|"id">>(tasks: readonly T[], today: string, unavailable: string[] = []) {
  const stable = tasks.slice().sort((a,b) =>
    (a.projectId || a.projectPath).localeCompare(b.projectId || b.projectPath) || a.id.localeCompare(b.id));
  const plan = planWeek(stable,today,unavailable);
  const action = plan.suggestions.find(({task}) => {
    const {day} = planningDeadline(task);
    return (day && day <= plan.week[6].day) || (task.startDate && task.startDate <= today) ||
      task.priority === "urgent" || task.priority === "high" || task.state === "doing" || task.state === "important";
  });
  const risk = plan.risks[0];
  if (action) {
    const {task,reason,conflict} = action;
    const why = !planningDeadline(task).source && task.startDate === today && task.due !== today ? "计划今天开始" : reason !== "尚未排期" ? reason : task.priority === "high" ? "有高优先级任务尚未安排" :
      task.state === "doing" ? "有正在进行的工作" : "有标记为重点的任务";
    return {plan,task,why:conflict ? why + "，需协调开工日" : why, coordinate:conflict};
  }
  if (risk) return {plan,task:risk,why:risk.blockedBy?.length ? "需先协调前置任务「" + risk.blockedBy[0] + "」" :
    risk.state === "waiting" ? "临近节点，任务仍在等待" : "开工日期晚于后续任务安排", coordinate:true};
  return {plan,task:null,why:"暂无明确优先项目",coordinate:false};
}

function briefIds(app: App): Set<string> {
  const ids = app.loadLocalStorage?.("zendian:brief:ids");
  return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === "string") : []);
}

export function hasStoredBrief(app: App, id: string): boolean {
  return !!app.loadLocalStorage?.(key(id));
}

/** Never adopt another project's evidence. Tombstone removed sources even if a
 * replacement later arrives with the same path and modification timestamp. */
export function changeBriefSource(app: App, oldPath: string, newPath?: string, ids=briefIds(app)): string[] {
  const affected: string[] = [];
  for (const id of ids) {
    const b = app.loadLocalStorage(key(id)) as ProjectBrief | null;
    if (!b || b.expired || b.expectedProjectId !== id || typeof b.source !== "string") continue;
    const matches=(p:string)=>p===oldPath || p.startsWith(oldPath+"/");
    if (![b.source,b.home?.path??"",...(b.sources??[]).map(x=>x.path)].some(matches)) continue;
    const move=(p:string)=>newPath&&matches(p)?newPath+p.slice(oldPath.length):p;
    const projectPath=move(b.projectPath),source=move(b.source);
    const sources=b.sources?.map(s=>({...s,path:move(s.path)}));
    const home=b.home && {...b.home,path:move(b.home.path)};
    const valid=newPath && [ ...(sources??[]),{path:source,mtime:b.sourceMtime} ].every(x=>
      x.path.startsWith(projectPath+"/") && isPortableProjectPath(x.path) && x.path.endsWith(".md") &&
      app.vault.getFileByPath(x.path)?.stat.mtime===x.mtime) &&
      (!home||app.vault.getFileByPath(home.path)?.stat.mtime===home.mtime);
    if(valid && oldPath===newPath) continue;
    app.saveLocalStorage(key(id), valid ? {...b,source,projectPath,sources,home} : {...b,expired:true});
    affected.push(b.projectPath);
  }
  return affected;
}

const indexes=new WeakMap<App,{update:(id:string,b:ProjectBrief|null)=>void}>();
/** Derived reverse links only. No note body, and no scan on vault initialization. */
export function watchBriefs(app:App,refresh:(path:string)=>void){
  const paths=new Map<string,Set<string>>(), refs=new Map<string,string[]>();
  const pending=new Set<string>();
  let timer:ReturnType<typeof setTimeout>|undefined;
  function update(id:string,b:ProjectBrief|null){
    for(const p of refs.get(id)??[]){
      const ids=paths.get(p);
      ids?.delete(id);
      if(!ids?.size) paths.delete(p);
    }
    refs.delete(id);
    if(!b||b.expired||typeof b.source!=="string"||!Array.isArray(b.sources??[])) return;
    const files=[b.source,...(b.sources??[]).map(x=>x.path)];
    if(b.home) files.push(b.home.path);
    refs.set(id,files);
    for(const p of files){
      if(!paths.has(p)) paths.set(p,new Set());
      paths.get(p)!.add(id);
    }
  }
  indexes.set(app,{update});
  const reload=(id:string)=>update(id,app.loadLocalStorage(key(id)));
  for(const id of briefIds(app)) reload(id);
  function change(path:string,next?:string){
    const ids=new Set(paths.get(path));
    if(path!==next) for(const [p,set] of paths) if(p.startsWith(path+"/")) for(const id of set) ids.add(id);
    if(!ids.size) return;
    const affected=changeBriefSource(app,path,next,ids);
    if(!affected.length) return;
    for(const id of ids) reload(id);
    for(const p of affected) pending.add(p);
    if(timer===undefined) timer=setTimeout(()=>{
      timer=undefined;
      for(const p of pending) refresh(p);
      pending.clear();
    },180);
  }
  return {change,dispose:()=>{clearTimeout(timer);indexes.delete(app);pending.clear();}};
}
