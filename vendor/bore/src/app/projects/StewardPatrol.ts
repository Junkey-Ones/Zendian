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
export type PatrolAccess = {grant:string; canReview:boolean};
export interface PatrolGateway {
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
type State={owner?:string;serial?:number;events?:PatrolEvent[];sequence?:number;grant?:string;counts?:Counts;budget?:Budget;enabled:boolean;cursor?:string;history:Entry[];lastSlot?:number;scheduledFrom?:number;focus?:Focus;revision?:string;period?:Period;identity?:string;source?:Source;feedback?:Record<string,Receipt>};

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
  adviceFor(items:TaskEvidence[]){
    if(this.adviceStatus&&this.advice?.signature===this.adviceKey(items))return this.advice.lines;
    return undefined;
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
  async preview(){
    const grant=this.gateway.permit();
    if(!grant?.canReview)throw Error();
    const counts=await this.gateway.review();
    if(this.gateway.permit()?.grant!==grant.grant||!this.gateway.permit()?.canReview)throw Error();
    const previous=this.state.grant===contentDigest(grant.grant)?this.state.counts:undefined;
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
  invalidate(revoke=false){
    this.clearAdvice();
    this.sourceEpoch++;
    this.analysis.cancel();
    if(revoke){
      this.generation++;
      this.reload();
      for(const peer of peers.get(this.app)??[])peer.selectAnalysis();
      this.state={...this.state,
        events:this.state.events?.map(({id,at,status,plannedAt,analysis})=>({id,at,status,plannedAt,
          analysis:analysis && {calls:analysis.calls,reason:analysis.reason}})),
        feedback:undefined,identity:undefined,grant:undefined,focus:undefined,source:undefined,revision:undefined,counts:undefined,
        history:this.state.history.map(entry=>({...entry,summary:undefined}))};
      for(const listener of this.listeners)listener();
      this.save(this.state);
    }else for(const listener of this.listeners)listener();
  }
  messages(botId?:string){
    if(!this.ownsJournal() || (botId && this.owner && botId!==this.owner()))return [];
    const access=this.gateway.permit();
    const grant=access?.canReview?contentDigest(access.grant):undefined;
    const latest=this.state.events?.slice().reverse().find(e=>e.revision);
    return (this.state.events??[]).map(event=>{
      const {id,at,status,plannedAt}=event;
      const current=!this.stopped && event===latest && !!grant && grant===event.grant && !!event.revision && event.revision===this.state.revision;
      const receipt=this.state.feedback?.[event.identity??event.id];
      const action=receipt?.action==='later'&&Date.now()>=receipt.at+3600000?undefined:receipt?.action;
      return {id,at,status,plannedAt,current,epoch:current?this.sourceEpoch:0,action,calls:event.analysis?.calls??0,usage:event.analysis?.usage,reason:event.analysis?.reason};
    });
  }
  async evidence(id:string){
    const row=this.state.events?.find(e=>e.id===id);
    const access=this.gateway.permit();
    const epoch=this.sourceEpoch;
    if(!this.messages().some(e=>e.id===id&&e.current)||!row?.revision||!access?.canReview||row.grant!==contentDigest(access.grant))return;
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

  constructor(private readonly app:App,private readonly gateway:PatrolGateway,private readonly owner?:()=>string|undefined,private readonly overview?:ProjectGateway['overview']) {
    this.reload();
    const group=peers.get(app)??new Set<StewardPatrol>();
    group.add(this);
    peers.set(app,group);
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
    const current=access?.canReview && this.state.grant===contentDigest(access.grant) && this.state.cursor===this.fingerprint(true);
    return structuredClone(this.state.history.map(row=>current&&row===this.state.history.at(-1)?row:{...row,summary:undefined}));
  }
  currentFocus(){
    const access=this.gateway.permit();
    if(!this.ownsJournal() || this.stopped || !this.state.focus || !access?.canReview) return;
    if(this.state.grant!==contentDigest(access.grant)||this.state.cursor!==this.fingerprint(true)) return;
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
  private async scan(valid:()=>boolean){
    const hashes:string[]=[];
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
      const data=JSON.parse(raw);
      const id=data.projectId;
      if(typeof id!=='string'||!id) continue;
      if(ids.has(id)) duplicates.add(id);
      ids.add(id);
      if(data.archived || data.status==='archived') continue;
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
    return {revision:contentDigest(JSON.stringify([today,hashes.sort()])),tasks,duplicates,milestone,sources};
  }
  private async inspect(generation:number,plannedAt?:number){
    const epoch=this.sourceEpoch;
    const active=()=>this.ownsJournal() && !this.stopped && generation===this.generation;
    if(!active()) return;
    const at=Date.now();
    const record=(status:Outcome,cursor?:string,summary?:Summary,revision?:string,identity?:string,source?:Source,analysis?:Analysis)=>{
      if(!active()) return;
      // Only the latest recommendation survives. History contains counts alone.
      const focus=summary?.focus;
      const counts=summary && {pending:summary.pending,overdue:summary.overdue,riskCount:summary.riskCount};
      const row:Entry={at,plannedAt:plannedAt??at,status,scope:'vault',providerCalls:analysis?.calls??0,...(counts?{summary:counts}:{})};
      const stamp=grant?.canReview?contentDigest(grant.grant):undefined;
      const next={...this.state,...(cursor?{cursor,focus,revision,identity,source,grant:stamp,counts}:{}),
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
      if(scan && this.state.grant===contentDigest(grant.grant) && scan.revision===this.state.revision && (!this.state.focus || this.state.source)){
        if(cursor!==this.state.cursor) this.save({...this.state,cursor,
          source:this.state.focus?scan.sources.get(this.state.focus.projectId):undefined});
        return record('unchanged');
      }
      if(!scan && cursor===this.state.cursor) return record('unchanged');
      const summary=grant.canReview?await this.gateway.review():undefined;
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
      const verify=async()=>epoch===this.sourceEpoch && allowed() && (await this.scan(allowed)).revision===scan.revision && epoch===this.sourceEpoch &&
        allowed() && cursor===this.fingerprint(true);
      const analysis=await this.analysis.run(dayOf(new Date()),grant.grant,summary,
        this.state.grant===contentDigest(grant.grant)?this.state.counts:undefined,this.state.budget,verify,
        ()=>allowed()&&epoch===this.sourceEpoch&&cursor===this.fingerprint(true),
        budget=>{if(active())this.save({...this.state,budget});});
      if(!active())return;
      if(!allowed())return record('denied',undefined,undefined,undefined,undefined,undefined,analysis);
      if(analysis.reason==='stale'||epoch!==this.sourceEpoch||cursor!==this.fingerprint(true)||!await verify())
        return record('stale',undefined,undefined,undefined,undefined,undefined,analysis);
      if(!allowed())return record('denied');
      return record('changed',cursor,{...summary,focus},scan.revision,identity,source,analysis);
    } catch { return record(this.gateway.permit()?.grant===grant.grant?'failed':'denied'); }
  }
}
