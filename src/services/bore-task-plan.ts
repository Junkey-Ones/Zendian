import type { App } from "obsidian";
import type { ProjectConsoleData, ProjectConsoleTask } from "../homepage/types";
import { findProjectHomeFile, isDirectVaultFile } from "../homepage/services/ProjectHomeFileResolver";
import { loadProjectHome, mutateProjectHome } from "../homepage/services/ProjectHomeStore";
import { formatDate } from "../utils/date";
import { hasSensitiveMaterial } from "./analysis-envelope";
import { flowError, setCompletion } from "./task-flow";
import { isTaskScheduleValid } from "./task-schedule";

const priorities = { urgent:"P0", high:"P1", medium:"P2", low:"P3" } as const;
type Task = ProjectConsoleTask;
type Action = "create" | "update" | "complete";
type Change = {action:Action; taskId?:string; text?:string; startDate?:string; due?:string; dueTime?:string; priority?:keyof typeof priorities};
const keys = ["text","startDate","due","dueTime","priority"];
function decode(json: string): Change[] {
  if (typeof json!=="string" || json.length>24000 || hasSensitiveMaterial(json)) throw Error("计划过长或含敏感信息");
  let rows: unknown;
  try { rows=JSON.parse(json); } catch { throw Error("任务列表 JSON 无效"); }
  if (!Array.isArray(rows) || !rows.length || rows.length>30) throw Error("每次可提交 1–30 条任务操作");
  return rows.map((r,i)=>{
    if (!r || typeof r!=="object" || Array.isArray(r) || !["create","update","complete"].includes(r.action)
      || Object.keys(r).some(k=>!["action","taskId",...keys].includes(k) || typeof r[k]!=="string" || /[\x00-\x1f]/.test(r[k]))
      || (r.action==="create" ? !r.text || "taskId" in r : !r.taskId)
      || (r.action==="complete" ? keys.some(k=>k in r) : !keys.some(k=>k in r))
      || ("text" in r && (!r.text.trim() || r.text.length>300))
      || ("priority" in r && !Object.prototype.hasOwnProperty.call(priorities,r.priority))) throw Error(`第 ${i+1} 项字段或操作无效，整批未写入`);
    return r;
  });
}

function summary(t:Task) {
  return {id:t.id,text:t.text,completed:t.completed,startDate:t.startDate,due:t.due,dueTime:t.dueTime,
    priority:Object.keys(priorities).find(k=>priorities[k as keyof typeof priorities]===t.priority)??"medium",
    state:t.state,requires:t.requires};
}
const duplicate=(a:Task,b:Task)=>a.text.trim()===b.text.trim() && (a.startDate||"")===(b.startDate||"") &&
  (a.due||"")===(b.due||"") && (a.dueTime||"")===(b.dueTime||"");

function plan(data:ProjectConsoleData, changes:Change[]) {
  const touched=new Set<string>();
  const now=new Date();
  return changes.map((change,index)=>{
    const reject=(why:string):never=>{throw Error(`第 ${index+1} 项${why}，整批未写入`);};
    const create=change.action==="create";
    const matches=create?[]:data.tasks.filter(t=>t.id===change.taskId);
    if(!create && matches.length!==1) reject("任务 ID 缺失或重复");
    const task:Task=create?{id:crypto.randomUUID(),text:change.text!.trim(),priority:"P2",completed:false,created:formatDate(now)}:matches[0];
    if(touched.has(task.id!)) reject("重复修改同一任务");
    const before=create?undefined:summary(task);
    if(change.action==="complete"){
      if(task.completed) return {action:change.action,status:"unchanged",after:summary(task)};
      if(!setCompletion(data,task,true)) reject("前置条件未满足");
    } else {
      if(change.text) task.text=change.text.trim();
      if(change.priority) task.priority=priorities[change.priority];
      for(const key of ["startDate","due","dueTime"] as const) if(key in change) task[key]=change[key]||undefined;
      if(!isTaskScheduleValid(task.due,task.dueTime,task.startDate)) reject("日期或截止时间无效");
      const same=data.tasks.find(t=>t!==task && duplicate(t,task));
      if(same){
        if(!create || same.completed || !same.id || (change.priority && same.priority!==task.priority)) reject("与已有任务冲突");
        return {action:change.action,status:"duplicate",after:summary(same)};
      }
      if(!create && JSON.stringify(before)===JSON.stringify(summary(task))) return {action:change.action,status:"unchanged",after:summary(task)};
      if(!create && flowError(data.tasks,task)) reject("任务依赖无效");
      task.updatedAt=now.toISOString();
      if(create)data.tasks.push(task);
      (data.activity??=[]).push({id:crypto.randomUUID(),kind:create?"task-created":"task-updated",taskId:task.id!,text:task.text,timestamp:task.updatedAt});
    }
    touched.add(task.id!);
    return {action:change.action,status:"changed",before,after:summary(task)};
  });
}

