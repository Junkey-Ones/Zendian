/** @vitest-environment jsdom */
import { updateCodexProviderSettings, getCodexProviderSettings } from '@/providers/codex/settings';
import { updateClaudeProviderSettings, getClaudeProviderSettings } from '@/providers/claude/settings';
import { createSessionToolMCPDispatcher } from '@/core/session-tools/sessionToolMCP';
import { getLocale, setLocale, t } from '@/i18n/i18n';
import Bore from '@/main';
import { createPluginFixture } from '@test/helpers/ClaudianPluginFixture';
import { createFixture } from '@test/helpers/ChatInputHarness';
import { ProjectService } from '@/app/projects/ProjectService';
import { invokeSessionTool } from '@/core/session-tools/invokeSessionTool';
import { SessionMessagingService } from '@/features/chat/session-messaging/SessionMessagingService';

it('starts in Simplified Chinese and restores an explicit English choice after restart',async()=>{
  const f=createPluginFixture(Bore);
  f.installVaultFiles({});
  const previous=getLocale();
  try {
    const first=f.plugin;
    first.projectGateway=gateway();
    first.onload();
    await first.ready;
    expect(first.settings.locale).toBe('zh-CN');
    expect(getLocale()).toBe('zh-CN');
    expect(t('settings.language.name')).toContain('语言');
    expect(t('chat.tabNavigation.newConversation')).toMatch(/[一-龥]/);
    for (const key of ['chat.permissionMode.label','chat.zen.toolRunning','chat.zen.toolBlocked',
      'chat.scheduled.title','common.error'] as const) expect(t(key)).toMatch(/[一-龥]/);
    expect(setLocale('en')).toBe(true);
    await f.host.mutateSettings(s=>{s.locale='en';});
    first.onunload();
    await first['applicationShutdownPromise'];
    setLocale('zh-CN');
    const second=f.createPlugin();
    second.projectGateway=gateway();
    second.onload();
    await second.ready;
    expect(second.settings.locale).toBe('en');
    expect(getLocale()).toBe('en');
    expect(t('settings.language.name')).toBe('Language');
  } finally { await f.dispose(); setLocale(previous); }
});

const rows = ['A','B'].map(projectId=>({projectId,path:projectId+'/同名',name:'同名'}));
const gateway = () => ({
  change: vi.fn(async()=>{throw Error("read only fixture");}),
  access: vi.fn(()=> 'allowed' as string|null),
  list: vi.fn(async()=>rows),
  context: vi.fn(async (id:string,path:string)=>({projectId:id,path,handoff:'成果'+id})),
});

it('boots, persists and reopens the embedded runtime without another plugin',async()=>{
  const f=createPluginFixture(Bore);
  const files=f.installVaultFiles({});
  try {
    const first=f.plugin;
    first.projectGateway=gateway();
    first.onload();
    await first.ready;
    expect(first.registerView).toHaveBeenCalledTimes(1);
    expect(first.addSettingTab).not.toHaveBeenCalled();
    expect(f.host.projects.list()).toHaveLength(2);
    await f.host.mutateSettings(s=>{s.chatFontScale=115; updateCodexProviderSettings(s,{responseVerbosity:'low',cliPathsByHost:{lab:'/synthetic/codex'}}); updateClaudeProviderSettings(s,{promptSuggestions:true});});
    first.onunload();
    await first['applicationShutdownPromise'];
    expect(f.host.projects.list()).toHaveLength(0);
    const second=f.createPlugin();
    second.projectGateway=gateway();
    second.onload();
    await second.ready;
    expect(second.settings.chatFontScale).toBe(115);
    expect(getCodexProviderSettings(second.settings)).toMatchObject({responseVerbosity:'low',cliPathsByHost:{lab:'/synthetic/codex'}});
    expect(getClaudeProviderSettings(second.settings).promptSuggestions).toBe(true);
    expect([...files.keys()].some(k=>k.startsWith('.claudian/')||k.includes('/projects/'))).toBe(false);
  } finally { await f.dispose(); }
});

it('rejects stale access, duplicate identities and independent records',async()=>{
  const api=gateway();
  const projects=new ProjectService(api);
  await projects.refresh();
  expect(projects.list().map(p=>p.name)).toEqual(['同名 · A/同名','同名 · B/同名']);
  expect(projects.captureScope()).toMatchObject({kind:'vault',dedicatedSteward:false});
  expect(projects.captureScope(null)).toMatchObject({kind:'vault',dedicatedSteward:false});
  const scope=projects.captureScope('A');
  api.list.mockResolvedValue([{...rows[0],path:'moved'}]);
  await projects.refresh();
  if(scope.kind==='project') await expect(scope.read()).rejects.toThrow();
  expect(projects.get('A')?.path).toBe('moved');
  api.list.mockResolvedValue([...rows,rows[0]]);
  await projects.refresh();
  expect(()=>projects.captureScope('A')).toThrow();
  await expect(projects.create()).rejects.toThrow();
  await expect(projects.saveMemory()).rejects.toThrow();
  api.access.mockReturnValue(null);
  expect(projects.list()).toEqual([]);
});

