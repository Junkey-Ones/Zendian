/** @vitest-environment jsdom */
import * as fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {setup} from './boreLab';
import * as history from '@/providers/claude/history/ClaudeHistoryStore';
import Bore from '@/main';
import {createPluginFixture} from '@test/helpers/ClaudianPluginFixture';
import {FakeSession} from '@test/helpers/ChatExecutionHarness';
import {ProviderRegistry} from '@/core/providers/ProviderRegistry';
import {updateClaudeProviderSettings} from '@/providers/claude/settings';
import {invokeSessionTool} from '@/core/session-tools/invokeSessionTool';
import {stewardSession} from '@/features/chat/StewardChat';
import {projectPrompt} from '@/features/chat/Overview';
import {boreProjectGateway} from '../../../../src/services/bore-project-gateway';
import {renderMemory} from '../../../../src/homepage/components/WorkMemory';

// New stdio server per read. Replace only the Obsidian CLI transport with IPC.
async function external(api:ReturnType<typeof setup>['api']){
 const {dispatch}=await import("../../../../scripts/zendian-mcp.mjs");
 const child=spawn(process.execPath,['--input-type=module','-e',`
 import {serve} from './zendian-mcp.mjs';
 await serve(process.stdin,r=>console.log(JSON.stringify(r)),'lab',false,
  (vault,name,args,write)=>new Promise(resolve=>{
    process.once('message',resolve);
    process.send(Buffer.from(JSON.stringify({vault,name,args,write})).toString('base64'));
  }));
 process.disconnect();`],{cwd:resolve('../../scripts'),env:{},stdio:['pipe','pipe','pipe','ipc']});
 let output='';
 child.stdout!.on('data',chunk=>output+=chunk);
 child.on('message',async payload=>child.send(await dispatch({vault:{getName:()=>'lab'},plugins:{plugins:{zendian:{api}}}},payload)));
 const closed=once(child,'close');
 const call=(id:number,path:string)=>({id,method:'tools/call',params:{name:'getStewardContext',arguments:{projectPath:path,expectedProjectId:'A'}}});
 child.stdin!.end([{id:1,method:'initialize'},{method:'notifications/initialized'},call(2,'B'),call(3,'A')]
  .map(x=>JSON.stringify({jsonrpc:'2.0',...x})).join('\n')+'\n');
 expect((await closed)[0]).toBe(0);
 const [init,bad,good]=output.trim().split('\n').map(x=>JSON.parse(x).result);
 expect(init.serverInfo.name).toBe('zendian');
 expect(bad.isError).toBe(true);
 expect(good.isError).toBe(false);
 return JSON.parse(good.content[0].text);
}

