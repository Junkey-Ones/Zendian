import { managementActions, manageProject, type ProjectManagement } from "./bore-project-management";
import type {MemoryQuery} from "./memory-search";
import { isPortableProjectPath } from "../utils/project-path";
import type { App } from "obsidian";
import type { AiBridgeSettings, BoreMode } from "../types/settings.types";
import { findProjectHomeFile, isDirectVaultFile, ownsProjectNote } from "../homepage/services/ProjectHomeFileResolver";
import { hasSensitiveMaterial } from "./analysis-envelope";
import { runNoteAction } from "./vault-assistant";
import { boreTasks } from "./bore-task-plan";
import type { ZENdianAPIV1 } from "./zendian-api";
import type { RecordLease } from "./project-records";

export type BoreRequest = {action:string;name?:string;category?:string;description?:string; projectId?:string; path?:string; keyword?:string; offset?:number;
  expectedRevision?:number; changesJson?:string; text?:string; find?:string};
type Scope={projectId?:string;path?:string;steward:boolean};
type Options={management?:ProjectManagement;captureRecall?:ReturnType<typeof import("./memory-search").createMemorySearch>["captureRecall"];memory?:(q:MemoryQuery,current:()=>boolean)=>Promise<unknown>;app:App;api:ZENdianAPIV1;settings:()=>AiBridgeSettings;
  save:(settings:AiBridgeSettings)=>Promise<void>;
  confirm:(title:string,message:string,signal?:AbortSignal)=>Promise<boolean>;
  completed:(path:string,taskId:string,id:string)=>void};
const modes:BoreMode[]=["readonly","limited","review","unrestricted"];
const safe=(data:unknown)=>{if(hasSensitiveMaterial(JSON.stringify(data)))throw Error("结果含敏感材料，请缩小查询范围");return data;};

