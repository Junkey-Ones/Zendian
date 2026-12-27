import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const moduleCache = new Map();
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
    if (id === "obsidian") return {};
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
