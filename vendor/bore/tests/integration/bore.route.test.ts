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
import {getClaudeProviderSettings,updateClaudeProviderSettings} from '@/providers/claude/settings';
import {getProviderPickerModelOptions} from '@/shared/toolbar/providerPickerModelOptions';
vi.mock('@/shared/modals/ConfirmModal',()=>({confirm:vi.fn(async()=>true)}));
it.each([
  {steward:false},{steward:true},{steward:false,loadFailure:true},
  ...['profile','config','revoke','content','model','inactive','expired','close','retry'].map(interference=>({steward:false,interference}))
] as {steward:boolean;loadFailure?:boolean;interference?:string}[])('routes the native toolbar $steward $loadFailure $interference',async ({steward,loadFailure,interference})=>{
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
 let grant='allowed';
 const lookup=vi.fn(async(_text:string,current:()=>boolean)=>current()?'AUTO-MEMORY':'');
 plugin.projectGateway={captureRecall:()=>lookup,change:async()=>{throw Error()},access:()=>grant,list:async()=>[{projectId:'lab',path:'lab',name:'测试'}],context:async()=>{throw Error()}};
 try{
 plugin.onload();await plugin.ready;
 await f.host.mutateSettings(s=>{
  for(const c of modelCatalogCases.slice(0,2)) c.populate(s);
  updateCodexProviderSettings(s,{environmentVariables:'OPENAI_API_KEY=placeholder-codex'});
  updateClaudeProviderSettings(s,{visibleModels:["sonnet","opus"],discoveredModels:[{value:"sonnet",label:"Shared",description:"",supportedEffortLevels:["low","high"],reasoningMetadataResolved:true},{value:"opus",label:"Opus",description:""}],loadUserSettings:false,environmentVariables:'ANTHROPIC_DEFAULT_SONNET_MODEL=mimo-local\nANTHROPIC_DEFAULT_OPUS_MODEL=opus-local\nANTHROPIC_BASE_URL=https://stub.invalid\nANTHROPIC_AUTH_TOKEN=placeholder-claude'});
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
 const picker=tab.ui.modelSelector['callbacks'];
 const before=f.host.getConversationMetadata(record.id)!;
 const messages=structuredClone(runtime.model.state.messages);
 await picker.onModelChange('missing','claude');
 expect(f.host.getConversationMetadata(record.id)).toEqual(before);
 const failedPick=vi.spyOn(f.host,"updateConversation").mockRejectedValueOnce(Error('local failure'));
 await expect(picker.onModelChange('opus','claude')).rejects.toThrow();
 failedPick.mockRestore();
 expect(f.host.getConversationMetadata(record.id)).toEqual(before);
 expect(runtime.model.inputController.canStartSessionMessage).toBe(true);
 const switching=picker.onModelChange('opus','claude');
 expect(runtime.model.inputController.canStartSessionMessage).toBe(false);
 await switching;
 expect(f.host.getConversationMetadata(record.id)).toMatchObject({...before,selectedModel:'opus',selectedReasoning:undefined});
 expect(runtime.model.state.messages).toEqual(messages);
 expect(tab.dom.inputEl.value).toBe('draft');
 expect(sessions).toHaveLength(0);
 await picker.onModelChange('sonnet','claude');
 expect(f.host.getConversationMetadata(record.id)?.selectedModel).toBe('sonnet');
 const ready=async(provider:string)=>{
   await vi.waitFor(()=>expect(tab.providerId).toBe(provider));
   await vi.waitFor(()=>expect(runtime.admitsConversationOperations).toBe(true));
   const metadata=f.host.getConversationMetadata(record.id)!;
   expect(metadata.projectId).toBe(steward?undefined:'lab');expect(metadata.sessionId).toBeNull();
   expect(metadata.resumeAtMessageId).toBeUndefined();
   expect(metadata.boreTranscripts).toContain('OLD-NATIVE');
   expect(metadata.boreTranscripts).toContain('OLD-IMAGE.png');
   expect(metadata.boreTranscripts).toContain('OLD-TOOL');
   const history=tab.dom.messagesEl.querySelector('.claudian-past-turns')!;
   expect(history.textContent).toContain('OLD-TOOL');
   expect(history.textContent).toContain('OLD-IMAGE.png');
   expect(history.textContent).toContain('OLD-PRIVATE');
   expect(tab.dom.inputWrapper.previousElementSibling?.querySelector('textarea')).toBeNull();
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
   if(p.providerId==='codex'){
     click('[data-menu-key=profiles]');
     vi.mocked(confirm).mockResolvedValueOnce(false);
     click('[data-menu-key="option:profile:'+p.id+'"]');
     await new Promise(resolve=>setTimeout(resolve,0));
     expect(tab.providerId).toBe('claude');
     expect(vi.mocked(confirm).mock.calls.at(-1)?.[1]).toContain('B11-local');
     expect(sessions.flatMap(x=>x.requests)).toHaveLength(2);
   }
   const change=p.providerId==='codex' && interference;
   const execute=runtime.executionCoordinator.execute.bind(runtime.executionCoordinator);
   if(change){
     vi.spyOn(runtime.executionCoordinator,'execute').mockImplementationOnce(async(submission,signal)=>{
       if(change==='profile') await f.host.profiles.save({...p,prompt:'replaced-after-approval'});
       if(change==='config') await f.host.mutateSettings(s=>{updateCodexProviderSettings(s,{environmentVariables:'OPENAI_API_KEY=placeholder-codex-updated'});});
       if(change==='revoke') grant='revoked';
       if(change==='inactive') await view['tabManager']!.createTab(null);
       if(change==='close') void view['tabManager']!.closeTab(tab.id);
       if(change==='expired') vi.spyOn(Date,'now').mockReturnValue(Date.now()+130000);
       if(change==='content' || change==='retry') return execute({...submission,canonicalText:'injected'},signal);
       if(change==='model') return execute({...submission,configuration:{...submission.configuration,model:'injected'}},signal);
       return execute(submission,signal);
     });
   }
   click('[data-menu-key=profiles]');
   click('[data-menu-key="option:profile:'+p.id+'"]');
   if(change){
     await vi.waitFor(()=>expect(runtime.executionCoordinator.execute).toHaveBeenCalled());
     await vi.waitFor(()=>expect(runtime.isDisposed || runtime.isIdle || sessions.flatMap(s=>s.requests).length>2).toBe(true));
     if(change==='expired') vi.mocked(Date.now).mockRestore();
     expect(sessions.flatMap(s=>s.requests)).toHaveLength(2);
     expect(f.host.getConversationMetadata(record.id)?.boreTranscripts).toContain('B11-local');
     if(change!=='close'&&change!=='inactive') expect(tab.dom.inputEl.value).toBe('draft');
     if(change!=='retry') return;
     const retry=tab.dom.inputWrapper.previousElementSibling!.querySelector('button')!;
     retry.click();retry.click();
   }
   await ready(p.providerId);
   expect(f.host.getConversationSummary(record.id)?.profileId).toBe(p.id);
   const linked=runtime.model.linkedContentController;
   const frozen=vi.spyOn(linked,'getSnapshot').mockReturnValue({...linked.getSnapshot(),path:'OLD-LINK.md'});
   const sending=p.providerId==='claude' ? runtime.model.inputController.sendMessage({content:'B02-local'}) : Promise.resolve();
   await vi.waitFor(()=>expect(sessions.some(x=>x.providerId===p.providerId&&x.requests.length)).toBe(true));
   const active=sessions.find(x=>x.providerId===p.providerId&&x.requests.length)!;
   const request=active.requests[0];
   if(p.providerId==='codex'){
     expect(request.recall).toBeUndefined();
     const preview=vi.mocked(confirm).mock.calls.at(-1)![1];
     expect(preview).toContain('可能产生模型费用');
     expect(request.input).toHaveLength(1);
     expect(request.input[0]).toMatchObject({type:'text',text:preview.split('\n\n').at(-1)});
     expect(JSON.stringify(request)).toContain('B11-local');
     expect(JSON.stringify(request)).not.toMatch(/OLD-|B02-local|placeholder-/);
     expect(request.toolPolicy.kind).toBe('passive');
     expect(tab.dom.inputEl.value).toBe('draft');
   }
   expect(request.context?.linkedContent).toBeUndefined();
   frozen.mockRestore();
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
   active.runs[0].emit({type:'turn_started',accepted:true});
   active.runs[0].emit({type:'text_delta',text:'local'});
   active.runs[0].emit({type:'turn_completed',reason:'completed',nativeAssistantId:'native-a'});active.runs[0].events.end();await sending; await vi.waitFor(()=>expect(runtime.isIdle).toBe(true));
   if(p.providerId==='claude'){
     await picker.onModelChange('opus','claude');
     expect(active.requests).toHaveLength(1);
     expect(await active.requests[0].recall?.()).toBe('');
     const next=runtime.model.inputController.sendMessage({content:'B11-local'});
     await vi.waitFor(()=>expect(active.requests).toHaveLength(2));
     expect(active.requests[1].configuration.model).toBe('opus');
     expect(await active.requests[1].recall?.()).toBe('AUTO-MEMORY');
     expect(active.requests[0].configuration.model).toBe('sonnet');
     await picker.onModelChange('sonnet','claude');
     expect(f.host.getConversationMetadata(record.id)?.selectedModel).toBe('opus');
     active.runs[1].emit({type:'turn_started',accepted:true});
     active.runs[1].emit({type:'text_delta',text:'local-2'});
     active.runs[1].emit({type:'turn_completed',reason:'completed',nativeAssistantId:'native-b'});active.runs[1].events.end();await next;
     await vi.waitFor(()=>expect(runtime.isIdle).toBe(true));
     await picker.onModelChange('sonnet','claude');
   }
   tab.dom.inputEl.value='draft';
 }
 expect(sessions.filter(s=>s.requests.length).map(s=>[s.providerId,s.requests.length])).toEqual([["claude",2],["codex",1]]);
 const prior=f.host.getConversationMetadata(record.id)!;
 expect(prior.title).toBe(record.title);
 expect(prior.boreSegment).toBe(3);
 expect(prior.boreTranscripts).toContain('mimo-local');
 expect(prior.boreTranscripts).toContain('opus-local');
 expect(tab.dom.inputEl.value).toBe('draft');
 await vi.waitFor(()=>expect(plugin.settings.lastSelectedChatModel?.providerId).toBe('codex'));
 const blank=(await view['tabManager']!.createTab(null))!;
 expect(blank.providerId).toBe('codex');
 blank.dom.inputEl.value='new draft';
 await blank.ui.modelSelector['callbacks'].onModelChange('removed-model','claude');
 expect(blank.providerId).toBe('codex');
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
 expect(reopened.getConversationMetadata(record.id)?.boreTurns).toContain('native-a');
 expect(reopened.getConversationMetadata(record.id)?.boreSegment).toBe(3);
 const back={expected:reopened.getConversationMetadata(record.id)!,from:'codex',providerId:'claude',
   model:'sonnet',restoreIndex:0,archive:'local-only',selections:{selectedReasoning:'low'}};
 await expect(reopened.switchBoreRoute(record.id,{...back,providerId:'codex'})).rejects.toThrow();
 await expect(reopened.switchBoreRoute(record.id,{...back,profileId:profiles[0].id})).rejects.toThrow();
 expect(reopened.findBoreResume?.(record.id,'claude','sonnet')).toBe(0);
 const oldEnv=getClaudeProviderSettings(second.settings).environmentVariables;
 await reopened.mutateSettings(s=>{updateClaudeProviderSettings(s,{environmentVariables:oldEnv.replace('placeholder-claude','other-account')});});
 expect(reopened.findBoreResume?.(record.id,'claude','sonnet')).toBeUndefined();
 await expect(reopened.switchBoreRoute(record.id,back)).rejects.toThrow();
 expect(reopened.getConversationMetadata(record.id)?.providerId).toBe('codex');
 await reopened.mutateSettings(s=>{updateClaudeProviderSettings(s,{environmentVariables:oldEnv});});
 await reopened.switchBoreRoute(record.id,back);
 expect(reopened.getConversationMetadata(record.id)).toMatchObject({providerId:'claude',sessionId:'OLD-NATIVE',
   resumeAtMessageId:'OLD-CHECKPOINT',providerState:{private:'OLD-STATE'}});
 expect(sessions.flatMap(session=>session.requests)).toHaveLength(3);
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

   const generate=async()=> (await patrol.previewAdvice({provider:'fixture',valid:()=>true,preview:()=>({}),suggest})).generate();
   const view=new ClaudianView(new WorkspaceLeaf(),f.host,()=>{},plugin.projectGateway,undefined,patrol);
   document.body.append(view.containerEl);
   view.registerEvent=vi.fn();await view.onOpen();
   const manager=view['tabManager']!;
   const tab=steward?(await manager.createTab(await stewardSession(f.host,'claude')))!:
     manager.getActiveTab()??(await manager.createTab(null))!;
   const surface=steward?document.querySelector('.bore-dashboard')!:tab.dom.messagesEl;
   await vi.waitFor(()=>expect(surface.textContent).toContain('本地规则'));
   expect(surface.textContent).not.toContain('生成 AI 建议');
   expect(suggest).not.toHaveBeenCalled();
   await generate();
   expect(surface.textContent).not.toContain('生成 AI 建议');
   await vi.waitFor(()=>expect(surface.textContent).toContain('AI 生成'),{timeout:2500});
   expect(!!surface.querySelector('.bore-brief')).toBe(steward);
   const button=surface.querySelector<HTMLButtonElement>('.claudian-local-tip button')!;
   expect(button.textContent).toContain('协调开工时间');
   button.click();
   await vi.waitFor(()=>expect(manager.getActiveTab()?.dom.inputEl.value).toContain('项目 second 的任务 same'));
   expect(sessions.flatMap(s=>s.requests)).toHaveLength(0);
   expect(suggest).toHaveBeenCalledOnce();
   await view.onClose();
 }finally{patrol.stop();await f.dispose();document.body.replaceChildren();}
});

import {continuityText} from '@/features/chat/tabs/runtime/BoreHandoff';
import {restoreTurns,saveTurns,turnLabel} from '@/core/types/BoreTurn';
import type {ChatMessage} from '@/core/types/chat';

it('uses only visible text of the latest clean exchange',()=>{
 const user:ChatMessage={role:'user',content:'hidden',displayContent:'visible',timestamp:1,id:'local'};
 const reply:ChatMessage={role:'assistant',content:'ok',timestamp:2,id:'a'};
 expect(continuityText([user,reply])).toContain('visible');
 const native={...user,userMessageId:'native',displayContent:undefined,content:'visible\n\n<editor_selection>hidden</editor_selection>'};
 expect(continuityText([native])).toContain('visible');
 expect(continuityText([native])).not.toContain('hidden');
 expect(continuityText([user,reply])).not.toContain('hidden');
 expect(continuityText([user,{...reply,content:'Bearer secret'}])).not.toContain('secret');
 expect(continuityText([user,{...user,displayContent:undefined}])).toBeNull();
 for(const displayContent of ['Bearer placeholder','api_key=stub','data:image/png;base64,YQ==','https://user:pass@example.org','sk-test-token123'])
   expect(continuityText([{...user,displayContent}])).toBeNull();
});

it('rejoins requested models only by matching provider and native assistant id',()=>{
 const message:ChatMessage={role:'assistant',content:'same',timestamp:1,id:'local',assistantMessageId:'native'};
 const raw=saveTurns(undefined,'claude',[{...message,durationSeconds:2,boreTurn:{provider:'claude',model:'sonnet',mapped:'stub'}}]);
 expect(raw).not.toContain('same');
 const other={...message,assistantMessageId:'different'};
 restoreTurns(raw,'codex',[message]);
 expect(turnLabel(message)).toBe('');
 restoreTurns(raw,'claude',[message,other]);
 expect(turnLabel(other)).toBe('');
 expect(turnLabel(message)).toBe('claude · sonnet → stub · 2 秒');
});
