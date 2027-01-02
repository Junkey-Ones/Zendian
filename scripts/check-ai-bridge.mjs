import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const moduleCache = new Map();
const obsidianMock = {};
const httpsMock = {};
function loadTs(relPath) {
  const full = path.join(root, relPath);
  if (moduleCache.has(full)) return moduleCache.get(full);
  const src = fs.readFileSync(full, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: full,
  });
  const mod = { exports: {} };
  moduleCache.set(full, mod.exports);

  const customRequire = (id) => {
    if (id === "obsidian") return obsidianMock;
    if (id === "node:https") return httpsMock;
    if (id.startsWith(".")) {
      const candidate = path.resolve(path.dirname(full), id);
      const withExt = candidate.endsWith(".ts") ? candidate : `${candidate}.ts`;
      return loadTs(path.relative(root, withExt));
    }
    throw new Error(`Unexpected require in check-ai-bridge: ${id}`);
  };

  vm.runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    console,
    structuredClone, crypto:globalThis.crypto, TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
    Map,
    Set,
    Math,
    Promise,
    Error,
    RegExp,
    Array,
    String,
    Number,
    Boolean,
    Object,
    JSON,
  }, { filename: full });

  moduleCache.set(full, mod.exports);
  return mod.exports;
}

const { previewProjectTagChanges, applyProjectTagChanges } = loadTs("src/homepage/services/project-tag-service.ts");
const {
  probeClaudianBridge,
  openClaudianDraft,
  parseAiCommand,
  executeAiCommandPlan,
} = loadTs("src/services/claudian-bridge-service.ts");
const { createZENdianAPI } = loadTs("src/services/zendian-api.ts");

function makeMockTagApp(files) {
  const map = new Map(files.map((f) => [f.path, f]));
  return {
    vault: {
      getMarkdownFiles: () => Array.from(map.values()).filter((f) => f.path.endsWith(".md")),
      cachedRead: async (f) => f.content,
      getAbstractFileByPath: (p) => map.get(p) ?? null,
    },
    metadataCache: {
      getFileCache: (f) => ({ frontmatter: f.frontmatter }),
    },
    fileManager: {
      processFrontMatter: async (f, updater) => {
        updater(f.frontmatter);
      },
    },
  };
}