it('hands a same-name project from the fixed steward to chat, cites evidence and reads committed memory over fresh stdio',async()=>{
 const f=createPluginFixture(Bore);
 const adapter=f.app.vault.adapter;
 const file=(p:string)=>adapter.basePath+'/'+p;
 Object.assign(adapter,{getBasePath:()=>adapter.basePath});
 adapter.exists.mockImplementation(async p=>fs.stat(file(p)).then(()=>true,()=>false));
 adapter.read.mockImplementation(p=>fs.readFile(file(p),'utf8'));
 adapter.write.mockImplementation((p,v)=>fs.writeFile(file(p),v));
 adapter.mkdir.mockImplementation(async p=>{await fs.mkdir(file(p),{recursive:true});});
 adapter.list.mockImplementation(async path=>({files:(await fs.readdir(file(path))).map(k=>path+'/'+k),folders:[]}));
 const lab=setup(adapter.basePath);
 Object.assign(lab.app.vault,{adapter});
 lab.permissions.allowReadNotes=true;
 const share=vi.fn(async(_message:string)=>true);
 const gateway=boreProjectGateway(lab.api,undefined,path=>lab.rows.find(r=>r.id===path)?.file.stat.mtime,share);
 const sessions:FakeSession[]=[];
 vi.spyOn(ProviderRegistry,'createExecutionBackend').mockImplementation((_,providerId='claude')=>({providerId,createSession(config){
   const native=Object.assign(new FakeSession(providerId,'lab-'+sessions.length),{config});
   sessions.push(native);
   return native;
 }}));
 const plugin=f.plugin;
 plugin.projectGateway={...gateway,patrol:undefined,stewardRead:gateway.stewardRead.bind(gateway),overview:gateway.overview.bind(gateway)};
 try{
 plugin.onload();await plugin.ready;
 await f.host.mutateSettings(s=>{updateClaudeProviderSettings(s,{discoveredModels:[{value:'sonnet',label:'本地合成',description:''}],loadUserSettings:false,environmentVariables:'ANTHROPIC_BASE_URL=https://stub.invalid\nANTHROPIC_AUTH_TOKEN=placeholder-claude'});});
 const view=f.createUnopenedView({});
 document.body.append(view.containerEl);
 view.registerEvent=vi.fn();await view.onOpen();
 const sessionId='11111111-2222-4333-8444-555555555555';
 const sessionPath=file(sessionId+'.jsonl');
 vi.mocked(history.locateSDKSessions).mockImplementation(async(_,ids)=>new Map(ids.map(id=>[id,{availability:'relocated' as const,sessionPath}])));
 const turn=async(id:string|null,content:string,projectId?:string)=>{
   const tab=(await view['tabManager']!.createTab(id,undefined,{activate:true,seed:projectId?{projectId}:undefined}))!;
   const runtime=tab.session.runtime;
   await vi.waitFor(()=>expect(runtime.admitsConversationOperations).toBe(true));
   const previous=sessions.length;
   const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
   const sending=runtime.model.inputController.sendMessage({content,images:projectId?[{id:'pixel',name:'pixel.png',mediaType:'image/png',data,size:68,source:'paste'}]:undefined});
   await vi.waitFor(()=>expect(sessions.slice(previous).some(s=>s.runs.length)).toBe(true));
   const active=sessions.at(-1)! as FakeSession & {config:import('@/core/execution').ProviderSessionConfig};
   if(projectId)expect(JSON.stringify(active.requests[0].input)).toContain(data);
   let sequence=0;
   const call=async(name:string,args:Record<string,unknown>={})=>{
     const identity={toolCallId:'gateway-'+(++sequence),toolScope:{kind:'main' as const}};
     active.runs[0].emit({type:'tool_started',...identity,name:'zendian_'+name,input:args});
     const result=await invokeSessionTool('zendian_'+name,args,{signal:new AbortController().signal,port:active.config.sessionTools,toolPolicy:active.requests[0].toolPolicy});
     active.runs[0].emit({type:'tool_completed',...identity,content:result.text,isError:result.isError});
     if(result.isError)throw Error(result.text);
     return JSON.parse(result.text);
   };
   return {tab,call,finish:async()=>{
     const chunks=['**合成','答复**'];
     // Fake provider owns the native JSONL, production reader hydrates it on restart.
     if(active.requests[0].toolPolicy.kind==='provider-default'&&active.requests[0].toolPolicy.bore==='project'){
       const entries=['user','assistant'].map((role,i)=>({type:role,uuid:'msg-'+i,parentUuid:i?'msg-0':null,
         sessionId,timestamp:new Date().toISOString(),message:{role,content:i?[{type:'text',text:chunks.join('')}]:content}}));
       await fs.writeFile(sessionPath,entries.map(e=>JSON.stringify(e)).join('\n')+'\n');
     }
     for(const text of chunks)active.runs[0].emit({type:'text_delta',text});
     active.runs[0].complete();active.runs[0].events.end();await sending;
     await vi.waitFor(()=>expect(runtime.isIdle).toBe(true));
     expect(view.containerEl.textContent).toContain('合成答复');
   }};
 };
 const read='get_steward_context',preview='preview_project_change',commit='commit_project_change';
 const botId=await stewardSession(f.host,'claude','sonnet');
 const bot=await turn(botId,'先推进什么？');
 expect((await bot.call(read)).actions[0].projectId).toBe('A');
 await expect(bot.call(read,{notePath:'A/依据.md'})).rejects.toThrow();
 await bot.finish();
 const general=await turn((await f.host.createConversation({providerId:'claude',selectedModel:'sonnet'})).id,'查看全库安排');
 expect((await general.call(read)).total).toBe(2);
 await expect(general.call(read,{notePath:'A/依据.md'})).rejects.toThrow();
 await general.finish();
 const selected=f.host.projects.list().find(p=>p.name==='同名 · A')!;
 expect(selected.id).toBe('A');
 const action=(await gateway.overview()).actions[0];
 expect((await action.validate())()).toBe(true);
 const chat=await turn(null,projectPrompt(action),selected.id);
 const record={id:chat.tab.conversationId!};
 expect(f.host.getConversationSummary(record.id)?.projectId).toBe('A');
 for(const notePath of ['','   ','B/依据.md','A/../B/依据.md','A//依据.md'])await expect(chat.call(read,{notePath})).rejects.toThrow();
 const notePath='A/依据.md';
 share.mockResolvedValueOnce(false);
 await expect(chat.call(read,{notePath})).rejects.toThrow('许可');
 share.mockImplementationOnce(async()=>{await fs.writeFile(file(notePath),'合成证据X');return true;});
 await expect(chat.call(read,{notePath})).rejects.toThrow('变化');
 await fs.writeFile(file(notePath),'合成证据A');
 const stop=new AbortController();
 share.mockImplementationOnce(async()=>{stop.abort();return true;});
 await expect(gateway.context('A','A',notePath,stop.signal)).rejects.toThrow();
 share.mockImplementationOnce(async()=>{lab.permissions.allowReadNotes=false;return true;});
 await expect(chat.call(read,{notePath})).rejects.toThrow();
 lab.permissions.allowReadNotes=true;
 const summary=f.host.getConversationSummary(record.id)!;
 const lookup=vi.spyOn(f.host,'getConversationSummary');
 share.mockImplementationOnce(async()=>{lookup.mockReturnValue({...summary,projectId:'B'});return true;});
 try{await expect(chat.call(read,{notePath})).rejects.toThrow('归属');}finally{lookup.mockRestore();}
 const calls=share.mock.calls.length;
 const nested='A/子项目/依据.md';
 await fs.mkdir(file('A/子项目'));
 await fs.writeFile(file(nested),'子项目证据');
 const folder=vi.spyOn(lab.app.vault,'getAbstractFileByPath');
 folder.mockImplementation(path=>path==='A/子项目'?lab.rows[1].folder:lab.rows.find(r=>r.id===path)?.folder??null);
 lab.rows[0].note.path=nested;
 try{
   await expect(chat.call(read,{notePath:nested})).rejects.toThrow('越界');
 }finally{lab.rows[0].note.path=notePath;folder.mockRestore();}

 await fs.unlink(file(notePath));
 await fs.symlink(file('B/依据.md'),file(notePath));
 try{
   await expect(chat.call(read,{notePath})).rejects.toThrow();
   expect(share.mock.calls).toHaveLength(calls);
 }finally{
   await fs.unlink(file(notePath));
   await fs.writeFile(file(notePath),'合成证据A');
 }
 const ctx=await chat.call(read,{notePath});
 expect(ctx.note.content).toBe('合成证据A');
 expect(ctx.actions[0]).toMatchObject({id:'t',text:'校验A'});
 const change={kind:'memory',state:'decision',text:'采用合成证据A',reason:'校验完成',source:ctx.note.path,sourceMtime:ctx.note.mtime};
 const input={expectedRevision:String(ctx.version),reason:'核验',changesJson:JSON.stringify([change]),completeTaskId:'t'};
 const expired=await chat.call(preview,input);
 const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+301000);
 try{await expect(chat.call(commit,{draftId:expired.draftId})).rejects.toThrow();}finally{clock.mockRestore();}
 const home=file(lab.rows[0].file.path);
 const linked=await chat.call(preview,input);
 await fs.rename(home,home+'.saved');
 await fs.symlink(home+'.saved',home);
 try{
   await expect(chat.call(commit,{draftId:linked.draftId})).rejects.toThrow();
   expect(lab.confirm).not.toHaveBeenCalled();
 }finally{await fs.unlink(home);await fs.rename(home+'.saved',home);}
 const draft=await chat.call(preview,input);
 expect(JSON.stringify(draft)).toContain(change.text);
 expect(lab.process).not.toHaveBeenCalled();
 expect((await chat.call(commit,{draftId:draft.draftId})).receipt.completedTaskId).toBe('t');
 expect(lab.confirm.mock.calls[0][1]).toContain(notePath);
 await chat.finish();
 expect(view.containerEl.textContent).toContain('zendian_commit_project_change');
 const cards=Array.from(view.containerEl.querySelectorAll<HTMLElement>(".claudian-tool-header"));
 cards.filter(card=>card.textContent?.includes("zendian_commit_project_change")).at(-1)!.click();
 expect(view.containerEl.textContent).toContain('completedTaskId');
 const ui=document.createElement('div');
 const data=JSON.parse(await fs.readFile(file('A/项目主页.home'),'utf8'));
 renderMemory(ui,lab.app,data,'A',()=>{},async()=>false);
 expect(ui.textContent).toContain(change.text);
 expect(JSON.parse(await fs.readFile(file('B/项目主页.home'),'utf8')).workMemory).toBeUndefined();
 const fresh=await external(lab.api);
 expect(fresh.decisions[0]).toMatchObject({text:data.workMemory[0].text,evidence:{source:notePath,sourceMtime:17}});
 expect(fresh.lastDone.id).toBe('t');
 await view.onClose();
 await f.host.updateConversation(record.id,{sessionId,providerState:{providerSessionId:sessionId}});
 plugin.onunload();await plugin['applicationShutdownPromise'];
 const second=f.createPlugin();second.projectGateway=plugin.projectGateway;
 second.onload();await second.ready;
 const host=second['chatHost'];
 await host.loadConversationList();
 expect(await stewardSession(host,'claude')).toBe(botId);
 const restored=await host.loadConversationForSession(record.id);
 expect(restored?.projectId).toBe('A');
 expect(restored?.messages.map(m=>m.content)).toEqual([projectPrompt(action),'**合成答复**']);
 }finally{await f.dispose();document.body.replaceChildren();}
});

