/** @vitest-environment jsdom */
import { App, TFile } from 'obsidian';
import { StewardPatrol, type PatrolAccess } from '@/app/projects/StewardPatrol';
import { ProviderRegistry } from '@/core/providers/ProviderRegistry';

function fixture(){
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-28T05:59:59Z'));
  const app=new App();
  const file=Object.assign(new TFile(),{extension:'home',path:'sentinel/项目主页.home',stat:{size:100,mtime:1}});
  const files=vi.fn(()=>[file]);
  const read=vi.fn(async()=>JSON.stringify({projectId:'p2',tasks:[{id:'t1',text:'sample'}]}));
  Object.assign(app.vault,{getFiles:files,read});
  const permit=vi.fn(():PatrolAccess|null=>({grant:'A',canReview:true}));
  const review=vi.fn(async()=>({pending:2,overdue:1,riskCount:0}));
  const gateway={permit,review};
  const patrol=new StewardPatrol(app,gateway);
  const backend=vi.spyOn(ProviderRegistry,'createExecutionBackend').mockImplementation(()=>{throw Error('Unexpected provider');});
  onTestFinished(()=>{patrol.stop();vi.useRealTimers();expect(backend).not.toHaveBeenCalled();backend.mockRestore();});
  return {app,patrol,permit,review,file,files,gateway,read};
}

it('does not schedule by default, folds unchanged hours, restores cursor and retains no paths',async()=>{
  const {patrol,review,file,app,gateway,files}=fixture();
  patrol.start();
  expect(vi.getTimerCount()).toBe(0);
  patrol.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(patrol.history()[0]).toMatchObject({status:'changed',providerCalls:0,summary:{pending:2}});
  await vi.advanceTimersByTimeAsync(3600000);
  expect(patrol.history()[1].status).toBe('unchanged');
  expect(review).toHaveBeenCalledTimes(1);
  file.stat.mtime++;
  await vi.advanceTimersByTimeAsync(3600000);
  expect(review).toHaveBeenCalledTimes(1);
  const slot=patrol.history()[2].plannedAt;
  files.mockClear();
  await patrol.run(slot);
  expect(files).not.toHaveBeenCalled();
  patrol.stop();
  const second=new StewardPatrol(app,gateway);
  expect(second.enabled).toBe(true);
  expect((await second.run())?.status).toBe('unchanged');
  expect(JSON.stringify(app.loadLocalStorage('zendian:bore:local-review:v1'))).not.toContain('sentinel');
  second.setEnabled(false);
  expect(vi.getTimerCount()).toBe(0);
  second.stop();
});

it('does not publish stale or revoked results and retries a failed scan',async()=>{
  const {patrol,review,permit,file,files}=fixture();
  permit.mockReturnValueOnce(null);
  expect((await patrol.run())?.status).toBe('denied');
  expect(files).not.toHaveBeenCalled();
  review.mockRejectedValueOnce(Error('failed'));
  expect((await patrol.run())?.status).toBe('failed');
  review.mockImplementationOnce(async()=>{file.stat.size++;return {pending:1,overdue:0,riskCount:0};});
  expect((await patrol.run())?.status).toBe('stale');
  permit.mockReturnValueOnce({grant:'before',canReview:true});
  expect((await patrol.run())?.status).toBe('denied');
  permit.mockReturnValue({grant:'no-notes',canReview:false});
  expect((await patrol.run())?.summary).toBeUndefined();
  expect(review).toHaveBeenCalledTimes(2);
});

it('deduplicates concurrent scans, skips missed slots and fences pause and unload',async()=>{
  const {patrol,review}=fixture();
  patrol.setEnabled(true);
  vi.setSystemTime(new Date('2026-12-28T06:30:00Z'));
  expect((await patrol.run(Date.now()-1800000))?.status).toBe('missed');
  let finish!:()=>void;
  review.mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve({pending:1,overdue:0,riskCount:0});}));
  const first=patrol.run();
  expect(patrol.run()).toBe(first);
  await vi.advanceTimersByTimeAsync(0);
  patrol.setEnabled(false);
  finish();
  expect(await first).toBeUndefined();
  expect(review).toHaveBeenCalledTimes(1);
  patrol.setEnabled(true);
  const final=patrol.run();
  patrol.stop();
  expect(await final).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
  expect(patrol.history()).toHaveLength(1);
});

it('keeps one current recommendation, hides stale or unauthorized evidence and never scans on denial',async()=>{
  const {patrol,review,file,permit,files}=fixture();
  const focus={projectId:'p2',taskId:'t1',coordinate:true};
  const result={pending:1,overdue:0,riskCount:1,focus};
  review.mockResolvedValue(result);
  await patrol.run();
  expect(patrol.currentFocus()).toMatchObject(focus);
  file.stat.mtime++;
  expect(patrol.currentFocus()).toBeUndefined();
  await patrol.run();
  expect(patrol.currentFocus()).toMatchObject(focus);
  expect(JSON.stringify(patrol.history())).not.toContain('p2');
  permit.mockReturnValue(null);
  files.mockClear();
  expect(patrol.currentFocus()).toBeUndefined();
  expect(files).not.toHaveBeenCalled();
});

it('opens only the recommended stable ID and rejects stale, revoked and duplicate targets',async()=>{
  const {ProjectRegistry}=await import('../../../../src/homepage/services/ProjectRegistry');
  const {app,patrol,review,gateway,permit}=fixture();
  const files=['a','b'].map(id=>Object.assign(new TFile(),{extension:'home',path:id+'/项目主页.home',
    parent:{path:id},stat:{mtime:1,size:10}}));
  const openFile=vi.fn();
  const process=vi.fn();
  let duplicate=false;
  const read=vi.fn(async(f:TFile)=>JSON.stringify({schemaVersion:2,name:'同名',projectId:duplicate?'b':f.path[0],
    tasks:[{id:'t',text:'任务',completed:false}],deliverables:[]}));
  Object.assign(app.vault,{getFiles:()=>files,getFileByPath:(path:string)=>files.find(f=>f.path===path),read,process});
  const openRecommendedTask=vi.fn();
  Object.assign(app.workspace,{getLeaf:()=>({openFile,view:{openRecommendedTask}})});
  const registry=new ProjectRegistry(app as unknown as ConstructorParameters<typeof ProjectRegistry>[0]);
  Object.assign(gateway,{openProject:registry.openRecommendation.bind(registry)});
  const result={pending:1,overdue:0,riskCount:0,focus:{projectId:'b',taskId:'t',coordinate:false}};
  review.mockResolvedValue(result);
  await patrol.run();
  const go=patrol.navigation()!;
  await go();
  expect(openFile).toHaveBeenCalledWith(files[1]);
  expect(openRecommendedTask).toHaveBeenCalledWith("b","t");
  duplicate=true;
  await expect(go()).rejects.toThrow();
  duplicate=false;
  read.mockClear();
  files[1].stat.mtime++;
  await expect(go()).rejects.toThrow();
  await patrol.run();
  await expect(go()).rejects.toThrow();
  const fresh=patrol.navigation()!;
  read.mockClear();
  permit.mockReturnValue(null);
  await expect(fresh()).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
  expect(openFile).toHaveBeenCalledTimes(1);
  expect(process).not.toHaveBeenCalled();
});

