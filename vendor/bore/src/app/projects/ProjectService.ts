import type { ProjectReader, ProjectMutations, ProjectMemoryOperations, ProjectRecord } from '@/core/types';

import type { ProjectScope, RunLease, StewardChange } from '@/core/types/project';

export interface TaskEvidence {
  isCurrent?():boolean;
  urgent?:boolean;
  schedule?:{start?:string;due?:string;time?:string};
  facts?:{total:number;done:number;risks:number;blocked:number;overdue:number;decision?:string;milestone?:string;question?:string};
  projectId:string;taskId:string;version?:number;project:string;title:string;reason:string;conflict:boolean;
  validate():Promise<()=>boolean>;
}
export type AgendaDay={day:string;scheduled:number;deadlines:number};
export interface ProjectGateway {
  rights?(steward:boolean):import('@/core/types/project').BoreRights;
  includeBrief?():boolean;
  captureRecall?(projectId?:string,path?:string):((input:string,current:()=>boolean)=>Promise<string>)|undefined;
  workspace?(scope:{projectId?:string;path?:string;steward:boolean},request:import('@/core/types/project').WorkspaceRequest,lease:RunLease):Promise<unknown>;
  stewardRead?(signal:AbortSignal,steward?:boolean):Promise<unknown>;
  overview?(id?:string,home?:boolean,patrol?:boolean,calendar?:boolean,weekOffset?:number):Promise<{agenda?:Array<{item:TaskEvidence;start?:string;end?:string;priority?:string;due?:string;time?:string;navigate?:(active:()=>boolean)=>Promise<void>}>;summary?:Awaited<ReturnType<import('./StewardPatrol').PatrolGateway['review']>>;groups?:TaskEvidence[][];total:number;done:number;blocked:number;overdue:number;tip:string;blockedProjects?:string[];actions?:TaskEvidence[];week?:AgendaDay[]}>;
  patrol?:import('./StewardPatrol').PatrolGateway;
  change(projectId:string,path:string,change:StewardChange,lease:RunLease):Promise<unknown>;
  list(): Promise<readonly { projectId: string | null; name: string; path: string }[]>;
  access(): string | null;
  context(projectId: string, path: string,notePath?:string,signal?:AbortSignal): Promise<unknown>;
}

function unavailable(): never {
  throw Error('请在 ZENdian 项目控制台管理项目与工作记忆');
}

/** In-memory picker projection only. The host owns identity, authorization and storage. */
export class ProjectService implements ProjectReader, ProjectMutations, ProjectMemoryOperations {
  private records = new Map<string, ProjectRecord>();
  private readonly listeners = new Set<() => void>();
  private revision = 0;
  private access: string | null = null;

  constructor(private readonly gateway: ProjectGateway) {}

  async refresh() {
    const ticket = ++this.revision;
    const access = this.gateway.access();
    const rows = access ? await this.gateway.list().catch(() => []) : [];
    if (ticket !== this.revision || access !== this.gateway.access()) return;
    const next = new Map<string, ProjectRecord>();
    const ids = new Set<string>(), duplicates = new Set<string>();
    const names = new Set<string>(), shared = new Set<string>();
    for (const {projectId, name} of rows) {
      if (!projectId) continue;
      if (ids.has(projectId)) duplicates.add(projectId);
      if (names.has(name)) shared.add(name);
      ids.add(projectId);
      names.add(name);
    }
    for (const {projectId:id, name, path} of rows) {
      if (!id || duplicates.has(id)) continue;
      next.set(id, Object.freeze({id, name:shared.has(name) ? name+' · '+path : name,
        path, instructions:'', memoryPath:'', isPinned:false, isArchived:false, createdAt:0}));
    }
    const changed = access !== this.access || JSON.stringify([...next]) !== JSON.stringify([...this.records]);
    this.access = access;
    this.records = next;
    if (changed) for (const listener of this.listeners) listener();
  }

  dispose() { this.revision++; this.access = null; this.records.clear(); this.listeners.clear(); }

