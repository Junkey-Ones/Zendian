import {patrolBatch,type BatchRoute} from './PatrolBatch';
import type {AdviceRoute,AdviceLine} from './Advice';
import type {ProjectGateway,TaskEvidence} from './ProjectService';
import {PatrolAnalysis,type PatrolAdapter,type Budget,type Analysis,type Counts} from './PatrolAnalysis';
import type { App } from 'obsidian';
import { dayOf, nextRun } from '@/core/messaging/RepeatRule';
import { contentDigest } from '@/utils/contentDigest';

type Focus={projectId:string;taskId:string;coordinate:boolean;milestone?:string;date?:string};
type Feedback='read'|'later'|'ignore';
type Receipt={action:Feedback;at:number};
type Source={mtime:number;pathHash:string;digest:string};
type Period=1|6|24;
type Summary = {focus?:Focus;pending:number;overdue:number;riskCount:number};
export type PatrolAccess = {grant:string; cacheScope?:string; canReview:boolean};
export interface PatrolGateway {
  permissions?:{
    read():{scope:string;boreMode?:string;stewardMode?:string;allowReadProject:boolean;allowReadNotes:boolean;
      allowEditNotes:boolean;allowManageTasks:boolean;allowManageProject?:boolean};
    set(key:string,value:string|boolean):Promise<void>;
  };
  decision?(home:string,data:unknown):{text:string;source?:string}|undefined;
  direct?(path:string):boolean;
  openProject?(id:string,taskId:string,authorized:()=>boolean,current:()=>boolean,milestone?:string):Promise<void>;
  caption?(project:unknown,title:unknown):string|undefined;
  permit(): PatrolAccess|null;
  review(): Promise<Summary>;
}
const key='zendian:bore:local-review:v1';
const inFlight=new WeakSet<App>();
const peers=new WeakMap<App,Set<StewardPatrol>>();
const hourly={everyMinutes:60,start:'1970-01-01T00:00:00.000Z'};
type Outcome='changed'|'unchanged'|'denied'|'failed'|'stale'|'missed';
type Entry={at:number;plannedAt:number;status:Outcome;providerCalls:number;scope:'vault';summary?:Summary};
export type PatrolEvent={
  id:string;at:number;plannedAt?:number;status:Outcome|'cancelled';revision?:string;identity?:string;
  counts?:Counts;analysis?:Analysis;grant?:string;
};
type Batch={at?:number;sourceKey?:string;key:string;refs:[string,string,number?][];lines:AdviceLine[]};
type Report={version:1|2;runId?:string;revision?:string;allProjects?:boolean;inputKey?:string;at:number;provider?:string;global:Batch;projects:Batch[];receipt:Analysis};
type State={report?:Report;owner?:string;serial?:number;events?:PatrolEvent[];sequence?:number;grant?:string;counts?:Counts;budget?:Budget;enabled:boolean;cursor?:string;history:Entry[];lastSlot?:number;scheduledFrom?:number;focus?:Focus;revision?:string;period?:Period;identity?:string;source?:Source;feedback?:Record<string,Receipt>};

