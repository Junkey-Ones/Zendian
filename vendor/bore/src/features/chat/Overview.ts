import {mountStewardHistory} from './StewardHistory';
import type {StewardPatrol} from '@/app/projects/StewardPatrol';
import {setIcon} from 'obsidian';
import type { AgendaDay,ProjectGateway,TaskEvidence } from '@/app/projects/ProjectService';

export type OverviewSource=Pick<ProjectGateway,'access'|'overview'>;
type Selection={id?:string;messages:HTMLElement;steward:boolean;conversationId:string|null};
export type OpenEvidence=(item:TaskEvidence)=>Promise<void>;

export function projectPrompt(item:TaskEvidence){
  if(![item.projectId,item.taskId].every(id=>/^[\w.:-]{1,128}$/.test(id))||!Number.isSafeInteger(item.version))throw Error('引用无效');
  return '请核对项目 '+item.projectId+' 的任务 '+item.taskId+'（来源版本 '+item.version+'），根据项目记忆建议下一步。';
}

export function weekStrip(parent:HTMLElement,week:AgendaDay[]){
  const strip=parent.createDiv({cls:'claudian-week-strip'});
  week.forEach(({day,scheduled,deadlines},i)=>{
    const cell=strip.createDiv({attr:{title:day+' · '+deadlines+' 项截止'}});
    cell.createSpan({text:i?String(Number(day.slice(-2))):'今天'});
    cell.createEl('span',{text:String(scheduled)});
    if(deadlines)cell.addClass('has-deadline');
  });
}

