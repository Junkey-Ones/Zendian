import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSync } from "esbuild";

class TFile {}
class TFolder {}
class MarkdownView {}
function load(entry) {
  const result = buildSync({ entryPoints: [entry], bundle: true, write: false, platform: "node", external: ["obsidian"] });
  const module = { exports: {} };
  new Function("module", "require", result.outputFiles[0].text)(module, () => ({ TFile, TFolder, MarkdownView, Notice: class {}, normalizePath: p => p }));
  return module.exports;
}
const { projectWeek } = load("src/homepage/services/week-plan.ts");
const tasks = [
  { text: "跨周", startDate: "2026-12-20", due: "2027-01-12" },
  { text: "截止", created: "2026-12-12", due: "2027-01-01" },
  { text: "开始", startDate: "2027-01-02" },
  { text: "未排期", created: "2026-12-30" },
  { text: "完成", completed: true, due: "2027-01-01" },
  { text: "下周", due: "2027-01-03" },
].map(task => ({ projectPath: "课程/结构", ...task }));
for (const zone of ["Asia/Shanghai", "America/New_York"]) {
  process.env.TZ = zone;
  let selected;
  const now = new Date(2026, 11, 27, 23);
  const week = projectWeek(tasks, now, 0, task => selected = task);
  assert.equal(week.unscheduled, 1);
  assert.equal(week.days[6].key, "2027-01-02");
  assert.deepEqual(week.groups[0].rows.map(r => [r.start, r.end, r.point]), [[0,6,false],[5,5,true],[6,6,true]]);
  week.groups[0].rows[1].onOpen();
  assert.equal(selected, tasks[1]);
  assert.equal(projectWeek(tasks, now, 7).groups[0].rows[0].title, "下周");
  assert.equal(projectWeek([], new Date(2026,2,7,23), 0).days[6].key, "2026-03-13");
}
const { ReadingPositionService } = load("src/services/ReadingPositionService.ts");
const events = {};
let saved, line, file = Object.assign(new TFile(), { stat: { ctime: 42 }, path: "A/笔记.md", extension: "md" });
const view = Object.assign(new MarkdownView(), { file, currentMode: { getScroll: () => 18.5, applyScroll: value => line = value } });
const on = (name, callback) => events[name] = callback;
const app = {
  workspace: { on, getActiveViewOfType: () => view, getLeaf: () => ({ view, openFile: async f => assert.equal(f, file) }) },
  vault: { on, getAbstractFileByPath: path => path === file.path ? file : null },
  loadLocalStorage: () => saved, saveLocalStorage: (_, value) => saved = value,
  metadataCache: { getFileCache: () => ({ headings: [8,20].map(n => ({ heading: String(n), position: { start: { line: n } } })) }) },
};
globalThis.window = { setInterval: cb => { events.tick = cb; return 1; } };
const service = new ReadingPositionService(app);
service.attach({ registerInterval() {}, registerEvent() {} });
events.tick();
assert.equal(service.current().heading, "8");
file.path = "B/笔记.md";
events.rename({ path: "B" }, "A");
assert.equal(service.current().path, file.path);
service.current().onSplit();
await Promise.resolve();
assert.equal(line, 18);
file = Object.assign(new TFile(), { path: file.path, stat: { ctime: 43 } });
assert.equal(service.current(), null);
events.delete(file);
assert.equal(saved, null);
console.log("✓ 七日计划跨年、夏令时、区间裁剪、未排期与续读定位、目录移动、同名替换");

const { buildProjectDirectoryNodes } = load("src/homepage/services/directory-tree.ts");
const dirFiles = [
  { name: "第10章.md", path: "课程/混凝土/笔记/第10章.md", mtime: 1 },
  { name: "第09章.md", path: "课程/混凝土/笔记/第09章.md", mtime: 2 },
  { name: "第08章.md", path: "课程/混凝土/笔记/第08章.md", mtime: 3 },
  { name: "第09章.md", path: "课程/混凝土/附录/第09章.md", mtime: 4 },
  ...Array.from({ length: 205 }, (_, i) => {
    const num = String(i + 1).padStart(3, "0");
    return { name: `q-${num}.md`, path: `课程/混凝土/题库批量/q-${num}.md`, mtime: 5 };
  }),
];
const collapsed = buildProjectDirectoryNodes({
  files: dirFiles,
  projectPath: "课程/混凝土",
  expandedPaths: new Set(),
  onToggleFolder() {},
  onOpenFile() {},
});
assert.deepEqual(collapsed.map(n => n.name), ["笔记", "附录", "题库批量"]);
assert.equal(collapsed[2].children.length, 0);
const expanded = buildProjectDirectoryNodes({
  files: dirFiles,
  projectPath: "课程/混凝土",
  expandedPaths: new Set(["笔记", "附录", "题库批量"]),
  onToggleFolder() {},
  onOpenFile() {},
});
assert.deepEqual(expanded[0].children.map(n => n.name), ["第08章.md", "第09章.md", "第10章.md"]);
assert.equal(expanded[0].children[1].relativePath, "笔记/第09章.md");
assert.equal(expanded[1].children[0].relativePath, "附录/第09章.md");
assert.equal(expanded[2].children.length, 205);
assert.equal(expanded[2].children[204].name, "q-205.md");
const searched = buildProjectDirectoryNodes({
  files: dirFiles,
  projectPath: "课程/混凝土",
  expandedPaths: new Set(),
  query: "q-205",
  onToggleFolder() {},
  onOpenFile() {},
});
assert.equal(searched.length, 1);
assert.equal(searched[0].expanded, true);
assert.equal(searched[0].children[0].name, "q-205.md");
console.log("✓ 项目目录树自然排序、同名相对路径区分、205 文件全量可达与搜索自动展开");

const { buildGlobalDirectoryNodes } = load("src/homepage/services/directory-tree.ts");
const globalProjects = [
  {
    id: "p-course",
    name: "混凝土结构基本原理",
    category: "课程",
    folderPath: "10_课程/混凝土结构基本原理",
    files: [
      { name: "第09章", path: "10_课程/混凝土结构基本原理/笔记/第09章.md", mtime: 10 },
      { name: "第08章", path: "10_课程/混凝土结构基本原理/笔记/第08章.md", mtime: 9 },
    ],
  },
  { id: "p-empty", name: "空项目", category: "技能", folderPath: "40_技能/空项目", files: [] },
];
const globalTree = buildGlobalDirectoryNodes({
  projects: globalProjects,
  expandedIds: new Set(["cat:课程", "proj:p-course", "proj:p-course/笔记", "cat:技能"]),
  onToggle() {},
  onOpenFile() {},
  onOpenProjectOverview() {},
});
assert.deepEqual(globalTree.map(n => n.name), ["技能", "课程"]);
assert.equal(globalTree[0].children[0].meta, "空项目");
assert.equal(globalTree[1].children[0].children[0].children[0].name, "第08章");
const tabTree = (query = "") => buildGlobalDirectoryNodes({
  projects: [{
    ...globalProjects[0],
    rootFolders: [{ name: "笔记" }, { name: "空目录", order: 0 }],
    files: [
      ...globalProjects[0].files,
      { name: "资料", path: globalProjects[0].folderPath + "/资料.md", mtime: 11 },
      { name: "例题", path: globalProjects[0].folderPath + "/笔记/章节/例题.md", mtime: 12 },
    ],
  }],
  expandedIds: new Set(["cat:课程", "proj:p-course"]),
  query, onToggle() {}, onOpenFile() {}, onOpenProjectOverview() {},
})[0].children[0].children;
assert.deepEqual(tabTree().map(n => n.name), ["空目录", "笔记", "资料"]);
assert.equal(tabTree()[1].children[0].children[0].name, "例题");
assert.equal(tabTree()[1].children.length, 3);
assert.deepEqual(tabTree("空目录").map(n => n.name), ["空目录"]);
console.log("✓ 项目标签页：模板顺序、空目录、根文件与未单独展开的多层文件");
const globalSearch = buildGlobalDirectoryNodes({
  projects: globalProjects,
  expandedIds: new Set(),
  query: "第09章",
  onToggle() {},
  onOpenFile() {},
  onOpenProjectOverview() {},
});
assert.equal(globalSearch.length, 1);
assert.equal(globalSearch[0].expanded, true);
assert.equal(globalSearch[0].children[0].children[0].children[0].name, "第09章");
console.log("✓ 全局目录树：类别→项目→子文件夹→文件直达、空项目提示、搜索自动展开");

