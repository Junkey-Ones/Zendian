// Resize the loaded native view itself. No clone, no replacement message markup,
// no theme/settings writes. Only run on an idle test vault with synthetic material.
import {execFileSync} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir=mkdtempSync('/private/tmp/zd-native-visual-');
console.log(dir);
const cli=(...args)=>execFileSync('obsidian',['vault=Zendian_test',...args],{timeout:12000,killSignal:'SIGKILL',encoding:'utf8'});
function evalUI(fn,...args){
  let out;
  try{out=cli('eval','code=('+fn.toString()+')(app,'+JSON.stringify(args)+')');}
  catch(error){
    if(error.code!=='ETIMEDOUT'||!error.stdout?.includes('=> {'))throw error;
    out=error.stdout;
  }
  const line=out.split('\n').find(x=>x.startsWith('=> {'));
  if(!line)throw Error(out.split('\n').find(x=>/Error:/.test(x))??'No result');
  return JSON.parse(line.slice(3));
}
async function inspect(app,[mode,width,theme]){
  if(app.vault.getName()!=='Zendian_test')throw Error('wrong vault');
  const v=app.workspace.getLeavesOfType('zendian-bore-view')[0].view;
  const el=v.contentEl;
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const tab=()=>v.tabManager.getActiveTab();
  const steward=()=>v.plugin.getConversationSummary(tab().conversationId)?.boreKind==='steward';
  const button=()=>el.querySelector('button[aria-label="智能管家"]');
  if(mode==='clear'){window.zdStopProbe?.();return '{}';}
  if(tab().state.isStreaming||!tab().controllers.drafts.isEmpty)throw Error('busy');
  if(steward()!==(mode==='bot')){
    button().click();
    for(let i=0;i<100&&(button().disabled||steward()!==(mode==='bot'));i++)await sleep(70);
  }
  if(!el.querySelector('.zendian-bore-welcome:not(.zendian-bore-hidden)')||steward()!==(mode==='bot'))throw Error('need an empty native conversation');
  if(!window.zdStopProbe){
    const style=document.createElement('style');
    style.id='zd-real-probe';
    document.head.append(style);
    el.setAttribute('popover','manual');el.showPopover();
    const saved=el.style.getPropertyValue('background-color'),priority=el.style.getPropertyPriority('background-color');el.style.setProperty('background-color','var(--background-primary)','important');
    const timer=setTimeout(()=>window.zdStopProbe?.(),90000);
    const dark=el.classList.contains('theme-dark'),light=el.classList.contains('theme-light');
    window.zdStopProbe=()=>{
      clearTimeout(timer);el.style.setProperty('background-color',saved,priority);
      el.hidePopover();el.removeAttribute('popover');style.remove();
      el.removeAttribute('data-native-check');
      el.classList.toggle('theme-dark',dark);el.classList.toggle('theme-light',light);
      delete window.zdStopProbe;
    };
  }
  el.setAttribute('data-native-check','true');
  el.classList.toggle('theme-dark',theme==='dark');el.classList.toggle('theme-light',theme==='light');
  document.getElementById('zd-real-probe').textContent=`
    body::after {content:"";position:fixed;inset:0;background:#686971;z-index:2147483600;pointer-events:none}
    body div.view-content[data-native-check]:popover-open {margin:0!important;inset:auto!important;border:0!important;position:fixed!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;
      width:${width}px!important;height:min(930px,96vh)!important;z-index:2147483640!important;
      background:var(--background-primary)!important;color:var(--text-normal)!important;overflow:hidden!important;}
    body [data-native-check] .zendian-bore-input-info-linked:not(.zendian-bore-input-info-project) {visibility:hidden}
  `;
  await sleep(500);
  const visible=s=>Array.from(el.querySelectorAll(s)).find(n=>n.offsetWidth>0);
  const editor=visible('.zendian-bore-input-wrapper');
  const meter=visible('.bore-meter');
  const first=visible('.bore-brief,.zendian-bore-local-tip');
  const r=el.getBoundingClientRect();
  const top=document.elementFromPoint(r.left+12,r.top+12);
  const lines=Array.from(el.querySelectorAll('.zendian-bore-local-tip button')).filter(n=>n.offsetWidth).map(n=>[n.offsetLeft,n.offsetHeight]);
  return JSON.stringify({mode,theme,width:el.clientWidth,overflow:el.scrollWidth-el.clientWidth,
    top:el.contains(top),editor:editor?.offsetWidth,measure:meter?.firstChild.offsetWidth,body:first?.offsetHeight,lines,
    bg:getComputedStyle(el).backgroundColor});
}
try{
  shots:for(const mode of ['normal','bot'])for(const theme of ['dark','light'])for(const width of [320,410,550]){
    const r=evalUI(inspect,mode,width,theme);
    console.log(r);
    assert.ok(r.top&&r.width===width&&r.editor&&r.body&&r.overflow<2);
    const path=dir+'/'+mode+'-'+theme+'-'+width+'.png';
    cli('dev:screenshot','path='+path);
    cli('dev:screenshot','path='+path);
    if(process.argv.includes('--one'))process.exitCode=0;
    if(process.argv.includes('--one'))break shots;
  }
}finally{evalUI(inspect,'clear');}
