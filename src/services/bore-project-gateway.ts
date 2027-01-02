import type { createBoreWorkspace } from "./bore-workspace";
import { projectDecision } from "./assistant-brief";
import type { ZENdianAPIV1 } from "./zendian-api";
import type { RecordLease, RecordRequest } from "./project-records";
import { hasSensitiveMaterial } from "./analysis-envelope";

import { canStart } from "./task-flow";

type Change = {expectedRevision:number; changesJson:string; reason:string; completeTaskId?:string} | {draftId:string};

/** Only host code supplies identity and a live run lease. No model-owned object is spread onto a request. */
export function boreProjectGateway(api:ZENdianAPIV1, openProject?:(id:string,taskId:string,authorized:()=>boolean,current:()=>boolean,milestone?:string)=>Promise<void>, revision?:(path:string)=>number|undefined, share?:(message:string,signal:AbortSignal)=>Promise<boolean>, workspace?:ReturnType<typeof createBoreWorkspace>, autonomous?:WeakSet<object>) {
  let epoch=0;
  return {
    rights:workspace?(steward:boolean)=>{
      const cap=api.getCapabilities(),mode=workspace.mode(steward);
      return Object.freeze({mode,tasks:mode!=="readonly"&&cap.allowManageTasks,
        records:mode!=="readonly"&&cap.allowManageProject,editNotes:mode!=="readonly"&&cap.allowEditNotes});
    }:undefined,
    includeBrief:()=>!!workspace?.configured(false),
    workspace:workspace?.invoke,
    captureRecall:workspace?.captureRecall,
    patrol:{
      permissions:workspace?.permissions,
      openProject,
      caption(project:unknown,title:unknown){
        if(typeof project!=="string" || typeof title!=="string" || hasSensitiveMaterial(project+" "+title)) return;
        const short=(value:string)=>value.replace(/\s+/g," ").trim().slice(0,48);
        return [short(project),short(title)].filter(Boolean).join(" · ");
      },
      permit(){
        const cap=api.getCapabilities();
        if(!cap.allowReadProject||cap.scope==="current-project") return null;
        // Preserve the original cold-start scope encoding on disk. Epoch only fences live requests.
        return {cacheScope:JSON.stringify([0,cap.scope,cap.allowReadNotes]),grant:JSON.stringify([epoch,cap.scope,cap.allowReadNotes]),canReview:cap.allowReadNotes};
      },
      async review(){
        if(!this.permit()?.canReview) throw Error("未授权");
        const result=await api.getAgenda();
        if(!result.ok||!result.data) throw Error("日程不可用");
        const {pending,overdue,riskCount}=result.data as {pending:number;overdue:number;riskCount:number};
        if(![pending,overdue,riskCount].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error("日程无效");
        const {decision}=result.data as {decision?:{projectId?:string;taskId?:string;coordinate?:boolean}};
        const valid=(id:unknown):id is string=>typeof id==="string"&&/^[\w.:-]{1,128}$/.test(id)&&!hasSensitiveMaterial(id);
        const focus=decision&&valid(decision.projectId)&&valid(decision.taskId)
          ? {projectId:decision.projectId,taskId:decision.taskId,coordinate:decision.coordinate===true} : undefined;
        return {pending,overdue,riskCount,focus};
      },
    },
    invalidateAccess(){ epoch++; },
    access(){
      const cap=api.getCapabilities();
      return cap.allowReadProject ? JSON.stringify([epoch,cap.scope,cap.scope==="current-project"?cap.currentProjectPath:null,
        cap.allowReadNotes,cap.allowManageProject,cap.allowManageTasks,cap.confirmTaskWrites,workspace?.permissions.read()]) : null;
    },
    async stewardRead(signal:AbortSignal,steward=true){
      const grant=this.patrol.permit()?.grant;
      const check=()=>{if(!grant||signal.aborted||this.patrol.permit()?.grant!==grant)throw Error("全库授权已变化");};
      check();
      const snapshot=async()=>{
        const {total,done,blocked,overdue,week,actions}=await this.overview();
        check();
        return {total,done,blocked,overdue,week,actions:actions.slice(0,3).map(({projectId,taskId,version,title,reason,conflict})=>
          ({projectId,taskId,version,title,reason,conflict}))};
      };
      const payload=await snapshot();
      const encoded=JSON.stringify(payload);
      if(hasSensitiveMaterial(encoded)||(!workspace?.configured(steward)&&(!share||!await share(JSON.stringify(payload,null,2),signal))))throw Error("未获本次分享许可");
      check();
      if(JSON.stringify(await snapshot())!==encoded)throw Error("来源变化，请重新查询");
      return payload;
    },
    async overview(id?:string, home=false, patrol=false, calendar=false, weekOffset=0){
      const access=this.access();
      const check=()=>{if(!access||this.access()!==access||(!id&&!this.patrol.permit())) throw Error("未授权");};
      check();
      const projects=await api.listProjects();
      check();
      if(!projects.ok||!projects.data) throw Error("项目不可用");
      const rows=projects.data.filter(p=>id?p.projectId===id:!p.archived);
      if(id&&rows.length!==1) throw Error("项目不可用");
      const versions=new Map(rows.map(p=>[p.path,revision?.(p.path)]));
      const result=await api.queryTasks(id?{projectId:id,projectPath:rows[0].path}:{});
      check();
      if(!result.ok||!result.data) throw Error("任务不可用");
      const paths=new Map(rows.map(p=>[p.path,p.projectId]));
      const tasks=result.data.filter(t=>paths.has(t.projectPath)&&paths.get(t.projectPath)===t.projectId);
      const pending=tasks.filter(t=>!t.completed);
      const now=new Date();
      const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
      const overdue=pending.filter(t=>t.due&&t.due<today).length;
      const {plan,task:lead,why,coordinate}=projectDecision(tasks,today);
      const validId=(id:unknown):id is string=>typeof id==="string"&&/^[\w.:-]{1,128}$/.test(id)&&!hasSensitiveMaterial(id);
      const summary=patrol?{pending:pending.length,overdue:plan.overdue,riskCount:plan.risks.length,
        focus:lead&&validId(lead.projectId)&&validId(lead.id)?{projectId:lead.projectId,taskId:lead.id,coordinate:!!coordinate}:undefined}:undefined;
      const week=plan.week.map(({day,scheduled,deadlines},i)=>{
        if(!calendar||!weekOffset)return {day,scheduled,deadlines};
        const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+7*weekOffset+i,12);
        const date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
        return {day:date,scheduled:pending.filter(t=>(t.startDate||t.due||"9999")<=date&&(t.due||t.startDate||"")>=date).length,
          deadlines:pending.filter(t=>t.due===date).length};
      });
      // Calendar evidence can cover the entire backlog. Index ambiguous IDs once.
      function duplicates<T>(keys:T[]){
        const seen=new Set<T>(), repeated=new Set<T>();
        for(const key of keys){
          if(seen.has(key))repeated.add(key);
          seen.add(key);
        }
        return repeated;
      }
      const ambiguousProjects=duplicates(rows.map(p=>p.projectId));
      const sharedNames=duplicates(rows.map(p=>p.name));
      const taskKey=(task:typeof tasks[number])=>JSON.stringify([task.projectPath,task.id]);
      const ambiguousTasks=duplicates(tasks.map(taskKey));
      const evidence=({task,reason,conflict}:{task:typeof tasks[number];reason:string;conflict:boolean})=>{
        const {projectId,projectPath,projectName,id:taskId}=task;
        const version=versions.get(projectPath);
        if(!projectId||!taskId||ambiguousProjects.has(projectId)||
          ambiguousTasks.has(taskKey(task))||
          (revision&&(!version||version!==revision(projectPath)))||
          hasSensitiveMaterial([projectId,taskId,task.text,reason,projectName].join(" ")))return [];
        const title=this.patrol.caption("",task.text);
        const project=this.patrol.caption(projectName,sharedNames.has(projectName)?projectId:"");
        if(!title||!project)return [];
        return [{...(home ? {homeEligible:!!projectDecision([task],today).task} : {}),projectId,taskId,version,project,title,
          ...(patrol?{schedule:{start:task.startDate,due:task.due,time:task.dueTime}}:{}),isCurrent:()=>access===apiAccess()&&revision?.(projectPath)===version,urgent:task.priority==="urgent",reason:conflict?"需要协调开工日期":reason,conflict,
          async validate(){
            check();
            if(!version||revision?.(projectPath)!==version)throw Error("来源变化");
            const fresh=await api.queryTasks({projectId,projectPath});
            check();
            const matches=fresh.data?.filter(t=>t.id===taskId);
            if(!fresh.ok||matches?.length!==1||JSON.stringify(matches[0])!==JSON.stringify(task)||
              revision?.(projectPath)!==version)throw Error("任务变化");
            const ctx=await api.getStewardContext({expectedProjectId:projectId,projectPath});
            check();
            if(!ctx.ok||(ctx.data as {version?:number})?.version!==version||revision?.(projectPath)!==version)throw Error("项目变化");
            return ()=>access===apiAccess()&&revision?.(projectPath)===version;
          }}];
      };
      const actions=plan.suggestions.flatMap(evidence);
      const apiAccess=()=>this.access();
      // Reuse the authorized task snapshot. No per-project API requests.
      const batches=patrol ? rows.map(({path})=>{
        const subset=tasks.filter(t=>t.projectPath===path);
        const local=projectDecision(subset,today).plan;
        const facts={total:subset.length,done:subset.filter(t=>t.completed).length,risks:local.risks.length,
          blocked:subset.filter(t=>!t.completed&&!canStart(t)).length,overdue:local.overdue};
        return local.suggestions.flatMap(evidence).slice(0,3).map(item=>({...item,facts}));
      }).filter(group=>group.length) : undefined;
      // UI only. Do not expand the steward tool payload or patrol prompt.
      const agenda=calendar ? pending.flatMap(task=>{
        const start=task.startDate||task.due, end=task.due||task.startDate;
        if(start&&end&&(start>week[week.length-1].day||end<week[0].day||start>end))return [];
        const reason=start===end?start||"未排期":start+" 至 "+end;
        return evidence({task,reason,conflict:false}).map(item=>({
          item,start,end,priority:task.priority,due:task.due,time:task.dueTime,
          navigate:openProject&&item.version?async(active:()=>boolean)=>{
            const current=()=>active()&&item.isCurrent();
            check();
            if(!current())throw Error("来源变化");
            await openProject(item.projectId,item.taskId,()=>access===apiAccess(),current);
          }:undefined
        }));
      }) : undefined;
      const first=actions[0];
      const blocked=pending.filter(t=>!canStart(t)).length;
      const tip=first ? (first.conflict?"先核对排期":"建议先推进")+" · "+first.project+" · "+first.title : blocked?"先协调等待事项，核对前置任务。":
        pending.length?"请在项目控制台核对待办与排期。":tasks.length?"当前任务已完成，可以复盘交付。":"暂无任务，先在项目控制台安排下一步。";
      const groups=new Map<string,number>();
      for(const task of pending) if(!canStart(task)) groups.set(task.projectPath,(groups.get(task.projectPath)??0)+1);
      const labels=rows.filter(p=>groups.has(p.path)).map(p=>{
        const shared=rows.some(other=>other.path!==p.path&&other.name===p.name);
        const label=this.patrol.caption(p.name,shared?p.projectId??"未分配编号":"");
        return (label||"项目名称已隐藏")+"（"+groups.get(p.path)+" 项）";
      });
      const recommendation=home && lead ? evidence({task:lead,reason:why,conflict:false})[0] : undefined;
      return {...(agenda?{agenda}:{}),...(batches?{groups:batches,summary}:{}),...(home?{recommendation}:{}),total:tasks.length,done:tasks.length-pending.length,blocked,overdue,tip,blockedProjects:labels,week,actions};
    },
    async prepareProjectDraft(id:string,path:string,version:number,current:()=>boolean){
      const grant=this.access();
      const valid=()=>!!grant && api.getCapabilities().scope!=="current-project" && this.access()===grant && current() && revision?.(path)===version;
      if(!valid() || !/^[\w.:-]{1,128}$/.test(id) || hasSensitiveMaterial(id) || !Number.isSafeInteger(version)) throw Error("项目引用无效");
      const rows=(await this.list()).filter(row=>row.projectId===id);
      if(!valid() || rows.length!==1 || rows[0].path!==path || rows[0].archived) throw Error("项目已变化");
      const context=await this.context(id,path) as {projectId:string;projectPath:string;version:number};
      if(!valid() || context.projectId!==id || context.projectPath!==path || context.version!==version) throw Error("请刷新项目");
      return valid;
    },
    async list(){
      const result=await api.listProjects();
      return result.ok ? result.data??[] : [];
    },
    async context(expectedProjectId:string,projectPath:string,notePath?:string,signal?:AbortSignal){
      const access=this.access();
      const target={expectedProjectId,projectPath};
      const result=await api.getStewardContext({expectedProjectId,projectPath});
      if(!result.ok || !result.data) throw Error("项目已变化、材料敏感或未授权");
      if(notePath===undefined){
        if(workspace?.mode(false)==="readonly") return {...result.data,allowed:{manageProject:false,manageTasks:false,readNotes:api.getCapabilities().allowReadNotes}};
        return result.data;
      }
      const check=()=>{
        if(!signal||signal.aborted||!access||this.access()!==access||!api.getCapabilities().allowReadNotes)
          throw Error("未授权读取笔记");
      };
      const read=async()=>{
        check();
        const note=await api.notes("readNote",{path:notePath,projectRoot:projectPath});
        check();
        if(!note.ok||!note.data||hasSensitiveMaterial(JSON.stringify(note.data))) throw Error("笔记越界、不可用或含敏感内容");
        return note.data;
      };
      const note=await read();
      if(!workspace?.configured(false)&&(!share||!signal||!await share(JSON.stringify(note,null,2),signal))) throw Error("未获本次分享许可");
      check();
      const fresh=await api.getStewardContext(target);
      if(!fresh.ok||JSON.stringify(fresh.data)!==JSON.stringify(result.data)||JSON.stringify(await read())!==JSON.stringify(note))
        throw Error("项目或笔记已变化，请重新读取");
      check();
      return {...result.data,note};
    },
    async change(expectedProjectId:string,projectPath:string,change:Change,lease:RecordLease){
      const cap=api.getCapabilities();
      if(workspace?.mode(false)==="readonly"||!lease.valid() || lease.signal.aborted || !cap.allowReadProject || !cap.allowManageProject)
        throw Error("未授权或执行已结束");
      const target={expectedProjectId,projectPath};
      if("draftId" in change){
        if(workspace?.mode(false)==="unrestricted")autonomous?.add(lease);
        const result=await api.commitProjectChange({...target,draftId:change.draftId},lease).finally(()=>autonomous?.delete(lease));
        if(!result.ok) throw Error(result.error??"未提交");
        return result.data;
      }
      const {expectedRevision,reason,changesJson,completeTaskId}=change;
      if(typeof changesJson!=="string"||changesJson.length>12000||!Number.isFinite(expectedRevision))
        throw Error("变更列表或版本无效");
      let changes: RecordRequest["changes"];
      try { changes=JSON.parse(changesJson); } catch { throw Error("变更列表必须是 JSON 数组"); }
      if(!Array.isArray(changes)||hasSensitiveMaterial(JSON.stringify([changes,reason]))) throw Error("变更无效或包含敏感材料");
      if(completeTaskId!==undefined && (!cap.allowManageTasks||!cap.confirmTaskWrites)) throw Error("未授权完成任务");
      const result=await api.previewProjectChange({...target,version:expectedRevision,reason,changes,completeTaskId},lease);
      if(!result.ok) throw Error(result.error??"预览失败");
      if(hasSensitiveMaterial(JSON.stringify(result.data))) throw Error("预览含敏感材料，请在本机处理");
      return result.data;
    },
  };
}