const { projectTaskList, projectMonthCalendar } = load("src/homepage/services/task-views.ts");
const p0Tasks = [
  { id: "p0-01", projectPath: "课程", text: "换算截面", priority: "high", startDate: "2026-12-26", due: "2026-12-27", dueTime: "20:00", completed: false, line: 0, raw: "p0-01" },
  { id: "p0-02", projectPath: "课程", text: "受扭作业", priority: "medium", due: "2026-12-29", completed: false, line: 1, raw: "p0-02" },
  { id: "p0-03", projectPath: "课程", text: "逾期错题", priority: "urgent", due: "2026-12-24", completed: false, line: 2, raw: "p0-03" },
  { id: "p0-04", projectPath: "课程", text: "未排期1", priority: "low", completed: false, line: 3, raw: "p0-04" },
  { id: "p0-05", projectPath: "课程", text: "未排期2", priority: "medium", completed: false, line: 4, raw: "p0-05" },
  { id: "p0-06", projectPath: "研究", text: "数据复核", priority: "urgent", startDate: "2026-12-26", due: "2026-12-28", dueTime: "18:00", completed: false, line: 0, raw: "p0-06" },
  { id: "p0-07", projectPath: "研究", text: "跨年综述", priority: "high", startDate: "2026-12-30", due: "2027-01-03", completed: false, line: 1, raw: "p0-07" },
  { id: "p0-08", projectPath: "研究", text: "仅开始日", priority: "medium", startDate: "2026-12-28", completed: false, line: 2, raw: "p0-08" },
  { id: "p0-09", projectPath: "研究", text: "未排期3", priority: "low", completed: false, line: 3, raw: "p0-09" },
  { id: "p0-10", projectPath: "研究", text: "未排期4", priority: "high", completed: false, line: 4, raw: "p0-10" },
  { id: "p0-11", projectPath: "竞赛", text: "数据复核", priority: "high", due: "2026-12-26", completed: true, line: 0, raw: "p0-11" },
  { id: "p0-12", projectPath: "竞赛", text: "导出图纸", priority: "urgent", startDate: "2026-12-27", due: "2026-12-31", completed: false, line: 1, raw: "p0-12" },
  { id: "p0-13", projectPath: "竞赛", text: "模型核对", priority: "medium", due: "2026-12-28", completed: true, line: 2, raw: "p0-13" },
  { id: "p0-14", projectPath: "竞赛", text: "未排期5", priority: "medium", completed: false, line: 3, raw: "p0-14" },
  { id: "p0-15", projectPath: "竞赛", text: "未排期6", priority: "low", completed: false, line: 4, raw: "p0-15" },
  // 重复任务（同项目同 id）应被去重
  { id: "p0-06", projectPath: "研究", text: "数据复核", priority: "urgent", startDate: "2026-12-26", due: "2026-12-28", completed: false, line: 0, raw: "p0-06" },
];
const taskNow = new Date(2026, 11, 26, 12);
const listProj = projectTaskList({
  tasks: p0Tasks,
  now: taskNow,
  filter: "all",
  onSelectFilter() {},
  onToggleTask() {},
  onOpenTask() {},
});
assert.equal(listProj.scheduledCount, 9);
assert.equal(listProj.unscheduledCount, 6);
const courseGroup = listProj.groups.find(g => g.key === "课程");
assert.equal(courseGroup.rows.find(r => r.title === "逾期错题").overdue, true);
assert.equal(courseGroup.rows.find(r => r.title === "换算截面").priority, "high");
const calProj = projectMonthCalendar({
  tasks: p0Tasks,
  now: taskNow,
  year: 2026,
  month: 11,
  selectedDateKey: "2026-12-26",
  onPrevMonth() {},
  onNextMonth() {},
  onToday() {},
  onSelectDay() {},
  onOpenTask() {},
});
assert.equal(calProj.unscheduledCount, 6);
assert.equal(calProj.selectedItems.length, 3); // 换算截面、数据复核(研究)、数据复核(竞赛，同名不合并)
const dec28 = calProj.days.find(d => d.key === "2026-12-28");
assert.equal(dec28.bars.length, 3);
assert.equal(dec28.bars.find(bar => bar.title === "仅开始日").startOnly, true);
assert.equal(listProj.groups.flatMap(group => group.rows).find(row => row.title === "仅开始日").startOnly, true);
assert.equal(courseGroup.rows.find(row => row.title === "逾期错题").startOnly, false);
assert.equal(dec28.overflowCount, 1); // 28 日共 4 项（数据复核、仅开始日、导出图纸、模型核对）
console.log("✓ 统一任务列表与月历投影：15 项基线（9 已排期 / 6 未排期）、同名不合并、去重与溢出计数");

// ── P3 全后端统一投影、缩放甘特、里程碑、闰日与幂等创建验证 ──
const {
  getNextSevenDaysRange,
  projectFullProjectTimeline,
  projectCrossProjectTaskHub,
} = load("src/homepage/services/task-views.ts");
const { getWeekDueRange } = load("src/services/TaskSyncService.ts");

// 周日时「本周」只到当天，而「未来七天」滚动跨年到次年 1 月 2 日
const sunday = new Date(2026, 11, 27, 12);
assert.deepEqual(getWeekDueRange(sunday), { startDate: "2026-12-27", endDate: "2026-12-27" });
assert.deepEqual(getNextSevenDaysRange(sunday), { startDate: "2026-12-27", endDate: "2027-01-02" });

// 统一任务中心：列表 / 月历 / 甘特三视图计数完全一致
const hub = projectCrossProjectTaskHub({
  tasks: p0Tasks,
  milestones: [{ id: "ms-1", name: "期末复习节点", date: "2026-12-30", completed: false }],
  now: taskNow,
  listFilter: "all",
  calendarYear: 2026,
  calendarMonth: 11,
  selectedDateKey: "2026-12-26",
  timelineZoom: "14d",
  onSelectFilter() {}, onToggleTask() {}, onOpenTask() {},
  onPrevMonth() {}, onNextMonth() {}, onToday() {}, onSelectDay() {},
});
assert.equal(hub.totalCount, 15);
assert.equal(hub.scheduledCount, 9);
assert.equal(hub.unscheduledCount, 6);
assert.equal(hub.list.scheduledCount, 9);
assert.equal(hub.calendar.unscheduledCount, 6);
assert.equal(hub.timeline.scheduledCount, 9);
assert.equal(hub.timeline.unscheduledCount, 6);
assert.equal(hub.timeline.days.length, 14);
assert.equal(hub.timeline.milestones.length, 1);
assert.equal(hub.timeline.milestones[0].column, 4); // 2026-12-30 距 2026-12-26 为第 4 列
const researchOnly = projectCrossProjectTaskHub({
  tasks: p0Tasks,
  now: taskNow,
  projectPaths: ["研究"],
  listFilter: "all",
  calendarYear: 2026,
  calendarMonth: 11,
  selectedDateKey: "2026-12-28",
  timelineZoom: "30d",
  onSelectFilter() {}, onToggleTask() {}, onOpenTask() {},
  onPrevMonth() {}, onNextMonth() {}, onToday() {}, onSelectDay() {},
});
assert.equal(researchOnly.totalCount, 5);
assert.equal(researchOnly.timeline.days.length, 30);
assert.equal(researchOnly.timeline.bars.find(b => b.title === "仅开始日").startOnly, true);
assert.equal(researchOnly.timeline.bars.find(b => b.title === "数据复核").startOnly, false);

