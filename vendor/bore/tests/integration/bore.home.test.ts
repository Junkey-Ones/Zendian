/** @vitest-environment jsdom */
import {setup} from './boreLab';
import {mountHomeHint} from '../../../../src/homepage/components/HomeHint';
import {formatDate} from '../../../../src/utils/date';

const due=formatDate(new Date());
function fixture(){
  vi.useFakeTimers();
  const lab=setup();
  const {gateway,rows}=lab;
  const open=vi.fn(async()=>{});
  gateway.patrol.openProject=open;
  const read=vi.spyOn(gateway,'overview');
  const card=document.createElement('section');
  card.innerHTML='<div class="zd-focus"></div>';
  document.body.append(card);
  const source={gateway,revision:0,order:():number|undefined=>undefined};
  const mount=async()=>{
    const stop=mountHomeHint(card,()=>source);
    await vi.advanceTimersByTimeAsync(0);
    return stop;
  };
  const change=(i:number,options:object)=>{
    const row=rows[i],value=JSON.parse(row.raw);
    Object.assign(value.tasks[0],options);
    row.raw=JSON.stringify(value);
  };
  return {...lab,open,read,card,source,mount,change};
}
afterEach(()=>{vi.clearAllTimers();vi.useRealTimers();document.body.replaceChildren();});

it('keeps one row before focus, checks cached order, routes stable identity and never rescans on idle ticks',async()=>{
  const f=fixture();
  f.change(0,{due}); f.change(1,{due});
  const stop=await f.mount();
  expect(f.card.firstElementChild?.textContent).toContain('今天截止');
  f.source.order=()=>1;
  await vi.advanceTimersByTimeAsync(60000);
  expect(f.read).toHaveBeenCalledTimes(1);
  expect(f.card.querySelectorAll('button')).toHaveLength(1);
  const button=f.card.querySelector('button')!;
  expect(button.textContent).toContain('同名 · B');
  expect(button.textContent).toContain('AI 辅助排序');
  button.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.open).toHaveBeenCalledWith('B','t',expect.any(Function),expect.any(Function));
  f.source.order=()=>undefined;
  button.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.open).toHaveBeenCalledTimes(1);
  expect(f.process).not.toHaveBeenCalled();
  stop(); expect(vi.getTimerCount()).toBe(0);
});
it.each(['empty','done','archived','unscheduled','denied','duplicate'])('hides %s',async mode=>{
  const f=fixture();
  if(mode==='empty')f.rows.splice(0);
  if(mode==='done')f.rows.forEach((_,i)=>f.change(i,{due,completed:true}));
  if(mode==='denied')f.permissions.allowReadProject=false;
  if(mode==='duplicate'){f.change(0,{due}); f.rows[1].id='A';}
  if(mode==='archived'){
    f.change(0,{due});
    f.rows[0].archived=true;
  }
  const stop=await f.mount();
  expect(f.card.querySelector('button')).toBeNull();
  if(mode==='denied')expect(f.read).not.toHaveBeenCalled();
  stop();
});
it.each(['revoke','mtime','completed'])('checks waiting evidence at click after %s',async mode=>{
  const f=fixture();
  f.change(1,{due,state:'waiting'});
  const stop=await f.mount();
  const button=f.card.querySelector('button')!;
  expect(button.textContent).toContain('等待');
  if(mode==='revoke')f.permissions.allowReadProject=false;
  if(mode==='mtime')f.rows[1].file.stat.mtime++;
  if(mode==='completed')f.change(1,{completed:true});
  button.click();
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.open).not.toHaveBeenCalled();
  expect(f.card.querySelector('button')).toBeNull();
  stop();
});
it('ignores an unscheduled cached choice and pauses while hidden',async()=>{
  const f=fixture();
  f.source.order=()=>0;
  f.card.hidden=true;
  const stop=await f.mount();
  expect(f.read).not.toHaveBeenCalled();
  f.card.hidden=false;
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.read).toHaveBeenCalledTimes(1);
  expect(f.card.querySelector('button')).toBeNull();
  stop();
});
it('rejects a replaced gateway even with identical grants and revision',async()=>{
  const f=fixture();
  f.change(0,{due});
  const stop=await f.mount();
  const button=f.card.querySelector('button')!;
  f.source.gateway=setup().gateway;
  button.click();
  await vi.advanceTimersByTimeAsync(2000);
  expect(f.open).not.toHaveBeenCalled();
  expect(button.isConnected).toBe(false);
  stop();
});