it('detects same-stat edits, expires evidence and persists feedback only for the relevant evidence',async()=>{
  const {app,gateway,patrol,read,review,permit}=fixture();
  const focus={projectId:'p2',taskId:'t1',coordinate:false};
  const result={focus,pending:1,overdue:0,riskCount:0};
  review.mockResolvedValue(result);
  let text='one',extra=1;
  read.mockImplementation(async()=>JSON.stringify({projectId:'p2',tasks:[{id:'t1',text}],extra}));
  await patrol.run();
  const first=(await patrol.suggestion())!;
  expect(first.focus.unread).toBe(true);
  await first.feedback('read');
  expect((await patrol.suggestion())!.focus.unread).toBe(false);
  await first.feedback('later');
  expect(await patrol.suggestion()).toBeUndefined();
  await vi.advanceTimersByTimeAsync(3600001);
  const next=(await patrol.suggestion())!;
  expect(next.focus.unread).toBe(true);
  await next.feedback('ignore');
  extra++;
  await patrol.run();
  expect(await patrol.suggestion()).toBeUndefined();
  text='two';
  await patrol.run();
  const changed=(await patrol.suggestion())!;
  expect(changed.focus.unread).toBe(true);
  text='six';
  await expect(changed.feedback('ignore')).rejects.toThrow();
  expect(await patrol.suggestion()).toBeUndefined();
  await patrol.run();
  await (await patrol.suggestion())!.feedback('ignore');
  const again=new StewardPatrol(app,gateway);
  expect(await again.suggestion()).toBeUndefined();
  expect(JSON.stringify(app.loadLocalStorage('zendian:bore:local-review:v1'))).not.toContain('six');
  permit.mockReturnValue(null);
  read.mockClear();
  await expect(changed.feedback('read')).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
  again.stop();
});

it('uses a dated milestone only when no actionable task is available and keeps the selected schedule',async()=>{
  const {app,patrol,read,gateway}=fixture();
  patrol.setPeriod(6);
  expect(patrol.enabled).toBe(false);
  const second=new StewardPatrol(app,gateway);
  expect(second.period).toBe(6);
  second.stop();
  read.mockResolvedValue(JSON.stringify({projectId:'p2',timeline:{milestones:[
    {id:'m0',date:'2026-12-27',completed:true},{id:'m1',date:'2026-12-28',completed:false}]}}));
  await patrol.run();
  expect((await patrol.suggestion())?.focus).toMatchObject({projectId:'p2',milestone:'m1'});
});

it('suppresses a second local scheduler for the same persisted slot',async()=>{
  const {patrol,app,gateway,review}=fixture();
  patrol.setEnabled(true);
  const other=new StewardPatrol(app,gateway);
  other.start();
  await vi.advanceTimersByTimeAsync(1000);
  expect(review).toHaveBeenCalledTimes(1);
  const last=patrol.history()[0].plannedAt;
  await other.run(last);
  expect(review).toHaveBeenCalledTimes(1);
  other.stop();
});

it('records one missed slot on reopening without replaying a backlog or making a request',async()=>{
  const {app,gateway,patrol,review,files}=fixture();
  patrol.setEnabled(true);
  patrol.stop();
  vi.setSystemTime(new Date('2026-12-29T08:30:00Z'));
  const second=new StewardPatrol(app,gateway);
  second.start();
  await vi.advanceTimersByTimeAsync(10);
  expect(second.history().map(r=>r.status)).toEqual(['missed']);
  expect(files).not.toHaveBeenCalled();
  expect(review).not.toHaveBeenCalled();
  second.stop();
  const third=new StewardPatrol(app,gateway);
  third.start();
  await vi.advanceTimersByTimeAsync(10);
  expect(third.history()).toHaveLength(1);
  third.setEnabled(false);
  third.stop();
});

it('resets local schedule only, keeps audit history and checks the live grant',async()=>{
  const {patrol,app,permit,gateway}=fixture();
  await patrol.run();
  const history=patrol.history();
  patrol.setPeriod(24);
  patrol.setEnabled(true);
  permit.mockReturnValue(null);
  expect(()=>patrol.resetSchedule()).toThrow();
  expect(patrol.enabled).toBe(true);
  permit.mockReturnValue({grant:'B',canReview:true});
  patrol.resetSchedule();
  expect(vi.getTimerCount()).toBe(0);
  const fresh=new StewardPatrol(app,gateway);
  expect(fresh.period).toBe(1);
  expect(fresh.enabled).toBe(false);
  expect(fresh.history()).toEqual(history.map(row=>({...row,summary:undefined})));
  fresh.stop();
});

import {mountStewardHistory} from '@/features/chat/StewardHistory';
import {projectPrompt} from '@/features/chat/Overview';
import {stewardSession} from '@/features/chat/StewardChat';
import type {ConversationMeta} from '@/core/types';

it('interleaves one local receipt in the fixed bot, validates a project draft and restores feedback',async()=>{
  const {app,patrol,gateway,review,read,files,permit}=fixture();
  const pair=['a','b'].map(id=>Object.assign(new TFile(),{path:id+'/项目主页.home',stat:{size:12,mtime:9},extension:'home'}));
  files.mockReturnValue(pair);
  let text='合成证据';
  Object.assign(app.vault,{read:async(f:TFile)=>JSON.stringify({projectId:f.path[0],name:'同名',tasks:[{id:'t',text}]})});
  Object.assign(gateway,{caption:()=>text});
  review.mockResolvedValue({pending:2,overdue:1,riskCount:1,focus:{projectId:'b',taskId:'t',coordinate:true}} as Awaited<ReturnType<typeof review>>);
  const bot={loadConversationList:async()=>[{boreKind:'steward',id:'bot'}] as ConversationMeta[],createConversation:vi.fn()};
  const id=await stewardSession(bot,'claude');
  const messages=document.createElement('div');
  messages.innerHTML='<div data-turn-at="'+(Date.now()+1)+'">对话</div>';
  const drafts:string[]=[];
  const view=mountStewardHistory(messages,patrol,async item=>{
    if((await item.validate())())drafts.push(projectPrompt(item));
  });
  await patrol.run();
  await patrol.run();
  expect(messages.querySelectorAll('details')).toHaveLength(1);
  const event=messages.firstElementChild as HTMLDetailsElement;
  expect(event.textContent).toContain('未读');
  event.open=true;
  event.dispatchEvent(new Event('toggle'));
  await vi.advanceTimersByTimeAsync(1);
  expect(event.textContent).toContain('合成证据');
  expect(event.textContent).toContain('风险 1');
  const click=(label:string)=>Array.from(event.querySelectorAll('button')).find(b=>b.textContent===label)!.click();
  click('打开项目专聊');
  await vi.advanceTimersByTimeAsync(1);
  expect(drafts).toEqual([expect.stringContaining('项目 b 的任务 t（来源版本 9）')]);
  expect(await stewardSession(bot,'claude')).toBe(id);
  click('已读');
  await vi.advanceTimersByTimeAsync(1);
  view.dispose();
  expect(messages.textContent).toBe('对话');
  const again=new StewardPatrol(app,gateway);
  expect(again.messages()).toMatchObject([{id:event.dataset.patrolId,action:'read'}]);
  text='同长替换';
  expect(await again.evidence(event.dataset.patrolId!)).toBeUndefined();
  permit.mockReturnValue(null);
  expect(await again.evidence(event.dataset.patrolId!)).toBeUndefined();
  expect(JSON.stringify(again.messages())).not.toContain('合成证据');
  expect(read).not.toHaveBeenCalled();
  again.stop();
});