export function createBoreWorkspace({management,app,api,settings,save,confirm,completed,memory,captureRecall}:Options){
  // Scope-owned retries share the same outcome, including a rejection. No global prompt cache.
  const batches=new WeakMap<object,Map<string,Promise<unknown>>>();
  const deniedWrites=new WeakSet<object>();
  const limitedRuns=new WeakSet<object>();
  const grants=new WeakMap<object,Map<string,Promise<boolean>>>();
  const mode=(steward:boolean):BoreMode=>{
    const s=settings(), value=steward?s.stewardMode:s.boreMode;
    if(s.scope==="readonly" || (value!==undefined&&!modes.includes(value)))return "readonly";
    return value&&modes.includes(value)?value:steward?"readonly":"review";
  };
  const configured=(steward:boolean)=>modes.includes((steward?settings().stewardMode:settings().boreMode) as BoreMode);
  const permissions={
    read:()=>({...settings()}),
    async set(key:string,value:string|boolean){
      const s={...settings()};
      if(key==="boreMode"||key==="stewardMode"){
        if(value===""){s[key]=undefined;await save(s);return;}
        if(typeof value!=="string"||!modes.includes(value as BoreMode)) throw Error("权限模式无效");
        if(value==="unrestricted"&&!await confirm("启用无限制模式","授权范围内已开启的业务操作将直接执行，包括批量修改和完成任务。仍禁止直接写入项目主页、执行终端和访问范围外的文件。"))return;
        if(JSON.stringify(s)!==JSON.stringify(settings()))throw Error("设置已变化，请重试");
        s[key]=value as BoreMode;
      }else if(key==="scope"&&(value==="current-project"||value==="all-projects"||value==="readonly")){
        if(s.scope!==value){
          s.scope=value;
          s.allowReadNotes=false;s.allowEditNotes=false;
          s.boreMode="review";s.stewardMode="readonly";
        }
      }else if((key==="allowReadProject"||key==="allowReadNotes"||key==="allowEditNotes"||key==="allowManageTasks"||key==="allowManageProject")&&typeof value==="boolean"){
        s[key]=value;
        if(!s.allowReadProject){s.allowReadNotes=false;s.allowManageProject=false;}
        if(!s.allowReadNotes)s.allowEditNotes=false;
      }else throw Error("权限项无效");
      await save(s);
    }
  };
  async function invoke(scope:Scope,request:BoreRequest,lease:RecordLease){
    const req=structuredClone(request);
    const cap=api.getCapabilities(), start=JSON.stringify(settings());
    const live=()=>!lease.signal.aborted && lease.valid() && start===JSON.stringify(settings()) &&
      api.getCapabilities().allowReadProject && (cap.scope!=="current-project" || (!!cap.currentProjectPath&&api.getCapabilities().currentProjectPath===cap.currentProjectPath));
    const check=()=>{if(!live())throw Error("项目或授权已变化，请重新发起");};
    check();
    if(scope.projectId && req.projectId!==undefined && req.projectId!==scope.projectId) throw Error("禁止跨项目访问");
    const chosen=scope.projectId??req.projectId;
    const search=req.action==="searchProjectMemory"||req.action==="searchGlobalMemory";
    if(search){
      if(!memory||typeof req.keyword!=="string"||Object.keys(req).some(k=>!["action","keyword","projectId"].includes(k)))
        throw Error("记忆查询参数无效");
      if(req.action==="searchGlobalMemory"){
        if(scope.projectId||scope.path||req.projectId!==undefined)throw Error("项目会话只能查询绑定项目");
        const result=await memory({scope:"global",keyword:req.keyword},live);
        check();
        return result;
      }
      if(!chosen)throw Error("请指定唯一项目 ID");
    }
    const rows=await api.listProjects();
    check();
    if(!rows.ok||!rows.data)throw Error("项目列表不可用");
    const allowed=rows.data.filter(p=>!p.archived && p.projectId && (!scope.projectId||p.projectId===scope.projectId&&p.path===scope.path));
    const matches=allowed.filter(p=>p.projectId===chosen);
    if(chosen && (matches.length!==1||rows.data.filter(p=>p.projectId===chosen).length!==1))throw Error("项目 ID 不唯一或超出范围");
    const project=matches[0], path=project?.path;
    if(req.action==="searchProjectMemory"){
      if(!memory||!path||!chosen||!req.keyword)throw Error("项目不可用");
      const result=await memory({scope:"project",keyword:req.keyword,expectedProjectId:chosen,projectPath:path},live);
      check();
      return result;
    }
    const effective=mode(scope.steward),offset=req.offset??0;
    if(!Number.isSafeInteger(offset)||offset<0)throw Error("分页无效");
    const canWrite=effective!=="readonly";
    const canManage=!!management && canWrite && cap.allowManageProject;
    const vaultManage=canManage && !scope.projectId && !scope.path && cap.scope==="all-projects";
    if(req.action==="listProjects")return safe({mode:effective,scope:scope.projectId?"project":cap.scope,
      createProject:vaultManage,registerProject:vaultManage,editProject:canManage,archiveProject:canManage,
      categories:canManage?management?.defaults().projectCategories.map(c=>c.name):undefined,
      manageTasks:canWrite&&cap.allowManageTasks,manageProject:canManage||!!scope.projectId&&canWrite&&cap.allowManageProject,manageRecords:!!scope.projectId&&canWrite&&cap.allowManageProject,readNotes:cap.allowReadNotes,
      projects:allowed.slice(offset,offset+30).map(({projectId,name,path})=>({projectId,name,path})),nextOffset:offset+30<allowed.length?offset+30:null});
    const approve=async(title:string,message:string,risky:boolean,force=false)=>{
      check();
      if(effective==="readonly")throw Error("只读模式禁止写入");
      if(deniedWrites.has(lease.owner))throw Error("本轮已拒绝写入，请停止");
      if(effective==="unrestricted"&&!force)return true;
      if(effective==="limited"&&!risky&&!limitedRuns.has(lease.owner)){
        limitedRuns.add(lease.owner);
        return true;
      }
      const ok=await confirm(title,message,lease.signal);
      if(!ok)deniedWrites.add(lease.owner);
      check();
      return ok;
    };
    if(managementActions.includes(req.action)){
      const fresh=req.action==="createProject"||req.action==="registerProject";
      if(!management||!canManage)throw Error("当前只读或未授权管理项目");
      if(fresh ? !vaultManage||chosen!==undefined : !path||!chosen)throw Error("新建和登记需全项目授权的全局或管家会话，编辑和归档需唯一项目 ID");
      let cache=batches.get(lease.owner);
      if(!cache){cache=new Map();batches.set(lease.owner,cache);}
      const key=JSON.stringify([req.action,chosen,req.path,req.name,req.category,req.description,req.expectedRevision,Object.keys(req).sort()]);
      const prior=cache.get(key);
      if(prior){const receipt=await prior;check();return {...receipt as object,repeated:true};}
      if(cache.size>=12)throw Error("本轮操作过多，请核对后重新发起");
      const pending=manageProject(app,api,management,req,fresh?undefined:{id:chosen!,path:path!},live,
        (title,message,force)=>approve(title,message,force,force)).then(safe);
      cache.set(key,pending);
      return pending;
    }
    if(req.action==="listTasks"||req.action==="applyTasks"||req.action==="project"){
      if(!path||!chosen||!isPortableProjectPath(path))throw Error("请先列出项目并使用唯一 projectId");
      if(req.action==="project"){
        const response=await api.getStewardContext({projectPath:path,expectedProjectId:chosen});
        check();
        if(!response.ok||!response.data)throw Error("项目资料不可用");
        return safe({...response.data,mode:effective,allowed:{manageProject:canManage||!!scope.projectId&&canWrite&&cap.allowManageProject,manageRecords:!!scope.projectId&&canWrite&&cap.allowManageProject,manageTasks:canWrite&&cap.allowManageTasks,readNotes:cap.allowReadNotes}});
      }
      if(req.action==="applyTasks"&&(!canWrite||!cap.allowManageTasks))throw Error("当前只读或未授权管理任务");
      if(req.action==="listTasks")return boreTasks(app,path,chosen,live,offset);
      let cache=batches.get(lease.owner);
      if(!cache){cache=new Map();batches.set(lease.owner,cache);}
      const key=JSON.stringify([chosen,path,req.expectedRevision,req.changesJson]);
      const prior=cache.get(key);
      if(prior){
        const receipt=await prior;
        check();
        return { ...receipt as object, repeated:true };
      }
      if(cache.size>=12)throw Error("本轮已提交多批任务，请核对后重新发起");
      const pending=boreTasks(app,path,chosen,live,offset,{
        revision:req.expectedRevision??-1,json:req.changesJson??"",
        approve:(message,risky)=>approve("确认任务计划",message,risky),completed:tid=>completed(path,tid,chosen)});
      cache.set(key,pending);
      return pending;
    }
    const action=req.action;
    if(action!=="listFiles"&&action!=="searchNotes"&&action!=="readNote"&&action!=="appendNote"&&action!=="replaceText")throw Error("不支持的业务操作");
    const write=action==="appendNote"||action==="replaceText";
    if(write&&(!canWrite||!cap.allowEditNotes||!path))throw Error("仅已授权项目可修改普通笔记");
    if(write&&(!req.text||req.expectedRevision===undefined||hasSensitiveMaterial(JSON.stringify(req))))throw Error("修改笔记需提供正文和最新版本，且不能含敏感内容");
    const root=path??(cap.scope==="current-project"?cap.currentProjectPath:undefined);
    const home=root?findProjectHomeFile(app,root):undefined;
    const original=home?.path;
    const version=home?.stat.mtime;
    const current=()=>live()&&(!root||!!home&&!!original&&home.path===original&&home.stat.mtime===version&&
      findProjectHomeFile(app,root)===home&&isDirectVaultFile(app,original));
    if(root){
      if(!current()||!home)throw Error("项目目录失效或包含链接");
      const data=JSON.parse(await app.vault.read(home));
      const id=chosen??allowed.find(row=>row.path===root)?.projectId;
      if(!current()||!id||data.projectId!==id||data.archived)throw Error("项目身份已变化");
    }
    const allowPath=(p:string)=>isPortableProjectPath(p)&&p.endsWith(".md")&&!hasSensitiveMaterial(p)&&!/(credentials?|secrets?|passwords?|api[-_ ]?keys?|密码|密钥|凭据|私钥|插件配置|系统配置)/i.test(p)
      && (root?ownsProjectNote(app,root,p):isDirectVaultFile(app,p));
    if(req.path && (!allowPath(req.path)||app.vault.getFileByPath(req.path)?.path!==req.path))throw Error("笔记不属于授权范围");
    if(!cap.allowReadNotes||!configured(scope.steward)){
      if(!root&&!cap.allowReadNotes)throw Error("未授权全库笔记，请先选定唯一项目申请本轮授权");
      let map=grants.get(lease.owner);
      if(!map){map=new Map();grants.set(lease.owner,map);}
      const key=JSON.stringify([scope.steward,chosen,root,start]);
      if(!map.has(key))map.set(key,confirm("本轮读取笔记",`允许当前模型在本轮检索和读取「${root??"已授权全库"}」内的普通 Markdown 笔记？匹配的路径、片段与正文将发送给当前模型。不会修改长期权限。`,lease.signal));
      if(!await map.get(key))throw Error("用户拒绝本轮笔记授权，停止检索");
      check();
    }
    const result=await runNoteAction({app,settings:()=>({...settings(),allowReadNotes:true}),active:current,
      current:()=>api.getCapabilities().currentProjectPath,projects:async()=>rows.data!,allowPath,allowContent:body=>!hasSensitiveMaterial(body),
      confirm:(title,message)=>approve(title,message,action==="replaceText"||(req.text?.length??0)>1000)},
      action,{projectRoot:root??undefined,path:req.path,keyword:req.keyword,limit:20,offset,
        text:req.text,find:req.find,expectedMtime:req.expectedRevision});
    check();
    if(!current())throw Error("授权或项目已变化，请核对操作结果");
    if(!result.ok)throw Error(result.error??"笔记操作失败");
    return safe(result.data);
  }
  return {mode,configured,permissions,invoke,captureRecall};
}
