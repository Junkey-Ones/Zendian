import type {LocalMemory,LocalMemoryPage} from "./memory-center";
import { findProjectHomeFile, isDirectVaultFile, ownsProjectNote } from "../homepage/services/ProjectHomeFileResolver";
import type {App} from "obsidian";
import type {ProjectConsoleData as Data} from "../homepage/types";
import {loadProjectHome, mutateProjectHome} from "../homepage/services/ProjectHomeStore";
import {isPortableProjectPath} from "../utils/project-path";
import {formatDate} from "../utils/date";
import {setCompletion} from "./task-flow";
import {hasSensitiveMaterial} from "./analysis-envelope";
import {projectSnapshot} from "./project-snapshot";
import type {Task} from "./TaskSyncService";
import type {ApiResult} from "./zendian-api";

/** Side channel only. Never deserialize this from tool input. */
export type RecordLease = {owner:object; signal:AbortSignal; valid:()=>boolean};
export type RecordRequest = {
  projectPath:string; expectedProjectId:string; offset?:number; limit?:number;
  kind?:"stage"|"question"|"milestone"|"memory"; itemId?:string;
  text?:string; state?:string; date?:string; reason?:string; forget?:boolean;
  changes?:Omit<RecordRequest,"projectPath"|"expectedProjectId"|"changes">[]; completeTaskId?:string;
  version?:number; source?:string; sourceMtime?:number; draftId?:string; undo?:string;
};
type Memory=NonNullable<Data["workMemory"]>[number];
type Context = {
  app:App; allowed:(path:string,write:boolean)=>boolean; notes:()=>boolean;
  resolve:(path:string,id:string)=>Promise<boolean>; tasks:(path:string)=>Promise<Task[]>;
  manageTasks?:(path:string)=>boolean;
  completed?:(path:string,taskId:string,id:string)=>void;
  autonomous?:(lease:RecordLease)=>boolean;
  confirm?:(title:string,message:string,signal?:AbortSignal)=>Promise<boolean>;
};
// Check the actual page (including action summaries and receipts), never mutate stored records.
function outbound(data:object):ApiResult {
  if(hasSensitiveMaterial(JSON.stringify(data))) throw Error("项目材料疑含敏感内容，请在本机核对");
  return {ok:true,data};
}
const clean = (s:unknown) => typeof s==="string" && s.trim().length>0 && s.length<=300 && !/[\r\n\x00-\x1f]/.test(s);
const same = (a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const lists = (d:Data)=>({stage:d.researchStages??[],question:d.researchQuestions??[],
  milestone:d.timeline?.milestones??[],memory:d.workMemory??[]});
type Kind = keyof ReturnType<typeof lists>;
type Entry = ReturnType<typeof lists>[Kind][number];
type Change = {position?:number; kind:Kind; itemId:string; old?:Entry; next?:Entry; reason:string};
const states = {stage:["current","todo","done"],question:["open","verifying","verified","rejected"],
  milestone:["todo","done"],memory:["goal","constraint","decision","risk","pending","handoff"]};

export function planRecord(d:Data,r:Partial<RecordRequest>):Change {
  const {kind,state,text,reason,date}=r;
  if (!kind || !Object.prototype.hasOwnProperty.call(states,kind) || !clean(reason) || !reason) throw Error("缺少变更类型或理由");
  const rows=lists(d)[kind], old=rows.find(x=>x.id===r.itemId);
  if (r.itemId!==undefined && (!clean(r.itemId)||!old||rows.filter(x=>x.id===r.itemId).length!==1)) throw Error("记录 ID 无效或重复");
  const id=old?.id??crypto.randomUUID(), now=new Date().toISOString();
  if (r.forget===true && kind==="memory" && old && ![text,state,date,r.source,r.sourceMtime].some(x=>x!==undefined))
    return {kind,itemId:id,old,reason,position:rows.findIndex(row=>row.id===id)};
  if (r.forget!==undefined || !text || !clean(text) || !state || !states[kind].includes(state) ||
    (kind!=="milestone" && date!==undefined) || (kind!=="memory" && (r.source!==undefined||r.sourceMtime!==undefined)))
    throw Error("记录字段、状态或操作不匹配");
  let next:Entry;
  switch(kind){
    case "stage":
      if(state==="current" && d.researchStages?.some(x=>x.id!==id&&x.state==="current")) throw Error("请先确认原阶段的状态");
      next={...old,id,label:text,state:state as "todo"|"current"|"done"}; break;
    case "question":
      next={...old,id,text,status:state as "open"|"verifying"|"verified"|"rejected",
        createdAt:old && "createdAt" in old ? old.createdAt:now,updatedAt:now}; break;
    case "milestone":
      if(!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || formatDate(new Date(date+"T12:00:00"))!==date) throw Error("里程碑日期无效");
      next={...old,id,name:text,date,completed:state==="done",progress:state==="done"?100:
        old && "progress" in old && !old.completed?old.progress:0}; break;
    case "memory":
      if(!old && rows.length>=40) throw Error("工作记忆已达 40 条，请先整理");
      next={id,text,state:state as NonNullable<Data["workMemory"]>[number]["state"],reason,updatedAt:now,
        ...(r.source?{source:r.source,sourceMtime:r.sourceMtime}:{})}; break;
  }
  return {kind,itemId:id,old,next,reason};
}

export function applyRecord(d:Data,c:Change) {
  const items=lists(d), rows:Entry[]=items[c.kind];
  const i=rows.findIndex(x=>x.id===c.itemId);
  if(!same(rows[i],c.old)) return false;
  if(c.next) rows.splice(i<0?(c.position??rows.length):i,i<0?0:1,c.next);
  else if(i>=0) rows.splice(i,1);
  else return false;
  if(c.kind==="stage") d.researchStages=items.stage;
  if(c.kind==="question") d.researchQuestions=items.question;
  if(c.kind==="milestone") (d.timeline??={milestones:[]}).milestones=items.milestone;
  if(c.kind==="memory") d.workMemory=items.memory;
  return true;
}

export function projectRecords(ctx:Context) {
  type Draft={isUndo?:boolean; owner?:object; reason:string; file:object;path:string; id:string; version:number; changes:Change[]; task?:{id:string;text:string}; expires:number; snapshot:string; busy?:boolean};
  const drafts=new Map<string,Draft>();
  const versionOf=(d:Data)=>JSON.stringify([lists(d),d.workReceipts,d.tasks,d.status,d.metadata],
    (_,v)=>v && typeof v==="object" && !Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  // Never accepted from a serialized request or exposed by ZENdianAPI.
  const localOwner={};
  const execute=async (op:"local"|"context"|"read"|"preview"|"commit",input:RecordRequest,lease?:RecordLease):Promise<ApiResult>=>{
    try {
      const r=structuredClone(input), {projectPath:path,expectedProjectId:id}=r;
      const write=op==="preview"||op==="commit", allowed=()=>ctx.allowed(path,write)&&(!lease||(!lease.signal.aborted&&lease.valid()));
      if(!clean(id)||!isPortableProjectPath(path)||!allowed()||!await ctx.resolve(path,id)||!allowed()) throw Error("项目身份或授权范围不匹配");
      const targetHome=findProjectHomeFile(ctx.app,path);
      if(!targetHome||!isDirectVaultFile(ctx.app,targetHome.path))throw Error("项目文件路径无效");
      const home=await loadProjectHome(ctx.app,path);
      if(!home || home.data.projectId!==id || home.data.archived || !allowed()) throw Error("项目不可用");
      const {file,data:d}=home,version=file.stat.mtime, original=file.path;
      const valid=()=>allowed()&&isDirectVaultFile(ctx.app,original)&&file.path===original&&file.stat.mtime===version&&ctx.app.vault.getFileByPath(original)===file;
      if(!valid()) throw Error("项目文件已变化或路径无效");
      const sourceValid=(p?:string,m?:number)=>!!p && ctx.notes() && isPortableProjectPath(p) && ownsProjectNote(ctx.app,path,p) && Number.isFinite(m) && ctx.app.vault.getFileByPath(p)?.stat.mtime===m;
      // Host-only operation. Neither the API nor tool arguments select this operation.
      if(op==="local"){
        const rows:LocalMemory[]=lists(d).memory.map(({id,text,state,updatedAt,reason,source,sourceMtime})=>{
          const verified=sourceValid(source,sourceMtime);
          return {id,text,state,updatedAt,reason,stale:!!source&&!verified,
            ...(verified?{source,sourceMtime}:{})};
        });
        const snapshot=versionOf(d);
        const last=d.workReceipts?.at(-1)?.id;
        const previous=last?drafts.get(last):undefined;
        const prior=previous?.changes[0];
        const restore=prior?.old as Memory|undefined;
        const undo=previous?.owner===localOwner && previous.file===file && previous.snapshot===snapshot &&
          previous.expires>Date.now() && !previous.isUndo &&
          (!restore?.source||sourceValid(restore.source,restore.sourceMtime)) ? last : undefined;
        const undoLabel=undo&&prior ? (restore?"恢复 · "+restore.text:"移除新增 · "+(prior.next as Memory).text) : undefined;
        const data:LocalMemoryPage={rows,home:original,version,undo,undoLabel,
          sources:()=>valid()&&ctx.notes()?ctx.app.vault.getMarkdownFiles()
            .filter(f=>f.path.startsWith(path+"/")&&sourceValid(f.path,f.stat.mtime))
            .map(f=>({path:f.path,mtime:f.stat.mtime})).sort((a,b)=>a.path.localeCompare(b.path,"zh-CN")):[]};
        if(ctx.confirm&&ctx.allowed(path,true))data.save=async(edit,current)=>{
          const live=()=>current()&&valid()&&ctx.allowed(path,true);
          if(!live())throw Error("项目或权限已变化，请重新读取");
          const target={projectPath:path,expectedProjectId:id};
          const lease={owner:localOwner,signal:new AbortController().signal,valid:live};
          if("undo" in edit && (!undo||edit.undo!==undo))throw Error("该修改已不可撤销");
          const fields="undo" in edit?{undo,reason:"撤销本机记忆修改"}:
            "forget" in edit?{kind:"memory" as const,itemId:edit.itemId,forget:true,reason:"用户确认删除"}:
            {kind:"memory" as const,itemId:edit.itemId,state:edit.state,text:edit.text,reason:edit.reason,
              ...(edit.source?{source:edit.source,sourceMtime:edit.sourceMtime}:{})};
          const plan=await execute("preview",{...target,version,...fields},lease);
          const draftId=(plan.data as {draftId?:string}|undefined)?.draftId;
          if(!plan.ok||!draftId)throw Error(plan.error??"无法准备修改");
          const draft=drafts.get(draftId);
          if(!live()||!draft||draft.snapshot!==snapshot||draft.file!==file){
            drafts.delete(draftId);
            throw Error("记录已变化，请重新读取");
          }
          const result=await execute("commit",{...target,draftId},lease);
          if(!result.ok){drafts.delete(draftId);throw Error(result.error??"未能保存");}
        };
        return {ok:true,data};
      }
      if(!write){
        const {offset=0,limit=15}=r;
        if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>100) throw Error("分页无效");
        const tasks=await ctx.tasks(path);
        if(!valid()) throw Error("项目已变化");
        const today=formatDate(new Date());
        const snap=projectSnapshot(d,op==="context"?tasks.filter(t=>!t.startDate||t.startDate<=today):tasks,today);
        const memory=lists(d).memory.map(({id,text,state,updatedAt,reason,source,sourceMtime})=>({
          kind:"memory",id,text,state,updatedAt,reason,
          evidence:sourceValid(source,sourceMtime)?{source,sourceMtime}:null,stale:!!source&&!sourceValid(source,sourceMtime)
        }));
        const rows=[
          ...lists(d).stage.map(({id,label,state})=>({kind:"stage",id,text:label.slice(0,300),state})),
          ...lists(d).question.map(({id,text,status,updatedAt})=>({kind:"question",id,text:text.slice(0,300),state:status,updatedAt})),
          ...lists(d).milestone.map(({id,name,date,completed})=>({kind:"milestone",id,text:name.slice(0,300),date,state:completed?"done":"todo"})),
          ...memory,
        ];
        const task=(t:Task)=>({id:t.id,text:t.text.slice(0,200),startDate:t.startDate,due:t.due,dueTime:t.dueTime,state:t.state,blockedBy:t.blockedBy?.slice(0,10),requires:t.requires?.slice(0,10)});
        const base={schema:1,projectId:id,projectPath:path,version,status:d.status??null,deadline:d.metadata?.deadline??null,
          currentStage:snap.stage?.id??null,nextMilestone:snap.milestone?.id??null,
          actions:snap.actions.map(a=>({...task(a.task),reason:a.reason.slice(0,250)})),risks:snap.risks.slice(0,3).map(task),
          lastDone:snap.lastDone?{...task(snap.lastDone),completedAt:snap.lastDone.completedAt}:null,
          receipts:d.workReceipts?.slice(-5)??[]};
        if(op==="read") return outbound({...base,records:rows.slice(offset,offset+limit),nextOffset:offset+limit<rows.length?offset+limit:null});
        memory.reverse().sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
        const recent=(state:string,n=3)=>memory.filter(m=>m.state===state).slice(0,n);
        const manage=!!ctx.confirm&&ctx.allowed(path,true);
        const data={...base,today,protocol:"zendian-steward/1",recordCount:rows.length,
          currentStage:rows.find(x=>x.kind==="stage"&&x.id===base.currentStage)??null,
          nextMilestone:rows.find(x=>x.kind==="milestone"&&x.id===base.nextMilestone)??null,
          goals:recent("goal"),constraints:recent("constraint"),decisions:recent("decision",5),
          memoryRisks:recent("risk"),pending:recent("pending"),handoff:recent("handoff",1)[0]??null,
          questions:rows.filter(x=>x.kind==="question"&&["open","verifying"].includes(x.state)).slice(0,5),
          allowed:{manageProject:manage,manageTasks:!!ctx.manageTasks?.(path),readNotes:ctx.notes()}};
        return outbound(data);
      }
      for(const [key,v] of drafts) if(!v.busy&&v.expires<Date.now()) drafts.delete(key);
      const snapshot=versionOf(d);
      if(op==="preview"){
        if(r.version!==version || drafts.size>=64 || !valid()) throw Error("版本变化或草案过多，请重新读取");
        const fields=["kind","itemId","text","state","date","reason","forget","source","sourceMtime"];
        const batch=r.changes!==undefined;
        const keys=r.undo!==undefined?["undo","reason"]:batch?["changes","completeTaskId","reason"]:fields;
        if(Object.keys(r).some(k=>!["projectPath","expectedProjectId","version",...keys].includes(k))||!r.reason||!clean(r.reason))
          throw Error("不支持混合操作或缺少理由");
        const staged=structuredClone(d);
        const changes:Change[]=[];
        let task:Draft["task"];
        if(r.undo!==undefined){
          const prev=drafts.get(r.undo);
          if(!prev||prev.owner!==lease?.owner||prev.task||prev.file!==file||prev.busy||prev.path!==path||prev.id!==id||prev.snapshot!==snapshot||d.workReceipts?.slice(-1)[0]?.id!==r.undo)
            throw Error("只可撤销本会话最近一次未被修改的纯记录变更");
          for(const c of [...prev.changes].reverse()) changes.push({...c,old:c.next,next:c.old,reason:r.reason});
        } else {
          const requests=r.changes??[r];
          if(!Array.isArray(requests)||!requests.length||requests.length>6) throw Error("一次仅允许 1–6 条记录");
          for(const item of requests){
            if(batch && (!item||Object.keys(item).some(k=>!fields.includes(k)||k==="forget"))) throw Error("不支持的接力字段");
            if((item.source!==undefined||item.sourceMtime!==undefined)&&!sourceValid(item.source,item.sourceMtime)) throw Error("依据无效");
            const change=planRecord(staged,item);
            if(changes.some(x=>x.kind===change.kind&&x.itemId===change.itemId)||!applyRecord(staged,change)) throw Error("重复或冲突的记录");
            changes.push(change);
          }
          if(r.completeTaskId!==undefined){
            const t=staged.tasks.find(t=>t.id===r.completeTaskId);
            if(!ctx.manageTasks?.(path)||!t?.id||!clean(t.id)||t.state==="waiting"||t.state==="question"||!setCompletion(staged,t,true))
              throw Error("任务未授权、不可执行或已完成");
            task={id:t.id,text:t.text};
          }
        }
        const draftId=crypto.randomUUID();
        const display=(e?:Entry)=>e && ("label" in e?{label:e.label,state:e.state}:"status" in e?{text:e.text,status:e.status}:
          "name" in e?{name:e.name,date:e.date,completed:e.completed}:{text:e.text,state:e.state,reason:e.reason,source:sourceValid(e.source,e.sourceMtime)?e.source:undefined});
        const previews=changes.map(c=>({kind:c.kind,itemId:c.itemId,old:display(c.old)??null,next:display(c.next)??null,reason:c.reason}));
        const result=lease?.owner===localOwner?{ok:true,data:{draftId}}:outbound({draftId,path,id,version,...(batch||changes.length>1?{changes:previews,completeTask:task,reason:r.reason}:previews[0])});
        drafts.set(draftId,{isUndo:r.undo!==undefined,owner:lease?.owner,reason:r.reason,file,path,id,version,changes,task,expires:Date.now()+300000,snapshot});
        return result;
      }
      if(!r.draftId||Object.keys(r).some(k=>!["draftId","projectPath","expectedProjectId"].includes(k))) throw Error("仅接受草案 ID 和项目身份");
      const key=r.draftId, receipt=d.workReceipts?.find(x=>x.id===key);
      if(receipt) return outbound({receipt,repeated:true});
      const draft=drafts.get(key);
      if(!draft||draft.owner!==lease?.owner||draft.file!==file||draft.busy||draft.id!==id||draft.path!==path||draft.version!==version||draft.snapshot!==snapshot||!ctx.confirm) throw Error("草案过期、重复或作用域错误");
      draft.busy=true;
      const {changes,task}=draft;
      const guard=()=>valid()&&Date.now()<draft.expires&&(!task||!!ctx.manageTasks?.(path))&&
        changes.every(({next})=>!next||!("source" in next)||!next.source||sourceValid(next.source,next.sourceMtime));
      const prompt=[path+" · "+id,"版本 "+version,"变更理由 "+draft.reason,...changes.map(c=>[c.kind+" / "+c.itemId,"原记录 "+JSON.stringify(c.old??null),
        "变更为 "+JSON.stringify(c.next??null),"理由 "+c.reason].join("\n")),
        ...(task?["同时完成任务 "+JSON.stringify(task)+"（本次组合不支持撤销）"]:[])].join("\n");
      try{
        if(!guard()||(lease?.owner!==localOwner&&!(lease&&ctx.autonomous?.(lease))&&!await ctx.confirm("确认项目记录变更",prompt,lease?.signal))||!await ctx.resolve(path,id)||!guard())
          throw Error("未确认或依据已变化");
      }catch(error){drafts.delete(key);throw error;}
      const combined=changes.length>1||!!task;
      const record={id:key,kind:combined?"handoff":changes[0].kind,itemId:changes[0].itemId,
        ...(combined?{items:changes.map(({kind,itemId})=>({kind,itemId})),completedTaskId:task?.id}:{}),at:new Date().toISOString()};
      const saved=await mutateProjectHome(ctx.app,path,latest=>{
        if(!guard()||latest.archived||latest.projectId!==id||versionOf(latest)!==snapshot||!changes.every(c=>applyRecord(latest,c))) return false;
        if(task){
          const t=latest.tasks.find(t=>t.id===task.id);
          if(!t||!setCompletion(latest,t,true)) return false;
        }
        latest.workReceipts=[...(latest.workReceipts??[]),record].slice(-32);
        draft.snapshot=versionOf(latest);
        return true;
      },guard);
      draft.busy=false;
      if(!saved){drafts.delete(key);throw Error("提交冲突，请刷新");}
      draft.expires=Date.now()+300000;
      // Only the last local change can be undone. Do not retain older local copies.
      if(draft.owner===localOwner)for(const [otherId,other] of drafts){
        if(other!==draft&&other.owner===localOwner&&other.file===file&&!other.busy)drafts.delete(otherId);
      }
      if(task) ctx.completed?.(path,task.id,id);
      return {ok:true,data:{receipt:record}};
    }catch(e){return {ok:false,error:e instanceof Error?e.message:"操作失败"};}
  };
  return execute;
}