export function mountOverview(panel:HTMLElement, source:OverviewSource, open:OpenEvidence, selected:()=>Selection|undefined,review:(target?:HTMLElement)=>void,log:(()=>string)|undefined,prefill:(text:string)=>void,patrol?:StewardPatrol,openAdvice?:()=>void){
  let history:ReturnType<typeof mountStewardHistory>|undefined;
  const root=panel.createDiv({cls:'claudian-overview'});
  const summary=root.createEl('button',{attr:{type:'button','aria-expanded':'false'}});
  setIcon(summary.createSpan(),'panel-left');
  const label=summary.createSpan();
  const count=summary.createSpan({cls:'bore-total'});
  setIcon(summary.createSpan(),'chevron-down');
  const bar=root.createDiv({cls:'bore-meter',attr:{role:'progressbar','aria-label':'任务完成度','aria-valuemin':'0','aria-valuemax':'100'}});
  const fill=bar.createSpan();
  const row=root.createDiv({cls:'claudian-agenda-line'});
  const stats=row.createSpan();
  const today=row.createEl('button',{text:'今日安排',attr:{type:'button','aria-expanded':'false'}});
  setIcon(today.createSpan(),'chevron-down');
  const heading=root.createDiv({cls:'bore-steward-heading'});
  heading.createSpan({text:'智能管家'});
  heading.createSpan({text:'全库管理'});
  const inspect=heading.createEl('button',{text:'巡检记录',attr:{type:'button','aria-expanded':'false'}});
  const ledger=root.createDiv({cls:'bore-ledger'});
  inspect.onclick=()=>{
    inspect.setAttribute('aria-expanded',String(!ledger.hasChildNodes()));
    if(ledger.hasChildNodes()){ledger.empty();return;}
    review(ledger);
  };
  const detail=root.createDiv({cls:'claudian-agenda-detail'});
  detail.hidden=true;
  const toggle=()=>{
    detail.hidden=!detail.hidden;
    for(const b of [summary,today])b.setAttribute('aria-expanded',String(!detail.hidden));
    if(!detail.hidden) refresh(true);
  };
  summary.onclick=today.onclick=toggle;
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
  const advice=()=>!selected()?.id?patrol?.adviceFor(actions):undefined;
  let shown:ReturnType<typeof advice>;
  const draw=()=>{
    const lines=advice();
    if(lines!==shown){shown=lines;card?.remove();card=undefined;}
    const welcome=messages?.querySelector<HTMLElement>('.claudian-welcome');
    if(card?.parentElement!==welcome||!tip){card?.remove();card=undefined;}
    if(!welcome||!tip||card)return;
    const generated=(parent:HTMLElement)=>{
      parent.createEl('small',{text:'AI 生成 · 标题本机匹配 · 点击打开项目专聊'});
      for(const {index,text} of lines??[]){
        const item=actions[index];
        const title=Array.from(item.title);
        line(parent,'「'+title.slice(0,6).join('')+(title.length>6?'…':'')+'」'+text+'。',()=>{
          if(lines!==advice()||selected()?.messages!==messages||!parent.isConnected)return;
          const snapshot=actions;
          const current=snapshot[index];
          void open({...current,validate:async()=>{
            const check=await current.validate();
            return ()=>lines===patrol?.adviceFor(snapshot)&&check();
          }});
        });
        parent.lastElementChild?.setAttribute('title',item.project+' · '+item.title+' · '+item.reason);
      }
    };
    const offer=(parent:HTMLElement)=>{
      if(!openAdvice||lines||selected()?.id||actions.length<2)return;
      const button=parent.createEl('button',{text:'生成 AI 建议',attr:{type:'button',title:'先预览请求，确认后仅生成一次'}});
      button.onclick=()=>{if(button.isConnected&&selected()?.messages===messages&&!selected()?.id&&!advice())openAdvice();};
    };
    if(steward){
      card=welcome.createDiv({cls:'bore-brief'});
      const now=new Date();
      card.createDiv({cls:'bore-caption',text:(now.getMonth()+1)+'月'+now.getDate()+'日　·　周'+'日一二三四五六'[now.getDay()]});
      card.createDiv({cls:'bore-brief-title',text:now.getHours()>=18?'今晚的工作安排':'今天的工作安排'});
      if(!dataView){card.createDiv({text:tip});return;}
      const snapshot=dataView;
      card.createDiv({cls:'bore-caption',text:receipt||'尚未巡检'});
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
      offer(card);
      if(!actions.length)card.createDiv({text:snapshot.tip});
      card.createDiv({cls:'bore-block-label',text:'未来七天'});
      weekStrip(card,snapshot.week??[]);
      if(snapshot.blocked||snapshot.overdue){
        const risk=card.createEl('details');
        risk.createEl('summary',{text:'需要留意　·　逾期 '+snapshot.overdue+' 项，阻塞 '+snapshot.blocked+' 项'});
        risk.createDiv({text:snapshot.blockedProjects?.join('、')||'请核对截止日期和剩余工作量。'});
      }
      card.createDiv({cls:'bore-block-label',text:'接下来可以'});
      const prompts=card.createDiv({cls:'claudian-local-tip'});
      line(prompts,'把今天的任务排成一个行动清单',()=>prefill('请根据今天的截止日期、依赖和优先级，帮我排一个可执行的行动清单，并说明取舍。'));
      line(prompts,'找出本周可能发生的时间冲突',()=>prefill('本周哪些任务可能发生时间冲突？请说明依据和可以调整的地方。'));
      card.createDiv({cls:'bore-caption',text:'本机日程 · 点击建议填入草稿'});
      return;
    }
    card=welcome.createDiv({cls:'claudian-local-tip'});
    if(lines){generated(card);return;}
    if(!actions.length){card.createEl('small',{text:tip});return;}
    for(const item of actions.slice(0,2)){
      line(card,actionText(item),()=>openCurrent(item));
      card.lastElementChild?.setAttribute('title','打开项目专聊并填入草稿 · '+item.project+' · '+item.title+' · '+item.reason);
    }
    line(card,'看看未来一周的任务安排',()=>{
      if(detail.hidden)toggle();
      today.focus();
      detail.scrollTop=detail.scrollHeight;
    });
    offer(card);
    card.createEl('small',{text:'本机日程 · 点击任务打开项目专聊'});
  };
  function refresh(force=false){
    const tab=selected();
    const access=source.access();
    const next=JSON.stringify([!!tab,tab?.id,tab?.conversationId,tab?.steward,access]);
    if(next!==key||messages!==tab?.messages){
      key=next;messages=tab?.messages;token++;busy=false;expires=0;
      history?.dispose();
      steward=!!tab?.steward;
      if(steward)patrol?.reconcileOwner();
      history=steward&&tab?.conversationId&&!tab.id&&patrol?mountStewardHistory(tab.messages,patrol,open,source,tab.conversationId):undefined;
      panel.classList.toggle('bore-steward-active',steward);
      heading.hidden=!steward;
      inspect.setAttribute('aria-expanded','false');
      ledger.empty();
      dataView=undefined;tip='';actions=[];draw();detail.hidden=true;
      for(const b of [summary,today])b.setAttribute('aria-expanded','false');
      label.textContent='正在核对任务';count.empty();stats.empty();detail.empty();bar.hidden=true;
    }
    draw();
    if(!tab||busy||(!force&&Date.now()<expires))return;
    const ticket=++token;
    const scope=tab.id?'项目':'全库';
    const fail=()=>{
      label.textContent=scope+' · 暂不可用';count.empty();stats.empty();
      detail.textContent='请检查项目读取权限与当前范围。';
      bar.hidden=true;dataView=undefined;tip='请授权相应范围后查看本地建议。';actions=[];card?.remove();card=undefined;draw();
    };
    expires=Date.now()+60000;
    if(!access||!source.overview){fail();return;}
    busy=true;
    const valid=()=>{
      const active=selected();
      return ticket===token&&source.access()===access&&active?.messages===tab.messages&&active.id===tab.id
        &&active.conversationId===tab.conversationId&&active.steward===tab.steward;
    };
    void source.overview(tab.id).then(data=>{
      if(!valid())return;
      label.textContent=scope+'进度';
      count.textContent=data.total?data.done+' / '+data.total:'暂无任务';
      bar.hidden=!data.total;
      const percent=data.total?Math.min(100,100*data.done/data.total):0;
      bar.setAttribute('aria-valuenow',String(Math.round(percent)));
      fill.style.setProperty('--bore-percent',percent+'%');
      // Keep focus and disclosure state across identical polls. Clicks resolve
      // the latest evidence so a refreshed validation lease is never discarded.
      const nextReceipt=steward?log?.()??'':'';
      const unchanged=receipt===nextReceipt && dataView && JSON.stringify(dataView)===JSON.stringify(data);
      dataView=data;
      actions=data.actions??[];
      receipt=nextReceipt;
      if(unchanged)return;
      stats.empty();
      stats.createSpan({text:'待办 '+(data.total-data.done)});
      stats.createSpan({text:'逾期 '+data.overdue,cls:data.overdue?'bore-late':''});
      stats.createSpan({text:'阻塞 '+data.blocked});
      detail.empty();
      detail.createEl('small',{text:'优先行动'});
      for(const item of actions.slice(0,2)){
        const evidence=detail.createEl('button',{cls:'bore-schedule',attr:{
          type:'button',title:'打开项目专聊 · '+item.project+' · '+item.title+' · '+item.reason
        }});
        evidence.createSpan({text:item.title});
        evidence.createSpan({text:item.reason.replace(/(\d{4})-(\d{2})-(\d{2})/g,'$2/$3')});
        evidence.onclick=()=>openCurrent(item);
      }
      if(!actions.length)detail.createDiv({text:data.tip});
      detail.createEl('small',{text:'未来七天 · 已排任务'});
      weekStrip(detail,data.week??[]);
      tip=data.tip;card?.remove();card=undefined;draw();
    }).catch(()=>{if(valid())fail();}).finally(()=>{if(ticket===token)busy=false;});
  }
  let frame=0, restoreHistory=false;
  const observer=new MutationObserver(records=>{
    restoreHistory ||= records.some(record=>record.target===messages&&record.removedNodes.length>0);
    if(frame)return;
    frame=window.requestAnimationFrame(()=>{
      frame=0;
      refresh();
      if(restoreHistory)history?.refresh();
      restoreHistory=false;
    });
  });
  observer.observe(panel,{childList:true,subtree:true});
  refresh();
  const unsubscribe=patrol?.subscribe(()=>draw());
  const timer=window.setInterval(()=>refresh(),1000);
  return ()=>{unsubscribe?.();token++;history?.dispose();observer.disconnect();if(frame)window.cancelAnimationFrame(frame);window.clearInterval(timer);card?.remove();root.remove();};
}
