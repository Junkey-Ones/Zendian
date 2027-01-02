import { randomUUID } from 'node:crypto';

import { Notice } from 'obsidian';

import { isScheduledTask, type TimedMessage } from '@/core/messaging/MailboxFile';
import type { MessageDeliveryStatus, MessageSendMode, MessageSendStatus } from '@/core/messaging/messageDelivery';
import type { MessageSender } from '@/core/messaging/sessionMessageEnvelope';
import type { ProviderId } from '@/core/providers/types';
import {
  decodeSessionListOptions,
  type SessionListFilters,
  type SessionToolCreateSessionArgs,
  type SessionToolDeletedTask,
  type SessionToolDestinations,
  type SessionToolListDestinationsArgs,
  type SessionToolManageTaskArgs,
  type SessionToolProfile,
  type SessionToolProjectDestination,
  type SessionToolProviderDestination,
  type SessionToolReadSessionArgs,
  type SessionToolReadSessionResult,
  type SessionToolScheduledMessageResult,
  type SessionToolSendMessageArgs,
  type SessionToolSendMessageResult,
  type SessionToolSessionStatus,
  type SessionToolSessionSummary,
  type SessionToolTask,
} from '@/core/session-tools/sessionToolSpecs';
import type { AskUserAnswers, ChatMessage, Conversation, ConversationMeta, ConversationSummary } from '@/core/types';
import type { ChatFeatureHost } from '@/features/chat/ChatFeatureHost';
import type { SessionToolBinding } from '@/features/chat/ChatSessionHost';
import type { PendingInteractionSnapshot } from '@/features/chat/interactions/SessionInteractions';
import { formatLastReply, formatSessionSnapshot } from '@/features/chat/session-messaging/formatSessionSnapshot';
import { isMissed, missedBefore, ScheduledMessages } from '@/features/chat/session-messaging/ScheduledMessages';
import { type ScheduledPromptDraft, type ScheduledPrompts, ScheduledTasks } from '@/features/chat/session-messaging/ScheduledTasks';
import {
  assertSessionProject,
  listProjectDestinations,
  listProviderDestinations,
  listSessionProfiles,
  type NewSessionOptions,
  type OpenDraftOptions,
  resolveDraftOptions,
  resolveNewSessionOptions,
  resolveSessionChoice,
  type SessionChoice,
  type SessionOptions,
} from '@/features/chat/session-messaging/sessionOptionResolution';
import { describeTask, draftTask } from '@/features/chat/session-messaging/sessionTaskTools';
import { reportUndeliveredMessages, takeUndeliveredMessages } from '@/features/chat/sessions/undeliveredMessages';
import { t } from '@/i18n/i18n';
import { throwIfAborted } from '@/utils/abort';

export interface ClientSessionOptions {
  readonly providers: readonly SessionToolProviderDestination[];
  readonly projects: readonly Omit<SessionToolProjectDestination, 'current'>[];
}

export interface ClientCreateSessionOptions extends SessionOptions {
  readonly text: string;
}

/** One message to an existing session, whoever sends it. */
interface SendRequest extends Pick<SessionOptions, 'model' | 'reasoning'> {
  readonly sender: MessageSender;
  readonly sessionId: string;
  /** Omitted only by an interrupt that just stops the session. */
  readonly text?: string;
  readonly mode?: MessageSendMode;
  /** The saved timed message being sent. */
  readonly savedId?: string;
}

/** A new session and its first message. */
interface StartRequest {
  readonly sender: MessageSender;
  readonly options: NewSessionOptions & Pick<ClientCreateSessionOptions, 'text'>;
  /** Outside `options`, since starting a session right away can choose one only through a profile. */
  readonly permissionMode?: string;
  /** The session this one is recorded as started by. */
  readonly originId?: string;
  /** The starting session's project, used when none is chosen. */
  readonly inheritedProjectId?: string;
  /** Refuse the first message when creation could not keep the chosen project. */
  readonly requireProject?: true;
  /** The saved timed message being sent. */
  readonly savedId?: string;
  /** The session exists from here on, even if its first message fails. */
  onCreated?(id: string): void;
}

const USER: MessageSender = { kind: 'user' };
const fromSession = ({ id, title }: ConversationSummary): MessageSender =>
  ({ kind: 'session', session: { from: title, sessionId: id } });

export interface ClientCreatedSession {
  readonly sessionId: string;
  readonly status: MessageDeliveryStatus;
}

export interface ClientSendOptions {
  /** Required unless `mode` is `interrupt`, which without text only stops the session. */
  readonly text?: string;
  readonly mode?: 'queue' | MessageSendMode;
}

export type ClientSessionListOptions = Partial<SessionListFilters>;
export type ClientSessionSummary = Omit<SessionToolSessionSummary, 'self'>;

export interface ClientSessionList {
  readonly sessions: readonly ClientSessionSummary[];
  readonly truncated?: true;
}

