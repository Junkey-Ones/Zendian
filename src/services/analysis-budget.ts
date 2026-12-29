import {Platform,type App} from "obsidian";
import {formatDate} from "../utils/date";

type Meter={day:string;calls:number;reserved:number;failures:number;retryAt:number;lastMs?:number;lastResult?:string};
type Session={controller:AbortController;key:string;promise:Promise<string>};
const running=new WeakMap<App,Session>();
const recent=new WeakMap<App,{key:string;answer:string;until:number}>();
const storage="zendian:analysis:usage:v1";
export const dailyLimit=8;
export function usage(app:App):Meter {
  const day=formatDate(new Date());
  const m=app.loadLocalStorage(storage) as Meter|null;
  if(m?.day===day){
    if(![m.calls,m.reserved,m.failures,m.retryAt].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error("用量记录异常，请核对");
    return m;
  }
  return {day,calls:0,reserved:0,failures:0,retryAt:0};
}
export function clearAnalysis(app:App){
  running.get(app)?.controller.abort();
  recent.delete(app);
}
export async function boundedAnalysis(app:App,prompt:string,signal:AbortSignal,valid:()=>boolean,
  run:(signal:AbortSignal)=>Promise<string>,validate:(answer:string)=>void,model="claudian-default"):Promise<string>{
  const check=()=>{if(Platform?.isMobile||signal.aborted||!valid()) throw Error("材料或授权已变化，已停止分析");};
  check();
  if(prompt.length>16000) throw Error("材料超出单次上限，请缩小范围");
  const meter=usage(app);
  const key=meter.day+"|v2|"+model+"|"+prompt;
  const cached=recent.get(app);
  if(cached?.key===key&&cached.until>Date.now()){validate(cached.answer);return cached.answer;}
  const active=running.get(app);
  if(active){
    if(active.key!==key) throw Error("另一项分析正在进行，请稍后重试");
    const answer=await active.promise;
    check();validate(answer);return answer;
  }
  const reserve=prompt.length*3+18000;
  if(meter.calls>=dailyLimit||meter.reserved+reserve>240000) throw Error("已达今日分析预算，仍可使用本地概览");
  if(meter.retryAt>Date.now()) throw Error("分析冷却中，请稍后重试");
  const controller=new AbortController(),start=Date.now();
  const abort=()=>controller.abort();
  const timeout=setTimeout(abort,120000);
  signal.addEventListener("abort",abort,{once:true});
  const promise=Promise.resolve().then(async()=>{
    check();
    if(controller.signal.aborted) throw Error("分析已取消");
    meter.calls++;meter.reserved+=reserve;
    app.saveLocalStorage(storage,meter);
    try{
      const answer=await Promise.race([new Promise<never>((_,reject)=>{
        controller.signal.addEventListener("abort",()=>reject(Error("分析超时或已取消")),{once:true});
      }),run(controller.signal)]);
      check();
      if(controller.signal.aborted||!answer.trim()||answer.length>6000) throw Error("回复无效或过长");
      validate(answer);
      recent.set(app,{key,answer,until:Date.now()+300000});
      meter.lastResult="valid";meter.failures=0;meter.retryAt=Date.now()+3000;
      return answer;
    }catch(e){
      meter.lastResult=controller.signal.aborted?"cancelled":"error";
      meter.failures++;
      meter.retryAt=Date.now()+Math.min(300000,10000*2**Math.min(5,meter.failures-1));
      throw e;
    }finally{
      meter.lastMs=Date.now()-start;
      if(usage(app).day===meter.day) app.saveLocalStorage(storage,meter);
    }
  }).finally(()=>{
    clearTimeout(timeout);signal.removeEventListener("abort",abort);running.delete(app);
  });
  running.set(app,{key,controller,promise});
  return promise;
}