async function start(id:string) {
  const api=gateway(), projects=new ProjectService(api);
  await projects.refresh();
  const messaging=new SessionMessagingService({getHost:()=>f.plugin,getActiveConversationId:()=>null,refreshModelControls:()=>{}});
  const binding=messaging.bindSessionTools('conversation-1');
  const f=await createFixture({sessionTools:()=>binding});
  Object.assign(f.plugin,{projects});
  const metadata=f.plugin.getConversationMetadata('conversation-1')!;
  f.plugin.getConversationMetadata.mockReturnValue({...metadata,projectId:id});
  const pending=f.holdNextResponse();
  const sending=f.controller.sendMessage({content:'继续'+id});
  const run=await pending.started;
  const read=(args={})=>invokeSessionTool('zendian_get_steward_context',args,{
    port:binding.port,toolPolicy:{kind:'provider-default'},signal:new AbortController().signal});
  const mcp=createSessionToolMCPDispatcher(({name,args,signal})=>invokeSessionTool(name,args,{
    port:binding.port,toolPolicy:{kind:'provider-default'},signal}));
  return {f,read,run,sending,api,metadata,messaging,mcp};
}

it('runs two input controllers, pins each tool scope and cancels only its own stream',async()=>{
  const a=await start('A'),b=await start('B');
  const tools=await a.mcp.handle({jsonrpc:'2.0',id:1,method:'tools/list'});
  expect(JSON.stringify(tools)).toContain('zendian_get_steward_context');
  const invoke=(name:string,args:object)=>a.mcp.handle({jsonrpc:'2.0',id:2,method:'tools/call',params:{name,arguments:args}});
  expect(JSON.stringify(await invoke('zendian_get_steward_context',{}))).toContain('成果A');
  expect(await invoke('claudian_list_destinations',{projectId:'B'})).toMatchObject({result:{isError:true}});
  expect(await invoke('claudian_read_session',{sessionId:'other'})).toMatchObject({result:{isError:true}});
  a.f.plugin.getConversationMetadata.mockReturnValue({...a.metadata,projectId:'B'});
  expect((await a.read()).isError).toBe(true);
  expect((await a.read({projectId:'B'})).isError).toBe(true);
  await b.f.emit(b.run,{type:'text_delta',text:'B-only'});
  a.f.coordinator.cancel();
  await a.sending;
  expect((await a.read()).isError).toBe(true);
  expect(b.run.cancelCalls).toBe(0);
  expect(JSON.parse((await b.read()).text).handoff).toBe('成果B');
  b.api.access.mockReturnValue(null);
  expect((await b.read()).isError).toBe(true);
  b.run.complete();
  await b.sending;
  expect(JSON.stringify(b.f.state.messages)).toContain('B-only');
  expect(JSON.stringify(a.f.state.messages)).not.toContain('B-only');
  await Promise.all([a.messaging.dispose(),b.messaging.dispose()]);
},5000);

it('discards a context when permission disappears during the read',async()=>{
  const api=gateway(),projects=new ProjectService(api);
  await projects.refresh();
  const scope=projects.captureScope('A');
  if(scope.kind!=='project') throw Error('missing project');
  const pending=scope.read();
  api.access.mockReturnValue(null);
  await expect(pending).rejects.toThrow('项目范围已变化');
});

it('refuses unbound and cancelled calls before contacting the gateway',async()=>{
  const api=gateway(),projects=new ProjectService(api);
  await projects.refresh();
  const messaging=new SessionMessagingService({getHost:()=>{throw Error('unexpected host call');},
    getActiveConversationId:()=>null,refreshModelControls:()=>{}});
  const binding=messaging.bindSessionTools('fixture');
  const controller=new AbortController();
  const read=()=>binding.port.stewardContext!(new AbortController().signal);
  const leave=binding.enterScope!(projects.captureScope(null),controller.signal);
  await expect(read()).rejects.toThrow();
  leave();
  binding.enterScope!(projects.captureScope('A'),controller.signal);
  controller.abort();
  await expect(read()).rejects.toThrow();
  expect(api.context).not.toHaveBeenCalled();
  binding.dispose();
  await messaging.dispose();
});