it('reserves capped daily delta requests across reload and never infers on open, repeats, or zero budget',async()=>{
  const {app,gateway,patrol,review,read}=fixture();
  const analyze=vi.fn(async()=> 'deadline' as const);
  const adapter={provider:'local-test',analyze};
  let n=1;
  read.mockImplementation(async()=>JSON.stringify({projectId:'p',private:'never-share',n}));
  review.mockImplementation(async()=>({pending:n,overdue:1,riskCount:0}));
  await patrol.run();
  patrol.selectAnalysis(adapter,0);n++;await patrol.run();
  patrol.selectAnalysis(adapter,2,0);n++;await patrol.run();
  expect(analyze).not.toHaveBeenCalled();
  patrol.selectAnalysis(adapter,1);n++;await patrol.run();
  await patrol.run();
  const event=patrol.messages().at(-1)!;
  expect((await patrol.evidence(event.id))?.ranking).toBe('deadline');
  expect(analyze).toHaveBeenCalledWith({pending:1,overdue:0,riskCount:0},256,expect.any(AbortSignal));
  const second=new StewardPatrol(app,gateway);
  second.selectAnalysis(adapter,1);n++;await second.run();
  expect(second.messages().at(-1)?.reason).toBe('budget');
  expect(analyze).toHaveBeenCalledTimes(1);
  second.stop();
});

it('aborts on revocation, records cancellation, and backs off failures',async()=>{
  const {patrol,read,review}=fixture();
  let n=1;
  read.mockImplementation(async()=>JSON.stringify({projectId:'p',n}));
  review.mockImplementation(async()=>({pending:n,overdue:1,riskCount:0}));
  const analyze=vi.fn(async():Promise<'deadline'>=>{throw Error();});
  const adapter={provider:'fake',analyze};
  patrol.selectAnalysis(adapter);
  await patrol.run();
  n++;await patrol.run();
  expect(patrol.messages().map(e=>e.reason)).toEqual(['failed','backoff']);
  expect(analyze).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(61000);
  analyze.mockImplementationOnce(()=>new Promise(()=>{}));
  n++;
  const job=patrol.run();
  await vi.advanceTimersByTimeAsync(1);
  patrol.selectAnalysis();
  await job;
  expect(patrol.messages().at(-1)?.reason).toBe('cancelled');
  const next=patrol.run();
  patrol.cancel();await next;
  expect(patrol.messages().at(-1)?.status).toBe('cancelled');
  expect(analyze).toHaveBeenCalledTimes(2);
});

it('refuses indirect homes and same-stat changes before dispatch, and clears an expanded receipt on revocation',async()=>{
  const {patrol,gateway,read,review,permit}=fixture();
  const direct=vi.fn(()=>false);
  Object.assign(gateway,{direct});
  expect((await patrol.run())?.status).toBe('failed');
  expect(read).not.toHaveBeenCalled();
  direct.mockReturnValue(true);
  const analyze=vi.fn(async()=> 'deadline' as const);
  patrol.selectAnalysis({provider:'fake',analyze});
  review.mockImplementationOnce(async()=>{
    read.mockResolvedValue(JSON.stringify({projectId:'p2',tasks:[]}));
    return {pending:2,overdue:0,riskCount:1};
  });
  expect((await patrol.run())?.status).toBe('stale');
  expect(analyze).not.toHaveBeenCalled();
  patrol.selectAnalysis();
  await patrol.run();
  const messages=document.createElement('div');
  const history=mountStewardHistory(messages,patrol,async()=>{});
  const node=messages.lastElementChild as HTMLDetailsElement;
  node.open=true;
  node.dispatchEvent(new Event('toggle'));
  await vi.advanceTimersByTimeAsync(1);
  expect(messages.textContent).toContain('待办 2');
  permit.mockReturnValue(null);
  patrol.invalidate(true);
  expect(messages.textContent).not.toContain('待办 2');
  history.dispose();
});

it('keeps device limits but never adopts an archived bot journal',async()=>{
  const {app,gateway}=fixture();
  let id='old';
  const first=new StewardPatrol(app,gateway,()=>id);
  await first.run();
  expect(first.messages()).toHaveLength(1);
  const reload=new StewardPatrol(app,gateway,()=>id);
  expect(reload.messages()).toEqual(first.messages());
  let loaded=false;
  const cold=new StewardPatrol(app,gateway,()=>loaded?id:undefined);
  expect(cold.messages()).toEqual([]);
  loaded=true;
  cold.reconcileOwner();
  expect(cold.messages()).toMatchObject([{id:first.messages()[0].id,current:true}]);
  cold.stop();
  id='new';
  expect(first.messages()).toEqual([]);
  expect(reload.history()).toEqual([]);
  await reload.run();
  expect(reload.messages()).toHaveLength(1);
  expect(reload.messages('old')).toEqual([]);
  first.stop();reload.stop();
});

it('serializes manual requests and fences an old completion after a peer revokes',async()=>{
  const {app,gateway,patrol,read,review}=fixture();
  const peer=new StewardPatrol(app,gateway);
  const analyze=vi.fn(()=>new Promise<'deadline'>(()=>{}));
  patrol.selectAnalysis({provider:'fixture',analyze},1);
  peer.selectAnalysis({provider:'fixture',analyze},1);
  const one=patrol.run(),two=peer.run();
  await vi.advanceTimersByTimeAsync(1);
  expect(analyze).toHaveBeenCalledTimes(1);
  peer.invalidate(true);
  read.mockResolvedValue('{"projectId":"new"}');
  review.mockResolvedValue({pending:7,overdue:1,riskCount:0});
  await vi.advanceTimersByTimeAsync(15000);
  await Promise.all([one,two]);
  peer.selectAnalysis({provider:'fixture',analyze},1);
  await peer.run();
  expect(peer.messages().at(-1)?.reason).toBe('budget');
  expect(analyze).toHaveBeenCalledTimes(1);
  peer.stop();
});

it('discards same-stat changes during local review even with analysis off',async()=>{
  const {patrol,review,read}=fixture();
  review.mockImplementationOnce(async()=>{
    read.mockResolvedValue('{"projectId":"changed"}');
    return {pending:9,overdue:1,riskCount:0};
  });
  expect((await patrol.run())?.status).toBe('stale');
});

it('fails closed before dispatch on storage error and bounds an unresponsive fixture',async()=>{
  const {app,patrol}=fixture();
  const analyze=vi.fn(()=>new Promise<'dependency'>(()=>{}));
  patrol.selectAnalysis({provider:'fixture',analyze});
  vi.spyOn(app,'saveLocalStorage').mockImplementationOnce(()=>{throw Error('full');});
  expect((await patrol.run())?.status).toBe('failed');
  expect(analyze).not.toHaveBeenCalled();
  const job=patrol.run();
  await vi.advanceTimersByTimeAsync(15001);
  await job;
  expect(analyze).toHaveBeenCalledTimes(1);
  expect(patrol.messages().at(-1)).toMatchObject({reason:'failed',calls:1});
});

