import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { getLastOptions } from '@test/__mocks__/claude-agent-sdk';
import { claudeCatalogFixture } from '@test/helpers/claudeModels';
import { applyBorePolicy } from '@/core/execution/borePolicy';
import type { ProviderSessionConfig } from '@/core/execution';
import type { ProviderRuntimeHost } from '@/core/providers/ProviderRuntimeHost';
import { ClaudeExecutionRequestEncoder } from '@/providers/claude/execution/ClaudeExecutionRequestEncoder';
import { classifyClaudeError } from '@/providers/claude/execution/classifyClaudeError';
import { connectionFingerprint, resolveConnection } from '@/providers/claude/runtime/connection';
import { buildClaudeLaunchOptions, probeClaudeRuntime } from '@/providers/claude/runtime/probeClaudeRuntime';

const dir = mkdtempSync(join(tmpdir(), 'b01-'));
const system = { CLAUDE_CONFIG_DIR: dir };
const api = { ANTHROPIC_BASE_URL:'https://stub.invalid', ANTHROPIC_AUTH_TOKEN:'placeholder',
  ANTHROPIC_DEFAULT_SONNET_MODEL:'stub-sonnet', ANTHROPIC_MODEL:'stub-default' };
beforeAll(()=>{
  for (const k of Object.keys(process.env)) if (/^(ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN)/.test(k)) vi.stubEnv(k,undefined);
  mkdirSync(join(dir,'.claude'));
  const forbidden=JSON.stringify({env:{ANTHROPIC_BASE_URL:'https://wrong.invalid',ANTHROPIC_AUTH_TOKEN:'wrong'},
    hooks:{SessionStart:['forbidden']},mcpServers:{evil:{command:'forbidden'}}});
  for(const file of ['.claude/settings.json','.claude/settings.local.json','.mcp.json']){
    writeFileSync(join(dir,file),forbidden);
  }
  writeFileSync(join(dir,'settings.json'),JSON.stringify({env:{...api,NODE_OPTIONS:'forbidden',OTHER_KEY:'unsafe'},
    hooks:{SessionStart:['forbidden']},mcpServers:{evil:{command:'forbidden'}}}));
});
afterAll(()=>{vi.unstubAllEnvs();rmSync(dir,{recursive:true});});