/** Owns the one send path shared by session tools and outside clients, and each one's rules; recipient execution belongs to its session runtime. */
export class SessionMessagingService {
  private readonly shutdown = new AbortController();
  private readonly pending = new Set<Promise<unknown>>();
  /** A new id can appear in listings during the first metadata write, before it has a mailbox. */
  private readonly firstDeliveries = new Map<string, Promise<unknown>>();
  private readonly scheduled = new ScheduledMessages({
    blocked:()=>this.deps.blockUnattended===true,
    shutdown: this.shutdown.signal,
    getMailbox: () => this.deps.getHost().storage.mailbox,
    send: message => this.track(this.shutdown.signal, signal => this.sendTimed(message, signal)),
    onChanged: () => this.deps.onScheduledChanged?.(),
  });
  private readonly tasks = new ScheduledTasks(
    () => this.deps.getHost().storage.repeatingTasks, this.scheduled, () => this.deps.onScheduledChanged?.(),
  );
  readonly scheduledPrompts: ScheduledPrompts = {
    isBlocked: () => this.deps.blockUnattended === true,
    list: () => this.tasks.list(),
    save: (draft, id) => this.track(this.shutdown.signal, async signal => {
      this.requireUnattended();
      await this.checkTaskRecipient(draft, signal);
      this.tasks.save(draft, id);
    }),
    sendNow: id => {this.requireUnattended(); this.tasks.sendNow(id);},
    setPaused: (id, paused) => {if(!paused) this.requireUnattended(); this.tasks.setPaused(id, paused);},
    remove: id => this.tasks.remove(id),
  };

  constructor(private readonly deps: {
    /** Production gateway cannot yet confine arbitrary native tools for unattended turns. */
    blockUnattended?:boolean;
    approveSessionShare?: (preview: string) => Promise<boolean>;
    getHost(): ChatFeatureHost;
    getActiveConversationId(): string | null;
    /** Re-renders open model controls after a session's selection is switched. */
    refreshModelControls(providerId: ProviderId): void;
    /** Lists of scheduled prompts must render again. */
    onScheduledChanged?(): void;
  }) {}

  private requireUnattended(){
    if(this.deps.blockUnattended) throw Error('尚未隔离原生文件与终端工具，自动投递及定时运行已暂停');
  }

