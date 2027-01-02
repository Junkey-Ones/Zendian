import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';

const {JSDOM} = createRequire(new URL('../vendor/bore/package.json', import.meta.url))('jsdom');
const settle = () => new Promise(resolve => setImmediate(resolve));

export async function checkFocusClock(ActivityLogService) {
  for (const newWindow of [false, true]) {
    const {window: win} = new JSDOM('<body></body>');
    const doc = win.document;
    Object.assign(win.HTMLElement.prototype, {
      createEl(tag, opts = {}) {
        const el = doc.createElement(tag);
        el.className = typeof opts === 'string' ? opts : opts.cls || '';
        for (const [name,value] of Object.entries(opts.attr || {})) el.setAttribute(name,value);
        for (const key of ['type','value','placeholder']) if (key in Object(opts)) el[key] = opts[key];
        if (opts.text) el.textContent = opts.text;
        this.append(el);
        return el;
      },
      createDiv(opts) {return this.createEl('div',opts);},
      createSpan(opts) {return this.createEl('span',opts);},
      empty() {this.replaceChildren();},
      addClass(cls) {this.classList.add(cls);},
      removeClass(cls) {this.classList.remove(cls);},
      toggleClass(cls,on) {this.classList.toggle(cls,on);},
      setText(text) {this.textContent = text;},
    });
    let now = new Date(2026,10,3,12).getTime(), seq = 0, sounds = 0, gate;
    const ticks = new Map(), frames = new Map(), timeouts = new Map();
    for (const [set,clear,map] of [['setInterval','clearInterval',ticks],['requestAnimationFrame','cancelAnimationFrame',frames],['setTimeout','clearTimeout',timeouts]]) {
      win[set] = fn => {map.set(++seq,fn); return seq;};
      win[clear] = id => map.delete(id);
    }
    const projects = ['甲','乙'].map(folderPath=>({folderPath,name:'同名',projectId:'id'+folderPath,state:'ready'}));
    const file = {path:'甲/笔记.md',basename:'笔记',extension:'md'};
    const mocks = {
      obsidian:{setIcon(){},Notice:class {}},
      '../core/event-bus':{Events:{}},
      '../homepage/services/ProjectRegistry':{ProjectRegistry:class {async discover(){await gate;return {projects};}}},
      '../ui/popout-form':{ContentPanels:class {
        async open(_app,opts) {
          assert.equal(opts.newWindow,newWindow);
          const root = doc.body.createDiv();
          this.close = () => {root.remove();opts.onClose();};
          this.back = opts.render(root,this.close);
        }
        closeAll(){this.close?.();}
      }},
    };
    function load(path) {
      const out = {};
      const js = ts.transpileModule(fs.readFileSync('src/'+path+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
      new Function('require','exports','window','document','Date','AudioContext',js)(
        key=>mocks[key],out,win,doc,{now:()=>now},class {constructor(){sounds++;throw Error('audio unavailable');}});
      return out;
    }
    mocks['./focus-project'] = load('focus-clock/focus-project');
    mocks['../ui/content-panel'] = load('ui/content-panel');
    const {FocusClockController} = load('focus-clock/FocusClockController');
    const log = Object.create(ActivityLogService.prototype);
    log.data = {dailyActivities:{},focusSessions:[]};
    log.scheduleSave = log.scheduleStatsNotification = () => {};
    const settings = {mobile:{openPanelsInNewWindow:newWindow},editorEnhance:{focusClockEnabled:true,focusClockDefaultMinutes:25,focusClockBreakMinutes:5,focusClockSound:true,focusClockAutoEnableFocusMode:true}};
    const modes=[];
    const clock = new FocusClockController({workspace:{getActiveFile:()=>file},vault:{getAbstractFileByPath:()=>file}},
      doc.body.createDiv(),{getSettings:()=>settings},{on:()=>()=>{},emit(_event,value){modes.push(value);}},log);
    const button = label => [...doc.querySelectorAll('.zd-clock button')].find(el=>el.textContent===label);
    const select = () => doc.querySelector('select');
    const set = (el,value,event='input') => {el.value=value;el.dispatchEvent(new win.Event(event));};
    const start = async () => {const b=button('开始专注');b.click();b.click();await settle();assert.equal(ticks.size,1);};
    clock.load();
    clock.openPanel();await settle();
    assert.equal(select().value,'id甲');
    set(select(),'','change');
    set(doc.querySelector('input[type=text]'),'草稿');
    set(doc.querySelector('.zendian-focus-clock-break-row input[type=number]'),'3');
    button('50').click();await settle();
    assert.equal(select().value,'');
    let resolve;
    gate = new Promise(done=>{resolve=done;});
    button('开始专注').click();
    clock.closeAction();clock.openPanel();resolve();await settle();
    assert.equal(clock.session,null);assert.equal(ticks.size,0);assert.equal(log.data.activeFocusSession,undefined);
    assert.equal(select().value,'');
    await start();
    assert.equal(clock.session.projectId,undefined);
    assert.equal(clock.session.targetLabel,'草稿');assert.equal(clock.session.breakMinutes,3);
    now+=10000;button('结束').click();button('放弃').click();await settle();
    assert.equal(log.data.focusSessions[0].status,'abandoned');assert.equal(sounds,0);
    set(select(),'id乙','change');
    projects[1].state='conflict';
    button('开始专注').click();await settle();assert.equal(clock.session,null);
    projects[1].state='ready';
    await start();
    const id=clock.session.id;
    assert.equal(log.data.activeFocusSession.projectId,'id乙');
    now+=30000;button('暂停').click();now+=10000;button('继续').click();
    button('5 分钟').click();assert.equal(clock.session.plannedSeconds,3300);
    clock.closeAction();assert.equal(frames.size,0);assert.equal(ticks.size,1);
    now+=30000;ticks.get(clock.ticker)();clock.openPanel();await settle();
    assert.equal(clock.session.id,id);
    button('结束').click();assert(clock.panels.back());assert.equal(doc.activeElement.textContent,'结束');
    const record=log.recordFocusSession;
    log.recordFocusSession=()=>false;
    button('结束').click();button('完成并记录').click();
    assert.equal(clock.session.status,'paused');assert.equal(ticks.size,0);
    log.recordFocusSession=record;
    const finish=button('完成并记录');finish.click();finish.click();await settle();
    const day=log.formatDate(new Date(now));
    assert.equal(log.data.focusSessions.filter(s=>s.id===id).length,1);
    assert.equal(log.getActivityByDate(day).focusSeconds,60);
    assert.deepEqual(log.getProjectFocusSecondsInRange(day,day),{'id乙':60});
    assert.equal(clock.breakState,null);assert.equal(sounds,1);
    settings.editorEnhance.focusClockSound=false;
    clock.projectSelection=undefined;
    button('25').click();await settle();await start();
    assert.equal(clock.session.projectId,'id甲');
    now+=1600000;ticks.get(clock.ticker)();
    assert.equal(log.getProjectFocusSecondsInRange(day,day)['id甲'],1500);assert.equal(sounds,1);
    assert(clock.breakState);clock.togglePause();clock.togglePause();
    const late=ticks.get(clock.ticker);
    clock.unload();late();
    assert.deepEqual(modes,[true,false,true,false,true,false]);
    assert.equal(ticks.size+frames.size+timeouts.size,0);
    assert.equal(doc.querySelector('.zd-clock'),null);
    win.close();
  }
  console.log('✓ 专注双偏好模拟、关窗与延迟查询、草稿、同名归属、暂停延长、重试、每日统计、休息与卸载');
}