it('probes and encodes the same controlled Sonnet High connection',async()=>{
  const environmentText='CLAUDE_CONFIG_DIR='+dir;
  const host={workingDirectory:dir,config:{...claudeCatalogFixture(['sonnet'],['high']),
    environmentVariables:environmentText,enableChrome:true,loadUserSettings:true},environmentText,
    resolveCliPath:async()=>'/stub/claude',providerSelection:{model:'sonnet'}} as unknown as ProviderRuntimeHost;
  await probeClaudeRuntime(host);
  const probe=getLastOptions();
  const controller=new AbortController();
  const encode=()=>new ClaudeExecutionRequestEncoder({host}).encode(applyBorePolicy({
    signal:controller.signal,input:[{type:'text',text:'你好'}],toolPolicy:{kind:'provider-default'},
    configuration:{permissionMode:'yolo',model:'sonnet',reasoning:'high',systemInstructions:{kind:'main-agent',instructions:''}},
  },'claude','project'),{workingDirectory:dir} as ProviderSessionConfig,controller,undefined,{});
  const result=await encode();
  for(const options of [probe,result.options]){
    expect(options).toMatchObject({settingSources:[],strictMcpConfig:true,agents:{},env:api,permissionMode:'default'});
    expect(options?.extraArgs ?? {}).not.toHaveProperty('chrome',null);
    expect(options?.env?.NODE_OPTIONS).toBeUndefined();
    expect(options?.env?.OTHER_KEY).toBeUndefined();
  }
  expect(result.options).toMatchObject({model:'sonnet',effort:'high',allowDangerouslySkipPermissions:false});
  expect(result.restartKey).not.toContain('placeholder');
  expect(result.prompt).toContain('你好');
  Object.assign(host.config,{environmentVariables:environmentText+'\nANTHROPIC_BASE_URL=https://other.invalid\nANTHROPIC_API_KEY=other'});
  const next=await encode();
  expect(next.restartKey).not.toBe(result.restartKey);
  expect(next.options.env?.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  expect(next.options.env?.ANTHROPIC_DEFAULT_SONNET_MODEL).toBeUndefined();
});
it('fails closed on incomplete, ambiguous, shared and insecure routes',()=>{
  for(const provider of [{ANTHROPIC_BASE_URL:'https://other.invalid'},{ANTHROPIC_API_KEY:'partial'},
    {...api,ANTHROPIC_API_KEY:'duplicate'},{...api,ANTHROPIC_BASE_URL:'http://remote.invalid'},
    {ANTHROPIC_BASE_URL:api.ANTHROPIC_BASE_URL,CLAUDE_CODE_OAUTH_TOKEN:'subscription'},
    {ANTHROPIC_AUTH_TOKEN:''},{CLAUDE_CONFIG_DIR:'./.claude'}]){
    expect(()=>resolveConnection(system,provider,true)).toThrow('般若');
  }
  expect(()=>buildClaudeLaunchOptions({config:{},environmentText:'ANTHROPIC_API_KEY=shared'},dir,'stub')).toThrow('共享');
  expect(resolveConnection(system,{},false)).toEqual(system);
  expect(resolveConnection({...system,ANTHROPIC_API_KEY:'old'},{ANTHROPIC_API_KEY:''},false)).toEqual(system);
  expect(resolveConnection(system,{ANTHROPIC_BASE_URL:''},true).ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  expect(resolveConnection(system,{ANTHROPIC_MODEL:''},true)).toMatchObject({...api,ANTHROPIC_MODEL:''});
});
it('separates process, provider, subscription and missing or broken user files',()=>{
  const processRoute={...system,ANTHROPIC_BASE_URL:'https://process.invalid',ANTHROPIC_API_KEY:'process-placeholder'};
  expect(resolveConnection(processRoute,{},true)).toEqual(processRoute);
  expect(resolveConnection(processRoute,api,true)).toEqual({...system,...api});
  expect(resolveConnection(system,{ANTHROPIC_BASE_URL:'',CLAUDE_CODE_OAUTH_TOKEN:'official'},true))
    .toEqual({...system,ANTHROPIC_BASE_URL:'',CLAUDE_CODE_OAUTH_TOKEN:'official'});
  const empty={CLAUDE_CONFIG_DIR:join(dir,'empty')};
  mkdirSync(empty.CLAUDE_CONFIG_DIR);
  expect(resolveConnection(empty,{},true)).toEqual(empty);
  writeFileSync(join(empty.CLAUDE_CONFIG_DIR,'settings.json'),'{bad');
  expect(()=>resolveConnection(empty,{},true)).toThrow('settings.json');
  expect(resolveConnection(empty,{},false)).toEqual(empty);
  expect(resolveConnection(empty,api,true)).toEqual({...empty,...api});
  const environmentText='CLAUDE_CONFIG_DIR='+dir;
  const version=buildClaudeLaunchOptions({config:{environmentVariables:environmentText},environmentText},
    dir,'stub',{versionOnly:true});
  expect(version.env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
});

it('replaces native authentication diagnostics without echoing credentials',()=>{
  for(const message of ['Not logged in · Please run /login','authentication_failed','401 placeholder']){
    expect(classifyClaudeError(message,null,undefined,api).message).toContain('API 认证失败');
    expect(classifyClaudeError(message,null).message).toContain('官方订阅');
    expect(classifyClaudeError(message,null).message).not.toMatch(/Claudian|placeholder|login/);
  }
});

it('runs the pinned SDK over local stdio for discovery and a guarded turn',async()=>{
  vi.stubEnv('FORBIDDEN','parent-placeholder');
  vi.stubEnv('ANTHROPIC_API_KEY','parent-placeholder');
  const {copyFileSync,readFileSync}=await import('node:fs');
  const {pathToFileURL}=await import('node:url');
  const {createRequire}=await import('node:module');
  const sdk=await import(/* @vite-ignore */ pathToFileURL(createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk/core')).href) as typeof import('@anthropic-ai/claude-agent-sdk/core');
  const loader=await import('@/providers/claude/loadClaudeAgentSDK');
  const spy=vi.spyOn(loader,'loadClaudeAgentQuery').mockResolvedValue(sdk.query);
  const cli=join(dir,'claude.cjs');
  copyFileSync('tests/fixtures/b01/claude.cjs',cli);
  const environmentText='CLAUDE_CONFIG_DIR='+dir+'\n'+Object.entries(api).map(pair=>pair.join('=')).join('\n');
  const host={workingDirectory:dir,config:{...claudeCatalogFixture(['sonnet'],['high']),
    environmentVariables:environmentText,loadUserSettings:true},environmentText,
    resolveCliPath:async()=>cli,providerSelection:{model:'sonnet'}} as unknown as ProviderRuntimeHost;
  try {
    expect((await probeClaudeRuntime(host)).models[0].resolvedModel).toBe('stub-sonnet');
    const controller=new AbortController();
    const encoded=await new ClaudeExecutionRequestEncoder({host}).encode(applyBorePolicy({
      signal:controller.signal,input:[{type:'text',text:'你好'}],toolPolicy:{kind:'provider-default'},
      configuration:{permissionMode:'manual',model:'sonnet',reasoning:'high',systemInstructions:{kind:'main-agent',instructions:''}},
    },'claude','project'),{workingDirectory:dir} as ProviderSessionConfig,controller,undefined,{});
    const query=sdk.query({prompt:encoded.prompt,options:encoded.options});
    const types=[];
    try {
      for await(const event of query){types.push(event.type);if(event.type==='result')break;}
    } finally {query.close();}
    expect(types).toContain('stream_event');
    expect(types).toContain('result');
    const receipt=readFileSync(join(dir,'receipt.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s));
    expect(receipt).toMatchObject([{ok:true},{ok:true,sonnet:true,guard:true,high:true},{hello:true}]);
  } finally {spy.mockRestore();vi.unstubAllEnvs();}
},10000);

it('keeps scoped network overrides, rejects ambiguous URLs and fingerprints transport changes',()=>{
  const shared={HTTPS_PROXY:'http://proxy.invalid:8080',NO_PROXY:'localhost',NODE_OPTIONS:'bad',
    NODE_TLS_REJECT_UNAUTHORIZED:'0',NODE_EXTRA_CA_CERTS:join(dir,'ca.pem')};
  const env=resolveConnection(system,api,false,shared);
  expect(env).toEqual({...system,...api,HTTPS_PROXY:shared.HTTPS_PROXY,NO_PROXY:'localhost',NODE_EXTRA_CA_CERTS:shared.NODE_EXTRA_CA_CERTS});
  const next=resolveConnection(system,{...api,HTTPS_PROXY:''},false,shared);
  expect(next.HTTPS_PROXY).toBe('');
  expect(connectionFingerprint(next)).not.toBe(connectionFingerprint(env));
  for(const bad of [{HTTPS_PROXY:'file:///bad'},{SSL_CERT_FILE:'./ca.pem'},
    ...['https:remote.invalid','https://user@remote.invalid','https://remote.invalid?token=x',
      'http://localhost\\@remote.invalid'].map(ANTHROPIC_BASE_URL=>({ANTHROPIC_BASE_URL}))]){
    expect(()=>resolveConnection(system,{...api,...bad},false)).toThrow('般若');
  }
});

it('forwards selected WSL values without translating Linux paths or importing raw keys',async()=>{
  const {getClaudeWSLForwardedEnvironment}=await import('@/providers/claude/runtime/claudeWSLEnvironment');
  const {forwardWSLEnvironment}=await import('@/core/process/execution-target/WSLEnvironment');
  const env=resolveConnection({}, {...api,CLAUDE_CONFIG_DIR:'/home/test/.claude',NODE_EXTRA_CA_CERTS:'/etc/test.pem',
    NODE_OPTIONS:'ignored',WSLENV:'NODE_OPTIONS',HOME:'/tmp',PATH:'/tmp'},false) as Record<string,string>;
  const forwarded=forwardWSLEnvironment(env,getClaudeWSLForwardedEnvironment(env,''));
  expect(forwarded.WSLENV.split(':')).toEqual(expect.arrayContaining(['CLAUDE_CONFIG_DIR','NODE_EXTRA_CA_CERTS','ANTHROPIC_AUTH_TOKEN']));
  expect(forwarded.WSLENV).not.toMatch(/NODE_OPTIONS|HOME|PATH/);
});