  bindSessionTools(conversationId: string): SessionToolBinding {
    const binding = new AbortController();
    const invoke = <T extends object>(signal: AbortSignal, operation: (signal: AbortSignal) => Promise<T>) =>
      this.track(AbortSignal.any([signal, binding.signal]), async current => {
        const result = await operation(current);
        // Unrelated mailbox content must not ride along with an approved response.
        if (current.aborted || this.deps.blockUnattended) return result;
        const undeliveredMessages = takeUndeliveredMessages(this.deps.getHost().app, conversationId);
        return undeliveredMessages.length ? { ...result, undeliveredMessages } : result;
      });
    type ActiveRun = {scope: import('@/core/types/project').ProjectScope; signal:AbortSignal;
      interactive:boolean; owner:object; revision?:number; drafts:Set<string>; lifetime:AbortController};
    let currentRun: ActiveRun | undefined;
    const projectId = () => {
      const scope = currentRun?.scope;
      if (!scope || currentRun?.signal.aborted || binding.signal.aborted) throw Error('会话没有有效的执行授权');
      if (scope.kind === 'vault') return undefined;
      const host=this.deps.getHost();
      if (!host.projects.get(scope.projectId) || host.getConversationSummary(conversationId)?.projectId !== scope.projectId)
        throw Error('项目权限或会话归属已变化');
      return scope.projectId;
    };
    const checkTarget = (id:string) => {
      const expected=projectId();
      const target=this.deps.getHost().getConversationSummary(id);
      if(target?.boreKind==='steward'||this.deps.getHost().getConversationSummary(conversationId)?.boreKind==='steward')throw Error('管家历史独立');
      if(!target || target.projectId !== expected) throw Error('禁止跨项目访问会话');
    };
    const approveShare = async (run: ActiveRun | undefined, signal: AbortSignal, payload: object) => {
      if (!this.deps.blockUnattended) return;
      const source = () => this.deps.getHost().getConversationSummary(conversationId);
      const caller = source();
      const valid = () => run?.interactive && currentRun === run && !run.signal.aborted && !run.lifetime.signal.aborted
        && !signal.aborted && !binding.signal.aborted && !this.shutdown.signal.aborted
        && caller && source()?.providerId === caller.providerId && source()?.selectedModel === caller.selectedModel
        && source()?.profileId === caller.profileId && source()?.projectId === caller.projectId;
      if (!caller || !valid()) throw Error('仅允许当前用户发起的会话查询');
      const preview = `仅本次发送给 ${caller.providerId} · ${caller.selectedModel ?? '当前模型'} 的内容如下。\n\n${JSON.stringify(payload,null,2)}`;
      if (!await this.deps.approveSessionShare?.(preview) || !valid()) throw Error('未批准分享，或原会话已改变');
      projectId();
    };
    const checkTaskScope = () => {
      if(projectId()) throw Error('项目会话未授权管理全库调度');
    };
    return {
      enterScope: (scope,signal,interactive=false) => {
        currentRun?.lifetime.abort();
        const run:ActiveRun|undefined = scope && {scope,signal,interactive,owner:{},drafts:new Set(),lifetime:new AbortController()};
        currentRun = run;
        return () => { run?.lifetime.abort(); if(currentRun === run) currentRun = undefined; };
      },
      port: {
        workspace: async (request,signal) => {
          const run=currentRun;
          if(!run?.interactive||!run.scope.workspace)throw Error('仅允许用户主动发起的业务请求');
          const stop=AbortSignal.any([signal,binding.signal,run.signal,run.lifetime.signal,this.shutdown.signal]);
          const valid=()=>{
            if(stop.aborted||currentRun!==run)return false;
            const record=this.deps.getHost().getConversationSummary(conversationId);
            return !!record && (run.scope.kind==='project'
              ? record.projectId===run.scope.projectId && record.boreKind!=='steward'
              : !record.projectId && (record.boreKind==='steward')===!!run.scope.dedicatedSteward);
          };
          if(!valid())throw Error('会话授权或项目已变化');
          const result=await run.scope.workspace(request,{signal:stop,owner:run.owner,valid});
          if(!valid())throw Error('授权已变化，请核对本地操作结果');
          if(request.action==='project'&&run.scope.kind==='project'&&result&&typeof result==='object'
            &&'version' in result&&typeof result.version==='number')run.revision=result.version;
          return result;
        },
        stewardContext: async (signal,notePath) => {
          const run = currentRun;
          const valid = () => !!run && currentRun === run && !binding.signal.aborted && !signal.aborted && !run.signal.aborted;
          if(valid()&&run?.scope.kind==='vault'&&run.scope.stewardRead){
            const sameVault=()=>{
              const record=this.deps.getHost().getConversationSummary(conversationId);
              return record&&!record.projectId&&(record.boreKind==='steward')===(run.scope.kind==='vault'&&!!run.scope.dedicatedSteward);
            };
            if(notePath!==undefined||!run.interactive||!sameVault())throw Error('仅允许用户主动发起的全库摘要查询');
            const data=await run.scope.stewardRead(AbortSignal.any([signal,binding.signal,run.signal,run.lifetime.signal,this.shutdown.signal]));
            if(!valid()||!sameVault())throw Error('全库查询已结束');
            return data;
          }
          if (!valid() || run?.scope.kind !== 'project') throw Error('请先绑定有效的 ZENdian 项目');
          if(notePath!==undefined&&!run.interactive)throw Error('只允许主动查询笔记');
          projectId();
          const stop=AbortSignal.any([signal,binding.signal,run.signal,run.lifetime.signal,this.shutdown.signal]);
          const delegated=notePath!==undefined && run.scope.workspace;
          const note=delegated?await delegated({action:'readNote',path:notePath},{signal:stop,owner:run.owner,
            valid:()=>{try{projectId();return valid();}catch{return false;}}}):undefined;
          const result = await run.scope.read(delegated?undefined:notePath,stop);
          projectId();
          if (!valid()) throw Error('执行已结束');
          if(result && typeof result==='object' && 'version' in result && typeof result.version==='number') {
            run.revision=result.version;
            if(delegated)return {...result,note};
            if(!run.interactive) return {...result,allowed:{manageProject:false,manageTasks:false,readNotes:false}};
          }
          return result;
        },
        projectChange: async (change,signal) => {
          const run=currentRun;
          if(!run?.interactive||run.scope.kind!=='project') throw Error('请在用户发起的项目会话中操作');
          const scope=run.scope;
          const stop=AbortSignal.any([signal,binding.signal,run.signal,run.lifetime.signal,this.shutdown.signal]);
          const valid=()=>!stop.aborted&&currentRun===run&&this.deps.getHost().getConversationSummary(conversationId)?.projectId===scope.projectId;
          if(!valid()) throw Error('运行或会话归属已失效');
          if('draftId' in change){
            if(!run.drafts.has(change.draftId)) throw Error('草案不属于本次运行');
          }else if(run.revision===undefined||change.expectedRevision!==run.revision){
            throw Error('请先读取本轮项目版本');
          }
          const result=await scope.change(change,{owner:run.owner,signal:stop,valid});
          if(!valid()) throw Error('运行已结束，请核对回执');
          if(result && typeof result==='object' && 'draftId' in result && typeof result.draftId==='string') run.drafts.add(result.draftId);
          return result;
        },
        listProfiles: signal => invoke(signal, async () => ({ profiles: listSessionProfiles(this.deps.getHost()) })),
        create: (args, signal) => invoke(signal, current => {
          this.requireUnattended();
          const id=projectId();
          if(args.projectId && args.projectId!==id) throw Error('请手动选择目标项目');
          return this.create(conversationId,{...args,projectId:id},current);
        }),
        list: (args, signal) => invoke(signal, async current => {
          const id=projectId();
          if(this.deps.getHost().getConversationSummary(conversationId)?.boreKind==='steward')throw Error('管家不能列出其他会话');
          if(args.projectId && args.projectId!==id) throw Error('禁止跨项目查询');
          const run=currentRun;
          const result=await this.list(conversationId,{...args,projectId:id,includeProjects:false,includeProviders:false},current);
          const filtered={...result,sessions:result.sessions.filter(s=>{const record=this.deps.getHost().getConversationSummary(s.sessionId);return record&&record.boreKind!=='steward'&&record.projectId===id;})};
          await approveShare(run,current,filtered);
          for (const session of filtered.sessions) checkTarget(session.sessionId);
          return filtered;
        }),
        send: (args, signal) => invoke(signal, current => {
          checkTarget(args.sessionId);
          if(args.text || args.at) this.requireUnattended();
          if(args.at) checkTaskScope();
          return this.send(conversationId,args,current);
        }),
        listTasks: signal => invoke(signal, async () => {
          checkTaskScope();
          return { tasks: this.tasks.list().map(task => describeTask(this.deps.getHost(), task)) };
        }),
        manageTask: (args, signal) => invoke(signal, current => {
          checkTaskScope();
          this.requireUnattended();
          return this.manageTask(conversationId,args,current);
        }),
        read: (args, signal) => invoke(signal, async current => {
          checkTarget(args.sessionId);
          const run=currentRun;
          const result=await this.read(args,current);
          checkTarget(args.sessionId);
          await approveShare(run,current,result);
          checkTarget(args.sessionId);
          return result;
        }),
      },
      dispose: () => binding.abort(new Error('The caller session binding was released')),
    };
  }

