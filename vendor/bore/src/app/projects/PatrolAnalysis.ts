import type {AdviceLine,AdviceRoute} from './Advice';
import {PatrolFailure,type PatrolInput,type BatchRoute} from './PatrolBatch';
export type Counts = {pending:number;overdue:number;riskCount:number};
export type Ranking = 'deadline'|'dependency';
export interface PatrolAdapter {
  advice?:AdviceRoute;
  batch?:BatchRoute;
  provider:string;
  valid?():boolean;
  analyze?(delta:Counts, tokenLimit:number, signal:AbortSignal):Promise<Ranking|{ranking:Ranking;input:number;output:number}>;
}
export type Budget={day:string;requests:number;tokens:number;retryAt:number;failures:number;halted?:boolean;last?:string};
export type Analysis={projectLines?:AdviceLine[][];meter?:Awaited<ReturnType<BatchRoute['execute']>>['usage'];calls:number;reason:'off'|'stale'|'cached'|'budget'|'backoff'|'failed'|'advised'|'ranked'|'cancelled';lines?:AdviceLine[];usage?:string;ranking?:Ranking};
export class PatrolAnalysis {
  private consent?:{adapter:PatrolAdapter;provider:string;grant:string;requests:number;tokens:number};
  private generation=0;
  private controller?:AbortController;
  selectionFor(grant?:string){
    if(this.consent&&this.consent.grant!==grant)this.select();
    return this.selected;
  }
  get selected(){
    if(this.consent?.adapter.valid&&!this.consent.adapter.valid())this.select();
    return this.consent?.provider;
  }
  get batch(){return this.selected ? this.consent?.adapter.batch : undefined;}
  get route(){return this.selected ? this.consent?.adapter.advice : undefined;}
  cancel(){this.generation++;this.controller?.abort();}
  select(adapter?:PatrolAdapter,grant?:string,requests=2,tokens=512){
    this.cancel();
    this.consent=adapter&&grant&&[requests,tokens].every(n=>Number.isSafeInteger(n)&&n>=0)
      ?{adapter,provider:adapter.provider,grant,requests:Math.min(2,requests),tokens:Math.min(512,tokens)}:undefined;
  }
  async run(day:string,grant:string,counts:Counts,previous:Counts|undefined,budget:Budget|undefined,
    verify:()=>Promise<boolean>,authorized:()=>boolean,persist:(next:Budget)=>void,batch?:PatrolInput&{key:string}):Promise<Analysis>{
    const generation=this.generation;
    const choice=this.selectionFor(grant)?this.consent:undefined;
    const off:Analysis={calls:0,reason:'off'};
    if(!choice||choice.grant!==grant)return off;
    const delta={pending:counts.pending-(previous?.pending??0),overdue:counts.overdue-(previous?.overdue??0),
      riskCount:counts.riskCount-(previous?.riskCount??0)};
    const route=choice.adapter.advice,whole=choice.adapter.batch;
    if(whole&&(!batch?.items.length||!whole.valid()))return off;
    if(route&&(!batch||batch.items.length<2))return off;
    const signature=whole||route?batch!.key:JSON.stringify([counts.pending,counts.overdue,counts.riskCount]);
    if((!whole&&!route&&(!Object.values(delta).some(Boolean)||!counts.pending))||(budget?.last===signature&&((!whole&&!route)||budget.day===day)))return {calls:0,reason:'cached'};
    if(budget&&Date.now()<budget.retryAt)return {calls:0,reason:'backoff'};
    const used=budget&&budget.day>=day?budget:{day,requests:0,tokens:0,retryAt:0,failures:0};
    // Reservation units only. Usage is reported separately.
    const limit=whole?0:256; // Hydrogen shares the call cap, ACP reports actual usage after completion.
    if(![used.requests,used.tokens,used.failures,used.retryAt].every(n=>Number.isSafeInteger(n)&&n>=0)||
      used.halted||used.requests>=choice.requests||used.tokens+limit>choice.tokens)return {calls:0,reason:'budget'};
    const current=()=>generation===this.generation&&authorized()&&choice===this.consent&&this.selected===choice.provider&&choice.provider===choice.adapter.provider;
    if(!await verify())return {calls:0,reason:'stale'};
    if(!current())return off;
    const reserved={...used,requests:used.requests+1,tokens:used.tokens+limit,last:signature};
    persist(reserved);
    if(!current())return off;
    const controller=this.controller=new AbortController();
    let timedOut=false,calls=whole?0:1;
    const timer=window.setTimeout(()=>{timedOut=true;controller.abort();},whole?125000:15000);
    try{
      const abort=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error()),{once:true}));
      if(whole&&batch){
        const result=await Promise.race([whole.execute({...batch,verify},controller.signal,current,()=>{calls=1;}),abort]);
        if(!current()||controller.signal.aborted||!whole.valid())return {calls,reason:'cancelled'};
        const [lines,...projectLines]=result.groups;
        if(!calls||!lines?.length||projectLines.length!==batch.projects.length)throw Error();
        persist({...reserved,failures:0,retryAt:0});
        const meter=result.usage;
        return {calls,reason:'advised',lines,projectLines,meter,
          usage:'输入 '+meter.inputTokens+' / 输出 '+meter.outputTokens+' / 总计 '+meter.totalTokens+' token'};
      }
      const result=await Promise.race([route?route.suggest(batch!.items,controller.signal):choice.adapter.analyze!(delta,limit,controller.signal),abort]);
      if(typeof result!=='string'&&'lines' in result){
        if(!current()||controller.signal.aborted)return {calls:1,reason:'cancelled'};
        persist({...reserved,failures:0,retryAt:0});
        return {calls:1,reason:'advised',lines:result.lines,usage:'输入 '+result.input+' / 输出 '+result.output+' token'};
      }
      const ranking=typeof result==='string'?result:result.ranking;
      const usage=typeof result==='string'?undefined:'输入 '+result.input+' / 输出 '+result.output+' token';
      if(ranking!=='deadline'&&ranking!=='dependency')throw Error();
      if(!current()||controller.signal.aborted)return {calls:1,reason:'cancelled'};
      persist({...reserved,failures:0,retryAt:0});
      return {calls:1,reason:'ranked',ranking,usage};
    }catch(error){
      if(!current()||(!timedOut&&controller.signal.aborted))return {calls,reason:'cancelled'};
      persist({...reserved,halted:!!choice.adapter.valid,failures:used.failures+1,retryAt:Date.now()+60000*2**Math.min(6,used.failures)});
      if(error instanceof PatrolFailure)return {calls,reason:'failed',meter:error.meter,
        usage:error.stage+'失败'+(error.meter?' · 总计 '+error.meter.totalTokens+' token':'')};
      return {calls,reason:'failed'};
    }finally{window.clearTimeout(timer);if(this.controller===controller)this.controller=undefined;}
  }
}