it('does not publish a late ranking after consent is replaced',async()=>{
  const {patrol}=fixture();
  let complete!:(value:'deadline')=>void;
  const analyze=vi.fn(()=>new Promise<'deadline'>(resolve=>{complete=resolve;}));
  patrol.selectAnalysis({provider:'old',analyze});
  const job=patrol.run();
  await vi.advanceTimersByTimeAsync(1);
  const replacement=vi.fn(async()=> 'dependency' as const);
  patrol.selectAnalysis({provider:'new',analyze:replacement});
  complete('deadline');
  await job;
  const row=patrol.messages().at(-1)!;
  expect(row.reason).toBe('cancelled');
  expect((await patrol.evidence(row.id))?.ranking).toBeUndefined();
  expect(replacement).not.toHaveBeenCalled();
});

import {request} from 'https';
import {EventEmitter} from 'events';
import {renderStewardSettings} from '@/features/settings/StewardSettings';
import {patrolOptions} from '@/providers/claude/runtime/PatrolMessages';
vi.mock('https',()=>({request:vi.fn()}));
const model='claude-haiku-5-5';
const envText='ANTHROPIC_API_KEY=fixture-key\nANTHROPIC_BASE_URL=https://api.anthropic.com\nANTHROPIC_DEFAULT_HAIKU_MODEL='+model;
function config(environmentVariables=envText){
  return {providerConfigs:{claude:{enabled:true,visibleModels:['haiku'],environmentVariables}}};
}
function fakeHttp(statusCode=200,override={}){
  const end=vi.fn();
  const mock=vi.mocked(request).mockReset();
  mock.mockImplementation(((_url:unknown,_opts:unknown,callback:(res:unknown)=>void)=>{
    const res=Object.assign(new EventEmitter(),{statusCode,headers:{'content-type':'application/json'},setEncoding:vi.fn(),destroy:vi.fn()});
    end.mockImplementation(()=>{
      if(!statusCode)return;
      callback(res);
      res.emit('data',JSON.stringify({type:'message',role:'assistant',model,stop_reason:'end_turn',
        content:[{type:'text',text:'deadline'}],usage:{input_tokens:80,output_tokens:2},...override}));
      res.emit('end');
    });
    return Object.assign(new EventEmitter(),{end});
  }) as unknown as typeof request);
  return {mock,end};
}
it('consents through settings, sends only the preview, displays usage, revokes and reloads off',async()=>{
  const {app,patrol,gateway,read,review}=fixture();
  const {mock,end}=fakeHttp();
  const panel=document.createElement('div');
  renderStewardSettings(panel,patrol,gateway,()=>config());
  panel.querySelector<HTMLSelectElement>('select[aria-label="分析方式"]')!.value='rank';
  const select=panel.querySelector('select[aria-label="后台提供商及模型"]') as HTMLSelectElement;
  select.selectedIndex=1;
  select.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(1);
  const preview=JSON.parse(panel.querySelector('pre')!.textContent!);
  expect(mock).not.toHaveBeenCalled();
  const click=(label:string)=>Array.from(panel.querySelectorAll('button')).find(b=>b.textContent?.includes(label))!.click();
  click('同意消耗');
  await patrol.run();
  await patrol.run();
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock).toHaveBeenCalledWith('https://api.anthropic.com/v1/messages',expect.objectContaining({
    method:'POST',rejectUnauthorized:true,agent:false,headers:{'x-api-key':'fixture-key','anthropic-version':'2023-06-01','content-type':'application/json'}
  }),expect.any(Function));
  expect(JSON.parse(end.mock.calls[0][0])).toEqual(preview);
  expect(preview).toEqual({model,max_tokens:48,messages:[{role:'user',content:expect.stringContaining('{"pending":2,"overdue":1,"riskCount":0}')}]});
  const messages=document.createElement('div');
  const view=mountStewardHistory(messages,patrol,async()=>{});
  const node=messages.querySelector('details')!;
  node.open=true;node.dispatchEvent(new Event('toggle'));
  await vi.advanceTimersByTimeAsync(1);
  expect(messages.textContent).toContain('输入 80 / 输出 2');
  expect(messages.textContent).toContain('AI 排序');
  view.dispose();
  click('撤销授权');
  read.mockResolvedValue('{"projectId":"p2","tasks":[]}');
  review.mockResolvedValue({pending:3,overdue:1,riskCount:0});
  await patrol.run();
  expect(mock).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(app.loadLocalStorage('zendian:bore:local-review:v1'))).not.toContain('fixture-key');
  const peer=new StewardPatrol(app,gateway);
  expect(peer.selectedAnalysis).toBeUndefined();
  peer.stop();
});
it.each([envText.replace('fixture-key','changed'),envText.replace('api.anthropic.com','invalid.example'),
  envText.replace('API_KEY','AUTH_TOKEN'),envText.replace(model,'unknown'),envText+'\nHTTPS_PROXY=https://proxy.invalid'])('rejects changed or unsupported settings %#',async changed=>{
  const {patrol}=fixture();
  const {mock}=fakeHttp();
  let settings=config();
  patrol.selectAnalysis(patrolOptions(()=>settings)[0]);
  settings=config(changed);
  await patrol.run();
  expect(patrol.selectedAnalysis).toBeUndefined();
  expect(mock).not.toHaveBeenCalled();
});
it.each([[200,{model:'wrong'}],[200,{content:[]}],[200,{usage:{input_tokens:5,output_tokens:-1}}],[302,{}],[200,{content:[{type:'text',text:'do it'}]}],[200,{usage:null}],
  [200,{usage:{input_tokens:255,output_tokens:2}}],[0,{}]] as const)('fails closed on HTTP/response error %#',async(status,override)=>{
  const {patrol,read,review}=fixture();
  const {mock}=fakeHttp(status,override);
  patrol.selectAnalysis(patrolOptions(()=>config())[0]);
  const job=patrol.run();
  await vi.advanceTimersByTimeAsync(16000);
  await job;
  expect(patrol.messages().at(-1)?.reason).toBe('failed');
  await vi.advanceTimersByTimeAsync(65000);
  read.mockResolvedValue('{"projectId":"p2","tasks":[]}');
  review.mockResolvedValue({pending:3,overdue:1,riskCount:0});
  await patrol.run();
  expect(mock).toHaveBeenCalledTimes(1);
  expect(patrol.messages().at(-1)?.reason).toBe('budget');
});
it('caps actual Messages sends at two per day across reconsent and aborts on key rotation',async()=>{
  const {patrol,read,review}=fixture();
  const {mock}=fakeHttp(0);
  let settings=config();
  const options=()=>patrolOptions(()=>settings)[0];
  patrol.selectAnalysis(options());
  const job=patrol.run();
  await vi.advanceTimersByTimeAsync(1);
  settings=config(envText.replace('fixture-key','rotated'));
  expect(patrol.selectedAnalysis).toBeUndefined();
  expect((mock.mock.calls[0][1] as {signal:AbortSignal}).signal.aborted).toBe(true);
  await job;
  const next=fakeHttp();
  for(const pending of [3,4]){
    patrol.selectAnalysis(options());
    read.mockResolvedValue(JSON.stringify({projectId:'p2',tasks:[],pending}));
    review.mockResolvedValue({pending,overdue:1,riskCount:0});
    await patrol.run();
  }
  expect(next.mock).toHaveBeenCalledTimes(1);
  expect(patrol.messages().at(-1)?.reason).toBe('budget');
});

