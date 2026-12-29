import { hasBoreResumeTarget } from '@/core/types/BoreHistoryEntry';
import { appendBoreHistory } from './BoreHistory';
import { setBoreChatOnly } from '@/features/chat/sessions/sessionSettings';
import { confirm } from '@/shared/modals/ConfirmModal';
import { createConversationExecutionBinding } from '@/features/chat/sessions/sessionExecution';
import { ProviderSettingsCoordinator } from '@/core/providers/ProviderSettingsCoordinator';
import { conversationSelections } from '@/core/providers/ChatSettings';
import { Notice } from 'obsidian';

import { getChatSettingsSnapshot } from '@/core/providers/ChatSettings';
import { getHiddenCommandSet } from '@/core/providers/commands/hiddenCommands';
import {
  getProviderSettingsSnapshotWithModel,
  normalizeProviderModelSelection,
} from '@/core/providers/conversationModel';
import {
  getEnabledProviderForModel,
  getProviderForModel,
} from '@/core/providers/modelRouting';
import { profileSetupFromChat, resolveProfile } from '@/core/providers/ProfileResolution';
import { ProviderRegistry } from '@/core/providers/ProviderRegistry';
import type {
  ProviderChatUIConfig,
  ProviderId,
} from '@/core/providers/types';
import type { ProfileSelection } from '@/core/types/Profile';
import { ComposerContextTray } from '@/features/chat/composer/ComposerContextTray';
import { ComposerInfoRow } from '@/features/chat/composer/ComposerInfoRow';
import { ComposerPromptSuggestion } from '@/features/chat/composer/ComposerPromptSuggestion';
import { FileContextManager } from '@/features/chat/composer/FileContextManager';
import { ImageContextManager } from '@/features/chat/composer/ImageContextManager';
import { MainChatComposerDropdown } from '@/features/chat/composer/MainChatComposerDropdown';
import { installTextareaSizing } from '@/features/chat/composer/textareaSizing';
import { createInputToolbar } from '@/features/chat/composer/toolbar/InputToolbar';
import { NavigationSidebar } from '@/features/chat/navigation/NavigationSidebar';
import { ProjectChip } from '@/features/chat/projects/ProjectChip';
import { getSessionProviderId } from '@/features/chat/sessions/sessionProvider';
import { getSessionCapabilities, getSessionChatUIConfig, getSessionSelectedModel, getSessionSettingsSnapshot, type SessionSettingsSnapshot, updateSessionReasoning } from '@/features/chat/sessions/sessionSettings';
import type { SideChatController } from '@/features/chat/side-chat/SideChatController';
import type {
  PublishedTabRuntimeRef,
  TabRuntimeConstructionContext,
  TabRuntimeCore,
} from '@/features/chat/tabs/runtime/TabRuntimeConstruction';
import { TabModelSelectionCoordinator } from '@/features/chat/tabs/TabModelSelectionCoordinator';
import { syncTabProviderServices } from '@/features/chat/tabs/tabProviderLifecycle';
import { applyProviderUIGating, refreshTabProviderUI, syncComposerDropdownForProvider, updateTabPermissionMode, updateTabServiceTier } from '@/features/chat/tabs/tabProviderUI';
import type {
  ProviderCatalogInfo,
  TabUIComponents,
} from '@/features/chat/tabs/types';
import { t } from '@/i18n/i18n';
import { ProfileEditor } from '@/shared/profiles/ProfileEditor';
import { describeProfile, profileModels } from '@/shared/profiles/profileOptions';
import { getProviderPickerModelOptions } from '@/shared/toolbar/providerPickerModelOptions';

function buildContextManagers(
  options: TabRuntimeConstructionContext,
  core: TabRuntimeCore,
  contextTray: ComposerContextTray,
  infoRow: ComposerInfoRow,
  onUserModified: () => void,
  runtimeRef: PublishedTabRuntimeRef,
): Pick<
  TabUIComponents,
  'fileContextManager' | 'imageContextManager' | 'linkedContentController'