/** Local review by default. The two explicit model modes share a device lock and journal. */
export class StewardPatrol {
  private state!:State;
  private advice?:{route:AdviceRoute;valid:()=>boolean;signature:string;lines?:AdviceLine[];usage?:string;controller:AbortController};
  private clearAdvice(){
    const old=this.advice;
    this.advice=undefined;
    old?.controller.abort();
    if(old?.lines)for(const notify of this.listeners)notify();
  }
  get adviceStatus(){
    if(this.advice&&!this.advice.valid())this.clearAdvice();
    return this.advice?(this.advice.lines?'AI 短建议 · ':'正在生成 · ')+this.advice.route.provider+(this.advice.usage?' · '+this.advice.usage:''):undefined;
  }
  get remaining(){
    const b=this.state.budget;
    if(!b||b.day<dayOf(new Date()))return 2;
    if(b.halted||b.retryAt>Date.now())return 0;
    return Math.max(0,Math.min(2-b.requests,Math.floor((512-b.tokens)/256)))||0;
  }
  private adviceKey(items:TaskEvidence[]){
    return JSON.stringify(items.slice(0,3).map(({projectId,taskId,version,title,project,reason,conflict,urgent})=>
      [projectId,taskId,version,title,project,reason,conflict,urgent]));
  }
  private reportKey(items:TaskEvidence[]){
    // Scoped views can omit a disambiguating suffix on same-name projects.
    return contentDigest(this.adviceKey(items.slice(0,3).map(item=>({...item,project:''}))));
  }
  private batch(items:TaskEvidence[]):Batch{
    const top=items.slice(0,3);
    return {key:this.reportKey(top),refs:top.map(t=>[t.projectId,t.taskId,t.version]),
      lines:top.map((t,index)=>({index,text:t.conflict?'调整冲突时段':t.reason.startsWith('前置于')?'先完成前置任务':
        t.reason.startsWith('已逾期')?'确认补交时间':t.urgent?'优先安排处理':'安排执行时间'}))};
  }
  reportFor(items:TaskEvidence[],projectId?:string){
    const r=this.state.report,access=this.gateway.permit();
    if(!r||(r.version!==1&&r.version!==2)||!items.length||!access?.canReview||this.stopped||!this.ownsJournal()||
      this.state.grant!==contentDigest(access.cacheScope??access.grant))return;
    const batch=projectId?r.projects.find(b=>b.refs[0]?.[0]===projectId):r.global;
    if(!this.fresh() && !(projectId && batch?.sourceKey && this.verifiedGroups.has(batch.sourceKey)
      && dayOf(new Date(r.at))===dayOf(new Date())))return;
    if(!batch||batch.key!==this.reportKey(items)||items.some(t=>t.isCurrent&&!t.isCurrent())||!batch.lines.length)return;
    const ai=(!projectId||!!r.allProjects)&&!!r.provider;
    return {runId:r.runId,revision:r.revision,lines:batch.lines,at:batch.at??r.at,ai,provider:ai?r.provider:undefined,receipt:r.receipt};
  }
  adviceFor(items:TaskEvidence[]){
    if(this.adviceStatus&&this.advice?.signature===this.adviceKey(items))return this.advice.lines;
    const report=this.reportFor(items);
    return report?.ai?report.lines:undefined;
  }
  async previewAdvice(route:AdviceRoute){
    const access=this.gateway.permit();
    const day=dayOf(new Date()),epoch=this.sourceEpoch,owner=this.ownerKey();
    if(!access?.canReview||!this.overview||this.selectedAnalysis||this.adviceStatus)throw Error();
    const live=()=>!this.stopped&&this.sourceEpoch===epoch&&owner===this.ownerKey()&&route.valid()&&
      this.gateway.permit()?.grant===access.grant&&!!this.gateway.permit()?.canReview&&day===dayOf(new Date());
    const read=async()=>{
      if(!live())throw Error();
      const items=(await this.overview!()).actions?.slice(0,3)??[];
      if(!live()||items.length<2||items.some(a=>!a.version||typeof a.urgent!=='boolean')||
        new Set(items.map(a=>JSON.stringify([a.projectId,a.taskId]))).size!==items.length)throw Error();
      return items;
    };
    const serial=this.state.serial;
    const items=await read();
    const signature=this.adviceKey(items);
    const body=route.preview(items);
    let consumed=false;
    return {body,generate:async()=>{
      if(consumed||!live()||this.selectedAnalysis||this.adviceStatus||this.pending)throw Error();
      consumed=true;
      const controller=new AbortController();
      const valid=()=>!controller.signal.aborted&&live();
      const session:NonNullable<StewardPatrol['advice']>={route,signature,controller,valid};
      this.advice=session;
      const run=async()=>{
        this.reload();
        if(serial!==this.state.serial)throw Error();
        const fresh=await read();
        const checks=await Promise.all(fresh.map(a=>a.validate()));
        if(!valid()||!checks.every(check=>check())||signature!==this.adviceKey(fresh)||
          JSON.stringify(body)!==JSON.stringify(route.preview(fresh))||!this.remaining)throw Error();
        const prior=this.state.budget;
        const used=prior&&prior.day>=day?prior:{day,requests:0,tokens:0,failures:0,retryAt:0};
        if(![used.requests,used.tokens,used.failures,used.retryAt].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
        const budget={...used,requests:used.requests+1,tokens:used.tokens+256};
        this.save({...this.state,budget});
        if(!valid()||!checks.every(check=>check()))throw Error();
        let timeout=false;
        const timer=window.setTimeout(()=>{timeout=true;controller.abort();},15000);
        try{
          const result=await Promise.race([route.suggest(fresh,controller.signal),
            new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error()),{once:true}))]);
          if(!valid()||!checks.every(check=>check())||signature!==this.adviceKey(await read())||!valid())throw Error();
          session.valid=()=>valid()&&this.ownsJournal()&&checks.every(check=>check());
          session.lines=result.lines;
          session.usage='输入 '+result.input+' / 输出 '+result.output+' token';
          return session.usage;
        }catch(error){
          if((timeout||!controller.signal.aborted)&&this.ownsJournal())this.save({...this.state,budget:{...budget,halted:true}});
          throw error;
        }finally{window.clearTimeout(timer);}
      };
      try{return await this.locked(run);}
      finally{
        if(this.advice===session&&!session.lines)this.clearAdvice();
        for(const notify of this.listeners)notify();
      }
    }};
  }
  private analysis=new PatrolAnalysis();
  private activeSlot?:{at:number;plannedAt?:number};
  private reminder?:number;
  private listeners=new Set<()=>void>();
  subscribe(listener:()=>void){
    this.listeners.add(listener);
    this.scheduleReminder();
    return ()=>{this.listeners.delete(listener);this.scheduleReminder();};
  }
  private scheduleReminder(){
    window.clearTimeout(this.reminder);
    if(this.stopped||!this.listeners.size)return;
    const now=Date.now();
    const next=Math.min(...Object.values(this.state.feedback??{}).filter(r=>r.action==='later')
      .map(r=>r.at+3600000).filter(at=>at>now));
    if(Number.isFinite(next))this.reminder=window.setTimeout(()=>{
      this.scheduleReminder();
      for(const notify of this.listeners)notify();
    },next-now);
  }
  // Explicit, session-only. No default adapter or provider discovery.
  get selectedAnalysis(){
    const access=this.gateway.permit();
    return this.analysis.selectionFor(access?.canReview?access.grant:undefined);
  }
  private attachContext(groups:TaskEvidence[][],scan:Awaited<ReturnType<StewardPatrol['scan']>>){
    return groups.map(group=>group.map(item=>{
      if(scan.duplicates.has(item.projectId))throw Error('重复项目');
      return {...item,facts:item.facts&&{...item.facts,...scan.context.get(item.projectId)}};
    }));
  }
  // Recheck exact home digests even for equal mtime/size. Reuse only today's matched AI groups.
  private groupKey(scan:Awaited<ReturnType<StewardPatrol['scan']>>,id:string,key:string){
    return contentDigest(JSON.stringify([dayOf(new Date()),scan.sources.get(id),scan.context.get(id)?.decision,key]));
  }
  private delta(groups:TaskEvidence[][],scan:Awaited<ReturnType<StewardPatrol['scan']>>,provider:string,grant:string){
    const previous=this.state.report;
    const eligible=previous?.allProjects&&previous.provider===provider&&this.state.grant===contentDigest(grant);
    const pending:TaskEvidence[][]=[];
    const slots=groups.map(group=>{
      const id=group[0].projectId;
      const sourceKey=this.groupKey(scan,id,this.reportKey(group));
      const cached=eligible&&previous.projects.find(row=>row.sourceKey===sourceKey);
      if(cached)return {sourceKey,cached,position:-1};
      return {sourceKey,cached:undefined,position:pending.push(group)-1};
    });
    return {pending,slots};
  }
  async previewBatch(route:BatchRoute){
    const access=this.gateway.permit(),epoch=this.sourceEpoch,owner=this.ownerKey();
    if(!this.overview||!access?.canReview||this.selectedAnalysis||this.adviceStatus||this.running)throw Error();
    const live=()=>!this.stopped&&route.valid()&&epoch===this.sourceEpoch&&owner===this.ownerKey()&&
      this.gateway.permit()?.grant===access.grant&&!!this.gateway.permit()?.canReview;
    const scan=await this.scan(live);
    const view=await this.overview(undefined,false,true);
    const groups=this.attachContext(view.groups??[],scan);
    const items=view.actions?.slice(0,3)??[];
    if(!live()||!groups.length)throw Error();
    const {pending}=this.delta(groups,scan,route.provider,access.cacheScope??access.grant);
    const {prompt}=patrolBatch(items,pending);
    let consumed=false;
    return {prompt,enable:(once=false)=>{
      if(consumed||!live()||this.running||this.selectedAnalysis||this.adviceStatus||!this.remaining)throw Error();
      consumed=true;
      const batch:BatchRoute={...route,execute:(input,signal,authorized,start)=>{
        if(once&&prompt!==patrolBatch(input.items,input.projects).prompt)throw Error('预览已过期');
        return route.execute(input,signal,authorized,start);
      }};
      this.selectAnalysis({provider:route.provider,valid:route.valid,batch});
      if(once)return this.run().finally(()=>{if(this.analysis.batch===batch)this.selectAnalysis();});
    }};
  }
  async preview(){
    const grant=this.gateway.permit();
    if(!grant?.canReview)throw Error();
    const counts=await this.gateway.review();
    if(this.gateway.permit()?.grant!==grant.grant||!this.gateway.permit()?.canReview)throw Error();
    const previous=this.state.grant===contentDigest(grant.cacheScope??grant.grant)?this.state.counts:undefined;
    return {pending:counts.pending-(previous?.pending??0),overdue:counts.overdue-(previous?.overdue??0),
      riskCount:counts.riskCount-(previous?.riskCount??0)};
  }
  selectAnalysis(adapter?:PatrolAdapter,requests?:number,tokens?:number){
    const access=this.gateway.permit();
    this.clearAdvice();
    this.analysis.select(adapter,access?.canReview?access.grant:undefined,requests,tokens);
  }
  private append(state:State,event:Omit<PatrolEvent,'id'>){
    const sequence=(state.sequence??0)+1;
    const id='patrol-'+event.at+'-'+sequence;
    return {...state,sequence,events:[...(state.events??[]),{...event,id}].slice(-48)};
  }
  private sourceEpoch=0;
  private verified?:string;
  private verifiedGroups=new Set<string>();
  private notes=new Set<string>();
  watchesDecision(path:string){return this.notes.has(path);}
  private fresh(){
    return (!this.gateway.decision || !!this.verified && this.verified===this.state.revision)
      && this.state.cursor===this.fingerprint(true);
  }
  // Cold journal recovery never selects a provider or runs a scheduled review.
  private restoreEvidence(){
    const access=this.gateway.permit(),revision=this.state.revision,epoch=this.sourceEpoch;
    if(!this.gateway.decision||!access?.canReview||!revision||
      this.state.grant!==contentDigest(access.cacheScope??access.grant))return;
    const valid=()=>!this.stopped&&epoch===this.sourceEpoch&&this.ownsJournal()&&this.state.revision===revision&&
      this.gateway.permit()?.grant===access.grant;
    void this.scan(valid).then(scan=>{
      if(valid()){
        if(scan.revision===revision)this.verified=revision;
        for(const group of this.state.report?.projects??[]){
          const id=group.refs[0]?.[0];
          if(id&&!scan.duplicates.has(id)&&scan.sources.has(id)&&group.sourceKey===this.groupKey(scan,id,group.key))
            this.verifiedGroups.add(group.sourceKey);
        }
        for(const notify of this.listeners)notify();
      }
    }).catch(()=>{ /* Unverified reports remain hidden. */ });
  }
  invalidate(revoke=false){
    this.clearAdvice();
    this.sourceEpoch++;
    this.verified=undefined;
    this.verifiedGroups.clear();
    if(revoke)this.notes.clear();
    if(!revoke)this.restoreEvidence();
    this.analysis.cancel();
    if(revoke){
      this.generation++;
      this.reload();
      for(const peer of peers.get(this.app)??[])peer.selectAnalysis();
      this.state={...this.state,
        events:this.state.events?.map(({id,at,status,plannedAt,analysis})=>({id,at,status,plannedAt,
          analysis:analysis && {calls:analysis.calls,reason:analysis.reason}})),
        report:undefined,feedback:undefined,identity:undefined,grant:undefined,focus:undefined,source:undefined,revision:undefined,counts:undefined,
        history:this.state.history.map(entry=>({...entry,summary:undefined}))};
      for(const listener of this.listeners)listener();
      this.save(this.state);
    }else for(const listener of this.listeners)listener();
  }
  messages(botId?:string){
    if(!this.ownsJournal() || (botId && this.owner && botId!==this.owner()))return [];
    const access=this.gateway.permit();
    const grant=access?.canReview?contentDigest(access.cacheScope??access.grant):undefined;
    const latest=this.state.events?.slice().reverse().find(e=>e.revision);
    return (this.state.events??[]).map(event=>{
      const {id,at,status,plannedAt}=event;
      const current=!this.stopped && event===latest && !!grant && grant===event.grant && !!event.revision && event.revision===this.state.revision && this.fresh();
      const receipt=this.state.feedback?.[event.identity??event.id];
      const action=receipt?.action==='later'&&Date.now()>=receipt.at+3600000?undefined:receipt?.action;
      return {id,at,status,plannedAt,current,epoch:current?this.sourceEpoch:0,action,calls:event.analysis?.calls??0,usage:event.analysis?.usage,reason:event.analysis?.reason};
    });
  }
  async evidence(id:string){
    const row=this.state.events?.find(e=>e.id===id);
    const access=this.gateway.permit();
    const epoch=this.sourceEpoch;
    if(!this.messages().some(e=>e.id===id&&e.current)||!row?.revision||!access?.canReview||row.grant!==contentDigest(access.cacheScope??access.grant))return;
    const authorized=()=>this.ownsJournal() && !this.stopped && epoch===this.sourceEpoch && this.state.revision===row.revision &&
      this.gateway.permit()?.grant===access.grant && !!this.gateway.permit()?.canReview;
    const valid=()=>authorized() && this.state.cursor===this.fingerprint(true);
    if(!valid()||(await this.scan(authorized)).revision!==row.revision||!valid())return;
    const item=await this.suggestion();
    if(!valid()||(await this.scan(authorized)).revision!==row.revision||!valid())return;
    const feedback=async(action:Feedback)=>{
      if(!valid()||(await this.scan(authorized)).revision!==row.revision||!valid())throw Error('建议已失效');
      if(item)await item.feedback(action);
      else this.remember(row.identity??id,action);
    };
    return {item,feedback,counts:row.counts,ranking:row.analysis?.ranking,revision:row.revision,version:this.state.source?.mtime,valid};
  }
  cancel(){
    this.clearAdvice();
    this.generation++;
    this.analysis.cancel();
    const slot=this.activeSlot;
    this.activeSlot=undefined;
    if(slot&&this.ownsJournal())this.save(this.append({...this.state,lastSlot:slot.plannedAt??this.state.lastSlot},{...slot,status:'cancelled'}));
  }
  private timer?:number;
  private pending?:Promise<Entry|undefined>;
  private generation=0;
  private stopped=false;
  private resumed=false;

  constructor(private readonly app:App,private readonly gateway:PatrolGateway,private readonly owner?:()=>string|undefined,private readonly overview?:ProjectGateway['overview'],readonly batchRoute?:()=>BatchRoute|undefined) {
    this.reload();
    const group=peers.get(app)??new Set<StewardPatrol>();
    group.add(this);
    peers.set(app,group);
    this.restoreEvidence();
  }
  reconcileOwner(){
    if(this.stopped || this.state.owner===this.ownerKey())return false;
    this.generation++;
    this.analysis.select();
    this.reload();
    this.invalidate();
    return true;
  }
  private ownerKey(){
    const id=this.owner?.();
    return id?contentDigest(id):this.owner?'unbound':undefined;
  }
  private ownsJournal(){
    return this.state.owner===this.ownerKey() && this.state.serial===(this.app.loadLocalStorage(key) as State|null)?.serial;
  }
  private reload(){
    const stored=this.app.loadLocalStorage(key) as State|null;
    this.state=stored && typeof stored.enabled==='boolean' && Array.isArray(stored.history)
      ? stored : {enabled:false,history:[]};
    const owner=this.ownerKey();
    if(this.state.owner!==owner){
      // A device schedule and daily spend survive rotation. Never adopt legacy or another bot's evidence.
      const {enabled,period,lastSlot,scheduledFrom,budget,serial,sequence}=this.state;
      this.state={owner,enabled,period,lastSlot,scheduledFrom,budget,serial,sequence,history:[]};
    }
  }

  get enabled(){return this.state.enabled;}
  get period():Period {return this.state.period===6||this.state.period===24?this.state.period:1;}
  resetSchedule(){
    this.analysis.select();
    this.reload();
    if(this.stopped||!this.gateway.permit())throw Error('无权更改计划');
    this.save({...this.state,enabled:false,period:1,scheduledFrom:undefined});
    this.cancel();
    window.clearTimeout(this.timer);
    this.timer=undefined;
  }
  setPeriod(period:Period){
    this.reload();
    if(this.stopped || ![1,6,24].includes(period) || !this.gateway.permit()) throw Error('无权更改计划');
    this.cancel();
    this.save({...this.state,period,scheduledFrom:this.enabled?Date.now():undefined});
    window.clearTimeout(this.timer);
    this.timer=undefined;
    this.start();
  }
  get nextAt(){ return this.enabled?nextRun({...hourly,everyMinutes:this.period*60}).getTime():undefined; }
  get running(){return !!this.pending;}
  history(){
    if(!this.ownsJournal())return [];
    const access=this.gateway.permit();
    const current=access?.canReview && this.state.grant===contentDigest(access.cacheScope??access.grant) && this.fresh();
    return structuredClone(this.state.history.map(row=>current&&row===this.state.history.at(-1)?row:{...row,summary:undefined}));
  }
  currentFocus(){
    const access=this.gateway.permit();
    if(!this.ownsJournal() || this.stopped || !this.state.focus || !access?.canReview) return;
    if(this.state.grant!==contentDigest(access.cacheScope??access.grant)||!this.fresh()) return;
    const id=this.state.identity;
    if(!id) return;
    const receipt=this.state.feedback?.[id];
    if(receipt?.action==='ignore'||(receipt?.action==='later' && Date.now()<receipt.at+3600000)) return;
    return {...this.state.focus,unread:receipt?.action!=='read'};
  }
  private async readHome(file:import('obsidian').TFile){
    if(this.gateway.direct?.(file.path)===false)throw Error('来源不可用');
    const raw=await this.app.vault.read(file);
    if(this.gateway.direct?.(file.path)===false)throw Error('来源已变化');
    return raw;
  }
  private async checkSource(valid:()=>boolean){
    const source=this.state.source;
    if(!source || !valid()) return false;
    const file=this.app.vault.getFiles().find(f=>f.extension==='home' && contentDigest(f.path)===source.pathHash);
    if(!file || !valid()) return false;
    const raw=await this.readHome(file);
    return valid() && contentDigest(raw)===source.digest ? raw : false;
  }
  private remember(id:string,action:Feedback){
    const recent=Object.entries(this.state.feedback??{}).filter(([key])=>key!==id).slice(-47);
    this.save({...this.state,feedback:{...Object.fromEntries(recent),[id]:{action,at:Date.now()}}});
  }
  async suggestion(){
    const grant=this.gateway.permit();
    const epoch=this.sourceEpoch;
    const {identity:id,cursor,revision}=this.state;
    if(!grant?.canReview || !id || !this.currentFocus()) return;
    const valid=()=>epoch===this.sourceEpoch && !this.stopped && this.gateway.permit()?.grant===grant.grant &&
      this.state.identity===id && cursor===this.state.cursor && revision===this.state.revision && !!this.currentFocus();
    const verify=()=>this.checkSource(valid);
    const raw=await verify();
    if(!raw || !valid()) return;
    const focus=this.currentFocus();
    if(!focus) return;
    const data=JSON.parse(raw);
    const entries=focus.milestone?data.timeline?.milestones:data.tasks;
    const match=entries?.find((row:{id:string})=>row.id===focus.taskId);
    if(data.projectId!==focus.projectId || !match || match.completed) return;
    const caption=this.gateway.caption?.(data.name,focus.milestone?match.name:match.text);
    return {focus,caption,valid,navigate:this.navigation(),feedback:async(action:Feedback)=>{
      if(!await verify() || !valid()) throw Error('建议已失效');
      this.remember(id,action);
    }};
  }
  navigation(){
    const focus=this.currentFocus();
    const {cursor,revision}=this.state;
    const grant=this.gateway.permit();
    const epoch=this.sourceEpoch;
    const open=this.gateway.openProject;
    if(!focus || !grant?.canReview || !cursor || !open) return;
    const authorized=()=>epoch===this.sourceEpoch && this.ownsJournal() && !this.stopped && !!this.gateway.permit()?.canReview && this.gateway.permit()?.grant===grant.grant;
    const current=()=>authorized() && this.state.revision===revision && this.state.cursor===cursor && this.state.focus?.projectId===focus.projectId &&
      this.state.focus.taskId===focus.taskId && this.fingerprint(true)===cursor;
    return async()=>{
      if(!this.currentFocus() || !await this.checkSource(current) || !current())
        throw Error('建议已失效');
      await open(focus.projectId,focus.taskId,authorized,current,focus.milestone);
    };
  }
  start(){
    if(this.stopped||!this.enabled||this.timer!==undefined) return;
    let planned=this.nextAt!;
    // On reopen consider just the most recent scheduled slot, never replay a backlog.
    if(!this.resumed){
      this.resumed=true;
      const previous=planned-this.period*3600000;
      if(this.state.scheduledFrom!==undefined && previous>Math.max(this.state.scheduledFrom,this.state.lastSlot??0))
        planned=previous;
    }
    this.timer=window.setTimeout(()=>{
      this.timer=undefined;
      void this.run(planned).catch(()=>this.stop()).finally(()=>this.start());
    },Math.max(1,planned-Date.now()));
  }
  setEnabled(enabled:boolean){
    this.reload();
    if(this.stopped) return;
    if(enabled&&!this.gateway.permit()) throw Error('需要全库项目读取授权');
    this.cancel();
    window.clearTimeout(this.timer);
    this.timer=undefined;
    this.save({...this.state,enabled,scheduledFrom:enabled?Date.now():undefined});
    this.start();
  }
  stop(){
    peers.get(this.app)?.delete(this);
    this.analysis.select();
    this.stopped=true;
    window.clearTimeout(this.reminder);
    this.listeners.clear();
    this.cancel();
    window.clearTimeout(this.timer);
    this.timer=undefined;
  }
  run(plannedAt?:number):Promise<Entry|undefined>{
    if(this.stopped || (plannedAt!==undefined&&(!this.enabled||plannedAt<=(this.state.lastSlot??0)))) return Promise.resolve(undefined);
    if(this.pending) return this.pending;
    this.activeSlot={at:Date.now(),plannedAt};
    const generation=this.generation;
    const owner=this.ownerKey();
    this.pending=Promise.resolve().then(()=>this.exclusive(generation,owner,plannedAt)).finally(()=>{this.pending=undefined;this.activeSlot=undefined;});
    return this.pending;
  }

  private async exclusive(generation:number,owner:string|undefined,slot?:number){
    const inspect=async()=>{
      if(this.stopped || this.generation!==generation || this.ownerKey()!==owner)return;
      this.reload();
      if(slot!==undefined && (!this.enabled || slot<=(this.state.lastSlot??0) || slot%(this.period*3600000)!==0 || slot<=(this.state.scheduledFrom??0))) return;
      return this.inspect(generation,slot);
    };
    return this.locked(inspect);
  }
  private async locked<T>(inspect:()=>Promise<T>){
    // Browser locks are shared by windows of this local profile, never by remote devices.
    if(navigator.locks) return navigator.locks.request(key,inspect);
    if(inFlight.has(this.app)) return;
    inFlight.add(this.app);
    try{return await inspect();}finally{inFlight.delete(this.app);}
  }

  private save(state:State){
    if(!this.ownsJournal()) throw Error('巡检记录已变化');
    state={...state,serial:(state.serial??0)+1};
    this.app.saveLocalStorage(key,state);
    if((this.app.loadLocalStorage(key) as State|null)?.serial!==state.serial)throw Error('巡检记录未保存');
    this.state=state;
    for(const peer of peers.get(this.app)??[]){
      if(peer===this)continue;
      peer.generation++;
      peer.reload();
      peer.invalidate();
      peer.scheduleReminder();
    }
    this.scheduleReminder();
    for(const notify of this.listeners)notify();
  }
  private fingerprint(canReview:boolean){
    const rows=this.app.vault.getFiles().filter(f=>f.extension==='home')
      .map(f=>[f.path,f.stat.mtime,f.stat.size]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    return contentDigest(JSON.stringify([dayOf(new Date()),canReview,rows]));
  }
  // Hash project homes only. Neither the source text nor names are persisted.
  private async scan(valid:()=>boolean,verifyOnly=false){
    const hashes:string[]=[];
    const context=new Map<string,{decision?:string;question?:string;milestone?:string}>();
    const tasks=new Map<string,string>();
    const seenTasks=new Set<string>();
    const sources=new Map<string,Source>();
    const milestones:Focus[]=[];
    const today=dayOf(new Date());
    const horizon=new Date();
    horizon.setDate(horizon.getDate()+6);
    const ids=new Set<string>(),duplicates=new Set<string>();
    for(const file of this.app.vault.getFiles()){
      if(file.extension!=='home'||file.path.startsWith('ZENdian-project-staging-')) continue;
      if(!valid()) throw Error('授权失效');
      const raw=await this.readHome(file);
      if(!valid()) throw Error('授权失效');
      const digest=contentDigest(raw);
      hashes.push(contentDigest(JSON.stringify([file.path,digest])));
      if(verifyOnly&&!this.gateway.decision)continue;
      const data=JSON.parse(raw);
      const id=data.projectId;
      if(typeof id!=='string'||!id) continue;
      if(ids.has(id)) duplicates.add(id);
      ids.add(id);
      if(data.archived || data.status==='archived') continue;
      const caption=(text:unknown)=>this.gateway.caption?.('',text);
      const decision=this.gateway.decision?.(file.path,data);
      if(decision?.source)this.notes.add(decision.source);
      const evidence=contentDigest(JSON.stringify([file.path,decision?.text]));
      if(this.gateway.decision)hashes.push(evidence);
      if(verifyOnly)continue;
      const question=Array.isArray(data.researchQuestions)?data.researchQuestions.find((q:{status:string})=>q?.status==='open'||q?.status==='verifying'):undefined;
      const next=Array.isArray(data.timeline?.milestones)?data.timeline.milestones.filter((m:{completed:boolean;date:string})=>!m?.completed&&typeof m?.date==='string')
        .sort((a:{date:string},b:{date:string})=>a.date.localeCompare(b.date))[0]:undefined;
      context.set(id,{decision:caption(decision?.text),question:caption(question?.text),
        milestone:next&&caption(next.name+' '+next.date)});
      sources.set(id,{mtime:file.stat.mtime,pathHash:contentDigest(file.path),digest});
      for(const task of data.tasks??[]){
        const taskKey=JSON.stringify([id,task.id]);
        if(seenTasks.has(taskKey)){tasks.delete(taskKey);continue;}
        seenTasks.add(taskKey);
        if(!task.completed) tasks.set(taskKey,contentDigest(JSON.stringify([
          task.text,task.priority,task.due,task.startDate,task.state,task.requires,task.dueTime
        ])));
      }
      if(!/^[\w.:-]{1,128}$/.test(id)) continue;
      for(const m of data.timeline?.milestones??[]){
        if(!m.completed && typeof m.id==='string' && /^[\w.:-]{1,128}$/.test(m.id) &&
           typeof m.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(m.date) &&
           m.date<=dayOf(horizon) && dayOf(new Date(m.date+'T12:00:00'))===m.date)
          milestones.push({projectId:id,taskId:m.id,milestone:m.id,date:m.date,coordinate:true});
      }
    }
    const milestone=milestones.filter(m=>!duplicates.has(m.projectId))
      .sort((a,b)=>a.date!.localeCompare(b.date!)||a.projectId.localeCompare(b.projectId)||a.taskId.localeCompare(b.taskId))[0];
    return {revision:contentDigest(JSON.stringify([today,hashes.sort()])),tasks,duplicates,milestone,sources,context};
  }
  private async inspect(generation:number,plannedAt?:number){
    const epoch=this.sourceEpoch;
    const active=()=>this.ownsJournal() && !this.stopped && generation===this.generation;
    if(!active()) return;
    const at=Date.now();
    let report:Report|undefined;
    const record=(status:Outcome,cursor?:string,summary?:Summary,revision?:string,identity?:string,source?:Source,analysis?:Analysis)=>{
      if(!active()) return;
      // Only the latest recommendation survives. History contains counts alone.
      const focus=summary?.focus;
      const counts=summary && {pending:summary.pending,overdue:summary.overdue,riskCount:summary.riskCount};
      const row:Entry={at,plannedAt:plannedAt??at,status,scope:'vault',providerCalls:analysis?.calls??0,...(counts?{summary:counts}:{})};
      const stamp=grant?.canReview?contentDigest(grant.cacheScope??grant.grant):undefined;
      const next={...this.state,...(cursor?{cursor,focus,revision,identity,source,report,grant:stamp,counts}:{}),
        ...(plannedAt!==undefined?{lastSlot:plannedAt}:{}),history:[...this.state.history,row].slice(-48)};
      this.activeSlot=undefined;
      this.save(status==='unchanged'?next:this.append(next,{at,plannedAt,status,revision,identity,counts,analysis,grant:stamp}));
      return row;
    };
    const grant=this.gateway.permit();
    if(plannedAt!==undefined && at-plannedAt>600000) return record('missed');
    if(!grant) return record('denied');
    try {
      const cursor=this.fingerprint(grant.canReview);
      const allowed=()=>active() && this.gateway.permit()?.grant===grant.grant && this.gateway.permit()?.canReview===grant.canReview;
      const scan=grant.canReview?await this.scan(allowed):undefined;
      if(!allowed()) return record('denied');
      if(epoch!==this.sourceEpoch||cursor!==this.fingerprint(grant.canReview)) return record('stale');
      const whole=this.analysis.batch;
      const route=whole??this.analysis.route;
      const currentRoute=()=>route===(this.analysis.batch??this.analysis.route);
      const previousReport=this.state.report;
      const needsReport=this.overview&&(!previousReport||route&&(previousReport.provider!==route.provider||cursor!==this.state.cursor)&&
        previousReport.global.refs.length>=(whole?1:2)&&this.remaining>0);
      if(scan && !needsReport && this.state.grant===contentDigest(grant.cacheScope??grant.grant) && scan.revision===this.state.revision && (!this.state.focus || this.state.source)){
        this.verified=scan.revision;
        if(cursor!==this.state.cursor) this.save({...this.state,cursor,
          source:this.state.focus?scan.sources.get(this.state.focus.projectId):undefined});
        return record('unchanged');
      }
      if(!scan && cursor===this.state.cursor) return record('unchanged');
      const view=grant.canReview?await this.overview?.(undefined,false,true):undefined;
      const summary=grant.canReview?view?.summary??await this.gateway.review():undefined;
      if(!active()) return;
      if(!allowed()) return record('denied');
      if(epoch!==this.sourceEpoch||cursor!==this.fingerprint(grant.canReview)) return record('stale');
      if(!scan || !summary) return record('changed',cursor);
      const decision=summary.focus;
      const task=decision && scan.tasks.get(JSON.stringify([decision.projectId,decision.taskId]));
      const focus=decision && task && !scan.duplicates.has(decision.projectId) ? decision : scan.milestone;
      const identity=focus && contentDigest(JSON.stringify([focus,focus.milestone?null:task]));
      const source=focus && scan.sources.get(focus.projectId);
      if(source){
        const file=this.app.vault.getFiles().find(f=>f.extension==='home' && contentDigest(f.path)===source.pathHash);
        if(!file || !allowed() || contentDigest(await this.readHome(file))!==source.digest) return record('stale');
        if(!allowed()) return record('denied');
        if(cursor!==this.fingerprint(true)) return record('stale');
      }
      const verify=async()=>epoch===this.sourceEpoch && allowed() && (await this.scan(allowed,true)).revision===scan.revision && epoch===this.sourceEpoch &&
        allowed() && cursor===this.fingerprint(true);
      if(!currentRoute())return record('stale');
      const items=view?.actions?.slice(0,3)??[];
      const global=this.batch(items);
      const projects=this.attachContext(view?.groups??[],scan);
      if(route&&items.length>=2){
        if(items.some(t=>!t.version||typeof t.urgent!=='boolean')||
          new Set(items.map(t=>JSON.stringify([t.projectId,t.taskId]))).size!==items.length)return record('stale');
        const checks=await Promise.all(items.map(t=>t.isCurrent??t.validate()));
        if(!checks.every(check=>check())||!currentRoute())return record('stale');
      }
      const delta=whole?this.delta(projects,scan,whole.provider,grant.cacheScope??grant.grant):undefined;
      const key=contentDigest(JSON.stringify([dayOf(new Date()),route?.provider,global.key,delta?.slots.map(slot=>slot.sourceKey)]));
      const reuse=route&&(!whole||previousReport?.inputKey===key)&&previousReport?.provider===route.provider&&previousReport.global.key===global.key&&
        this.state.grant===contentDigest(grant.cacheScope??grant.grant)&&dayOf(new Date(previousReport.at))===dayOf(new Date());
      const {lines,projectLines,...analysis}:Analysis=reuse?{calls:0,reason:'cached',lines:previousReport.global.lines,projectLines:previousReport.allProjects?previousReport.projects.map(p=>p.lines):undefined}:await this.analysis.run(dayOf(new Date()),grant.grant,summary,
        this.state.grant===contentDigest(grant.cacheScope??grant.grant)?this.state.counts:undefined,this.state.budget,verify,
        ()=>allowed()&&epoch===this.sourceEpoch&&cursor===this.fingerprint(true),
        budget=>{if(active())this.save({...this.state,budget});},{items,key,projects:delta?.pending??projects});
      if(!active())return;
      if(!allowed())return record('denied',undefined,undefined,undefined,undefined,undefined,analysis);
      if(analysis.reason==='stale'||epoch!==this.sourceEpoch||cursor!==this.fingerprint(true)||!await verify())
        return record('stale',undefined,undefined,undefined,undefined,undefined,analysis);
      if(!allowed())return record('denied');
      if(!currentRoute()&&analysis.calls)return record('stale',undefined,undefined,undefined,undefined,undefined,analysis);
      if(view&&currentRoute()){
        report={version:2,runId:reuse?previousReport!.runId:'patrol-'+at+'-'+((this.state.sequence??0)+1),
          revision:scan.revision,allProjects:!!projectLines,inputKey:key,at:reuse?previousReport!.at:Date.now(),provider:lines?route?.provider:undefined,
          global:lines?{...global,lines}:global,projects:projects.map((group,i)=>{
            const slot=delta?.slots[i];
            if(!slot||!projectLines)return this.batch(group);
            return slot.cached??{...this.batch(group),at:Date.now(),sourceKey:slot.sourceKey,lines:projectLines[slot.position]};
          }),
          receipt:reuse?previousReport!.receipt:analysis};
      }
      this.verifiedGroups.clear();
      this.verified=scan.revision;
      return record('changed',cursor,{...summary,focus},scan.revision,identity,source,analysis);
    } catch { return record(this.gateway.permit()?.grant===grant.grant?'failed':'denied'); }
  }
}
