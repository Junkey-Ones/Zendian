import {createMemorySearch,patrolDecision} from "./services/memory-search";
import {findProjectHomeFile,isDirectVaultFile} from "./homepage/services/ProjectHomeFileResolver";
import {clearAnalysis} from "./services/analysis-budget";
import { watchBriefs, planningContext } from "./services/assistant-brief";
import { ReadingPositionService } from "./services/ReadingPositionService";
/**
 * ZENdian Plugin — 极简入口
 *
 * 只负责：
 * 1. 初始化核心服务（SettingsManager, EventBus, ModuleManager）
 * 2. 注册功能模块
 * 3. 注册设置面板
 */

import { Notice, Platform, Plugin, TFile } from "obsidian";
import { projectIdentityTags, supplementProjectTags } from "./homepage/services/project-tag-service";
import { installPanelPlacementTracking } from "./ui/panel-placement";
import { EventBus, Events } from "./core/event-bus";
import { SettingsManager } from "./core/settings-manager";
import { ModuleManager } from "./core/module-manager";

// 新数据服务
import { ActivityLogService } from "./services/ActivityLogService";
import { ProjectMetadataService } from "./services/ProjectMetadataService";
import { parseGitIgnoreList } from "./homepage/services/project-git-service";
import { confirmAction } from "./ui/confirm-modal";
import { createBoreWorkspace } from "./services/bore-workspace";
import { mountMemory } from "./ui/bore-memory";
import { createMemoryCenter, type LocalMemoryReader } from "./services/memory-center";
import { boreProjectGateway } from "./services/bore-project-gateway";
import { createZENdianAPI, type ZENdianAPIV1 } from "./services/zendian-api";
import { TaskSyncService } from "./services/TaskSyncService";
import { FocusClockController } from "./focus-clock/FocusClockController";

// 功能模块导入
import { AutoHideModule } from "./modules/auto-hide.module";
import { CardLayoutModule } from "./modules/card-layout.module";
import { CanvasModule } from "./modules/canvas.module";
import { ScrollbarModule } from "./modules/scrollbar.module";
import { OutlineModule } from "./modules/outline.module";
import { CheckboxModule } from "./modules/checkbox.module";
import { ImageModule } from "./modules/image.module";
import { BlockquoteModule } from "./modules/blockquote.module";
import { EditorEnhanceModule } from "./modules/editor-enhance.module";
import { TypographyModule } from "./modules/typography.module";
import { CodeBlockModule } from "./modules/code-block.module";
import { CalloutModule } from "./modules/callout.module";
import { ListTableModule } from "./modules/list-table.module";
import { LinkModule } from "./modules/link.module";
import { EmbedModule } from "./modules/embed.module";
import { MobileModule } from "./modules/mobile.module";
import { UIDetailModule } from "./modules/ui-detail.module";
import { FileTreeModule } from "./modules/file-tree.module";
import { HeadingsModule } from "./modules/headings.module";
import { FolderCardsModule } from "./modules/rainbow-folder.module";
import { NewTabModule } from "./modules/new-tab.module";
import { IconSystemModule } from "./modules/icon-system.module";
import { BannerModule } from "./modules/banner.module";
import { GraphModule } from "./modules/graph.module";

// Homepage
import {
  HomepageTaskCreatePopoutView,
  HomepageView,
  ProjectCreatePopoutView,
  VIEW_TYPE_HOMEPAGE,
  VIEW_TYPE_HOMEPAGE_TASK_CREATE,
  VIEW_TYPE_PROJECT_CREATE,
} from "./homepage/HomepageView";
import {
  ProjectConsoleView,
  ProjectTaskCreatePopoutView,
  VIEW_TYPE_PROJECT_CONSOLE,
  VIEW_TYPE_PROJECT_TASK_CREATE,
} from "./homepage/ProjectConsoleView";
import { destroyServiceManager, getServiceManager } from "./homepage/services";
import { ProjectReconciler } from "./homepage/services/ProjectReconciler";
import { closeProjectTools } from "./homepage/ProjectTools";
import { ProjectMaintenanceModal } from "./homepage/ProjectMaintenanceModal";
import { RegisterProjectModal } from "./homepage/RegisterProjectModal";
import { ProjectImportModal } from "./homepage/ProjectImportModal";
import { TaskFileLinkService } from "./homepage/services/TaskFileLinkService";