> {
  const { dom } = core;
  const { plugin } = options;
  const fileContextManager = new FileContextManager(options.mentionDataProvider, {
    profiles: plugin.profiles,
    getConversationList: () => plugin.getConversationList(),
    getCurrentConversationId: () => runtimeRef.current()?.conversationId,
  });
  options.registerCleanup('tab file context manager', () => fileContextManager.destroy());
  const linkedContentController = core.session.runtime.model.linkedContentController;
  options.registerCleanup('tab Linked content presentation', () => {
    linkedContentController.unmountWelcome();
    linkedContentController.unmountInfoRow();
  });
  linkedContentController.mountInfoRow(infoRow);
  if (dom.welcomeEl) linkedContentController.mountWelcome(dom.welcomeEl);
  const imageContextManager = new ImageContextManager(
    plugin.app.keymap,
    dom.inputContainerEl,
    dom.inputEl,
    { onUserImagesChanged: () => {
      onUserModified();
      runtimeRef.current()?.controllers.drafts.handleUserEdit();
    } },
    dom.contextRowEl,
    contextTray,
  );
  options.registerCleanup('tab image context manager', () => imageContextManager.destroy());
  return { fileContextManager, imageContextManager, linkedContentController };
}

function buildComposerDropdown(
  core: TabRuntimeCore,
  providerId: ProviderId | null,
  fileContextManager: FileContextManager,
  options: TabRuntimeConstructionContext,
  getHiddenCommands?: () => Set<string>,
  catalogInfo?: ProviderCatalogInfo,
  onVisibilityChange?: () => void,
): MainChatComposerDropdown {
  const { dom } = core;
  const dropdown = new MainChatComposerDropdown(
    dom.inputContainerEl,
    dom.inputEl,
    fileContextManager,
    {
      providerId,
      hiddenCommands: getHiddenCommands?.() ?? new Set(),
      providerConfig: catalogInfo?.config,
      providerDiscovery: catalogInfo?.discovery,
      onVisibilityChange,
    },
  );
  options.registerCleanup('tab composer dropdown', () => dropdown.destroy());
  return dropdown;
}