const custom=envText.replace('API_KEY','AUTH_TOKEN').replace('api.anthropic.com','vendor.example/anthropic').replace(model,'mimo-fixture');
it.each(['','/v1','/anthropic','/anthropic/v1/'])('normalizes explicit base %s and separates identical mappings',path=>{
  const settings=config(custom.replace('/anthropic',path)+'\nANTHROPIC_DEFAULT_SONNET_MODEL=mimo-fixture');
  settings.providerConfigs.claude.visibleModels.push('sonnet');
  const options=patrolOptions(()=>settings);
  expect(options.map(o=>o.model)).toEqual(['mimo-fixture','mimo-fixture']);
  expect(options[0].provider).not.toBe(options[1].provider);
  expect(options[0].endpoint).toBe('https://vendor.example'+(path.startsWith('/anthropic')?'/anthropic':'')+'/v1/messages');
});
it.each(['127.1','0x7f000001','host.local','vendor.example:443','vendor.example/v2','user@vendor.example',
  'vendor.example/../v1','vendor.example?key=x','vendor.example/v1/messages','[::1]','vendor.example%2f'])('rejects ambiguous target %s',host=>{
  expect(patrolOptions(()=>config(custom.replace('vendor.example/anthropic',host)))).toEqual([]);
});
it('rejects split, duplicate, subscription and alias inputs',()=>{
  for(const text of [custom+'\nANTHROPIC_API_KEY=other',custom+'\nANTHROPIC_AUTH_TOKEN=other',
    custom.replace('fixture-key','sk-ant-oat01-fixture'),custom.replace('mimo-fixture','haiku'),custom.split('\n').slice(1).join('\n')]){
    expect(patrolOptions(()=>config(text))).toEqual([]);
  }
  expect(patrolOptions(()=>({...config(custom),sharedEnvironmentVariables:'ANTHROPIC_API_KEY=other'}))).toEqual([]);
});
it.each(['send','rotate','permission'])('requires explicit compatibility before third party consent: %s',async mode=>{
  const {patrol,gateway,permit}=fixture();
  const {mock,end}=fakeHttp(200,{model:'mimo-fixture'});
  const panel=document.createElement('div');
  document.body.append(panel);
  onTestFinished(()=>panel.remove());
  let settings=config(custom);
  renderStewardSettings(panel,patrol,gateway,()=>settings);
  panel.querySelector<HTMLSelectElement>('select[aria-label="分析方式"]')!.value='rank';
  const select=panel.querySelector('select[aria-label="后台提供商及模型"]') as HTMLSelectElement;
  select.selectedIndex=1;
  select.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(1);
  const target='https://vendor.example/anthropic/v1/messages';
  expect(panel.textContent).toContain('POST '+target);
  expect(panel.textContent).not.toContain('fixture-key');
  const preview=JSON.parse(panel.querySelector('pre')!.textContent!);
  const button=Array.from(panel.querySelectorAll('button')).find(b=>b.textContent?.includes('同意消耗'))!;
  expect(button.disabled).toBe(true);
  (button.previousElementSibling!.querySelector("input") as HTMLInputElement).click();
  expect(mock).not.toHaveBeenCalled();
  expect(button.disabled).toBe(false);
  if(mode==='rotate')settings=config(custom.replace('fixture-key','other'));
  if(mode==='permission')permit.mockReturnValue({grant:'B',canReview:true});
  button.click();
  await patrol.run();
  if(mode!=='send'){
    expect(patrol.selectedAnalysis).toBeUndefined();
    expect(mock).not.toHaveBeenCalled();
    return;
  }
  expect(mock).toHaveBeenCalledWith(target,expect.objectContaining({headers:{
    authorization:'Bearer fixture-key','anthropic-version':'2023-06-01','content-type':'application/json'
  }}),expect.any(Function));
  expect(JSON.parse(end.mock.calls[0][0])).toEqual(preview);
  expect(patrol.messages().at(-1)?.reason).toBe('ranked');
  permit.mockReturnValue(null);
  expect(patrol.selectedAnalysis).toBeUndefined();
});

import {lookup} from 'dns';
vi.mock('dns',()=>({lookup:vi.fn()}));
it('checks every IPv4 answer at socket lookup without probing before consent',async()=>{
  const {mock}=fakeHttp();
  const adapter=patrolOptions(()=>config())[0];
  expect(lookup).not.toHaveBeenCalled();
  await adapter.analyze({pending:1,overdue:0,riskCount:0},256,new AbortController().signal);
  const options=mock.mock.calls[0][1] as {lookup:import('net').LookupFunction};
  for(const address of ['10.0.0.1','127.0.0.1','169.254.169.254','172.31.1.1','100.64.0.1','192.168.1.1','8.8.8.8']){
    vi.mocked(lookup).mockImplementationOnce(((_host:unknown,_options:unknown,cb:Function)=>cb(null,[{address:'8.8.8.8'},{address}])) as typeof lookup);
    const done=vi.fn();
    options.lookup('vendor.example',{family:4},done);
    expect(done.mock.calls[0][0]).toEqual(address==='8.8.8.8'?null:expect.any(Error));
  }
});

