/** @vitest-environment jsdom */
import { applyBorePolicy } from '@/core/execution/borePolicy';
import type { ProviderExecutionRequest } from '@/core/execution';
import { resolveToolPolicy } from '@/providers/claude/execution/ClaudeExecutionRequestEncoder';
import { CLAUDE_SESSION_TOOL_PREFIX } from '@/providers/claude/normalization/claudeSessionToolNames';
import { ConversationTitleGeneration } from '@/features/chat/conversation/ConversationTitleGeneration';

const request:ProviderExecutionRequest={
  input:[],signal:new AbortController().signal,toolPolicy:{kind:'provider-default'},
  configuration:{permissionMode:'yolo',systemInstructions:{kind:'main-agent',instructions:''}},
};

it('only exposes bound tools to Claude and routes vault reads through scope-checked tools',async()=>{
  for(const scope of ['project','vault'] as const){
    const payload=applyBorePolicy(request,'claude',scope);
    const policy=resolveToolPolicy(payload);
    expect(policy.loadsUserMCP).toBe(false);
    expect(payload.configuration.permissionMode).toBe('manual');
    const run=policy.hooks!.PreToolUse[0].hooks[0];
    const call=(tool_name:string)=>run({hook_event_name:'PreToolUse',tool_name} as Parameters<typeof run>[0],
      'id',{signal:request.signal});
    for(const name of ['Bash','Edit','Write','Agent','WebFetch','WebSearch','mcp__outside__send',CLAUDE_SESSION_TOOL_PREFIX+'claudian_create_session']){
      expect(await call(name)).toMatchObject({hookSpecificOutput:{permissionDecision:'deny'}});
    }
    expect(await call('Read')).toMatchObject({hookSpecificOutput:{permissionDecision:'deny'}});
    for(const name of ['zendian_workspace','zendian_get_steward_context',...(scope==='project'?['zendian_preview_project_change','zendian_commit_project_change']:[])])
      expect(await call(CLAUDE_SESSION_TOOL_PREFIX+name)).toEqual({continue:true});
  }
});

it('never promotes a passive call and denies unknown adapters',()=>{
  for(const id of ['opencode','deepseek']){
    const payload=applyBorePolicy(request,id,'project');
    expect(payload.toolPolicy.kind).toBe('passive');
    expect(payload.configuration.permissionMode).toBe('normal');
  }
  for(const id of ['grok','pi','antigravity','codex','claude']){
    expect(applyBorePolicy(request,id,'project').toolPolicy).toEqual({kind:'provider-default',bore:'project'});
    expect(applyBorePolicy({...request,toolPolicy:{kind:'passive'}},id,'project').toolPolicy.kind).toBe('passive');
  }
  expect(()=>applyBorePolicy(request,'unknown','vault')).toThrow();
  expect(applyBorePolicy({...request,toolPolicy:{kind:'passive'}},'codex','vault').toolPolicy.kind).toBe('passive');
});

it('retains a local title without starting a second model call',async()=>{
  const renameConversation=vi.fn(),getService=vi.fn();
  const titles=new ConversationTitleGeneration({host:{
    projects:{captureScope:vi.fn()},settings:{enableAutoTitleGeneration:true},renameConversation,
  } as unknown as ConstructorParameters<typeof ConversationTitleGeneration>[0]['host'],getService});
  await titles.titleFirstTurn('lab',{id:'a',role:'user',timestamp:1,content:'本机合成对话'});
  expect(renameConversation).toHaveBeenCalledWith('lab','本机合成对话');
  expect(getService).not.toHaveBeenCalled();
});

it('isolates agy from parent secrets and shared credentials', async () => {
  const { buildAntigravityRuntimeEnv } = await import('@/providers/antigravity/runtime/AntigravityRuntimeEnvironment');
  vi.stubEnv('BORE_PARENT_SECRET','private');
  try {
    const env = buildAntigravityRuntimeEnv('HOME=/synthetic\nOPENAI_API_KEY=other\nANTHROPIC_AUTH_TOKEN=other\nAGY_TEST=local','agy');
    expect(env).toMatchObject({ HOME:'/synthetic', AGY_TEST:'local' });
    for (const key of ['BORE_PARENT_SECRET','OPENAI_API_KEY','ANTHROPIC_AUTH_TOKEN']) expect(Object.hasOwn(env,key)).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});

it('requires a single-use preview for same-scope history and discards approval after a route change',async()=>{
  const {SessionMessagingService}=await import('@/features/chat/session-messaging/SessionMessagingService');
  const caller={id:'caller',providerId:'antigravity',selectedModel:'hydrogen',createdAt:1,lastActivityAt:2,title:'current'};
  const target={...caller,id:'target',title:'synthetic history'};
  const foreign={...target,id:'other',projectId:'other-project',title:'foreign-title'};
  const rows=[caller,target,foreign];
  const approve=vi.fn(async(_preview:string)=>true);
  const messaging=new SessionMessagingService({blockUnattended:true,approveSessionShare:approve,
    getActiveConversationId:()=>null,refreshModelControls:()=>{},getHost:()=>({
      getConversationSummary:(id:string)=>rows.find(row=>row.id===id),
      loadConversationList:async()=>rows,ensureConversationMetadataLoaded:async()=>{},
      getConversationById:async()=>({...target,messages:[]}),sessionRuntimes:new Map(),
    } as never)});
  const binding=messaging.bindSessionTools('caller');
  const signal=new AbortController().signal;
  const leave=binding.enterScope!({kind:'vault'},signal,true);
  try {
    const list=()=>binding.port.list({limit:10,includeProviders:true},signal);
    await expect(binding.port.read({sessionId:'other'},signal)).rejects.toThrow('跨项目');
    expect(approve).not.toHaveBeenCalled();
    approve.mockResolvedValueOnce(false);
    await expect(list()).rejects.toThrow('未批准');
    expect(approve.mock.calls[0][0]).not.toContain('foreign-title');
    expect(await list()).toMatchObject({sessions:[{sessionId:'caller'},{sessionId:'target'}]});
    expect(await binding.port.read({sessionId:'target'},signal)).toMatchObject({sessionId:'target'});
    expect(approve).toHaveBeenCalledTimes(3);
    approve.mockImplementationOnce(async()=>{rows[0]={...caller,selectedModel:'changed'};return true;});
    await expect(list()).rejects.toThrow('会话已改变');
  } finally { leave(); binding.dispose(); }
});
