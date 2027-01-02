/** @vitest-environment jsdom */
import {stewardSession} from '@/features/chat/StewardChat';
import type {Conversation,ConversationMeta} from '@/core/types';

it('reopens the native steward, ignoring unrelated sessions with the same name',async()=>{
  const records=[{id:'other',title:'智能管家'}] as ConversationMeta[];
  const createConversation=vi.fn(async()=>({id:'bot',boreKind:'steward'} as Conversation));
  const host={loadConversationList:async()=>records,createConversation};
  const ids=await Promise.all([stewardSession(host,'claude'),stewardSession(host,'claude')]);
  expect(ids).toEqual(['bot','bot']);
  records.push({id:'bot',boreKind:'steward'} as ConversationMeta);
  expect(await stewardSession(host,'claude')).toBe('bot');
  expect(createConversation).toHaveBeenCalledTimes(1);
  expect(createConversation).toHaveBeenCalledWith(expect.objectContaining({boreKind:'steward'}));
});

import {pickWelcomeGreeting} from '@/features/chat/rendering/WelcomeRenderer';
import {getLocale,setLocale} from '@/i18n/i18n';
it('uses the local calendar and chosen display name in Chinese',()=>{
  const previous=getLocale();
  try{
    setLocale('zh-CN');
    expect(pickWelcomeGreeting('测试',new Date(2026,1,17,8),0)).toBe('春节快乐，测试');
    expect(pickWelcomeGreeting('',new Date(2026,9,1,9),0)).toBe('国庆快乐');
    expect(pickWelcomeGreeting('小禾',new Date(2026,11,28,20),0)).toBe('晚上好，小禾');
  }finally{setLocale(previous);}
});

import {mountOverview} from '@/features/chat/Overview';
import {createWelcomeElement} from '@/features/chat/rendering/WelcomeRenderer';
import {TabBar} from '@/features/chat/tabs/TabBar';

it('keeps local evidence identifiable, updates the lease and never sends a suggestion',async()=>{
  vi.useFakeTimers();
  const panel=document.body.createDiv();
  const messages=panel.createDiv();
  const welcome=createWelcomeElement(messages,'你好');
  const open=vi.fn(async()=>{}), draft=vi.fn();
  const action={project:'合成项目',projectId:'p',taskId:'t',title:'整理新版本发布前需要对齐的范围和验收标准',
    version:1,reason:'今天截止',conflict:false,validate:async()=>()=>true};
  const overview=vi.fn(async()=>({total:3,done:1,blocked:0,overdue:0,tip:'本机',actions:[{...action},{...action,taskId:'second',title:'另一个标题同样很长的当天截止任务'}],
    week:['2026-12-31','2027-01-01','2027-01-02'].map((day,i)=>({day,scheduled:[2,1,0][i],deadlines:0})),
    agenda:[{item:action,start:'2026-12-31',end:'2027-01-01'},{item:action,start:'2026-12-31',end:'2026-12-31'},{item:action}]}));
  const tab={messages,conversationId:null,steward:false};
  const stop=mountOverview(panel,{access:()=>'read',overview},open,()=>tab,()=>{},undefined,draft);
  try{
    await vi.advanceTimersByTimeAsync(40);
    const task=welcome.querySelector('button')!;
    expect(task.textContent).toBe('核对今天到期的任务');
    expect(task.title).toContain(action.title);
    expect([...welcome.querySelectorAll('button')].filter(b=>b.textContent===task.textContent)).toHaveLength(1);
    expect(welcome.textContent).toContain('本地规则');
    action.validate=async()=>()=>false;
    expect(panel.querySelector('.claudian-agenda-line button')).toBeNull();
    expect(panel.querySelector('[aria-label="任务概览"]')?.getAttribute('aria-expanded')).toBe('true');
    const summary=panel.querySelector<HTMLButtonElement>('[aria-label="任务概览"]')!;
    summary.click();
    summary.click();
    const week=panel.querySelectorAll<HTMLButtonElement>('.claudian-week-strip button');
    expect(week[0].getAttribute('aria-current')).toBe('date');
    expect(week[1].textContent).toContain('1月1日');
    week[1].click();
    expect(week[1].getAttribute('aria-pressed')).toBe('true');
    expect(panel.querySelectorAll('.bore-day-list .bore-day-task')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(40);
    expect(welcome.querySelector('button')).toBe(task);
    task.click();
    expect(open).toHaveBeenCalledWith(action);
    expect(draft).not.toHaveBeenCalled();
    tab.steward=true;
    await vi.advanceTimersByTimeAsync(1100);
    expect(panel.querySelector('.bore-dashboard .bore-brief')).toBeTruthy();
    panel.querySelector<HTMLButtonElement>('.bore-brief .claudian-local-tip button')!.click();
    expect(draft).toHaveBeenCalledOnce();
    const composer=panel.createDiv({cls:'claudian-input-wrapper'});
    expect(panel.classList.contains('bore-dashboard-open')).toBe(true);
    expect(panel.querySelector('.claudian-overview .bore-brief')).toBeNull();
    for(const name of ['mouseover','beforeinput','compositionstart']){
      composer.dispatchEvent(new Event(name,{bubbles:true}));
      expect(panel.classList.contains('bore-dashboard-open')).toBe(false);
      panel.dispatchEvent(new Event('bore-open-dashboard'));
      expect(panel.classList.contains('bore-dashboard-open')).toBe(true);
    }
    messages.replaceChildren(document.createTextNode('历史'.repeat(2000)));
    messages.scrollTop=113;
    await vi.advanceTimersByTimeAsync(100);
    const toggle=panel.querySelector<HTMLButtonElement>('[aria-label="管理概览"]')!;
    const list=panel.querySelector('.bore-day-list')!;
    expect(list.querySelectorAll('.bore-day-task')).toHaveLength(2);
    const dates=panel.querySelectorAll<HTMLButtonElement>('.claudian-week-strip button');
    const reads=overview.mock.calls.length;
    dates[1].click();
    expect(list.querySelectorAll('.bore-day-task')).toHaveLength(1);
    list.querySelector<HTMLButtonElement>('.bore-day-task')!.click();
    expect(open).toHaveBeenCalledTimes(2);
    dates[2].click();
    expect(list.textContent).toContain('当天暂无安排');
    expect(overview.mock.calls.length).toBe(reads);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    tab.steward=false;
    await vi.advanceTimersByTimeAsync(1100);
    tab.steward=true;
    await vi.advanceTimersByTimeAsync(1100);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(panel.querySelector('.bore-day-caption span')?.getAttribute('title')).toBe('2027-01-02');
    expect(messages.scrollTop).toBe(113);
    await vi.advanceTimersByTimeAsync(61000);
    expect(panel.querySelector('.bore-steward-heading')?.textContent).toContain('巡检');
    expect(panel.querySelectorAll('.bore-brief')).toHaveLength(1);
  }finally{stop();panel.remove();vi.useRealTimers();}
});

it('scrolls overflow tabs without intercepting zoom or retaining the wheel handler',()=>{
  const el=document.createElement('div');
  const bar=new TabBar(el,{} as ConstructorParameters<typeof TabBar>[1]);
  const wheel=(ctrlKey=false)=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:20,ctrlKey,cancelable:true}));
  expect(wheel(true)).toBe(true);
  expect(wheel()).toBe(false);
  expect(el.scrollLeft).toBe(20);
  bar.destroy();
  expect(wheel()).toBe(true);
});