// 闰日与月末边界
const leapTl = projectFullProjectTimeline({
  tasks: [{ id: "leap", projectPath: "P", text: "闰日任务", startDate: "2028-02-28", due: "2028-03-01", completed: false, line: 0, raw: "leap" }],
  now: new Date(2028, 1, 27, 12),
  zoom: "7d",
  onOpenTask() {},
});
assert.equal(leapTl.days[2].key, "2028-02-29");
assert.equal(leapTl.bars[0].start, 1);
assert.equal(leapTl.bars[0].end, 3);

// 幂等创建 + 校验 + 子任务进度 + 旧任务不伪造 startDate
const { TaskSyncService } = load("src/services/TaskSyncService.ts");
let homeJson = JSON.stringify({
  schemaVersion: 2,
  projectId: "p-sync-test",
  name: "测试项目",
  icon: "lucide-folder",
  description: "",
  type: "课程",
  createdAt: "2026-12-01",
  tasks: [{ id: "legacy-1", text: "旧任务", created: "2026-12-01", completed: false }],
  deliverables: [],
});
const homeFile = Object.assign(new TFile(), { path: "课程/项目主页.home", name: "项目主页.home", basename: "项目主页", extension: "home" });
const courseFolder = Object.assign(new TFolder(), { path: "课程", name: "课程", children: [homeFile] });
const syncApp = {
  vault: {
    getAbstractFileByPath: p => p === homeFile.path ? homeFile : p === "课程" ? courseFolder : null,
    read: async () => homeJson,
    process: async (_file, fn) => { homeJson = fn(homeJson); return homeJson; },
  },
};
const syncSvc = new TaskSyncService(syncApp);
const legacyList = await syncSvc.getTasks("课程");
assert.equal(legacyList[0].startDate, undefined);
assert.equal((await syncSvc.createTaskWithDetails("课程", { text: "bad", dueTime: "10:00" })).ok, false);
assert.equal((await syncSvc.createTaskWithDetails("课程", { text: "bad", startDate: "2026-12-30", due: "2026-12-20" })).ok, false);
assert.equal((await syncSvc.createTaskWithDetails("课程", { text: "bad", linkedFile: "../escape.md" })).ok, false);
const firstCreate = await syncSvc.createTaskWithDetails("课程", {
  text: "新建含子任务",
  startDate: "2026-12-26",
  due: "2026-12-28",
  priority: "urgent",
  notes: "重点复核",
  subtasks: [{ text: "子任务1", completed: true }, { text: "子任务2", completed: false }],
  requestId: "req-once-1",
});
assert.equal(firstCreate.ok, true);
const dupCreate = await syncSvc.createTaskWithDetails("课程", {
  text: "新建含子任务",
  requestId: "req-once-1",
});
assert.equal(dupCreate.duplicate, true);
const afterTasks = await syncSvc.getTasks("课程");
assert.equal(afterTasks.length, 2);
assert.equal(afterTasks[1].notes, "重点复核");
assert.equal(afterTasks[1].progress, 50);
console.log("✓ P3 后端全边界：三视图一致(9/6)、本周≠未来七天、缩放甘特+独立里程碑、闰日、幂等创建与旧数据兼容");

// ── ActivityLogService 按日/文件去重明细与区间统计 ──
const { ActivityLogService } = load("src/services/ActivityLogService.ts");
const logApp = {
  vault: { configDir: ".obsidian", adapter: { exists: async () => false, read: async () => "{}", write: async () => {}, mkdir: async () => {} } },
};
globalThis.window.setTimeout = () => 1;
globalThis.window.clearTimeout = () => {};
const logSvc = new ActivityLogService(logApp);
// 模拟同一文件连续编辑 10 次，以及同名不同路径文件
for (let i = 0; i < 10; i++) logSvc.logActivity("note_edited", "课程/笔记/第09章.md");
logSvc.logActivity("note_edited", "课程/附录/第09章.md");
logSvc.logActivity("note_created", "课程/笔记/新笔记.md");
const todayStr = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();
const dayDetails = logSvc.getDailyDetails(todayStr);
assert.equal(dayDetails.length, 3);
assert.equal(dayDetails.find(e => e.path === "课程/笔记/第09章.md").count, 10);
const range = logSvc.getRangeStats(todayStr, todayStr);
assert.equal(range.uniqueFiles, 3); // 笔记/第09章 + 附录/第09章 + 新笔记
assert.equal(range.createdFiles, 1);
assert.equal(range.editEvents, 11);
// 自动变更不污染手工编辑统计
logSvc.markAutomatedPath("课程/自动标签.md", 5000);
logSvc.logActivity("note_edited", "课程/自动标签.md");
assert.equal(logSvc.getRangeStats(todayStr, todayStr).uniqueFiles, 3);
assert.equal(logSvc.getRangeStats(todayStr, todayStr).editEvents, 11);
// task_reopened 独立计数
logSvc.logActivity("task_reopened", "课程", { taskId: "t-reopen" });
assert.equal(logSvc.getRangeStats(todayStr, todayStr).taskReopened, 1);
// 关闭明细记录后不再写入新明细
logSvc.setDetailLoggingEnabled(false);
logSvc.logActivity("note_edited", "课程/不记录.md");
assert.equal(logSvc.getDailyDetails(todayStr).some(e => e.path === "课程/不记录.md"), false);
logSvc.setDetailLoggingEnabled(true);
logSvc.clearDetailLog();
assert.equal(logSvc.getDailyDetails(todayStr).length, 0);
console.log("✓ ActivityLog 去重明细：10 次编辑计 1 篇、同名异路径计 2 篇、自动变更隔离、任务重开、暂停与清理");

// ── 正文分批可取消搜索服务 ──
const { searchWorkspaceContent } = load("src/homepage/services/search-service.ts");
const mkFile = (p, ext = "md") => {
  const name = p.split("/").pop();
  const basename = ext === "md" ? name.slice(0, -3) : name.replace(/\.[^.]+$/, "");
  return Object.assign(new TFile(), { path: p, name, basename, extension: ext });
};
const fTitle = mkFile("课程/换算截面.md");
const fHead = mkFile("课程/第09章.md");
const fBody = mkFile("课程/复习.md");
const fPdf = mkFile("课程/换算截面.pdf", "pdf");
const bodyContents = new Map([
  [fTitle.path, "# 换算截面"],
  [fHead.path, "# 第九章\n## 9.2 换算截面\n"],
  [fBody.path, "重点公式推导涉及换算截面概念。"],
]);
let pdfReadCount = 0;
const searchApp = {
  vault: {
    getFiles: () => [fBody, fHead, fTitle, fPdf],
    cachedRead: async f => {
      if (f.extension === "pdf") { pdfReadCount++; return "换算截面"; }
      return bodyContents.get(f.path) ?? "";
    },
  },
  metadataCache: {
    getFileCache: f => f === fHead ? {
      frontmatter: { aliases: ["换算截面笔记"] },
      headings: [{ heading: "9.2 换算截面", position: { start: { line: 1 } } }],
    } : null,
  },
};
const searchHits = await searchWorkspaceContent(searchApp, {
  query: "换算截面",
  tasks: [{ id: "t1", projectPath: "课程", text: "复习换算截面", completed: false, line: 0, raw: "t1" }],
});
assert.equal(pdfReadCount, 0); // PDF 不读正文
assert.equal(searchHits[0].kind, "title");
assert.equal(searchHits[0].path, fTitle.path);
assert.equal(searchHits[1].kind, "title");
assert.equal(searchHits[1].path, fPdf.path);
assert.equal(searchHits[2].kind, "heading");
assert.equal(searchHits[2].path, fHead.path);
assert.equal(searchHits[2].line, 1);
assert.equal((await searchWorkspaceContent(searchApp, { query: "换算截面笔记" }))[0].kind, "alias");
assert.equal(searchHits.some(h => h.kind === "body" && h.path === fBody.path), true);
assert.equal(searchHits.some(h => h.kind === "task"), true);
const aborted = new AbortController();
aborted.abort();
assert.deepEqual(await searchWorkspaceContent(searchApp, { query: "换算截面", signal: aborted.signal }), []);
console.log("✓ 分批全文搜索：排序正确、PDF 不读正文、AbortSignal 取消生效");