import {parseAdvice} from '@/app/projects/Advice';
const good='[["T2","协调开工时间"],["T1","核对交付进度"]]';
function adviceFixture(){
  const {app,gateway,permit}=fixture();
  const actions=['secretA','secretB'].map(projectId=>({projectId,project:'同名',taskId:'same',version:5,
    title:'隐私'+projectId,reason:'已逾期',urgent:false,conflict:false,validate:async()=>()=>true}));
  const overview=async()=>({actions,total:2,done:0,blocked:0,overdue:2,tip:'local'});
  const patrol=new StewardPatrol(app,gateway,undefined,overview);
  onTestFinished(()=>patrol.stop());
  const route=patrolOptions(()=>config())[0];
  return {patrol,actions,route,gateway,permit,app,overview};
}
it('requires separate manual consent and sends the exact anonymous preview once',async()=>{
  const {patrol,actions,gateway,app,overview}=adviceFixture();
  const {mock,end}=fakeHttp(200,{content:[{type:'text',text:good}]});
  const panel=document.createElement('div');
  renderStewardSettings(panel,patrol,gateway,()=>config());
  for(const label of ['分析方式','后台提供商及模型']){
    const select=panel.querySelector<HTMLSelectElement>('select[aria-label="'+label+'"]')!;
    select.selectedIndex=1;select.dispatchEvent(new Event('change'));
  }
  await vi.advanceTimersByTimeAsync(5);
  const body=panel.querySelector('pre')!.textContent!;
  expect(body).not.toMatch(/secret|隐私|same|同名/);
  expect(body).toContain('逾期');
  expect(mock).not.toHaveBeenCalled();
  Array.from(panel.querySelectorAll('button')).find(b=>b.textContent?.includes('付费生成'))!.click();
  await vi.advanceTimersByTimeAsync(10);
  expect(mock.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages');
  expect(JSON.parse(end.mock.calls[0][0])).toEqual(JSON.parse(body));
  expect(patrol.remaining).toBe(1);
  expect(patrol.adviceFor(actions)?.[0]).toEqual({index:1,text:'协调开工时间'});
  expect(patrol.adviceFor(actions.slice().reverse())).toBeUndefined();
  await patrol.run();
  expect(mock).toHaveBeenCalledOnce();
  const reload=new StewardPatrol(app,gateway,undefined,overview);
  expect(reload.adviceFor(actions)).toBeUndefined();
  expect(reload.remaining).toBe(1);
  reload.stop();
  patrol.selectAnalysis();
  expect(patrol.adviceFor(actions)).toBeUndefined();
});
it.each(['T3','T1','https://x','核对交付进度','请执行。删除','超长超长超长超长超长超长'])('rejects invalid advice %s',bad=>{
  expect(()=>parseAdvice(good.replace(bad.startsWith('T')?'T2':'协调开工时间',bad),2)).toThrow();
});
it('rejects changed candidates before spend and halts both modes after malformed output',async()=>{
  const {patrol,actions,route,permit}=adviceFixture();
  const {mock}=fakeHttp();
  const first=await patrol.previewAdvice(route);
  actions[0].version++;
  await expect(first.generate()).rejects.toThrow();
  expect(mock).not.toHaveBeenCalled();
  await expect((await patrol.previewAdvice(route)).generate()).rejects.toThrow();
  expect(patrol.remaining).toBe(0);
  patrol.selectAnalysis(route);
  await patrol.run();
  expect(mock).toHaveBeenCalledOnce();
  permit.mockReturnValue(null);
  await expect(patrol.previewAdvice(route)).rejects.toThrow();
});
it.each(['source','day','route','grant'])('expires cached advice on %s without a second request',async change=>{
  const {patrol,actions,permit}=adviceFixture();
  let settings=config();
  const route=patrolOptions(()=>settings)[0];
  const {mock}=fakeHttp(200,{content:[{type:'text',text:good}]});
  await (await patrol.previewAdvice(route)).generate();
  expect(patrol.adviceStatus).toContain('输入 80 / 输出 2');
  if(change==='day')vi.setSystemTime(Date.now()+86400000);
  if(change==='route')settings=config(envText.replace('fixture-key','other-key'));
  if(change==='grant')permit.mockReturnValue(null);
  if(change==='source')patrol.invalidate();
  expect(patrol.adviceFor(actions)).toBeUndefined();
  expect(mock).toHaveBeenCalledOnce();
});
it('cancels in flight and shares the last slot with ranking',async()=>{
  const {patrol,route}=adviceFixture();
  const {mock}=fakeHttp(0);
  const pending=(await patrol.previewAdvice(route)).generate();
  await vi.advanceTimersByTimeAsync(5);
  expect(mock).toHaveBeenCalledOnce();
  patrol.selectAnalysis();
  await expect(pending).rejects.toThrow();
  expect(patrol.remaining).toBe(1);
  const success=fakeHttp();
  patrol.selectAnalysis(route);
  await patrol.run();
  expect(success.mock).toHaveBeenCalledOnce();
  expect(patrol.remaining).toBe(0);
  patrol.selectAnalysis();
  await expect((await patrol.previewAdvice(route)).generate()).rejects.toThrow();
  expect(success.mock).toHaveBeenCalledOnce();
});
it('rejects a second window preview after another window reserves the same request',async()=>{
  const {app,patrol,gateway,overview}=adviceFixture();
  const other=new App();
  other.loadLocalStorage=app.loadLocalStorage.bind(app);
  other.saveLocalStorage=app.saveLocalStorage.bind(app);
  const peer=new StewardPatrol(other,gateway,undefined,overview);
  onTestFinished(()=>peer.stop());
  const suggest=vi.fn(async()=>({input:80,output:2,lines:parseAdvice(good,2)}));
  const route={provider:'fixture',valid:()=>true,preview:()=>({}),suggest};
  const first=await patrol.previewAdvice(route);
  const stale=await peer.previewAdvice(route);
  await first.generate();
  await expect(first.generate()).rejects.toThrow();
  await expect(stale.generate()).rejects.toThrow();
  expect(suggest).toHaveBeenCalledOnce();
  expect(peer.remaining).toBe(1);
});

it('limits the quick entry to a manual preview and rejects a closed dialog',async()=>{
  const {patrol,gateway}=adviceFixture();
  const {mock}=fakeHttp();
  const panel=document.body.appendChild(document.createElement('div'));
  renderStewardSettings(panel,patrol,gateway,()=>config(),true);
  expect(panel.textContent).not.toMatch(/后台计数排序|定时巡检/);
  const select=panel.querySelector<HTMLSelectElement>('select[aria-label="后台提供商及模型"]')!;
  select.selectedIndex=1;
  select.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(5);
  const consent=Array.from(panel.querySelectorAll('button')).find(b=>b.textContent?.includes('付费生成'))!;
  expect(panel.querySelector('pre')?.textContent).toContain('T1');
  panel.remove();
  consent.click();
  await vi.advanceTimersByTimeAsync(10);
  expect(mock).not.toHaveBeenCalled();
  expect(patrol.remaining).toBe(2);
});

it('uses the authorized patrol route once, restores evidence locally and drops it on revocation',async()=>{
  const {patrol,actions,gateway,app,overview}=adviceFixture();
  const {mock,end}=fakeHttp(200,{content:[{type:'text',text:good}]});
  const panel=document.createElement('div');
  renderStewardSettings(panel,patrol,gateway,()=>config());
  const mode=panel.querySelector<HTMLSelectElement>('select[aria-label="分析方式"]')!;
  expect(mode.value).toBe('auto');
  const select=panel.querySelector<HTMLSelectElement>('select[aria-label="后台提供商及模型"]')!;
  select.selectedIndex=1;
  select.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(5);
  const body=panel.querySelector('pre')!.textContent!;
  Array.from(panel.querySelectorAll('button')).find(b=>b.textContent?.includes('付费并启用'))!.click();
  await vi.advanceTimersByTimeAsync(5);
  expect(patrol.enabled).toBe(false);
  expect(mock).not.toHaveBeenCalled();
  const first=patrol.run();
  expect(patrol.run()).toBe(first);
  expect(await first).toMatchObject({providerCalls:1});
  expect(JSON.parse(end.mock.calls[0][0])).toEqual(JSON.parse(body));
  expect(patrol.reportFor(actions)).toMatchObject({ai:true,receipt:{calls:1,reason:'advised',usage:'输入 80 / 输出 2 token'}});
  expect(await patrol.run()).toMatchObject({providerCalls:0});
  const restored=new StewardPatrol(app,gateway,undefined,overview);
  onTestFinished(()=>restored.stop());
  expect(restored.selectedAnalysis).toBeUndefined();
  expect(restored.adviceFor(actions)?.[0].index).toBe(1);
  expect(restored.adviceFor(actions.slice().reverse())).toBeUndefined();
  restored.invalidate(true);
  expect(restored.reportFor(actions)).toBeUndefined();
  expect(mock).toHaveBeenCalledOnce();
});

import {setup} from './boreLab';
import {boreProjectGateway} from '../../../../src/services/bore-project-gateway';
it('shares one gateway task query between global and scoped reports and skips unchanged work',async()=>{
  const {app}=fixture();
  const lab=setup();
  Object.assign(lab.permissions,{allowReadProject:true,allowReadNotes:true,scope:'all-projects'});
  Object.assign(app.vault,{getFiles:()=>lab.rows.map(r=>r.file),read:lab.app.vault.read});
  const query=vi.fn(lab.api.queryTasks);
  lab.gateway=boreProjectGateway({...lab.api,queryTasks:query},undefined,path=>lab.rows.find(r=>r.id===path)?.file.stat.mtime);
  const patrol=new StewardPatrol(app,lab.gateway.patrol,undefined,lab.gateway.overview.bind(lab.gateway));
  onTestFinished(()=>patrol.stop());
  const route=patrolOptions(()=>config())[0];
  const {mock}=fakeHttp(200,{content:[{type:'text',text:good}]});
  patrol.selectAnalysis({...route,advice:route});
  expect(await patrol.run()).toMatchObject({status:'changed',providerCalls:1});
  expect(await patrol.run()).toMatchObject({status:'unchanged',providerCalls:0});
  expect(query).toHaveBeenCalledOnce();
  const global=await lab.gateway.overview();
  expect(patrol.adviceFor(global.actions)?.[0].index).toBe(1);
  const scoped=await lab.gateway.overview('B');
  expect(patrol.reportFor(scoped.actions,'B')).toMatchObject({ai:false,lines:[{index:0}]});
  expect(patrol.reportFor(scoped.actions,'A')).toBeUndefined();
  lab.rows[1].file.stat.mtime++;
  expect(patrol.reportFor(scoped.actions,'B')).toBeUndefined();
  expect(mock).toHaveBeenCalledOnce();
});

it('keeps local lines on a failed scheduled analysis without a second request',async()=>{
  const {patrol,actions,route}=adviceFixture();
  const {mock}=fakeHttp(503);
  patrol.selectAnalysis({...route,advice:route});
  patrol.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1001);
  expect(patrol.reportFor(actions)).toMatchObject({ai:false,receipt:{reason:'failed',calls:1}});
  expect(patrol.adviceFor(actions)).toBeUndefined();
  expect(patrol.remaining).toBe(0);
  await patrol.run();
  expect(mock).toHaveBeenCalledOnce();
  patrol.setEnabled(false);
});