function buildInputToolbar(
  core: TabRuntimeCore,
  options: TabRuntimeConstructionContext,
  runtimeRef: PublishedTabRuntimeRef,
  onUserModified: () => void,
): ReturnType<typeof createInputToolbar> {
  const { dom } = core;
  const { plugin } = options;

  const inputToolbar = dom.inputWrapper.createDiv({ cls: 'claudian-input-toolbar' });

  const pickerUIConfig = (): ProviderChatUIConfig => {
    const baseConfig = getSessionChatUIConfig(core, plugin);
    return {
      ...baseConfig,
      getModelOptions: () => getProviderPickerModelOptions(id => ProviderSettingsCoordinator.getProviderSettingsSnapshot(plugin.settings, id), true),
    };
  };

  const { runtime } = core.session;
  const conversation = runtime.model.conversationController;
  const modelSelection = new TabModelSelectionCoordinator({
    isOwnerLive: () => {
      const tab = runtimeRef.current();
      return tab !== null && options.isRuntimeLive(tab);
    },
    canSelectDraft: () => conversation.context.changeable,
    getProviderId: () => core.providerId,
    applyTarget: target => {
      const { providerId, model } = target;
      const switching = providerId !== core.providerId;
      if ('id' in target) {
        runtime.selectDraftProfile(target);
        runtimeRef.requirePublished().ui.permissionToggle.updateDisplay();
      } else {
        runtime.selectDraft(providerId, model, switching ? null : undefined);
      }
      if (switching) {
        syncTabProviderServices(core, core.services);
        runtimeRef.requirePublished().ui.composerDropdown.clearProviderCatalog();
      }
    },
    captureRollback: targetProvider => {
      const { providerId, draftModel } = core;
      const { profileId } = conversation.context;
      // Only the destination's choices can be overwritten during this transition.
      const choices = runtime.draftSelections?.get(targetProvider);
      return () => {
        const tab = runtimeRef.requirePublished();
        if (choices) runtime.draftSelections?.set(targetProvider, choices);
        else runtime.draftSelections?.delete(targetProvider);
        runtime.selectDraft(providerId, draftModel, profileId ?? null);
        syncTabProviderServices(core, core.services);
        syncComposerDropdownForProvider(tab, plugin, core.providerCatalogResolver);
        refreshTabProviderUI(tab);
        applyProviderUIGating(tab, plugin);
      };
    },
    initializeProvider: async (providerId) => {
      await options.onProviderChanged?.(runtimeRef.requirePublished(), providerId);
    },
  });

  /** Side chat owns an in-memory settings projection while it is selected. */
  const getSelectedSideChat = (): SideChatController | null => {
    const tab = runtimeRef.current();
    if (!tab) return null;
    const sideChat = tab.controllers.sideChatController;
    return sideChat.destination === 'side' ? sideChat : null;
  };

  const applySideSetting = (
    patch: Parameters<SideChatController['updateSideSettings']>[0],
  ): boolean => {
    const sideChat = getSelectedSideChat();
    if (!sideChat) return false;
    sideChat.updateSideSettings(patch);
    const tab = runtimeRef.requirePublished();
    tab.ui.modelSelector.updateDisplay();
    tab.ui.permissionToggle.updateDisplay();
    return true;
  };

  const selectBlank = async (choice: string | ProfileSelection, explicit?: string): Promise<void> => {
    const tab = runtimeRef.requirePublished();
    const target = typeof choice === 'string'
      ? { model: choice, providerId: explicit ?? getEnabledProviderForModel(choice, plugin.settings), intent: plugin.chatModelSelection.beginIntent() }
      : choice;
    const { model, providerId: newProvider } = target;
    const request = modelSelection.beginRequest();
    if (!newProvider) {
      new Notice(t('chat.modelPicker.unavailable'));
      tab.ui.modelSelector.updateDisplay();
      return;
    }
    const result = await modelSelection.selectBlank(
      request, 'intent' in target ? { providerId: newProvider, model } : target,
    );
    if (result.status === 'superseded') return;

    const isSelectionTargetCurrent = (): boolean => (
      result.isCurrent()
      && options.isRuntimeLive(tab)
      && tab.conversationId === null
      && tab.providerId === newProvider
      && tab.draftModel === model
    );
    if (!isSelectionTargetCurrent()) return;

    if ('intent' in target) {
      const didCommit = await plugin.chatModelSelection.commitIntent(
        target.intent, { providerId: newProvider, model }, isSelectionTargetCurrent,
      );
      if (!didCommit || !isSelectionTargetCurrent()) return;
    }

    const uiConfig = ProviderRegistry.getChatUIConfig(newProvider);
    syncComposerDropdownForProvider(tab, plugin, core.providerCatalogResolver);
    onUserModified();
    options.onDraftModelChanged?.(tab, tab.draftModel);
    await uiConfig.prepareModelMetadata?.(
      model,
      getProviderSettingsSnapshotWithModel(plugin.settings, newProvider, model),
      { plugin: plugin.providerHost },
    );
    if (!isSelectionTargetCurrent()) return;
    refreshTabProviderUI(tab);
    applyProviderUIGating(tab, plugin);
  };

  const history = dom.inputWrapper.ownerDocument.createElement('details');
  history.className = 'claudian-route-history';
  dom.inputWrapper.before(history);
  options.registerCleanup('只读历史', () => history.remove());
  const updateHistory = () => {
    const meta = runtime.conversationId ? plugin.getConversationMetadata(runtime.conversationId) : undefined;
    const text = meta?.boreArchive;
    const transcripts = meta?.boreTranscripts;
    history.hidden = !text && !transcripts;
    history.ontoggle = null;
    history.replaceChildren();
    if (text || transcripts) {
      const summary = history.ownerDocument.createElement('summary');
      summary.textContent = '切换前的历史（仅本地阅读）';
      history.append(summary);
      const body = history.ownerDocument.createElement('div');
      history.append(body);
      history.ontoggle = () => { body.textContent = history.open ? text ?? '' : ''; };
      if (history.open) body.textContent = text ?? '';
      if (transcripts) appendBoreHistory(history, transcripts, (index, provider, model, profileId) => {
        if (!meta || runtime.conversationId !== meta.id || plugin.getConversationMetadata(meta.id)?.boreTranscripts !== transcripts) return;
        const profile = profileId ? plugin.profiles.get(profileId) : null;
        const resolved = profile && resolveProfile(plugin.settings, profile);
        if (profileId && (!resolved || resolved.status !== 'available' || resolved.setup.providerId !== provider || resolved.setup.model !== model)) {
          new Notice('原配置档已删除或模型已变化，历史仍可只读查看。');
          return;
        }
        void switchRoute(provider, model, profileId && resolved?.status === 'available' ? {...resolved.setup, id:profileId} : undefined, index)
          .catch(() => new Notice('原供应商不可用，已保留本地历史。'));
      });
    }
  };
  updateHistory();

  const busy = () => {
    if (runtime.isIdle && runtime.admitsConversationOperations && runtime.model.inputController.canStartSessionMessage && !conversation.hasPendingPersistence
        && !conversation.hasBranchDraft && !conversation.isPreviewingBranch) return false;
    new Notice('会话正在处理消息、排队或保存，请完成后再切换。');
    return true;
  };

  const switchRoute = async (providerId: string, model: string, profile?: ProfileSelection, restoreIndex?: number) => {
    const tab = runtimeRef.requirePublished();
    const id = runtime.conversationId;
    const from = runtime.providerId;
    if (!id || !from || !plugin.switchBoreRoute || busy()) return;
    const target = ProviderRegistry.getProviderDisplayName(providerId);
    const previous = plugin.getConversationMetadata(id);
    if (!previous || previous.providerId !== from) return;
    const steward = previous.boreKind === 'steward';
    const note = steward && profile ? '管家保留专用指令，仅采用配置档的执行设置。' : '';
    const revision = runtime.identityRevision;
    const restoring = restoreIndex !== undefined;
    const action = restoring ? '恢复原生会话' : '切换并新建';
    const detail = restoring
      ? '将使用当前连接访问原生历史。下次发送会延续原上下文，请确认账号和服务地址仍属于原连接。原生文件缺失时只能查看本地快照。'
      : '新执行不继承旧消息。原生历史须在原项目、供应商和模型下恢复，未加载的分支仍依赖原生存储。';
    if (!await confirm(plugin.app, `${action} · ${target} · ${model}？${detail}当前消息、附件和工具记录保存在库内。草稿和项目范围保持不变。${note}`, action)) return;
    if (!options.isRuntimeLive(tab) || runtime.identityRevision !== revision || runtime.conversationId !== id || runtime.providerId !== from
      || getSelectedSideChat() || busy() || runtime.model.hydrationState !== 'ready') return;
    const choice = resolveProfile(plugin.settings, profile ?? { providerId, model, reasoning: null, permissionMode: null });
    if (choice.status !== 'available' || choice.setup.model !== model
      || !ProviderRegistry.getChatUIConfig(providerId).getModelOptions(plugin.settings)
        .some(option => option.value === model && option.isAvailable !== false)) {
      new Notice('供应商未启用或模型不可用，请检查 CLI 安装、登录和模型目录。');
      return;
    }
    const settings = getChatSettingsSnapshot(plugin.settings, providerId, model, {
      selectedReasoning: profile?.reasoning ?? undefined, selectedPermissionMode: profile?.permissionMode ?? undefined,
    });
    if (settings.model !== model) return;
    const lines = runtime.model.state.messages.map(m => {
      const text = m.displayContent ?? m.content;
      return text ? (m.role === 'user' ? '我' : from) + '：' + text : '';
    }).filter(Boolean);
    const intent = plugin.chatModelSelection.beginIntent();
    try {
      await runtime.withRouteLock(async () => {
        await runtime.history.drain();
        const live = () => !runtime.isDisposed && options.isRuntimeLive(tab)
          && runtime.identityRevision === revision && runtime.conversationId === id && runtime.providerId === from;
        if (!live()) return;
        try {
          await runtime.executionCoordinator.bindConversation(null);
          if (!live()) throw Error('会话已改变');
          await plugin.switchBoreRoute!(id, { expected: previous,
            from, providerId, model, profileId: profile?.id,
            restoreIndex, transcript: runtime.model.state.messages, archive: lines.join('\n'), selections: conversationSelections(settings),
          });
        } catch (error) {
          const current = plugin.getConversationMetadata(id);
          if (!live() || !current || current.providerId !== from || current.profileId !== previous.profileId
            || current.sessionId !== previous.sessionId) runtime.requireRouteReload();
          else {
            try { await runtime.executionCoordinator.bindConversation(createConversationExecutionBinding(current)); }
            catch { runtime.requireRouteReload(); }
          }
          throw error;
        }
        try {
          if (!live()) throw Error('会话已改变');
          runtime.history.evicted();
          runtime.adoptRoute(id, providerId);
          runtime.model.state.clearMessages();
          runtime.model.state.usage = null;
          runtime.model.state.discardPendingConversationSave();
          const current = plugin.getConversationMetadata(id);
          if (!current || current.providerId !== providerId || (restoring && !hasBoreResumeTarget(current.sessionId, current.providerState))) throw Error('执行绑定已失效');
          await runtime.executionCoordinator.bindConversation(createConversationExecutionBinding(current));
          await conversation.loadActive();
          if (restoring) {
            const loaded = plugin.getConversationMetadata(id);
            if (!loaded || loaded.providerId !== providerId || loaded.sessionId !== current.sessionId
              || !hasBoreResumeTarget(loaded.sessionId, loaded.providerState)) throw Error('原生历史不可用');
          }
          runtime.history.hydrated();
        } catch (error) {
          runtime.requireRouteReload();
          throw error;
        }
        if (!options.isRuntimeLive(tab)) return;
        updateHistory();
        tab.ui.promptSuggestion.discard();
        tab.ui.composerDropdown.clearProviderCatalog();
        await options.onProviderChanged?.(tab, providerId);
        syncComposerDropdownForProvider(tab, plugin, core.providerCatalogResolver);
        refreshTabProviderUI(tab);
        applyProviderUIGating(tab, plugin);
        onUserModified();
        await plugin.chatModelSelection.commitIntent(intent, { providerId, model }, () => options.isRuntimeLive(tab) && runtime.providerId === providerId);
      });
    } catch {
      new Notice(restoring ? '恢复未完成。请检查原项目、账号、模型和本机历史，并重新打开会话。'
        : '切换未全部完成，请重新打开会话并核对当前供应商、CLI 和登录状态。');
    }
  };

  const toolbarComponents = createInputToolbar(inputToolbar, {
    getProfileRow: () => {
      if (getSelectedSideChat()) return null;
      const { profileId, changeable } = conversation.context;
      const current = plugin.profiles.get(profileId);
      if (!changeable && !runtime.conversationId) return current && { current };
      const profiles = plugin.profiles.list();
      if (!profiles.length && !profileId && !core.providerId) return null;
      return {
        current,
        options: () => {
          const models = profileModels(plugin.settings);
          return profiles.map(profile => {
            const { icon, detail, setup } = describeProfile(plugin.settings, profile, models);
            return { id: profile.id, name: profile.name, providerId: profile.providerId, icon, detail, disabled: !setup };
          });
        },
        select: async id => {
          const tab = runtimeRef.requirePublished();
          if (!options.isRuntimeLive(tab) || getSelectedSideChat() || busy() || (!runtime.conversationId && !conversation.context.changeable)) return;
          if (id === profileId) return;
          if (!id) {
            if (runtime.conversationId && runtime.providerId) {
              await switchRoute(runtime.providerId, getSessionSelectedModel(tab, plugin) ?? '');
              return;
            }
            conversation.selectProfile(undefined);
            onUserModified();
            return;
          }
          const profile = plugin.profiles.get(id);
          if (!profile) return;
          const result = resolveProfile(plugin.settings, profile);
          if (result.status === 'available') {
            if (runtime.conversationId) await switchRoute(result.setup.providerId, result.setup.model, { ...result.setup, id });
            else await selectBlank({ ...result.setup, id });
          }
        },
        add: () => {
          const snapshot = getSessionSettingsSnapshot(core.session.runtime, plugin);
          const providerId = core.providerId;
          new ProfileEditor(plugin, providerId && snapshot.model ? profileSetupFromChat(providerId, snapshot) : undefined).open();
        },
        manage: () => plugin.openProfilesSettings(),
      };
    },
    getUIConfig: () => {
      if (!getSelectedSideChat()) {
        return pickerUIConfig();
      }
      return getSessionChatUIConfig(core, plugin);
    },
    getCapabilities: () => getSessionCapabilities(core, plugin),
    getEffortReturnPoints: () => (getSelectedSideChat()?.runtime ?? core.session.runtime).effortReturnPoints,
    getSettings: () => {
      const base = getSessionSettingsSnapshot(core.session.runtime, plugin);
      const sideSettings = getSelectedSideChat()?.runtime?.settings;
      if (!sideSettings) return base;
      return { ...base, ...sideSettings, ...(base.boreProvider ? {boreProvider:'side',boreChatOnly:true} : {}) };
    },
    getEnvironmentVariables: () => plugin.getActiveEnvironmentVariables(),
    onModelChange: async (model: string, explicit?: string) => {
      if (busy()) return;
      const tab = runtimeRef.requirePublished();
      if (!options.isRuntimeLive(tab)) return;
      const sideChat = getSelectedSideChat();
      if (sideChat) {
        // Enabled-model checks still apply; a side selection never substitutes one.
        if (getEnabledProviderForModel(model, plugin.settings) !== sideChat.runtime?.providerId) {
          new Notice('侧聊不支持跨供应商切换。');
          tab.ui.modelSelector.updateDisplay();
          return;
        }
        const next = getChatSettingsSnapshot(plugin.settings, sideChat.runtime.providerId, model);
        applySideSetting({ model: next.model, reasoning: next.reasoning });
        return;
      }
      if (tab.conversationId === null) {
        await selectBlank(model, explicit);
        return;
      }

      const boundProvider = tab.providerId;
      const modelProvider = explicit ?? getProviderForModel(model, plugin.settings);
      if (!boundProvider || modelProvider !== boundProvider) {
        if (modelProvider) await switchRoute(modelProvider, model);
        else new Notice('无法使用此模型，请检查供应商及登录状态。');
        tab.ui.modelSelector.updateDisplay();
        return;
      }
      const selectionIntent = plugin.chatModelSelection.beginIntent();
      const request = modelSelection.beginRequest();
      const conversationId = tab.conversationId;

      const uiConfig: ProviderChatUIConfig = getSessionChatUIConfig(tab, plugin);
      const normalizedModel = normalizeProviderModelSelection(
        boundProvider,
        plugin.settings,
        model,
      ) ?? model;
      const providerSettings = getChatSettingsSnapshot(
        plugin.settings,
        boundProvider,
        normalizedModel,
      ) as SessionSettingsSnapshot;

      const isSelectionTargetCurrent = (): boolean => (
        options.isRuntimeLive(tab)
        && tab.conversationId === conversationId
        && tab.providerId === boundProvider
        && modelSelection.isCurrent(request)
      );
      if (!isSelectionTargetCurrent()) return;

      // A bound conversation's model is its persisted selectedModel (also switched by session messages); blank-tab models change through session identity.
      if (normalizedModel !== getSessionSelectedModel(tab, plugin)) tab.ui.promptSuggestion.discard();
      await plugin.updateConversation(conversationId, {
        selectedModel: normalizedModel,
      });
      if (!isSelectionTargetCurrent()) return;

      onUserModified();
      const didCommit = await plugin.chatModelSelection.commitIntent(
        selectionIntent,
        { providerId: boundProvider, model: normalizedModel },
        isSelectionTargetCurrent,
      );
      if (!didCommit || !isSelectionTargetCurrent()) return;

      await uiConfig.prepareModelMetadata?.(
        normalizedModel,
        providerSettings,
        { plugin: plugin.providerHost },
      );
      if (!isSelectionTargetCurrent()) return;
      tab.ui.modelSelector.updateDisplay();
    },
    onEffortLevelChange: async (effort: string) => {
      if (busy()) return;
      if (applySideSetting({ reasoning: effort })) return;
      const tab = runtimeRef.requirePublished();
      await updateSessionReasoning(tab.session.runtime, plugin, effort);
      onUserModified();
    },
    onServiceTierChange: async (serviceTier: string) => {
      if (busy()) return;
      if (applySideSetting({ serviceTier })) return;
      const tab = runtimeRef.requirePublished();
      await updateTabServiceTier(tab, plugin, serviceTier);
      onUserModified();
    },
    onPermissionModeChange: async (mode: string) => {
      if(plugin.projects?.captureScope && (mode==='bore-chat'||mode==='bore-tools')){
        setBoreChatOnly(core.session.runtime,mode==='bore-chat');
        return;
      }
      if (applySideSetting({ permissionMode: mode })) return;
      const tab = runtimeRef.requirePublished();
      await updateTabPermissionMode(tab, plugin, mode);
      onUserModified();
    },
  });
  options.registerCleanup(
    'tab input toolbar menus',
    () => toolbarComponents.menus.destroy(),
  );
  return toolbarComponents;
}