async function run() {
  const now = new Date(2026, 11, 27, 10, 0, 0); // 2026-12-27
  const projects = [
    { path: "20_竞赛/结构设计竞赛", name: "结构设计竞赛", projectId: "comp-1", type: "competition" },
    { path: "10_课程/重名课程", name: "重名课程", projectId: "course-a", type: "course" },
    { path: "10_课程/归档/重名课程", name: "重名课程", projectId: "course-b", type: "course" },
    { path: "50_生活/旧项目", name: "旧项目", projectId: "life-old", type: "life", archived: true },
  ];
  const baseSettings = {
    scope: "all-projects",
    allowReadProject: true,
    allowManageTasks: true,
    allowMaintainTags: true,
  };

  // 1. P0-01: Claudian API openDraft uses `text` and checks version === 1
  {
    let received = null;
    const appReady = {
      plugins: {
        getPlugin: (id) =>
          id === "realclaudian"
            ? {
                manifest: { version: "2.3.65" },
                api: {
                  version: 1,
                  getActiveSessionId: () => "sess-1",
                  openDraft: async (opts) => {
                    received = opts;
                  },
                },
              }
            : null,
      },
    };
    assert.equal(probeClaudianBridge(appReady).status, "ready");
    const res = await openClaudianDraft(appReady, "hello context");
    assert.equal(res.ok, true);
    assert.equal(received?.text, "hello context");
    assert.equal("prompt" in received, false);

    const appV2 = {
      plugins: {
        getPlugin: () => ({ manifest: { version: "3.0.0" }, api: { version: 2 } }),
      },
    };
    assert.equal(probeClaudianBridge(appV2).status, "no-api");

    const appUnauth = {
      plugins: {
        getPlugin: () => ({
          manifest: { version: "2.3.65" },
          api: {
            version: 1,
            getActiveSessionId: () => {
              throw new Error("allowPluginAPIActions disabled");
            },
          },
        }),
      },
    };
    assert.equal(probeClaudianBridge(appUnauth).status, "unauthorized");
    console.log("✓ P0-01 Claudian API text 参数、版本与授权状态检查");
  }

  // 2. P0-02: fail-closed current-project scope & live settings re-read
  {
    const plan = parseAiCommand("为「结构设计竞赛」创建复核任务，明天截止", projects, { now, settings: baseSettings });
    const scopedSettings = { ...baseSettings, scope: "current-project" };
    const noCurrent = await executeAiCommandPlan({}, plan, scopedSettings, {
      taskSyncService: { getTasks: async () => [], addTask: async () => true },
      currentProjectPath: null,
      now,
    });
    assert.equal(noCurrent.ok, false);
    assert.match(noCurrent.message, /未指定当前项目/);

    const revokedLive = await executeAiCommandPlan({}, plan, baseSettings, {
      taskSyncService: { getTasks: async () => [], addTask: async () => true },
      getLatestSettings: () => ({ ...baseSettings, scope: "readonly" }),
      now,
    });
    assert.equal(revokedLive.ok, false);
    assert.match(revokedLive.message, /只读模式/);
    console.log("✓ P0-02 current-project 空值默认拒绝与执行前实时权限复核");
  }

  // 3. P0-03: concurrent create-task serialized & deduplicated
  {
    const stored = [];
    let addCalls = 0;
    const taskSyncService = {
      getTasks: async () => [...stored],
      addTask: async (_proj, text, opts) => {
        addCalls++;
        await new Promise((r) => setTimeout(r, 15));
        stored.push({ text, due: opts.due || "", completed: false });
        return true;
      },
    };
    const plan = parseAiCommand("为「结构设计竞赛」创建并发测试任务，明天截止", projects, { now, settings: baseSettings });
    const [r1, r2] = await Promise.all([
      executeAiCommandPlan({}, plan, baseSettings, { taskSyncService, now }),
      executeAiCommandPlan({}, plan, baseSettings, { taskSyncService, now }),
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(addCalls, 1);
    assert.equal(stored.length, 1);
    assert.equal(r2.duplicateSkipped, true);

    const planOtherDate = parseAiCommand("为「结构设计竞赛」创建并发测试任务，后天截止", projects, { now, settings: baseSettings });
    const r3 = await executeAiCommandPlan({}, planOtherDate, baseSettings, { taskSyncService, now });
    assert.equal(r3.ok, true);
    assert.equal(addCalls, 2);
    console.log("✓ P0-03 并发创建任务串行去重，同名不同日期正常创建");
  }

  // 4. P0-04 & P0-05: tags + tag merged without losing manual tag; move/edit conflict skipped
  {
    const movedFile = {
      path: "10_课程/混凝土/笔记B.md",
      content: "---\ntags:\n  - 课程\n---\nbody",
      frontmatter: { tags: ["课程"] },
      stat: { mtime: 100 },
    };
    const editedFile = {
      path: "10_课程/混凝土/笔记C.md",
      content: "---\ntags:\n  - 课程\n---\nbody",
      frontmatter: { tags: ["课程"] },
      stat: { mtime: 100 },
    };
    const mergedFile = {
      path: "10_课程/混凝土/笔记A.md",
      content: "---\ntags:\n  - 课程\ntag: 手动标签\ncustom: keep\n---\nbody",
      frontmatter: { tags: ["课程"], tag: "手动标签", custom: "keep" },
      stat: { mtime: 100 },
    };
    const app = makeMockTagApp([mergedFile, movedFile, editedFile]);
    const tagPlan = await previewProjectTagChanges(app, "10_课程/混凝土", { addTag: "结构" });
    assert.equal(tagPlan.counts.scanned, 3);
    assert.equal(tagPlan.counts.add, 3);

    // 模拟预览后移动笔记B、手工修改笔记C标签
    movedFile.path = "50_生活/移动后/笔记B.md";
    editedFile.frontmatter.tags = ["课程", "用户新增"];

    const applied = await applyProjectTagChanges(app, tagPlan);
    assert.equal(applied.updated, 1);
    assert.equal(applied.conflicts, 2);
    assert.deepEqual(Array.from(mergedFile.frontmatter.tags), ["课程", "手动标签", "结构"]);
    assert.equal(mergedFile.frontmatter.custom, "keep");
    assert.equal("tag" in mergedFile.frontmatter, false);
    assert.deepEqual(Array.from(movedFile.frontmatter.tags), ["课程"]);
    assert.deepEqual(Array.from(editedFile.frontmatter.tags), ["课程", "用户新增"]);
    console.log("✓ P0-04/05 tags 与 tag 合并保留手工标签，移动与并发编辑冲突跳过");
  }

  // 5. P0-07: mixed dangerous command blocked; unrecognized command rejected
  {
    const mixed = parseAiCommand("删除结构设计竞赛文件并清理标签 #旧", projects, { now, settings: baseSettings });
    assert.equal(mixed.kind, "blocked");
    const unknown = parseAiCommand("帮我看看今天天气怎么样", projects, { now, settings: baseSettings });
    assert.equal(unknown.kind, "blocked");
    console.log("✓ P0-07 混合危险指令与未识别指令拦截");
  }

  // 6. P0-08: date/time parsing & invalid date blocking
  {
    const p1 = parseAiCommand("为「结构设计竞赛」创建任务核对图纸，明天18:00截止", projects, { now, settings: baseSettings });
    assert.equal(p1.kind, "create-task");
    assert.equal(p1.taskTitle, "核对图纸");
    assert.equal(p1.due, "2026-12-28");
    assert.equal(p1.dueTime, "18:00");

    const p2 = parseAiCommand("为「结构设计竞赛」创建任务复习，2月30日截止", projects, { now, settings: baseSettings });
    assert.equal(p2.kind, "create-task");
    assert.equal(p2.due, undefined);
    assert.ok(p2.warnings.some((w) => w.startsWith("无效日期")));
    const r2 = await executeAiCommandPlan({}, p2, baseSettings, {
      taskSyncService: { getTasks: async () => [], addTask: async () => true },
      now,
    });
    assert.equal(r2.ok, false);

    const p3 = parseAiCommand("为「结构设计竞赛」创建任务测试，今天开始，后天截止", projects, { now, settings: baseSettings });
    assert.equal(p3.kind, "create-task");
    assert.equal(p3.taskTitle, "测试");
    assert.equal(p3.startDate, "2026-12-27");
    assert.equal(p3.due, "2026-12-29");
    console.log("✓ P0-08 日期时刻解析、开始/截止区间与无效日期拦截");
  }

  // 7. P0-09: ambiguous same-name projects require disambiguation
  {
    const amb = parseAiCommand("为「重名课程」创建复习任务，明天截止", projects, { now, settings: baseSettings });
    assert.equal(amb.kind, "create-task");
    assert.equal(amb.project, null);
    assert.equal(amb.ambiguousProjects.length, 2);
    console.log("✓ P0-09 同名项目强制消歧不盲选");
  }

  // 8. ZENdianAPI v1: read/write permissions, frozen surface, task lifecycle, stale projects
  {
    let liveSettings = { ...baseSettings };
    const tasksDb = new Map([
      [
        "20_竞赛/结构设计竞赛",
        [
          {
            id: "t-1",
            line: 0,
            raw: "t-1",
            text: "导出计算书",
            completed: false,
            due: "2026-12-20",
            priority: "high",
          },
          {
            id: "t-2",
            line: 1,
            raw: "t-2",
            text: "整理答辩提纲",
            completed: false,
            priority: "medium",
          },
        ],
      ],
    ]);
    const rawProjects = [
      {
        projectId: "comp-1",
        name: "结构设计竞赛",
        path: "20_竞赛/结构设计竞赛",
        type: "competition",
        status: "active",
        archived: false,
        updatedAt: "2026-11-01",
      },
      {
        projectId: "life-old",
        name: "旧项目",
        path: "50_生活/旧项目",
        type: "life",
        status: "archived",
        archived: true,
        updatedAt: "2026-01-01",
      },
    ];
    let createCalls = 0;
    const api = createZENdianAPI({
      app: makeMockTagApp([]),
      getAiSettings: () => liveSettings,
      getCurrentProjectPath: () => null,
      now: () => now,
      listRawProjects: async () => rawProjects,
      taskSyncService: {
        getTasks: async (p) => [...(tasksDb.get(p) || [])],
        addTask: async (p, text, opts) => {
          createCalls++;
          await new Promise((r) => setTimeout(r, 10));
          const list = tasksDb.get(p) || [];
          list.push({ id: `t-new-${createCalls}`, line: list.length, raw: "", text, completed: false, due: opts.due, startDate: opts.startDate, priority: opts.priority || "medium" });
          tasksDb.set(p, list);
          return true;
        },
        toggleTask: async (p, lineNumber) => {
          const list = tasksDb.get(p) || [];
          if (!list[lineNumber]) return false;
          list[lineNumber].completed = !list[lineNumber].completed;
          return true;
        },
        updateTask: async (p, id, updates) => {
          const list = tasksDb.get(p) || [];
          const found = list.find((t) => t.id === id);
          if (!found) return false;
          Object.assign(found, updates);
          return true;
        },
      },
    });

    assert.equal(api.version, 1);
    assert.equal(Object.isFrozen(api), true);
    assert.equal(api.getCapabilities().deleteFilesAllowed, false);

    const unsched = await api.getUnscheduledTasks();
    assert.equal(unsched.ok, true);
    assert.equal(unsched.data.length, 1);
    assert.equal(unsched.data[0].id, "t-2");

    const overdue = await api.queryTasks({ overdue: true });
    assert.equal(overdue.ok, true);
    assert.equal(overdue.data.length, 1);
    assert.equal(overdue.data[0].id, "t-1");

    const stale = await api.getStaleProjects({ days: 14 });
    assert.equal(stale.ok, true);
    assert.equal(stale.data.length, 1);
    assert.equal(stale.data[0].projectId, "comp-1");

    // 权限切到 current-project 且当前无活动项目 => 读写均拒绝（fail-closed）
    liveSettings = { ...baseSettings, scope: "current-project" };
    const denied = await api.createTask({ projectPath: "20_竞赛/结构设计竞赛", text: "跨项目测试" });
    assert.equal(denied.ok, false);
    const deniedRead = await api.listProjects();
    assert.equal(deniedRead.ok, false);
    const deniedTasks = await api.queryTasks({ projectPath: "20_竞赛/结构设计竞赛" });
    assert.equal(deniedTasks.ok, false);
    const deniedTags = await api.previewTags({ projectPath: "20_竞赛/结构设计竞赛", addTag: "测试" });
    assert.equal(deniedTags.ok, false);
    const deniedPreview = await api.previewCommand("为「结构设计竞赛」创建任务", { currentProjectPath: "20_竞赛/结构设计竞赛" });
    assert.equal(deniedPreview.ok, false);

    // 恢复 all-projects：并发创建仅写一次，无效日期拒绝
    liveSettings = { ...baseSettings };
    const badDate = await api.createTask({ projectPath: "20_竞赛/结构设计竞赛", text: "错日期", due: "2027-02-30" });
    assert.equal(badDate.ok, false);

    const [c1, c2] = await Promise.all([
      api.createTask({ projectPath: "20_竞赛/结构设计竞赛", text: "API 并发任务", due: "2026-12-30" }),
      api.createTask({ projectPath: "20_竞赛/结构设计竞赛", text: "API 并发任务", due: "2026-12-30" }),
    ]);
    assert.equal(c1.ok && c2.ok, true);
    assert.equal(createCalls, 1);

    const doneRes = await api.completeTask({ projectPath: "20_竞赛/结构设计竞赛", taskId: "t-1", completed: true });
    assert.equal(doneRes.ok, true);
    assert.equal(doneRes.data.completed, true);

    const updRes = await api.updateTask({ projectPath: "20_竞赛/结构设计竞赛", taskId: "t-2", due: "2026-12-31", priority: "high" });
    assert.equal(updRes.ok, true);

    const archRes = await api.createTask({ projectPath: "50_生活/旧项目", text: "禁止写归档" });
    assert.equal(archRes.ok, false);

    liveSettings = { ...baseSettings, allowReadProject: false };
    const readDenied = await api.listProjects();
    assert.equal(readDenied.ok, false);

    console.log("✓ ZENdianAPI v1 能力声明、权限门控、并发幂等、任务增改完与长期未推进查询");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

{
  const { agendaSuggestions, validateBrief, saveBrief, readBrief } = loadTs("src/services/assistant-brief.ts");
  const { runNoteAction } = loadTs("src/services/vault-assistant.ts");
  const file = { path: "研究/实验.md", stat: { mtime: 7, size: 9 } };
  let body = "观测";
  const local = new Map();
  const app = {
    saveLocalStorage: (k,v) => local.set(k,v), loadLocalStorage: k => local.get(k),
    vault: { configDir: ".obsidian", getFileByPath: p => p === file.path ? file : null,
      read: async () => body, cachedRead: async () => body,
      process: async (_,fn) => { body = fn(body); file.stat.mtime++; } },
  };
  const input = { expectedProjectId: "id", projectPath: "研究", progress: "已观测", blocker: "缺记录",
    next: "校对", reason: "核实记录", source: file.path, suggestedDate: "2027-01-01" };
  assert.throws(() => validateBrief(app, {...input, suggestedDate:"2027-02-30"}));
  assert.throws(() => validateBrief(app, {...input, source:"研究/../私人.md"}));
  saveBrief(app, "id", validateBrief(app,input));
  assert.equal(readBrief(app,"研究","id").next, "校对");
  assert.equal(readBrief(app,"研究","other"), null);
  const settings = { scope:"current-project", allowReadProject:true, allowReadNotes:true, allowEditNotes:true };
  const ctx = { app, current: () => "研究", active: () => true, settings: () => settings,
    projects: async () => [{path:"研究"}], confirm: async () => false };
  const req = {path:file.path, expectedMtime:7, text:"核对完成"};
  assert.equal((await runNoteAction(ctx,"readNote",req)).data.content, body);
  assert.equal((await runNoteAction(ctx,"appendNote",req)).ok, false);
  ctx.confirm = async () => { settings.allowEditNotes = false; return true; };
  assert.equal((await runNoteAction(ctx,"appendNote",req)).ok, false);
  settings.allowEditNotes = true;
  ctx.confirm = async () => true;
  for (const path of [".obsidian/秘密.md","研究/../私人.md","研究/.缓存/a.md","研究/项目主页.home","研究二/a.md"])
    assert.equal((await runNoteAction(ctx,"createNote",{...req,path})).ok,false);
  assert.equal(body, "观测");
  assert.equal((await runNoteAction(ctx,"appendNote",req)).ok,true);
  assert.equal(body, "观测\n核对完成");
  assert.equal((await runNoteAction(ctx,"appendNote",req)).ok,false);
  assert.equal(readBrief(app,"研究","id"),null);
  const plans = agendaSuggestions([{due:"2026-12-30"}, {due:"2026-12-31"}, {priority:"low"},
    {completed:true,due:"2026-01-01"}],"2026-12-31");
  assert.equal(plans[0].task.due,'2026-12-31');
  assert.equal(plans[1].suggestStart,false);
  assert.equal(plans[0].scheduled,plans[1].scheduled);
  assert.equal(plans[2].day,"2027-01-01");
  console.log("✓ 简报来源与过期、撤权、取消、版本冲突、路径和跨年排期");
}

{
  const { serve } = await import("./zendian-mcp.mjs");
  const { Readable } = await import("node:stream");
  const messages = ["initialize","tools/list","tools/call","tools/call","tools/call"].map((method,id) =>
    JSON.stringify({jsonrpc:"2.0",method,id,params:[{},{},{name:"publishBrief"},{name:"queryTasks",arguments:{code:"bad"}},{name:"getAgenda"}][id]}));
  const replies = [];
  await serve(Readable.from([messages.join("\n")+"\n"]), m => replies.push(m), "测试", false,
    async (_,name) => ({ok:true,data:name}));
  assert.ok(replies[0].result.capabilities.tools);
  assert.ok(replies[1].result.tools.every(t=>t.annotations.readOnlyHint));
  assert.equal(replies[2].error.code,-32602);
  assert.equal(replies[3].error.code,-32602);
  assert.equal(replies[4].result.content[0].text,'"getAgenda"');
  console.log("✓ MCP 握手、只读工具过滤、参数校验与调用");
}

{
  const { analyzeWithClaudian } = loadTs("src/services/claudian-bridge-service.ts");
  const { planningContext } = loadTs("src/services/assistant-brief.ts");
  const {analysisEnvelope,digest}=loadTs("src/services/analysis-envelope.ts");
  const model={provider:"test",model:"configured"};
  const form=await analysisEnvelope("project",{project:"P1",source:"synthetic"},model);
  let chats=0,calls=0;
  const api={version:1,createSession:()=>{chats++;},read:()=>{chats++;},
    listSessionOptions:async()=>({providers:[{provider:"test",default:true,models:[{id:"configured",default:true}]}]})};
  const app={plugins:{plugins:{realclaudian:{api}}}};
  const controller=new AbortController();
  let allowed=true;
  const run=(request=form)=>analyzeWithClaudian(app,request,controller.signal,()=>allowed);
  await assert.rejects(run(),/隔离/);
  api.structuredAnalysis={version:2,isolation:"stateless-no-tools-v1",run:async text=>{
    calls++;assert.equal(text,form.text);
    return {...model,digest:await digest(text),text:"result"};
  }};
  await assert.rejects(run(),/隔离/);
  api.structuredAnalysis.version=1;
  allowed=false;await assert.rejects(run(),/授权/);allowed=true;
  await assert.rejects(run({...form,text:form.text+"x"}),/预览/);
  await assert.rejects(analysisEnvelope("week",{text:"/Users/SENTINEL/project"},model));
  assert.equal(calls,0);
  assert.equal(await run(),"result");
  api.structuredAnalysis.run=async()=>({...model,digest:"wrong",text:"invalid"});
  await assert.rejects(run(),/回执/);
  api.structuredAnalysis.run=async()=>{controller.abort();return {...model,text:"discard",digest:form.hash};};
  await assert.rejects(run(),/停止接收/);
  assert.equal(chats,0);
  const context = planningContext({tasks:[{completed:true},{completed:false}], researchQuestions:[
    {text:"verified",status:"verified"}, {text:"open", status:"verifying"}],
    milestones:[{title:"done",completed:true}], deliverables:[{name:"file",path:"private"}]});
  assert.equal(context.completedCount,1);
  assert.equal(context.questions[0].text,"open");
  assert.equal(context.milestones.length,0);
  assert.equal(context.deliverables[0].path,undefined);
  console.log("✓ 隔离接口版本、预览篡改、授权、取消、回执及禁止聊天降级");
}

{
  let preview, allowed = true, writes = 0;
  const summaries = [];
  obsidianMock.setIcon = () => {};
  const controls = new Map();
  const notices = [];
  const make = () => ({
    addClass() {}, removeClass() {}, querySelector() {return null;}, empty() {}, setText() {}, isConnected: true,
    createDiv: make, createSpan: make,
    createEl(tag, options) {
      const child = make();
      child.textContent=options?.text;
      child.value="";
      if(tag==="summary") summaries.push(options?.text);
      if(tag==="pre") preview=child;
      if (tag === "button") controls.set(options.text, child);
      return child;
    },
  });
  obsidianMock.Notice = class { constructor(text) { notices.push(text); } };
  const { renderAssistantBrief } = loadTs("src/homepage/components/AssistantBrief.ts");
  const source = "项目/数据.md";
  const file = {path: source, stat: {mtime: 100, size: 20}};
  const storage = new Map();
  let stored = null;
  let scheduled = null;
  let sessions = 0;
  const reply={progress:"已采集",blocker:"待核对",next:"校准数据",reason:"误差较大",source:"S1",suggestedDate:"2099-01-04"};
  const {digest}=loadTs("src/services/analysis-envelope.ts");
  const api={
    version:1,createSession:()=>assert.fail("不得创建聊天"),read:()=>assert.fail("不得读取聊天"),
    listSessionOptions:async()=>({providers:[{provider:"mock",default:true,models:[{id:"small",default:true}]}]}),
    structuredAnalysis:{version:1,isolation:"stateless-no-tools-v1",async run(text){
      sessions++;
      assert.equal(text,preview.textContent);
      assert.match(text,/观测数据/);
      assert.doesNotMatch(text,/截断标记/);
      assert.doesNotMatch(text,/其他项目笔记|数据.md|SENTINEL|projectPath|expectedProjectId|mcpServers/);
      const req=JSON.parse(text);
      assert.deepEqual(Object.keys(req).sort(),["input","kind","maxOutputChars","model","provider","schema","system"]);
      return {provider:req.provider,model:req.model,digest:await digest(text),text:JSON.stringify({...reply,ref:req.input.ref})};
    }}
  };
  const options = {
    app: {
      vault: {getFileByPath: path => path === source ? file : null, read: async () => "观测数据"+"测".repeat(1150)+"截断标记"},
      plugins: {plugins:{realclaudian:{api,settings:{userName:"SENTINEL",systemPrompt:"SENTINEL",history:["SENTINEL"]}}}},
      saveLocalStorage: (k,value) => { storage.set(k,value); if (k==="zendian:brief:v1:id") {writes++;stored = value;} }, loadLocalStorage: k => storage.get(k),
    },
    path:"项目",data:{projectId:"id", name:"SENTINEL", tasks:[]}, files:[source,"其他项目笔记.md"], tasks:[],
    panels: {async open(_app,opts) {
      assert.equal(opts.key,"brief:id");
      opts.render(make(),opts.onClose);
    }}, newWindow: () => false,
    authorized: () => allowed, refresh: () => renderAssistantBrief(make(),options),
    schedule: b => { scheduled = b; },
  };
  options.refresh();
  options.refresh();
  assert.equal(sessions,0);
  const openPreview = async () => {
    controls.delete("保存到本机项目主页");
    controls.get("用 AI 分析项目").onclick();
    for(let i=0;i<100&&!controls.has("保存到本机项目主页");i++) await new Promise(r=>setTimeout(r,2));
    assert(controls.get("保存到本机项目主页")?.disabled);
    return controls.get("发送给 Claudian 分析");
  };
  const canceled = await openPreview();
  assert.equal(sessions,0);
  assert(summaries.some(s=>s?.includes("S1 · 数据.md · 1100 字符（已截取）")));
  controls.get("取消").onclick();
  await canceled.onclick();
  assert.equal(sessions,0);
  const stale = await openPreview();
  file.stat.mtime++;
  await stale.onclick();
  const revoked = await openPreview();
  allowed=false;
  await revoked.onclick();
  allowed=true;
  assert.equal(sessions,0);
  assert.equal(writes,0);
  const send = await openPreview();
  const save = controls.get("保存到本机项目主页");
  await Promise.all([send.onclick(),send.onclick()]);
  assert.equal(save.disabled,false);
  assert.equal(stored,null);
  await Promise.all([save.onclick(),save.onclick()]);
  assert.equal(writes,1);
  assert.equal(sessions,1);
  assert.equal(stored.next,reply.next);
  assert.equal(scheduled,null);
  controls.get("拟定任务 2099-01-04").onclick();
  assert.equal(scheduled.next,reply.next);
  file.stat.mtime++;
  scheduled = null;
  controls.get("拟定任务 2099-01-04").onclick();
  assert.equal(scheduled,null);
  assert.match(notices.at(-1),/依据已变化/);
  console.log("✓ 模拟项目主页从材料筛选、独立分析、人工保存到拟定任务和失效拦截");
}

{
  const { planWeek } = loadTs("src/services/assistant-brief.ts");
  const { reviewRows } = loadTs("src/homepage/components/WeekAssistant.ts");
  const today = "2026-12-31";
  const tasks = [
    { text:"复核",projectPath:"甲",id:"1",due:"2027-01-03" },
    { text:"复核",projectPath:"乙",id:"1",due:"2027-01-02" },
    { text:"已安排",startDate:today,due:"2027-01-02" },
  ];
  const { week, suggestions } = planWeek(tasks,today,[today,"2027-01-01"]);
  assert.equal(week[2].scheduled,2);
  assert.equal(week[2].deadlines,2);
  assert.equal(suggestions.find(s => s.task === tasks[1]).day,"2027-01-02");
  assert.equal(planWeek(tasks,today,week.map(d => d.day)).suggestions.every(s => !s.suggestStart),true);
  const urgent = planWeek([{due:today,dueTime:"16:00"},{due:today,dueTime:"08:00"},
    ...Array(5).fill({due:"2026-12-01"}), {priority:"urgent"}],today,[today]);
  assert.equal(urgent.suggestions[0].task.dueTime,"08:00");
  assert.equal(urgent.suggestions[0].conflict,true);
  assert.equal(urgent.suggestions[2].task.priority,"urgent");
  assert.equal(urgent.overdue,5);
  const run = (...rows) => reviewRows(JSON.stringify(rows),tasks,week);
  const valid = {ref:2,day:"2027-01-02",reason:"复核"};
  assert.equal(run(valid)[0].task.projectPath,"乙");
  assert.throws(() => run(valid,valid));
  for (const change of [{ref:0},{ref:3},{ref:4},{day:today},{day:"2027-01-03"},{day:"2028-01-02"}])
    assert.throws(() => run({...valid,...change}));
  console.log("✓ 同名任务、标忙、负载计算、今日时刻和模型越界排期校验");
}

{
  const { serve } = await import("./zendian-mcp.mjs");
  const { Readable } = await import("node:stream");
  const { planWeek } = loadTs("src/services/assistant-brief.ts");
  const { suggestions } = planWeek([{blockedBy:["复核"],due:"2027-01-01"},{state:"waiting"},{state:"doing"}],"2027-01-01");
  assert.equal(suggestions.length,1);
  assert.equal(suggestions[0].task.state,"doing");
  const args = {projectPath:"项目",expectedProjectId:"pid",taskId:"t2",state:"doing",requires:["t1"],subtasks:[{text:"复核",completed:false}]};
  const lines = [args,{...args,requires:["t1","t1"]},{...args,subtasks:[{text:"复核",completed:"false"}]},
    {...args,subtasks:[{text:"复核",completed:false,unexpected:true}]},{...args,state:"unknown"}]
    .map((a,id)=>JSON.stringify({jsonrpc:"2.0",method:"tools/call",id,params:{name:"updateTask",arguments:a}}));
  const replies = [];
  await serve(Readable.from([lines.join("\n")]), m => replies.push(m), "测试", true, async (_,name,data) => ({ok:true,data}));
  assert.deepEqual(JSON.parse(replies[0].result.content[0].text),args);
  assert.equal(replies.length,5);
  assert(replies.slice(1).every(r=>r.error?.code===-32602));
  console.log("✓ AI 不排等待或受阻任务，MCP 拦截非法依赖、状态与子任务字段");
}

{
  const { describeFlow, taskChain, planningDeadline } = loadTs("src/services/task-flow.ts");
  const { planWeek } = loadTs("src/services/assistant-brief.ts");
  const { reviewRows } = loadTs("src/homepage/components/WeekAssistant.ts");
  const day = "2026-12-31";
  const tasks = describeFlow([
    { id:"a",text:"复核",completed:false },
    { id:"b",text:"校准",completed:false,requires:["a"] },
    { id:"c",text:"提交",completed:false,requires:["b","d"],due:day,dueTime:"11:30" },
    { id:"d",text:"复核",completed:false,startDate:"2027-01-02" },
    { id:"e",text:"归档",completed:false,requires:["b"],due:"2027-01-04" },
    { id:"f",text:"旧项目",completed:true,requires:["a"],due:"2025-01-01" },
  ]);
  const [a,b,c,d] = tasks;
  assert.equal(a.due,undefined);
  assert.equal(a.chainLimit.steps,2);
  assert.equal(planningDeadline(a).time,"11:30");
  const plan = planWeek(tasks,day);
  assert.equal(plan.suggestions.length,1);
  assert.equal(plan.suggestions[0].task.id,"a");
  assert.match(plan.suggestions[0].reason,/提交/);
  assert(plan.risks.includes(b) && plan.risks.includes(c) && plan.risks.includes(d));
  assert.equal(planWeek(tasks,day,[day]).suggestions[0].conflict,true);
  assert.throws(()=>reviewRows(JSON.stringify([{ref:1,day:"2027-01-01",reason:"越界"}]),[a],plan.week));
  const chain = taskChain(tasks,"c");
  assert.deepEqual([...chain.ready].sort(),["a","d"]);
  assert.deepEqual([...chain.upstream].sort(),["a","b","d"]);
  assert.equal(taskChain(tasks,"unknown"),null);
  assert.equal(taskChain(tasks,"b").downstream.length,2);
  const next = describeFlow([{id:"x",completed:false},{id:"y",requires:["x"],startDate:day,due:"2027-01-02",completed:false}]);
  assert.equal(next[0].chainLimit.kind,"start");
  assert.equal(next[0].chainLimit.day,day);
  console.log("✓ 多级依赖、同名前置、跨年期限传递、标忙冲突与模型日期复核");
}

{
  const {projectDecision} = loadTs("src/services/assistant-brief.ts");
  const today = "2027-01-03";
  const t = {id:"same",text:"复核",projectPath:"甲",projectId:"a",completed:false};
  const u = {...t,projectId:"b",projectPath:"乙",due:today};
  assert.equal(projectDecision([t],today).task,null);
  assert.equal(projectDecision([u,t],today).task.projectId,"b");
  assert.equal(projectDecision([u,{...t,due:today}],today).task.projectId,"a");
  assert.equal(projectDecision([{...t,due:today},u],today).task.projectId,"a");
  const blocked = {...u,blockedBy:["取样"]};
  assert.equal(projectDecision([blocked],today).coordinate,true);
  assert.equal(projectDecision([blocked,{...t,priority:"high"}],today).task.projectId,"a");
  assert.equal(projectDecision([{...u,completed:true}],today).task,null);
  console.log("✓ 项目首选稳定、阻塞协调与无优先项");
}

{
  const {projectSnapshot} = loadTs("src/services/project-snapshot.ts");
  const {validateBrief,saveBrief,readBrief,changeBriefSource} = loadTs("src/services/assistant-brief.ts");
  const local = new Map(), file = {path:"A/记录.md",stat:{mtime:1}};
  const app = {vault:{getFileByPath:p=>p===file.path?file:null},
    loadLocalStorage:k=>local.get(k),saveLocalStorage:(k,v)=>local.set(k,v)};
  const bind = id => saveBrief(app,id,validateBrief(app,{projectPath:id,expectedProjectId:id,
    source:file.path,progress:"取样",blocker:"缺仪器",reason:"待校准",next:"借仪器"}));
  bind("A");
  file.path="A/依据.md";
  changeBriefSource(app,"A/记录.md",file.path);
  assert.equal(readBrief(app,"A","A").source,file.path);
  file.path="B/依据.md";
  changeBriefSource(app,"A/依据.md",file.path);
  assert.equal(readBrief(app,"A","A"),null);
  assert.equal(readBrief(app,"B","B"),null);
  bind("B");
  changeBriefSource(app,file.path);
  assert.equal(readBrief(app,"B","B"),null);
  bind("B");
  file.stat.mtime++;
  changeBriefSource(app,file.path,file.path);
  assert.equal(readBrief(app,"B","B"),null);
  const t={id:"1",text:"借仪器",priority:"high",completed:false};
  const snapshot=()=>projectSnapshot({projectId:"A"},[t,{...t,id:"2",blockedBy:["借仪器"]},
    {...t,id:"3",state:"question"}],"2026-12-28");
  assert.equal(snapshot().actions.length,1);
  assert.equal(snapshot().lastDone,undefined);
  t.completed=true;
  t.completedAt="2026-12-28";
  assert.equal(snapshot().lastDone.id,"1");
  assert.equal(snapshot().actions.length,0);
}

{
  obsidianMock.TFile=class {};
  obsidianMock.TFolder=class {};
  const {projectRecords}=loadTs("src/services/project-records.ts");
  const file=Object.assign(new obsidianMock.TFile(),{path:"A/项目主页.home",extension:"home",stat:{mtime:11}});
  const folder=Object.assign(new obsidianMock.TFolder(),{children:[file]});
  let raw=JSON.stringify({name:"同名",schemaVersion:2,projectId:"a",tasks:[{id:"t",text:"原任务",completed:false}],deliverables:[]});
  let permit=true,accept=false,count=0;
  const app={vault:{getFileByPath:p=>p===file.path?file:null,getAbstractFileByPath:p=>p==="A"?folder:null,
    read:async()=>raw, process:async(_,fn)=>{raw=fn(raw);file.stat.mtime++;}}};
  let taskPermit=false;
  const makeRecords=()=>projectRecords({app,manageTasks:()=>taskPermit,allowed:()=>permit,notes:()=>false,resolve:async(p,id)=>p==="A"&&id==="a",
    tasks:async()=>[],confirm:async()=>{count++;return accept;}});
  const run=makeRecords();
  const target={projectPath:"A",expectedProjectId:"a"};
  const draft=(fields={})=>run("preview",{...target,version:file.stat.mtime,kind:"memory",text:"复查",state:"decision",reason:"校准",...fields});
  const commit=d=>run("commit",{...target,draftId:d.data.draftId});
  assert.equal((await run("read",{...target,expectedProjectId:"b"})).ok,false);
  assert.equal((await draft({kind:"milestone",date:"2027-02-30",state:"done"})).ok,false);
  assert.equal((await draft({source:"B/记录.md",sourceMtime:1})).ok,false);
  const rejected=await draft();
  assert.equal((await commit(rejected)).ok,false);
  accept=true;
  assert.equal((await commit(rejected)).ok,false);
  const stale=await draft();file.stat.mtime++;
  assert.equal((await commit(stale)).ok,false);
  const plan=await draft();
  permit=false;
  assert.equal((await commit(plan)).ok,false);
  permit=true;
  const results=await Promise.all([commit(plan),commit(plan)]);
  assert.ok(results.some(x=>x.ok),JSON.stringify(results));
  assert.equal(count,2);
  assert.equal((await commit(plan)).data.repeated,true);
  assert.equal((await run("read",target)).data.records.length,1);
  const undo=await run("preview",{...target,version:file.stat.mtime,undo:plan.data.draftId,reason:"纠正"});
  assert.ok((await commit(undo)).ok);
  assert.equal(JSON.parse(raw).workMemory.length,0);
  for(const fields of [{kind:"stage",state:"current"},{kind:"question",state:"open"},{kind:"milestone",state:"done",date:"2027-01-02"}]){
    const d=await draft(fields);
    assert.ok((await commit(d)).ok);
  }
  assert.equal(JSON.parse(raw).tasks[0].text,"原任务");
  const batch={...target,version:file.stat.mtime,reason:"完成校准",completeTaskId:"t",changes:[
    {kind:"memory",state:"decision",text:"采用方案二",reason:"校准通过"},
    {kind:"memory",state:"risk",text:"交付延期",reason:"等待复核"},
    {kind:"memory",state:"handoff",text:"开始复核",reason:"已校准"}
  ]};
  assert.equal((await run("preview",batch)).ok,false);
  taskPermit=true;
  const revoked=await run("preview",batch);
  taskPermit=false;
  assert.equal((await commit(revoked)).ok,false);
  assert.equal(JSON.parse(raw).tasks[0].completed,false);
  taskPermit=true;
  const approved=await run("preview",batch);
  const beforeCount=count;
  assert.ok((await commit(approved)).ok);
  assert.equal(count,beforeCount+1);
  assert.equal((await commit(approved)).data.repeated,true);
  assert.equal((await run("preview",batch)).ok,false);
  const fresh=await makeRecords()("context",target);
  assert.equal(fresh.data.memoryRisks[0].text,"交付延期");
  assert.equal(fresh.data.handoff.text,"开始复核");
  assert.equal(fresh.data.decisions[0].reason,"校准通过");
  assert.equal(JSON.parse(raw).tasks[0].completed,true);
  const {dispatch}=await import("./zendian-mcp.mjs");
  const readOnly=await dispatch({vault:{getName:()=>"测试"},plugins:{plugins:{zendian:{api:{
    version:1,getCapabilities:()=>({allowReadProject:true,stewardVersion:1}),getStewardContext:r=>run("context",r)
  }}}}},Buffer.from(JSON.stringify({vault:"测试",name:"getStewardContext",args:target,write:false})).toString("base64"));
  assert.equal(readOnly.data.allowed.manageProject,false);
  assert.equal(readOnly.data.allowed.manageTasks,false);
  // B12-A: a snapshot page mixes record kinds. Only the project owns the memory.
  const snapshot=(args)=>dispatch({vault:{getName:()=>"测试"},plugins:{plugins:{zendian:{api:{
    version:1,getCapabilities:()=>({allowReadProject:permit,stewardVersion:1}),getProjectSnapshot:r=>run("read",r)
  }}}}},Buffer.from(JSON.stringify({vault:"测试",name:"getProjectSnapshot",args,write:false})).toString("base64"));
  const baseline=raw;
  const first=await snapshot({...target,limit:3});
  assert.equal(first.data.nextOffset,3);
  assert.ok(first.data.records.every(row=>row.kind!=="memory"));
  const page={...target,offset:first.data.nextOffset,limit:3};
  assert.equal((await snapshot({...page,projectPath:"B"})).ok,false);
  permit=false;
  assert.equal((await snapshot(page)).ok,false);
  assert.equal((await makeRecords()("context",target)).ok,false);
  permit=true;
  const second=await snapshot(page);
  assert.equal(second.data.version,first.data.version);
  assert.deepEqual([...second.data.records],[fresh.data.decisions[0],fresh.data.memoryRisks[0],fresh.data.handoff]);
  assert.equal(raw,baseline);
  const forget=()=>run("preview",{...target,version:file.stat.mtime,kind:"memory",
    itemId:fresh.data.decisions[0].id,forget:true,reason:"纠正旧决定"});
  accept=false;
  assert.equal((await commit(await forget())).ok,false);
  assert.equal(raw,baseline);
  accept=true;
  assert.ok((await commit(await forget())).ok);
  const after=await makeRecords()("context",target);
  assert.equal(after.data.decisions.length,0);
  assert.deepEqual([...(await snapshot(page)).data.records],[fresh.data.memoryRisks[0],fresh.data.handoff]);
  assert.deepEqual(JSON.parse(raw).tasks,JSON.parse(baseline).tasks);
  console.log("✓ B12-A MCP 分页、项目隔离、撤权、拒删不写入、确认删除后接力与快照一致");
  console.log("✓ 组合接力、撤权、单次确认、跨会话重读和 MCP 只读降权");
  console.log("✓ 项目记录预览、拒绝、并发幂等、冲突、权限、撤销和任务保留");
}

{
  const {boundedAnalysis,usage,clearAnalysis}=loadTs("src/services/analysis-budget.ts");
  const local=new Map(), app={loadLocalStorage:k=>local.get(k),saveLocalStorage:(k,v)=>local.set(k,structuredClone(v))};
  let calls=0,valid=true;
  const signal=new AbortController().signal;
  const request=(text,run=async()=>{calls++;return "ok";})=>boundedAnalysis(app,text,signal,()=>valid,run,answer=>assert.equal(answer,"ok"));
  await Promise.all([request("context"),request("context")]);
  await request("context");
  assert.equal(calls,1);
  assert.equal(usage(app).calls,1);
  valid=false;
  await assert.rejects(request("context"));
  valid=true;
  const m=usage(app);
  m.retryAt=0;
  await assert.rejects(request("stale",async()=>{valid=false;return "ok";}));
  valid=true;
  assert.equal(usage(app).lastResult,"error");
  await assert.rejects(request("cooldown"));
  usage(app).retryAt=0;
  await assert.rejects(request("offline",async()=>{throw Error("offline");}),/offline/);
  usage(app).retryAt=0;
  await assert.rejects(request("bad",async()=>"invalid"));
  usage(app).retryAt=0;
  const work=request("cancel",()=>new Promise(()=>{}));
  await Promise.resolve();
  clearAnalysis(app);
  await assert.rejects(work,/取消/);
  usage(app).calls=8;
  await assert.rejects(request("excess"),/预算/);
  assert.ok(!JSON.stringify([...local]).includes("context"));
  console.log("✓ 分析单飞、缓存、撤权、过期、断网、无效回复、取消、冷却及日预算");
}
{
  const {readBrief,saveBrief,watchBriefs,validateBrief}=loadTs("src/services/assistant-brief.ts");
  const file=Object.assign(new obsidianMock.TFile(),{path:"A/主页.home",extension:"home",stat:{mtime:10,size:22}});
  const folder=Object.assign(new obsidianMock.TFolder(),{children:[file]});
  const note={path:"A/依据.md",stat:{mtime:11}},other={path:"A/补充.md",stat:{mtime:12}};
  const local=new Map();
  const app={loadLocalStorage:k=>local.get(k),saveLocalStorage:(k,v)=>local.set(k,v),
    vault:{getFileByPath:p=>[file,note,other].find(f=>f.path===p),getAbstractFileByPath:p=>p==="A"?folder:null}};
  let refreshes=0;
  const index=watchBriefs(app,()=>refreshes++);
  function bind(){
    const b=validateBrief(app,{projectPath:"A",expectedProjectId:"a",source:note.path,progress:"采样",blocker:"待定",next:"校对",reason:"验证"});
    b.sources=[{path:other.path,mtime:other.stat.mtime}];
    saveBrief(app,"a",b);
  }
  bind();
  index.change(note.path,note.path);
  assert.ok(readBrief(app,"A","a"));
  other.stat.mtime++;index.change(other.path,other.path);
  assert.equal(readBrief(app,"A","a"),null);
  bind();
  file.stat.mtime++;
  assert.equal(readBrief(app,"A","a"),null);
  index.change(file.path,file.path);
  await new Promise(r=>setTimeout(r,230));
  assert.equal(refreshes,1);
  index.dispose();
  bind();file.stat.size++;
  assert.equal(readBrief(app,"A","a"),null);
  console.log("✓ 多来源版本、项目更新、事件合并与离线再校验");
}
{
  const {workDelta}=loadTs("src/services/assistant-brief.ts");
  const d={projectId:"p",researchStages:[{id:"s",state:"current",label:"验证"}]};
  let prev=null;
  const app={loadLocalStorage:()=>prev};
  const t={id:"t",text:"核实",completed:false};
  const initial=workDelta(app,d,[t],"A");
  assert.equal(initial.changes,undefined);
  prev={projectPath:"A",expectedProjectId:"p",baseline:initial.baseline};
  assert.equal(workDelta(app,d,[t],"A").changes.newlyCurrent.length,0);
  t.completed=true;
  assert.equal(workDelta(app,d,[t],"A").changes.newlyMarkedDone[0],"核实");
  assert.equal(workDelta(app,d,[t],"B").changes,undefined);
  const {analyzeWithClaudian}=loadTs("src/services/claudian-bridge-service.ts");
  const model={provider:"configured",model:"small"};
  let n=0;
  const {analysisEnvelope}=loadTs("src/services/analysis-envelope.ts");
  const request=await analysisEnvelope("week",{week:[]},model);
  app.plugins={plugins:{realclaudian:{api:{version:1,
    listSessionOptions:async()=>({providers:[{provider:model.provider,models:[{id:model.model}]}]}),
    structuredAnalysis:{version:1,isolation:"stateless-no-tools-v1",run:async text=>{
      assert.equal(JSON.parse(text).model,"small");n++;return {...model,text:"ok",digest:request.hash};
    }}}}}};
  const run=selection=>analyzeWithClaudian(app,request,new AbortController().signal,()=>true,selection);
  await assert.rejects(run({...model,model:"missing"}));
  assert.equal(await run(model),"ok");
  assert.equal(n,1);
  console.log("✓ 快照差量不跨项目、已配置模型路由与失效模型拒绝");
}

{
  const {validateNextAction,projectDecision}=loadTs("src/services/assistant-brief.ts");
  const {describeFlow}=loadTs("src/services/task-flow.ts");
  const today="2026-12-28";
  const base={completed:false,priority:"high",projectPath:"synthetic/A",projectId:"A"};
  const tasks=describeFlow([{...base,id:"check",text:"复核 C03 零点"},
    {...base,id:"plot",text:"导图",requires:["check"],due:today,dueTime:"12:00"}]);
  const rivals=[{...base,id:"check",text:tasks[0].text,projectId:"B",projectPath:"synthetic/B",due:"2027-01-06"}];
  assert.equal(projectDecision([...rivals,...tasks],today).task.projectId,"A");
  assert.throws(()=>validateNextAction({next:"导图"},tasks,today),/协调/);
  assert.throws(()=>validateNextAction({next:tasks[0].text,suggestedDate:"2026-12-29"},tasks,today),/冲突/);
  assert.throws(()=>validateNextAction({next:tasks[0].text},[...tasks,{...tasks[0],id:"another"}],today),/同名/);
  const done=describeFlow([{...tasks[0],completed:true},tasks[1]]);
  assert.throws(()=>validateNextAction({next:tasks[0].text},done,today),/完成/);
  assert.equal(projectDecision(done,today).task.id,"plot");
  validateNextAction({next:"导图",suggestedDate:today},done,today);
  console.log("✓ synthetic 同名跨项目推荐、前置解锁、简报拒绝受阻/同名/已完成/越期建议");
}

{
  const {EventEmitter}=await import("node:events");
  const {prepareAnalysis,sendAnalysis,configureMessages,endpoint,lastMessagesUsage}=loadTs("src/services/messages-analysis.ts");
  const {boundedAnalysis}=loadTs("src/services/analysis-budget.ts");
  const original=obsidianMock.Platform;
  obsidianMock.Platform={isDesktopApp:true,isMobile:false};
  const model="claude-test-synthetic";
  const config={endpoint,model,secretId:"synthetic-key"};
  const local=new Map();
  let hits=0,reads=0,enabled=true,status=200,reported=model;
  const app={loadLocalStorage:k=>local.get(k),saveLocalStorage:(k,v)=>local.set(k,structuredClone(v)),
    secretStorage:{getSecret:id=>{assert.equal(id,config.secretId);reads++;return "sk-ant-api"+"Z".repeat(32);}},
    userName:"SENTINEL_OWNER",vault:{name:"SENTINEL_VAULT"},plugins:{plugins:{realclaudian:{
      api:{version:1,createSession(){assert.fail("chat");}},settings:{systemPrompt:"SENTINEL_CUSTOM",history:"SENTINEL_HISTORY"}
    }}}};
  const signal=new AbortController().signal;
  const payload={project:"P1",sources:[{ref:"S1",excerpt:"synthetic C03"}]};
  const disabled=await prepareAnalysis(app,"project",payload);
  assert.equal(disabled.direct,false);
  await assert.rejects(sendAnalysis(app,disabled,signal,()=>true));
  assert.throws(()=>configureMessages(app,{...config,endpoint:"https://example.invalid"}));
  configureMessages(app,config);
  const request=await prepareAnalysis(app,"project",payload);
  assert.equal(request.direct,true);
  assert.equal(reads,0);
  const preview=request.envelope.text;
  const submit=()=>sendAnalysis(app,request,signal,()=>enabled);
  httpsMock.request=(url,options,receive)=>{
    hits++;
    assert.equal(url,"https://api.anthropic.com/v1/messages");
    assert.equal(options.method,"POST");
    assert.equal(options.agent,false);
    assert.equal(options.rejectUnauthorized,true);
    assert.deepEqual(Object.keys(options.headers).sort(),["anthropic-version","content-type","x-api-key"]);
    const req=new EventEmitter();
    req.destroy=()=>req.emit("close");
    req.end=text=>{
      assert.equal(text,preview);
      assert.doesNotMatch(text,/SENTINEL|sk-ant|Users\/|mcpServers|tools|synthetic-key/);
      const body=JSON.parse(text);
      assert.deepEqual(Object.keys(body).sort(),["max_tokens","messages","model","system"]);
      assert.equal(body.model,model);
      assert.equal(body.max_tokens,900);
      assert.equal(body.messages.length,1);
      assert.equal(body.messages[0].role,"user");
      assert.deepEqual(JSON.parse(body.messages[0].content).data,payload);
      const res=Object.assign(new EventEmitter(),{statusCode:status,setEncoding(){},destroy(){}});
      receive(res);
      if(status===200){
        res.emit("data",JSON.stringify({role:"assistant",type:"message",stop_reason:"end_turn",model:reported,
          usage:{input_tokens:45,output_tokens:8,cache_read_input_tokens:0},content:[{type:"text",text:"synthetic reply"}]}));
        res.emit("end");
      }
      req.emit("close");
    };
    return req;
  };
  enabled=false;await assert.rejects(submit());enabled=true;
  configureMessages(app,{...config,model:"claude-other"});
  await assert.rejects(submit());
  configureMessages(app,config);
  await assert.rejects(sendAnalysis(app,{...request,envelope:{...request.envelope,text:preview+" "}},signal,()=>true));
  assert.equal(hits,0);assert.equal(reads,0);
  const run=()=>boundedAnalysis(app,preview,signal,()=>enabled,submit,answer=>assert.equal(answer,"synthetic reply"),model);
  await Promise.all([run(),run()]);
  assert.equal(hits,1);assert.equal(reads,1);
  assert.match(lastMessagesUsage(app),/45.*8.*0/);
  assert.doesNotMatch(JSON.stringify([...local]),/sk-ant|SENTINEL|synthetic reply/);
  status=307;await assert.rejects(submit(),/307/);assert.equal(hits,2);
  status=200;reported="wrong";await assert.rejects(submit(),/模型/);assert.equal(hits,3);
  configureMessages(app,null);
  await assert.rejects(submit());assert.equal(hits,3);
  obsidianMock.Platform=original;
  console.log("✓ Messages HTTPS 出口正文逐字一致、无工具、拒绝重定向、模型与授权变化、用量及单飞");
}