// UI
import { borePanels } from "./ui/bore-panels";
import { ZENdianSettingTab } from "./ui/settings-tab";
import { PopoutFormView, VIEW_TYPE_ZENDIAN_FORM_POPOUT } from "./ui/popout-form";

interface BoreRuntime extends Plugin {
  ready:Promise<void>;
  openBorePanel: ReturnType<typeof borePanels>["open"];
  openProjectQuestion(id:string,version:number,valid:()=>boolean):Promise<void>;
  refreshProjects():Promise<void>;
  watchesDecision(path:string):boolean;
  homeAdvice(items:Awaited<ReturnType<BoreRuntime["projectGateway"]["overview"]>>["actions"]):{at:number;index:number;text:string}|undefined;
  homeOrder(items:Awaited<ReturnType<BoreRuntime["projectGateway"]["overview"]>>["actions"]):number|undefined;
  invalidatePatrol(revoke?:boolean):void;
  projectGateway: ReturnType<typeof boreProjectGateway>;
  memoryPanel?:(container:HTMLElement)=>()=>void;
  renderBoreSettings(el: HTMLElement): () => void;
}
declare function loadBoreDesktop(): {Runtime:new(app:Plugin["app"],manifest:Plugin["manifest"])=>BoreRuntime; css:string};

export default class ZENdianPlugin extends Plugin {
  bore?: BoreRuntime;
  boreStyles?:string;
  private events!: EventBus;
  private settingsManager!: SettingsManager;
  private moduleManager!: ModuleManager;

  // 新数据服务
  public activityLogService!: ActivityLogService;
  public projectMetadataService!: ProjectMetadataService;
  public taskSyncService!: TaskSyncService;
  public api?: ZENdianAPIV1;
  private focusClock?: FocusClockController;
  private unloading = false;
  private lastProjectReconcileNoticeAt = 0;

