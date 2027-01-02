// Exercise the real desktop controls. Width probes are inert DOM copies with synthetic text.
// Optional --capture writes a local frame. Verify masking before sharing.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,statSync} from 'node:fs';
import assert from 'node:assert/strict';
const noPrompt=(...args)=>execFileSync('obsidian',['vault=Zendian_test',...args],{encoding:'utf8',timeout:10000,killSignal:'SIGKILL'});
const capture=process.argv.includes('--capture');
const id='zd-bore-probe-'+Date.now();
async function probe(app,id,capture){
  if(app.vault.getName()!=='Zendian_test')throw Error('test vault only');
  const live=app.workspace.getLeavesOfType('zendian-bore-view')[0].view.contentEl;
  const q=(el,cls)=>Array.from(el.querySelectorAll('.zendian-bore-'+cls)).find(n=>n.getClientRects().length);
  if(!q(live,'welcome')||!q(live,'input-nav-row')||q(live,'message')) throw Error('empty chat required');
  const measure=el=>{
    const bounds=el.getBoundingClientRect();
    const boxes=['overview','input-nav-row','input-wrapper','input-toolbar','input-info-row','input-info-project','model-btn','permission-toggle','new-conversation-btn','scheduled-btn','history-btn'];
    const hidden=[],outside=[];
    for(const cls of boxes){
      const node=q(el,cls);
      if(!node?.offsetWidth){hidden.push(cls);continue;}
      const box=node.getBoundingClientRect();
      if(box.left<bounds.left-1 || box.right>bounds.right+1 || box.bottom>bounds.bottom+1) outside.push(cls);
    }
    return {width:Math.round(bounds.width),hidden,outside,nav:q(el,'input-nav-row').getBoundingClientRect().top>bounds.top+bounds.height/2,
      projectBelow:q(el,'input-info-row').getBoundingClientRect().top>=q(el,'input-wrapper').getBoundingClientRect().bottom-1,
      permission:q(el,'permission-label')?.textContent,brand:!!q(el,'welcome-brand')?.textContent};
  };
  const actual=measure(live);
  const mask=document.createElement('div');
  mask.id=id;
  mask.inert=true;
  mask.style.cssText='position:fixed;inset:0;background:#777;z-index:2147483647;display:flex;align-items:center;justify-content:center;gap:22px;pointer-events:none;overflow:hidden';
  document.body.append(mask);
  setTimeout(()=>mask.remove(),12000);
  const rows=[];
  try{
    for(const [width,theme] of [[320,'light'],[410,'dark'],[550,'light']]){
      const shell=document.createElement('div');
      shell.className='theme-'+theme;
      shell.style.cssText='width:'+width+'px;flex:none;height:min(760px,94vh);background:var(--background-primary);color:var(--text-normal);overflow:hidden';
      const el=live.cloneNode(true);
      el.style.cssText='height:100%;width:100%;padding:0 12px;position:relative';
      el.querySelectorAll('img,iframe,video,canvas,object,embed,style,script,.zendian-bore-toolbar-popover,textarea,input').forEach(e=>e.remove());
      const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      for(let n=walk.nextNode();n;n=walk.nextNode()){
        if(!n.parentElement.closest('.zendian-bore-permission-label')) n.textContent='';
      }
      shell.append(el); mask.append(shell);
      const overview=q(el,'overview');
      overview.querySelector('button span:nth-child(2)').textContent='全库进度';
      overview.querySelector('.bore-total').textContent='8 / 12';
      q(el,'welcome-brand')?.replaceChildren('晚上好，小禾');
      q(el,'agenda-line').querySelector('span').textContent='待办 4　逾期 1　阻塞 0';
      overview.querySelector('.bore-meter span').style.setProperty('--bore-percent','66.67%');
      q(el,'agenda-line').querySelector('button').textContent='今日安排';
      q(el,'local-tip')?.querySelector('small')?.replaceChildren('本地建议');
      q(el,'local-tip')?.querySelectorAll('button span:last-child').forEach((n,i)=>n.textContent=['核对合成项目的交付清单','梳理复习计划','查看未来七天的任务安排'][i]);
      q(el,'welcome-greeting')?.replaceChildren('今天，先从哪件事开始？');
      q(el,'model-label')?.replaceChildren('Example-Model-Long-Context-Research-Preview');
      q(el,'input-info-project')?.querySelector('button span:last-child')?.replaceChildren(width===320?'整个仓库':'合成项目 · 周计划与交付检查');
      for(const n of el.querySelectorAll('.zendian-bore-input-info-linked:not(.zendian-bore-input-info-project) .zendian-bore-input-info-linked-label'))n.replaceChildren('虚构资料.md');
      if(width!==320){
        const messages=q(el,'messages');
        messages.replaceChildren();
        const msg=messages.createDiv({cls:'zendian-bore-message zendian-bore-message-assistant'});
        const content=msg.createDiv({cls:'zendian-bore-message-content markdown-rendered'});
        content.createEl('h3',{text:'合成项目 · 本周进度'});
        content.createEl('p',{text:'核对交付清单，确认下一步任务。此处仅用于检查窄窗排版和状态显示。'});
        for(const [status,text] of [['completed','已完成'],['blocked','已拒绝'],['running','执行中']]){
          const row=content.createDiv({cls:'zendian-bore-tool-call'}).createDiv({cls:'zendian-bore-tool-header'});
          row.createSpan({cls:'zendian-bore-tool-name',text:'zendian_preview_project_change'});
          row.createSpan({cls:'zendian-bore-tool-summary',text:'校验合成样本的来源与任务版本'});
          row.createSpan({cls:'zendian-bore-tool-status status-'+status,text});
        }
        content.createEl('p',{text:'证据编号 '+('sample-0123456789').repeat(7)});
      }
      const status=q(el,'tool-status');
      rows.push({...measure(el),theme,tools:!status||status.getBoundingClientRect().right<=el.getBoundingClientRect().right+1,
        overflow:el.scrollWidth-el.clientWidth});
    }
    if(capture){
      const rendered=await Promise.race([
        new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))),
        new Promise(resolve=>setTimeout(()=>resolve(false),3000))
      ]);
      if(!rendered || !mask.isConnected || mask.offsetWidth<innerWidth || mask.offsetHeight<innerHeight)
        throw Error('comparison surface unavailable');
      await new Promise(resolve=>setTimeout(resolve,320));
    }
    return JSON.stringify({actual,rows});
  }finally{if(!capture)mask.remove();}
}
try{
  const out=noPrompt('eval','code=('+probe.toString()+')(app,'+JSON.stringify(id)+','+capture+')');
  const line=out.split('\n').find(s=>s.startsWith('=> {'));
  if(!line)throw Error(out.split('\n').filter(s=>/Error:/.test(s)).join(' ').slice(0,140));
  const result=JSON.parse(line.slice(3));
  console.log(JSON.stringify(result));
  if(capture){
    const path=mkdtempSync('/private/tmp/zd-bore-layout-')+'/compare.png';
    noPrompt('dev:screenshot','path='+path);
    console.log(path,statSync(path).size);
  }
  for(const row of [result.actual,...result.rows]){
    assert.deepEqual(row.hidden,[]);
    assert.deepEqual(row.outside,[]);
    assert.ok(row.nav && row.projectBelow);
    assert.ok(['只读','有限','审查','无限制','仅对话','未授权'].includes(row.permission));
  }
  assert.equal(result.actual.brand,true);
  for(const row of result.rows)assert.ok(row.tools && row.overflow<2);
}finally{if(capture)noPrompt('eval','code=document.getElementById('+JSON.stringify(id)+')?.remove()');}
