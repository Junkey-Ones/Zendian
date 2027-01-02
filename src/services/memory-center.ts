import type {App, FileSystemAdapter} from "obsidian";
import {isDirectVaultFile} from "../homepage/services/ProjectHomeFileResolver";
import {getPluginDataPath} from "../utils/plugin-paths";
import type {ProjectConsoleData} from "../homepage/types";

type ProjectMemory=NonNullable<ProjectConsoleData["workMemory"]>[number];
export const globalCategories={preference:"工作偏好",constraint:"长期约束",goal:"长期目标",decision:"决策"};
type GlobalKind=keyof typeof globalCategories;
type Kind=ProjectMemory["state"]|GlobalKind;
export type LocalMemory=Pick<ProjectMemory,"id"|"text"|"updatedAt"|"reason"|"source"|"sourceMtime"> & {
  state:Kind; stale:boolean;
};
export type MemoryEdit =
  | {itemId?:string; state:Kind; text:string; reason:string; source?:string; sourceMtime?:number}
  | {itemId:string; forget:true}
  | {undo:string};
export type LocalMemoryPage={
  rows:LocalMemory[];
  home:string;
  version:number;
  undo?:string;
  undoLabel?:string;
  sources:()=>{path:string;mtime:number}[];
  save?:(edit:MemoryEdit,current:()=>boolean)=>Promise<void>;
};
export type ProjectTarget={projectPath:string;expectedProjectId:string};
export type LocalMemoryReader=(target:ProjectTarget)=>Promise<LocalMemoryPage>;
export type MemoryScope={kind:"global"}|({kind:"project"}&ProjectTarget);
export type MemoryCenter=(scope:MemoryScope)=>Promise<LocalMemoryPage>;

type Entry={id:string;state:GlobalKind;text:string;reason:string;origin:"manual";confirmedAt:string};
type Store={schema:1;revision:number;entries:Entry[]};
const validText=(v:unknown):v is string=>typeof v==="string"&&!!v.trim()&&v.length<=300&&!/[\x00-\x1f]/.test(v);
const category=(v:unknown):v is GlobalKind=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(globalCategories,v);
const conflict="全局记忆已变化，请重新读取后再修改。";
const key=(text:string)=>text.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();

function decode(raw:string|null):Store{
  if(raw===null)return {schema:1,revision:0,entries:[]};
  const data:Store=JSON.parse(raw);
  const ids=new Set<string>();
  if(data?.schema!==1||!Number.isSafeInteger(data.revision)||data.revision<1||
    !Array.isArray(data.entries)||data.entries.length>40||Object.keys(data).length!==3)throw Error("无效版本");
  for(const row of data.entries){
    if(!row||row.origin!=="manual"||Object.keys(row).length!==6||!validText(row.id)||ids.has(row.id)||
      !category(row.state)||!validText(row.text)||!validText(row.reason)||typeof row.confirmedAt!=="string"||
      !Number.isFinite(Date.parse(row.confirmedAt)))throw Error("无效记录");
    ids.add(row.id);
  }
  return data;
}

// Only the desktop settings host receives this capability. No provider or MCP registration.
export function createMemoryCenter(app:App,project:LocalMemoryReader,active:()=>boolean){
  const adapter=app.vault.adapter as FileSystemAdapter;
  const path=getPluginDataPath(app,"global-memory.json");
  const manifest=getPluginDataPath(app,"manifest.json");
  const root=adapter.getBasePath?.();
  let disposed=false;
  let undo:{after:string;previous:Entry[];label:string;token:string;until:number}|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  function clearUndo(){clearTimeout(timer);undo=undefined;}
  const live=()=>!disposed&&active()&&app.vault.adapter===adapter&&root===adapter.getBasePath?.()&&path===getPluginDataPath(app,"global-memory.json");
  const safe=()=>!!root&&live()&&!path.split("/").some(p=>!p||p==="."||p===".."||/[\\:]/.test(p))&&isDirectVaultFile(app,manifest);

  const read:MemoryCenter=async scope=>{
    if(!live())throw Error("仓库已关闭");
    if(scope.kind==="project")return project({projectPath:scope.projectPath,expectedProjectId:scope.expectedProjectId});
    if(scope.kind!=="global"||!safe())throw Error("无效的记忆范围");
    let raw:string|null=null;
    if(await adapter.exists(path)){
      if(!safe()||!isDirectVaultFile(app,path))throw Error("记忆路径不可用");
      raw=await adapter.read(path);
    }
    if(!live())throw Error("仓库已关闭");
    const store=decode(raw);
    if(undo&&(undo.after!==raw||undo.until<=Date.now()))clearUndo();
    const last=undo;
    return {
      home:path,version:store.revision,undo:last?.token,undoLabel:last?.label,sources:()=>[],
      rows:store.entries.map(({id,state,text,reason,confirmedAt})=>({id,state,text,reason,updatedAt:confirmedAt,stale:false})),
      async save(edit,current){
        const check=()=>{if(!current()||!safe())throw Error("页面或仓库已变化，请重新读取。");};
        check();
        let entries=store.entries.slice();
        let label="";
        if("undo" in edit){
          if(!last||last!==undo||edit.undo!==last.token||last.until<=Date.now())throw Error("撤销已失效。");
          entries=last.previous;
        }else{
          const index=entries.findIndex(e=>e.id===edit.itemId);
          const old=entries[index];
          if(edit.itemId!==undefined&&!old)throw Error(conflict);
          if("forget" in edit){
            if(!old||edit.forget!==true)throw Error(conflict);
            entries.splice(index,1);
          }else{
            if(!category(edit.state)||!validText(edit.text)||!validText(edit.reason)||
              edit.source!==undefined||edit.sourceMtime!==undefined)throw Error("请检查类别、内容和记录理由。");
            if(!old&&entries.length>=40)throw Error("已达 40 条上限。");
            if(entries.some(e=>e.id!==old?.id&&key(e.text)===key(edit.text)))throw Error("已有相同内容，请编辑原记忆。");
            const next:Entry={id:old?.id??crypto.randomUUID(),state:edit.state,text:edit.text.trim(),
              reason:edit.reason.trim(),origin:"manual",confirmedAt:new Date().toISOString()};
            if(old)entries[index]=next;else entries.push(next);
            label="移除新增 · "+next.text;
          }
          if(old)label="恢复 · "+old.text;
        }
        const after=JSON.stringify({schema:1,revision:store.revision+1,entries},null,2);
        decode(after);
        if(raw===null){
          // DataAdapter.process requires an existing file. Exclusive creation never truncates a concurrent first save.
          const load=require;
          const fs:typeof import("node:fs")=load("fs");
          check();
          try{fs.writeFileSync(root+"/"+path,after,{flag:"wx",mode:0o600});}
          catch(e){throw Error((e as {code?:string}).code==="EEXIST"?conflict:"无法创建全局记忆文件。");}
        }else{
          if(!isDirectVaultFile(app,path))throw Error(conflict);
          let failure="无法更新全局记忆，请重新读取。";
          try{
            const written=await adapter.process(path,before=>{
              check();
              if(before!==raw||!isDirectVaultFile(app,path)){failure=conflict;throw Error(conflict);}
              return after;
            });
            if(written!==after)throw Error(failure);
          }catch{throw Error(failure);}
        }
        clearUndo();
        if(live()&&!("undo" in edit)){
          undo={after,previous:store.entries,label,token:crypto.randomUUID(),until:Date.now()+300000};
          timer=setTimeout(clearUndo,300000);
        }
      },
    };
  };
  return {read,dispose(){disposed=true;clearUndo();}};
}
