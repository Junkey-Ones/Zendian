import {execFileSync} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const path=mkdtempSync('/private/tmp/zd-settings-real-');
const cli=(...args)=>execFileSync('obsidian',['vault=Zendian_test',...args],{timeout:15000,killSignal:'SIGKILL',encoding:'utf8'});
async function show(app,i){
  if(app.vault.getName()!=='Zendian_test')throw Error('test only');
  if(i===-1){app.setting.close();document.getElementById('zd-check-mask')?.remove();return true;}
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  if(!window.zdSettingsProbe){
    if(document.querySelector('.modal-container'))throw Error('busy');
    await app.setting.open();
    await app.setting.openTabById('zendian');
    await wait(350);
    app.setting.activeTab.containerEl.querySelector('[data-tab-id="bore"]').click();
    const style=document.createElement('style');
    style.id='zd-check-mask';
    style.textContent='.modal-container .modal-bg {background:#656671!important; opacity:1!important} .zd-bore-native input, .zd-bore-native textarea {color:transparent!important;text-shadow:none!important}';
    const doc=app.setting.activeTab.containerEl.ownerDocument;
    if(doc===document)throw Error('Requires detached macOS settings');
    doc.head.append(style);
    window.zdSettingsProbe=doc;
  }
  const root=app.setting.activeTab.containerEl;
  const tabs=root.querySelectorAll('.zd-bore-native > .zd-settings-subtabs button');
  tabs[i].click();
  await wait(550);
  await Promise.race([new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))),wait(1800)]);
  await wait(250);
  const page=root.querySelector('.zendian-bore-settings-tab-content--active');
  const win=root.ownerDocument.defaultView;
  return JSON.stringify([i,page.clientWidth,page.scrollWidth,page.scrollHeight,win.screenX,win.screenY,win.outerWidth,win.outerHeight]);
}
const run=i=>cli('eval','code=('+show.toString()+')(app,'+i+')').split('\n').find(s=>s.startsWith('=>'));
console.log(path);
try{
  for(const i of [5,1]){
    const result=run(i);
    if(!result?.includes('['))throw Error('Settings unavailable');
    console.log(result);
    const [_,cw,sw,,x,y,w,h]=JSON.parse(result.slice(3));
    if(sw>cw+1||![x,y,w,h].every(Number.isInteger))throw Error('check dimensions');
    const swift='import CoreGraphics;let xs=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as! [[String:Any]];for v in xs where v["kCGWindowOwnerName"] as? String=="Obsidian"{let b=v["kCGWindowBounds"] as! [String:Int];if b["X"]=='+x+' && b["Y"]=='+y+' && b["Width"]=='+w+' && b["Height"]=='+h+'{print(v["kCGWindowNumber"]!)}}';
    const id=execFileSync('swift',['-e',swift],{encoding:'utf8'}).trim();
    if(!/^\d+$/.test(id))throw Error('No unique settings window');
    execFileSync('screencapture',['-x','-o','-l',id,path+'/'+i+'.png']);
  }
}finally{
  cli('eval','code=(()=>{if(window.zdSettingsProbe){window.zdSettingsProbe.getElementById("zd-check-mask")?.remove();delete window.zdSettingsProbe;app.setting.close();}})()');
}
