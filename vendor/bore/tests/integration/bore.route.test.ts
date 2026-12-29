/** @vitest-environment jsdom */
import * as fs from 'node:fs/promises';
import {confirm} from '@/shared/modals/ConfirmModal';
import {updateCodexProviderSettings} from '@/providers/codex/settings';
import {ClaudeExecutionRequestEncoder} from '@/providers/claude/execution/ClaudeExecutionRequestEncoder';
import type {ProviderSessionConfig} from '@/core/execution';
import {stewardSession} from '@/features/chat/StewardChat';
import Bore from '@/main';
import {createPluginFixture} from '@test/helpers/ClaudianPluginFixture';
import {modelCatalogCases} from '@test/helpers/providerModelCatalogs';
import {FakeSession} from '@test/helpers/ChatExecutionHarness';
import {ProviderRegistry} from '@/core/providers/ProviderRegistry';
import {updateClaudeProviderSettings} from '@/providers/claude/settings';
import {getProviderPickerModelOptions} from '@/shared/toolbar/providerPickerModelOptions';
vi.mock('@/shared/modals/ConfirmModal',()=>({confirm:vi.fn(async()=>true)}));
it.each([[false,false],[true,false],[false,true]])('routes the native toolbar steward=%s loadFailure=%s',async (steward,loadFailure)=>{
 const f=createPluginFixture(Bore);
 const adapter=f.app.vault.adapter;
 const file=(p:string)=>adapter.basePath+'/'+p;
 Object.assign(adapter,{getBasePath:()=>adapter.basePath});
 adapter.exists.mockImplementation(async p=>fs.stat(file(p)).then(()=>true,()=>false));
 adapter.read.mockImplementation(p=>fs.readFile(file(p),'utf8'));
 adapter.write.mockImplementation((p,v)=>fs.writeFile(file(p),v));
 adapter.mkdir.mockImplementation(async p=>{await fs.mkdir(file(p),{recursive:true});});
 adapter.list.mockImplementation(async path=>({files:(await fs.readdir(file(path))).map(k=>path+'/'+k),folders:[]}));
 const sessions:FakeSession[]=[];
 vi.spyOn(ProviderRegistry,'createExecutionBackend').mockImplementation((host,providerId='claude')=>({providerId,createSession(config){
   const environment=host.getRuntimeHost(providerId).environmentText;
   expect(environment).toContain('placeholder-'+providerId);
   expect(environment).not.toContain(providerId==='claude'?'placeholder-codex':'placeholder-claude');
   expect(config.resumeSeed).toEqual({});
   const native=new FakeSession(providerId,'local-'+providerId);
   sessions.push(native);
   return native;
 }}));
 const plugin=f.plugin;
 plugin.projectGateway={change:async()=>{throw Error()},access:()=>'allowed',list:async()=>[{projectId:'lab',path:'lab',name:'测试'}],context:async()=>{throw Error()}};
 try{
 plugin.onload();await plugin.ready;
 await f.host.mutateSettings(s=>{
  for(const c of modelCatalogCases.slice(0,2)) c.populate(s);
  updateCodexProviderSettings(s,{environmentVariables:'OPENAI_API_KEY=placeholder-codex'});
  updateClaudeProviderSettings(s,{discoveredModels:[{value:"sonnet",label:"Shared",description:"",supportedEffortLevels:["low","high"],reasoningMetadataResolved:true}],loadUserSettings:false,environmentVariables:'ANTHROPIC_DEFAULT_SONNET_MODEL=mimo-local\nANTHROPIC_BASE_URL=https://stub.invalid\nANTHROPIC_AUTH_TOKEN=placeholder-claude'});
 });
 const models=getProviderPickerModelOptions(()=>plugin.settings);
 expect(models[0].label).toContain('mimo-local');
 const codex=models.find(x=>x.providerId==='codex')!;
 const profiles=await Promise.all([models[0],codex].map((x,i)=>f.host.profiles.save({
   name:'local-'+i,description:'',prompt:'PROFILE-'+i,providerId:x.providerId,model:x.value,reasoning:i?'high':'low',permissionMode:null
 })));
 const record=await f.host.createConversation({providerId:'claude',selectedModel:'sonnet',projectId:steward?undefined:'lab',boreKind:steward?'steward':undefined});
 if(!steward && !loadFailure){
   const other=await f.host.createConversation({providerId:'claude',selectedModel:'sonnet'});
   const forkSource={sessionId:'synthetic-parent',resumeAt:'synthetic-step'};
   await f.host.updateConversation(other.id,{providerState:{forkSource}});
   const expected=f.host.getConversationMetadata(other.id)!;
   const route={expected,from:'claude',providerId:'claude',model:'sonnet',profileId:profiles[0].id,
     archive:'x'.repeat(70000),selections:{selectedReasoning:'low'}};
   const switching=f.host.switchBoreRoute(other.id,route);
   const delayed=f.host.updateConversation(other.id,{selectedReasoning:'high'});
   await switching;
   await delayed;
   expect.soft(f.host.getConversationSummary(other.id)?.selectedReasoning).toBe('low');
   expect.soft(f.host.getConversationMetadata(other.id)?.boreArchive?.length).toBe(70000);
   await expect(f.host.switchBoreRoute(other.id,{...route,profileId:undefined})).rejects.toThrow();
   const back={...route,expected:f.host.getConversationMetadata(other.id)!,profileId:undefined,restoreIndex:0,archive:''};
   await expect(f.host.switchBoreRoute(other.id,{...back,model:'different'})).rejects.toThrow();
   await f.host.switchBoreRoute(other.id,back);
   expect(f.host.getConversationMetadata(other.id)?.providerState).toMatchObject({forkSource});
 }
 const view=f.createUnopenedView({});
 document.body.append(view.containerEl);
 view.registerEvent=vi.fn();await view.onOpen();
 const tab=(await view["tabManager"]!.createTab(record.id))!;
 expect(tab.conversationId).toBe(record.id);
 const click=(s:string)=>{const el=tab.dom.inputWrapper.querySelector<HTMLElement>(s)??document.querySelector<HTMLElement>(s);expect(el,s).toBeTruthy();el!.click();};
 tab.dom.inputEl.value='draft';
 const runtime=tab.session.runtime;
 await runtime.ensureModel();runtime.model.state.messages=[{role:'user',id:'old',content:'OLD-PRIVATE',timestamp:1,
 images:[{id:'img',name:'OLD-IMAGE.png',mediaType:'image/png',data:'YWJj',size:3,source:'paste'}],
 toolCalls:[{id:'call',name:'Read',input:{},status:'completed',result:'OLD-TOOL'}]}];
 await f.host.updateConversation(record.id,{sessionId:'OLD-NATIVE',providerState:{private:'OLD-STATE'},resumeAtMessageId:'OLD-CHECKPOINT'});
 expect(f.host.getConversationMetadata(record.id)?.sessionId).toBe('OLD-NATIVE');
 const ready=async(provider:string)=>{
   await vi.waitFor(()=>expect(tab.providerId).toBe(provider));
   await vi.waitFor(()=>expect(runtime.admitsConversationOperations).toBe(true));
   const metadata=f.host.getConversationMetadata(record.id)!;
   expect(metadata.projectId).toBe(steward?undefined:'lab');expect(metadata.sessionId).toBeNull();
   expect(metadata.resumeAtMessageId).toBeUndefined();
   expect(metadata.boreTranscripts).toContain('OLD-NATIVE');
   expect(metadata.boreTranscripts).toContain('OLD-IMAGE.png');
   expect(metadata.boreTranscripts).toContain('OLD-TOOL');
   const history=tab.dom.inputWrapper.previousElementSibling?.querySelector('details') as HTMLDetailsElement;
   history.open=true;
   history.dispatchEvent(new Event('toggle'));
   expect(history.textContent).toContain('OLD-TOOL');
   expect(history.textContent).toContain('OLD-IMAGE.png');
   expect(history.querySelector('button')?.textContent).toBe('恢复原生会话');
   expect(JSON.stringify({...metadata,boreTranscripts:undefined})).not.toMatch(/OLD-NATIVE|OLD-STATE|OLD-CHECKPOINT/);
   expect(tab.dom.inputEl.value).toBe('draft');
   expect(tab.conversationId).toBe(record.id);
   expect(f.host.getConversationMetadata(record.id)?.boreArchive).toContain('OLD-PRIVATE');
 };
 click('.claudian-model-btn');
 click('[data-menu-key=back]');
 click('[data-provider=codex]');
 const count=vi.mocked(confirm).mock.calls.length;
 const queued=vi.spyOn(runtime.model,'hasQueuedInput','get').mockReturnValue(true);
 click('.claudian-model-option');
 await Promise.resolve();
 expect(confirm).toHaveBeenCalledTimes(count);
 queued.mockRestore();
 vi.mocked(confirm).mockResolvedValueOnce(false);
 click('.claudian-model-option');
 await new Promise(resolve=>setTimeout(resolve,0));
 expect(runtime.providerId).toBe('claude');
 expect(runtime.model.state.messages[0].content).toBe('OLD-PRIVATE');
 const failed=vi.spyOn(f.host,'switchBoreRoute').mockRejectedValueOnce(Error('local save failed'));
 click('.claudian-model-option');
 await vi.waitFor(()=>expect(failed).toHaveBeenCalled());
 await vi.waitFor(()=>expect(runtime.admitsConversationOperations).toBe(true));
 expect(runtime.providerId).toBe('claude');
 expect(f.host.getConversationMetadata(record.id)?.sessionId).toBe('OLD-NATIVE');
 failed.mockRestore();
 if(loadFailure){
   const load=vi.spyOn(f.host,'loadConversationForSession').mockRejectedValueOnce(Error('read failed'));
   click('.claudian-model-option');
   await vi.waitFor(()=>expect(load).toHaveBeenCalled());
   await vi.waitFor(()=>expect(runtime.isIdle).toBe(true));
   expect(runtime.model.inputController.canStartSessionMessage).toBe(false);
   await runtime.model.inputController.sendMessage({content:'blocked'});
   expect(sessions.flatMap(s=>s.requests)).toHaveLength(0);
   expect(tab.dom.inputEl.value).toBe('draft');
   await view.onClose();
   plugin.onunload();await plugin['applicationShutdownPromise'];
   const reopened=f.createPlugin();reopened.projectGateway=plugin.projectGateway;
   reopened.onload();await reopened.ready;
   await reopened['chatHost'].loadConversationList();
   expect(await reopened['chatHost'].loadConversationForSession(record.id)).toMatchObject({
     providerId:'codex',sessionId:null,projectId:'lab',messages:[],boreArchive:expect.stringContaining('OLD-PRIVATE')
   });
   return;
 }
 click('.claudian-model-option');
 await ready('codex');
 const slider=tab.dom.inputWrapper.querySelector<HTMLInputElement>('[data-menu-key=effort]')!;
 slider.value='0';
 slider.dispatchEvent(new Event('change'));
 await vi.waitFor(()=>expect(f.host.getConversationSummary(record.id)?.selectedReasoning).toBe('low'));
 for(const p of profiles){
   click('[data-menu-key=profiles]');
   click('[data-menu-key="option:profile:'+p.id+'"]');
   await ready(p.providerId);
   expect(f.host.getConversationSummary(record.id)?.profileId).toBe(p.id);
   const sending=runtime.model.inputController.sendMessage({content:'B02-local'});
   await vi.waitFor(()=>expect(sessions.some(x=>x.providerId===p.providerId&&x.requests.length)).toBe(true));
   const active=sessions.find(x=>x.providerId===p.providerId&&x.requests.length)!;
   const request=active.requests[0];
   const previousCalls=vi.mocked(confirm).mock.calls.length;
   click('[data-menu-key=profiles]');
   click('[data-menu-key="option:profile:'+profiles.find(x=>x!==p)!.id+'"]');
   await new Promise(resolve=>setTimeout(resolve,0));
   expect(confirm).toHaveBeenCalledTimes(previousCalls);
   if(p.providerId==='claude'){
     const host=f.host.providerHost.getRuntimeHost('claude');
     const cli=vi.spyOn(host,'resolveCliPath').mockResolvedValueOnce(null).mockResolvedValue('/stub/claude');
     const encode=()=>new ClaudeExecutionRequestEncoder({host}).encode(request,{workingDirectory:adapter.basePath} as ProviderSessionConfig,new AbortController(),undefined,{});
     await expect(encode()).rejects.toThrow('未找到 Claude Code CLI');
     const encoded=await encode();
     expect(encoded.options.env).toMatchObject({ANTHROPIC_AUTH_TOKEN:'placeholder-claude',ANTHROPIC_DEFAULT_SONNET_MODEL:'mimo-local'});
     expect(encoded.options.env).not.toHaveProperty('OPENAI_API_KEY');
     cli.mockRestore();
   }
   expect(request.configuration).toMatchObject({model:p.model,reasoning:p.reasoning});
   expect(JSON.stringify(request)).not.toMatch(/OLD-(PRIVATE|IMAGE|TOOL|NATIVE|CHECKPOINT)/);
   expect(request.configuration.systemInstructions.instructions).toContain(steward?'般若全库智能管家':p.prompt);
   active.runs[0].emit({type:'text_delta',text:'local'});
   active.runs[0].complete();active.runs[0].events.end();await sending; await vi.waitFor(()=>expect(runtime.isIdle).toBe(true));
   tab.dom.inputEl.value='draft';
 }
 expect(sessions.filter(s=>s.requests.length).map(s=>[s.providerId,s.requests.length])).toEqual([["claude",1],["codex",1]]);
 const blank=(await view['tabManager']!.createTab(null))!;
 expect(blank.providerId).toBe('codex');
 blank.dom.inputEl.value='new draft';
 const choose=(selector:string)=>blank.dom.inputWrapper.querySelector<HTMLButtonElement>(selector)!.click();
 choose('.claudian-model-btn');
 choose('[data-menu-key=back]');
 choose('[data-provider=claude]');
 choose('.claudian-model-option');
 await vi.waitFor(()=>expect(blank.providerId).toBe('claude'));
 expect(blank.dom.inputEl.value).toBe('new draft');
 expect(blank.conversationId).toBeNull();
 await view.onClose();
 plugin.onunload();await plugin['applicationShutdownPromise'];
 const second=f.createPlugin();second.projectGateway=plugin.projectGateway;
 second.onload();await second.ready;
 await second['chatHost'].loadConversationList();
 if(steward) expect(await stewardSession(second['chatHost'],'claude')).toBe(record.id);
 expect(second['chatHost'].getConversationMetadata(record.id)).toMatchObject({
  providerId:'codex',selectedModel:codex.value,profileId:profiles[1].id,selectedReasoning:'high',boreArchive:expect.stringContaining('OLD-PRIVATE'),
  boreTranscripts:expect.stringContaining('OLD-TOOL'),
  ...(steward?{boreKind:'steward'}:{projectId:'lab'})
 });
 const reopened=second['chatHost'];
 const back={expected:reopened.getConversationMetadata(record.id)!,from:'codex',providerId:'claude',
   model:'sonnet',restoreIndex:0,archive:'local-only',selections:{selectedReasoning:'low'}};
 await expect(reopened.switchBoreRoute(record.id,{...back,providerId:'codex'})).rejects.toThrow();
 await expect(reopened.switchBoreRoute(record.id,{...back,profileId:profiles[0].id})).rejects.toThrow();
 await reopened.switchBoreRoute(record.id,back);
 expect(reopened.getConversationMetadata(record.id)).toMatchObject({providerId:'claude',sessionId:'OLD-NATIVE',
   resumeAtMessageId:'OLD-CHECKPOINT',providerState:{private:'OLD-STATE'}});
 expect(sessions.flatMap(session=>session.requests)).toHaveLength(2);
 }finally{await f.dispose();document.body.replaceChildren();}
});