  getActiveSessionId(): string | null { return this.deps.getActiveConversationId(); }

  listSessionOptions(): Promise<ClientSessionOptions> {
    return this.track(this.shutdown.signal, async () => {
      const host = this.deps.getHost();
      return { providers: listProviderDestinations(host.settings), projects: listProjectDestinations(host) };
    });
  }

  /** Validate before a companion request can open a view or take focus. */
  resolveDraft(options: OpenDraftOptions) {
    throwIfAborted(this.shutdown.signal, 'Session messaging is shutting down');
    return resolveDraftOptions(this.deps.getHost(), options);
  }

  async createSession(options: ClientCreateSessionOptions): Promise<ClientCreatedSession> {
    this.requireUnattended();
    const captured = { ...options };
    return this.track(this.shutdown.signal, async signal => {
      let created: string | undefined;
      try {
        const { target, status } = await this.startSession({
          sender: USER, options: captured, requireProject: true, onCreated: id => { created = id; },
        }, signal);
        return { sessionId: target.id, status };
      } catch (cause) {
        if (created === undefined) throw cause;
        throw Object.assign(new Error('Session created but the first message could not be submitted', { cause }), {
          sessionId: created,
        });
      }
    });
  }

  /** An outside client's send: plain user input, or a stop when an interrupt has no text. */
  async sendAsUser(sessionId: string, options: ClientSendOptions): Promise<MessageSendStatus> {
    const { text, mode = 'queue' } = options;
    if (text !== undefined) this.requireUnattended();
    if (text === undefined ? mode !== 'interrupt' : typeof text !== 'string' || !text.trim()) {
      return Promise.reject(new Error('"text" is required unless mode is "interrupt"'));
    }
    return this.track(this.shutdown.signal, async signal => {
      const { status } = await this.sendMessage({ sender: USER, sessionId, text, ...(mode === 'queue' ? {} : { mode }) }, signal);
      return status;
    });
  }

  /** Continues delivering messages saved when Claudian last closed, and starts the timer for later ones. */
  async resumeDelivery(): Promise<void> {
    if(this.deps.blockUnattended) return;
    try {
      this.tasks.planMissingRuns();
    } catch { /* A file cannot be read now. The list says so, and what the mailbox has is still sent. */ }
    await Promise.all([this.resumeWaiting(), this.scheduled.sendDue()]);
  }

  private resumeWaiting(): Promise<void> {
    return this.track(this.shutdown.signal, async signal => {
      const host = this.deps.getHost();
      const { recipientIds } = host.storage.mailbox;
      if (!recipientIds.length) return;
      await host.ensureConversationMetadataLoaded(recipientIds);
      throwIfAborted(signal, 'Session messaging is shutting down');
      await Promise.allSettled(recipientIds.map(async id => {
        const target = host.getConversationSummary(id);
        // Metadata that cannot be read now may be readable at the next launch.
        if (target) (await this.ensureRecipient(target, signal)).wake();
      }));
    });
  }

