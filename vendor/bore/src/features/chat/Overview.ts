import {mountStewardHistory} from './StewardHistory';
import type {StewardPatrol} from '@/app/projects/StewardPatrol';
import {setIcon} from 'obsidian';
import type { ProjectGateway,TaskEvidence } from '@/app/projects/ProjectService';

export type OverviewSource=Pick<ProjectGateway,'access'|'overview'>;
type Selection={id?:string;messages:HTMLElement;steward:boolean;conversationId:string|null};
export type OpenEvidence=(item:TaskEvidence)=>Promise<void>;

export function projectPrompt(item:TaskEvidence){
  if(![item.projectId,item.taskId].every(id=>/^[\w.:-]{1,128}$/.test(id))||!Number.isSafeInteger(item.version))throw Error('引用无效');
  return '请核对项目 '+item.projectId+' 的任务 '+item.taskId+'（来源版本 '+item.version+'），根据项目记忆建议下一步。';
}

export function mountOverview(panel:HTMLElement, source:OverviewSource, open:OpenEvidence, selected:()=>Selection|undefined,review:(target?:HTMLElement)=>void,log:(()=>string)|undefined,prefill:(text:string)=>void,patrol?:StewardPatrol){
  let history:ReturnType<typeof mountStewardHistory>|undefined;
  const brand=panel.createDiv({cls:'bore-brand'});
  brand.createSpan({text:'✤',attr:{'aria-hidden':'true'}});
  brand.createSpan({text:'般若'});
  const surface=panel.createDiv({cls:'bore-overview-surface'});
  const root=surface.createDiv({cls:'claudian-overview'});
  const board=surface.createDiv({cls:'bore-dashboard'});
  const journal=board.createEl('details',{cls:'bore-journal'});
  journal.createEl('summary',{text:'巡检动态'});
  const events=journal.createDiv();
  const unplanned=board.createDiv({cls:'bore-unplanned'});
  const returnToChat=()=>{
    if(steward)panel.removeClass('bore-dashboard-open');
  };
  const showBoard=()=>{
    refresh();
    if(steward)panel.addClass('bore-dashboard-open');
  };
  const composerEvent=(event:Event)=>{
    if(!steward||panel.hasClass('bore-browser-open')||!(event.target instanceof Element))return;
    const wrapper=event.target.closest('.claudian-input-wrapper');
    if(!wrapper)return;
    if(event instanceof MouseEvent&&event.relatedTarget instanceof Node&&wrapper.contains(event.relatedTarget))return;
    returnToChat();
  };
  const showChat=()=>{refresh();returnToChat();};
  panel.addEventListener('bore-show-chat',showChat);
  panel.addEventListener('bore-open-dashboard',showBoard);
  const inputEvents=['mouseover','beforeinput','input','compositionstart','pointerdown'];
  for(const name of inputEvents)panel.addEventListener(name,composerEvent,true);

  const summary=root.createEl('button',{attr:{type:'button','aria-expanded':'false'}});
  setIcon(summary.createSpan(),'panel-left');
  const label=summary.createSpan();
  const count=summary.createSpan({cls:'bore-total'});
  const percentLabel=summary.createSpan({cls:'bore-percent'});
  setIcon(summary.createSpan(),'chevron-down');
  const bar=root.createDiv({cls:'bore-meter',attr:{role:'progressbar','aria-label':'任务完成度','aria-valuemin':'0','aria-valuemax':'100'}});
  const fill=bar.createSpan();
  const row=root.createDiv({cls:'claudian-agenda-line'});
  const stats=row.createSpan();
  const heading=board.createDiv({cls:'bore-steward-heading'});
  const progress=heading.createSpan();
  const inspect=heading.createEl('button',{text:'巡检记录',attr:{type:'button','aria-expanded':'false'}});
  const ledger=board.createDiv({cls:'bore-ledger'});
  inspect.onclick=()=>{
    inspect.setAttribute('aria-expanded',String(!ledger.hasChildNodes()));
    if(ledger.hasChildNodes()){ledger.empty();return;}
    review(ledger);
    ledger.scrollIntoView?.({block:'nearest'});
  };
  const detail=root.createDiv({cls:'claudian-agenda-detail'});
  detail.hidden=true;
  let expanded=true, ordinaryExpanded=true, day='', weekStart='', scroll=0, offset=0, localDay=new Date().toDateString();
  let stewardOffset=0, stewardDate='', stewardWeek='';
  function disclose(show:boolean){
    detail.hidden=!show;
    summary.setAttribute('aria-expanded',String(show));
    if(!steward)ordinaryExpanded=show;
    if(steward){
      expanded=show;
      if(show)detail.scrollTop=scroll;
    }
  }
  const toggle=()=>{
    if(steward&&!detail.hidden)scroll=detail.scrollTop;
    disclose(!!detail.hidden);
    if(!detail.hidden) refresh(!steward);
  };
  summary.onclick=toggle;
  let token=0, key='', expires=0, busy=false;
  let card:HTMLElement|undefined, tip='', messages:HTMLElement|undefined;
  let actions:TaskEvidence[]=[];
  let dataView:Awaited<ReturnType<NonNullable<OverviewSource['overview']>>>|undefined;
  let steward=false, receipt='';
  function actionText(item:TaskEvidence){
    const title=item.title.replace(/[（(](逾期|今天截止)[）)]/g,'').trim();
    const subject=title && Array.from(title).length<=12 ? '「'+title+'」' : '';
    if(item.conflict)return subject?'重新安排'+subject:'调整有冲突的任务排期';
    if(item.reason.includes('逾期'))return subject?'跟进逾期的'+subject:'跟进这项逾期任务';
    if(item.reason.includes('今天截止'))return subject?'核对今日截止的'+subject:'核对今天到期的任务';
    return subject?'梳理'+subject+'的下一步':'梳理这项任务的下一步';
  }
  const line=(el:HTMLElement,text:string,run:()=>void)=>{
    const b=el.createEl('button',{attr:{type:'button',title:text}});
    setIcon(b.createSpan(),'message-circle');
    b.createSpan({text});
    b.onclick=run;
  };
  const openCurrent=(item:TaskEvidence)=>{
    const current=actions.find(a=>a.taskId===item.taskId&&a.projectId===item.projectId&&a.version===item.version);
    if(current&&selected()?.messages===messages)void open(current);
  };
  const report=()=>patrol?.reportFor(actions,selected()?.id);
  const advice=()=>selected()?.id?report()?.lines:patrol?.adviceFor(actions)??report()?.lines;
  let shown:ReturnType<typeof advice>;
  function calendar(card:HTMLElement){
      const week=dataView?.week??[];
      if(weekStart!==week[0]?.day){
        day=weekStart=week[0]?.day??'';
        if(steward)scroll=0;
        detail.scrollTop=0;
      }
      if(!week.length)return;
      const nav=card.createDiv({cls:'bore-calendar-nav'});
      const move=(delta:number)=>{
        if(busy)return;
        offset=delta?offset+delta:0;
        day=weekStart='';
        refresh(true);
      };
      const arrow=(direction:number)=>{
        const b=nav.createEl('button',{attr:{type:'button','aria-label':direction<0?'上一周':'下一周'}});
        setIcon(b.createSpan(),direction<0?'chevron-left':'chevron-right');
        b.onclick=()=>move(direction);
      };
      arrow(-1);
      const first=week[0].day,last=week[week.length-1].day;
      const month=(d:string)=>d.slice(0,4)+'年'+Number(d.slice(5,7))+'月';
      nav.createSpan({text:month(first)+(first.slice(0,7)===last.slice(0,7)?'':' – '+(first.slice(0,4)===last.slice(0,4)?Number(last.slice(5,7))+'月':month(last)))});
      const reset=nav.createEl('button',{cls:'bore-today',text:'今天',attr:{type:'button'}});
      arrow(1);
      const strip=card.createDiv({cls:'claudian-week-strip'});
      const list=card.createDiv({cls:'bore-day-list'});
      const tasks=(host:HTMLElement,date:string)=>{
        const rows=(dataView?.agenda??[]).filter(({start,end})=>date?start&&end&&start<=date&&date<=end:!start&&!end);
        for(const [index,{item,navigate,due,time,priority}] of rows.entries()){
          const rank=priority??(item.urgent?'urgent':'medium');
          const level=({urgent:'紧急',high:'高',medium:'中',low:'低'} as Record<string,string>)[rank]??'中';
          const button=host.createEl('button',{cls:'bore-day-task',attr:{type:'button',title:item.project+' · '+item.title+' · '+item.reason+' · 优先级 '+level}});
          const flag=button.createSpan({attr:{'data-rank':rank,'aria-label':'优先级 '+level}});
          setIcon(flag,'circle');
          button.createSpan({cls:'bore-day-title',text:item.title});
          if(!selected()?.id)button.createSpan({cls:'bore-day-project',text:item.project});
          if(due&&due===date)button.createSpan({cls:'bore-deadline',text:time||'截止',attr:{'aria-label':'截止 '+(time||date)}});
          if(date&&index>=3)button.hidden=true;
          button.onclick=()=>{
            const active=()=>selected()?.messages===messages&&button.isConnected;
            if(!active()||button.disabled)return;
            if(!navigate){void open(item);return;}
            button.disabled=true;
            void navigate(active).catch(()=>{
              if(active())button.textContent='任务或授权已变化，请刷新后重试';
            }).finally(()=>{button.disabled=false;});
          };
        }
        return rows.length;
      };
      const select=(date:string)=>{
        day=date;
        list.empty();
        strip.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(week[i].day===date)));
        const caption=list.createDiv({cls:'bore-day-caption'});
        const selectedDay=week.find(d=>d.day===date);
        const when=new Date(date+'T12:00:00');
        caption.createSpan({text:(when.getMonth()+1)+'月'+when.getDate()+'日 周'+'日一二三四五六'[when.getDay()],attr:{title:date}});
        if(!offset&&date===weekStart)caption.createSpan({cls:'bore-today-tag',text:'今天'});
        caption.createSpan({cls:'bore-day-count',text:'共 '+(selectedDay?.scheduled??0)+' 项'});
        const add=caption.createEl('button',{cls:'bore-add',attr:{type:'button','aria-label':'拟定当天任务 · 填入草稿'}});
        setIcon(add.createSpan(),'square-plus');
        add.onclick=()=>{
          if(add.isConnected&&selected()?.messages===messages)prefill('请帮我拟定一项安排在 '+date+' 的任务：');
        };
        const n=tasks(list,date);
        if(n>3){
          const more=list.createEl('button',{cls:'bore-more',attr:{type:'button','aria-expanded':'false'}});
          const render=(show:boolean)=>{
            more.setAttribute('aria-expanded',String(show));
            more.textContent=show?'收起':'展开其余 '+(n-3)+' 项';
            setIcon(more.createSpan(),show?'chevron-up':'chevron-down');
          };
          render(false);
          more.onclick=()=>{
            const show=more.getAttribute('aria-expanded')!=='true';
            list.querySelectorAll<HTMLElement>('.bore-day-task').forEach((el,i)=>el.hidden=i>=3&&!show);
            render(show);
            if(!show)detail.scrollTop=0;
          };
        }
        const total=selectedDay?.scheduled??0;
        if(n<total)list.createDiv({text:'另有 '+(total-n)+' 项请在项目中核对'});
        else if(!n)list.createDiv({text:'当天暂无安排'});
      };
      week.forEach(({day:date,scheduled,deadlines},i)=>{
        const button=strip.createEl('button',{attr:{type:'button','aria-label':date+'，安排 '+scheduled+' 项，截止 '+deadlines+' 项'}});
        const weekday=new Date(date+'T12:00:00').getDay();
        if(!i&&!offset)button.setAttribute('aria-current','date');
        if(!weekday||weekday===6)button.addClass('is-weekend');
        if(deadlines)button.addClass('has-deadline');
        if(!scheduled)button.addClass('is-empty');
        button.createSpan({text:'日一二三四五六'[weekday]});
        const d=Number(date.slice(-2));
        button.createSpan({cls:'bore-date',text:d===1?Number(date.slice(5,7))+'月1日':String(d)});
        button.createSpan({text:scheduled+' 项'});
        button.onclick=()=>select(date);
      });
      reset.onclick=()=>offset?move(0):select(first);
      if(day)select(day);
      unplanned.empty();
      const later=(steward?unplanned:card).createEl('details');
      const title=later.createEl('summary');
      const pending=tasks(later,'');
      if(pending)title.textContent='未排期 · '+pending;
      else later.remove();

  }
  const draw=()=>{
    const lines=advice();
    if(lines!==shown){shown=lines;card?.remove();card=undefined;}
    const welcome=steward?board:messages?.querySelector<HTMLElement>('.claudian-welcome');
    if(card?.parentElement!==welcome||!tip){card?.remove();card=undefined;}
    if(!welcome||!tip||card)return;
    const generated=(parent:HTMLElement)=>{
      const cached=report();
      const source=cached?.lines===lines&&cached?(cached.ai?'上次 AI 生成 · '+cached.provider:'本地规则')+' · '+new Date(cached.at).toLocaleString():'AI 生成';
      parent.createEl('small',{text:source+' · 点击打开项目专聊'});
      const labels=new Set<string>();
      for(const {index,text} of lines??[]){
        const item=actions[index];
        const title=Array.from(item.title);
        const label='「'+title.slice(0,6).join('')+(title.length>6?'…':'')+'」'+text+'。';
        if(labels.has(label))continue;
        labels.add(label);
        line(parent,label,()=>{
          if(lines!==advice()||selected()?.messages!==messages||!parent.isConnected)return;
          const snapshot=actions,scope=selected()?.id;
          const current=snapshot[index];
          void open({...current,validate:async()=>{
            const check=await current.validate();
            return ()=>check()&&lines===((!scope&&patrol?.adviceFor(snapshot))||patrol?.reportFor(snapshot,scope)?.lines);
          }});
        });
        parent.lastElementChild?.setAttribute('title',item.project+' · '+item.title+' · '+item.reason);
      }
    };
    if(steward){
      card=board.createDiv({cls:'bore-brief'});
      board.prepend(card);
      if(!dataView){card.createDiv({text:tip});return;}
      const snapshot=dataView;
      if(receipt)progress.title=receipt;
      if(actions.length)card.createDiv({cls:'bore-block-label',text:'优先行动'});
      if(lines)generated(card.createDiv({cls:'claudian-local-tip'}));
      else actions.slice(0,2).forEach((item,i)=>{
        const link=card!.createEl('button',{cls:'bore-evidence',attr:{type:'button',title:'打开独立项目对话 · '+item.taskId}});
        link.createSpan({cls:'bore-number',text:'0'+(i+1)});
        const copy=link.createSpan();
        copy.createSpan({cls:'bore-task',text:item.title});
        const source=copy.createSpan({cls:'bore-caption'});
        source.createSpan({text:item.project+' · '});
        source.createSpan({cls:'bore-due',text:item.reason.replace(/(\d{4})-(\d{2})-(\d{2})/g,'$2/$3')});
        setIcon(link.createSpan(),'arrow-up-right');
        link.onclick=()=>openCurrent(item);
      });
      if(!lines)card.createEl('small',{text:'本地规则'});
      if(!actions.length)card.createDiv({text:snapshot.tip});
      if(snapshot.blocked||snapshot.overdue){
        const risk=card.createEl('details');
        risk.createEl('summary',{text:'需要留意　·　逾期 '+snapshot.overdue+' 项，阻塞 '+snapshot.blocked+' 项'});
        risk.createDiv({text:snapshot.blockedProjects?.join('、')||'请核对截止日期和剩余工作量。'});
      }
      card.createDiv({cls:'bore-block-label',text:'接下来可以'});
      const prompts=card.createDiv({cls:'claudian-local-tip'});
      line(prompts,'把今天的任务排成一个行动清单',()=>prefill('请根据今天的截止日期、依赖和优先级，帮我排一个可执行的行动清单，并说明取舍。'));
      line(prompts,'找出本周可能发生的时间冲突',()=>prefill('本周哪些任务可能发生时间冲突？请说明依据和可以调整的地方。'));

      return;
    }
    card=welcome.createDiv({cls:'claudian-local-tip'});
    if(lines){generated(card);return;}
    if(!actions.length){card.createEl('small',{text:tip});return;}
    const labels=new Set<string>();
    for(const item of actions){
      if(labels.size===2)break;
      const label=actionText(item);
      if(labels.has(label))continue;
      labels.add(label);
      line(card,label,()=>openCurrent(item));
      card.lastElementChild?.setAttribute('title','打开项目专聊并填入草稿 · '+item.project+' · '+item.title+' · '+item.reason);
    }
    line(card,'梳理本周的时间冲突',()=>prefill('请检查本周的任务排期，标出冲突并建议调整顺序。'));

    card.createEl('small',{text:'本地规则'});
  };
  function refresh(force=false){
    const tab=selected();
    const access=source.access();
    const next=JSON.stringify([!!tab,tab?.id,tab?.conversationId,tab?.steward,access]);
    if(next!==key||messages!==tab?.messages){
      if(steward&&!detail.hidden)scroll=detail.scrollTop;
      if(steward){stewardOffset=offset;stewardDate=day;stewardWeek=weekStart;}
      day=tab?.steward?stewardDate:'';
      weekStart=tab?.steward?stewardWeek:'';
      key=next;messages=tab?.messages;token++;busy=false;expires=0;
      history?.dispose();
      const entering=tab?.steward&&!steward;
      steward=!!tab?.steward;
      if(entering||!steward)panel.classList.toggle('bore-dashboard-open',steward);
      unplanned.empty();
      journal.open=false;
      if(steward)patrol?.reconcileOwner();
      history=steward&&tab?.conversationId&&!tab.id&&patrol?mountStewardHistory(events,patrol,open,source,tab.conversationId):undefined;
      panel.classList.toggle('bore-steward-active',steward);
      offset=steward?stewardOffset:0;
      heading.hidden=!steward;
      summary.setAttribute('aria-label',steward?'管理概览':'任务概览');
      inspect.setAttribute('aria-expanded','false');
      ledger.empty();
      dataView=undefined;tip='';actions=[];draw();detail.hidden=true;
      disclose(steward?expanded:ordinaryExpanded);
      label.textContent='正在核对任务';count.empty();percentLabel.empty();stats.empty();detail.empty();bar.hidden=true;
    }
    draw();
    const currentDay=new Date().toDateString();
    if(currentDay!==localDay){
      localDay=currentDay;offset=stewardOffset=0;day=weekStart=stewardWeek=stewardDate='';
      token++;busy=false;expires=0;
    }
    if(!tab||busy||(!force&&Date.now()<expires))return;
    const ticket=++token;
    const scope=tab.id?'项目':'全库';
    const fail=()=>{
      label.textContent=scope+' · 暂不可用';count.empty();percentLabel.empty();stats.empty();
      detail.textContent='请检查项目读取权限与当前范围。';
      bar.hidden=true;dataView=undefined;tip='请授权相应范围后查看本地建议。';actions=[];card?.remove();card=undefined;draw();
    };
    const midnight=new Date();
    midnight.setHours(24,0,0,0);
    expires=Math.min(Date.now()+60000,midnight.getTime());
    if(!access||!source.overview){fail();return;}
    busy=true;
    const valid=()=>{
      const active=selected();
      return ticket===token&&source.access()===access&&active?.messages===tab.messages&&active.id===tab.id
        &&active.conversationId===tab.conversationId&&active.steward===tab.steward;
    };
    void source.overview(tab.id,false,false,true,offset).then(data=>{
      if(!valid())return;
      label.textContent=scope+'进度';
      count.textContent=data.total?data.done+' / '+data.total:'暂无任务';
      bar.hidden=!data.total;
      const percent=data.total?Math.min(100,100*data.done/data.total):0;
      percentLabel.textContent=data.total?Math.round(percent)+'%':'';
      bar.setAttribute('aria-valuenow',String(Math.round(percent)));
      fill.style.setProperty('--bore-percent',percent+'%');
      // Keep focus and disclosure state across identical polls. Clicks resolve
      // the latest evidence so a refreshed validation lease is never discarded.
      const nextReceipt=steward?log?.()??'':'';
      const unchanged=receipt===nextReceipt && dataView && JSON.stringify(dataView)===JSON.stringify(data);
      dataView=data;
      actions=data.actions??[];
      receipt=nextReceipt;
      if(unchanged&&weekStart){draw();return;}
      stats.empty();
      const metric=(name:string,value:number,icon:string)=>{
        const cell=stats.createSpan({cls:value?'':'is-zero'});
        setIcon(cell.createSpan(),icon);
        cell.createSpan({text:name});
        cell.createEl('strong',{text:String(value)});
      };
      metric('待办',data.total-data.done,'square-check');
      metric('逾期',data.overdue,'circle-alert');
      metric('阻塞',data.blocked,'layers');
      if(steward&&!detail.hidden&&card)scroll=detail.scrollTop;
      detail.empty();
      if(steward){
        const at=patrol?.history().at(-1)?.at;
        const time=at?new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'暂无';
        progress.textContent='上次巡检 '+time;
        calendar(detail);
        tip=data.tip||'暂无安排';card?.remove();card=undefined;draw();
        detail.scrollTop=scroll;
        return;
      }
      calendar(detail);
      tip=data.tip;card?.remove();card=undefined;draw();
    }).catch(()=>{if(valid())fail();}).finally(()=>{if(ticket===token)busy=false;});
  }
  let frame=0;
  const observer=new MutationObserver(()=>{
    if(frame)return;
    frame=window.requestAnimationFrame(()=>{
      frame=0;
      refresh();

    });
  });
  observer.observe(panel,{childList:true,subtree:true});
  refresh();
  const unsubscribe=patrol?.subscribe(()=>{expires=0;refresh();draw();});
  const timer=window.setInterval(()=>refresh(),1000);
  return ()=>{
    panel.removeEventListener('bore-show-chat',showChat);
    panel.removeEventListener('bore-open-dashboard',showBoard);
    for(const name of inputEvents)panel.removeEventListener(name,composerEvent,true);
    panel.removeClass('bore-dashboard-open','bore-steward-active');
    unsubscribe?.();token++;brand.remove();history?.dispose();observer.disconnect();if(frame)window.cancelAnimationFrame(frame);window.clearInterval(timer);surface.remove();};
}
