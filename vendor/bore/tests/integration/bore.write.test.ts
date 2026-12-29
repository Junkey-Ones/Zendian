/** @vitest-environment jsdom */
import '@/providers';
import {setup} from './boreLab';
import { createReadingClaudianAPI } from '@test/helpers/features/chat/ReadingClaudianAPI';
import {createFixture} from '@test/helpers/ChatInputHarness';
import {SessionMessagingService} from '@/features/chat/session-messaging/SessionMessagingService';
import {ProjectService} from '@/app/projects/ProjectService';
import {createSessionToolMCPDispatcher} from '@/core/session-tools/sessionToolMCP';
import {invokeSessionTool} from '@/core/session-tools/invokeSessionTool';
import {boreProjectGateway} from '../../../../src/services/bore-project-gateway';

const preview='zendian_preview_project_change',commit='zendian_commit_project_change',read='zendian_get_steward_context';
const changes=[
  {kind:'stage',state:'current',text:'复核',reason:'校验完成'},
  {kind:'memory',state:'decision',text:'保留方案二',reason:'误差较低'},
  {kind:'memory',state:'handoff',text:'交接给复核人',reason:'完成校验'},
];
const args={expectedRevision:'11',reason:'一次确认',changesJson:JSON.stringify(changes),completeTaskId:'t'};

