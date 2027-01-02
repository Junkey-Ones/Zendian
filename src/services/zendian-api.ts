import type {MemoryQuery} from "./memory-search";
import type {LocalMemoryReader,LocalMemoryPage} from "./memory-center";
import {projectRecords,type RecordLease,type RecordRequest} from "./project-records";
import { taskChain, flowError, isTaskState, taskMarks, type FlowFields } from "./task-flow";
import { isTaskScheduleValid } from "./task-schedule";
import { validateNextAction, projectDecision, validateBrief, saveBrief, type BriefInput } from "./assistant-brief";
/**
 * ZENdianAPI v1 — 面向 Claudian 与外部协作工具的版本化受控接口。
 *
 * 设计原则：
 * 1. 所有方法在每次调用时实时读取最新 aiBridge 权限配置（默认拒绝 / fail-closed）。
 * 2. 永久不提供文件或目录删除接口。
 * 3. 写入操作复用既有 ProjectRegistry / TaskSyncService / project-tag-service 与并发锁。
 * 4. 所有查询结果均返回纯数据快照（不包含可变内部缓存引用）。
 */

import { runNoteAction, type NoteAction, type NoteRequest } from "./vault-assistant";
import type { App } from "obsidian";
import type { AiBridgeScope, AiBridgeSettings } from "../types/settings.types";
import type { Task, TaskPriority, TaskSyncService } from "./TaskSyncService";
import { ProjectRegistry } from "../homepage/services/ProjectRegistry";
import {
  applyProjectTagChanges,
  previewProjectTagChanges,
  type ProjectTagApplyResult,
  type ProjectTagPlan,
} from "../homepage/services/project-tag-service";
import {
  parseAiCommand,
  probeClaudianBridge,
  type AiCommandPlan,
  type AiProjectOption,
  type ClaudianBridgeProbe,
} from "./claudian-bridge-service";
import { formatDate } from "../utils/date";

export interface ApiResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface ApiCapabilities {
  stewardVersion: 1;
  allowSearchGlobalMemory?:boolean;
  version: 1;
  scope: AiBridgeScope;
  allowReadProject: boolean;
  allowManageProject: boolean;
  allowManageTasks: boolean;
  allowMaintainTags: boolean;
  confirmTaskWrites: boolean;
  allowReadNotes: boolean;
  allowEditNotes: boolean;
  deleteFilesAllowed: false;
  currentProjectPath: string | null;
  claudian: ClaudianBridgeProbe;
  methods: readonly string[];
}

export interface ApiProjectSummary {
  projectId: string | null;
  name: string;
  path: string;
  type: string;
  status: string;
  archived: boolean;
  updatedAt: string | null;
}

export interface ApiTaskQueryOptions {
  projectPath?: string;
  projectId?: string;
  completed?: boolean;
  unscheduled?: boolean;
  overdue?: boolean;
  priority?: TaskPriority;
  keyword?: string;
  limit?: number;
}

export interface ApiTaskItem extends FlowFields {
  subtasks?: Task["subtasks"];
  chainLimit?: import("./task-flow").ChainLimit;
  blockedBy?: string[];
  successors?: string[];
  progress?: number;
  id: string;
  projectPath: string;
  projectName: string;
  projectId: string | null;
  text: string;
  completed: boolean;
  startDate?: string;
  due?: string;
  dueTime?: string;
  priority: TaskPriority;
  tags?: string[];
  notes?: string;
}

export interface ApiCreateTaskOptions extends FlowFields {
  subtasks?: Task["subtasks"];
  projectPath: string;
  expectedProjectId?: string | null;
  text: string;
  startDate?: string;
  due?: string;
  dueTime?: string;
  priority?: TaskPriority;
  tags?: string[];
  notes?: string;
  requestId?: string;
}

export interface ApiCompleteTaskOptions {
  projectPath: string;
  taskId: string;
  expectedProjectId?: string | null;
  completed?: boolean;
}

export interface ApiUpdateTaskOptions extends FlowFields {
  subtasks?: Task["subtasks"];
  projectPath: string;
  taskId: string;
  expectedProjectId?: string | null;
  text?: string;
  startDate?: string;
  due?: string;
  dueTime?: string;
  priority?: TaskPriority;
  tags?: string[];
  notes?: string;
}