  /** Refuses a recipient that is unavailable now, whoever saves the task. */
  private async checkTaskRecipient(draft: ScheduledPromptDraft, signal: AbortSignal): Promise<void> {
    if ('recipientId' in draft) await this.resolveRecipient(draft.recipientId, signal);
    else resolveNewSessionOptions(this.deps.getHost(), draft.newSession);
  }

  /** The caller only helps with a task, which is the user's and carries nothing about the caller. */
  private async manageTask(
    callerId: string, { state, ...args }: SessionToolManageTaskArgs, signal: AbortSignal,
  ): Promise<SessionToolTask | SessionToolDeletedTask> {
    const host = this.deps.getHost();
    const caller = await this.resolve(callerId, signal);
    const find = (id: string) => {
      const task = this.tasks.list().find(item => item.id === id);
      if (!task) throw new Error(`No task has the id "${id}". It may have run or been deleted.`);
      return task;
    };
    const { taskId, ...changes } = args;
    const projectId = this.liveProjectId(caller);
    if (taskId === undefined) {
      const draft = draftTask(host, args, undefined, projectId);
      this.requireUnattended();
      await this.checkTaskRecipient(draft, signal);
      return describeTask(host, find(this.tasks.save(draft)));
    }
    if (state === 'deleted') {
      const { title } = find(taskId);
      this.tasks.remove(taskId);
      return { taskId, title, state };
    }
    const draft = () => draftTask(host, args, find(taskId), projectId);
    const isChanged = Object.keys(changes).length > 0;
    if (isChanged) await this.checkTaskRecipient(draft(), signal);
    // Another call may have changed the task meanwhile, so the changes apply to what it is now.
    const next = isChanged ? draft() : undefined;
    if (state === 'paused' && !(next ?? find(taskId)).repeat) throw new Error('Only a repeating task can be paused.');
    if (next) this.tasks.save(next, taskId);
    if (state && (state === 'paused') !== (find(taskId).at === null)) this.tasks.setPaused(taskId, state === 'paused');
    return describeTask(host, find(taskId));
  }

  /** An archived project is not passed on. */
  private liveProjectId({ projectId }: ConversationSummary): string | undefined {
    const project = this.deps.getHost().projects.get(projectId);
    return project?.isArchived ? undefined : project?.id;
  }

  /** Sends a due message or skips it, then plans the run that follows it. */
  private async sendTimed(timed: TimedMessage, signal: AbortSignal): Promise<void> {
    const isRun = timed.taskId !== undefined;
    const missed = isMissed(timed);
    // The run after a missed one may itself be due and not yet too late.
    const after = missed ? missedBefore() : undefined;
    // A repeating task only skips this run, so it needs no notice.
    if (isRun && missed) this.deps.getHost().storage.mailbox.remove([timed.id]);
    else if (missed) this.dropTimed(timed, 'chat.scheduled.skipped');
    else await this.deliverTimed(timed, signal);
    // After shutdown the message may still be saved, so the next launch plans what follows it.
    if (isRun && !signal.aborted) this.tasks.planMissingRuns(after);
  }

  /** A busy session needs the same prompt only once, so runs at a short interval do not pile up in its queue. */
  private isAlreadyWaiting(timed: Extract<TimedMessage, { recipientId: string }>): boolean {
    return timed.taskId !== undefined && this.deps.getHost().storage.mailbox.load(timed.recipientId)
      .some(({ message }) => message.sender.kind === 'user' && message.text === timed.message.text);
  }

  private async deliverTimed(timed: TimedMessage, signal: AbortSignal): Promise<void> {
    const { id: savedId, message } = timed;
    try {
      if ('recipientId' in timed) {
        if (this.isAlreadyWaiting(timed)) {
          // Its queue may not have started since the launch, which would hold back every later run too.
          const mailbox = await this.ensureRecipient(await this.resolveRecipient(timed.recipientId, signal), signal);
          this.deps.getHost().storage.mailbox.remove([savedId]);
          mailbox.wake();
        } else await this.sendMessage({ ...message, sessionId: timed.recipientId, savedId }, signal);
      } else {
        await this.startSession({
          sender: message.sender, options: { ...timed.newSession, text: message.text }, requireProject: true, savedId,
          permissionMode: 'permissionMode' in timed.newSession ? timed.newSession.permissionMode : undefined,
        }, signal);
      }
    } catch {
      // Shutdown leaves it for the next launch.
      if (signal.aborted) return;
      this.dropTimed(timed, 'chat.scheduled.sendFailed');
    }
  }

  /** Tells the user which task was dropped, or the sending session about its own message. */
  private dropTimed(timed: TimedMessage, taskNotice: 'chat.scheduled.skipped' | 'chat.scheduled.sendFailed'): void {
    const { app, storage } = this.deps.getHost();
    storage.mailbox.remove([timed.id]);
    if (isScheduledTask(timed)) new Notice(t(taskNotice, { title: timed.title }));
    else if ('recipientId' in timed) reportUndeliveredMessages(app, timed.recipientId, [timed.message]);
  }

