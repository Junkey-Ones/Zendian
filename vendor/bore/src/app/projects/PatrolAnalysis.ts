export type Counts = {pending:number;overdue:number;riskCount:number};
export type Ranking = 'deadline'|'dependency';
export interface PatrolAdapter {
  provider:string;
  valid?():boolean;
  analyze(delta:Counts, tokenLimit:number, signal:AbortSignal):Promise<Ranking|{ranking:Ranking;input:number;output:number}>;
}
export type Budget={day:string;requests:number;tokens:number;retryAt:number;failures:number;halted?:boolean;last?:string};
export type Analysis={calls:number;reason:'off'|'stale'|'cached'|'budget'|'backoff'|'failed'|'ranked'|'cancelled';usage?:string;ranking?:Ranking};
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
  cancel(){this.generation++;this.controller?.abort();}
  select(adapter?:PatrolAdapter,grant?:string,requests=2,tokens=512){
    this.cancel();
    this.consent=adapter&&grant&&[requests,tokens].every(n=>Number.isSafeInteger(n)&&n>=0)
      ?{adapter,provider:adapter.provider,grant,requests:Math.min(2,requests),tokens:Math.min(512,tokens)}:undefined;
  }
  async run(day:string,grant:string,counts:Counts,previous:Counts|undefined,budget:Budget|undefined,
    verify:()=>Promise<boolean>,authorized:()=>boolean,persist:(next:Budget)=>void):Promise<Analysis>{
    const generation=this.generation;
    const choice=this.selectionFor(grant)?this.consent:undefined;
    const off:Analysis={calls:0,reason:'off'};
    if(!choice||choice.grant!==grant)return off;
    const delta={pending:counts.pending-(previous?.pending??0),overdue:counts.overdue-(previous?.overdue??0),
      riskCount:counts.riskCount-(previous?.riskCount??0)};
    const signature=JSON.stringify([counts.pending,counts.overdue,counts.riskCount]);
    if(!Object.values(delta).some(Boolean)||!counts.pending||budget?.last===signature)return {calls:0,reason:'cached'};
    if(budget&&Date.now()<budget.retryAt)return {calls:0,reason:'backoff'};
    const used=budget&&budget.day>=day?budget:{day,requests:0,tokens:0,retryAt:0,failures:0};
    // Reservation units only. Usage is reported separately.
    const limit=256;
    if(![used.requests,used.tokens,used.failures,used.retryAt].every(n=>Number.isSafeInteger(n)&&n>=0)||
      used.halted||used.requests>=choice.requests||used.tokens+limit>choice.tokens)return {calls:0,reason:'budget'};
    const current=()=>generation===this.generation&&authorized()&&choice===this.consent&&this.selected===choice.provider&&choice.provider===choice.adapter.provider;
    if(!await verify())return {calls:0,reason:'stale'};
    if(!current())return off;
    const reserved={...used,requests:used.requests+1,tokens:used.tokens+limit,last:signature};
    persist(reserved);
    if(!current())return off;
    const controller=this.controller=new AbortController();
    let timedOut=false;
    const timer=window.setTimeout(()=>{timedOut=true;controller.abort();},15000);
    try{
      const result=await Promise.race([choice.adapter.analyze(delta,limit,controller.signal),
        new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error()),{once:true}))]);
      const ranking=typeof result==='string'?result:result.ranking;
      const usage=typeof result==='string'?undefined:'输入 '+result.input+' / 输出 '+result.output+' token';
      if(ranking!=='deadline'&&ranking!=='dependency')throw Error();
      if(!current()||controller.signal.aborted)return {calls:1,reason:'cancelled'};
      persist({...reserved,failures:0,retryAt:0});
      return {calls:1,reason:'ranked',ranking,usage};
    }catch{
      if(!current()||(!timedOut&&controller.signal.aborted))return {calls:1,reason:'cancelled'};
      persist({...reserved,halted:!!choice.adapter.valid,failures:used.failures+1,retryAt:Date.now()+60000*2**Math.min(6,used.failures)});
      return {calls:1,reason:'failed'};
    }finally{window.clearTimeout(timer);if(this.controller===controller)this.controller=undefined;}
  }
}
