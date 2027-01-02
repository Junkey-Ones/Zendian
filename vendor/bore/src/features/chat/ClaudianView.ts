import type { TFile, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { ItemView, Notice, Scope, setIcon } from 'obsidian';

import { StartupProfiler } from '@/core/performance/StartupProfiler';
import { getHiddenCommandSet } from '@/core/providers/commands/hiddenCommands';
import { DEFAULT_CHAT_PROVIDER_ID, type ProviderId } from '@/core/providers/types';
import { VIEW_TYPE_CLAUDIAN } from '@/core/types';
import type { ChatFeatureHost, TabId } from '@/features/chat/ChatFeatureHost';
import { SessionManagerSurface, setControlAvailability } from '@/features/chat/session-manager/SessionManagerSurface';
import { SessionNavigation } from '@/features/chat/session-manager/SessionNavigation';
import type { ResolvedDraftOptions } from '@/features/chat/session-messaging/sessionOptionResolution';
import { getSessionProviderId } from '@/features/chat/sessions/sessionProvider';
import type { ChatTab } from '@/features/chat/tabs/ChatTab';
import { getSessionSettingsSnapshot } from "./sessions/sessionSettings";
import { stewardSession } from "./StewardChat";
import { mountOverview, projectPrompt, type OpenEvidence, type OverviewSource } from "./Overview";
import { inheritedDraftSeed, sessionProjectId } from '@/features/chat/tabs/draftSeed';
import { TabWorkspaceLifecycle } from '@/features/chat/tabs/persistence/TabWorkspaceLifecycle';
import { TabBar } from '@/features/chat/tabs/TabBar';
import { TabCloseUndo } from '@/features/chat/tabs/TabCloseUndo';
import type { OpenConversationOptions } from '@/features/chat/tabs/TabConversationNavigation';
import {
  cancelSelectedDestinationTurn,
  handleComposerMenuKeydown,
  sendTabInputMessageFromExplicitEnterShortcut,
} from '@/features/chat/tabs/TabInputEvents';
import { TabManager } from '@/features/chat/tabs/TabManager';
import type { AssembledTabRuntime, DraftSeed, TabLayoutPolicy } from '@/features/chat/tabs/types';
import {
  cancelScheduledAnimationFrame,
  scheduleAnimationFrame,
  type ScheduledAnimationFrame,
} from '@/features/chat/utils/animationFrame';
import { ChatPresentationPlacement } from '@/features/chat/view/ChatPresentationPlacement';
import { DualPaneLayout } from '@/features/chat/view/DualPaneLayout';
import type { ZenModeSlots, ZenModeSource, ZenPresentationPort } from '@/features/chat/zen/types';
import { ZenComposerLayout } from '@/features/chat/zen/ZenComposerLayout';
import { t } from '@/i18n/i18n';
import { VaultMentionDataProvider } from '@/shared/mention/VaultMentionDataProvider';

type LoadableView = {
  containerEl?: HTMLElement;
  load: () => Promise<void> | void;
};

export class ClaudianView extends ItemView implements ZenModeSource {
  private plugin: ChatFeatureHost;

  // Tab management
  private tabManager: TabManager | null = null;
  // The navigation controls mount before persistence finishes preparing the tab manager.
  private nav: {
    tabBar: TabBar;
    tabBarContainerEl: HTMLElement;
    newTabButtonEl: HTMLButtonElement;
    tabCloseUndo: TabCloseUndo;
    pendingUpdate?: ScheduledAnimationFrame;
  } | null = null;
  private readonly mentionDataProvider: VaultMentionDataProvider;
  private releaseMentionCacheEvents: (() => void) | null = null;

  // Zen mode source; placement stays with this view's presentation owner.
  private zenPresentationListeners = new Set<() => void>();
  private zenSourceRegistration: (() => void) | null = null;

  private readonly tabWorkspace: TabWorkspaceLifecycle;
  private readonly sessionNavigation: SessionNavigation;
  private readonly sessions: SessionManagerSurface;
  private readonly layout: DualPaneLayout;
  private readonly presentation: ChatPresentationPlacement;

  private get tabBar(): TabBar | null {
    return this.nav?.tabBar ?? null;
  }

  constructor(leaf: WorkspaceLeaf, plugin: ChatFeatureHost, private readonly showPatrol?:(target?:HTMLElement)=>void, private readonly overview?:OverviewSource, private readonly patrolLog?:()=>string, private readonly patrol?:import('@/app/projects/StewardPatrol').StewardPatrol) {
    super(leaf);
    this.plugin = plugin;
    this.mentionDataProvider = new VaultMentionDataProvider(plugin.app);
    this.tabWorkspace = this.createTabWorkspace();
    this.sessionNavigation = new SessionNavigation({
      plugin,
      view: this,
      getTabManager: () => this.tabManager,
    });
    this.sessions = new SessionManagerSurface({
      plugin,
      navigation: {
        getConversationStatus: id => this.sessionNavigation.getConversationStatus(id),
        // Zen offers the history menu in either layout.
        openConversation: (id, options) => {
          const tab=this.tabManager?.getActiveTab();
          const preserve=tab&&(tab.conversationId||!tab.controllers.drafts.isEmpty||tab.session.runtime.isWorking
            ||tab.state.messages.length||sessionProjectId(tab.session.runtime));
          return this.openSession(id,options??(preserve?{preferNewTab:true}:undefined));
        },
        openSessionConversation: async (id) => {
          await this.tabManager?.viewerSlot.show(id);
        },
        startLinkedContentConversation: async (contentPath) => {
          if (!this.tabManager) throw new Error('Chat tabs are unavailable');
          await this.tabManager.viewerSlot.startDraft({ linkedContentPath: contentPath });
        },
        startProjectConversation: async (projectId) => {
          const tabManager = this.tabManager;
          if (!tabManager) throw new Error('Chat tabs are unavailable');
          if (this.layout.isWide) {
            await tabManager.viewerSlot.startDraft({ projectId });
            return;
          }
          await this.requestNewConversation(projectId);
        },
        contentExists: contentPath => this.sessionNavigation.contentExists(contentPath),
      },
      getActiveTab: () => this.getActiveTab(),
      isWide: () => this.layout.isWide,
      canCreateTab: () => this.tabManager?.canCreateTab() ?? null,
      requestNew: () => this.requestDualNew(),
      notifyOtherViews: () => this.notifyOtherViews(),
    });
    this.layout = new DualPaneLayout({
      getSettings: () => this.plugin.settings,
      onWideChanged: () => {
        this.nav?.tabCloseUndo.hide();
        this.presentation.updateChip();
        this.updateTabBarVisibility();
      },
      onEnterWide: () => {
        this.sessions.closeHistoryMenu();
        // Restore enters wide itself; afterwards entering wide unloads the narrow tabs.
        if (!this.tabWorkspace.isReady) return;
        void this.tabManager?.viewerSlot.enter()
          .catch(() => new Notice(t('chat.tabNavigation.showWideFailed')));
      },
      renderSidebar: () => this.sessions.renderSidebar(),
      onLeaveWideRequested: () => this.sessions.leaveWide(),
      releaseViewerSlot: () => this.tabManager?.viewerSlot.release(),
    });
    this.presentation = new ChatPresentationPlacement({
      getActiveTab: () => this.getActiveTab(),
      isWide: () => this.layout.isWide,
      getTabCount: () => this.tabManager?.getTabCount() ?? null,
    });

    // Hover Editor compatibility: Define load as an instance method that can't be
    // overwritten by prototype patching. Hover Editor patches ClaudianView.prototype.load
    // after our class is defined, but instance methods take precedence over prototype methods.
    const prototype = Object.getPrototypeOf(this) as LoadableView;
    const originalLoad = prototype.load.bind(this);
    Object.defineProperty(this, 'load', {
      value: async () => {
        // Ensure containerEl exists before any patched load code tries to use it
        if (!this.containerEl) {
          (this as LoadableView).containerEl = createDiv({ cls: 'view-content' });
        }
        // Wrap in try-catch to prevent Hover Editor errors from breaking our view
        try {
          return await originalLoad();
        } catch {
          // Hover Editor may throw if its DOM setup fails - continue anyway
        }
      },
      writable: false,
      configurable: false,
    });
  }

  getViewType(): string {
    return VIEW_TYPE_CLAUDIAN;
  }

  getDisplayText(): string {
    return '般若 Bore';
  }

  getIcon(): string {
    return 'bot';
  }

  getState(): Record<string, unknown> {
    return this.tabWorkspace.getState();
  }

  async setState(state: unknown, _result: ViewStateResult): Promise<void> {
    await this.tabWorkspace.setState(state);
  }

  private createTabWorkspace(): TabWorkspaceLifecycle {
    return new TabWorkspaceLifecycle({
      getPlugin: () => this.plugin,
      hasOtherChatLeaf: () => this.app.workspace.getLeavesOfType(VIEW_TYPE_CLAUDIAN).some(leaf => leaf !== this.leaf),
      getTabManager: () => this.tabManager,
      getTabBar: () => this.tabBar,
      onInitialized: () => {
        this.syncProviderBrandColor();
        this.presentation.update();
        this.updateTabBar();
        this.notifyConversationNavigationChanged();
        this.layout.startObserving();
        this.notifyZenPresentationChanged();
      },
    });
  }

  /** Refreshes model-dependent UI across all tabs (used after settings/env changes). */
  refreshModelSelector(changedProviderId?: ProviderId): void {
    this.tabManager?.reconcileProviderAvailability();
    for (const tab of this.tabManager?.getAllTabs() ?? []) {
      const providerId = getSessionProviderId(tab, this.plugin);
      if (
        changedProviderId
        && tab.conversationId !== null
        && providerId !== changedProviderId
      ) {
        continue;
      }
      tab.refreshProviderControls();
    }
  }

  invalidateProviderCommandCaches(providerIds?: ProviderId[]): void {
    this.tabManager?.invalidateProviderCommandCaches(providerIds);
  }

  invalidateProviderResources(providerIds: ProviderId[], generation: number): void {
    this.tabManager?.invalidateProviderResources(providerIds, generation);
  }

  /** Updates hidden commands on all tabs after settings changes. */
  updateHiddenCommands(): void {
    const hiddenCommands = getHiddenCommandSet(this.plugin.settings);
    for (const tab of this.tabManager?.getAllTabs() ?? []) {
      tab.composer.setHiddenCommands(hiddenCommands);
    }
  }

  refreshSendKeyHints(): void {
    for (const tab of this.tabManager?.getAllTabs() ?? []) {
      tab.controllers.inputController.queue.updateIndicator();
    }
  }

  async onOpen() {
    const span = StartupProfiler.start('view-open');
    try {
      await this.onOpenImpl();
    } finally {
      StartupProfiler.finish(span);
    }
  }

  private async onOpenImpl() {
    const opening = this.tabWorkspace.beginOpen();
    const lifecycleRevision = opening.revision;

    // Guard: Hover Editor and similar plugins may call onOpen before DOM is ready.
    // containerEl must exist before we can access contentEl or create elements.
    if (!this.containerEl) {
      return;
    }

    // Use contentEl (standard Obsidian API) as primary target.
    // Hover Editor and other plugins may modify the DOM structure,
    // so we need fallbacks to handle non-standard scenarios.
    let container: HTMLElement | null =
      this.contentEl ?? (this.containerEl.children[1] as HTMLElement | null);

    if (!container) {
      // Last resort: create our own container inside containerEl
      container = this.containerEl.createDiv();
    }

    container.empty();
    container.addClass('claudian-container');

    const { tabContentEl } = this.buildViewLayout(container);
    this.attachNavRowContentToInputFooter(this.buildNavRowContent());

    const tabStatePersistence = await this.tabWorkspace.preparePersistence(opening);
    if (!tabStatePersistence) return;

    const isTabWorkspaceInitialized = (): boolean => this.tabWorkspace.isInitialized(lifecycleRevision);
    const persist = (): void => this.tabWorkspace.persist(tabManager, tabStatePersistence);
    const refreshActiveTabPresentationIfInitialized = (): void => {
      if (!isTabWorkspaceInitialized()) return;
      this.updateTabBar();
      this.notifyConversationNavigationChanged();
      this.presentation.update();
      this.syncProviderBrandColor();
    };
    const tabManager: TabManager = new TabManager(
      this.plugin,
      tabContentEl,
      this,
      {
        onTabCreated: (tab, restored) => {
          // The setting only decides how new tabs start; restored and open tabs keep their display.
          if (!restored && this.plugin.settings.showTabTitlesByDefault) this.tabBar?.expandTitles([tab.id]);
          refreshActiveTabPresentationIfInitialized();
          persist();
        },
        onActiveTabChanged: () => {
          refreshActiveTabPresentationIfInitialized();
        },
        onActiveTabCommitted: () => {
          persist();
        },
        onTabSwitched: refreshActiveTabPresentationIfInitialized,
        onTabClosed: () => {
          if (isTabWorkspaceInitialized()) {
            this.updateTabBar();
            this.notifyConversationNavigationChanged();
            this.presentation.update();
            this.notifyZenPresentationChanged();
          }
          persist();
        },
        onTabStreamingChanged: () => {
          if (isTabWorkspaceInitialized()) {
            this.updateTabBar();
            this.notifyConversationNavigationChanged();
          }
        },
        onTabRewindingChanged: () => {
          if (isTabWorkspaceInitialized()) this.updateTabBar();
        },
        onTabLabelChanged: () => {
          if (isTabWorkspaceInitialized()) this.updateTabBar();
          persist();
        },
        onTabOrderChanged: () => {
          if (isTabWorkspaceInitialized()) {
            this.updateTabBar();
            this.notifyConversationNavigationChanged();
          }
          persist();
        },
        onTabWorkChanged: () => {
          if (isTabWorkspaceInitialized()) {
            this.updateTabBar();
            this.notifyConversationNavigationChanged();
          }
        },
        onTabAttentionChanged: () => {
          if (isTabWorkspaceInitialized()) {
            this.updateTabBar();
            this.notifyConversationNavigationChanged();
          }
        },
        onTabConversationChanged: () => {
          if (
            this.tabManager === tabManager
            && this.tabWorkspace.isCurrent(lifecycleRevision)
            && isTabWorkspaceInitialized()
          ) {
            this.updateTabBar();
            this.notifyConversationNavigationChanged();
            this.syncProviderBrandColor();
          }
          persist();
        },
        onTabDraftChanged: () => {
          persist();
        },
        onTabProviderChanged: () => {
          if (isTabWorkspaceInitialized()) {
            this.updateTabBar();
            this.syncProviderBrandColor();
          }
        },
      },
      this.mentionDataProvider,
      this.createLayoutPolicy(() => tabManager),
    );
    this.tabManager = tabManager;
    this.releaseMentionCacheEvents?.();
    this.releaseMentionCacheEvents = this.mentionDataProvider.register(this.plugin.app.vault);

    this.wireEventHandlers();
    this.startZenModeSource();
    await this.tabWorkspace.completeOpen(opening);
  }


  private async toggleSteward(){
    const manager=this.tabManager;
    if(!manager)return;
    const active=manager.getActiveTab();
    if(active?.conversationId&&this.plugin.getConversationSummary(active.conversationId)?.boreKind==='steward'){
      this.contentEl.querySelector('.claudian-chat-panel')?.dispatchEvent(new Event('bore-open-dashboard'));
      return;
    }
    const provider=this.resolveBrandProviderId()??DEFAULT_CHAT_PROVIDER_ID;
    const model=active?getSessionSettingsSnapshot(active.session.runtime,this.plugin).model:undefined;
    const id=await stewardSession(this.plugin,provider,model);
    if(this.tabManager!==manager||manager.getActiveTab()!==active)return;
    await this.openSession(id,{preferNewTab:true});
    if(manager.getActiveTab()?.conversationId===id)
      this.contentEl.querySelector('.claudian-chat-panel')?.dispatchEvent(new Event('bore-open-dashboard'));
  }
  private stopPatrolBadge?:()=>void;
  private stopOverview?:()=>void;
  async onClose() {
    this.stopPatrolBadge?.();
    this.stopOverview?.();
    const lifecycleRevision = this.tabWorkspace.beginClose();
    // Zen presentation returns synchronously before asynchronous shutdown proceeds.
    this.stopZenModeSource();
    const tabManager = this.tabManager;
    const tabBar = this.tabBar;
    const scope = this.scope;
    const tabStatePersistence = this.tabWorkspace.currentPersistence;
    tabManager?.beginShutdown();
    // Supersedes any pending compact transition before shutdown awaits.
    this.layout.dispose();
    this.sessions.dispose();
    this.nav?.tabCloseUndo.hide();
    if (this.nav?.pendingUpdate) {
      cancelScheduledAnimationFrame(this.nav.pendingUpdate);
      this.nav.pendingUpdate = undefined;
    }

    this.releaseMentionCacheEvents?.();
    this.releaseMentionCacheEvents = null;
    this.presentation.restoreAll();

    const shutdownSnapshot = this.tabWorkspace.snapshotForShutdown(
      tabManager,
      tabStatePersistence,
      tabBar,
    );
    try {
      await shutdownSnapshot;
      this.tabWorkspace.releaseClosedPersistence(lifecycleRevision, tabStatePersistence);
      if (this.tabManager === tabManager) this.tabManager = null;
      try {
        await tabManager?.destroy();
      } finally {
        if (this.tabManager === tabManager) this.tabManager = null;
        tabBar?.destroy();
        if (this.tabBar === tabBar) this.nav = null;
        if (this.scope === scope) this.scope = null;
      }
    } finally {
      this.tabWorkspace.settleShutdownSnapshot(shutdownSnapshot);
    }
  }

  prepareForPluginUnload(): Promise<void> {
    return this.tabWorkspace.prepareForPluginUnload();
  }

  // ============================================
  // UI Building
  // ============================================

  async prepareProjectDraft(projectId:string,prompt:string,valid:()=>boolean) {
    const manager=this.tabManager;
    if(!manager||!valid()||!this.plugin.projects.get(projectId))throw Error();
    const tab=await manager.createTab(null,undefined,{activate:true,seed:{projectId}});
    if(!tab) throw Error();
    try {
      if(manager!==this.tabManager || manager.getActiveTab()!==tab || !tab.controllers.drafts.isEmpty ||
          !valid() || sessionProjectId(tab.session.runtime)!==projectId) throw Error();
      tab.linkedContent.selectExplicit(null);
      if(!tab.composer.appendText(prompt)) throw Error();
    } catch(error) {
      if(manager===this.tabManager && manager.getTab(tab.id)===tab && !tab.conversationId &&
          tab.controllers.drafts.isEmpty && sessionProjectId(tab.session.runtime)===projectId) {
        await manager.closeTab(tab.id);
      }
      throw error;
    }
    tab.composer.focus();
  }

  private buildViewLayout(containerEl: HTMLElement): { tabContentEl: HTMLElement } {
    const chatPanelEl = containerEl.createDiv({ cls: 'claudian-chat-panel' });
    this.stopPatrolBadge?.();
    this.stopOverview?.();
    const openEvidence:OpenEvidence=async item=>{
      try{
        const valid=await item.validate();
        await this.prepareProjectDraft(item.projectId,projectPrompt(item),valid);
      }catch{new Notice('授权、来源或标签页状态已变化，请刷新后重试。');}
    };
    if(this.overview && this.showPatrol) this.stopOverview=mountOverview(chatPanelEl,this.overview,openEvidence,()=>{
      const tab=this.tabManager?.getActiveTab();
      if(!tab)return;
      const steward=!!tab.conversationId&&this.plugin.getConversationSummary(tab.conversationId)?.boreKind==='steward';
      return {id:sessionProjectId(tab.session.runtime),messages:tab.dom.messagesEl,steward,conversationId:tab.conversationId};
    },this.showPatrol,this.patrolLog,text=>{
      const tab=this.tabManager?.getActiveTab();
      if(!tab||tab.session.runtime.isWorking)return;
      if(!tab.controllers.drafts.isEmpty){new Notice('输入区已有草稿，请先处理当前内容。');return;}
      chatPanelEl.removeClass('bore-dashboard-open');
      tab.composer.appendText(text);
      tab.composer.focus();
    },this.patrol);
    const tabContentEl = chatPanelEl.createDiv({ cls: 'claudian-tab-content-container' });
    this.presentation.mount(chatPanelEl);

    const resizerEl = containerEl.createDiv({ cls: 'claudian-session-resizer' });
    const sidebarEl = containerEl.createDiv({ cls: 'claudian-session-sidebar' });
    this.sessions.mountSidebar(sidebarEl);
    // Measure before restoration so restored tabs and the nav row see the final layout.
    this.layout.initialize({ containerEl, resizerEl, sidebarEl });
    return { tabContentEl };
  }

  /**
   * Builds the active tab nav row content.
   * The wrapper is moved to the active tab's nav row on tab switches.
   */
  private buildNavRowContent(): HTMLElement {
    const wrapper = this.containerEl.createDiv({ cls: 'claudian-input-nav-content' });

    const tabBarContainerEl = wrapper.createDiv({ cls: 'claudian-tab-bar-container' });
    const tabBar = new TabBar(tabBarContainerEl, {
      onTabClick: (tabId) => this.handleTabClick(tabId),
      onTabClose: (tabId) => {
        void this.handleTabClose(tabId);
      },
      onTabLabelChange: (tabId, label) => this.tabManager?.setTabLabel(tabId, label),
      onTabMove: (tabId, beforeTabId, group) => this.tabManager?.moveTab(tabId, beforeTabId, group),
      onTabGroupCreate: (tabId) => {
        const groupId = this.tabManager?.createTabGroup(tabId);
        if (groupId) this.beginTabBarRename(groupId);
      },
      onTabGroupChange: (groupId, patch) => this.tabManager?.updateTabGroup(groupId, patch),
      onTabGroupMove: (groupId, beforeTabId) => this.tabManager?.moveTabGroup(groupId, beforeTabId),
      onTabGroupRemove: (groupId) => this.tabManager?.ungroupTabs(groupId),
      onTabGroupClose: (groupId) => {
        void this.closeTabGroup(groupId);
      },
      onDisplayStateChanged: () => this.tabWorkspace.persist(),
    });

    const navActionsEl = wrapper.createDiv({ cls: 'claudian-input-nav-actions' });
    const tabCloseUndo = new TabCloseUndo(navActionsEl, {
      plugin: this.plugin,
      getTabs: () => this.getCompactTabManager(),
    });

    if (this.showPatrol) {
      const bell = navActionsEl.createEl('button', {
        cls: 'claudian-input-nav-btn',
        attr: { type: 'button', 'aria-label': '智能管家' },
      });
      setIcon(bell, 'bell');
      const badge=()=>{
        const unread=this.patrol?.messages().some(row=>row.current&&!row.action)??false;
        bell.classList.toggle('bore-patrol-unread',unread);
        bell.title=unread?'智能管家 · 有未读巡检':'智能管家';
      };
      this.stopPatrolBadge?.();
      this.stopPatrolBadge=this.patrol?.subscribe(badge);
      badge();
      bell.addEventListener('click',async()=>{
        if(bell.disabled)return;
        bell.disabled=true;
        this.sessions.closeHistoryMenu();
        try{await this.toggleSteward();}
        catch{new Notice('无法打开管家会话，请检查可用模型和标签页上限。');}
        finally{bell.disabled=false;}
      });
    }

    const newTabButtonEl = navActionsEl.createEl('button', {
      cls: 'claudian-input-nav-btn claudian-new-conversation-btn',
      attr: { type:'button','aria-label':t('chat.tabNavigation.newConversation') },
    });
    setIcon(newTabButtonEl,'square-pen');
    newTabButtonEl.addEventListener('click',()=>void this.requestNewConversation());

    this.sessions.mountHistoryControl(navActionsEl);

    this.nav = { tabBar, tabBarContainerEl, tabCloseUndo, newTabButtonEl };
    return wrapper;
  }

  private attachNavRowContentToInputFooter(navRowContent: HTMLElement): void {
    this.tabBar?.captureScrollPosition();
    this.presentation.attachNavRow(navRowContent);
    this.tabBar?.restoreScrollPosition();
  }

  private creatingConversation=false;
  private async requestNewConversation(projectId?:string){
    const manager=this.tabManager;
    if(!manager||this.creatingConversation)return;
    this.sessions.closeHistoryMenu();
    const active=manager.getActiveTab();
    const seed=projectId?{projectId}:this.inheritedDraftSeed();
    if(active&&!active.conversationId&&!active.state.messages.length&&active.controllers.drafts.isEmpty
      &&active.session.runtime.isIdle&&!active.session.runtime.isWorking
      &&!active.session.runtime.model.conversationController.hasBranchDraft
      &&sessionProjectId(active.session.runtime)===seed.projectId){
      active.composer.focus();
      return;
    }
    this.creatingConversation=true;
    try{
      if(!manager.canCreateTab()||!await this.createNewTab(seed))new Notice('无法新建会话，请关闭空闲标签后重试。');
    }catch{new Notice(t('chat.tabNavigation.createConversationFailed'));}
    finally{this.creatingConversation=false;}
  }

  private requestDualNew(): void {
    void this.startNewConversation()
      .catch(() => new Notice(t('chat.tabNavigation.startConversationFailed')));
  }

  /** Wide: tab commands open sessions and start drafts in the viewer slot; compact: in the tab. */
  private createLayoutPolicy(getTabManager: () => TabManager): TabLayoutPolicy {
    return {
      forkTarget: () => (this.layout.isWide ? 'viewer' : 'ask'),
      openPicked: async (conversationId, sourceTab) => {
        if (!this.layout.isWide) return false;
        await getTabManager().viewerSlot.show(conversationId, { sourceTab });
        return true;
      },
      startNew: async (sourceTab, seed) => {
        if (!this.layout.isWide) return false;
        await getTabManager().viewerSlot.startDraft({ sourceTab, ...seed });
        return true;
      },
      showsPreviews: () => this.layout.isWide,
    };
  }

  /**
   * Shows a session the way the session list does: the wide viewer slot, else a compact tab. Wide navigation
   * never assembles a narrow tab, so tab options apply only to the compact layout.
   */
  async openSession(conversationId: string, options?: OpenConversationOptions): Promise<void> {
    const tabManager = this.tabManager;
    if (!tabManager) throw new Error('Chat tabs are unavailable');
    if (this.layout.isWide) await tabManager.viewerSlot.show(conversationId);
    else await tabManager.openConversation(conversationId, options);
  }

  async openDraft(options: ResolvedDraftOptions): Promise<void> {
    await this.tabWorkspace.whenReady();
    if (!this.tabManager) throw new Error('Chat tabs are unavailable');
    await this.tabManager.openDraft(options);
  }

  /** New from the view (sidebar New, compact New tab) stays in the shown session's project. */
  async startNewConversation(): Promise<void> {
    if (this.layout.isWide) {
      await this.tabManager?.viewerSlot.startDraft(this.inheritedDraftSeed());
      return;
    }
    await this.createNewTab();
  }

  private inheritedDraftSeed(): DraftSeed {
    return inheritedDraftSeed(this.plugin.projects, this.tabManager?.getActiveTab());
  }

  getCompactTabManager(): TabManager | null {
    return this.layout.isWide ? null : this.tabManager;
  }

  /** The compact tab bar shows once the view holds two tabs, restored tabs included. */
  isTabBarVisible(): boolean {
    return !this.layout.isWide && (this.tabManager?.getTabCount() ?? 0) >= 2;
  }

  refreshDualPaneLayout(): void {
    if (!this.layout.containerEl) return;
    this.presentation.updateChip();
    this.layout.refresh();
  }

  // ============================================
  // Tab Management
  // ============================================

  private handleTabClick(tabId: TabId): void {
    const switched = this.tabManager?.switchToTab(tabId);
    if (switched) {
      void switched.catch(() => new Notice(t('chat.tabNavigation.switchFailed')));
    }
  }

  /** Closes the active compact tab the way the tab bar does, offering Undo. */
  closeActiveTab(): void {
    const activeTabId = this.getCompactTabManager()?.getActiveTabId();
    if (activeTabId) void this.handleTabClose(activeTabId);
  }

  canReopenClosedTab(): boolean {
    return this.nav?.tabCloseUndo.canReopen() ?? false;
  }

  reopenClosedTab(): void {
    this.nav?.tabCloseUndo.reopenLatest();
  }

  /** User-initiated close; programmatic closes (archive, previews) never offer Undo. */
  private async handleTabClose(tabId: TabId): Promise<void> {
    try {
      await this.nav?.tabCloseUndo.close(tabId);
      this.updateTabBarVisibility();
    } catch {
      new Notice(t('chat.tabNavigation.closeFailed'));
    }
  }

  /** Closes a group's tabs one at a time, the current one last so its neighbours are not activated on the way. */
  private async closeTabGroup(groupId: string): Promise<void> {
    const members = this.tabManager?.getTabBarItems().filter(item => item.group?.id === groupId) ?? [];
    for (const { id } of members.sort((a, b) => Number(a.isActive) - Number(b.isActive))) await this.handleTabClose(id);
    // The last tab stays open as a blank draft, which nothing is left to group with.
    if (this.tabManager?.getTabBarItems().every(item => !item.canClose)) this.tabManager.ungroupTabs(groupId);
  }

  /** Renames a tab or group whose control may only now be entering the bar. */
  private visibleTabItems(){
    const manager=this.tabManager!;
    const hidden=new Set(manager.getTabIdentities().filter(tab=>tab.conversationId&&
      this.plugin.getConversationSummary(tab.conversationId)?.boreKind==='steward').map(tab=>tab.id));
    return manager.getTabBarItems().filter(item=>!hidden.has(item.id));
  }

  private beginTabBarRename(key: string): boolean {
    if (!this.tabManager || !this.tabBar) return false;
    this.tabBar.update(this.visibleTabItems());
    return this.tabBar.beginRename(key);
  }

  async createNewTab(seed=this.inheritedDraftSeed()): Promise<AssembledTabRuntime | null> {
    const tab = await this.tabManager?.createTab(null, undefined, { seed });
    if (!tab) return null;
    this.updateTabBarVisibility();
    tab.composer.focus();
    return tab;
  }

  private updateTabBar(): void {
    const { nav } = this;
    if (!this.tabManager || !nav) return;
    if (nav.pendingUpdate) cancelScheduledAnimationFrame(nav.pendingUpdate);
    nav.pendingUpdate = scheduleAnimationFrame(() => {
      nav.pendingUpdate = undefined;
      if (!this.tabManager) return;
      nav.tabBar.update(this.visibleTabItems());
      this.updateTabBarVisibility();
    }, this.containerEl.ownerDocument.defaultView ?? null);
  }

  private updateTabBarVisibility(): void {
    if (!this.nav || !this.tabManager) return;

    this.nav.tabBarContainerEl.toggleClass('claudian-hidden', !this.isTabBarVisible());
    this.presentation.updateChip();
    this.updateNewTabButtonVisibility();
  }

  private updateNewTabButtonVisibility(): void {
    if (!this.tabManager) return;

    setControlAvailability(this.nav?.newTabButtonEl ?? null, this.tabManager.canCreateTab());
    this.sessions.refreshNewAvailability();
  }

  /** Sets `data-provider` on the root container so CSS brand color follows the active provider. */
  private syncProviderBrandColor(): void {
    const { containerEl } = this.layout;
    if (!containerEl) return;
    const providerId = this.resolveBrandProviderId();
    if (providerId) containerEl.dataset.provider = providerId;
    else delete containerEl.dataset.provider;
    this.notifyZenPresentationChanged();
  }

  private resolveBrandProviderId(): ProviderId | null {
    const activeTab = this.tabManager?.getActiveTab();
    return activeTab ? getSessionProviderId(activeTab, this.plugin) : DEFAULT_CHAT_PROVIDER_ID;
  }

  // ============================================
  // Linked content events
  // ============================================

  private handleWorkspaceFileOpen(file: TFile | null): void {
    this.tabManager?.getActiveTab()?.linkedContent.handleActiveFileChanged(file, true);
  }

  private handleLinkedContentMetadataChanged(file: TFile | null): void {
    this.tabManager?.getActiveTab()?.linkedContent.handleActiveFileMetadataChanged(file);
  }

  // ============================================
  // Event Wiring
  // ============================================

  private wireEventHandlers(): void {
    // View scopes are the Obsidian-owned boundary for main-area tab hotkeys.
    // Returning false consumes Escape before Obsidian uses it for pane navigation.
    this.scope = new Scope(this.app.scope);
    this.scope.register([], 'Escape', (e: KeyboardEvent) => {
      const activeTab = this.tabManager?.getActiveTab();
      // Composition owns Escape; consuming it keeps Obsidian from refocusing the note.
      if (e.isComposing || this.sessions.isComposing || activeTab?.dom.inputEl.isComposing?.()) return false;
      // The view keymap consumes Escape before Chromium can dismiss a native popover.
      const expanded = activeTab?.dom.messagesEl.querySelector<HTMLElement>('.claudian-widget[popover]')
        ?? activeTab?.dom.inputComposerEl.querySelector<HTMLElement>('.claudian-widget[popover]');
      if (expanded) {
        expanded.hidePopover();
        return false;
      }
      if (this.sessions.handleEscape()) return false;
      if (this.tabBar?.handleEscape()) return false;
      if (activeTab?.ui.navigationSidebar.handleEscape()) return false;
      // An open agent view or a focused task list backs out before Escape can cancel the turn.
      if (activeTab?.controllers.backgroundTasks.handleEscape()) return false;
      // Menus also consume Escape in the capture phase; this covers a keymap that sees it first.
      if (activeTab?.composer.closeOpenMenu('escape')) return false;
      if (activeTab?.ui.contextTray.closePreview()) return false;
      if (!e.defaultPrevented && activeTab) {
        if (!handleComposerMenuKeydown(activeTab, e)) cancelSelectedDestinationTurn(activeTab);
      }
      return false;
    });
    // Obsidian binds Mod+Enter by default; Mod+Shift+Enter has no default hotkey and reaches the composer.
    this.scope.register(['Mod'], 'Enter', (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const activeTab = this.tabManager?.getActiveTab();
      if (!activeTab) return;
      if (sendTabInputMessageFromExplicitEnterShortcut(activeTab, this.plugin.settings, e, { requireInputFocus: true })) {
        return false;
      }
    });

    // File open event
    this.registerEvent(
      this.plugin.app.workspace.on('file-open', (file) => {
        this.handleWorkspaceFileOpen(file);
      })
    );
    this.registerEvent(
      this.plugin.app.metadataCache.on('changed', (file) => {
        this.handleLinkedContentMetadataChanged(file);
      })
    );
    this.registerEvent(
      this.plugin.app.metadataCache.on('resolve', (file) => {
        this.handleLinkedContentMetadataChanged(file);
      })
    );
    this.registerEvent(
      this.plugin.app.metadataCache.on('resolved', () => {
        this.handleLinkedContentMetadataChanged(null);
      })
    );
  }

  // ============================================
  // Public API
  // ============================================

  /** Gets the currently active tab. */
  getActiveTab(): ChatTab | null {
    return this.tabManager?.getActiveTab() ?? null;
  }

  /** Focuses the active tab's composer. */
  focusActiveInput(): void {
    this.tabManager?.getActiveTab()?.composer.focus();
  }

  renameActiveTab(): boolean {
    const activeTabId = this.tabManager?.getActiveTabId();
    if (!activeTabId || !this.isTabBarVisible()) return false;
    this.tabManager?.unfoldTab(activeTabId);
    return this.beginTabBarRename(activeTabId);
  }

  /** Appends text to the active composer without sending it. */
  appendToActiveInput(text: string): boolean {
    const activeTab = this.tabManager?.getActiveTab();
    if (!activeTab || !text) return false;
    return activeTab.composer.appendText(text);
  }

  notifyConversationListChanged(): void {
    for (const tab of this.tabManager?.getAllTabs() ?? []) {
      tab.composer.invalidateSessionMentions();
      tab.composer.refreshProject();
      tab.controllers.backgroundTasks.refresh();
    }
    // A held draft session may have created its conversation while its blank tab was unloaded.
    this.tabManager?.reconcileUnloadedSessions();
    this.sessions.invalidate();
    // Unloaded tabs read their running and attention state from session status changes.
    this.updateTabBar();
  }

  notifySessionStatusChanged(): void {
    // Background-task pills show the sessions linked to their own.
    for (const tab of this.tabManager?.getAllTabs() ?? []) tab.controllers.backgroundTasks.refresh();
    this.sessions.refreshStatus();
    // Unloaded tabs read their running and attention state from session status changes.
    this.updateTabBar();
  }

  /** Tab membership, activity, or attention changed: session status, not the sessions listed. */
  private notifyConversationNavigationChanged(): void {
    this.sessions.refreshStatus();
    for (const view of this.plugin.getAllViews()) {
      if (view !== this) view.notifySessionStatusChanged();
    }
  }

  private notifyOtherViews(): void {
    for (const view of this.plugin.getAllViews()) {
      if (view !== this) view.notifyConversationListChanged();
    }
  }

  // ============================================
  // Zen mode source
  // ============================================

  getZenPresentation(): ZenPresentationPort | null {
    if (!this.tabWorkspace.isReady) return null;
    return this.tabManager?.getActiveTab()?.zenPresentation ?? null;
  }

  getZenProviderId(): ProviderId | null {
    return this.resolveBrandProviderId();
  }

  onZenPresentationChanged(listener: () => void): () => void {
    this.zenPresentationListeners.add(listener);
    return () => {
      this.zenPresentationListeners.delete(listener);
    };
  }

  /** A view zen presents is already shown; revealing its leaf would expand the sidebar and end zen. */
  async reveal(): Promise<void> {
    if (this.presentation.isZenAttached) return;
    await this.app.workspace.revealLeaf(this.leaf);
  }

  attachZenPresentation(slots: ZenModeSlots): () => void {
    const releasePresentation = this.presentation.attachZen(slots);
    const releaseHistoryControl = this.sessions.lendHistoryControl(slots.sessionsEl);
    const layout = new ZenComposerLayout(slots, {
      hasInputRow: () => this.getZenPresentation()?.hasInputRow ?? false,
      closeHistoryMenu: () => this.sessions.closeHistoryMenu(),
    });
    return () => {
      layout.destroy();
      releaseHistoryControl();
      releasePresentation();
    };
  }

  /** Zen has no tab bar, so New takes the shown tab's place instead of opening one out of reach. */
  startZenConversation(): void {
    void (async () => {
      if (this.layout.isWide) await this.startNewConversation();
      else await this.tabManager?.createNewConversation();
      this.sessions.invalidate();
      this.focusActiveInput();
    })().catch(() => new Notice(t('chat.tabNavigation.createConversationFailed')));
  }

  private notifyZenPresentationChanged(): void {
    for (const listener of [...this.zenPresentationListeners]) listener();
  }

  private startZenModeSource(): void {
    if (this.zenSourceRegistration) return;
    this.zenSourceRegistration = this.plugin.registerZenModeSource(this);
  }

  private stopZenModeSource(): void {
    const unregister = this.zenSourceRegistration;
    this.zenSourceRegistration = null;
    unregister?.();
  }

  /** Gets the tab manager. */
  getTabManager(): TabManager | null {
    return this.tabManager;
  }

  /**
   * Gets shared view controls that should preserve active tab selection context. The history control
   * counts on its own, since zen lends it away from the navigation row.
   */
  getSharedSelectionFocusScopeEls(): HTMLElement[] {
    const historyControlEl = this.sessions.historyControlEl;
    return [...this.presentation.getSharedFocusScopeEls(), ...(historyControlEl ? [historyControlEl] : [])];
  }
}