  /** Sorted by name, as the plugin API documents, whatever order the user keeps. */
  listProfiles(): Promise<readonly SessionToolProfile[]> {
    return this.track(this.shutdown.signal, async () => listSessionProfiles(this.deps.getHost())
      .sort((a, b) => a.name.localeCompare(b.name)));
  }

  listSessions(options: ClientSessionListOptions = {}): Promise<ClientSessionList> {
    const filters = decodeSessionListOptions(options);
    if (typeof filters === 'string') return Promise.reject(new Error(filters));
    return this.track(this.shutdown.signal, signal => this.list(null, { ...filters, includeProviders: false }, signal));
  }

  /** Rejects when the session does not exist or is archived. */
  requireSession(sessionId: string): Promise<void> {
    return this.track(this.shutdown.signal, async signal => { await this.resolve(sessionId, signal); });
  }

  /** Requests awaiting the user in the session's main transcript; empty when none or not loaded. */
  getPendingInteractions(sessionId: string): PendingInteractionSnapshot[] {
    return this.liveModel(sessionId)?.inlinePrompts.listPending() ?? [];
  }

  async answerInteraction(sessionId: string, interactionId: string, answers: AskUserAnswers): Promise<void> {
    this.requireUnattended();
    const model = this.liveModel(sessionId);
    if (!model) return Promise.reject(new Error(`Interaction "${interactionId}" is not awaiting an answer`));
    return model.inlinePrompts.answer(interactionId, answers);
  }

  private liveModel(sessionId: string) {
    const runtime = this.deps.getHost().sessionRuntimes.get(sessionId);
    return runtime?.conversationId === sessionId ? runtime.peekModel : null;
  }

  /** The last finished turn's final reply as Markdown; empty when none has finished. */
  readLastReply(sessionId: string): Promise<string> {
    return this.track(this.shutdown.signal, async signal => {
      const transcript = await this.loadTranscript(sessionId, signal);
      return formatLastReply(transcript.messages, transcript.running);
    });
  }

  private track<T>(signal: AbortSignal, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const combined = AbortSignal.any([signal, this.shutdown.signal]);
    const pending = Promise.resolve().then(() => {
      throwIfAborted(combined, 'Session tool call was cancelled');
      return operation(combined);
    });
    this.pending.add(pending);
    void pending.finally(() => this.pending.delete(pending)).catch(() => undefined);
    return pending;
  }

  beginShutdown(): void {
    this.shutdown.abort(new Error('Session messaging is shutting down'));
    this.scheduled.stop();
  }

  async dispose(): Promise<void> {
    this.beginShutdown();
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }

  private async resolve(id: string, signal: AbortSignal): Promise<ConversationSummary> {
    const host = this.deps.getHost();
    await host.ensureConversationMetadataLoaded([id]);
    throwIfAborted(signal, 'Session tool call was cancelled');
    return this.requireActiveSession(host.getConversationSummary(id));
  }

  private requireActiveSession(record: ConversationSummary | null | undefined): ConversationSummary {
    if (!record || record.isArchived) throw new Error('The session does not exist or is archived');
    return record;
  }

  private async list(
    callerId: string | null,
    args: SessionToolListDestinationsArgs,
    signal: AbortSignal,
  ): Promise<SessionToolDestinations> {
    const host = this.deps.getHost();
    if (callerId !== null) {
      await host.ensureConversationMetadataLoaded([callerId]);
      throwIfAborted(signal, 'Session tool call was cancelled');
    }
    let candidates = await host.loadConversationList();
    throwIfAborted(signal, 'Session tool call was cancelled');
    const caller = callerId === null ? null : this.requireActiveSession(candidates.find(record => record.id === callerId));
    let projectId = args.projectId;
    if (projectId !== undefined) {
      assertSessionProject(host, projectId, 'list');
    } else if (args.project && caller) {
      const project = host.projects.get(caller.projectId);
      if (!project) throw new Error('This session is not in a project.');
      projectId = project.id;
    }
    const query = args.query?.trim().toLowerCase();
    if (projectId) candidates = candidates.filter(record => record.projectId === projectId);
    if (caller && this.deps.blockUnattended) {
      candidates = candidates.filter(record => record.projectId === caller.projectId && record.boreKind !== 'steward');
    }
    if (query) candidates = candidates.filter(record => record.title.toLowerCase().includes(query));
    const { records, truncated } = this.recentSessions(candidates, args.limit, args.includeArchived);
    const sessions = records.map((record): SessionToolSessionSummary => ({
      sessionId: record.id,
      title: record.title,
      provider: record.providerId,
      status: this.status(record.id),
      active: record.id === this.deps.getActiveConversationId(),
      lastActivityAt: new Date(record.lastActivityAt).toISOString(),
      ...(record.isArchived ? { archived: true as const } : {}),
      ...(record.id === callerId ? { self: true as const } : {}),
    }));
    return {
      sessions,
      ...(truncated ? { truncated } : {}),
      ...(args.includeProviders ? { providers: listProviderDestinations(host.settings) } : {}),
      ...(args.includeProjects ? { projects: listProjectDestinations(host, caller?.projectId) } : {}),
    };
  }