it('distinguishes an identical raw model ID even when the labels match', async () => {
  const {ModelSelector}=await import('@/shared/toolbar/ModelSelector');
  const parent=document.createElement('div');
  const settings={boreProvider:'left',model:'same',reasoning:null};
  const onModelChange=vi.fn(async (_model:string,provider?:string)=>{settings.boreProvider=provider!;});
  const config=ProviderRegistry.getChatUIConfig('claude');
  new ModelSelector(parent,{
    getSettings:()=>settings,
    getCapabilities:()=>ProviderRegistry.getCapabilities('claude'),
    getUIConfig:()=>({...config,getModelOptions:()=>['left','right'].map(providerId=>({providerId,label:'同名',value:'same'}))}),
    getEffortReturnPoints:()=>new Map(),onModelChange,onEffortLevelChange:async()=>{},
  });
  parent.querySelector<HTMLButtonElement>('[data-provider=right]')!.click();
  const item=parent.querySelector<HTMLButtonElement>('.claudian-model-option')!;
  expect(item.getAttribute('aria-selected')).toBe('false');
  item.click();
  expect(onModelChange).toHaveBeenCalledWith('same','right');
});

import {ClaudianView} from '@/features/chat/ClaudianView';
import {WorkspaceLeaf} from 'obsidian';
import {StewardPatrol} from '@/app/projects/StewardPatrol';
it.each([false,true])('opens the AI choice in the correct same-name project draft without sending, steward=%s',async(steward)=>{
 const f=createPluginFixture(Bore);
 const sessions:FakeSession[]=[];
 vi.spyOn(ProviderRegistry,'createExecutionBackend').mockImplementation((_host,providerId='claude')=>({providerId,createSession(){
   const session=new FakeSession(providerId,'local');
   sessions.push(session);
   return session;
 }}));
 const rows=['first','second'].map(projectId=>({projectId,path:projectId+'/同名',name:'同名'}));
 const actions=rows.map(({projectId})=>({projectId,project:'同名',taskId:'same',title:'任务'+projectId,reason:'逾期',
   version:7,conflict:false,urgent:false,validate:async()=>()=>true}));
 const overview=async()=>({actions,total:2,done:0,blocked:0,overdue:2,tip:'本机'});
 const gateway={permit:()=>({grant:'fixture',canReview:true}),review:async()=>({pending:2,overdue:2,riskCount:0})};
 const patrol=new StewardPatrol(f.app,gateway,undefined,overview);
 const plugin=f.plugin;
 plugin.projectGateway={change:async()=>{throw Error()},access:()=>'allowed',list:async()=>rows,context:async()=>{throw Error()},overview};
 try{
   plugin.onload();await plugin.ready;await plugin.refreshProjects();
   const suggest=vi.fn(async()=>({input:100,output:40,lines:[{index:1,text:'协调开工时间'},{index:0,text:'核对交付进度'}]}));
   const openAdvice=vi.fn();
   const generate=async()=> (await patrol.previewAdvice({provider:'fixture',valid:()=>true,preview:()=>({}),suggest})).generate();
   const view=new ClaudianView(new WorkspaceLeaf(),f.host,()=>{},plugin.projectGateway,undefined,patrol,openAdvice);
   document.body.append(view.containerEl);
   view.registerEvent=vi.fn();await view.onOpen();
   const manager=view['tabManager']!;
   const tab=steward?(await manager.createTab(await stewardSession(f.host,'claude')))!:
     manager.getActiveTab()??(await manager.createTab(null))!;
   await vi.waitFor(()=>expect(tab.dom.messagesEl.textContent).toContain('生成 AI 建议'));
   Array.from(tab.dom.messagesEl.querySelectorAll('button')).find(b=>b.textContent==='生成 AI 建议')!.click();
   expect(openAdvice).toHaveBeenCalledOnce();
   expect(suggest).not.toHaveBeenCalled();
   await generate();
   expect(tab.dom.messagesEl.textContent).not.toContain('生成 AI 建议');
   await vi.waitFor(()=>expect(tab.dom.messagesEl.textContent).toContain('AI 生成'),{timeout:2500});
   expect(!!tab.dom.messagesEl.querySelector('.bore-brief')).toBe(steward);
   const button=tab.dom.messagesEl.querySelector<HTMLButtonElement>('.claudian-local-tip button')!;
   expect(button.textContent).toContain('协调开工时间');
   button.click();
   await vi.waitFor(()=>expect(manager.getActiveTab()?.dom.inputEl.value).toContain('项目 second 的任务 same'));
   expect(sessions.flatMap(s=>s.requests)).toHaveLength(0);
   expect(suggest).toHaveBeenCalledOnce();
   await view.onClose();
 }finally{patrol.stop();await f.dispose();document.body.replaceChildren();}
});