it('reveals a tab with the keyboard without switching or taking over rename input',()=>{
  const el=document.body.createDiv();
  const onTabClick=vi.fn();
  const bar=new TabBar(el,{onTabClick} as unknown as ConstructorParameters<typeof TabBar>[1]);
  try{
    bar.update(['a','b','c'].map((id,i)=>({
      id,index:i+1,title:id,isActive:i===0,isWorking:false,canClose:true,attention:null
    })));
    const badges=el.querySelectorAll('button');
    badges[0].focus();
    badges[0].dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
    expect(document.activeElement).toBe(badges[2]);
    badges[2].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
    expect(document.activeElement).toBe(badges[1]);
    expect(onTabClick).not.toHaveBeenCalled();
  }finally{bar.destroy();el.remove();}
});

it('moves a selected date to the new local day at midnight without waiting a minute',async()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026,11,31,23,59,58));
  const panel=document.body.createDiv(), messages=panel.createDiv();
  const overview=vi.fn(async()=>({total:0,done:0,blocked:0,overdue:0,tip:'空',
    week:(new Date().getFullYear()===2026?['2026-12-31','2027-01-01','2027-01-02']:['2027-01-01','2027-01-02'])
      .map(day=>({day,scheduled:0,deadlines:0}))}));
  const stop=mountOverview(panel,{access:()=>'read',overview},async()=>{},()=>({messages,conversationId:null,steward:false}),()=>{},undefined,()=>{});
  try{
    await vi.advanceTimersByTimeAsync(50);
    expect(panel.querySelector('[aria-label="任务概览"]')?.getAttribute('aria-expanded')).toBe('true');
    await vi.advanceTimersByTimeAsync(50);
    panel.querySelectorAll<HTMLButtonElement>('.claudian-week-strip button')[2].click();
    await vi.advanceTimersByTimeAsync(2100);
    expect(panel.querySelector('[aria-current=date][aria-pressed=true]')?.getAttribute('aria-label')).toContain('2027-01-01');
  }finally{stop();panel.remove();vi.useRealTimers();}
});