/** One immutable preview, one optimistic Vault.process transaction, one verified readback. */
export async function boreTasks(app:App,path:string,id:string,valid:()=>boolean,offset:number,
  write?:{revision:number;json:string;approve:(preview:string,risky:boolean)=>Promise<boolean>;completed:(taskId:string)=>void}) {
  const file=findProjectHomeFile(app,path);
  if(!file||!valid()||!isDirectVaultFile(app,file.path)) throw Error("项目路径不可用");
  const original=file.path, revision=file.stat.mtime;
  const live=()=>valid() && file.path===original && findProjectHomeFile(app,path)===file && isDirectVaultFile(app,original);
  const guard=()=>live() && file.stat.mtime===revision;
  const home=await loadProjectHome(app,path);
  if(!home || !guard() || home.data.projectId!==id || home.data.archived) throw Error("项目已变化或归档");
  const data=home.data;
  if(!write){
    const tasks=data.tasks.map(summary).filter(t=>!hasSensitiveMaterial(JSON.stringify(t)));
    return {projectId:id,version:revision,total:tasks.length,tasks:tasks.slice(offset,offset+50),nextOffset:offset+50<tasks.length?offset+50:null};
  }
  if(write.revision!==revision) throw Error("版本已变化，请重新列出任务");
  const changes=decode(write.json);
  const before=JSON.stringify(data.tasks);
  const next=structuredClone(data);
  const results=plan(next,changes);
  if(hasSensitiveMaterial(JSON.stringify(results))) throw Error("任务含敏感内容，未写入");
  const changed=results.filter(r=>r.status==="changed");
  if(changed.length){
    const describe=(row:ReturnType<typeof summary>)=>[
      row.text, row.completed?"已完成":"待办",
      "开始 "+(row.startDate||"未排期"), "截止 "+[row.due||"未设置",row.dueTime].filter(Boolean).join(" "),
      "优先级 "+({urgent:"紧急",high:"高",medium:"中",low:"低"} as Record<string,string>)[row.priority]
    ].join(" · ");
    const preview=results.map((r,i)=>[
      (i+1)+". "+({create:"创建",update:"编辑",complete:"完成"})[r.action]+" · "+(r.status==="changed"?"待写入":"不重复写入"),
      ...(r.before?["原任务 "+describe(r.before)+"（"+r.before.id+"）"]:[]),
      "结果 "+describe(r.after)
    ].join("\n")).join("\n\n");
    if(!await write.approve(`${path} · ${id}\n${preview}`,changed.length>6||changed.some(r=>r.action!=="create"))) throw Error("用户拒绝，整批未写入");
    if(!guard()) throw Error("审批期间项目或授权变化，未写入");
    const saved=await mutateProjectHome(app,path,latest=>{
      if(!guard()||latest.projectId!==id||latest.archived||JSON.stringify(latest.tasks)!==before) return false;
      latest.tasks=next.tasks;
      const added=next.activity?.slice(data.activity?.length??0)??[];
      (latest.activity??=[]).push(...added);
      latest.updatedAt=formatDate(new Date());
    },guard);
    if(!saved) throw Error("整批提交冲突，未写入，请刷新任务");
    for(const r of changed) if(r.action==="complete"){
      try{write.completed(r.after.id!);}catch{console.warn("任务已提交，活动日志记录失败");}
    }
  }
  if(!live()) throw Error("授权或文件已变化，提交状态请在控制台核对");
  const latest=await loadProjectHome(app,path);
  if(!latest || !live() || latest.data.projectId!==id) throw Error("未能读回，请核对后再操作");
  const receipts=results.map(r=>{
    const matches=latest.data.tasks.filter(t=>t.id===r.after.id);
    const verified=matches.length===1 && JSON.stringify(summary(matches[0]))===JSON.stringify(r.after);
    return {action:r.action,status:verified?r.status:"unverified",task:verified?summary(matches[0]):{id:r.after.id}};
  });
  return {projectId:id,version:file.stat.mtime,verified:receipts.every(r=>r.status!=="unverified"),receipts};
}