export interface ZENdianAPIV1 {
  readonly version: 1;
  getCapabilities(): ApiCapabilities;
  searchMemory(input:MemoryQuery):Promise<ApiResult>;
  getStewardContext(input:Pick<RecordRequest,"projectPath"|"expectedProjectId">):Promise<ApiResult>;
  getProjectSnapshot(input:RecordRequest):Promise<ApiResult>;
  previewProjectChange(input:RecordRequest,lease?:RecordLease):Promise<ApiResult>;
  commitProjectChange(input:RecordRequest,lease?:RecordLease):Promise<ApiResult>;
  notes(action: NoteAction, options: NoteRequest): Promise<ApiResult>;
  getTaskChain(options: { projectPath: string; taskId: string }): Promise<ApiResult>;
  getAgenda(options?: { unavailable?: string[] }): Promise<ApiResult>;
  publishBrief(options: BriefInput & { sourceMtime: number }): Promise<ApiResult>;
  projectReport(options: { projectPath: string; report: string }): Promise<ApiResult>;
  listProjects(options?: { includeArchived?: boolean }): Promise<ApiResult<ApiProjectSummary[]>>;
  queryTasks(options?: ApiTaskQueryOptions): Promise<ApiResult<ApiTaskItem[]>>;
  getUnscheduledTasks(options?: { projectPath?: string; limit?: number }): Promise<ApiResult<ApiTaskItem[]>>;
  getStaleProjects(options?: { days?: number }): Promise<ApiResult<Array<ApiProjectSummary & { idleDays: number }>>>;
  previewCommand(input: string, options?: { currentProjectPath?: string | null }): Promise<ApiResult<AiCommandPlan>>;
  createTask(options: ApiCreateTaskOptions): Promise<ApiResult<{ created: boolean; duplicateSkipped?: boolean; message: string }>>;
  completeTask(options: ApiCompleteTaskOptions): Promise<ApiResult<{ completed: boolean; taskText: string }>>;
  updateTask(options: ApiUpdateTaskOptions): Promise<ApiResult<{ taskId: string; text: string }>>;
  previewTags(options: { projectPath: string; addTag?: string; removeTag?: string }): Promise<ApiResult<ProjectTagPlan>>;
  applyTags(options: { plan: ProjectTagPlan; excludedPaths?: string[] }): Promise<ApiResult<ProjectTagApplyResult>>;
}

export interface CreateZENdianAPIOptions {
  globalMemoryGranted?:()=>boolean;
  searchExternalMemory?:(input:MemoryQuery)=>Promise<ApiResult>;
  bindLocalMemory?:(read:LocalMemoryReader)=>void;
  autonomousRecords?:WeakSet<object>;
  app: App;
  getAiSettings: () => AiBridgeSettings;
  getCurrentProjectPath?: () => string | null;
  taskSyncService: Pick<TaskSyncService, "getTasks" | "addTask" | "toggleTask" | "updateTask"> & Partial<Pick<TaskSyncService,"logCompletion">>;
  listRawProjects?: () => Promise<ApiProjectSummary[]>;
  now?: () => Date;
  onBrief?: (path: string) => void;
  report?: (path: string, report: string) => Promise<unknown>;
  isActive?: () => boolean;
  confirmTaskWrite?: (title: string, message: string, signal?:AbortSignal) => Promise<boolean>;
}

const API_METHODS = Object.freeze([
  "getCapabilities", "searchMemory", "getStewardContext", "getProjectSnapshot", "previewProjectChange", "commitProjectChange",
  "listProjects",
  "notes",
  "projectReport",
  "getTaskChain",
  "getAgenda",
  "publishBrief",
  "queryTasks",
  "getUnscheduledTasks",
  "getStaleProjects",
  "previewCommand",
  "createTask",
  "completeTask",
  "updateTask",
  "previewTags",
  "applyTags",
] as const);

const inFlightCreateIds = new Set<string>();
const projectCreateLocks = new Map<string, Promise<unknown>>();

function normalizePath(raw: string | null | undefined): string {
  return (raw || "").replace(/\\/g, "/").replace(/\/+$/, "");
}

function isValidYmd(ymd: string | undefined): boolean {
  if (!ymd) return true;
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d, 12);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

async function runWithProjectLock<T>(projectPath: string, fn: () => Promise<T>): Promise<T> {
  const key = normalizePath(projectPath);
  const prev = projectCreateLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current, () => current);
  projectCreateLocks.set(key, chained);
  try {
    await prev.catch(() => undefined);
    return await fn();
  } finally {
    release();
    if (projectCreateLocks.get(key) === chained) {
      projectCreateLocks.delete(key);
    }
  }
}