import type {BatchRoute} from '@/app/projects/PatrolBatch';

import {patrolDecision} from '../../../../src/services/memory-search';
function batchFixture(){
  const {app}=fixture();
  const {gateway,rows,permissions,api,app:lab}=setup();
  Object.assign(permissions,{allowReadProject:true,allowReadNotes:true,scope:'all-projects'});
  Object.assign(gateway.patrol,{decision:(home:string,data:Parameters<typeof patrolDecision>[2])=>patrolDecision(lab,home,data)});
  rows[0].raw=JSON.stringify({...JSON.parse(rows[0].raw),workMemory:[{id:'local',reason:'确认',updatedAt:'2026-12-01',state:'decision',text:'先校验单位'}]});
  Object.assign(app.vault,{getFiles:()=>rows.map(r=>r.file),read:async(f:TFile)=>rows.find(r=>r.file===f)!.raw});
  const execute=vi.fn<BatchRoute['execute']>(async({items,projects},_signal,_authorized,start)=>{
    start();
    return {groups:[items,...projects].map(group=>group.map((_,index)=>({index,text:'复核数据单位'}))),
      usage:{inputTokens:1800,outputTokens:650,totalTokens:2450}};
  });
  const batch={provider:'fixture · High',valid:()=>true,execute};
  const create=()=>{
    const patrol=new StewardPatrol(app,gateway.patrol,undefined,gateway.overview.bind(gateway),()=>batch);
    onTestFinished(()=>patrol.stop());
    return patrol;
  };
  return {app,api,create,patrol:create(),batch,gateway,rows,execute};
}

it('previews real scoped evidence and publishes one scheduled report shared across tabs and reloads',async()=>{
  const {create,patrol,batch,gateway,execute}=batchFixture();
  const panel=document.body.appendChild(document.createElement('div'));
  onTestFinished(()=>panel.remove());
  renderStewardSettings(panel,patrol,gateway.patrol,()=>({}));
  const select=panel.querySelector<HTMLSelectElement>('select[aria-label="后台提供商及模型"]')!;
  select.value=batch.provider;
  select.dispatchEvent(new Event('change'));
  await vi.advanceTimersByTimeAsync(5);
  expect(panel.querySelector('pre')?.textContent).toContain('先校验单位');
  expect(panel.querySelector('pre')?.textContent).toContain('校验A');
  expect(execute).not.toHaveBeenCalled();
  Array.from(panel.querySelectorAll('button')).find(b=>b.textContent?.includes('本次加载期间自动分析'))!.click();
  expect(patrol.enabled).toBe(false);
  patrol.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(execute).toHaveBeenCalledOnce();
  const global=await gateway.overview();
  const local=await gateway.overview('B');
  const report=patrol.reportFor(global.actions);
  expect(report).toMatchObject({ai:true,receipt:{calls:1,meter:{totalTokens:2450}}});
  expect(report?.runId).toBe(patrol.messages().at(-1)?.id);
  expect(patrol.reportFor(local.actions,'B')).toMatchObject({ai:true,runId:report?.runId,revision:report?.revision});
  gateway.invalidateAccess();
  expect(patrol.reportFor(local.actions,'B')).toBeUndefined();
  const fresh=await gateway.overview('B');
  const restored=create();
  expect(restored.selectedAnalysis).toBeUndefined();
  await vi.advanceTimersByTimeAsync(5);
  expect(restored.reportFor(fresh.actions,'B')?.lines[0].text).toBe('复核数据单位');
  expect(await restored.run()).toMatchObject({status:'unchanged',providerCalls:0});
  expect(execute).toHaveBeenCalledOnce();
});

it.each(['grant','home','stop'])('rejects late batch results after %s changes',async(change)=>{
  const {patrol,batch,execute,rows,gateway}=batchFixture();
  let finish!:()=>void;
  const hold=new Promise<void>(resolve=>finish=resolve);
  execute.mockImplementationOnce(async({items,projects},_signal,_authorized,start)=>{
    start();await hold;
    return {groups:[items,...projects].map(group=>group.map((_,index)=>({index,text:'不应出现此建议'}))),
      usage:{inputTokens:2000,outputTokens:600,totalTokens:2600}};
  });
  const preview=await patrol.previewBatch(batch);
  const run=preview.enable(true);
  await vi.advanceTimersByTimeAsync(10);
  expect(execute).toHaveBeenCalledOnce();
  if(change==='grant')patrol.invalidate(true);
  if(change==='stop')patrol.stop();
  if(change==='home'){rows[0].file.stat.mtime++;patrol.invalidate();}
  finish();
  await run;
  expect(patrol.reportFor((await gateway.overview()).actions)?.ai).not.toBe(true);
  expect(patrol.selectedAnalysis).toBeUndefined();
});