// ── P5 每日回顾与统计下钻投影 ──
const { buildDailyReviewModel, buildStatsPanelModel, buildStatsTrend } = load("src/homepage/services/review-stats.ts");
const chartRange = {
  startDate: "2026-12-30", endDate: "2027-01-02",
  daily: [
    { date: "2026-12-30", taskCompleted: 2, focusSeconds: 125, noteEdited: 2 },
    { date: "2027-01-01", taskCompleted: 1, focusSeconds: 0, noteEdited: 1 },
  ],
  entries: ["note_edited", "note_created"].map(type => ({ type, date: "2026-12-30", path: "课程/a.md" })),
};
const chartDays = buildStatsTrend(chartRange);
assert.deepEqual(chartDays.map(p => p.task), [2, 0, 1, 0]);
assert.equal(chartDays[0].note, 1);
assert.equal(chartDays[2].incomplete, true);
assert.equal(chartDays[0].clock, 125);
const chartYear = buildStatsTrend({ ...chartRange, endDate: "2027-12-30" });
assert.ok(chartYear.length <= 31);
assert.equal(chartYear.at(-1).end, "2027-12-30");
assert.equal(chartYear.reduce((sum, p) => sum + p.task, 0), 3);
assert.equal(buildStatsTrend(range)[0].task, range.taskCompleted);
console.log("✓ 洞悉趋势：跨年、空白日、笔记去重、缺失明细、长区间分组与汇总一致");
const failedReview = buildDailyReviewModel({
  dateKey: todayStr,
  dateLabel: todayStr,
  range: { ...range, entries: [] },
  projects: [{ name: "课程", folderPath: "课程" }],
  tasks: [],
  taskLoadError: "读取失败",
  onOpenPath() {}, onOpenProject() {}, onPrevDay() {}, onNextDay() {},
});
assert.equal(failedReview.error, "读取失败");
const namedReview = buildDailyReviewModel({
  dateKey: todayStr, dateLabel: todayStr,
  range: { ...range, entries: [{ type: "task_completed", path: "课程", taskId: "t1", lastAt: Date.now(), count: 1 }] },
  projects: [{ name: "课程", folderPath: "课程" }],
  tasks: [{ id: "t1", projectPath: "竞赛", text: "其他项目" }, { id: "t1", projectPath: "课程", text: "复习章节" }],
  onOpenPath() {}, onOpenProject() {}, onPrevDay() {}, onNextDay() {},
});
assert.equal(namedReview.groups[0].rows[0].title, "复习章节");
console.log("✓ 每日回顾按项目与任务 ID 匹配任务名");
const statsModel = buildStatsPanelModel({
  rangeLabel: "今日",
  ranges: [],
  range: {
    startDate: todayStr,
    endDate: todayStr,
    uniqueFiles: 1,
    createdFiles: 0,
    editEvents: 2,
    taskCompleted: 0,
    activeDays: 1,
    activeProjects: [],
    focusSeconds: 0,
    detailSinceDate: todayStr,
    hasLegacyOnlyDays: true,
    entries: [{ date: todayStr, type: "note_edited", path: "课程/笔记/第09章.md", firstAt: 1, lastAt: 2, count: 2 }],
  },
  projects: [{ projectId: "proj-concrete", name: "混凝土", folderPath: "课程" }],
  tasks: [],
  expandedProjectKeys: new Set(["课程"]),
  focusSecondsByProject: { "proj-concrete": 2700 },
  onToggleExpand() {}, onOpenProject() {}, onOpenPath() {},
});
assert.equal(statsModel.focusLabel, "未记录");
assert.equal(statsModel.rows.length, 1);
assert.equal(statsModel.rows[0].focusLabel, "45 分钟");
assert.equal(statsModel.rows[0].focusSeconds, 2700);
assert.equal(statsModel.rows[0].files[0].relativePath, "笔记/第09章.md");
assert.ok(statsModel.footnote.includes(todayStr));
const legacyReview = buildDailyReviewModel({
  dateKey: "2026-12-01",
  dateLabel: "2026-12-01",
  range: { ...range, entries: [], hasLegacyOnlyDays: true },
  projects: [],
  tasks: [],
  onOpenPath() {}, onOpenProject() {}, onPrevDay() {}, onNextDay() {},
});
assert.ok(legacyReview.dateLabel.includes("仅有历史汇总"));
// 同一笔记跨本地午夜手改，热力图与日志的统计单位不同。
{
  const { HomepageStatsService } = load("src/homepage/HomepageStatsService.ts");
  const after = new Date();
  after.setHours(0, 1, 0, 0);
  const before = new Date(after.getTime() - 120000);
  const files = ["甲/周报.md", "乙/周报.md"].map(path => ({
    path, stat: { ctime: +before, mtime: +after },
  }));
  const heat = new HomepageStatsService({ vault: { getMarkdownFiles: () => files } });
  const log = new ActivityLogService(logApp);
  const first = log.formatDate(before), last = log.formatDate(after);
  for (const [field, expected] of [["ctime", [2, 0]], ["mtime", [0, 2]]]) {
    const grid = heat.getHeatmapData(14, field);
    assert.deepEqual([first, last].map(key => grid.find(d => d.date === key).count), expected);
  }
  const projects = ["乙", "甲"].map(folderPath => ({ name: "同名", projectId: folderPath, folderPath }));
  const clock = Date.now;
  try {
    for (const time of [before, after]) {
      log.getToday = () => log.formatDate(time);
      Date.now = () => +time;
      log.logActivity("note_edited", files[0].path);
    }
    log.logActivity("note_edited", files[1].path);
    for (const type of ["task_completed", "task_reopened"]) {
      log.logActivity(type, "甲", { taskId: "1", projectId: "甲" });
    }
  } finally { Date.now = clock; }
  assert.equal(log.getRangeStats(first, first).uniqueFiles, 1);
  const period = log.getRangeStats(first, last);
  assert.deepEqual([period.uniqueFiles, period.editEvents, period.taskCompleted, period.taskReopened], [2, 3, 1, 1]);
  const opened = [];
  const options = {
    projects, tasks: projects.map(p => ({ id: "1", projectPath: p.folderPath, text: p.name, completed: false })),
    onOpenPath: path => opened.push(path), onOpenProject: p => opened.push(p.projectId),
  };
  const review = buildDailyReviewModel({ ...options, dateKey: last, dateLabel: last, range: log.getRangeStats(last, last) });
  assert.equal(review.completedCount, 0);
  const group = review.groups.find(g => g.key === "甲");
  group.rows.find(r => r.kind === "edit").onOpen();
  group.rows.find(r => r.kind === "complete").onOpen();
  assert.deepEqual(opened.splice(0), ["甲/周报.md", "甲"]);
  const stats = buildStatsPanelModel({ ...options, range: period, ranges: [], expandedProjectKeys: new Set(["甲"]) });
  assert.equal(stats.completedTasks, 1);
  assert.equal(stats.rows.length, 2);
  const row = stats.rows.find(r => r.key === "甲");
  assert.deepEqual([row.completedTasks, row.updatedNotes, row.focusLabel], [0, 1, "未记录"]);
  row.files[0].onOpen();
  row.onOpenProject();
  assert.deepEqual(opened, ["甲/周报.md", "甲"]);
  console.log("✓ 洞悉跨午夜、同名项目文件下钻、重开任务事件与当前状态分离");
}