export function buildTabRuntimeUI(
  core: TabRuntimeCore,
  options: TabRuntimeConstructionContext,
  runtimeRef: PublishedTabRuntimeRef,
): TabUIComponents {
  const { dom } = core;
  const { plugin } = options;
  const onUserModified = (): void => {
    runtimeRef.requirePublished().session.claimUserOwnership();
  };
  options.registerCleanup(
    'tab textarea sizing',
    installTextareaSizing(dom.inputEl),
  );
  const contextTray = new ComposerContextTray(dom.contextRowEl, {
    onDidChange: () => {
      runtimeRef.current()?.ui.promptSuggestion.refresh();
    },
  });
  options.registerCleanup('tab composer context tray', () => contextTray.destroy());
  const infoRow = new ComposerInfoRow(dom.infoRowEl);
  options.registerCleanup('tab composer info row', () => infoRow.destroy());
  // The session's own conversation owner, so the chip is right before the runtime is published (draft handoff).
  const projectChip = new ProjectChip(infoRow, {
    projects: plugin.projects,
    conversation: core.session.runtime.model.conversationController,
  });
  options.registerCleanup('tab project chip', () => projectChip.destroy());
  projectChip.refresh();

  const toolbar = buildInputToolbar(core, options, runtimeRef, onUserModified);
  const contextManagers = buildContextManagers(
    options,
    core,
    contextTray,
    infoRow,
    onUserModified,
    runtimeRef,
  );
  const catalogInfo = core.providerCatalogResolver();
  const composerDropdown = buildComposerDropdown(
    core,
    getSessionProviderId(core, plugin),
    contextManagers.fileContextManager,
    options,
    () => getHiddenCommandSet(plugin.settings),
    catalogInfo,
    () => {
      const tab = runtimeRef.current();
      tab?.ui.promptSuggestion.refresh();
      // A chosen suggestion changes the text without an input event, then closes the dropdown.
      tab?.controllers.sideChatController.handleComposerInput();
    },
  );
  const navigationSidebar = new NavigationSidebar(
    dom.messagesWrapperEl,
    dom.messagesEl,
    () => runtimeRef.current()?.renderer.getDirectoryEntries() ?? [],
  );
  options.registerCleanup('tab navigation sidebar', () => navigationSidebar.destroy());

  const ui: TabUIComponents = {
    promptSuggestion: new ComposerPromptSuggestion(dom.inputEl, () => {
      const tab = runtimeRef.current();
      return !!tab && tab.controllers.sideChatController.destination === 'main'
        && !contextTray.hasContent
        && !composerDropdown.isVisible()
        && !tab.controllers.builtInCommandController.isResumeDropdownVisible();
    }, dom.inputContainerEl),
    contextTray,
    ...contextManagers,
    modelSelector: toolbar.modelSelector,
    permissionToggle: toolbar.permissionToggle,
    composerDropdown,
    contextUsageMeter: toolbar.contextUsageMeter,
    toolbarMenus: toolbar.menus,
    navigationSidebar,
    projectChip,
  };
  options.registerCleanup('tab prompt suggestion', () => ui.promptSuggestion.destroy());

  const resizeObserver = new ResizeObserver(() => {
    navigationSidebar.updateVisibility();
  });
  options.registerCleanup('tab navigation resize observer', () => resizeObserver.disconnect());
  resizeObserver.observe(dom.messagesEl);
  return ui;
}
