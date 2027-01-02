import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const placementSource = fs.readFileSync('src/ui/panel-placement.ts', 'utf8');
const placementAst = ts.createSourceFile('placement.ts', placementSource, ts.ScriptTarget.Latest, true);
const placementFn = placementAst.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'placeNearAnchor');
assert(placementFn);
const placementJS = ts.transpileModule(`${placementFn.getText(placementAst).replace(/^export\s+/, '')}\nreturn placeNearAnchor;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const placeNearAnchor = new Function(placementJS)();
const intersectionFn = placementAst.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'intersectPanelBounds');
assert(intersectionFn);
const intersectionJS = ts.transpileModule(`${intersectionFn.getText(placementAst).replace(/^export\s+/, '')}\nreturn intersectPanelBounds;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const intersectPanelBounds = new Function(intersectionJS)();
const bounds = { left: -1920, top: 0, width: 1920, height: 1080 };
assert.deepEqual(placeNearAnchor({ x: -1500, y: 300 }, { width: 500, height: 700 }, bounds), { x: -1750, y: 200 });
assert.deepEqual(placeNearAnchor({ x: -10, y: 1050 }, { width: 500, height: 700 }, bounds), { x: -512, y: 368 });
assert.deepEqual(placeNearAnchor({ x: -1915, y: 2 }, { width: 3000, height: 2000 }, bounds), { x: -1908, y: 12 });
assert.deepEqual(intersectPanelBounds(bounds, { left: -1800, top: 100, width: 1000, height: 800 }), { left: -1800, top: 100, width: 1000, height: 800 });
assert.deepEqual(intersectPanelBounds(bounds, { left: -2000, top: -50, width: 1000, height: 600 }), { left: -1920, top: 0, width: 920, height: 550 });
console.log('✓ 面板围绕触发点显示，并限制在屏幕可用范围内');

// Execute the actual view methods without importing Obsidian's DOM runtime.
const source = fs.readFileSync('src/homepage/ProjectConsoleView.ts', 'utf8');
assert(source.includes('private watchedProjectPath = "";'));
assert(source.includes('this.services.fileWatcher.unwatchProject(this.watchedProjectPath || this.projPath'));
assert(source.includes('this.releaseService.recoverArchive(projectPath, value.archive.trim(), target)'));
assert(source.includes('this.releaseService.deleteArchive(projectPath, d.type, item, target)'));
assert(source.includes('getActivityTrend(projectPath, 30)'));
assert(source.includes('this.projectGitService.restoreToCommit(projectPath, commit.hash'));
assert(source.includes('已保存，刷新失败，请重新打开版本页'));
assert(!source.includes('this.services.snapshots.deleteCheckpoint('));
const maintenanceSource = fs.readFileSync('src/homepage/ProjectMaintenanceModal.ts', 'utf8');
assert(maintenanceSource.includes('rollbackHistory'));
assert(maintenanceSource.includes('rollbackLinks'));
assert(maintenanceSource.includes('文件改名已确认，但项目重新核对失败'));
const ast = ts.createSourceFile('view.ts', source, ts.ScriptTarget.Latest, true);
const helpers = ['latestDeliverable'].map(name => {
  const fn = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert(fn, `Missing dashboard helper ${name}`);
  return fn.getText(ast);
}).join('\n');
const helperJS = ts.transpileModule(`${helpers}\nreturn {latestDeliverable};`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const { latestDeliverable } = new Function(helperJS)();
assert.equal(latestDeliverable([]), undefined);
assert.equal(latestDeliverable([{ name: '旧' }, { name: '末项' }]).name, '末项');
assert.equal(latestDeliverable([{ name: '新', createdAt: '2026-11-06' }, { name: '旧', createdAt: '2026-01-01' }, { name: '无日期' }]).name, '新');
console.log('✓ 按有效日期或原记录顺序选择最新交付物');
const view = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'ProjectConsoleView');
assert(view);
const tasksMethod = view.members.find(n => n.name?.getText(ast) === 'tasks');
assert.equal(tasksMethod.parameters.length, 1);
assert(tasksMethod.getText(ast).includes('this.renderUnifiedTasksView(c, c)'));
const unifiedTaskBody = view.members.find(n => n.name?.getText(ast) === 'renderUnifiedTasksView').getText(ast);
assert(unifiedTaskBody.includes('epoch === this.fileEpoch && projectPath === this.projPath'));
assert(unifiedTaskBody.includes('canWrite: valid') && unifiedTaskBody.includes('this.taskPanels.open'));
assert(unifiedTaskBody.includes('task.projectId') && unifiedTaskBody.includes('this.taskSyncService.toggleTask'));
assert(!source.includes('new TaskEditModal') && !source.includes('new ConfirmTaskDeleteModal'));
const names = ['loadProjectData', 'refreshProjectTabTitle', 'queueProjectPathChange', 'applyProjectPathChange', 'stopProjectWatch', 'openVersionAction', 'projectPanelContext', 'deliveryTarget', 'openDeliveryPanel', 'openAddTaskModal', 'editDescription'];
const methods = names.map(name => {
  const method = view.members.find(node => node.name?.getText(ast) === name);
  assert(method, `Missing view method ${name}`);
  return method.getText(ast);
}).join('\n');
const js = ts.transpileModule(`class Harness { ${methods} }; return Harness;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
class MockFile {}
let checkpointSubmit;
function mockVersionAction(root, kind, draft, opts) {
  checkpointSubmit = name => { draft.name = name; return opts.submit(); };
}
let registered;
class Registry { async discover(){return { projects:[registered] };} }
let releaseSubmit;
function mockDeliveryPanel(root, draft, opts) {
  releaseSubmit = (name, description, paths) => opts.submit({ name, description, paths });
}
let taskSubmit;
class MockTaskModal {
  constructor(app, submit) { taskSubmit = submit; }
  open() {}
}
const Harness = new Function('isDirectVaultFile', 'TFile', 'Notice', 'renderVersionAction', 'ProjectRegistry', 'parseGitIgnoreList', 'versionForms', 'renderDeliveryPanel', 'AddTaskModal', js)(()=>true, MockFile, class {}, mockVersionAction, Registry, () => [], {create:{title:"新建检查点"}}, mockDeliveryPanel, MockTaskModal);
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const h = new Harness();
Object.assign(h, {
  file: new MockFile(), projPath: 'A', fileEpoch: 1, dataLoadGeneration: 0,
  projectPathChangeQueue: Promise.resolve(), toDisplayPriority: value => value,
  taskSyncService: { getTasks: async path => [{ id: path, text: path, completed: false }] },
  services: { projectData: {
    getProjectStatistics: async path => ({ path }), getProjectHealth: async path => ({ path }),
  } },
});
const unwatchCalls=[];
h.services.fileWatcher={unwatchProject:(path,callback)=>unwatchCalls.push([path,callback])};
h.watchedProjectPath='移动前/项目';h.projPath='移动后/项目';h.fileWatcherCallback=()=>{};
h.stopProjectWatch();
assert.equal(unwatchCalls[0][0],'移动前/项目');
assert.equal(h.watchedProjectPath,'');
assert.equal(h.fileWatcherCallback,null);
console.log('✓ 项目控制台关闭时按实际监听路径解除异步移动前的旧监听');
h.services.fileWatcher={};
const oldRead = deferred();
h.services.projectData.getProjectConsoleData = path => path === 'A' ? oldRead.promise : Promise.resolve({ name: path });
const first = h.loadProjectData();
h.projPath = 'B';
await h.loadProjectData();
oldRead.resolve({ name: 'A' });
await first;
assert.equal(h.data.name, 'B');
assert.equal(h.timelineTasks[0].id, 'B');
assert.equal(h.projectStats.path, 'B');
const headerNames=[];
h.leaf={updateHeader(){headerNames.push(h.data.name);}};
h.projPath='新名称';
await h.loadProjectData();
assert.deepEqual(headerNames,['新名称']);
await h.loadProjectData();
assert.deepEqual(headerNames,['新名称']);
h.leaf={};h.refreshProjectTabTitle();
const closingRead = deferred();
h.services.projectData.getProjectConsoleData = () => closingRead.promise;
const closing = h.loadProjectData();
++h.dataLoadGeneration;
h.data = null;
closingRead.resolve({ name: 'closed' });
await closing;
assert.equal(h.data, null);

const firstMigration = deferred();
const moves = [], renders = [];
h.services.rebaseProjectPath = async (from, to) => { moves.push([from, to]); if (from === 'A') await firstMigration.promise; };
h.migrateCustomIconPaths = async () => {};
h.services.projectData.getProjectConsoleData = async path => ({ name: path });
h.render = () => renders.push(h.data.name);
h.projPath = 'A';
h.queueProjectPathChange('A', 'B');
assert.equal(h.projPath, 'B');
await Promise.resolve();
h.queueProjectPathChange('B', 'C');
assert.equal(h.projPath, 'C');
firstMigration.resolve();
await h.projectPathChangeQueue;
assert.deepEqual(moves, [['A', 'B'], ['B', 'C']]);
assert.deepEqual(renders, ['C']);
assert.equal(h.data.name, 'C');
h.queueProjectPathChange('C', 'D');
++h.fileEpoch;
await h.projectPathChangeQueue;
assert.equal(moves.length, 2);
console.log('✓ 控制台延迟读取不覆盖新项目或已卸载页面，连续目录移动按序迁移且仅渲染最终位置');

const created = [], invalidated = [];
h.file = Object.assign(new MockFile(), {path:"检查点原项目/项目主页.home"});
h.app = {vault:{getAbstractFileByPath:()=>h.file}};
h.tab = "versions";
h.data = {projectId:"甲"};
h.versionSaving = new Set();h.versionDrafts = new Map();
h.projPath = "检查点原项目";
registered = {folderPath:h.projPath, homePath:h.file.path, state:"ready", data:{projectId:"甲"}};
h.projectPanels = {open:(app,options)=>options.render({},()=>{})};
h.shouldOpenPanelsInNewWindow = () => false;
h.projectGitService = {commitCheckpoint:async(path,name,opts)=>{assert(await opts.guard());created.push([path,name]);return {ok:true}}};
h.services.timeline = { clearCache: path => invalidated.push(path) };
h.services.clearProjectCache = () => {};
let checkpointRenders = 0;
h.render = () => {checkpointRenders++};
h.loadProjectData = async()=>{};
const startVersion = () => h.openVersionAction({isConnected:true,ownerDocument:{}},"create");
startVersion();
h.projPath = "其他项目";
await assert.rejects(checkpointSubmit("过期"), /切换/);
h.projPath = "检查点原项目";
startVersion();
++h.fileEpoch;
await assert.rejects(checkpointSubmit("重新打开"), /切换/);
startVersion();
registered.data.projectId="乙";
await assert.rejects(checkpointSubmit("替换"), /切换/);
registered.data.projectId="甲";registered.data.archived=true;
await assert.rejects(checkpointSubmit("归档"), /归档/);
delete registered.data.archived;registered.data.gitIgnore=["*.old"];
await assert.rejects(checkpointSubmit("旧规则"), /规则/);
delete registered.data.gitIgnore;
const firstWrite=checkpointSubmit("正常提交");
await assert.rejects(checkpointSubmit("正常提交"), /正在保存/);
await firstWrite;
assert.deepEqual(created, [["检查点原项目","正常提交"]]);
assert.deepEqual(invalidated, ["检查点原项目"]);
assert.equal(checkpointRenders,1);
console.log("✓ 检查点绑定项目路径、文件、身份与规则，归档、陈旧窗口和重复提交被拦截");
h.deliveryDrafts = new Map();
h.data = {type:'分类', projectId:'p1'};
h.file = new MockFile();
h.accessBlockedReason = null;
h.shouldOpenPanelsInNewWindow = () => false;
h.projectPanels = {open: (app, options) => options.render({}, () => {})};
const releases = [], releaseCache = [];
const publishGate = deferred();
h.releaseService = { publish: async options => { releases.push(options); await publishGate.promise; return { name: options.releaseName }; } };
h.services.clearProjectCache = path => releaseCache.push(path);
h.projPath = '发布原项目';
h.openDeliveryPanel({isConnected:true}, h.deliveryTarget(), false);
h.projPath = '另一项目';
await assert.rejects(() => releaseSubmit('过期', '', []), /项目已切换或移动/);
assert.equal(releases.length, 0);
h.projPath = '发布原项目';
h.openDeliveryPanel({isConnected:true}, h.deliveryTarget(), false);
const paths = ['发布原项目/a.md'];
const publishing = releaseSubmit('验收', '', paths);
paths.push('不应进入发布的后续修改');
await assert.rejects(() => releaseSubmit('重复', '', paths), /正在发布/);
h.projPath = '另一项目';
publishGate.resolve();
const renderCountBeforeRelease = checkpointRenders;
await publishing;
assert.equal(releases.length, 1);
assert.equal(releases[0].projectPath, '发布原项目');
assert.deepEqual(releases[0].sourcePaths, ['发布原项目/a.md']);
assert.deepEqual(releaseCache, ['发布原项目']);
assert.equal(checkpointRenders, renderCountBeforeRelease);
h.projPath = '发布原项目';
h.openDeliveryPanel({isConnected:true}, h.deliveryTarget(), false);
h.loadProjectData = async () => { throw Error('模拟刷新失败'); };
await releaseSubmit('已发布但刷新失败', '', []);
assert.equal(releases.length, 2);
console.log('✓ 发布表单拒绝过期项目及重复提交，发布期间切换不刷新新项目，成功后刷新失败不误报发布失败');
const taskCreates = [];
h.projPath = '任务原项目';
h.data = {projectId:'task-project-id'};
h.openAddTaskWindow = async () => false;
h.toStoragePriority = value => value;
h.taskSyncService.addTask = async (...args) => { taskCreates.push(args); return false; };
await h.openAddTaskModal();
h.projPath = '另一项目';
await assert.rejects(() => taskSubmit({text:'不应写入'}), /项目已切换或移动/);
assert.equal(taskCreates.length, 0);
h.projPath = '任务原项目';
await h.openAddTaskModal();
await assert.rejects(() => taskSubmit({text:'保存失败'}), /任务未保存/);
assert.equal(taskCreates[0][0], '任务原项目');
assert.equal(taskCreates[0][2].expectedProjectId, 'task-project-id');
h.taskSyncService.addTask = async () => true;
await taskSubmit({text:'保存成功刷新失败'});
console.log('✓ 任务普通弹窗绑定原项目，保存失败向表单传播以保留输入，保存后的刷新失败不重复添加');

const taskView = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'ProjectTaskCreatePopoutView');
assert(taskView);
const taskStateMethods = ['getState','setState'].map(name => taskView.members.find(node => node.name?.getText(ast) === name).getText(ast)).join('\n');
const taskStateJs = ts.transpileModule(`class TaskStateHarness extends Base { ${taskStateMethods} }; return TaskStateHarness;`, {compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const TaskStateHarness = new Function('Base',taskStateJs)(class { async setState() {} });
const draftView = new TaskStateHarness();
let draftRenders = 0;
draftView.onOpen = async () => { draftRenders++; };
const draft = {projectPath:'原项目',projectId:'stable-id',text:'未提交\n草稿',startDate:'2026-11-01',due:'2026-11-03',dueTime:'18:00',priority:'P1',tags:['计划','复核']};
await draftView.setState(draft,{});
assert.deepEqual(draftView.getState(),draft);
const escapedDraft = draftView.getState(); escapedDraft.tags.push('外部修改');
assert.deepEqual(draftView.getState().tags,['计划','复核']);
await draftView.setState({projectPath:42,projectId:{},text:[],priority:'unknown',tags:['合法',3]},{});
assert.deepEqual(draftView.getState(),{projectPath:'',projectId:null,text:'',due:'',dueTime:'',priority:'P2',tags:['合法']});
draftView.saving = true;
await draftView.setState(draft,{});
assert.equal(draftView.getState().projectPath,'');
assert.equal(draftRenders,2);
console.log('✓ 任务窗口草稿与身份状态可往返，标签不共享数组，异常状态规范化，保存期间不切换归属');

const homepageSource=fs.readFileSync('src/homepage/HomepageView.ts','utf8');
assert(source.includes('DeliverableReleasePendingRecordError'));
assert(source.includes('value.pending = true'));
assert(source.includes('return renderDeliveryPanel(root, draft,'));
assert(source.includes('private openDeliveryPanel('));
assert(homepageSource.includes('reconcileProjects?: () => Promise<void>'));
assert(homepageSource.includes('await this.dependencies.reconcileProjects?.();'));
assert(homepageSource.includes('if (checkboxEl.dataset.zendianUpdating === "true") return;'));
assert(homepageSource.includes('checkboxEl.setAttribute("aria-busy", "true");'));
assert(homepageSource.includes('private renderGeneration = 0;'));
assert(homepageSource.includes('const generation = ++this.renderGeneration;'));
assert(homepageSource.includes('const openGeneration = ++this.renderGeneration;'));
assert(homepageSource.includes('if (openGeneration !== this.renderGeneration) return;'));
assert(homepageSource.includes('if (generation !== this.renderGeneration || !section.isConnected) return;'));
assert(homepageSource.includes("if (!panel.isConnected) return;"));
const projectPanels = homepageSource.slice(homepageSource.indexOf("private openProjectDetailPanel"), homepageSource.indexOf("private async openProjectCreateModal"));
assert(!projectPanels.includes("hp-detail-overlay"));
assert.equal(projectPanels.match(/this\.projectPanels\.open\(/g)?.length, 1);
assert(!homepageSource.includes("showAllProjects") && !homepageSource.includes("renderAllProjectsPanel"));
assert(projectPanels.includes("createContentPanel(host,"));
const directory = homepageSource.slice(homepageSource.indexOf("private renderDirectoryPage"));
for (const feature of ["zd-finder-totals", "sortProjects(matches, order)", "findProjects(", "row.onclick = () => void this.openProjectDetailPanel(project, row)", "this.openProjectInNewTab(", "renderTree()"]) assert(directory.includes(feature), feature);
assert(!directory.includes("zd-finder-preview"));
assert(projectPanels.includes("openBtn.onclick = open;") && projectPanels.includes("this.openProjectInNewTab(project.folderPath"));
const mainSource=fs.readFileSync('src/main.ts','utf8');
assert(mainSource.includes('reconcileProjects: () => reconciler.reconcile(true)'));
console.log('✓ 首页项目维护入口复用深度身份/文件核对服务，避免只刷新卡片而未更新索引');
const homepageCreateClass = ts.createSourceFile('HomepageView.ts', homepageSource, ts.ScriptTarget.Latest, true);
const homepageViewClass = homepageCreateClass.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'HomepageView');
assert(homepageViewClass);
const toggleTaskMethod = homepageViewClass.members.find(node => node.name?.getText(homepageCreateClass) === 'toggleTask');
assert(toggleTaskMethod);
const toggleTaskJs = ts.transpileModule(`class ToggleTaskHarness { ${toggleTaskMethod.getText(homepageCreateClass)} }; return ToggleTaskHarness;`, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const ToggleTaskHarness = new Function('Notice', toggleTaskJs)(class {});
const toggleHarness = new ToggleTaskHarness();
let toggleCalls = 0;
const toggleGate = deferred();
toggleHarness.dependencies = { taskSyncService: { toggleTask: async () => { toggleCalls++; await toggleGate.promise; return true; } } };
toggleHarness.loadTodos = () => {};
const toggleText = { classList: { add() {}, remove() {} }, addClass() {}, removeClass() {} };
const toggleItem = { querySelector: () => toggleText };
const toggleCheckbox = {
  dataset: {}, attrs: new Map(), classList: { toggle() {} },
  createDiv: () => ({}), querySelector: () => null, closest: () => toggleItem,
  setAttribute(name, value) { this.attrs.set(name, value); },
  removeAttribute(name) { this.attrs.delete(name); }, isConnected: true,
};
const toggleTask = { projectPath: '原项目', line: 1, raw: '- [ ] 并发点击', completed: false, projectId: 'stable' };
const firstToggle = toggleHarness.toggleTask(toggleTask, toggleCheckbox);
const secondToggle = toggleHarness.toggleTask(toggleTask, toggleCheckbox);
await secondToggle;
assert.equal(toggleCalls, 1);
toggleGate.resolve();
await firstToggle;
assert.equal(toggleCheckbox.dataset.zendianUpdating, undefined);
assert.equal(toggleCheckbox.attrs.has('aria-busy'), false);
console.log('✓ 首页待办同一行重复点击只保留一个在途写入，完成后解除忙碌状态');
const projectCreateView = homepageCreateClass.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'ProjectCreatePopoutView');
assert(projectCreateView);
const projectCreateStateMethods = ['getState','setState'].map(name => projectCreateView.members.find(node => node.name?.getText(homepageCreateClass) === name).getText(homepageCreateClass)).join('\n');
const projectCreateStateJs = ts.transpileModule(`class ProjectCreateStateHarness extends Base { ${projectCreateStateMethods} }; return ProjectCreateStateHarness;`, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const ProjectCreateStateHarness = new Function('Base', projectCreateStateJs)(class { async setState() {} });
const projectDraftView = new ProjectCreateStateHarness();
let projectDraftRenders = 0;
projectDraftView.onOpen = async () => { projectDraftRenders++; };
const projectDraft = { version: 1, selectedIcon: 'lucide-book-open', name: '未提交项目', number: '1103', description: '保留简介', notes: '保留备忘', typeFolder: '课程', parentPath: '工作/2026' };
await projectDraftView.setState(projectDraft, {});
assert.deepEqual(projectDraftView.getState(), projectDraft);
const projectDraftCopy = projectDraftView.getState();
projectDraftCopy.name = '外部副本修改';
assert.equal(projectDraftView.getState().name, '未提交项目');
await projectDraftView.setState({ selectedIcon: 42, name: [], number: {}, description: null, typeFolder: [], parentPath: 9 }, {});
assert.deepEqual(projectDraftView.getState(), { version: 1, selectedIcon: 'lucide-folder', name: '', number: '', description: '', typeFolder: '', parentPath: '' });
assert.equal(projectDraftRenders, 2);

{
  const labelFn = homepageCreateClass.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'taskProjectLabel');
  const label = new Function(ts.transpileModule(labelFn.getText(homepageCreateClass), {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText + ';return taskProjectLabel')();
  const projects = ['甲/同名','乙/同名','乙/独立'].map(folderPath=>({folderPath,name:folderPath.split('/')[1]}));
  assert.deepEqual(projects.map(p=>label(p,projects)),['甲/同名','乙/同名','独立']);
  const quick = homepageCreateClass.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "mountQuickTask");
  const markup = quick.getText(homepageCreateClass);
  assert(markup.includes("addTaskStartDate(schedule"));
  assert(markup.includes("quickTaskSaving.has(app)"));
  assert(markup.includes("expectedProjectId: draft.projectId"));
  assert.equal(homepageSource.match(/mountQuickTask\(/g).length, 3);
  const binding = homepageCreateClass.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "bindQuickTask");
  const bind = new Function(ts.transpileModule(binding.getText(homepageCreateClass), {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText + ";return bindQuickTask")();
  const draft = { projectPath: "甲/同名", projectId: "原身份", text: "多行\n草稿" };
  bind(draft, [{ folderPath: "甲/同名", id: "新身份" }]);
  assert.deepEqual(draft, { projectPath: "", projectId: "原身份", text: "多行\n草稿" });
  bind(draft, [{ folderPath: "乙/同名", id: "另一个" }]);
  assert.equal(draft.projectPath, "");
  assert(homepageSource.includes('p.folderPath === projectFilter && p.id === filterIdentity'));
  assert(homepageSource.includes('defaultProjectKey: projectFilter || undefined'));
  console.log('✓ 快速任务与页内任务区分同名项目，回退表单有开始日和提交保护，筛选核对项目身份');
}
const homepageTaskView = homepageCreateClass.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'HomepageTaskCreatePopoutView');
assert(homepageTaskView);
const homepageTaskStateMethods = ['getState','setState'].map(name => homepageTaskView.members.find(node => node.name?.getText(homepageCreateClass) === name).getText(homepageCreateClass)).join('\n');
const homepageTaskStateJs = ts.transpileModule(`class HomepageTaskStateHarness extends Base { ${homepageTaskStateMethods} }; return HomepageTaskStateHarness;`, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const HomepageTaskStateHarness = new Function('Base', homepageTaskStateJs)(class { async setState() {} });
const homepageTaskDraftView = new HomepageTaskStateHarness();
let homepageTaskDraftRenders = 0;
homepageTaskDraftView.onOpen = async () => { homepageTaskDraftRenders++; };
const homepageTaskDraft = { version: 1, projectPath: '原项目', projectId: 'stable-id', text: '首页草稿', startDate: '2026-11-01', due: '2026-11-03', dueTime: '18:00', priority: 'high' };
await homepageTaskDraftView.setState(homepageTaskDraft, {});
assert.deepEqual(homepageTaskDraftView.getState(), homepageTaskDraft);
homepageTaskDraftView.saving = true;
await homepageTaskDraftView.setState({ projectPath: '不应切换', projectId: 'other', text: '覆盖', due: '', dueTime: '', priority: 'low' }, {});
assert.equal(homepageTaskDraftView.getState().projectPath, '原项目');
assert.equal(homepageTaskDraftRenders, 1);
console.log('✓ 新建项目与首页待办独立窗口草稿可往返，异常状态规范化，保存期间不切换归属');

function descriptionContainer() {
  const handlers=new Map();
  const input={value:'',disabled:false,focus(){},select(){},addEventListener:(type,fn)=>handlers.set(type,fn)};
  const buttons=[];
  const actions={createEl:(tag,options={})=>{const button={textContent:options.text||'',disabled:false,handlers:new Map(),addEventListener(type,fn){this.handlers.set(type,fn);},click(){return this.handlers.get('click')?.();}};buttons.push(button);return button;}};
  let current=null;
  return {input,handlers,buttons,querySelector:selector=>selector==='textarea'?current:null,classList:{add(){}},empty:()=>{current=null;},createDiv:()=>actions,createEl:tag=>{if(tag!=='textarea')throw new Error(`Unexpected element ${tag}`);current=input;return input;}};
}
h.projPath='简介项目';h.data={projectId:'desc-id',description:'旧简介'};
let descriptionWrites=0;
h.services.projectData.mutateProjectConsoleData=async()=>{descriptionWrites++;return false;};
const cancelledDescription=descriptionContainer();
h.render=()=>cancelledDescription.handlers.get('blur')?.();
h.editDescription(cancelledDescription);
cancelledDescription.input.value='不应保存';
cancelledDescription.handlers.get('keydown')({key:'Escape',preventDefault(){}});
await new Promise(setImmediate);
assert.equal(descriptionWrites,0);
assert.equal(cancelledDescription.handlers.has('blur'),false);
const cancelButton=cancelledDescription.buttons.find(button=>button.textContent==='取消');
await cancelButton.click();
assert.equal(descriptionWrites,0);
const failedDescription=descriptionContainer();
h.render=()=>{};
h.editDescription(failedDescription);
failedDescription.input.value='保留草稿';
h.editDescription(failedDescription);
assert.equal(failedDescription.input.value,'保留草稿');
const saveButton=failedDescription.buttons.find(button=>button.textContent==='保存简介');
await saveButton.click();
await new Promise(setImmediate);
assert.equal(descriptionWrites,1);
assert.equal(failedDescription.input.disabled,false);
assert.equal(failedDescription.input.value,'保留草稿');
assert.equal(saveButton.disabled,false);
assert.equal(h.data.description,'旧简介');
let latestDescription={projectId:'desc-id',description:'其他窗口的新简介'};
h.services.projectData.mutateProjectConsoleData=async(path,mutator)=>mutator(latestDescription)!==false;
await saveButton.click();
await new Promise(setImmediate);
assert.equal(latestDescription.description,'其他窗口的新简介');
latestDescription={projectId:'desc-id',description:'旧简介'};
h.loadProjectData=async()=>{};
await saveButton.click();
await new Promise(setImmediate);
assert.equal(latestDescription.description,'保留草稿');
const thrownDescription=descriptionContainer();
h.services.projectData.mutateProjectConsoleData=async()=>{throw new Error('模拟磁盘拒绝写入');};
h.editDescription(thrownDescription);
thrownDescription.input.value='失败后仍可修改';
await thrownDescription.buttons.find(button=>button.textContent==='保存简介').click();
await new Promise(setImmediate);
assert.equal(thrownDescription.input.disabled,false);
assert.equal(thrownDescription.buttons.find(button=>button.textContent==='保存简介').disabled,false);
assert.equal(thrownDescription.input.value,'失败后仍可修改');
console.log('✓ 简介提供显式保存和取消，Escape 与按钮取消均不写入；失败可重试、拒绝覆盖其他窗口简介，成功后刷新');
const homepageAst=ts.createSourceFile('HomepageView.ts',homepageSource,ts.ScriptTarget.Latest,true);
const homepageClass=homepageAst.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='HomepageView');
{
  const methods = homepageClass.members.filter(node => ['loadStickyNotes','cycleStickyNote'].includes(node.name?.getText(homepageAst)));
  const code = ts.transpileModule(`class Sticky { ${methods.map(node=>node.getText(homepageAst)).join('\n')} }; return Sticky;`,
    {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
  const Sticky = new Function(code)();
  let notes = [], release;
  const counter = {}, nav = {querySelector:()=>counter};
  const stage = {isConnected:true, empty(){this.items=[];}, createDiv(){return this;}};
  const view = Object.assign(new Sticky(), {
    stickyRenderId:0, currentStickyIndex:0, getStickyNotes:()=>notes,
    containerEl:{querySelector:key=>key.endsWith('.homepage-sticky-grid') ? stage : nav},
    hydrateStickyNote:async note=>{if(note==='慢') await new Promise(resolve=>{release=resolve;});},
    renderStickyNote:(host,note)=>host.items.push(note),
  });
  await view.loadStickyNotes();
  assert.equal(nav.hidden,true);
  assert.equal(counter.textContent,'');
  notes=['慢','快'];
  const stale=view.loadStickyNotes();
  view.cycleStickyNote(1);
  release();
  await stale;
  assert.deepEqual(stage.items,['快']);
  assert.equal(nav.hidden,false);
  assert.equal(counter.textContent,'2 / 2');
  notes=['单条'];
  await view.loadStickyNotes();
  assert.deepEqual(stage.items,['单条']);
  assert.equal(nav.hidden,true);
  assert.equal(counter.textContent,'');
  assert.equal(view.currentStickyIndex,0);
  console.log('✓ 速记空态和单条隐藏翻页，快速切换只展示最后选中的内容');
}
const openProjectMethod=homepageClass.members.find(node=>node.name?.getText(homepageAst)==='openProjectInNewTab').getText(homepageAst);
let discoveredProjects=[],openedHome=null;
const homeNotices=[];
const openJs=ts.transpileModule(`class HomeHarness { ${openProjectMethod} }; return HomeHarness;`,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const HomeHarness=new Function('TFile','ProjectRegistry','Notice',openJs)(MockFile,class {async discover(){return {projects:discoveredProjects};}},class {constructor(message){homeNotices.push(message);}});
const homepage=new HomeHarness();
homepage.app={vault:{getAbstractFileByPath:path=>Object.assign(new MockFile(),{path})},workspace:{getLeaf:()=>({openFile:async file=>{openedHome=file.path;}})}};
homepage.projectScanService={markDirty(){}};
discoveredProjects=[{projectId:'original-id',state:'ready',folderPath:'新位置',homePath:'新位置/项目.home'}];
await homepage.openProjectInNewTab('旧位置','original-id');
assert.equal(openedHome,'新位置/项目.home');
openedHome=null;
discoveredProjects=[{projectId:'copy-id',state:'ready',folderPath:'旧位置',homePath:'旧位置/副本.home'}];
await homepage.openProjectInNewTab('旧位置','original-id');
await homepage.openProjectInNewTab('旧位置',null);
assert.equal(openedHome,null);
discoveredProjects=[{projectId:'original-id',state:'duplicate',folderPath:'旧位置',homePath:'旧位置/副本.home'}];
await homepage.openProjectInNewTab('旧位置','original-id');
assert.equal(openedHome,null);
assert.equal(homeNotices.length,3);
console.log('✓ 首页按身份打开移动后的项目，原路径被副本占用或身份冲突时不误打开');

// Exercise the actual host coordinator with isolated Obsidian adapters.
{
  const source = fs.readFileSync('src/ui/popout-form.ts', 'utf8');
  const code = ts.transpileModule(source.slice(source.indexOf('export function panelUsesWindow')).replaceAll('export ', '') + '\nreturn ContentPanels;', {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  let dialog, windows = 0, fail = false, cleanup, restored = 0, mounts = 0;
  const platform = { isDesktopApp: true, isMobile: false };
  const win = new EventTarget();
  const root = {setAttribute(){}, contains:()=>true, querySelectorAll:()=>[]};
  const host = {ownerDocument:{defaultView:win}, createDiv:()=>root, addClasses(){}, empty(){}};
  class Dialog {
    modalEl = {addClass(){}, setAttribute(){}};
    contentEl = host;
    open(){ dialog = this; this.onOpen(); }
    close(){ dialog = null; this.onClose(); }
  }
  const Panels = new Function('Modal','Scope','Platform','capturePanelAnchor','openPopoutForm',code)(Dialog, class { register(_,key,fn){ this[key] = fn; } }, platform, ()=>null, async (_, options)=>{
    windows++;
    await Promise.resolve();
    if (fail) return false;
    cleanup = options.render(host, {close:()=>cleanup()});
    return true;
  });
  const panels = new Panels();
  let nested = true;
  const options = {key:'overview', title:'项目总览', newWindow:true, trigger:{ownerDocument:{},isConnected:true, focus(){ restored++; }},
    render(){ mounts++; return ()=>{ const back = nested; nested = false; return back; }; }};
  await Promise.all([panels.open({},options),panels.open({},options)]);
  assert.deepEqual([windows,mounts],[1,1]);
  const esc = () => win.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
  esc();
  assert.equal(restored,0);
  esc();
  assert.equal(restored,1);
  fail = true;
  await panels.open({},options);
  assert(dialog);
  nested = true;
  dialog.scope.Escape(new Event("keydown"));
  assert(dialog);
  dialog.onHistoryBack();
  assert.equal(dialog,null);
  await panels.open({}, {...options,newWindow:false});
  assert(dialog);
  panels.closeAll();
  platform.isMobile = true;
  await panels.open({}, options);
  assert(dialog);
  panels.closeAll();
  esc();
  assert.deepEqual([windows,mounts,restored],[2,4,4]);
  console.log('✓ 内容面板独立窗防连点、Esc 分步返回、失败回退、弹窗和移动端返回、卸载清理（模拟宿主）');
}

// 04: exercise the same form callbacks used by the two real hosts.
{
  const compile = text => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const settings = { getSettings: () => ({ homepage: { projectCategories: [{ name: "课程", number: "1" }, { name: "科研", number: "2" }], projectSubfolders: {} } }) };
  const host = { isConnected: true };
  let model, creates = 0, closed = 0, created, writes = 0, tags = 0;
  const mount = new Function("renderProjectFormPanel","ProjectCreationService","Notice","previewProjectCreation","getProjectCategoryFolder",
    compile(homepageSource.slice(homepageSource.indexOf("const creationDrafts"),homepageSource.indexOf("export class ProjectCreatePopoutView"))+"\nreturn mountProjectCreation;"))(
    (_, value) => { model = value; }, class { async create(payload) { creates++; created = payload; if (creates === 1) throw Error("写入失败"); return { path:"合成" }; } },
    class {}, (_, data) => ({ tree:[], conflict:data.name === "已有" ? "冲突" : undefined }), c=>c.number+"_"+c.name);
  const draft = { name:"", category:"课程", parentPath:"1_课程", number:"11", icon:"book", notes:"保留说明", summary:"简介" };
  mount(host, {}, settings, [], draft, {close(){closed++;}, created(){}});
  await model.onSubmit();
  assert(model.validationError);
  model.onChange({name:"已有",category:"科研"});
  assert.equal(model.draft.parentPath,"2_科研");
  await model.onSubmit();
  assert.equal(creates,0);
  model.onChange({parentPath:"合成/指定",category:"课程",name:"新建"});
  await model.onSubmit();
  assert.equal(model.draft.notes,"保留说明");
  assert.equal(model.validationError,"写入失败");
  await Promise.all([model.onSubmit(), model.onSubmit()]);
  assert.deepEqual([creates,closed,created.icon,created.number,created.parentPath],[2,1,"book","11","合成/指定"]);

  const method = view.members.find(n=>n.name?.getText(ast)==="openProjectDetails").getText(ast);
  const FormView = new Function("renderProjectFormPanel","formatDate","Notice",compile("class FormView {"+method+"}; return FormView;"))(
    (_, value)=>{model=value;},()=>"today",class {});
  const v = new FormView();
  let latest = {name:"同名", type:"课程", projectId:"id-A", description:"原简介", overview:{markdown:"原说明"}};
  Object.assign(v, {data:structuredClone(latest), projPath:"合成/A", fileEpoch:1, settingsManager:settings,
    propertyDrafts:new Map(), savingProperties:new Set(), shouldOpenPanelsInNewWindow:()=>true,
    propertyPanels:{open(_,opts){opts.render(host,()=>{closed++;});}},
    services:{projectData:{async mutateProjectConsoleData(path,fn){assert.equal(path,"合成/A");if(fn(latest)===false)return false;writes++;return true;}},clearProjectCache(){}},
    loadProjectData:async()=>{},render(){},supplementTags(){tags++;}});
  v.openProjectDetails(host);
  model.onChange({name:"改名",notes:"草稿"});
  v.openProjectDetails(host);
  assert.equal(model.draft.notes,"草稿");
  latest.description="外部修改";
  await model.onSubmit();
  assert(model.conflictNotice);
  assert.equal(writes,0);
  assert.equal(latest.name,"同名");
  latest=structuredClone(v.data);
  latest.projectId="id-B";
  await model.onSubmit();
  assert.equal(writes,0);
  latest=structuredClone(v.data);
  latest.archived=true;
  await model.onSubmit();
  assert.equal(writes,0);
  model.onCancel();
  v.openProjectDetails(host);
  assert.equal(model.draft.name,"同名");
  latest=structuredClone(v.data);
  model.onChange({name:"新名称"});
  await Promise.all([model.onSubmit(),model.onSubmit()]);
  assert.deepEqual([writes,tags,latest.name,latest.overview.markdown],[1,0,"新名称","原说明"]);
  console.log("✓ 项目创建与属性表单共用回调：预览冲突、草稿恢复、失败重试、防双写、外部改动/身份/归档保护（模拟服务）");
}

// 05: real registration callback with isolated vault and discovery adapters.
{
  const source = fs.readFileSync("src/homepage/RegisterProjectModal.ts", "utf8");
  const register = fs.readFileSync("src/homepage/services/register-project.ts", "utf8");
  const body = register.slice(register.indexOf("export async")).replace("export async","async") +
    source.slice(source.indexOf("export class")).replace("export class", "class");
  const code = ts.transpileModule(body + "\nreturn RegisterProjectModal;", {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const folder = { name: "同名", path: "合成目录/同名" };
  let projects = [], errors = [], refreshes = 0;
  const writes = [];
  const app = { vault: {
    getAbstractFileByPath: path => path === folder.path ? folder : null,
    async create(path, text) { writes.push([path, JSON.parse(text).name]); },
  }};
  const Register = new Function("ProjectTool", "ProjectRegistry", "Notice", "PROJECT_HOME_FILENAME", "createDefaultConsoleData", code)(
    class { app = app; close() { this.onClose(); } async onChanged() { refreshes++; } },
    class { async discover() { return { projects, errors }; } }, class {}, "项目主页.home", name => ({ name }));
  const form = new Register();
  const submit = () => form.register(folder, folder.path);
  projects = [{ folderPath: "合成目录" }];
  await submit();
  projects = [{ folderPath: "合成目录/同名/子项目" }];
  await submit();
  projects = [];
  errors = ["合成目录/同名/项目主页.home"];
  await submit();
  errors = [];
  await form.register(folder, "另一目录/同名");
  const cancelled = new Register();
  const pending = cancelled.register(folder, folder.path);
  cancelled.onClose();
  await pending;
  assert.deepEqual(writes, []);
  await Promise.all([submit(), submit()]);
  assert.deepEqual(writes, [["合成目录/同名/项目主页.home", "同名"]]);
  assert.equal(refreshes, 1);
  console.log("✓ 项目登记覆盖目录冲突、损坏主页、同名移动、关闭不写和连点单写（模拟 Vault）");
}

// 06: both hosts call the same quick-task renderer. Exercise its actual callbacks.
{
  const code = homepageSource.slice(homepageSource.indexOf("function taskProjectLabel"), homepageSource.indexOf("export class HomepageTaskCreatePopoutView"));
  const controls = [], buttons = [];
  function el() {
    return {
      addClass(){}, addClasses(){}, focus(){}, querySelector(){ return null; },
      setText(value){ this.text = value; }, createDiv:el, createSpan:el,
      createEl(tag) {
        const child = el();
        if (tag === "select" || tag === "textarea") controls.push(child);
        if (tag === "button") buttons.push(child);
        return child;
      },
    };
  }
  let start, schedule, closed = 0, attempts = 0, saved;
  const mount = new Function("createContentPanel", "Setting", "addTaskStartDate", "createTaskSchedulePicker", "formatDate", "Notice",
    ts.transpileModule(code+"\nreturn mountQuickTask;", {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText)(
    () => ({panel:el(), main:el(), actions:el()}), class { controlEl = el(); setName(){return this;} },
    (_, __, change) => { start = change; }, (_, __, change) => { schedule = change; return () => {}; }, () => "2026-12-31", class {});
  const draft = {projectPath:"",projectId:null,text:"",startDate:"",due:"",dueTime:"",priority:"medium"};
  const projects = ["甲","乙"].map(id => ({name:"同名",id,folderPath:id+"/同名"}));
  mount(el(), {}, projects, draft, {async addTask(...args){attempts++;saved=args;return attempts>1;}}, () => closed++, ()=>{}, ()=>{});
  const [project, priority, text] = controls;
  const submit = buttons[1].onclick;
  project.value = "乙/同名"; project.onchange();
  priority.value = "high"; priority.onchange();
  text.value = "第一行\n第二行"; text.oninput();
  start("2027-01-02");
  schedule({date:"2027-01-01",time:"12:30"});
  await submit();
  assert.equal(attempts,0);
  schedule({date:"2027-01-03",time:"12:30"});
  await submit();
  assert.equal(closed,0);
  assert.equal(draft.text,text.value);
  await Promise.all([submit(),submit()]);
  assert.equal(attempts,2);
  assert.equal(closed,1);
  assert.deepEqual(saved,["乙/同名",text.value,{created:"2026-12-31",startDate:"2027-01-02",due:"2027-01-03",dueTime:"12:30",priority:"high",expectedProjectId:"乙"}]);
  console.log("✓ 快速任务多行、同名身份、逆序日期、失败保留及重试防双写（模拟 TaskSyncService）");
}

// 07: drive the shared controller with detached and reattached host adapters.
{
  const source = fs.readFileSync("src/homepage/TaskDrawerModal.ts","utf8");
  const js = ts.transpileModule(source.slice(source.indexOf("class TaskDrawerController"))+"\nreturn TaskDrawerController;", {
    compilerOptions:{target:ts.ScriptTarget.ES2020}
  }).outputText;
  let model, writes=0, closed=0, refreshed=0, snapshot, undo;
  const notices = [];
  const Controller = new Function("renderTaskDetailDrawer","toDrawerPriority","fromDrawerPriority","isTaskScheduleValid","Notice",js)(
    (h,m)=>{h.mounted=true;model=m;},p=>p,p=>p,()=>true,class {
      constructor(message) {
        notices.push(message);
        this.noticeEl = { addEventListener: (_, handler) => { undo = handler; } };
      }
    });
  const fakeHost = () => {
    const pending={value:"",focus(){}}, body={scrollTop:0};
    return {pending,body,querySelectorAll:()=>[],querySelector(s){return !this.mounted?null:s.includes("subtask-add")?pending:s.includes("__body")?body:null;}};
  };
  const task={id:"t",projectPath:"甲/同名",projectId:"id1",text:"旧任务",subtasks:[]};
  const opts={mode:"edit",task,projects:[{key:"甲/同名",name:"同名",projectId:"id1"},{key:"乙/同名",name:"同名",projectId:"id2"}],
    taskSyncService:{async updateTask(path,id,fields,original){writes++;snapshot=original;return writes>1;}},
    onSaved:()=>{refreshed++;}};
  const close=()=>{closed++;};
  const host=fakeHost();
  const controller=new Controller(host,opts,close);
  controller.attach(host,opts,close);
  assert.equal(model.projects[1].name,"乙/同名");
  model.onChange({title:"长中文草稿",notes:"保留说明"});
  host.pending.value="未确认子任务";host.body.scrollTop=104;
  assert(controller.detach());
  const next=fakeHost();
  controller.attach(next,{...opts,task:{...task,text:"外部修改"}},close);
  assert.equal(next.pending.value,"未确认子任务");
  assert.equal(next.body.scrollTop,104);
  next.pending.value="";
  model.onSave();model.onSave();
  await new Promise(setImmediate);
  assert.equal(snapshot,task);
  assert.equal(writes,1);
  assert(model.conflictNotice);
  assert.equal(model.draft.notes,"保留说明");
  assert.equal(closed,0);
  model.onSave();
  await new Promise(setImmediate);
  assert.deepEqual([closed,refreshed,writes],[1,1,2]);
  const create={...opts,mode:"create",task:undefined,defaultProjectKey:"甲/同名"};
  const fresh=new Controller(host,create,close);
  fresh.attach(host,create,close);
  model.onChange({title:"保留",requires:["前置"]});
  fresh.detach();
  fresh.attach(fakeHost(),{...create,projects:[{key:"甲/同名",name:"同名",projectId:"替换"}]},close);
  assert.deepEqual([model.draft.title,model.draft.projectKey,model.draft.requires],["保留","",[]]);
  model.onCancel();
  assert.equal(writes,2);
  const removed = [], restored = [];
  let writable = false;
  const deletion = {...opts, canWrite:()=>writable, onSaved:()=>{if (!restored.length) throw Error("refresh");},
    taskSyncService:{
      async deleteTaskWithUndo(original){ removed.push(original); return {original}; },
      async restoreTask(record){ restored.push(record.original); return true; },
    }};
  const editor = new Controller(host,deletion,close);
  editor.attach(host,deletion,close);
  model.onDelete();
  assert.equal(removed.length,0);
  writable=true;
  model.onDelete(); model.onDelete();
  await new Promise(setImmediate);
  assert.deepEqual(removed,[task]);
  assert(notices.some(message=>message.includes("列表刷新失败")));
  undo();
  await new Promise(setImmediate);
  assert.deepEqual(restored,[task]);
  console.log("✓ 现用详情面板禁写、重复删除防重、刷新失败仍可按原任务撤销（模拟服务）");
  console.log("✓ 单项任务恢复原快照和子任务输入、项目替换解绑、冲突留稿、重试与取消（模拟宿主和服务）");
}

// 08: project-bound task content is identical in the recoverable view and dialog.
{
  const source = fs.readFileSync("src/homepage/ProjectConsoleView.ts","utf8");
  const code = source.slice(source.indexOf("const PROJECT_TASK_SIZE"),source.indexOf("class AddTaskModal"));
  const nodes = [];
  function el(tag = "div", options = {}) {
    const node = {tag,options,value:"",createEl:el,createDiv:()=>el(),createSpan:()=>el(),
      focus(){},empty(){},addClasses(){},addClass(){},setText(){},scrollIntoView(){}};
    nodes.push(node);
    return node;
  }
  const mount = new Function("createContentPanel","TASK_PRIORITY_LABELS","addTaskStartDate","Setting","createTaskSchedulePicker","formatDate",
    ts.transpileModule(code+"\nreturn mountProjectTask;", {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText)(
    ()=>({main:el(),panel:el(),actions:el()}),{},()=>{},class {controlEl=el();setName(){return this;}},()=>()=>{},()=>"2026-12-31");
  const draft={text:"多行\n任务",tags:[],pendingTag:"",priority:"P1",startDate:"2027-01-01",due:"2027-01-02",dueTime:"12:10"};
  let writes=0,closed=0,saved;
  mount(el(),"添加作业","合成目录","id",draft,async value=>{writes++;saved=value;if(writes===1)throw Error("冲突");},()=>closed++,()=>{});
  const input=nodes.find(n=>n.tag==="input");
  const submit=nodes.find(n=>n.options.text==="添加作业");
  const enter=isComposing=>input.onkeydown({key:"Enter",isComposing,preventDefault(){}});
  input.value="复习";input.oninput();enter(true);
  assert.equal(draft.pendingTag,"复习");
  await submit.onclick();
  assert.equal(writes,0);
  enter(false);input.value="复习";enter(false);
  assert.deepEqual(draft.tags,["复习"]);
  await submit.onclick();
  assert.equal(closed,0);
  await Promise.all([submit.onclick(),submit.onclick()]);
  assert.deepEqual([writes,closed,saved.text,saved.priority,saved.dueTime,saved.tags],[2,1,"多行\n任务","P1","12:10",["复习"]]);
  console.log("✓ 固定项目添加作业保留多行、标签、日期与优先级，输入法回车、未确认标签、错误重试及防双写（模拟控件）");
}

{
  const src = fs.readFileSync("src/modules/icon-system.module.ts", "utf8");
  const tree = ts.createSourceFile("icon.ts", src, ts.ScriptTarget.Latest, true);
  const method = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "IconSystemModule")
    .members.find(node => node.name?.getText(tree) === "registerFileMenu");
  const code = ts.transpileModule(`class Files { ${method.getText(tree)} };return Files;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const trigger = {};
  const Files = new Function("activeDocument", "EXPLORER", "CSS", code)(
    { querySelector: () => trigger }, ".tree", { escape: x => x });
  const file = { path:"甲/同名.md" };
  let destination=file, listener, click, picker, writes=0;
  const state={mobile:{openPanelsInNewWindow:false},iconSystem:{customIcons:{"乙/同名.md":"lucide-folder"},installedLibraries:[]}};
  const workspace={on: (name,fn)=>{ assert.equal(name,"file-menu");listener=fn; }};
  const f=Object.assign(new Files(),{
    enabled:true,customEnabled:true,eventRefs:[],refreshIcon:()=>{},
    picker:{open:(_,options)=>{picker=options;}},
    ctx:{app:{workspace,vault:{getAbstractFileByPath:()=>destination}},getSettings:()=>state,
      updateSettings:async patch=>{writes++;Object.assign(state,patch);}},
  });
  f.registerFileMenu();
  const menu={addItem:fn=>fn({setTitle(){return this;},setIcon(){return this;},onClick(fn){click=fn;}})};
  const open=()=>{listener(menu,file);click();assert.equal(picker.trigger,trigger);};
  open();assert.equal(picker.newWindow,false);assert.equal(writes,0);
  destination={path:file.path};
  await assert.rejects(picker.choose("lucide-star"),/变化/);
  destination=file;file.path="移动/同名.md";
  await assert.rejects(picker.choose("lucide-star"),/变化/);
  file.path="甲/同名.md";assert.equal(writes,0);
  open();const initial=state.iconSystem.customIcons;
  await picker.choose("lucide-star");
  assert.equal(initial[file.path],undefined);
  await assert.rejects(picker.choose("lucide-flag"),/变化/);
  assert.equal(state.iconSystem.customIcons[file.path],"lucide-star");
  state.mobile.openPanelsInNewWindow=true;
  open();assert.equal(picker.newWindow,true);assert.equal(picker.reset,"恢复默认");
  await picker.choose(null);assert.equal(writes,2);
  assert.deepEqual(state.iconSystem.customIcons,{"乙/同名.md":"lucide-folder"});
  console.log("✓ 文件菜单图标选择跟随偏好，移动、同路径替换和过期修改拒写，恢复默认保留同名文件（模拟设置）");
}

// Exercise both entry points, including the caller's single modal fallback.
{
  const panels = ts.createSourceFile('panel.ts', fs.readFileSync('src/ui/popout-form.ts','utf8'), ts.ScriptTarget.Latest, true);
  const reveal = panels.statements.find(n => n.name?.text === 'revealReadyPanel').getText(panels).replace(/^export /, '');
  for (const quick of [true, false]) {
    const tree = quick ? homepageAst : ast;
    const entry = quick ? 'openTaskCreateModal' : 'openAddTaskModal';
    const names = [entry, entry.replace('Modal', 'Window')];
    const methods = tree.statements.filter(ts.isClassDeclaration).flatMap(c => [...c.members])
      .filter(n => names.includes(n.name?.getText(tree))).map(n => n.getText(tree));
    const js = ts.transpileModule(`${reveal}\nclass Probe { ${methods.join('\n')} }\nreturn Probe;`,
      {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
    for (const mode of ['empty','reject','ready','focusFailed','existing','modal']) {
      const calls = [];
      const state = { projectPath:'A', projectId:'id' };
      const draft = { text:'未保存' };
      const leaf = {
        view:{ getViewType:()=>mode==='empty'?'empty':'task', containerEl:{ownerDocument:{defaultView:null}} },
        getViewState:()=>({state}),
        setViewState:async value=>{
          calls.push('set');
          assert.equal(value.state.text,draft.text);
          if (!quick) assert.deepEqual(value.state,{...state,course:false,...draft});
          if (mode==='reject') throw Error('load');
        },
        detach:()=>calls.push('detach'),
      };
      const app = {workspace:{
        getLeavesOfType:()=>mode==='existing'?[leaf]:[], getLeaf:()=>leaf,
        revealLeaf:async()=>{ calls.push('reveal'); if (mode!=='ready') throw Error('focus'); },
      }};
      const triggers = new WeakMap();
      const deps = {
        console:{warn(){}}, activeWindow:null, activeDocument:{activeElement:{}},
        VIEW_TYPE_PROJECT_TASK_CREATE:'task', VIEW_TYPE_HOMEPAGE_TASK_CREATE:'task',
        QUICK_TASK_SIZE:{}, PROJECT_TASK_SIZE:{}, projectTaskKey:()=>1,
        quickTaskOpening:new Set(), quickTaskSaving:new Set(), openingProjectTasks:new Set(), projectTaskSaving:new Set(),
        quickTaskTriggers:triggers, projectTaskTriggers:triggers, quickTaskDrafts:new Map([[app,draft]]), projectTaskDrafts:new Map([[1,draft]]),
        panelUsesWindow:()=>mode!=='modal', capturePanelAnchor:()=>null, placePanelWindow(){}, detectProjectCategoryKind:()=>'',
        AddTaskModal:class { open(_,path,id){ assert.deepEqual([path,id],['A','id']); calls.push('modal'); } },
      };
      const Probe = new Function(...Object.keys(deps),js)(...Object.values(deps));
      const view = Object.assign(new Probe(),{app,allProjects:[state],projPath:'A',data:state,
        shouldOpenPanelsInNewWindow:()=>true,projectPanels:{open:()=>calls.push('modal')}});
      const first = view[entry]({});
      if (['empty','reject','ready','focusFailed'].includes(mode)) await view[entry]({});
      await first;
      const failed = ['empty','reject'].includes(mode);
      assert.deepEqual(calls,failed?['set','detach','modal']:mode==='modal'?['modal']:mode==='existing'?['reveal']:['set','reveal'],entry+mode);
      if (failed) assert.equal(triggers.has(leaf),false);
    }
  }
  console.log('✓ 快速新建与项目任务窗空视图、加载失败、连续打开、回退和聚焦失败');
}