// UTC+8 凌晨 02:30 (前一日 18:30Z) 必须归入本地次日
const prevTZ = process.env.TZ;
process.env.TZ = "Asia/Shanghai";
const midnightReview = buildDailyReviewModel({
  dateKey: "2026-12-27",
  dateLabel: "2026-12-27",
  range: { ...range, entries: [] },
  projects: [{ name: "课程", folderPath: "课程" }],
  tasks: [{ id: "m1", projectPath: "课程", text: "凌晨完成", completed: true, completedAt: "2026-12-26T18:30:00.000Z", line: 0, raw: "m1" }],
  onOpenPath() {}, onOpenProject() {}, onPrevDay() {}, onNextDay() {},
});
process.env.TZ = prevTZ;
assert.equal(midnightReview.completedCount, 1);
console.log("✓ 每日回顾与统计下钻：异常透传、单项目真实专注时长、旧日期汇总说明、UTC+8 凌晨不跨日");

// ── 原生 YAML 项目标签预览与幂等应用 ──
const { previewProjectTagChanges, applyProjectTagChanges, projectIdentityTags, supplementProjectTags } = load("src/homepage/services/project-tag-service.ts");
const tagOk = mkFile("课程/好笔记.md");
const tagBad = mkFile("课程/损坏笔记.md");
const fmStore = new Map([[tagOk.path, { tags: ["手工标签"], title: "保留属性" }]]);
const tagApp = {
  vault: {
    getMarkdownFiles: () => [tagOk, tagBad],
    cachedRead: async f => f === tagBad ? "---\ntags: [unclosed\n正文" : "---\ntags: [手工标签]\n---\n正文",
  },
  metadataCache: {
    getFileCache: f => f === tagOk ? { frontmatter: fmStore.get(f.path) } : null,
  },
  fileManager: {
    processFrontMatter: async (f, fn) => {
      const fm = fmStore.get(f.path);
      fn(fm);
      fmStore.set(f.path, fm);
    },
  },
};
const plan1 = await previewProjectTagChanges(tagApp, "课程", { addTag: "项目/混凝土" });
assert.equal(plan1.counts.add, 1);
assert.equal(plan1.counts.skipped, 1);
const res1 = await applyProjectTagChanges(tagApp, plan1);
assert.equal(res1.updated, 1);
assert.deepEqual(fmStore.get(tagOk.path).tags, ["手工标签", "项目/混凝土"]);
assert.equal(fmStore.get(tagOk.path).title, "保留属性");
const plan2 = await previewProjectTagChanges(tagApp, "课程", { addTag: "项目/混凝土" });
assert.equal(plan2.counts.add, 0);
assert.equal(plan2.counts.unchanged, 1);
console.log("✓ 原生 YAML 项目标签：保留手工标签与其他属性、跳过损坏 YAML、重复运行幂等");
const pair = projectIdentityTags("课程", "结构 设计");
assert.deepEqual(pair, ["课程", "结构_设计"]);
tagOk.extension = "md";
tagApp.vault.read = tagApp.vault.cachedRead;
tagApp.vault.getAbstractFileByPath = () => tagOk;
assert.equal(await supplementProjectTags(tagApp, tagOk, pair, () => false), false);
assert.equal(await supplementProjectTags(tagApp, tagOk, pair, () => true), true);
assert.deepEqual(fmStore.get(tagOk.path).tags, ["手工标签", "项目/混凝土", ...pair]);
assert.equal(await supplementProjectTags(tagApp, tagOk, pair, () => true), false);