it('sends only the changed project plus the global candidates and preserves the other source time',async()=>{
  const {patrol,batch,gateway,rows,execute}=batchFixture();
  (await patrol.previewBatch(batch)).enable();
  await patrol.run();
  const scoped=await gateway.overview('B');
  const before=patrol.reportFor(scoped.actions,'B');
  await vi.advanceTimersByTimeAsync(3000);
  rows[0].raw=rows[0].raw.replace('校验A','复核A');
  rows[0].file.stat.mtime++;
  patrol.invalidate();
  expect(await patrol.run()).toMatchObject({providerCalls:1});
  expect(execute.mock.calls[1][0].projects.map(group=>group[0].projectId)).toEqual(['A']);
  const after=patrol.reportFor(scoped.actions,'B');
  expect(after?.at).toBe(before?.at);
  expect(after?.runId).not.toBe(before?.runId);
  expect(patrol.remaining).toBe(0);
});

it('keeps cross-year ranges, point dates and unscheduled evidence local to the calendar',async()=>{
  const {gateway,rows,execute}=batchFixture();
  vi.setSystemTime(new Date(2026,11,31,12));
  const row=rows[0];
  row.raw=JSON.stringify({...JSON.parse(row.raw),tasks:[
    {id:'span',startDate:'2026-12-31',due:'2027-01-02'},
    {id:'point',due:'2027-01-01'},
    {id:'start',startDate:'2027-01-02'},
    {id:'later'}, {id:'past',due:'2026-12-30'}, {id:'done',completed:true}
  ].map(t=>({text:'排期'+t.id,completed:false,...t}))});
  const snapshot=await gateway.overview('A',false,false,true);
  expect(snapshot.week.map(d=>d.scheduled)).toEqual([1,2,2,0,0,0,0]);
  expect(snapshot.agenda?.map(({item,start,end})=>[item.taskId,start,end])).toEqual([
    ['span','2026-12-31','2027-01-02'],['point','2027-01-01','2027-01-01'],
    ['start','2027-01-02','2027-01-02'],['later',undefined,undefined]
  ]);
  const previous=await gateway.overview('A',false,false,true,-1);
  expect(previous.week[6]).toMatchObject({day:'2026-12-30',scheduled:1,deadlines:1});
  expect(previous.agenda?.map(row=>row.item.taskId)).toEqual(['later','past']);
  expect(await gateway.overview('A')).not.toHaveProperty('agenda');
  expect(execute).not.toHaveBeenCalled();
});

it('binds scheduled weekly advice to its verified decision across reload, edit and source deletion',async()=>{
  const {patrol,batch,rows,execute,gateway,create}=batchFixture();
  const row=rows[0];
  const edit=(label:string)=>{
    const data=JSON.parse(row.raw);
    data.tasks[0].text='整理周报';
    Object.assign(data.workMemory[0],{text:'周报采用方案'+label,source:row.note.path,sourceMtime:row.note.stat.mtime});
    data.workMemory.push({id:'other',state:'decision',text:'旅游先订票',updatedAt:'2026-12-02',reason:'无关'});
    row.raw=JSON.stringify(data);
  };
  edit('A');
  execute.mockImplementation(async({items,projects,verify},_signal,_authorized,start)=>{
    expect(await verify?.()).toBe(true);
    start();
    const label=projects[0][0].facts?.decision;
    return {groups:[items,...projects].map(group=>group.map((task,index)=>({index,text:task.projectId==='A'?label!:'独立建议'}))),
      usage:{inputTokens:100,outputTokens:20,totalTokens:120}};
  });
  (await patrol.previewBatch(batch)).enable();
  patrol.setEnabled(true);
  await vi.advanceTimersByTimeAsync(1000);
  const tasks=(await gateway.overview('A')).actions;
  const other=(await gateway.overview('B')).actions;
  const current=(p=patrol)=>p.reportFor(tasks,'A')?.lines[0]?.text;
  expect(current()).toBe('周报采用方案A');
  const before=patrol.reportFor(other,'B')?.at;
  const restored=create();
  await vi.advanceTimersByTimeAsync(1);
  expect(current(restored)).toBe('周报采用方案A');
  restored.stop();
  await vi.advanceTimersByTimeAsync(3600000);
  expect(execute).toHaveBeenCalledOnce();
  expect(patrol.watchesDecision(row.note.path)).toBe(true);
  row.note.stat.mtime++;
  patrol.invalidate();
  expect(current()).toBeUndefined();
  edit('B');
  patrol.invalidate();
  await vi.advanceTimersByTimeAsync(3600000);
  expect(current()).toBe('周报采用方案B');
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0].projects).toHaveLength(1);
  expect(patrol.reportFor(other,'B')?.at).toBe(before);
  row.note.path='deleted.md';
  patrol.invalidate();
  const cold=create();
  await vi.advanceTimersByTimeAsync(5);
  for(const p of [patrol,cold]){
    expect(current(p)).toBeUndefined();
    expect(p.reportFor(other,'B')?.lines[0].text).toBe('独立建议');
    expect(p.history().at(-1)?.summary).toBeUndefined();
    expect(p.messages().some(e=>e.current)).toBe(false);
    expect(p.adviceFor((await gateway.overview()).actions)).toBeUndefined();
  }
  expect(execute).toHaveBeenCalledTimes(2);
});

it('drops an in-flight decision even when the project file and task timestamps do not change',async()=>{
  const {patrol,batch,execute,rows,gateway,create}=batchFixture();
  const row=rows[0],data=JSON.parse(row.raw);
  Object.assign(data.workMemory[0],{source:row.note.path,sourceMtime:17,text:'校验周报方案A'});
  row.raw=JSON.stringify(data);
  execute.mockImplementationOnce(async({items,projects,verify},_signal,_authorized,start)=>{
    start();
    expect(projects[0][0].facts?.decision).toContain('方案A');
    row.note.stat.mtime++;
    expect(await verify?.()).toBe(false);
    Object.assign(data.workMemory[0],{sourceMtime:18,text:'校验周报方案B'});
    row.raw=JSON.stringify(data);
    return {groups:[items,...projects].map(group=>group.map((_,index)=>({index,text:'旧方案A'}))),
      usage:{inputTokens:100,outputTokens:20,totalTokens:120}};
  });
  (await patrol.previewBatch(batch)).enable();
  expect(await patrol.run()).toMatchObject({status:'stale'});
  const cold=create();
  await vi.advanceTimersByTimeAsync(5);
  const tasks=(await gateway.overview()).actions;
  expect(cold.reportFor(tasks)).toBeUndefined();
  expect(patrol.reportFor(tasks)).toBeUndefined();
  cold.stop();
  await patrol.run();
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0].projects[0][0].facts?.decision).toContain('方案B');
});