import {ClaudianView} from '@/features/chat/ClaudianView';
import {WorkspaceLeaf} from 'obsidian';
import {sessionProjectId} from '@/features/chat/tabs/draftSeed';

it('opens the referenced task in a separate native composer and returns to the same bot journal',async()=>{
 const f=createPluginFixture(Bore);
 const lab=setup();
 const urgent=JSON.parse(lab.rows[1].raw);urgent.tasks[0].priority="high";lab.rows[1].raw=JSON.stringify(urgent);
 lab.permissions.allowReadNotes=true;
 Object.assign(f.app.vault,{getFiles:()=>lab.rows.map(r=>r.file),read:lab.app.vault.read});
 const plugin=f.plugin;
 plugin.projectGateway=lab.gateway;
 Object.assign(plugin,{register:vi.fn()});
 const requests=vi.fn();
 vi.spyOn(ProviderRegistry,'createExecutionBackend').mockImplementation((_,providerId='claude')=>({providerId,createSession(){
   requests();throw Error('no execution');
 }}));
 try{
   plugin.onload();await plugin.ready;
   const patrol=plugin['patrol']!;
   const view=new ClaudianView(new WorkspaceLeaf(),f.host,()=>{},lab.gateway,undefined,patrol);
   document.body.append(view.containerEl);
   view.registerEvent=vi.fn();await view.onOpen();
   const manager=view['tabManager']!;
   const active=()=>manager.getActiveTab()!;
   const id=await stewardSession(f.host,'claude','sonnet');
   await manager.createTab(id,undefined,{activate:true});
   await patrol.run();
   const event=()=>active().dom.messagesEl.querySelector<HTMLDetailsElement>('[data-patrol-id]');
   await vi.waitFor(()=>expect(event()).toBeTruthy());
   const original=event()!.dataset.patrolId;
   event()!.open=true;
   await vi.waitFor(()=>expect(event()?.textContent).toContain('打开项目专聊'));
   const project=patrol.currentFocus()!.projectId;
   expect(project).toBe('B');
   expect(event()?.textContent).toContain('校验'+project);
   Array.from(event()!.querySelectorAll('button')).find(b=>b.textContent==='打开项目专聊')!.click();
   await vi.waitFor(()=>expect(sessionProjectId(active().session.runtime)).toBe(project));
   await vi.waitFor(()=>expect(active().controllers.drafts.isEmpty).toBe(false));
   expect(event()).toBeNull();
   view.containerEl.querySelector<HTMLButtonElement>('button[aria-label="智能管家"]')!.click();
   await vi.waitFor(()=>expect(active().conversationId).toBe(id));
   await vi.waitFor(()=>expect(event()?.dataset.patrolId).toBe(original));
   expect(requests).not.toHaveBeenCalled();
   expect(lab.process).not.toHaveBeenCalled();
   await view.onClose();
 }finally{await f.dispose();document.body.replaceChildren();}
});