  private refreshBriefViews(path: string): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_PROJECT_CONSOLE)) {
      if (leaf.view instanceof ProjectConsoleView) leaf.view.refreshBrief(path);
    }
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_HOMEPAGE)) {
      if (leaf.view instanceof HomepageView) leaf.view.refreshBrief();
    }
  }

  async onload() {
    this.register(installPanelPlacementTracking(this.app));
    this.unloading = false;
    // 1. 初始化核心服务
    this.events = new EventBus();
    this.settingsManager = new SettingsManager(this, this.events);
    await this.settingsManager.init();

    this.moduleManager = new ModuleManager(
      this.events,
      () => this.settingsManager.getSettings(),
      this.registerEditorExtension.bind(this),
      this.app,
      this.settingsManager
    );

    // 1.1 初始化数据服务
    this.activityLogService = new ActivityLogService(this.app, this.events);
    this.projectMetadataService = new ProjectMetadataService(this.app);
    this.taskSyncService = new TaskSyncService(this.app, this.activityLogService);
    const autonomousRecords=new WeakSet<object>();
    let readMemory!:LocalMemoryReader;
    let search:ReturnType<typeof createMemorySearch>|undefined;
    const session: ZENdianAPIV1 = createZENdianAPI({
      globalMemoryGranted:()=>!!search?.sharing.state("mcp"),
      searchExternalMemory:async q=>search?search.external(q):{ok:false,error:"记忆检索尚未就绪"},
      bindLocalMemory:read=>{readMemory=read;},
      autonomousRecords,
      report: async (path, report) => {
        const { statistics, projectData, snapshots } = getServiceManager(this.app, this.taskSyncService);
        switch (report) {
          case "planning": {
            const data = await projectData.getProjectConsoleData(path);
            if (!data) throw Error("项目数据不可用");
            return planningContext(data);
          }
          case "overview": return statistics.getProjectOverviewStatistics(path);
          case "health": return projectData.getProjectHealth(path);
          case "week": return statistics.getWeeklyReport(path);
          case "month": return statistics.getMonthlyReport(path);
          case "deliverables": return projectData.getDeliverables(path);
          case "checkpoints": return (await snapshots.getCheckpoints(path)).map(({ id, name, createdAt, versions }) =>
            ({ id, name, createdAt, fileCount: Object.keys(versions).length }));
          default: throw Error("未知项目报告");
        }
      },
      isActive: () => this.api === session && !this.unloading,
      onBrief: path => this.refreshBriefViews(path),
      confirmTaskWrite: (title, message, signal) => confirmAction(this.app, { signal, title: "外部请求 · " + title, message, timeoutMs: 60000, confirmText: title }),
      app: this.app,
      getAiSettings: () => this.settingsManager.getSettings().aiBridge,
      getCurrentProjectPath: () => {
        const active = this.app.workspace.getActiveViewOfType(ProjectConsoleView);
        return active?.activeProjectPath ?? null;
      },
      taskSyncService: this.taskSyncService,
    });
    if (!Platform.isMobile) this.api = session;
    await this.activityLogService.load();
    // Start the shared project services during plugin startup, not only when
    // a project console happens to be opened.  Offline edits made while
    // Obsidian was closed must be reconciled into snapshots even if the first
    // page the user visits is the main homepage or settings.
    await getServiceManager(this.app, this.taskSyncService).initialize();
    const sharedServices = getServiceManager(this.app, this.taskSyncService);
    sharedServices.setGitOptionsProvider(() => {
      const hp = this.settingsManager.getSettings().homepage;
      return {
        enabled: hp.gitEnabled !== false,
        autoStage: hp.gitAutoStage !== false,
        autoStageDelaySeconds: hp.gitAutoStageDelaySeconds || 2,
        defaultIgnore: parseGitIgnoreList(hp.gitDefaultIgnore),
      };
    });
    // 桌面端由单轨本地 Git 检查点接管版本历史，关闭后台私有快照重复写入（保留读取与迁移包兼容）
    if (Platform.isDesktopApp) {
      sharedServices.setSnapshotCaptureEnabled(false);
    }

    const reconciler = new ProjectReconciler(this.app, (oldPath, newPath) => {
      return getServiceManager(this.app, this.taskSyncService).rebaseProjectPath(oldPath, newPath);
    }, () => !this.unloading, (projectPath) => {
      getServiceManager(this.app, this.taskSyncService).untrackProjectSnapshots(projectPath);
    });
    const reconcile = (deepScan = false) => {
      if (this.unloading) return;
      void reconciler.reconcile(deepScan).catch(error => {
        console.error("[ZENdian] 项目位置核对失败", error);
        const now = Date.now();
        // Background scans run on a timer and on every vault mutation. Keep a
        // conflict or external-write warning visible without spamming notices.
        if (now - this.lastProjectReconcileNoticeAt < 15000 || this.unloading) return;
        this.lastProjectReconcileNoticeAt = now;
        new Notice(`项目位置核对已暂停：${String(error)}。原数据未覆盖，请处理同步冲突后手动重新扫描。`, 12000);
      });
    };
    this.addCommand({
      id: "check-project-identities",
      name: "项目检查与关联",
      callback: () => new ProjectMaintenanceModal(this.app, () => reconciler.reconcile(true)).open(this.settingsManager.getSettings().mobile.openPanelsInNewWindow ?? true),
    });
    this.addCommand({
      id: "register-project-folder",
      name: "将现有文件夹设为项目",
      callback: () => new RegisterProjectModal(this.app, () => reconciler.reconcile(true)).open(this.settingsManager.getSettings().mobile.openPanelsInNewWindow ?? true),
    });
    this.addCommand({ id: "import-project-package", name: "导入项目迁移包", callback: () => new ProjectImportModal(this.app, () => reconciler.reconcile(true)).open(this.settingsManager.getSettings().mobile.openPanelsInNewWindow ?? true) });
    this.app.workspace.onLayoutReady(() => {
      if (this.unloading) return;
      reconcile();
      this.registerInterval(window.setInterval(() => reconcile(), 30000));
      this.registerEvent(this.app.vault.on("rename", () => reconcile()));
      if (!Platform.isMobile) {
        const index=watchBriefs(this.app,path=>this.refreshBriefViews(path));
        this.register(index.dispose);
        this.register(()=>clearAnalysis(this.app));
        const track=index.change;
        this.registerEvent(this.app.metadataCache.on("changed",file=>track(file.path,file.path)));
        this.registerEvent(this.app.vault.on("create",file=>track(file.path,file.path)));
        this.registerEvent(this.app.vault.on("rename", (file,oldPath) => track(oldPath,file.path)));
        this.registerEvent(this.app.vault.on("delete", file => track(file.path)));
        this.registerEvent(this.app.vault.on("modify", file => {
          if (/\.(md|home)$/.test(file.path)) track(file.path,file.path);
        }));
      }
      const taskLinks = new TaskFileLinkService(this.app, () => !this.unloading);
      this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
        if (!this.unloading) void taskLinks.rename(oldPath, file.path).catch(error => console.error("[ZENdian] 任务文件关联更新失败", error));
      }));
      this.registerEvent(this.app.vault.on("create", () => reconcile()));
      this.registerEvent(this.app.vault.on("delete", () => reconcile()));
      // A .home edit can introduce a duplicate identity, invalidate the
      // project schema, or turn a ready project into a conflict without any
      // create/rename/delete event. Reconcile that marker change as well so a
      // stale watcher is stopped immediately.
      this.registerEvent(this.app.vault.on("modify", (file) => {
        if (file instanceof TFile && file.extension === "home") reconcile();
      }));
    });

    const focusClockStatus = this.addStatusBarItem();
    this.focusClock = new FocusClockController(
      this.app,
      focusClockStatus,
      this.settingsManager,
      this.events,
      this.activityLogService,
    );
    this.app.workspace.onLayoutReady(() => {
      if (!this.unloading) this.focusClock?.load();
    });

    // 2. 注册功能模块
    this.moduleManager.register(new AutoHideModule());
    this.moduleManager.register(new CardLayoutModule());
    this.moduleManager.register(new CanvasModule());
    this.moduleManager.register(new ScrollbarModule());
    this.moduleManager.register(new OutlineModule());
    this.moduleManager.register(new CheckboxModule());
    this.moduleManager.register(new ImageModule());
    this.moduleManager.register(new BlockquoteModule());
    this.moduleManager.register(new EditorEnhanceModule());
    this.moduleManager.register(new TypographyModule());
    this.moduleManager.register(new CodeBlockModule());
    this.moduleManager.register(new CalloutModule());
    this.moduleManager.register(new ListTableModule());
    this.moduleManager.register(new LinkModule());
    this.moduleManager.register(new EmbedModule());
    this.moduleManager.register(new MobileModule());
    this.moduleManager.register(new UIDetailModule());
    this.moduleManager.register(new FileTreeModule());
    this.moduleManager.register(new HeadingsModule());
    this.moduleManager.register(new FolderCardsModule());
    this.moduleManager.register(new NewTabModule());
    this.moduleManager.register(new IconSystemModule());
    this.moduleManager.register(new BannerModule());
    this.moduleManager.register(new GraphModule());

    // 3. 加载所有模块
    await this.moduleManager.loadAll();

    const reading = new ReadingPositionService(this.app);
    reading.attach(this);
    let homeRevision = 0;
    // 4. 注册主页 View
    this.registerView(
      VIEW_TYPE_HOMEPAGE,
      (leaf) => new HomepageView(leaf, {
        homeSource: () => {
          const child = this.bore;
          if (!child || this.unloading) return;
          return {gateway: child.projectGateway, revision: homeRevision, order: items => child.homeOrder(items), advice: items => child.homeAdvice(items)};
        },
        reading,
        settingsManager: this.settingsManager,
        events: this.events,
        activityLogService: this.activityLogService,
        taskSyncService: this.taskSyncService,
        statisticsService: getServiceManager(this.app, this.taskSyncService).statistics,
        reconcileProjects: () => reconciler.reconcile(true),
      })
    );

    // 注册项目控制台 View（.home 文件）
    this.registerView(
      VIEW_TYPE_PROJECT_CONSOLE,
      (leaf) => new ProjectConsoleView(leaf, this.taskSyncService, this.settingsManager, this.events, this.activityLogService, reading,
        async (id,path,version,current)=>{
          const child=this.bore;
          if(!child) throw Error("般若未加载");
          const valid=await child.projectGateway.prepareProjectDraft(id,path,version,
            ()=>!this.unloading && this.bore===child && current());
          await child.openProjectQuestion(id,version,valid);
        })
    );
    this.registerExtensions(["home"], VIEW_TYPE_PROJECT_CONSOLE);

    this.registerView(
      VIEW_TYPE_PROJECT_CREATE,
      (leaf) => new ProjectCreatePopoutView(leaf, this.settingsManager)
    );

    this.registerView(
      VIEW_TYPE_HOMEPAGE_TASK_CREATE,
      (leaf) => new HomepageTaskCreatePopoutView(leaf, this.settingsManager, this.taskSyncService)
    );

    this.registerView(
      VIEW_TYPE_PROJECT_TASK_CREATE,
      (leaf) => new ProjectTaskCreatePopoutView(leaf, this.taskSyncService)
    );

    this.registerView(
      VIEW_TYPE_ZENDIAN_FORM_POPOUT,
      (leaf) => new PopoutFormView(leaf)
    );

    // 监听空标签页，替换为主页
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        const settings = this.settingsManager.getSettings();
        if (!settings.homepage.enabled) return;

        const emptyLeaves = this.app.workspace.getLeavesOfType("empty");
        for (const leaf of emptyLeaves) {
          leaf.setViewState({ type: VIEW_TYPE_HOMEPAGE, active: true });
        }
      })
    );

    // 侧边栏图标：打开主页
    this.addRibbonIcon("layout-dashboard", "打开主页", () => {
      this.activateHomepage();
    });

    // 命令面板：打开主页
    this.addCommand({
      id: "open-homepage",
      name: "打开主页",
      callback: () => this.activateHomepage(),
    });

    this.addCommand({
      id: "open-focus-clock",
      name: "打开专注时钟",
      callback: () => this.focusClock?.openPanel(),
    });

    this.addCommand({
      id: "toggle-focus-clock-pause",
      name: "暂停或继续专注时钟",
      callback: () => this.focusClock?.togglePause(),
    });

    // 5. 监听主题变更
    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        const isDark = document.body.classList.contains("theme-dark");
        this.events.emit(Events.THEME_CHANGED, isDark);
      })
    );

    // 6. Vault 初始化期间会为已有文件触发 create；布局就绪后再开始记录（附带 projectId 防项目改名丢失归属）。
    this.app.workspace.onLayoutReady(() => {
      if (this.unloading) return;
      let projectRefs: Array<{ projectId: string; name: string; folderPath: string }> = [];
      let refreshingRefs = false;
      const refreshProjectRefs = async () => {
        if (refreshingRefs || this.unloading) return;
        refreshingRefs = true;
        try {
          const { ProjectRegistry } = await import("./homepage/services/ProjectRegistry");
          const discovered = await new ProjectRegistry(this.app).discover();
          projectRefs = discovered.projects
            .filter((p) => p.projectId && p.folderPath)
            .map((p) => ({ projectId: p.projectId!, name: p.name || p.folderPath, folderPath: p.folderPath }));
        } catch {
          // 忽略索引发现失败，仍照常记录路径
        } finally {
          refreshingRefs = false;
        }
      };
      const metaFor = (filePath: string): Record<string, string> | undefined => {
        const hit = projectRefs
          .filter((p) => filePath === p.folderPath || filePath.startsWith(`${p.folderPath}/`))
          .sort((a, b) => b.folderPath.length - a.folderPath.length)[0];
        return hit ? { projectId: hit.projectId, projectName: hit.name } : undefined;
      };
      void refreshProjectRefs();
      this.registerEvent(
        this.app.vault.on("create", (file) => {
          if (file instanceof TFile && file.extension === "md") {
            this.activityLogService.logActivity("note_created", file.path, metaFor(file.path));
            const path = file.path;
            if (projectRefs.some(p => path.startsWith(p.folderPath + "/"))) {
              void (async () => {
                const { ProjectRegistry } = await import("./homepage/services/ProjectRegistry");
                const { projects, errors } = await new ProjectRegistry(this.app).discover();
                const project = projects.find(p => p.state === "ready" && path.startsWith(p.folderPath + "/"));
                if (!project || project.data.archived || errors.some(p => p.startsWith(project.folderPath + "/"))) return;
                const valid = () => !this.unloading && file.path === path;
                await supplementProjectTags(this.app, file, projectIdentityTags(project.data.type, project.data.name), valid);
              })().catch(error => console.warn("[ZENdian] 新笔记标签未补齐", error));
            }
          } else if (file instanceof TFile && file.extension === "home") {
            void refreshProjectRefs();
          }
        })
      );
      this.registerEvent(
        this.app.vault.on("modify", (file) => {
          if (file instanceof TFile && file.extension === "md") {
            this.activityLogService.logActivity("note_edited", file.path, metaFor(file.path));
          }
        })
      );
      this.registerEvent(
        this.app.vault.on("rename", () => {
          void refreshProjectRefs();
        })
      );
    });

    if (Platform.isDesktopApp && !Platform.isMobile && typeof loadBoreDesktop === "function") {
      try {
        const {Runtime,css}=loadBoreDesktop();
        const style=document.head.createEl("style",{text:css});
        this.register(()=>style.remove());
        const child=new Runtime(this.app,{...this.manifest,id:"zendian-bore",name:"般若 Bore"});
        const editors = borePanels(this.app, css, () => this.settingsManager.getSettings().mobile.openPanelsInNewWindow ?? true);
        child.openBorePanel = editors.open;
        this.register(editors.dispose);
        const center=createMemoryCenter(this.app,readMemory,()=>this.api===session&&!this.unloading);
        this.register(center.dispose);
        const lookup=createMemorySearch(this.app,session,center.read);
        child.projectGateway=boreProjectGateway(session,async (id,taskId,authorized,current,milestone)=>{
          const {ProjectRegistry}=await import("./homepage/services/ProjectRegistry");
          await new ProjectRegistry(this.app).openRecommendation(id,taskId,authorized,current,milestone);
        },path=>findProjectHomeFile(this.app,path)?.stat.mtime,
          (message,signal)=>confirmAction(this.app,{title:"向当前模型提供以下内容",message,signal,timeoutMs:60000,confirmText:"仅本次提供"}),
          createBoreWorkspace({app:this.app,api:session,
            management:{defaults:()=>{
              const {projectCategories,projectSubfolders}=this.settingsManager.getSettings().homepage;
              return {projectCategories,projectSubfolders};
            },services:()=>getServiceManager(this.app,this.taskSyncService)},
            memory:lookup.bore,captureRecall:lookup.captureRecall,settings:()=>this.settingsManager.getSettings().aiBridge,
            save:s=>this.settingsManager.update("aiBridge",s),
            completed:(path,task,id)=>this.taskSyncService.logCompletion(path,task,true,id),
            confirm:(title,message,signal)=>confirmAction(this.app,{title,message,signal,timeoutMs:120000,confirmText:"确认授权或执行"})}),
          autonomousRecords);
        Object.assign(child.projectGateway.patrol,{decision:(home:string,data:import("./homepage/types").ProjectConsoleData)=>patrolDecision(this.app,home,data),direct:(path:string)=>isDirectVaultFile(this.app,path)});
        let memory:ReturnType<typeof mountMemory>|undefined;
        child.memoryPanel=container=>{
          const panel=memory=mountMemory(container,session,center.read,lookup.sharing);
          return ()=>{panel.dispose();if(memory===panel)memory=undefined;};
        };
        this.register(()=>memory?.dispose());
        this.addChild(child);
        try {
          await child.ready;
        } catch(error) {
          this.removeChild(child);
          style.remove();
          throw error;
        }
        if (this.unloading) return;
        search=lookup;
        this.bore=child;
        this.boreStyles=css;
        let refresh:number|undefined;
        const schedule=()=>{
          window.clearTimeout(refresh);
          refresh=window.setTimeout(()=>{ if(!this.unloading) void child.refreshProjects(); },150);
        };
        this.register(()=>window.clearTimeout(refresh));
        // Changing execution modes invalidates live leases, not the journal's read authorization.
        const accessSettings=()=>JSON.stringify({...this.settingsManager.getSettings().aiBridge,boreMode:undefined,stewardMode:undefined});
        let priorAccess=accessSettings();
        this.register(this.events.on(Events.SETTINGS_CHANGED,(keys:string[])=>{
          if(keys.includes("aiBridge")){
            const next=accessSettings();
            lookup.invalidate();
            memory?.invalidate();
            child.projectGateway.invalidateAccess();
            child.invalidatePatrol(next!==priorAccess);
            priorAccess=next;
            schedule();
          }
        }));
        this.registerEvent(this.app.workspace.on("active-leaf-change",()=>{
          if(this.settingsManager.getSettings().aiBridge.scope==="current-project") {lookup.invalidate();memory?.invalidate();schedule();}
        }));
        const onChange=(file:{path:string},old?:string)=>{
          memory?.invalidate(file.path);
          if(old)memory?.invalidate(old);
          if(file.path.endsWith(".home")||old?.endsWith(".home")||child.watchesDecision(file.path)||(old&&child.watchesDecision(old))) { homeRevision++; child.invalidatePatrol(); schedule(); }
        };
        this.registerEvent(this.app.vault.on("create",onChange));
        this.registerEvent(this.app.vault.on("modify",onChange));
        this.registerEvent(this.app.vault.on("delete",onChange));
        this.registerEvent(this.app.vault.on("rename",onChange));
      } catch(error) {
        console.error("[ZENdian] Bore 初始化失败",error);
        new Notice("般若初始化失败，项目管理仍可使用");
      }
    }
    // 7. 注册设置面板
    this.addSettingTab(
      new ZENdianSettingTab(this.app, this, this.settingsManager, this.moduleManager)
    );
  }

  onunload() {
    closeProjectTools();
    this.unloading = true;
    this.bore=undefined;
    this.api = undefined;
    this.focusClock?.unload();
    for (const type of [VIEW_TYPE_PROJECT_CREATE, VIEW_TYPE_HOMEPAGE_TASK_CREATE, VIEW_TYPE_PROJECT_TASK_CREATE, VIEW_TYPE_ZENDIAN_FORM_POPOUT]) {
      this.app.workspace.detachLeavesOfType(type);
    }
    // 在卸载清理期间立即启动所有待处理写入。
    void Promise.all([
      this.settingsManager?.flush(),
      this.activityLogService?.flush(),
      destroyServiceManager(this.app),
    ]).catch((error) => console.error("[ZENdian] 卸载前保存失败", error));
    this.moduleManager?.unloadAll();
    this.events?.clear();
  }

  /**
   * 激活主页视图
   * 如果已打开则聚焦，否则在主区域新建一个 tab
   */
  private activateHomepage(): void {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_HOMEPAGE);
    if (existing.length > 0) {
      workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = workspace.getLeaf(true);
    leaf.setViewState({ type: VIEW_TYPE_HOMEPAGE, active: true });
    workspace.revealLeaf(leaf);
  }

}