// ── 极简无分支每项目 Git 引擎（真实临时仓库全流程验证） ──
const { ProjectGitService, detectGitEnvironment } = load("src/homepage/services/project-git-service.ts");
const { computeArchiveTargetPath } = load("src/homepage/services/project-archive-service.ts");
const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "zendian-git-test-"));
const execGit = (args, cwd) => new Promise((resolve, reject) => {
  execFile("git", args, { cwd, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) reject(new Error(stderr || err.message));
    else resolve({ stdout: stdout ?? "", stderr: stderr ?? "" });
  });
});
try {
  const projRel = "10_课程/混凝土结构";
  const projAbs = path.join(tmpVault, projRel);
  fs.mkdirSync(projAbs, { recursive: true });
  fs.writeFileSync(path.join(projAbs, "第09章.md"), "# 初稿\n", "utf8");
  fs.writeFileSync(path.join(projAbs, ".gitignore"), "# 手工规则\n*.psd\n", "utf8");
  fs.writeFileSync(path.join(projAbs, "大包.zip"), "binary-zip", "utf8");

  const gitSvc = new ProjectGitService({ vault: {} }, {
    vaultBasePath: tmpVault,
    existsSync: target => fs.existsSync(target),
    readFileSync: target => fs.readFileSync(target, "utf8"),
    writeFileSync: (target, content) => fs.writeFileSync(target, content, "utf8"),
    resolve: (...parts) => path.resolve(...parts),
    relative: (from, to) => path.relative(from, to),
    execGit,
  });

  // 1. 自动创建独立项目仓库 + 合并受管 .gitignore（保留手工规则）
  const init1 = await gitSvc.ensureProjectRepo(projRel, { gitIgnore: ["*.dwg"] });
  assert.equal(init1.ok, true);
  assert.equal(init1.created, true);
  const gitignoreText = fs.readFileSync(path.join(projAbs, ".gitignore"), "utf8");
  assert.ok(gitignoreText.includes("*.psd"));
  assert.ok(gitignoreText.includes("*.zip"));
  assert.ok(gitignoreText.includes("*.dwg"));

  // 2. 自动暂存忽略 *.zip 与 *.dwg
  assert.equal(await gitSvc.stageProjectChanges(projRel, { gitIgnore: ["*.dwg"] }), true);
  const stagedState = await gitSvc.getProjectState(projRel);
  assert.ok(stagedState.stagedFiles.includes("第09章.md"));
  assert.ok(!stagedState.stagedFiles.includes("大包.zip"));
  // 首次提交前预览走摘要模式
  const firstDiff = await gitSvc.getProjectDiff(projRel);
  assert.equal(firstDiff.approximate, true);

  // 3. 手动提交（提交名 + 备注说明）
  const cp1 = await gitSvc.commitCheckpoint(projRel, "完成第九章初稿", { notes: "含基本公式整理" });
  assert.equal(cp1.ok, true);
  const hash1 = (await gitSvc.getProjectState(projRel)).commits[0].hash;
  assert.equal((await gitSvc.getProjectState(projRel)).commits[0].body, "含基本公式整理");

  // 4. 修改后再暂存并提交第二个检查点，测试恢复并自动备份未提交改动
  fs.writeFileSync(path.join(projAbs, "第09章.md"), "# 第二版\n新增换算截面\n", "utf8");
  assert.equal(await gitSvc.stageProjectChanges(projRel), true);
  const diff2 = await gitSvc.getProjectDiff(projRel);
  assert.equal(diff2.available, true);
  assert.ok(diff2.preview.some(l => l.kind === "added" && l.text.includes("新增换算截面")));
  const cp2 = await gitSvc.commitCheckpoint(projRel, "补充换算截面", { notes: "9.2 小节" });
  assert.equal(cp2.ok, true);
  fs.writeFileSync(path.join(projAbs, "第09章.md"), "# 未提交临时改动\n", "utf8");
  fs.writeFileSync(path.join(projAbs,"新增资料.txt"),"需保留");
  const beforePreview = (await execGit(["status","--porcelain"],projAbs)).stdout;
  const preview = await gitSvc.previewRestore(projRel, hash1);
  assert(preview.preserve.includes("新增资料.txt"));
  assert(preview.overwrite.includes("第09章.md"));
  assert.equal((await execGit(["status","--porcelain"],projAbs)).stdout,beforePreview);
  assert.equal((await gitSvc.restoreToCommit(projRel, hash1, { preview:{...preview,head:"stale"} })).ok,false);
  assert.equal((await gitSvc.restoreToCommit(projRel, hash1, {guard:async()=>false})).ok,false);
  assert.equal(fs.readFileSync(path.join(projAbs,"第09章.md"),"utf8"),"# 未提交临时改动\n");
  fs.writeFileSync(path.join(projAbs,"第09章.md"),"临时外部修改");
  assert.equal((await gitSvc.restoreToCommit(projRel,hash1,{preview})).ok,false);
  assert.equal(fs.readFileSync(path.join(projAbs,"第09章.md"),"utf8"),"临时外部修改");
  fs.writeFileSync(path.join(projAbs,"第09章.md"),"# 未提交临时改动\n");
  gitSvc.runtimeOverride.execGit=async(args,cwd)=>{
    if(args[0]==="commit")throw Error("模拟备份失败");
    return execGit(args,cwd);
  };
  const failedBackup=await gitSvc.restoreToCommit(projRel,hash1,{preview});
  assert.match(failedBackup.message,/模拟备份失败/);
  assert.equal(fs.readFileSync(path.join(projAbs,"第09章.md"),"utf8"),"# 未提交临时改动\n");
  gitSvc.runtimeOverride.execGit=execGit;
  const restoring = gitSvc.restoreToCommit(projRel,hash1,{preview});
  assert.equal((await gitSvc.commitCheckpoint(projRel,"不能并发")).ok,false);
  const restored = await restoring;
  assert.equal(restored.ok, true);
  assert.ok(restored.backupHash);
  assert.equal(fs.readFileSync(path.join(projAbs,"新增资料.txt"),"utf8"),"需保留");
  assert.equal((await execGit(["show",restored.backupHash+":第09章.md"],projAbs)).stdout,"# 未提交临时改动\n");
  const ignorePath = path.join(projAbs, ".gitignore");
  let saves=0;
  const persist=async()=>{saves++;return true};
  const wrong=await gitSvc.saveIgnoreRules(projRel,{guard:async()=>false},persist);
  assert.equal(wrong.ok,false);
  assert.equal((await gitSvc.saveIgnoreRules(projRel,{gitIgnore:["# >>> ZENdian managed ignore >>>"]},persist)).ok,false);
  assert.equal(saves,0);
  const rules=await gitSvc.saveIgnoreRules(projRel,{gitIgnore:["*.bak"]},persist);
  assert.equal(rules.ok,true);assert.equal(saves,1);
  assert(fs.readFileSync(ignorePath,"utf8").includes("*.bak"));
  assert(fs.readFileSync(ignorePath,"utf8").includes("*.psd"));
  const originalExec=gitSvc.runtimeOverride.execGit;
  gitSvc.runtimeOverride.execGit=async()=>{throw Error("git 缺失")};
  assert.equal((await gitSvc.getProjectState(projRel)).available,false);
  assert.equal((await gitSvc.saveIgnoreRules(projRel,{},persist)).ok,false);
  gitSvc.runtimeOverride.execGit=async(args,cwd)=>args[0]==="ls-files"&&args[1]==="-u"?{stdout:"conflict"}:originalExec(args,cwd);
  assert.equal((await gitSvc.commitCheckpoint(projRel,"不应提交")).ok,false);
  await assert.rejects(gitSvc.previewRestore(projRel,hash1),/冲突/);
  gitSvc.runtimeOverride.execGit=originalExec;
  const malformed=fs.readFileSync(ignorePath,"utf8")+"# <<< ZENdian managed ignore <<<\n";
  fs.writeFileSync(ignorePath,malformed);
  assert.equal((await gitSvc.saveIgnoreRules(projRel,{},persist)).ok,false);
  assert.equal(fs.readFileSync(ignorePath,"utf8"),malformed);
  assert.equal(saves,1);
  assert.equal(fs.readFileSync(path.join(projAbs, "第09章.md"), "utf8"), "# 初稿\n");
  assert.equal(fs.existsSync(path.join(projAbs, ".git")), true);

  // 5. 越界与注入拦截
  assert.equal((await gitSvc.getProjectDiff(projRel, "HEAD;rm -rf /")).available, false);
  assert.equal((await gitSvc.ensureProjectRepo("../outside")).ok, false);

  // 6. 归档路径计算 + 归档冻结（保留 .git，可无损取消归档）
  assert.equal(computeArchiveTargetPath(projRel), "10_课程/归档/混凝土结构");
  assert.equal(computeArchiveTargetPath("10_课程/归档/混凝土结构"), null);
  assert.equal(computeArchiveTargetPath("独立项目"), "归档/独立项目");
  assert.equal((await gitSvc.ensureProjectRepo(projRel, { archived: true })).ok, false);
  assert.equal(await gitSvc.stageProjectChanges(projRel, { archived: true }), false);
  assert.equal((await gitSvc.commitCheckpoint(projRel, "冻结后", { archived: true })).ok, false);
  assert.equal((await gitSvc.restoreToCommit(projRel, hash1, { archived: true })).ok, false);
  assert.equal((await gitSvc.getProjectState(projRel, { archived: true })).archived, true);

  // 7. 本机 Git 环境检测（正常 / 未安装 ENOENT / macOS 占位工具 / 组件异常 / 输出异常）
  const baseRt = {
    vaultBasePath: tmpVault,
    existsSync: () => true,
    readFileSync: () => "",
    writeFileSync: () => {},
    resolve: (...parts) => path.resolve(...parts),
    relative: (from, to) => path.relative(from, to),
  };
  const realEnv = await detectGitEnvironment({ vault: {} }, { ...baseRt, execGit });
  assert.equal(realEnv.status, "ok");
  assert.ok(realEnv.version?.startsWith("git version "));
  assert.ok(Boolean(realEnv.execPath));

  const missingEnv = await detectGitEnvironment({ vault: {} }, {
    ...baseRt,
    execGit: async () => { const e = new Error("spawn git ENOENT"); e.code = "ENOENT"; throw e; },
  });
  assert.equal(missingEnv.status, "missing");

  const xcrunEnv = await detectGitEnvironment({ vault: {} }, {
    ...baseRt,
    execGit: async () => ({ stdout: "", stderr: "xcode-select: note: No developer tools were found" }),
  });
  assert.equal(xcrunEnv.status, "missing");

  const brokenExecEnv = await detectGitEnvironment({ vault: {} }, {
    ...baseRt,
    execGit: async (args) => {
      if (args[0] === "--version") return { stdout: "git version 2.45.0\n", stderr: "" };
      throw new Error("permission denied");
    },
  });
  assert.equal(brokenExecEnv.status, "error");
  assert.ok(brokenExecEnv.detail.includes("permission denied"));

  const weirdOutEnv = await detectGitEnvironment({ vault: {} }, {
    ...baseRt,
    execGit: async () => ({ stdout: "not git at all", stderr: "" }),
  });
  assert.equal(weirdOutEnv.status, "error");

  console.log("✓ 单轨无分支项目 Git：受管 .gitignore 保留手工规则、首次摘要预览、提交名+备注、自动备份恢复、归档冻结保留历史、本机环境检测");
} finally {
  fs.rmSync(tmpVault, { recursive: true, force: true });
}

// ── P4 外部目录按设备绑定、五类专属概览与新建目录预览 ──
const { ExternalFolderService } = load("src/homepage/services/external-folder-service.ts");
const { buildProjectOverviewModel } = load("src/homepage/services/project-overview-service.ts");
const { previewProjectCreation } = load("src/homepage/services/ProjectCreationService.ts");