async function start(lab:ReturnType<typeof setup>,projectId?:string,content="更新项目并完成校验",steward=false){
  const projects=new ProjectService(lab.gateway);
  await projects.refresh();
  const messaging=new SessionMessagingService({blockUnattended:true,getHost:()=>f.plugin,getActiveConversationId:()=>null,refreshModelControls:()=>{}});
  const binding=messaging.bindSessionTools('conversation-1');
  const f=await createFixture({sessionTools:()=>binding});
  Object.assign(f.plugin,{projects});
  const original=f.plugin.getConversationMetadata('conversation-1')!;
  f.plugin.getConversationMetadata.mockReturnValue({...original,projectId,...(steward?{boreKind:'steward' as const}:{})});
  const pending=f.holdNextResponse();
  const done=f.controller.sendMessage({content});
  const run=await pending.started;
  const policy=f.native.requests[0].toolPolicy;
  expect(policy).toEqual({kind:'provider-default',bore:steward?'steward':projectId?'project':'vault'});
  expect(f.native.requests[0].configuration.permissionMode).toBe('manual');
  const mcp=createSessionToolMCPDispatcher(({name,args,signal})=>invokeSessionTool(name,args,{
    port:binding.port,toolPolicy:policy,signal}));
  let seq=0;
  const call=async(name:string,input:object={})=>{
    const response=await mcp.handle({jsonrpc:'2.0',method:'tools/call',id:++seq,params:{name,arguments:input}});
    if(!response||!('result' in response)) throw Error('missing tool response');
    const result=response.result as {isError:boolean;content:{text:string}[]};
    if(result.isError) throw Error(result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const close=async()=>{run.complete();await done;await messaging.dispose();};
  return {f,call,close,messaging,done,binding,projects};
}

it('previews and commits once through user input, session MCP, the real host API and an isolated Vault',async()=>{
  const lab=setup(),a=await start(lab,'A'),other=lab.rows[1].raw;
  await expect(a.call(preview,args)).rejects.toThrow('版本');
  expect((await a.call(read)).version).toBe(11);
  await expect(a.call(preview,{...args,projectPath:'B'})).rejects.toThrow();
  await expect(a.call(preview,{...args,changesJson:JSON.stringify([{...changes[0],expectedProjectId:'B'}])})).rejects.toThrow();
  const draft=await a.call(preview,args);
  expect(draft.changes).toHaveLength(3);
  expect(lab.process).not.toHaveBeenCalled();
  const {draftId}=draft;
  const outsider=await lab.api.commitProjectChange({projectPath:'A',expectedProjectId:'A',draftId});
  expect(outsider.ok).toBe(false);
  const b=await start(lab,'A');
  await expect(b.call(commit,{draftId})).rejects.toThrow('本次运行');
  const result=await a.call(commit,{draftId});
  expect(result.receipt.completedTaskId).toBe('t');
  expect((await a.call(commit,{draftId})).repeated).toBe(true);
  expect(lab.confirm).toHaveBeenCalledTimes(1);
  expect(lab.confirm.mock.calls[0][1]).toContain('保留方案二');
  expect(lab.process).toHaveBeenCalledTimes(1);
  await a.close();
  const updated=await b.call(read);
  expect(updated.handoff.text).toBe('交接给复核人');
  expect(updated.currentStage.text).toBe('复核');
  expect(updated.lastDone.id).toBe('t');
  const external=await lab.api.getStewardContext({projectPath:'A',expectedProjectId:'A'});
  expect(external.data).toEqual(updated);
  expect(lab.rows[1].raw).toBe(other);
  await b.close();
});

it.each(['reject','stop','revoke','task','version','duringProcess','changeProject'])('rejects %s at the write boundary',async mode=>{
  const lab=setup(),a=await start(lab,'A');
  await a.call(read);
  const {draftId}=await a.call(preview,args);
  lab.confirm.mockImplementation(async()=>{
    if(mode==='stop') a.f.coordinator.cancel();
    if(mode==='revoke'){ lab.permissions.allowManageProject=false;lab.gateway.invalidateAccess();lab.permissions.allowManageProject=true; }
    if(mode==='task') lab.permissions.allowManageTasks=false;
    if(mode==='version') lab.rows[0].file.stat.mtime++;
    if(mode==='changeProject') a.f.plugin.getConversationMetadata.mockReturnValue({...a.f.plugin.getConversationMetadata('conversation-1')!,projectId:'B'});
    return mode!=='reject';
  });
  if(mode==='duringProcess')lab.process.mockImplementationOnce(async(_,fn)=>{a.f.coordinator.cancel();fn(lab.rows[0].raw);});
  const before=lab.rows.map(r=>r.raw);
  await expect(a.call(commit,{draftId})).rejects.toThrow();
  expect(lab.rows.map(r=>r.raw)).toEqual(before);
  expect(lab.confirm).toHaveBeenCalledTimes(1);
  await a.close();
});

it('rejects vault scope writes, unattended delivery and automatic session creation',async()=>{
  const lab=setup(),a=await start(lab);
  await expect(a.call(preview,args)).rejects.toThrow();
  await expect(a.call('claudian_create_session',{text:'test'})).rejects.toThrow('受控');
  const client=createReadingClaudianAPI(a.messaging);
  await expect(client.createSession({text:'unattended'})).rejects.toThrow('暂停');
  await expect(client.send('conversation-1',{text:'unattended'})).rejects.toThrow('暂停');
  await expect(client.answerInteraction('conversation-1','approval',{})).rejects.toThrow('暂停');
  await a.messaging.resumeDelivery();
  expect(()=>a.messaging.scheduledPrompts.sendNow('id')).toThrow('暂停');
  expect(lab.confirm).not.toHaveBeenCalled();
  await a.close();
});

it('uses the host agenda, excludes blocked tasks and hides sensitive captions without opening a provider',async()=>{
  const {rows,gateway,permissions,process}=setup();
  const review=gateway.patrol;
  await expect(review.review()).rejects.toThrow('未授权');
  permissions.allowReadNotes=true;
  for(const row of rows){
    const data=JSON.parse(row.raw);
    Object.assign(data.tasks[0],row.id==='A'?{priority:'urgent',blockedBy:['gate']}:{priority:'high'});
    row.raw=JSON.stringify(data);
  }
  expect((await review.review()).focus).toEqual({projectId:'B',taskId:'t',coordinate:false});
  expect(review.caption('同名','校验')).toBe('同名 · 校验');
  expect(review.caption('同名','token=synthetic')).toBeUndefined();
  permissions.scope='current-project';
  await expect(review.review()).rejects.toThrow('未授权');
  expect(process).not.toHaveBeenCalled();
});

it('summarizes authorized tasks by stable id without suggesting blocked work',async()=>{
  const {gateway,rows,permissions,process}=setup();
  rows[0].raw=JSON.stringify({tasks:[{id:'t',text:'不可执行',blockedBy:['x'],completed:false},{id:'a',text:'完成',completed:true}]});
  expect(await gateway.overview()).toMatchObject({total:3,done:1,blocked:1,tip:expect.stringContaining('校验B')});
  expect(await gateway.overview('A')).toMatchObject({total:2,done:1,tip:expect.stringContaining('协调')});
  expect(await gateway.overview('B')).toMatchObject({total:1,blocked:0});
  await expect(gateway.overview('missing')).rejects.toThrow();
  permissions.allowReadProject=false;
  await expect(gateway.overview()).rejects.toThrow();
  expect(process).not.toHaveBeenCalled();
});


import {projectPrompt} from '@/features/chat/Overview';
it('runs a natural-language vault turn and transfers only a fresh reference to a separate project',async()=>{
  const lab=setup();
  const share=vi.fn(async()=>true);
  lab.gateway=boreProjectGateway(lab.api,undefined,path=>lab.rows.find(r=>r.id===path)?.file.stat.mtime,share);
  const ask='今天该先推进哪件事，依据是什么？独立Bot私密';
  const bot=await start(lab,undefined,ask,true);
  try{
    expect(JSON.stringify(bot.f.native.requests[0].input)).toContain(ask);
    const context=await bot.call(read);
    expect(context.actions[0].projectId).toBe('A');
    expect(share).toHaveBeenCalledTimes(1);
    await expect(bot.call(preview,args)).rejects.toThrow();
  }finally{await bot.close();}
  const {actions}=await lab.gateway.overview();
  const action=actions[0];
  const valid=await action.validate();
  const run=await start(lab,'A',projectPrompt(action));
  try{
    const payload=JSON.stringify(run.f.native.requests[0].input);
    expect(payload).toContain('项目 A 的任务 t');
    expect(payload).not.toMatch(/校验B|独立Bot私密/);
    expect((await run.call(read)).projectId).toBe('A');
  }finally{await run.close();}
  lab.rows[0].file.stat.mtime++;
  expect(valid()).toBe(false);
  await expect(action.validate()).rejects.toThrow();
  lab.permissions.allowReadProject=false;
  await expect(actions[1].validate()).rejects.toThrow();
});

it('does not release the vault digest when approval is refused, revoked or stale',async()=>{
  const lab=setup();
  const signal=new AbortController().signal;
  const reject=boreProjectGateway(lab.api,undefined,undefined,async()=>false);
  await expect(reject.stewardRead(signal)).rejects.toThrow('许可');
  const stale=boreProjectGateway(lab.api,undefined,path=>lab.rows.find(r=>r.id===path)?.file.stat.mtime,async()=>{
    lab.rows[0].file.stat.mtime++;
    return true;
  });
  await expect(stale.stewardRead(signal)).rejects.toThrow('变化');
  const revoked=boreProjectGateway(lab.api,undefined,undefined,async()=>{
    lab.permissions.allowReadProject=false;
    return true;
  });
  await expect(revoked.stewardRead(signal)).rejects.toThrow('授权');
  expect(lab.process).not.toHaveBeenCalled();
});

it('limits non-interactive runs to project context without note bodies or writes',async()=>{
  const lab=setup();
  lab.permissions.allowReadNotes=true;
  const share=vi.fn(async()=>true);
  lab.gateway=boreProjectGateway(lab.api,undefined,undefined,share);
  for(const [id,steward] of [['A',false],[undefined,false],[undefined,true]] as const){
    const a=await start(lab,id,'检查范围',steward);
    const leave=a.binding.enterScope!(a.projects.captureScope(id,steward),new AbortController().signal,false);
    try{
      await expect(a.call(read,{notePath:'A/依据.md'})).rejects.toThrow('主动');
      if(id){
        const context=await a.call(read);
        expect(context.allowed).toEqual({manageProject:false,manageTasks:false,readNotes:false});
        expect(context).not.toHaveProperty('note');
      }else await expect(a.call(read)).rejects.toThrow('主动');
      await expect(a.call(preview,args)).rejects.toThrow();
    }finally{leave();await a.close();}
  }
  expect(share).not.toHaveBeenCalled();
  expect(lab.process).not.toHaveBeenCalled();
});
