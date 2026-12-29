import {digest,type Envelope,type IsolatedAnalysisV1,type ModelChoice} from "./analysis-envelope";
/**
 * Claudian v1 运行时桥接与受控仓库协作服务（P7）
 *
 * 设计红线：
 * 1. 所有写入必须先解析预览，经用户显式确认后执行；取消即零写入。
 * 2. 删除文件/目录永久禁止（硬编码拦截，不提供开关）。
 * 3. 多项目同名或模糊匹配时强制用户消歧，绝不盲写。
 * 4. 同名未完成任务具备幂等防重校验，避免重复点击写入脏数据。
 * 5. 对接 Claudian（realclaudian）v1 API，受其 allowPluginAPIActions 授权门控。
 */

import { Platform, type App } from "obsidian";
import type { AiBridgeSettings } from "../types/settings.types";
import type { Task, TaskSyncService } from "./TaskSyncService";
import { applyProjectTagChanges, previewProjectTagChanges } from "../homepage/services/project-tag-service";
import { formatDate } from "../utils/date";

export interface ClaudianApiV1 {
  readonly version: 1;
  structuredAnalysis?:IsolatedAnalysisV1;
  listSessionOptions?:()=>Promise<{providers:{provider:string;default?:boolean;models:{id:string;default?:boolean}[]}[]}>;
  getActiveSessionId(): string | null;
  listSessions?: (options?: Record<string, unknown>) => Promise<unknown>;
  openDraft?: (options?: { text?: string; [key: string]: unknown }) => Promise<void>;
  openSession?: (sessionId: string, options?: { focus?: boolean }) => Promise<void>;
  send?: (sessionId: string, options: { text?: string; [key: string]: unknown }) => Promise<unknown>;
}

interface ClaudianPluginHandle {
  manifest?: { version?: string };
  api?: Partial<ClaudianApiV1>;
}

interface ObsidianPluginRegistry {
  getPlugin?: (id: string) => unknown;
  plugins?: Record<string, unknown>;
}

export interface ClaudianBridgeProbe {
  status: "missing" | "no-api" | "unauthorized" | "ready";
  pluginVersion?: string;
  apiVersion?: string;
  activeSessionId?: string | null;
  detail: string;
}

export interface AiProjectOption {
  path: string;
  name: string;
  projectId?: string | null;
  type?: string;
  archived?: boolean;
}

export interface AiCreateTaskPlan {
  kind: "create-task";
  rawInput: string;
  taskTitle: string;
  project: AiProjectOption | null;
  ambiguousProjects: AiProjectOption[];
  due?: string;
  dueTime?: string;
  startDate?: string;
  priority: "urgent" | "high" | "medium" | "low";
  targetFileLabel: string;
  warnings: string[];
}

export interface AiMaintainTagsPlan {
  kind: "maintain-tags";
  rawInput: string;
  project: AiProjectOption | null;
  ambiguousProjects: AiProjectOption[];
  addTag?: string;
  removeTag?: string;
  targetFileLabel: string;
  warnings: string[];
}

export interface AiBlockedPlan {
  kind: "blocked";
  rawInput: string;
  reason: string;
}

export interface AiEmptyPlan {
  kind: "empty";
  rawInput: string;
  hint: string;
}

export type AiCommandPlan = AiCreateTaskPlan | AiMaintainTagsPlan | AiBlockedPlan | AiEmptyPlan;

export interface AiExecutionResult {
  ok: boolean;
  message: string;
  duplicateSkipped?: boolean;
  inFlightSkipped?: boolean;
  tagResult?: {
    updated: number;
    skipped: number;
    conflicts: number;
    failed: Array<{ path: string; reason: string }>;
    skippedItems: Array<{ path: string; reason: string }>;
  };
}

/** 进行中的项目级任务创建锁（防止并发检查-写入竞态产生重复任务） */
const inFlightProjectLocks = new Map<string, Promise<unknown>>();
/** 进行中的请求 ID 集合（防止重复点击确认） */
const inFlightRequestIds = new Set<string>();

async function withProjectWriteLock<T>(projectPath: string, fn: () => Promise<T>): Promise<T> {
  const key = projectPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const previous = inFlightProjectLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current, () => current);
  inFlightProjectLocks.set(key, chained);
  try {
    await previous.catch(() => undefined);
    return await fn();
  } finally {
    release();
    if (inFlightProjectLocks.get(key) === chained) {
      inFlightProjectLocks.delete(key);
    }
  }
}

