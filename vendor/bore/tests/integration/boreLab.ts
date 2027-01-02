import {createMemorySearch} from '../../../../src/services/memory-search';
import type {MemoryCenter} from '../../../../src/services/memory-center';
import * as fs from 'node:fs';
import { TFile,TFolder } from 'obsidian';
import {createZENdianAPI, type CreateZENdianAPIOptions} from '../../../../src/services/zendian-api';
import {boreProjectGateway} from '../../../../src/services/bore-project-gateway';
import {DEFAULT_SETTINGS} from '../../../../src/types/settings.types';
export function setup(root?:string,autonomousRecords?:WeakSet<object>){
  const permissions={...DEFAULT_SETTINGS.aiBridge, allowManageProject:true,allowManageTasks:true};
  const confirm=vi.fn<NonNullable<CreateZENdianAPIOptions['confirmTaskWrite']>>(async()=>true);
  const rows=['A','B'].map(id=>{
    const file=Object.assign(new TFile(),{path:id+'/项目主页.home',name:'项目主页.home',extension:'home',stat:{mtime:11}});
    const folder=Object.assign(new TFolder(),{path:id,children:[file]});
    const raw=JSON.stringify({name:'同名',schemaVersion:2,projectId:id,tasks:[{id:'t',text:'校验'+id,completed:false}],deliverables:[]});
    const note=Object.assign(new TFile(),{path:id+'/依据.md',extension:'md',stat:{mtime:17}});
    if(root){
      fs.mkdirSync(root+'/'+id,{recursive:true});
      fs.writeFileSync(root+'/'+file.path,raw);
      fs.writeFileSync(root+'/'+note.path,'合成证据'+id);
    }
    return {id,file,folder,note,raw,archived:false};
  });
  const process=vi.fn(async(file:TFile,fn:(s:string)=>string)=>{
    const row=rows.find(r=>r.file===file)!;
    row.raw=fn(root?fs.readFileSync(root+'/'+file.path,'utf8'):row.raw);
    if(root)fs.writeFileSync(root+'/'+file.path,row.raw);
    row.file.stat.mtime++;
  });
  const app={vault:{configDir:".obsidian",
    getMarkdownFiles:()=>rows.map(r=>r.note),getFileByPath:(path:string)=>rows.find(r=>r.file.path===path)?.file??rows.find(r=>r.note.path===path)?.note??null,
    getAbstractFileByPath:(path:string)=>rows.find(r=>r.id===path)?.folder??null,
    read:async(file:TFile)=>root?fs.readFileSync(root+'/'+file.path,'utf8'):rows.find(r=>r.file===file)!.raw,process
  }} as unknown as CreateZENdianAPIOptions['app'];
  let readMemory!:Parameters<NonNullable<CreateZENdianAPIOptions['bindLocalMemory']>>[0];
  let lookup:ReturnType<typeof createMemorySearch>|undefined;
  const api=createZENdianAPI({app,searchExternalMemory:async q=>lookup?lookup.external(q):{ok:false},bindLocalMemory:read=>{readMemory=read;},autonomousRecords,confirmTaskWrite:confirm,getAiSettings:()=>permissions,
    listRawProjects:async()=>rows.map(({id,archived})=>({projectId:id,name:'同名',path:id,type:'generic',status:'active',archived,updatedAt:null})),
    taskSyncService:{getTasks:async path=>JSON.parse(rows.find(r=>r.id===path)!.raw).tasks,
      addTask:vi.fn(),toggleTask:vi.fn(),updateTask:vi.fn()}});
  const gateway=boreProjectGateway(api,undefined,path=>rows.find(r=>r.id===path)?.file.stat.mtime);
  const storage=new Map<string,unknown>();
  const installSearch=(read:MemoryCenter)=>{
    Object.assign(app,{loadLocalStorage:(k:string)=>storage.get(k)??null,saveLocalStorage:(k:string,v:unknown)=>storage.set(k,v)});
    return lookup=createMemorySearch(app,api,read);
  };
  return {app,installSearch,readMemory,permissions,confirm,process,api,gateway,rows};
}

