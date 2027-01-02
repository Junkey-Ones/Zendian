import {mkdtemp,readFile,rm,stat,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {patrolBatch,PatrolFailure,type PatrolMeter,type BatchRoute} from '@/app/projects/PatrolBatch';
import type {TaskEvidence} from '@/app/projects/ProjectService';
import type {ProviderRuntimeHost} from '@/core/providers/ProviderRuntimeHost';
import {CANCELLED_ACP_PERMISSION_RESPONSE} from '@/providers/acp';
import {decodeAntigravityConfig,getOrderedAntigravityVisibleModelIds} from '../config';
import {AntigravityNativeConnection} from '../execution/AntigravityNativeConnection';
import {readAntigravityConfigValue,readAntigravitySessionModels,readAntigravityThinkingLevels} from '../models';
import {prepareAntigravityAgentFile} from './AntigravityAgentFiles';
import {resolveAntigravityLaunchSpec} from './AntigravityExecutionContext';

const model='gemini-4-hydrogen';
const agent='zendian-patrol';
const instructions='只分析本轮提供的项目摘要。不可使用工具、文件、历史、子代理或外部信息。';

export function hydrogenRoute(host:ProviderRuntimeHost,generation:()=>string):BatchRoute|undefined{
  const key=generation();
  const valid=()=>{
    const settings=decodeAntigravityConfig(host.config,host.selection);
    return key.endsWith(':ready')&&generation()===key&&settings.enabled&&getOrderedAntigravityVisibleModelIds(settings).includes(model);
  };
  if(!valid())return;
  return {provider:'antigravity/gemini-4-hydrogen · High',valid,execute:({items,projects,verify},signal,authorized,onPrompt)=>
    hydrogenPatrol(host,items,projects,signal,()=>valid()&&authorized(),onPrompt,verify)};
}
export async function hydrogenPatrol(host:ProviderRuntimeHost,global:TaskEvidence[],projects:TaskEvidence[][],
  signal:AbortSignal,authorized:()=>boolean,onPrompt=()=>{},verify?:()=>Promise<boolean>){
  const batch=patrolBatch(global,projects);
  const current=()=>{
    const settings=decodeAntigravityConfig(host.config,host.selection);
    if(signal.aborted||!authorized()||!settings.enabled||!getOrderedAntigravityVisibleModelIds(settings).includes(model)||
      [global,...projects].some(group=>group.some(item=>!item.isCurrent?.())))throw Error('巡检授权、模型或来源已变化');
  };
  current();
  const cwd=await mkdtemp(path.join(tmpdir(),'zendian-patrol-'));
  let native:AntigravityNativeConnection|undefined;
  let id='',invalid=false,text='',stage='准备代理';
  let meter:PatrolMeter|undefined;
  const required=[['model',model],['thought_level','high'],['mode','default']] as const;
  const cancel=()=>{
    invalid=true;
    if(id)native?.cancel(id);
    void native?.shutdown().catch(()=>{});
  };
  const check=()=>{if(invalid)throw Error('巡检已中止');current();};
  const timer=setTimeout(cancel,120000);
  signal.addEventListener('abort',cancel,{once:true});
  try{
    await prepareAntigravityAgentFile(cwd,agent,instructions,[]);
    const file=path.join(cwd,'.agents','agents',agent,'agent.md');
    const expected=await readFile(file,'utf8');
    // Some agy builds silently fall back to the default agent when a file is missing.
    // Reject hosts where we cannot even observe discovery of the fresh agent.
    const initial=await stat(file);
    await utimes(file,1000,initial.mtime);
    stage='启动 ACP';
    const launch=await resolveAntigravityLaunchSpec(host,['acp','--agent',agent,'--sandbox',
      '--include-default-customizations=false','--disable-telemetry'],cwd);
    if(launch.target.method==='wsl'||launch.targetCwd!==cwd||launch.spawnCwd!==cwd)throw Error('巡检工作区异常');
    check();
    native=new AntigravityNativeConnection({launch,version:host.clientVersion??'1.0.0',
      requestPermission:async()=>{stage='拒绝工具请求';cancel();return CANCELLED_ACP_PERMISSION_RESPONSE;}});
    native.onNotification(({sessionId,update})=>{
      if(update.sessionUpdate==='tool_call'||update.sessionUpdate==='tool_call_update'){stage='拒绝工具调用';cancel();return;}
      if(stage==='等待回复'&&update.sessionUpdate==='config_option_update'&&
        required.some(([k,v])=>readAntigravityConfigValue(update.configOptions,k)!==v)){stage='配置变化';cancel();return;}
      if(update.sessionUpdate!=='agent_message_chunk')return;
      if(!id||id!==sessionId||update.content.type!=='text'){cancel();return;}
      text+=update.content.text;
      if(text.length>32768)cancel();
    });
    await native.initialize();
    stage='新建无工具会话';
    check();
    const created=await native.newSession({cwd,mcpServers:[]});
    id=created.sessionId;
    stage='核验巡检代理';
    const observed=await stat(file);
    if(observed.ino!==initial.ino||observed.atimeMs<=1000000||await readFile(file,'utf8')!==expected)throw Error();
    stage='核验 Hydrogen High';
    let options=created.configOptions??[];
    if(!id||!readAntigravitySessionModels(options,created.models).models.some(m=>m.rawId===model))throw Error('Hydrogen 不可用');
    for(const [configId,value] of required){
      check();
      if(configId==='thought_level'&&!readAntigravityThinkingLevels(options).some(o=>o.value===value))throw Error('High 不可用');
      if(readAntigravityConfigValue(options,configId)!==value)
        options=(await native.setConfigOption({sessionId:id,configId,value})).configOptions??[];
    }
    if(required.some(([k,v])=>readAntigravityConfigValue(options,k)!==v))throw Error('巡检配置未确认');
    check();
    stage='等待回复';
    if(verify&&!await verify())throw Error("巡检依据已变化");
    check();
    onPrompt();
    const reply=await native.prompt({sessionId:id,prompt:[{type:'text',text:batch.prompt}]});
    check();
    stage='核验用量';
    if(reply.stopReason!=='end_turn'||!reply.usage)throw Error('巡检未完成或缺少用量');
    const {inputTokens,outputTokens,thoughtTokens,totalTokens,cachedReadTokens}=reply.usage;
    if(![inputTokens,outputTokens,totalTokens].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('无效用量');
    meter={inputTokens,outputTokens,thoughtTokens,totalTokens,cachedReadTokens};
    stage='核验建议引用';
    return {groups:batch.parse(text),model,effort:'high',calls:1,usage:meter};
  }catch{
    throw new PatrolFailure(stage,meter);
  }finally{
    clearTimeout(timer);
    signal.removeEventListener('abort',cancel);
    try{await native?.shutdown();}finally{await rm(cwd,{recursive:true,force:true});}
  }
}