export function createZENdianAPI(deps: CreateZENdianAPIOptions): ZENdianAPIV1 {
  const getNow = () => (deps.now ? deps.now() : new Date());

  const readProjectsInternal = async (writePath?: string): Promise<ApiProjectSummary[]> => {
    if (deps.listRawProjects) {
      const list = await deps.listRawProjects();
      return list.map((p) => ({ ...p }));
    }
    const discovery = await new ProjectRegistry(deps.app).discover();
    if (writePath) {
      const contains = (folder: string) => !!folder && folder !== "/" && writePath.startsWith(folder + "/");
      const invalid = discovery.projects.some(p => contains(p.folderPath) && !["ready", "legacy"].includes(p.state));
      const damaged = discovery.errors.some(home => {
        const folder = home.split("/").slice(0, -1);
        if (folder[folder.length - 1] === "00 控制台") folder.pop();
        return contains(folder.join("/"));
      });
      if (invalid || damaged) throw Error("项目身份不明确或项目文件损坏");
    }
    return discovery.projects
      .filter((p) => p.state === "ready" || p.state === "legacy")
      .map((p) => ({
        projectId: p.projectId ?? null,
        name: p.name || p.folderPath.split("/").pop() || p.folderPath,
        path: normalizePath(p.folderPath),
        type: p.data?.type || "generic",
        status: p.data?.status || "active",
        archived: Boolean(p.data?.archived),
        updatedAt: p.data?.updatedAt || null,
      }));
  };

  const invalidScope = (): ApiResult<never> | null => {
    if (deps.isActive && !deps.isActive()) return { ok: false, error: "插件已卸载，请重新连接" };
    if (!["current-project", "all-projects", "readonly"].includes(deps.getAiSettings().scope)) {
      return { ok: false, error: "授权范围无效" };
    }
    return null;
  };

  const checkReadAllowed = (targetPath?: string): ApiResult<never> | null => {
    const invalid = invalidScope();
    if (invalid) return invalid;
    const s = deps.getAiSettings();
    if (!s.allowReadProject) {
      return { ok: false, error: "未开启「读取项目资料」权限" };
    }
    if (s.scope === "current-project" && targetPath !== undefined) {
      const current = normalizePath(deps.getCurrentProjectPath?.());
      if (!current) {
        return { ok: false, error: "授权范围为「仅当前项目」，但当前无明确活动项目，已拒绝读取" };
      }
      if (normalizePath(targetPath) !== current) {
        return { ok: false, error: "授权范围为「仅当前项目」，已阻止跨项目读取" };
      }
    }
    return null;
  };

  /** 当授权范围为 current-project 时，过滤可读取的项目集合 */
  const scopeReadableProjects = (projects: ApiProjectSummary[]): ApiResult<ApiProjectSummary[]> => {
    const denied = checkReadAllowed();
    if (denied) return denied;
    const s = deps.getAiSettings();
    if (s.scope !== "current-project") return { ok: true, data: projects };
    const current = normalizePath(deps.getCurrentProjectPath?.());
    if (!current) {
      return { ok: false, error: "授权范围为「仅当前项目」，但当前无明确活动项目，已拒绝读取" };
    }
    return { ok: true, data: projects.filter((p) => normalizePath(p.path) === current) };
  };

  const checkWriteScope = (targetPath: string, perm: "tasks" | "tags"): ApiResult<never> | null => {
    const invalid = invalidScope();
    if (invalid) return invalid;
    const s = deps.getAiSettings();
    if (s.scope === "readonly") {
      return { ok: false, error: "当前处于「只读模式」，已阻止写入操作" };
    }
    if (perm === "tasks" && !s.allowManageTasks) {
      return { ok: false, error: "未开启「创建/管理任务」权限" };
    }
    if (perm === "tags" && !s.allowMaintainTags) {
      return { ok: false, error: "未开启「维护 Markdown 标签」权限" };
    }
    const normalizedTarget = normalizePath(targetPath);
    if (!normalizedTarget) {
      return { ok: false, error: "缺少目标项目路径" };
    }
    if (s.scope === "current-project") {
      const current = normalizePath(deps.getCurrentProjectPath?.());
      if (!current) {
        return { ok: false, error: "授权范围为「仅当前项目」，但当前无明确活动项目，已拒绝写入" };
      }
      if (normalizedTarget !== current) {
        return { ok: false, error: "授权范围为「仅当前项目」，已阻止跨项目写入" };
      }
    }
    return null;
  };

  const resolveProjectOrError = async (
    targetPath: string,
    expectedProjectId?: string | null,
  ): Promise<ApiResult<ApiProjectSummary>> => {
    const normalized = normalizePath(targetPath);
    const projects = await readProjectsInternal();
    const project = projects.find((p) => normalizePath(p.path) === normalized);
    if (!project) {
      return { ok: false, error: `未找到项目：${normalized}` };
    }
    if (project.archived) {
      return { ok: false, error: `项目「${project.name}」已归档冻结，无法写入` };
    }
    if (expectedProjectId !== undefined && expectedProjectId !== null && (project.projectId ?? null) !== expectedProjectId) {
      return { ok: false, error: `项目「${project.name}」身份不匹配，可能已被移动或替换` };
    }
    return { ok: true, data: project };
  };

  const authorizeTask = async (
    project: ApiProjectSummary, action: string,
    options: ApiCreateTaskOptions | ApiUpdateTaskOptions | ApiCompleteTaskOptions,
    task?: Task,
  ): Promise<ApiResult<never> | null> => {
    const denied = checkWriteScope(project.path, "tasks");
    if (denied) return denied;
    const patch = options as ApiUpdateTaskOptions;
    if (patch.state !== undefined && !isTaskState(patch.state)) return { ok: false, error: "无效任务状态" };
    if (patch.subtasks !== undefined && (!Array.isArray(patch.subtasks) || patch.subtasks.some(s =>
      typeof s?.text !== "string" || !s.text.trim() || typeof s.completed !== "boolean"))) return { ok:false, error:"无效子任务" };
    const all = await deps.taskSyncService.getTasks(project.path);
    const issue = flowError(all, { id: task?.id, text: patch.text ?? task?.text ?? "",
      completed: "completed" in options ? !!options.completed : !!task?.completed,
      requires: patch.requires ?? task?.requires, subtasks: patch.subtasks ?? task?.subtasks });
    if (issue) return { ok: false, error: issue };
    if (!deps.confirmTaskWrite) return null;
    const readDenied = checkReadAllowed(project.path);
    if (readDenied) return readDenied;
    const fields = [
      ["text", "名称"], ["startDate", "开始"], ["due", "截止"], ["dueTime", "时间"],
      ["priority", "优先级"], ["tags", "标签"], ["notes", "备注"],
    ] as const;
    const details = fields.flatMap(([key, label]) => {
      if (!Object.prototype.hasOwnProperty.call(options, key)) return [];
      const value = (options as ApiUpdateTaskOptions)[key];
      return [label + "：" + (Array.isArray(value) ? value.join("、") : value || "清空")];
    });
    if (patch.state) details.push("状态：" + taskMarks[patch.state][1]);
    if (patch.requires) details.push("前置任务：" + (patch.requires.map(id => all.find(t => t.id === id)?.text + " (" + id + ")").join("、") || "清空"));
    if (patch.subtasks) details.push("替换子任务清单：" + (patch.subtasks.map(s => "\n" + (s.completed ? "☑ " : "☐ ") + s.text).join("") || "清空"));
    const message = ["项目：" + project.path, ...(task ? ["任务：" + task.text, "ID：" + task.id] : []), ...details].join("\n");
    if (!await deps.confirmTaskWrite(action, message)) return { ok: false, error: "用户取消了操作" };
    const after = checkWriteScope(project.path, "tasks");
    if (after) return after;
    const checked = await resolveProjectOrError(project.path, project.projectId);
    if (!checked.ok) return { ok: false, error: checked.error };
    if (task) {
      const latest = (await deps.taskSyncService.getTasks(project.path)).find(t => t.id === task.id);
      if (!latest || latest.text !== task.text || latest.completed !== task.completed) {
        return { ok: false, error: "确认期间任务已变化，请重新查询" };
      }
    }
    return checkReadAllowed(project.path) ?? checkWriteScope(project.path, "tasks");
  };

  const toApiTask = (task: Task, project: ApiProjectSummary): ApiTaskItem => ({
    id: task.id,
    projectPath: project.path,
    projectName: project.name,
    projectId: project.projectId,
    text: task.text,
    completed: Boolean(task.completed),
    state: task.state, requires: task.requires?.slice(), subtasks: structuredClone(task.subtasks),
    chainLimit: task.chainLimit && { ...task.chainLimit },
    blockedBy: task.blockedBy?.slice(), successors: task.successors?.slice(), progress: task.progress,
    startDate: task.startDate,
    due: task.due,
    dueTime: task.dueTime,
    priority: task.priority || "medium",
    tags: task.tags ? [...task.tags] : undefined,
    notes: task.notes,
  });

  const records=projectRecords({
    autonomous:lease=>!!deps.autonomousRecords?.has(lease),
    app:deps.app, tasks:path=>deps.taskSyncService.getTasks(path), confirm:deps.confirmTaskWrite,
    manageTasks:path=>!!deps.confirmTaskWrite&&!checkWriteScope(path,"tasks"),
    completed:(path,taskId,id)=>deps.taskSyncService.logCompletion?.(path,taskId,true,id),
    notes:()=>deps.getAiSettings().allowReadNotes===true,
    allowed:(path,write)=>!checkReadAllowed(path)&&(!write||(deps.getAiSettings().scope!=="readonly"&&deps.getAiSettings().allowManageProject===true)),
    resolve:async(path,id)=>(await resolveProjectOrError(path,id)).ok,
  });
  deps.bindLocalMemory?.(async target=>{
    const result=await records("local",target);
    if(!result.ok||!result.data) throw Error("项目不可用或授权已变化");
    return result.data as LocalMemoryPage;
  });
  const api: ZENdianAPIV1 = {
    async searchMemory(input){
      if(!deps.searchExternalMemory||checkReadAllowed())return {ok:false,error:"未开放记忆检索"};
      return deps.searchExternalMemory(input);
    },
    getStewardContext:r=>records("context",r),
    getProjectSnapshot:r=>records("read",r),
    previewProjectChange:(r,lease)=>records("preview",r,lease),
    commitProjectChange:(r,lease)=>records("commit",r,lease),
    version: 1,

    getCapabilities(): ApiCapabilities {
      const s = deps.getAiSettings();
      const active = !invalidScope();
      return {
        version: 1, stewardVersion: 1,
        scope: s.scope,
        allowSearchGlobalMemory:active&&!!s.allowReadProject&&s.scope!=="current-project"&&deps.globalMemoryGranted?.()===true,
        allowReadProject: active && Boolean(s.allowReadProject),
        allowManageProject: active && s.allowReadProject && s.allowManageProject===true && s.scope!=="readonly" && !!deps.confirmTaskWrite,
        allowManageTasks: active && Boolean(s.allowManageTasks) && s.scope !== "readonly",
        allowMaintainTags: active && Boolean(s.allowMaintainTags) && s.scope !== "readonly",
        allowReadNotes: active && s.allowReadNotes === true && s.allowReadProject,
        allowEditNotes: active && s.allowEditNotes === true && s.allowReadNotes === true && s.allowReadProject && s.scope !== "readonly",
        confirmTaskWrites: Boolean(deps.confirmTaskWrite),
        deleteFilesAllowed: false,
        currentProjectPath: active && s.allowReadProject ? normalizePath(deps.getCurrentProjectPath?.()) || null : null,
        claudian: probeClaudianBridge(deps.app),
        methods: API_METHODS,
      };
    },

    async notes(action, options) {
      return runNoteAction({
        app: deps.app, settings: deps.getAiSettings, current: deps.getCurrentProjectPath ?? (() => null),
        active: () => !invalidScope(), projects: readProjectsInternal, confirm: deps.confirmTaskWrite,
      }, action, structuredClone(options));
    },

    async getTaskChain({projectPath,taskId}) {
      if (!normalizePath(projectPath) || !taskId) return {ok:false,error:"请指定项目路径和任务 ID"};
      const result = await api.queryTasks({projectPath});
      if (!result.ok || !result.data) return result;
      const chain = taskChain(result.data, taskId);
      return chain ? {ok:true,data:{projectPath,...chain}} : {ok:false,error:"未找到该任务"};
    },

    async getAgenda({ unavailable = [] } = {}) {
      if (!Array.isArray(unavailable) || unavailable.length > 7 || unavailable.some(day => !day || !isValidYmd(day))) {
        return { ok: false, error: "请提供最多七个有效的不可安排日期" };
      }
      const projects = await api.listProjects();
      if (!projects.ok || !projects.data) return projects;
      const active = new Set(projects.data.filter(p => !p.archived).map(p => p.path));
      const result = await api.queryTasks({ completed: false });
      if (!result.ok || !result.data) return result;
      const today = formatDate(getNow());
      const pending = result.data.filter(t => active.has(t.projectPath));
      const { plan: { week, suggestions, overdue, risks }, task, why, coordinate } = projectDecision(pending, today, unavailable);
      const decision = task ? {projectId:task.projectId,projectPath:task.projectPath,taskId:task.id,why,coordinate} : null;
      return { ok: true, data: { today, pending: pending.length, decision, overdue, week, suggestions, riskCount: risks.length, risks: risks.slice(0,10) } };
    },

    async publishBrief(options) {
      const input = structuredClone(options);
      const path = input.projectPath;
      const canSave = () => !checkReadAllowed(path) && deps.getAiSettings().scope !== "readonly" &&
        deps.getAiSettings().allowReadNotes === true && !!deps.confirmTaskWrite;
      if (!canSave()) return { ok: false, error: "请授权项目笔记读取并退出只读模式" };
      const checked = await resolveProjectOrError(path, input.expectedProjectId);
      if (!checked.ok) return { ok: false, error: checked.error };
      try {
        const b = validateBrief(deps.app, input);
        if (input.sourceMtime !== b.sourceMtime) return { ok: false, error: "请重新读取依据笔记并更新分析" };
        validateNextAction(b,await deps.taskSyncService.getTasks(path),formatDate(getNow()));
        const message = [path, "进展：" + b.progress, "问题：" + b.blocker, "下一步：" + b.next,
          "理由：" + b.reason, "来源：" + b.source, "建议时间：" + (b.suggestedDate || "未指定"),
          "仅在本机展示，不创建任务。"].join("\n");
        if (!canSave() || !await deps.confirmTaskWrite!("保存项目简报", message)) return { ok: false, error: "未确认简报" };
        const latest = await resolveProjectOrError(path, input.expectedProjectId);
        if (!latest.ok || !canSave() || JSON.stringify(validateBrief(deps.app,input,b.acceptedAt))!==JSON.stringify(b)) {
          return { ok: false, error: "依据、授权或项目已变化" };
        }
        saveBrief(deps.app, b.expectedProjectId, b);
        deps.onBrief?.(path);
        return { ok: true, data: { acceptedAt: b.acceptedAt } };
      } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "无法保存简报" }; }
    },

    async projectReport({ projectPath, report }) {
      const denied = checkReadAllowed(projectPath);
      if (denied) return denied;
      const list = await api.listProjects();
      if (!deps.report || !list.data?.some(p => p.path === projectPath)) return { ok: false, error: "项目不可用" };
      try {
        const data = await deps.report(projectPath, report);
        return checkReadAllowed(projectPath) ?? { ok: true, data: structuredClone(data) };
      } catch { return { ok: false, error: "报告不可用" }; }
    },

    async listProjects(options) {
      const denied = checkReadAllowed();
      if (denied) return denied;
      const includeArchived = Boolean(options?.includeArchived);
      const list = await readProjectsInternal();
      const scoped = scopeReadableProjects(includeArchived ? list : list.filter((p) => !p.archived));
      if (!scoped.ok || !scoped.data) return scoped;
      return { ok: true, data: scoped.data };
    },

    async queryTasks(options = {}) {
      const denied = checkReadAllowed(options.projectPath);
      if (denied) return denied;
      const today = formatDate(getNow());
      const projects = await readProjectsInternal();
      const scopedRes = scopeReadableProjects(projects);
      if (!scopedRes.ok || !scopedRes.data) return { ok: false, error: scopedRes.error };
      const targetNorm = options.projectPath ? normalizePath(options.projectPath) : null;
      const scopedProjects = scopedRes.data.filter((p) => {
        if (targetNorm && normalizePath(p.path) !== targetNorm) return false;
        if (options.projectId && (p.projectId ?? null) !== options.projectId) return false;
        return true;
      });

      const keyword = (options.keyword || "").trim().toLowerCase();
      const results: ApiTaskItem[] = [];
      for (const project of scopedProjects) {
        const tasks = await deps.taskSyncService.getTasks(project.path);
        const revoked = checkReadAllowed(project.path);
        if (revoked) return revoked;
        for (const task of tasks) {
          if (options.completed !== undefined && Boolean(task.completed) !== options.completed) continue;
          if (options.priority && (task.priority || "medium") !== options.priority) continue;
          if (options.unscheduled && (task.completed || task.startDate || task.due)) continue;
          if (options.overdue && (task.completed || !task.due || task.due >= today)) continue;
          if (keyword && !`${task.text} ${task.notes || ""} ${(task.tags || []).join(" ")}`.toLowerCase().includes(keyword)) {
            continue;
          }
          results.push(toApiTask(task, project));
        }
      }
      const limit = options.limit && options.limit > 0 ? Math.floor(options.limit) : results.length;
      return { ok: true, data: results.slice(0, limit) };
    },

    async getUnscheduledTasks(options = {}) {
      return api.queryTasks({
        projectPath: options.projectPath,
        completed: false,
        unscheduled: true,
        limit: options.limit,
      });
    },

    async getStaleProjects(options = {}) {
      const denied = checkReadAllowed();
      if (denied) return denied;
      const thresholdDays = options.days && options.days > 0 ? Math.floor(options.days) : 14;
      const nowMs = getNow().getTime();
      const scopedRes = scopeReadableProjects((await readProjectsInternal()).filter((p) => !p.archived));
      if (!scopedRes.ok || !scopedRes.data) return { ok: false, error: scopedRes.error };
      const projects = scopedRes.data;
      const stale: Array<ApiProjectSummary & { idleDays: number }> = [];
      for (const p of projects) {
        if (!p.updatedAt) {
          stale.push({ ...p, idleDays: thresholdDays });
          continue;
        }
        const parsedMs = Date.parse(p.updatedAt);
        if (!Number.isFinite(parsedMs)) continue;
        const idleDays = Math.floor((nowMs - parsedMs) / 86_400_000);
        if (idleDays >= thresholdDays) {
          stale.push({ ...p, idleDays });
        }
      }
      stale.sort((a, b) => b.idleDays - a.idleDays);
      return { ok: true, data: stale };
    },

    async previewCommand(input, options) {
      const denied = checkReadAllowed();
      if (denied) return denied;
      const settings = deps.getAiSettings();
      const allProjects = await readProjectsInternal();
      const scopedRes = scopeReadableProjects(allProjects);
      if (!scopedRes.ok || !scopedRes.data) return { ok: false, error: scopedRes.error };
      const aiProjects: AiProjectOption[] = scopedRes.data.map((p) => ({
        path: p.path,
        name: p.name,
        projectId: p.projectId,
        type: p.type,
        archived: p.archived,
      }));
      // current-project 模式下忽略调用方伪造的 currentProjectPath，一律以宿主真实活动项目为准
      const trustedCurrentPath = normalizePath(deps.getCurrentProjectPath?.());
      const currentPath = settings.scope === "current-project"
        ? trustedCurrentPath
        : normalizePath(options?.currentProjectPath ?? trustedCurrentPath);
      const currentProject = currentPath ? aiProjects.find((p) => p.path === currentPath) ?? null : null;
      const plan = parseAiCommand(input, aiProjects, {
        now: getNow(),
        currentProject,
        settings,
      });
      return { ok: true, data: plan };
    },

    async createTask(options) {
      options = structuredClone(options);
      const scopeErr = checkWriteScope(options.projectPath, "tasks");
      if (scopeErr) return scopeErr;
      const title = (options.text || "").trim();
      if (!title) return { ok: false, error: "任务名称不能为空" };
      if (!isValidYmd(options.startDate) || !isValidYmd(options.due)) {
        return { ok: false, error: "日期格式无效（应为有效 YYYY-MM-DD）" };
      }
      if (options.startDate && options.due && options.due < options.startDate) {
        return { ok: false, error: "截止日期不能早于开始日期" };
      }

      const checked = await resolveProjectOrError(options.projectPath, options.expectedProjectId);
      if (!checked.ok || !checked.data) return { ok: false, error: checked.error };
      const project = checked.data;

      if (!isTaskScheduleValid(options.due, options.dueTime, options.startDate)) {
        return { ok: false, error: "截止时刻需搭配日期，格式为 HH:mm" };
      }
      const reqId = options.requestId?.trim();
      if (reqId && inFlightCreateIds.has(reqId)) {
        return { ok: true, data: { created: false, duplicateSkipped: true, message: "相同请求正在执行，已跳过" } };
      }
      if (reqId) inFlightCreateIds.add(reqId);

      try {
        return await runWithProjectLock(project.path, async () => {
          const existing = await deps.taskSyncService.getTasks(project.path);
          const dup = existing.find(
            (t) =>
              !t.completed &&
              t.text.trim().toLowerCase() === title.toLowerCase() &&
              (t.due || "") === (options.due || ""),
          );
          if (dup) {
            return {
              ok: true,
              data: { created: false, duplicateSkipped: true, message: "已存在相同未完成任务，已幂等跳过" },
            };
          }
          const revoked = await authorizeTask(project, "创建任务", options);
          if (revoked) return revoked;
          const ok = await deps.taskSyncService.addTask(project.path, title, {
            expectedProjectId: project.projectId ?? null,
            created: formatDate(getNow()),
            startDate: options.startDate,
            due: options.due,
            dueTime: options.dueTime,
            priority: options.priority || "medium",
            tags: options.tags,
            notes: options.notes, state: options.state, requires: options.requires, subtasks: options.subtasks,
          });
          if (!ok) {
            return { ok: false, error: `创建任务失败：项目「${project.name}」可能已移动或发生冲突` };
          }
          return {
            ok: true,
            data: { created: true, message: `已在「${project.name}」创建任务「${title}」` },
          };
        });
      } finally {
        if (reqId) inFlightCreateIds.delete(reqId);
      }
    },

    async completeTask(options) {
      options = structuredClone(options);
      const scopeErr = checkWriteScope(options.projectPath, "tasks");
      if (scopeErr) return scopeErr;
      const checked = await resolveProjectOrError(options.projectPath, options.expectedProjectId);
      if (!checked.ok || !checked.data) return { ok: false, error: checked.error };
      const project = checked.data;

      const tasks = await deps.taskSyncService.getTasks(project.path);
      const task = tasks.find((t) => t.id === options.taskId);
      if (!task) return { ok: false, error: `未找到任务：${options.taskId}` };

      const targetCompleted = options.completed ?? true;
      if (Boolean(task.completed) === targetCompleted) {
        return { ok: true, data: { completed: targetCompleted, taskText: task.text } };
      }
      const revoked = await authorizeTask(project, targetCompleted ? "完成任务" : "重新打开任务", options, task);
      if (revoked) return revoked;
      const ok = await deps.taskSyncService.toggleTask(
        project.path,
        task.line,
        task.raw,
        Boolean(task.completed),
        project.projectId ?? null,
      );
      if (!ok) return { ok: false, error: "更新任务状态失败，任务可能已被修改" };
      return { ok: true, data: { completed: targetCompleted, taskText: task.text } };
    },

    async updateTask(options) {
      options = structuredClone(options);
      const scopeErr = checkWriteScope(options.projectPath, "tasks");
      if (scopeErr) return scopeErr;
      if (!isValidYmd(options.startDate) || !isValidYmd(options.due)) {
        return { ok: false, error: "日期格式无效（应为有效 YYYY-MM-DD）" };
      }
      const checked = await resolveProjectOrError(options.projectPath, options.expectedProjectId);
      if (!checked.ok || !checked.data) return { ok: false, error: checked.error };
      const project = checked.data;

      const tasks = await deps.taskSyncService.getTasks(project.path);
      const task = tasks.find((t) => t.id === options.taskId);
      if (!task) return { ok: false, error: `未找到任务：${options.taskId}` };

      const nextText = (options.text ?? task.text).trim();
      if (!nextText) return { ok: false, error: "任务名称不能为空" };
      const nextStart = "startDate" in options ? options.startDate : task.startDate;
      const nextDue = "due" in options ? options.due : task.due;
      if (nextStart && nextDue && nextDue < nextStart) {
        return { ok: false, error: "截止日期不能早于开始日期" };
      }

      const nextTime = "dueTime" in options ? options.dueTime : task.dueTime;
      if (!isTaskScheduleValid(nextDue, nextTime, nextStart)) {
        return { ok: false, error: "任务日期或截止时刻无效" };
      }
      const revoked = await authorizeTask(project, "修改任务", options, task);
      if (revoked) return revoked;
      const ok = await deps.taskSyncService.updateTask(
        project.path,
        task.id,
        {
          text: nextText,
          ...("state" in options ? { state: options.state } : {}),
          ...("requires" in options ? { requires: options.requires } : {}),
          ...("subtasks" in options ? { subtasks: options.subtasks } : {}),
          startDate: nextStart,
          due: nextDue,
          dueTime: nextTime,
          priority: options.priority ?? task.priority,
          tags: options.tags ?? task.tags,
          notes: "notes" in options ? options.notes : task.notes,
        },
        task,
      );
      if (!ok) return { ok: false, error: "修改任务失败，任务或项目可能已被外部修改" };
      return { ok: true, data: { taskId: task.id, text: nextText } };
    },

    async previewTags(options) {
      const denied = checkReadAllowed(options.projectPath);
      if (denied) return denied;
      const checked = await resolveProjectOrError(options.projectPath);
      if (!checked.ok || !checked.data) return { ok: false, error: checked.error };
      const plan = await previewProjectTagChanges(deps.app, checked.data.path, {
        addTag: options.addTag,
        removeTag: options.removeTag,
      });
      return { ok: true, data: plan };
    },

    async applyTags(options) {
      const scopeErr = checkWriteScope(options.plan.projectPath, "tags");
      if (scopeErr) return scopeErr;
      const checked = await resolveProjectOrError(options.plan.projectPath);
      if (!checked.ok || !checked.data) return { ok: false, error: checked.error };
      const applied = await applyProjectTagChanges(deps.app, options.plan, {
        excludedPaths: options.excludedPaths ? new Set(options.excludedPaths) : undefined,
      });
      return { ok: applied.failed.length === 0, data: applied };
    },
  };

  return Object.freeze(api);
}