  list() { return this.access && this.access === this.gateway.access() ? [...this.records.values()] : []; }
  get(id?: string) {
    return id && this.access && this.access === this.gateway.access() ? this.records.get(id) ?? null : null;
  }
  onChanged(listener: () => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  executionMode(steward:boolean){
    const config=this.gateway.patrol?.permissions?.read();
    const rights=this.gateway.rights?.(steward);
    if(!config||!rights)return;
    const locked=!config.allowReadProject||config.scope==='readonly'||(steward&&config.scope!=='all-projects');
    return {mode:rights.mode,legacy:(steward?config.stewardMode:config.boreMode)===undefined,locked};
  }

  async setExecutionMode(steward:boolean,mode:string){
    const state=this.executionMode(steward);
    const policy=this.gateway.patrol?.permissions;
    if(!state||state.locked||!policy||!['readonly','limited','review','unrestricted'].includes(mode))throw Error('权限不可用');
    await policy.set(steward?'stewardMode':'boreMode',mode);
    await this.refresh();
  }

  captureHandoffGrant(): (() => boolean) | null {
    const grant = this.gateway.access();
    return grant && grant === this.access ? () => this.gateway.access() === grant && this.access === grant : null;
  }

  captureScope(id?: string | null,steward=false): ProjectScope {
    const grant=this.gateway.access();
    const rights=this.gateway.rights?.(steward);
    const bound=id?this.get(id)?.path:undefined;
    const lookup=grant && (!id || bound) ? this.gateway.captureRecall?.(id??undefined,bound) : undefined;
    const recall=lookup?(input:string,current:()=>boolean)=>lookup(input,()=>current()&&grant===this.gateway.access()
      && (!id||this.get(id)?.path===bound)):undefined;
    const workspace=async(request:import('@/core/types/project').WorkspaceRequest,lease:RunLease)=>{
      const valid=()=>!!grant && this.gateway.access()===grant && (!id||!!bound&&this.get(id)?.path===bound) && lease.valid();
      if(!valid()||!this.gateway.workspace)throw Error('业务接口不可用或授权已变化');
      const result=await this.gateway.workspace({projectId:id??undefined,path:bound,steward},request,{...lease,valid});
      if(!valid()) throw Error('授权已撤销，请在本地核对执行状态');
      return result;
    };
    if(steward||id==null){
      if(id!=null)throw Error('管家会话不能绑定项目');
      const access=this.gateway.access();
      return Object.freeze({kind:'vault' as const,rights,recall,workspace,dedicatedSteward:steward,stewardRead:async(signal:AbortSignal)=>{
        if(!access||access!==this.gateway.access()||!this.gateway.stewardRead||signal.aborted)throw Error('未获管家读取授权');
        const data=await this.gateway.stewardRead(signal,steward);
        if(access!==this.gateway.access()||signal.aborted)throw Error('管家授权变化');
        return data;
      }});
    }
    const record = this.get(id);
    if (!record?.path) throw Error('项目已失效或未授权，请重新选择');
    const access = this.access;
    const path = record.path;
    const gateway = this.gateway;
    const check = () => {
      if (this.access !== access || this.get(id)?.path !== path) throw Error('项目范围已变化，请重新开始');
    };
    return Object.freeze({kind:'project' as const, rights, recall, workspace:gateway.workspace?workspace:undefined, projectId:id, assertAccess:check,
      brief:gateway.includeBrief?.()?async()=>{
        check();
        const value=await gateway.context(id,path).catch(()=>null) as Record<string,unknown>|null;
        check();
        if(!value)return '摘要暂不可用，先核对项目数据，勿猜测。';
        const {today,deadline,version,status,allowed,currentStage,actions}=value;
        return JSON.stringify({today,deadline,version,status,allowed,currentStage,actions:Array.isArray(actions)?actions.slice(0,3):[]});
      }:undefined, async read(notePath?:string,signal?:AbortSignal) {
      check();
      const value = await gateway.context(id,path,notePath,signal);
      check();
      return value;
    }, change(input:StewardChange,lease:RunLease) {
      check();
      return gateway.change(id,path,input,{...lease,valid:()=>{
        try { check(); return lease.valid(); } catch { return false; }
      }});
    }});
  }

  // Upstream mutation surface remains type-compatible but has no file authority.
  async create(): Promise<never> { return unavailable(); }
  async update(): Promise<never> { return unavailable(); }
  async setPinned(): Promise<never> { return unavailable(); }
  async setArchived(): Promise<never> { return unavailable(); }
  async delete(): Promise<never> { return unavailable(); }
  async readMemory(): Promise<never> { return unavailable(); }
  async saveMemory(): Promise<never> { return unavailable(); }
  async recreateMemory(): Promise<never> { return unavailable(); }
}