  /** Archived sessions and the caller itself are readable: reading changes nothing. */
  private async read(args: SessionToolReadSessionArgs, signal: AbortSignal): Promise<SessionToolReadSessionResult> {
    const { conversation, messages, running } = await this.loadTranscript(args.sessionId, signal);
    const page = formatSessionSnapshot(conversation, messages, running,
      args.beforeTurn !== undefined ? { beforeTurn: args.beforeTurn } : {});
    return {
      sessionId: conversation.id,
      title: conversation.title,
      provider: conversation.providerId,
      status: this.status(conversation.id),
      ...page,
    };
  }

  private async loadTranscript(id: string, signal: AbortSignal): Promise<{
    conversation: Conversation; messages: readonly ChatMessage[]; running: boolean;
  }> {
    const host = this.deps.getHost();
    // Ids can come from earlier messages, before the deferred metadata scan admits them.
    await host.ensureConversationMetadataLoaded([id]);
    throwIfAborted(signal, 'Session tool call was cancelled');
    const conversation = await host.getConversationById(id);
    throwIfAborted(signal, 'Session tool call was cancelled');
    if (!conversation) throw new Error('The session does not exist');
    // A hydrated runtime holds turns storage may not have yet, including headless sessions.
    const runtime = host.sessionRuntimes.get(conversation.id);
    const model = runtime?.conversationId === conversation.id ? runtime.peekModel : null;
    const live = model?.hydrationState === 'ready' ? model.state : null;
    if (!model || !live) return { conversation, messages: conversation.messages, running: false };
    // Running turns' boundaries also cover prompts steered into them; null until a requested submission is placed.
    const end = model.settledTranscriptEnd(live.messages);
    return end === null
      ? { conversation, messages: live.messages, running: live.isStreaming }
      : { conversation, messages: live.messages.slice(0, end), running: false };
  }

  private recentSessions(candidates: readonly ConversationMeta[], limit: number, includeArchived = false): { records: ConversationMeta[]; truncated?: true } {
    const records = candidates.filter(record => includeArchived || !record.isArchived).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
    return { records: records.slice(0, limit), ...(records.length > limit ? { truncated: true as const } : {}) };
  }

  private status(id: string): SessionToolSessionStatus {
    const runtime = this.deps.getHost().sessionRuntimes.get(id);
    return runtime?.statusAttention?.kind === 'action-required' ? 'awaiting-user'
      : runtime?.isWorking ? 'running' : 'idle';
  }

  /** A published first-turn shell may still be adopting its original runtime. */
  private async resolveRecipient(id: string, signal: AbortSignal): Promise<ConversationSummary> {
    const { sessionRuntimes } = this.deps.getHost();
    const first = this.firstDeliveries.get(id);
    if (first) {
      await first;
      throwIfAborted(signal, 'Session tool call was cancelled');
    } else if (!sessionRuntimes.get(id)) {
      await sessionRuntimes.awaitConversationCreations();
    }
    return this.resolve(id, signal);
  }

  private async ensureRecipient(target: ConversationSummary, signal: AbortSignal) {
    const { sessionRuntimes } = this.deps.getHost();
    // Check while the recipient is still idle, before the mailbox admits pending work. A recipient open in a
    // tab, even a hidden one, keeps its model: a changed history is loaded again in place before delivery,
    // and messages arriving meanwhile join that refresh.
    const revalidation = sessionRuntimes.revalidate(target.id, sessionRuntimes.getAttachment(target.id) ?? undefined);
    if (revalidation) await revalidation;
    throwIfAborted(signal, 'Session tool call was cancelled');
    const runtime = sessionRuntimes.ensure({ conversationId: target.id, providerId: target.providerId, draftModel: null });
    const mailbox = runtime.mailbox;
    if (!mailbox) throw new Error('The target session cannot receive messages');
    return mailbox;
  }

  private startSession(request: StartRequest, signal: AbortSignal) {
    // Bind the operation before creation can publish its id, even for a synchronous host.
    const delivery = Promise.resolve().then(() => this.createAndDeliver(request, signal, id => {
      this.firstDeliveries.set(id, delivery);
      const release = () => this.firstDeliveries.delete(id);
      void delivery.then(release, release);
    }));
    return delivery;
  }