import {renderSnapshot} from '../../../../src/homepage/components/ProjectSnapshot';

it('projects separate home records, opens a scoped unsent question and reads the same version via MCP',async()=>{
 const f=createPluginFixture(Bore);
 const lab=setup();
 const plugin=f.plugin;
 plugin.projectGateway=lab.gateway;
 Object.assign(plugin,{register:vi.fn()});
 const requests=vi.fn();
 vi.spyOn(ProviderRegistry,'createExecutionBackend').mockImplementation((_,providerId='claude')=>({providerId,createSession(){
   requests();throw Error('no execution');
 }}));
 const edit=vi.fn(),add=vi.fn();
 Object.assign(lab.app,{workspace:{getLastOpenFiles:()=>[]}});
 const panel=document.createElement('div');
 const render=(i:number,ask?:()=>Promise<void>)=>{
   panel.replaceChildren();
   const row=lab.rows[i],data=JSON.parse(row.raw);
   renderSnapshot(panel,{app:lab.app,data,tasks:data.tasks,path:row.id,files:[],kind:data.type,status:'进行中',
     version:row.file.stat.mtime,edit,add,ask,stages:vi.fn(),open:vi.fn(),question:vi.fn(),complete:vi.fn()});
 };
 for(const [i,row] of lab.rows.entries()){
   const data=JSON.parse(row.raw);
   data.type=i?'course':'research';
   data.researchStages=[{label:'实验',state:'current'}];
   data.workMemory=[{id:'m',state:'decision',text:'决定'+row.id,reason:'测试',updatedAt:'2026-12-20T12:00:00Z'}];
   data.tasks.push({id:'wait',text:'后续'+row.id,blockedBy:['校验'+row.id],requires:['t'],completed:false});
   row.raw=JSON.stringify(data);
   render(i);
   expect(panel.textContent?.includes('阶段 · 实验')).toBe(!i);
   expect(panel.textContent).toContain('决定'+row.id);
   expect(panel.textContent).not.toContain('决定'+lab.rows[1-i].id);
   expect(panel.textContent).toContain('受阻 1');
   expect(panel.textContent).not.toContain('问般若');
   panel.querySelector<HTMLButtonElement>('[data-task-id="t"]')!.click();
   expect(edit.mock.lastCall![0].text).toBe('校验'+row.id);
 }
 const row=lab.rows[0];
 try{
   plugin.onload();await plugin.ready;
   const view=new ClaudianView(new WorkspaceLeaf(),f.host,()=>{},lab.gateway);
   document.body.append(view.containerEl);
   view.registerEvent=vi.fn();await view.onOpen();
   Object.assign(view.leaf,{view,loadIfDeferred:async()=>{}});
   vi.spyOn(f.app.workspace,'getLeavesOfType').mockReturnValue([view.leaf]);
   vi.spyOn(plugin['views'],'activateView').mockResolvedValue(undefined);
   const prepare=()=>lab.gateway.prepareProjectDraft('A','A',11,()=>true);
   render(0,async()=>plugin.openProjectQuestion('A',11,await prepare()));
   Array.from(panel.querySelectorAll('button')).find(b=>b.textContent==='问般若')!.click();
   const active=()=>view['tabManager']!.getActiveTab()!;
   await vi.waitFor(()=>expect(sessionProjectId(active().session.runtime)).toBe('A'));
   await vi.waitFor(()=>expect(active().controllers.drafts.isEmpty).toBe(false));
   expect(await external(lab.api)).toMatchObject({projectId:'A',version:11,decisions:[{text:'决定A'}]});
   expect(requests).not.toHaveBeenCalled();
   expect(lab.process).not.toHaveBeenCalled();
   lab.permissions.scope='current-project';
   await expect(prepare()).rejects.toThrow('项目引用无效');
   lab.permissions.scope='all-projects';
   const original=active(), manager=view['tabManager']!, count=manager.getTabCount();
   let checks=0;
   await expect(view.prepareProjectDraft('A','不应写入',()=>++checks===1)).rejects.toThrow();
   expect(manager.getTabCount()).toBe(count);
   expect(manager.getTab(original.id)).toBe(original);
   expect(original.controllers.drafts.isEmpty).toBe(false);
   const valid=await prepare();
   lab.permissions.allowReadProject=false;
   expect(valid()).toBe(false);
   await expect(prepare()).rejects.toThrow();
   lab.permissions.allowReadProject=true;
   row.archived=true;
   await expect(prepare()).rejects.toThrow();
   row.archived=false;
   await expect(lab.gateway.prepareProjectDraft('A','B',11,()=>true)).rejects.toThrow();
   row.file.stat.mtime++;
   expect(valid()).toBe(false);
   await expect(prepare()).rejects.toThrow();
   const data=JSON.parse(row.raw);
   data.tasks[0].completed=true;
   data.tasks[1].blockedBy=[];
   row.raw=JSON.stringify(data);render(0);
   expect(panel.textContent).toContain('完成 1/2');
   expect(panel.textContent).not.toContain('受阻');
   expect(panel.querySelector('[data-task-id="wait"]')).toBeTruthy();
   row.raw=JSON.stringify({...data,tasks:[],workMemory:[]});render(0);
   expect(panel.textContent).toContain('添加任务');
   await view.onClose();
 }finally{await f.dispose();document.body.replaceChildren();}
});