const extStore = {};
const extApp = {
  loadLocalStorage: k => extStore[k],
  saveLocalStorage: (k, v) => { extStore[k] = v; },
};
const extSvc = new ExternalFolderService(extApp, {
  existsSync: p => p === "/Volumes/LiveDisk",
});
assert.equal(extSvc.addBinding("proj-r1", "30_研究/黄土高原", { label: "原始数据", localPath: "/Volumes/LiveDisk" }).ok, true);
assert.equal(extSvc.addBinding("proj-r1", "30_研究/黄土高原", { label: "离线盘", localPath: "/Volumes/Offline" }).ok, true);
const bindings = extSvc.getBindings("proj-r1", "30_研究/黄土高原");
assert.equal(bindings.length, 2);
assert.equal(bindings[0].status, "connected");
assert.equal(bindings[1].status, "disconnected");
assert.equal(extSvc.removeBinding("proj-r1", "30_研究/黄土高原", bindings[0].id), true);
assert.equal(extSvc.getBindings("proj-r1", "30_研究/黄土高原").length, 1);

{
  const folder = { label: "模拟", localPath: "/Volumes/LiveDisk" };
  const path = "甲/同名";
  assert.equal(extSvc.addBinding(null, path, folder).ok, true);
  assert.equal(extSvc.addBinding("a", path, folder).ok, false);
  assert.equal(extSvc.addBinding("a", path, { ...folder, localPath: "/Volumes/Offline" }).ok, true);
  assert.equal(extSvc.getBindings("a", path).length, 2);
  assert.equal(extSvc.addBinding("b", "乙/同名", folder).ok, true);
  const blocked = new ExternalFolderService({ ...extApp, saveLocalStorage() { throw Error("只读"); } });
  assert.equal(blocked.removeBinding("a", path, extSvc.getBindings("a", path)[0].id), false);
  assert.equal(extSvc.getBindings("a", path).length, 2);
  assert.equal(extSvc.getBindings("b", "乙/同名").length, 1);
}

const courseOverview = buildProjectOverviewModel({
  data: { name: "混凝土结构", type: "课程", description: "", tasks: [], deliverables: [], createdAt: "2026-12-01" },
  statusLabel: "推进中",
  recentFiles: [
    { name: "第10章", path: "10_课程/混凝土结构/第10章.md", mtime: 2 },
    { name: "第09章", path: "10_课程/混凝土结构/第09章.md", mtime: 1 },
  ],
  externalFolders: [],
  formatTime: () => "刚刚",
  onOpenFile() {}, onOpenTasks() {}, onOpenExternal() {},
});
assert.equal(courseOverview.kind, "course");
assert.equal(courseOverview.continueItem.title, "第09章");
assert.equal(courseOverview.items, undefined); // 空任务模块自动收起

const compOverview = buildProjectOverviewModel({
  data: {
    name: "结构竞赛", type: "竞赛", description: "", tasks: [], createdAt: "2026-12-01",
    deliverables: [
      { name: "计算书.pdf", path: "交付/计算书.pdf", status: "done" },
      { name: "模型初稿", path: "交付/模型", status: "in-progress" },
    ],
  },
  statusLabel: "复核中",
  recentFiles: [],
  externalFolders: extSvc.getBindings("proj-r1", "30_研究/黄土高原"),
  formatTime: () => "刚刚",
  onOpenFile() {}, onOpenTasks() {}, onOpenExternal() {},
});
assert.equal(compOverview.kind, "competition");
assert.equal(compOverview.resources[0].subtitle, "已完成");
assert.equal(compOverview.resources[1].subtitle, "制作中");
assert.equal(compOverview.resources[2].disconnected, true);

const previewApp = { vault: { getAbstractFileByPath: p => p === "10_课程/已存在" ? {} : null } };
const okPreview = previewProjectCreation(previewApp, {
  name: "新课程", parentPath: "10_课程", subfolders: [{ name: "笔记" }, { name: "资料" }],
});
assert.equal(okPreview.conflict, undefined);
assert.equal(okPreview.targetPath, "10_课程/新课程");
assert.equal(okPreview.tree.length, 4);
const badPreview = previewProjectCreation(previewApp, {
  name: "已存在", parentPath: "10_课程", subfolders: [],
});
assert.ok(badPreview.conflict.includes("已存在"));
const nestedPreview = previewProjectCreation(previewApp, {
  name: "子项目", parentPath: "10_课程/混凝土结构", subfolders: [], existingProjectPaths: ["10_课程/混凝土结构"],
});
assert.ok(nestedPreview.conflict.includes("不能创建在另一项目内部"));
console.log("✓ P4 外部目录按设备绑定、五类专属概览（空模块收起/真实交付状态/断盘提示）与新建目录预览（含嵌套冲突）");

// Masthead 1.1 — no live network or changes to vault settings.
{
  const { mastheadText } = load("src/homepage/masthead.ts");
  for (const [start, end, phrase] of [
    [0, 4, "夜深了"], [5, 8, "早上好"], [9, 11, "上午好"], [12, 13, "中午好"],
    [14, 17, "下午好"], [18, 22, "晚上好"], [23, 23, "夜深了"],
  ]) {
    for (const [hour, minute] of [[start, 0], [end, 59]]) {
      const now = new Date(2026, 11, 27, hour, minute);
      assert.equal(mastheadText(now, "  ").greeting, phrase);
      assert.deepEqual(mastheadText(now, " Junkey 王 "), { greeting: phrase + "，Junkey 王", date: "12月27日 · 星期日" });
    }
  }
  assert.equal(mastheadText(new Date(2027, 0, 1)).date, "1月1日 · 星期五");
  const { HomepageWeatherService } = load("src/homepage/HomepageWeatherService.ts");
  const weather = new HomepageWeatherService();
  const savedFetch = globalThis.fetch;
  try {
    let calls = 0;
    const reply = value => ({ ok: true, json: async () => value });
    globalThis.fetch = async url => {
      calls++;
      if (url.includes("geocoding")) return reply({ results: [{ name: "合肥", latitude: 31, longitude: 117 }] });
      assert.match(url, /is_day/);
      return reply({ current: { temperature_2m: 0, weather_code: 0, is_day: 0 } });
    };
    assert.equal((await weather.getWeather(" 合肥 ")).temperature, 0);
    assert.equal((await weather.getWeather("合肥")).icon, "moon");
    assert.equal(calls, 2);
    let resolve; const delayed = { promise: new Promise(done => { resolve = done; }) };
    globalThis.fetch = () => delayed.promise;
    const old = weather.getWeather("30,120");
    await Promise.resolve();
    globalThis.fetch = async () => reply({ current: { temperature_2m: -5, weather_code: 0, is_day: 1 } });
    assert.equal((await weather.getWeather("32,118")).temperature, -5);
    resolve(reply({ current: { temperature_2m: 30, weather_code: 0 } }));
    assert.equal(await old, null);
    globalThis.fetch = async () => { throw Error("offline"); };
    assert.equal((await weather.getWeather("32,118")).icon, "sun");
    assert.equal(await weather.getWeather("31,117"), null);
    globalThis.fetch = async () => reply({ current: { temperature_2m: null, weather_code: 0 } });
    assert.equal(await weather.getWeather("31,117"), null);
  } finally {
    globalThis.fetch = savedFetch;
  }
  console.log("✓ 页眉问候时段、跨年、空用户名、天气昼夜、零度与负温、缓存、断网和城市切换");
}

{
  const { summarizeRhythm, previousMonthCutoff } = load("src/homepage/HomepageStatsService.ts");
  const now = new Date(2027, 0, 3);
  const days = [
    { date: "2026-11-30", count: 1 },
    { date: "2026-12-03", count: 7 },
    { date: "2026-12-31", count: 8 },
    { date: "2027-01-01", count: 0 },
    { date: "2027-01-03", count: 4 },
    { date: "2027-01-04", count: 9 },
  ];
  assert.deepEqual(summarizeRhythm(days, now), { activeDays: 4, currentMonthTotal: 4, delta: -3 });
  assert.deepEqual(summarizeRhythm(days.slice(3), now), { activeDays: 1, currentMonthTotal: 4, delta: 4 });
  assert.deepEqual(summarizeRhythm([], now), { activeDays: 0, currentMonthTotal: 0, delta: 0 });
  assert.equal(previousMonthCutoff(new Date(2024, 2, 31)).getDate(), 29);
  assert.equal(previousMonthCutoff(new Date(2025, 2, 31)).getDate(), 28);
  console.log("✓ 创作节律：跨年、上月零更新、空数据、未来日期与活跃天数");
}

