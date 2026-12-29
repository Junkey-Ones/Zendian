import { projectDecision } from "./assistant-brief";
import type { ZENdianAPIV1 } from "./zendian-api";
import type { RecordLease, RecordRequest } from "./project-records";
import { hasSensitiveMaterial } from "./analysis-envelope";

import { canStart } from "./task-flow";

type Change = {expectedRevision:number; changesJson:string; reason:string; completeTaskId?:string} | {draftId:string};

/** Only host code supplies identity and a live run lease. No model-owned object is spread onto a request. */
export function boreProjectGateway(api:ZENdianAPIV1, openProject?:(id:string,taskId:string,authorized:()=>boolean,current:()=>boolean,milestone?:string)=>Promise<void>, revision?:(path:string)=>number|undefined, share?:(message:string,signal:AbortSignal)=>Promise<boolean>) {
  let epoch=0;
  return {
    patrol:{
      openProject,
      caption(project:unknown,title:unknown){
        if(typeof project!=="string" || typeof title!=="string" || hasSensitiveMaterial(project+" "+title)) return;
        const short=(value:string)=>value.replace(/\s+/g," ").trim().slice(0,48);
        return [short(project),short(title)].filter(Boolean).join(" · ");
      },
      permit(){
        const cap=api.getCapabilities();
        if(!cap.allowReadProject||cap.scope==="current-project") return null;
        return {grant:JSON.stringify([epoch,cap.scope,cap.allowReadNotes]),canReview:cap.allowReadNotes};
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
        cap.allowReadNotes,cap.allowManageProject,cap.allowManageTasks,cap.confirmTaskWrites]) : null;
    },
    async stewardRead(signal:AbortSignal){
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
      if(!share||hasSensitiveMaterial(encoded)||!await share(JSON.stringify(payload,null,2),signal))throw Error("未获本次分享许可");
      check();
      if(JSON.stringify(await snapshot())!==encoded)throw Error("来源变化，请重新查询");
      return payload;
    },
    async overview(id?:string, home=false){
      const access=this.access();
      const check=()=>{if(!access||this.access()!==access||(!id&&!this.patrol.permit())) throw Error("未授权");};
      check();
      const projects=await api.listProjects();
      check();
      if(!projects.ok||!projects.data) throw Error("项目不可用");
      const rows=projects.data.filter(p=>!id||p.projectId===id);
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
      const {plan,task:lead,why}=projectDecision(tasks,today);
      const week=plan.week.map(({day,scheduled,deadlines})=>({day,scheduled,deadlines}));
      const evidence=({task,reason,conflict}:{task:typeof tasks[number];reason:string;conflict:boolean})=>{
        const {projectId,projectPath,projectName,id:taskId}=task;
        const version=versions.get(projectPath);
        if(!projectId||!taskId||rows.filter(p=>p.projectId===projectId).length!==1||
          tasks.filter(t=>t.projectPath===projectPath&&t.id===taskId).length!==1||
          (revision&&(!version||version!==revision(projectPath)))||
          hasSensitiveMaterial([projectId,taskId,task.text,reason,projectName].join(" ")))return [];
        const title=this.patrol.caption("",task.text);
        const project=this.patrol.caption(projectName,rows.some(r=>r.name===projectName&&r.path!==projectPath)?projectId:"");
        if(!title||!project)return [];
        return [{...(home ? {homeEligible:!!projectDecision([task],today).task} : {}),projectId,taskId,version,project,title,isCurrent:()=>access===apiAccess()&&revision?.(projectPath)===version,urgent:task.priority==="urgent",reason:conflict?"需要协调开工日期":reason,conflict,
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
      return {...(home?{recommendation}:{}),total:tasks.length,done:tasks.length-pending.length,blocked,overdue,tip,blockedProjects:labels,week,actions};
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
      if(notePath===undefined) return result.data;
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
      if(!share||!signal||!await share(JSON.stringify(note,null,2),signal)) throw Error("未获本次分享许可");
      check();
      const fresh=await api.getStewardContext(target);
      if(!fresh.ok||JSON.stringify(fresh.data)!==JSON.stringify(result.data)||JSON.stringify(await read())!==JSON.stringify(note))
        throw Error("项目或笔记已变化，请重新读取");
      check();
      return {...result.data,note};
    },
    async change(expectedProjectId:string,projectPath:string,change:Change,lease:RecordLease){
      const cap=api.getCapabilities();
      if(!lease.valid() || lease.signal.aborted || !cap.allowReadProject || !cap.allowManageProject)
        throw Error("未授权或执行已结束");
      const target={expectedProjectId,projectPath};
      if("draftId" in change){
        const result=await api.commitProjectChange({...target,draftId:change.draftId},lease);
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
