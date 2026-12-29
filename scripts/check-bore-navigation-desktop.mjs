// Local-only. The staged suggestion and revocation are synthetic; the bell, registry,
// Notice buttons and project console are the installed plugin's real desktop code.
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
async function test(app,root){
  const v=app.vault,w=app.workspace;
  if(v.getName()!=='Zendian_test'||v.getAbstractFileByPath(root)) throw Error('fixture guard');
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const live=app.plugins.plugins.zendian.bore.patrol;
  if(live.enabled||live.running||!live.gateway.permit()?.canReview) throw Error('need existing read grant and idle patrol');
  const bell=w.getLeavesOfType('zendian-bore-view')[0]?.view.containerEl.querySelector('button[aria-label="智能管家"]');
  if(!bell) throw Error('open Bore first');
  const before=JSON.stringify(live.history());
  const files=[],target=root+'B';
  const leaves=()=>w.getLeavesOfType('zendian-project-console').filter(l=>files.includes(l.view.file));
  let allowed=true,stored,lab;
  const folder=await v.createFolder(root);
  try{
    for(const k of ['A','B']){
      await v.createFolder(root+'/'+k);
      files.push(await v.create(root+'/'+k+'/项目主页.home',JSON.stringify({name:'同名合成',projectId:root+k,schemaVersion:2,
        tasks:[{id:'t',text:'示例任务',completed:false,priority:'P0'}],deliverables:[]})));
    }
    // Feed only the two synthetic projects into the real Bot UI. The native gateway
    // still resolves the task and checks the lease and mtime. Never persist test chat.
    const bore=app.plugins.plugins.zendian.bore;
    const view=w.getLeavesOfType('zendian-bore-view')[0].view;
    const manager=view.tabManager;
    const previous=manager.getActiveTab();
    const botId=previous.conversationId;
    if(!botId||view.plugin.getConversationSummary(botId)?.boreKind!=='steward'||!previous.controllers.drafts.isEmpty||previous.state.isStreaming)throw Error('need idle native steward');
    const originalSource=bore.projectGateway.overview;
    const originalTabs=new Set(manager.getAllTabs());
    const header=view.contentEl.querySelector('.zendian-bore-overview');
    const summary=header.querySelector('button');
    const refresh=async()=>{
      if(summary.getAttribute('aria-expanded')==='true')summary.click();
      summary.click();await wait(300);summary.click();
    };
    let opened;
    try{
      await bore.refreshProjects();
      const one=await originalSource.call(bore.projectGateway,target);
      const other=await originalSource.call(bore.projectGateway,root+'A');
      if(!one.actions.length||!other.actions.length)throw Error('fixture not indexed');
      bore.projectGateway.overview=async id=>id?originalSource.call(bore.projectGateway,id):({...one,total:2,actions:[...one.actions,...other.actions]});
      await refresh();
      const link=previous.dom.messagesEl.querySelector('.bore-evidence');
      if(!link?.offsetWidth||!link.textContent.includes('示例任务'))throw Error('test projection missing');
      link.click();
      for(let n=0;n<80&&(manager.getActiveTab()===previous||!manager.getActiveTab()?.dom.inputEl.value);n++)await wait(80);
      opened=manager.getActiveTab();
      if(originalTabs.has(opened))throw Error('no new project draft');
      const text=opened.dom.inputEl.value;
      if(opened.session.runtime.model.conversationController.context.projectId!==target||
        !text.includes(target)||!text.includes('任务 t')||text.includes(root+'A')||text.includes('今天该先推进')||
        opened.state.isStreaming)throw Error('draft isolation');
      bell.click();
      for(let n=0;n<80&&(bell.disabled||manager.getActiveTab()?.conversationId!==botId);n++)await wait(80);
      if(manager.getActiveTab()?.conversationId!==botId)throw Error('bot identity changed');
    }finally{
      bore.projectGateway.overview=originalSource;
      if(opened&&!originalTabs.has(opened)&&opened.dom.inputEl.value.includes(target)&&!opened.state.isStreaming)await manager.discardTab(opened.id);
      if(manager.getAllTabs().includes(previous))await manager.switchToTab(previous.id);
      await refresh();
    }
    const gateway={caption:live.gateway.caption,permit:()=>allowed?live.gateway.permit():null,openProject:live.gateway.openProject,
      review:async()=>({pending:2,overdue:0,riskCount:0,focus:{projectId:target,taskId:'t',coordinate:false}})};
    lab=new live.constructor({vault:{getFiles:()=>files,read:f=>v.read(f)},
      loadLocalStorage:()=>stored,saveLocalStorage:(_,s)=>{stored=s;}},gateway);
    async function openNotice(){
      await lab.run();
      const item=await lab.suggestion();
      if(item?.focus.projectId!==target) throw Error('no evidence');
      // Scope only the synchronous bell dispatch; do not change settings or persist a test result.
      const original=Object.getOwnPropertyDescriptor(live,'suggestion');
      try{
        live.suggestion=async()=>item;
        const review=[...header.querySelectorAll('button')].find(b=>b.textContent==='巡检记录');
        if(header.querySelector('.bore-ledger')?.hasChildNodes())review.click();
        review.click();
      }finally{if(original) Object.defineProperty(live,'suggestion',original);else delete live.suggestion;}
      for(let n=0;n<20;n++){
        await wait(60);
        const button=[...document.querySelectorAll('button')].reverse().find(b=>b.textContent==='进入项目'&&b.parentElement?.textContent.includes(target));
        if(button) return button;
      }
      throw Error('missing button');
    }
    const rejected=async button=>{
      const message='授权或项目状态已变化';
      const count=()=>document.body.textContent.split(message).length;
      const previous=count();
      button.click();
      for(let n=0;n<40 && count()<=previous;n++) await wait(75);
      if(count()<=previous||leaves().length) throw Error('not rejected '+[allowed,button.isConnected,typeof button.onclick,count(),previous,leaves().length]);
      await wait(450);
    };
    const feedback=await openNotice();
    if(!feedback.parentElement.textContent.includes('同名合成 · 示例任务')) throw Error('missing evidence caption');
    const mark=[...feedback.parentElement.querySelectorAll('button')].find(b=>b.textContent==='已读');
    if(!mark) throw Error('missing feedback');
    mark.click();
    for(let n=0;n<30 && lab.currentFocus()?.unread;n++) await wait(60);
    if(lab.currentFocus()?.unread!==false) throw Error('feedback not saved');
    await wait(400);
    const revoked=await openNotice();
    allowed=false;
    await rejected(revoked);
    allowed=true;
    const stale=await openNotice();
    await v.modify(files[1],(await v.read(files[1]))+' ');
    await rejected(stale);
    const button=await openNotice();
    const contents=await Promise.all(files.map(f=>v.read(f)));
    button.click();
    for(let n=0;n<80 && !leaves()[0]?.view.data;n++) await wait(100);
    const [leaf]=leaves();
    await wait(400);
    const legacy=app.plugins.plugins.zendian.settingsManager.getSettings().aiBridge.legacyBriefEnabled;
    if(!legacy && leaf?.view.containerEl.textContent.includes('用 AI 分析项目')) throw Error('legacy card visible');
    const correct=leaves().length===1&&leaf.view.file===files[1]&&leaf.view.data?.projectId===target;
    const unchanged=
      JSON.stringify(contents)===JSON.stringify(await Promise.all(files.map(f=>v.read(f))));
    return JSON.stringify({correct,unchanged,botDraft:true,read:true,history:JSON.stringify(live.history())===before,revoked:true,stale:true});
  }finally{
    lab?.stop();
    for(const leaf of leaves()) leaf.detach();
    await wait(250);
    if(folder.children.every(f=>['A','B'].includes(f.name)&&f.children.every(h=>files.includes(h)))) await v.trash(folder,false);
    if(v.getAbstractFileByPath(root)) throw Error('check test folder '+root);
  }
}
const root='ZD-navigation-'+randomUUID();
console.log('Synthetic fixture',root);
const out=execFileSync('obsidian',['vault=Zendian_test','eval','code=('+test.toString()+')(app,'+JSON.stringify(root)+')'],{encoding:'utf8',timeout:35000});
const line=out.split('\n').find(s=>s.startsWith('=> {'));
if(!line) throw Error(out.split('\n').filter(s=>/Error:/.test(s)).join(' ').slice(0,130));
const result=JSON.parse(line.slice(3));
console.log(result);
assert.deepEqual(result,{correct:true,unchanged:true,botDraft:true,read:true,history:true,revoked:true,stale:true});