{
  const { recentActivity, todayFocus, focusSchedule } = load("src/homepage/services/workbench.ts");
  const today = "2026-12-27";
  const task = { id: "same", projectId: "B", projectPath: "B", text: "复核", startDate: "2026-12-25" };
  const done = { ...task, completed: true, completedAt: today + "T10:00:00" };
  assert.deepEqual(todayFocus([task, done, { ...done, completedAt: "2026-12-26T10:00:00" }], today), [task, done]);
  assert.equal(focusSchedule({ ...task, due: today, dueTime: "20:00" }, today), "20:00");
  const activity = recentActivity([
    { type: "task_completed", taskId: "same", projectId: "B", path: "旧目录", lastAt: 1 },
    { type: "note_edited", path: "笔记/A.md", lastAt: 3 },
    { type: "note_edited", path: "附录/A.md", lastAt: 2 },
    { type: "note_edited", path: "隐藏.md", automated: true, lastAt: 4 },
  ], [{ ...task, projectId: "A", text: "同 ID 的其他任务" }, task]);
  assert.deepEqual(activity.map(item => item.subject), ["笔记 / A", "附录 / A", "复核"]);
  console.log("✓ 工作台：跨日完成、截止时刻、同名笔记、跨项目同 ID 与自动动态过滤");
}

{
  const now = new Date(2026, 11, 27, 12);
  const rows = [
    { projectPath: "课程/同行", id: "1", text: "标题含 2026-12-29 截止", startDate: "2026-12-28" },
    { projectPath: "竞赛/同行", id: "2", text: "仅截止", due: "2026-12-29", dueTime: "20:00" },
    { projectPath: "竞赛/同行", id: "3", text: "跨年", startDate: "2026-12-30", due: "2027-01-05" },
  ];
  const current = projectWeek(rows, now, 0, () => {});
  assert.deepEqual(current.groups.map(group => group.name), ["课程/同行", "竞赛/同行"]);
  const [first, second] = current.groups;
  assert.notEqual(first.key, second.key);
  assert.equal(first.rows[0].due, undefined);
  assert.equal(first.rows[0].startDate, "2026-12-28");
  assert.equal(second.rows[0].dueTime, "20:00");
  assert.equal(second.rows[1].end, 6);
  assert.equal(second.rows[1].due, "2027-01-05");
  const next = projectWeek(rows, now, 7, () => {});
  assert.equal(next.groups[0].key, second.key);
  assert.equal(next.groups[0].name, "同行");
  console.log("✓ 首页七日计划：同名项目跨周身份、开始与截止独立、跨年截断保留原始日期");
}

// 只将概览编辑应用到仍匹配的项目字段，保留同项目其他写入。
{
  const { overviewDraft, applyOverviewDraft } = load("src/homepage/components/OverviewEditor.ts");
  const data = { projectId: "a", type: "科研", name: "同名", metadata: { deadline: "2027-05-15", tags: ["保留"] },
    overview: { markdown: "原文", extra: 1 }, researchStages: [
      { id: "old", commitHash: "old", state: "done", label: "早期" },
      { id: "latest", commitHash: "c", state: "current", label: "检查点" },
      { id: "m", label: "手动", state: "todo", hint: "保留" },
    ] };
  const write = (draft, action = "save") => applyOverviewDraft(data, "a", "科研", draft, action);
  const memo = overviewDraft(data, { kind: "memo", title: "研究备忘" });
  memo.value = "更新";
  for (const patch of [{projectId:"b"}, {archived:true}, {type:"生活"}, {overview:{markdown:"冲突"}}]) {
    const other = {...data, ...patch}, before = structuredClone(other);
    assert.equal(applyOverviewDraft(other, "a", "科研", memo, "save"), false);
    assert.deepEqual(other, before);
  }
  assert.equal(write(memo), true);
  assert.equal(data.overview.markdown, "更新");
  assert.equal(data.overview.extra, 1);
  const clearMemo = overviewDraft(data, { kind: "memo", title: "研究备忘" });
  clearMemo.value = "";
  assert.equal(write(clearMemo), true);
  assert.ok(data.overview.migratedAt);
  const exam = overviewDraft(data, { kind: "date" });
  assert.equal(write(exam, "clear"), true);
  assert.equal(data.metadata.deadline, undefined);
  assert.deepEqual(data.metadata.tags, ["保留"]);
  const stages = overviewDraft(data, { kind: "stages" });
  stages.commits = ["c", "b"].map((hash,i) => ({hash, shortHash:hash, message:hash, timestamp:20-i}));
  stages.selected.add("b");
  assert.equal(write(stages), true);
  assert.deepEqual(data.researchStages.map(s => s.id), ["old","git-b","latest","m"]);
  assert.equal(data.researchStages[2].state, "current");
  assert.equal(data.researchStages[3].hint, "保留");
  assert.equal(write(stages), false);
  const question = overviewDraft(data, {kind:"question"});
  assert.equal(write(question), false);
  question.text = "合成问题";
  assert.equal(write(question), true);
  const item = data.researchQuestions[0];
  item.linkedNote = "原始记录.md";
  const edit = overviewDraft(data, {kind:"question", id:item.id});
  edit.status = "verified";
  edit.conclusion = "可复现";
  assert.equal(write(edit), true);
  assert.equal(item.linkedNote, "原始记录.md");
  assert.equal(item.conclusion, "可复现");
  assert.equal(write(edit, "delete"), false);
  assert.equal(write(overviewDraft(data, {kind:"question", id:item.id}), "delete"), true);
  assert.equal(data.researchQuestions.length, 0);
  console.log("✓ 概览表单：日期清空、备忘保留、阶段顺序与历史提交、问题增改删、身份归档与冲突");
}

{
  const { JSDOM } = createRequire(new URL("../vendor/bore/package.json", import.meta.url))("jsdom");
  const { renderSearchResultsPanel } = load("src/homepage/components/SearchResultsPanel.ts");
  const { window } = new JSDOM("<main></main>");
  const host = window.document.querySelector("main");
  const calls = [];
  const hits = ["甲", "乙", "任务"].map((id, i) => ({
    id, kind: i === 2 ? "task" : "heading", title: "同名", relativePath: id + "/同名.md",
    onSelect: () => calls.push("open-" + id), onSplit: () => calls.push("split-" + id),
  }));
  const draw = (results, query = "同名") => renderSearchResultsPanel(host, {query, hits:results,totalCount:results.length});
  const rows = () => host.querySelectorAll(".zd-search-panel__hit");
  const splits = () => host.querySelectorAll(".zd-search-panel__secondary-btn");
  const preview = () => host.querySelector("aside").textContent;
  draw(hits);
  assert.equal(splits().length, 2);
  assert.match(preview(), /甲/);
  rows()[1].parentElement.dispatchEvent(new window.MouseEvent("mouseenter"));
  assert.match(preview(), /乙/);
  const stale = splits()[1];
  stale.focus();
  stale.click();
  rows()[1].click();
  draw([hits[0],hits[2],hits[1]]);
  assert.equal(window.document.activeElement, splits()[1]);
  assert.match(preview(), /乙/);
  rows()[1].focus();
  assert.match(preview(), /任务/);
  rows()[1].click();
  draw(hits, "新查询");
  assert.match(preview(), /甲/);
  stale.click();
  const old = rows()[0];
  draw([]);
  old.click();
  assert.equal(host.querySelector("aside"), null);
  assert.deepEqual(calls, ["split-乙","open-乙","open-任务"]);
  window.close();
  console.log("✓ 同名结果分栏与直达独立、任务无分栏、悬停与键盘预览、重新排序保焦及旧行失效");
}
