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
  const panel=document.createElement('div');
  const messages=panel.createDiv();
  const welcome=createWelcomeElement(messages,'你好');
  const open=vi.fn(async()=>{}), draft=vi.fn();
  const action={project:'合成项目',projectId:'p',taskId:'t',title:'整理新版本发布前需要对齐的范围和验收标准',
    version:1,reason:'今天截止',conflict:false,validate:async()=>()=>true};
  const overview=vi.fn(async()=>({total:3,done:1,blocked:0,overdue:0,tip:'本机',actions:[{...action}]}));
  const tab={messages,conversationId:null,steward:false};
  const stop=mountOverview(panel,{access:()=>'read',overview},open,()=>tab,()=>{},undefined,draft);
  try{
    await vi.advanceTimersByTimeAsync(40);
    const task=welcome.querySelector('button')!;
    expect(task.textContent).toBe('核对今天到期的任务');
    expect(task.title).toContain(action.title);
    expect(welcome.textContent).toContain('本机日程');
    action.validate=async()=>()=>false;
    welcome.querySelectorAll('button')[1].click();
    await vi.advanceTimersByTimeAsync(40);
    expect(welcome.querySelector('button')).toBe(task);
    task.click();
    expect(open).toHaveBeenCalledWith(action);
    expect(draft).not.toHaveBeenCalled();
    tab.steward=true;
    await vi.advanceTimersByTimeAsync(1100);
    expect(welcome.querySelector('.bore-brief')).toBeTruthy();
    welcome.querySelector<HTMLButtonElement>('.claudian-local-tip button')!.click();
    expect(draft).toHaveBeenCalledOnce();
  }finally{stop();vi.useRealTimers();}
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