function getClaudianHandle(app: App | null | undefined): ClaudianPluginHandle | null {
  if (Platform?.isMobile) return null;
  const appExt = app as (App & { plugins?: ObsidianPluginRegistry }) | null | undefined;
  const raw = appExt?.plugins?.getPlugin?.("realclaudian") ?? appExt?.plugins?.plugins?.realclaudian;
  if (!raw || typeof raw !== "object") return null;
  return raw as ClaudianPluginHandle;
}

/** 探测本机 Claudian 插件与实验性 API 授权状态（无副作用） */
export function probeClaudianBridge(app: App | null | undefined): ClaudianBridgeProbe {
  const handle = getClaudianHandle(app);
  if (!handle) {
    return {
      status: "missing",
      detail: "未检测到已启用的 Claudian（realclaudian）插件。仍可直接使用右侧本地指令预览与受控写入。",
    };
  }
  const pluginVersion = typeof handle.manifest?.version === "string" ? handle.manifest.version : undefined;
  const api = handle.api;
  if (!api || api.version === undefined || api.version === null) {
    return {
      status: "no-api",
      pluginVersion,
      detail: "已检测到 Claudian 插件，但当前版本未暴露实验性插件 API。",
    };
  }
  const apiVersion = String(api.version);
  if (api.version !== 1) {
    return {
      status: "no-api",
      pluginVersion,
      apiVersion,
      detail: `已检测到 Claudian 插件，但 API 版本（v${apiVersion}）与当前适配版本（v1）不兼容。`,
    };
  }
  if (typeof api.getActiveSessionId === "function") {
    try {
      const activeSessionId = api.getActiveSessionId();
      return {
        status: "ready",
        pluginVersion,
        apiVersion,
        activeSessionId,
        detail: activeSessionId
          ? "Claudian API 已就绪并检测到活跃会话，可直接预填上下文草稿与协同管理仓库。"
          : "Claudian API 已就绪，可预填项目上下文草稿并在受控预览下管理任务与标签。",
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (/not allowed|allowPluginAPIActions/i.test(msg)) {
        return {
          status: "unauthorized",
          pluginVersion,
          apiVersion,
          detail: "已检测到 Claudian API，但尚未开启插件调用授权。请在 Claudian 设置中启用「允许其他插件调用 API（allowPluginAPIActions）」。",
        };
      }
      return {
        status: "unauthorized",
        pluginVersion,
        apiVersion,
        detail: `Claudian API 探测返回受限：${msg}`,
      };
    }
  }
  return {
    status: "ready",
    pluginVersion,
    apiVersion,
    detail: "已检测到 Claudian 实验性 API，可配合受控预览使用。",
  };
}

/** 向 Claudian 对话框预填上下文草稿（不自动发送，保证用户审核） */
export async function openClaudianDraft(app: App, prompt: string): Promise<AiExecutionResult> {
  const probe = probeClaudianBridge(app);
  if (probe.status !== "ready") {
    return { ok: false, message: probe.detail };
  }
  const api = getClaudianHandle(app)?.api;
  if (!api || typeof api.openDraft !== "function") {
    return { ok: false, message: "当前 Claudian API 不支持 openDraft 草稿预填。" };
  }
  try {
    await api.openDraft({ text: prompt });
    return { ok: true, message: "已将项目上下文预填到 Claudian 对话草稿箱（未自动发送）" };
  } catch (error) {
    return {
      ok: false,
      message: `打开 Claudian 草稿失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 生成用于发送给 Claudian 的真实项目上下文摘要 */
export function buildProjectContextPrompt(
  project: AiProjectOption,
  tasks: readonly Task[],
  recentFiles: readonly { name: string; path: string }[],
): string {
  const pending = tasks.filter((t) => !t.completed).slice(0, 12);
  const completedCount = tasks.filter((t) => t.completed).length;
  const lines: string[] = [
    `请基于以下 Obsidian 项目上下文协助我梳理下一步计划（只提供建议或草案，不要直接删除任何文件）：`,
    ``,
    `- 项目名称：${project.name}`,
    `- 项目类型：${project.type || "通用"}`,
    `- 项目路径：${project.path}`,
    `- 任务概况：待办 ${pending.length} 项 / 已完成 ${completedCount} 项`,
  ];
  if (pending.length > 0) {
    lines.push(``, `### 当前待办任务`);
    for (const t of pending) {
      const due = t.due ? `（截止 ${t.due}${t.dueTime ? ` ${t.dueTime}` : ""}）` : "";
      lines.push(`- [ ] ${t.text}${due}`);
    }
  }
  if (recentFiles.length > 0) {
    lines.push(``, `### 最近更新文件`);
    for (const f of recentFiles.slice(0, 8)) {
      lines.push(`- ${f.path}`);
    }
  }
  return lines.join("\n");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addDays(base: Date, delta: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta, 12);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1970 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day, 12);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseSingleDateToken(
  text: string,
  now: Date,
): { date?: string; matchedText?: string; invalidReason?: string } {
  // 1. YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  const iso = text.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return { invalidReason: `无效日期「${iso[0]}」，请检查月份与天数是否正确。`, matchedText: iso[0] };
    }
    return { date: formatYmd(y, m, d), matchedText: iso[0] };
  }
  // 2. M月D日 / M月D号（可选年份）
  const cnDate = text.match(/(?:(今年|明年|\d{4}\s*年)\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
  if (cnDate) {
    const m = Number(cnDate[2]);
    const d = Number(cnDate[3]);
    let y = now.getFullYear();
    if (cnDate[1] === "明年") {
      y += 1;
    } else if (cnDate[1] && /\d{4}/.test(cnDate[1])) {
      y = Number(cnDate[1].replace(/\D/g, ""));
    }
    if (!isValidCalendarDate(y, m, d)) {
      return { invalidReason: `无效日期「${cnDate[0]}」，请检查月份与天数是否正确（例如 2 月不存在 30 日）。`, matchedText: cnDate[0] };
    }
    if (!cnDate[1]) {
      const candidate = new Date(y, m - 1, d, 12);
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
      if (today.getTime() - candidate.getTime() > 180 * 86_400_000) {
        y += 1;
      }
      if (!isValidCalendarDate(y, m, d)) {
        return { invalidReason: `无效日期「${cnDate[0]}」，目标年份不存在该日期。`, matchedText: cnDate[0] };
      }
    }
    return { date: formatYmd(y, m, d), matchedText: cnDate[0] };
  }
  // 3. 本月底 / 下月底
  const monthEnd = text.match(/(本|这|下)月底/);
  if (monthEnd) {
    const offset = monthEnd[1] === "下" ? 2 : 1;
    const end = new Date(now.getFullYear(), now.getMonth() + offset, 0, 12);
    return { date: formatYmd(end.getFullYear(), end.getMonth() + 1, end.getDate()), matchedText: monthEnd[0] };
  }
  // 4. 本周X / 下周X
  const weekMatch = text.match(/(本|这|下)周([一二三四五六日天])/);
  if (weekMatch) {
    const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
    const targetDow = map[weekMatch[2]] ?? 1;
    const currentDow = now.getDay() === 0 ? 7 : now.getDay();
    const delta = weekMatch[1] === "下" ? 7 - currentDow + targetDow : targetDow - currentDow;
    return { date: addDays(now, delta), matchedText: weekMatch[0] };
  }
  // 5. 相对日期
  if (/后天/.test(text)) return { date: addDays(now, 2), matchedText: "后天" };
  if (/明天/.test(text)) return { date: addDays(now, 1), matchedText: "明天" };
  const todayMatch = text.match(/今天|今日/);
  if (todayMatch) return { date: addDays(now, 0), matchedText: todayMatch[0] };
  return {};
}

function parseTimeOfDay(text: string): { time?: string; matchedText?: string } {
  // 18:00 / 9:30 / 上午 9:30 / 下午 6:00
  const colon = text.match(/(上午|早上|中午|下午|晚上)?\s*([01]?\d|2[0-3])[:：]([0-5]\d)/);
  if (colon) {
    let hour = Number(colon[2]);
    const minute = Number(colon[3]);
    const period = colon[1];
    if ((period === "下午" || period === "晚上") && hour < 12) hour += 12;
    if (period === "中午" && hour < 11) hour += 12;
    return { time: `${pad2(hour)}:${pad2(minute)}`, matchedText: colon[0] };
  }
  // 下午六点 / 晚上8点半
  const cnClock = text.match(/(上午|早上|中午|下午|晚上)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*点\s*(半|[0-5]?\d分?)?/);
  if (cnClock) {
    const numMap: Record<string, number> = {
      零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
      十一: 11, 十二: 12,
    };
    const rawH = cnClock[2];
    let hour = /^\d+$/.test(rawH) ? Number(rawH) : (numMap[rawH] ?? NaN);
    if (!Number.isFinite(hour) || hour < 0 || hour > 23) return {};
    const period = cnClock[1];
    if ((period === "下午" || period === "晚上") && hour < 12) hour += 12;
    if (period === "中午" && hour < 11) hour += 12;
    let minute = 0;
    if (cnClock[3] === "半") minute = 30;
    else if (cnClock[3]) minute = Number(cnClock[3].replace(/\D/g, "")) || 0;
    if (minute < 0 || minute > 59) return {};
    return { time: `${pad2(hour)}:${pad2(minute)}`, matchedText: cnClock[0] };
  }
  return {};
}

function parseSchedule(
  text: string,
  now: Date,
): {
  startDate?: string;
  due?: string;
  dueTime?: string;
  matchedTexts: string[];
  warnings: string[];
} {
  const matchedTexts: string[] = [];
  const warnings: string[] = [];
  let startDate: string | undefined;
  let due: string | undefined;

  let working = text;

  // 解析显式「...开始」
  const startClause = working.match(/((?:今年|明年|\d{4}\s*年)?\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|(?:本|这|下)周[一二三四五六日天]|(?:本|这|下)月底|今天|今日|明天|后天)\s*开始/);
  if (startClause) {
    const parsed = parseSingleDateToken(startClause[1], now);
    if (parsed.invalidReason) warnings.push(parsed.invalidReason);
    else if (parsed.date) startDate = parsed.date;
    matchedTexts.push(startClause[0]);
    working = working.replace(startClause[0], " ");
  }

  // 解析时刻
  const timeParsed = parseTimeOfDay(working);
  const dueTime = timeParsed.time;
  if (timeParsed.matchedText) {
    matchedTexts.push(timeParsed.matchedText);
    working = working.replace(timeParsed.matchedText, " ");
  }

  // 解析截止/到期日期
  const dueParsed = parseSingleDateToken(working, now);
  if (dueParsed.invalidReason) {
    warnings.push(dueParsed.invalidReason);
    if (dueParsed.matchedText) matchedTexts.push(dueParsed.matchedText);
  } else if (dueParsed.date) {
    due = dueParsed.date;
    if (dueParsed.matchedText) matchedTexts.push(dueParsed.matchedText);
  }

  if (startDate && due && due < startDate) {
    warnings.push(`截止日期（${due}）早于开始日期（${startDate}），请核对日期。`);
  }

  return { startDate, due, dueTime, matchedTexts, warnings };
}

function parsePriority(text: string): { priority: "urgent" | "high" | "medium" | "low"; matchedText?: string } {
  const mUrgent = text.match(/(?:紧急优先级|优先级\s*紧急|紧急|\bP0\b)/i);
  if (mUrgent) return { priority: "urgent", matchedText: mUrgent[0] };
  const mHigh = text.match(/(?:高优先级|优先级\s*高|\bP1\b)/i);
  if (mHigh) return { priority: "high", matchedText: mHigh[0] };
  const mLow = text.match(/(?:低优先级|优先级\s*低|\bP3\b)/i);
  if (mLow) return { priority: "low", matchedText: mLow[0] };
  return { priority: "medium" };
}

function matchProject(
  input: string,
  projects: readonly AiProjectOption[],
  currentProject?: AiProjectOption | null,
): { project: AiProjectOption | null; ambiguous: AiProjectOption[]; matchedPhrase?: string } {
  const activeProjects = projects.filter((p) => !p.archived);
  const pool = activeProjects.length > 0 ? activeProjects : [...projects];

  // 1. 优先解析显式引号里的项目名：「...」『...』"..."
  const quoted = input.match(/[「『"“]([^」』"”]{1,60})[」』"”]/);
  if (quoted) {
    const phrase = quoted[1].trim();
    const exact = pool.filter((p) => p.name.toLowerCase() === phrase.toLowerCase());
    if (exact.length === 1) return { project: exact[0], ambiguous: [], matchedPhrase: quoted[0] };
    if (exact.length > 1) return { project: null, ambiguous: exact, matchedPhrase: quoted[0] };

    const fuzzy = pool.filter(
      (p) => p.name.toLowerCase().includes(phrase.toLowerCase()) || phrase.toLowerCase().includes(p.name.toLowerCase()),
    );
    if (fuzzy.length === 1) return { project: fuzzy[0], ambiguous: [], matchedPhrase: quoted[0] };
    if (fuzzy.length > 1) return { project: null, ambiguous: fuzzy, matchedPhrase: quoted[0] };
  }

  // 2. 在全文中按名称长度从长到短匹配项目名
  const sorted = [...pool].sort((a, b) => b.name.length - a.name.length);
  const directMatches = sorted.filter((p) => p.name.length >= 2 && input.toLowerCase().includes(p.name.toLowerCase()));
  if (directMatches.length === 1) {
    return { project: directMatches[0], ambiguous: [], matchedPhrase: directMatches[0].name };
  }
  if (directMatches.length > 1) {
    // 若最长匹配名严格唯一且其他是它的子串则选中最长的，否则判为歧义
    const top = directMatches[0];
    const sameName = directMatches.filter((p) => p.name === top.name);
    if (sameName.length > 1) {
      return { project: null, ambiguous: sameName, matchedPhrase: top.name };
    }
    const unrelated = directMatches.filter((p) => !top.name.includes(p.name));
    if (unrelated.length === 0) {
      return { project: top, ambiguous: [], matchedPhrase: top.name };
    }
    return { project: null, ambiguous: directMatches, matchedPhrase: top.name };
  }

  // 3. 回退到当前项目上下文
  if (currentProject) {
    return { project: currentProject, ambiguous: [] };
  }

  return { project: null, ambiguous: [] };
}

/**
 * 解析用户的自然语言管理指令为结构化预览计划（纯函数，不执行任何写入）
 */
export function parseAiCommand(
  rawInput: string,
  projects: readonly AiProjectOption[],
  options?: {
    now?: Date;
    currentProject?: AiProjectOption | null;
    settings?: AiBridgeSettings;
  },
): AiCommandPlan {
  const input = rawInput.trim();
  if (!input) {
    return {
      kind: "empty",
      rawInput,
      hint: "输入指令以预览操作，例如：为「黄土高原研究」创建数据复核任务，12月28日截止。",
    };
  }

  // 1. 永久禁止删除文件/目录/笔记（混合危险指令同样整体拦截，不可通过同时提及标签绕过）
  const isTagIntentWord = /(标签|tag)/i.test(input);
  const isTagRemove = /(移除|删除|清理)\s*.*标签/.test(input);
  const hasFileDeleteVerb = /(删除|删掉|移除|清空|销毁|rm\s+-rf)/i.test(input);
  const hasFileTarget = /(文件|笔记|目录|文件夹|仓库|\.md|\.home|全部)/i.test(input);
  const hasStandaloneProjectDelete =
    /(?:删除|删掉|移除|清空|销毁)\s*(?:整个|该|这个)?(?:项目)(?!\s*(?:标签|任务|待办))/.test(input);
  const isDeleteFileIntent =
    (hasFileDeleteVerb && hasFileTarget) || hasStandaloneProjectDelete;
  if (isDeleteFileIntent) {
    return {
      kind: "blocked",
      rawInput: input,
      reason: isTagIntentWord
        ? "已拦截混合高风险指令：检测到涉及删除文件、笔记、目录或项目的动作。请仅保留标签或任务维护指令后重试。"
        : "AI 删除文件已永久禁止：为保护知识库安全，ZENdian 不允许通过 AI 执行删除文件、笔记或目录的操作。",
    };
  }

  const now = options?.now ?? new Date();
  const currentProject = options?.currentProject ?? null;
  const settings = options?.settings;
  const matched = matchProject(input, projects, currentProject);

  // 2. 判断是否为标签维护指令
  const isTagIntent = /(标签|tag)/i.test(input) && /(添加|加上|打上|统一|批量|维护|替换|移除|清理|#)/.test(input);
  if (isTagIntent) {
    const warnings: string[] = [];
    const hashMatches = Array.from(input.matchAll(/#([^\s，。,；;]+)/g)).map((m) => m[1].trim()).filter(Boolean);
    const addMatch = input.match(/(?:添加|加上|打上|新增)标签\s*[「『"“]?([^\s，。,；;」』"”]+)[」』"”]?/);
    const removeMatch = input.match(/(?:移除|删除|清理)标签\s*[「『"“]?([^\s，。,；;」』"”]+)[」』"”]?/);
    const addTag = (addMatch?.[1] || (!isTagRemove ? hashMatches[0] : undefined) || "").replace(/^#/, "") || undefined;
    const removeTag = (removeMatch?.[1] || (isTagRemove ? hashMatches[0] : undefined) || "").replace(/^#/, "") || undefined;

    if (!addTag && !removeTag) {
      warnings.push("未识别到具体标签名，请用 #标签名 格式注明（例如 #项目/课程）。");
    }
    if (!matched.project && matched.ambiguous.length === 0) {
      warnings.push("未匹配到目标项目，请在下方手动选择所属项目。");
    }
    if (settings?.scope === "readonly") {
      warnings.push("当前授权范围为「只读模式」，无法执行写入。");
    } else if (settings && !settings.allowMaintainTags) {
      warnings.push("当前未开启「维护 Markdown 标签」权限，请在左侧开启后再执行。");
    }
    if (settings?.scope === "current-project") {
      if (!currentProject) {
        warnings.push("当前授权范围为「仅当前项目」，但未选定当前项目，已禁止写入。");
      } else if (matched.project && matched.project.path !== currentProject.path) {
        warnings.push(`当前授权范围限定为「仅当前项目（${currentProject.name}）」，不可跨项目修改。`);
      }
    }

    return {
      kind: "maintain-tags",
      rawInput: input,
      project: matched.project,
      ambiguousProjects: matched.ambiguous,
      addTag,
      removeTag,
      targetFileLabel: matched.project ? `${matched.project.path}/*.md (YAML tags)` : "待选定项目内 Markdown 文件",
      warnings,
    };
  }

  // 3. 仅对明确的任务创建意图进行解析，避免任意输入或危险句子被误当作创建任务
  const isCreateTaskIntent = /(创建|新建|添加|新增|加一个|加个|安排|提醒|记录)/.test(input) || /(任务|待办|事项|截止|到期)/.test(input);
  if (!isCreateTaskIntent) {
    return {
      kind: "blocked",
      rawInput: input,
      reason: "未能识别为受支持的操作（目前仅支持「创建任务」与「维护 Markdown 标签」）。请使用更明确的表达。",
    };
  }

  const schedule = parseSchedule(input, now);
  const { priority, matchedText: priText } = parsePriority(input);

  let title = input;
  // 先移除句首明确的「为/给/在/向 + 项目名」短语（避免全局替换破坏任务标题正文）
  if (matched.matchedPhrase) {
    const escaped = matched.matchedPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    title = title.replace(new RegExp(`^(?:帮我|请)?\\s*(?:为|给|在|向)\\s*(?:项目)?\\s*${escaped}`), " ");
    title = title.replace(matched.matchedPhrase, " ");
  } else {
    title = title.replace(/^(?:帮我|请)\s*/, " ");
  }
  for (const seg of schedule.matchedTexts) {
    title = title.replace(seg, " ");
  }
  if (priText) {
    title = title.replace(priText, " ");
  }
  // 清理语法位置上的动词与时间连接词（不破坏正文中出现的「为/给/在/向」）
  title = title
    .replace(/(?:创建|新建|添加|新增|加一个|加个|安排)\s*(?:一条|一个|项)?\s*(?:的)?(?:任务|待办|事项)?\s*[:：]?/g, " ")
    .replace(/(?:截止日期|截止时间|截止|到期|之前完成|前完成|完成截止)/g, " ")
    .replace(/[，。,；;：:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!title) {
    title = "未命名任务";
  }

  const warnings: string[] = [...schedule.warnings];
  if (!matched.project && matched.ambiguous.length === 0) {
    warnings.push("未自动匹配到目标项目，请在下方选择所属项目。");
  }
  if (matched.ambiguous.length > 1) {
    warnings.push(`匹配到 ${matched.ambiguous.length} 个候选项目，请手动确认具体目标项目后再创建。`);
  }
  if (settings?.scope === "readonly") {
    warnings.push("当前授权范围为「只读模式」，无法创建任务。");
  } else if (settings && !settings.allowManageTasks) {
    warnings.push("当前未开启「创建任务」权限，请在左侧开启后再执行。");
  }
  if (settings?.scope === "current-project") {
    if (!currentProject) {
      warnings.push("当前授权范围为「仅当前项目」，但未选定当前项目，已禁止写入。");
    } else if (matched.project && matched.project.path !== currentProject.path) {
      warnings.push(`当前授权范围限定为「仅当前项目（${currentProject.name}）」，不可写入其他项目。`);
    }
  }

  return {
    kind: "create-task",
    rawInput: input,
    taskTitle: title,
    project: matched.project,
    ambiguousProjects: matched.ambiguous,
    startDate: schedule.startDate,
    due: schedule.due,
    dueTime: schedule.dueTime,
    priority,
    targetFileLabel: matched.project ? `${matched.project.path}/项目主页.home` : "项目主页.home",
    warnings,
  };
}

/**
 * 经用户确认后执行已解析的受控计划（含 fail-closed 权限门控、项目并发锁与请求幂等防重）
 */
export async function executeAiCommandPlan(
  app: App,
  plan: AiCommandPlan,
  settings: AiBridgeSettings,
  deps: {
    taskSyncService: Pick<TaskSyncService, "getTasks" | "addTask">;
    currentProjectPath?: string | null;
    now?: Date;
    requestId?: string;
    /** 若提供，则在执行前实时读取最新授权配置 */
    getLatestSettings?: () => AiBridgeSettings;
    /** 预扫描好的标签变更计划（避免确认后才扫描导致范围变化） */
    tagPlan?: Parameters<typeof applyProjectTagChanges>[1];
    excludedTagPaths?: ReadonlySet<string>;
  },
): Promise<AiExecutionResult> {
  const effectiveSettings = deps.getLatestSettings ? deps.getLatestSettings() : settings;

  if (plan.kind === "empty") {
    return { ok: false, message: "请先输入有效指令" };
  }
  if (plan.kind === "blocked") {
    return { ok: false, message: plan.reason };
  }
  if (effectiveSettings.scope === "readonly") {
    return { ok: false, message: "当前处于「只读模式」，已阻止写入操作" };
  }
  if (!plan.project) {
    return { ok: false, message: "请先选定目标项目后再确认执行" };
  }
  if (plan.ambiguousProjects.length > 1) {
    return { ok: false, message: "存在同名或模糊匹配项目，请先完成消歧后再确认执行" };
  }
  if (plan.project.archived) {
    return { ok: false, message: `项目「${plan.project.name}」已归档冻结，无法写入` };
  }
  // P0-02: fail-closed 当前项目权限检查（currentProjectPath 为空时一律拒绝）
  if (effectiveSettings.scope === "current-project") {
    const allowedPath = (deps.currentProjectPath || "").replace(/\\/g, "/").replace(/\/+$/, "");
    const targetPath = plan.project.path.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!allowedPath) {
      return { ok: false, message: "授权范围为「仅当前项目」，但未指定当前项目，已拒绝写入" };
    }
    if (targetPath !== allowedPath) {
      return { ok: false, message: "授权范围为「仅当前项目」，已阻止跨项目写入" };
    }
  }

  if (plan.kind === "create-task") {
    if (!effectiveSettings.allowManageTasks) {
      return { ok: false, message: "未开启「创建任务」权限，已阻止写入" };
    }
    if (plan.warnings.some((w) => w.startsWith("无效日期"))) {
      return { ok: false, message: "存在无效日期，请修正后再创建任务" };
    }

    const requestId = deps.requestId?.trim();
    if (requestId && inFlightRequestIds.has(requestId)) {
      return {
        ok: true,
        duplicateSkipped: true,
        inFlightSkipped: true,
        message: "正在创建该任务，请勿重复提交",
      };
    }
    if (requestId) inFlightRequestIds.add(requestId);

    try {
      const targetProject = plan.project;
      return await withProjectWriteLock(targetProject.path, async () => {
        const existingTasks = await deps.taskSyncService.getTasks(targetProject.path);
        const normalizedTitle = plan.taskTitle.trim().toLowerCase();
        const duplicated = existingTasks.find(
          (t) =>
            !t.completed &&
            t.text.trim().toLowerCase() === normalizedTitle &&
            (t.due || "") === (plan.due || ""),
        );
        if (duplicated) {
          return {
            ok: true,
            duplicateSkipped: true,
            message: `项目「${targetProject.name}」已存在相同未完成任务「${plan.taskTitle}」，已幂等跳过避免重复写入`,
          };
        }

        const ok = await deps.taskSyncService.addTask(targetProject.path, plan.taskTitle, {
          expectedProjectId: targetProject.projectId ?? null,
          created: formatDate(deps.now ?? new Date()),
          startDate: plan.startDate,
          due: plan.due,
          dueTime: plan.dueTime,
          priority: plan.priority,
        });
        if (!ok) {
          return { ok: false, message: `写入失败：项目「${targetProject.name}」可能已移动或身份变化` };
        }
        return {
          ok: true,
          message: `已在「${targetProject.name}」创建任务「${plan.taskTitle}」${plan.due ? `（截止 ${plan.due}${plan.dueTime ? ` ${plan.dueTime}` : ""}）` : ""}`,
        };
      });
    } finally {
      if (requestId) inFlightRequestIds.delete(requestId);
    }
  }

  // maintain-tags
  if (!effectiveSettings.allowMaintainTags) {
    return { ok: false, message: "未开启「维护 Markdown 标签」权限，已阻止写入" };
  }
  if (!plan.addTag && !plan.removeTag) {
    return { ok: false, message: "缺少待添加或移除的标签名称" };
  }
  const tagPlan = deps.tagPlan ?? (await previewProjectTagChanges(app, plan.project.path, {
    addTag: plan.addTag,
    removeTag: plan.removeTag,
  }));
  const totalChanges = tagPlan.counts.add + tagPlan.counts.replace + tagPlan.counts.remove;
  if (totalChanges === 0) {
    return {
      ok: true,
      duplicateSkipped: true,
      message: `「${plan.project.name}」内 Markdown 文件标签已满足目标状态（无须修改）`,
    };
  }
  const applied = await applyProjectTagChanges(app, tagPlan, {
    excludedPaths: deps.excludedTagPaths,
  });
  const parts = [`更新 ${applied.updated} 篇`, `跳过 ${applied.skipped} 篇`];
  if (applied.conflicts > 0) parts.push(`冲突跳过 ${applied.conflicts} 篇`);
  if (applied.failed.length > 0) parts.push(`失败 ${applied.failed.length} 篇`);
  return {
    ok: applied.failed.length === 0,
    message: `已完成标签维护：${parts.join("，")}`,
    tagResult: {
      updated: applied.updated,
      skipped: applied.skipped,
      conflicts: applied.conflicts,
      failed: applied.failed,
      skippedItems: applied.skippedItems,
    },
  };
}

/** This channel must never dispatch through chat, even on older installations. */
function isolated(app:App){
  const api=getClaudianHandle(app)?.api;
  const channel=api?.structuredAnalysis;
  return api?.version===1 && channel?.version===1 && channel.isolation==="stateless-no-tools-v1" &&
    typeof channel.run==="function" ? channel:undefined;
}
export function canAnalyzeWithClaudian(app:App){return !!isolated(app);}

export async function analysisModels(app:App) {
  const result=await getClaudianHandle(app)?.api?.listSessionOptions?.();
  return result?.providers.flatMap(p=>p.models.map(m=>({provider:p.provider,model:m.id})))??[];
}

export async function selectedAnalysisModel(app:App,selection?:ModelChoice){
  const providers=(await getClaudianHandle(app)?.api?.listSessionOptions?.())?.providers;
  const provider=providers?.find(p=>selection?p.provider===selection.provider:p.default);
  const model=provider?.models.find(m=>selection?m.id===selection.model:m.default);
  if(!provider||!model) throw Error("无法确认当前模型，已阻止直接分析");
  return {provider:provider.provider,model:model.id};
}

export async function analyzeWithClaudian(app:App,request:Envelope,signal:AbortSignal,authorized:()=>boolean,
  selection?:ModelChoice) {
  const channel=isolated(app);
  if(!channel) throw Error("当前 Claudian 未提供隔离分析接口，未发送");
  const check=()=>{
    if(signal.aborted||!authorized()||isolated(app)!==channel) throw Error("材料或授权已变化，已停止接收");
  };
  check();
  const chosen=await selectedAnalysisModel(app,selection);
  if(chosen.provider!==request.provider || chosen.model!==request.model || await digest(request.text)!==request.hash)
    throw Error("模型或预览内容已变化，请重新核对");
  check();
  const reply=await channel.run(request.text,signal);
  check();
  if(reply?.provider!==request.provider||reply.model!==request.model||reply.digest!==request.hash||
    typeof reply.text!=="string"||!reply.text.trim()||reply.text.length>6000) throw Error("隔离分析回执不匹配");
  return reply.text;
}