  private async createAndDeliver(request: StartRequest, signal: AbortSignal, onIdAllocated: (id: string) => void) {
    const { sender, options, permissionMode, originId, inheritedProjectId, savedId } = request;
    const { text, projectId } = options;
    if (typeof text !== 'string' || !text.trim()) throw new Error('"text" must be a non-empty string.');
    const host = this.deps.getHost();
    const choice = resolveNewSessionOptions(host, options);
    const destination = projectId ?? inheritedProjectId;
    throwIfAborted(signal, 'Session tool call was cancelled');
    const created = await host.createConversation({
      onIdAllocated,
      ...choice,
      ...(permissionMode ? { selectedPermissionMode: permissionMode } : {}),
      ...(destination ? { projectId: destination } : {}),
      ...(originId ? { origin: { kind: 'session-tool', conversationId: originId } } : {}),
    });
    // The session is now published. A failed first delivery must leave it addressable.
    request.onCreated?.(created.id);
    throwIfAborted(signal, 'Session tool call was cancelled');
    // Resolved directly: `resolveRecipient` would wait for this very delivery.
    const target = await this.resolve(created.id, signal);
    // Creation may have queued behind an archive and dropped the requested membership.
    if (request.requireProject && projectId !== undefined && target.projectId !== projectId) {
      throw new Error(`Project "${projectId}" became unavailable during session creation`);
    }
    const mailbox = await this.ensureRecipient(target, signal);
    return { target, status: await mailbox.deliver({ message: { sender, text }, id: savedId, signal }) };
  }

  /** Every message to an existing session goes through here. */
  private async sendMessage(request: SendRequest, signal: AbortSignal): Promise<{ target: ConversationSummary; status: MessageSendStatus }> {
    const target = await this.resolveRecipient(request.sessionId, signal);
    const host = this.deps.getHost();
    const { sender, text, mode, savedId, model, reasoning } = request;
    if (text === undefined) {
      throwIfAborted(signal, 'Session tool call was cancelled');
      // Nothing to deliver: stopping is a session operation, and an unloaded session has nothing to stop.
      return { target, status: host.sessionRuntimes.get(target.id)?.stopMainWork() ? 'interrupted' : 'idle' };
    }
    const deliver = async (recipient: ConversationSummary, choice?: SessionChoice) => {
      throwIfAborted(signal, 'Session tool call was cancelled');
      const mailbox = await this.ensureRecipient(recipient, signal);
      if (choice) {
        await this.switchSelection(recipient, request, choice);
        // As with a user choice, a later switch wins and a cancelled or failed delivery keeps a committed switch.
        throwIfAborted(signal, 'Session tool call was cancelled');
      }
      return { target: recipient, status: await mailbox.deliver({ message: { sender, text }, mode, id: savedId, signal }) };
    };
    if (model === undefined && reasoning === undefined) return deliver(target);
    // History can supersede a usage hint or default. Validate effort against the recovered model
    // before acquiring a runtime. An explicit model takes precedence without waiting for recovery.
    if (model === undefined && !target.selectedModel) {
      return host.withRecoveredModel(target.id, summary => {
        throwIfAborted(signal, 'Session tool call was cancelled');
        const current = this.requireActiveSession(summary);
        return deliver(current, resolveSessionChoice(request, host.settings, current));
      });
    }
    return deliver(target, resolveSessionChoice(request, host.settings, target));
  }

  private async switchSelection(target: ConversationSummary, request: SendRequest, choice: SessionChoice): Promise<void> {
    // A pending model write can change the recipient after the summary was read.
    await this.deps.getHost().updateConversation(target.id, {
      ...(request.model !== undefined && { selectedModel: choice.model }),
      ...(choice.reasoning !== undefined && { selectedReasoning: choice.reasoning }),
    });
    try { this.deps.refreshModelControls(target.providerId); } catch { /* The switch already committed. */ }
  }

  private async create(callerId: string, options: SessionToolCreateSessionArgs, signal: AbortSignal): Promise<SessionToolSendMessageResult> {
    const caller = await this.resolve(callerId, signal);
    const { target, status } = await this.startSession({
      sender: fromSession(caller), options, originId: caller.id, inheritedProjectId: caller.projectId,
    }, signal);
    return { sessionId: target.id, title: target.title, provider: target.providerId, status };
  }

  private async send(
    callerId: string, { at, ...args }: SessionToolSendMessageArgs, signal: AbortSignal,
  ): Promise<SessionToolSendMessageResult | SessionToolScheduledMessageResult> {
    const caller = await this.resolve(callerId, signal);
    if (at !== undefined && args.text !== undefined) {
      const { id, title, providerId } = await this.resolveRecipient(args.sessionId, signal);
      this.scheduled.add({
        id: randomUUID(), recipientId: id, at, message: { sender: fromSession(caller), text: args.text },
      });
      return { sessionId: id, title, provider: providerId, status: 'scheduled', at };
    }
    if (args.sessionId === callerId) throw new Error('A session cannot send a message to itself');
    const { target, status } = await this.sendMessage({ sender: fromSession(caller), ...args }, signal);
    return { sessionId: target.id, title: target.title, provider: target.providerId, status };
  }
}
