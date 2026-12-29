import type {TaskEvidence} from './ProjectService';

export type AdviceLine={index:number;text:string};
export interface AdviceRoute {
  provider:string;
  valid():boolean;
  preview(items:TaskEvidence[]):unknown;
  suggest(items:TaskEvidence[],signal:AbortSignal):Promise<{lines:AdviceLine[];input:number;output:number}>;
}
export function adviceMessage(model:string,items:TaskEvidence[]){
  if(items.length<2||items.length>3)throw Error();
  const facts=items.map((a,i)=>['T'+(i+1),a.conflict?'排期冲突':a.reason.startsWith('前置于')?'前置任务':a.reason.startsWith('已逾期')?'逾期':
    a.reason.startsWith('今天截止')?'今天截止':'待办',a.urgent?'紧急':'非紧急']);
  return {model,max_tokens:96,messages:[{role:'user',content:
    '按紧迫性排序，每项给一句不同的行动建议，动词开头，4至10个汉字，无标点。仅返回JSON二维数组如[["T2","协调开工时间"],["T1","核对交付进度"]]。任务'+JSON.stringify(facts)}]};
}
export function parseAdvice(raw:string,count:number):AdviceLine[]{
  if(typeof raw!=='string'||raw.length>200)throw Error();
  const rows:unknown=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.length!==count||count<2||count>3)throw Error();
  const refs=new Set<string>(),texts=new Set<string>();
  return rows.map(row=>{
    if(!Array.isArray(row)||row.length!==2)throw Error();
    const [ref,text]=row;
    if(typeof ref!=='string'||!/^T[123]$/.test(ref)||Number(ref[1])>count||refs.has(ref)||
      typeof text!=='string'||!/^[一-鿿]{4,10}$/.test(text)||texts.has(text))throw Error();
    refs.add(ref);texts.add(text);
    return {index:Number(ref[1])-1,text};
  });
}
