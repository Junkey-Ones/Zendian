import type { StewardPatrol } from '@/app/projects/StewardPatrol';
import type { OpenEvidence,OverviewSource } from './Overview';

const labels={changed:'日程有变化',cancelled:'已取消',failed:'检查失败',denied:'未授权',stale:'来源变化',missed:'错过执行窗口',unchanged:'无变化'};
const reasons={stale:'来源已变化',off:'后台分析关闭',cached:'无新增价值',budget:'今日预算已用完',backoff:'暂停重试',failed:'分析失败',advised:'巡检短建议',ranked:'模型排序',cancelled:'分析已取消'};

// Project the local journal into the dashboard. Never serialize these rows
// as assistant turns (which would include them in provider history and exports).
export function mountStewardHistory(messages:HTMLElement,patrol:StewardPatrol,open:OpenEvidence,source?:OverviewSource,botId?:string){
  const nodes=new Map<string,HTMLDetailsElement>();
  let disposed=false;
  const refresh=()=>{
    if(disposed)return;
    const events=patrol.messages(botId);
    const ids=new Set(events.map(row=>row.id));
    for(const [id,node] of nodes)if(!ids.has(id)){node.remove();nodes.delete(id);}
    for(const row of events){
      const existing=nodes.get(row.id);
      const key=JSON.stringify(row);
      if(existing?.parentElement===messages&&existing.dataset.state===key)continue;
      existing?.remove();
      const node=document.createElement('details');
      nodes.set(row.id,node);
      node.className='claudian-message bore-patrol-event';

      node.dataset.patrolId=row.id;
      node.dataset.state=key;
      const summary=document.createElement('summary');
      const action=row.action==='ignore'?'已忽略':row.action==='later'?'稍后提醒':row.action==='read'?'已读':'未读';
      const date=new Date(row.at);
      const time=date.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
      summary.textContent=[time,row.plannedAt===undefined?'手动巡检':'定时巡检',labels[row.status],
        row.current?action:''].filter(Boolean).join(' · ');
      summary.title=date.toLocaleString();
      node.classList.toggle('bore-unread',row.current&&!row.action);
      const body=document.createElement('div');
      node.append(summary,body);
      const before=Array.from(messages.children).find(el=>Number(el.getAttribute('data-turn-at'))>row.at);
      messages.insertBefore(node,before??null);
      let ticket=0;
      node.ontoggle=async()=>{
        const request=++ticket;
        body.replaceChildren();
        if(!node.open||disposed||nodes.get(row.id)!==node||node.parentElement!==messages)return;
        const live=()=>!disposed&&node.open&&request===ticket&&nodes.get(row.id)===node&&node.parentElement===messages;
        const note=(text:string)=>{const p=document.createElement('p');p.textContent=text;body.append(p);};
        note([row.reason?reasons[row.reason]:'本机',row.calls+' 次模型请求',row.usage].filter(Boolean).join(' · '));
        note(row.id+(row.plannedAt!==undefined?' · 计划 '+new Date(row.plannedAt).toLocaleString():''));
        if(row.status!=='changed')return;
        if(!row.current){note('历史快照已封存，请重新巡检。');return;}
        if(row.action==='ignore'||row.action==='later')return;
        try{
          const snapshot=await patrol.evidence(row.id);
          if(!live())return;
          if(!snapshot?.valid())throw Error();
          const {item,counts,ranking,revision,version}=snapshot;
          if(counts)note('待办 '+counts.pending+' · 逾期 '+counts.overdue+' · 风险 '+counts.riskCount);
          if(ranking&&counts){
            const dates=counts.overdue?'先核对 '+counts.overdue+' 项逾期任务，确认新交期':'暂无逾期，从 '+counts.pending+' 项待办中核对最近交期';
            const risks=counts.riskCount?'复核 '+counts.riskCount+' 项风险，确认是否需要协调':'从 '+counts.pending+' 项待办中检查前置条件';
            note('AI 排序 · 本机按任务统计生成建议 · '+(ranking==='deadline'?dates+' → '+risks:risks+' → '+dates));
          }
          const button=(name:string,run:()=>Promise<void>)=>{
            const b=document.createElement('button');
            b.type='button';b.textContent=name;body.append(b);
            b.onclick=async()=>{
              if(!live()||b.disabled)return;
              b.disabled=true;
              try{await run();}
              catch{if(live())body.textContent='来源或授权已变化，请重新巡检。';}
              finally{b.disabled=false;}
            };
          };
          if(row.action!=='read')button('已读',()=>snapshot.feedback('read'));
          button('一小时后提醒',()=>snapshot.feedback('later'));
          button('忽略',()=>snapshot.feedback('ignore'));
          if(item){
            const {focus}=item;
            note('本地规则 · '+(focus.milestone?'核对里程碑 '+focus.date:focus.coordinate?'先确认前置任务，再协调排期':'先核对截止时间，再安排今天的工作'));
            note([item.caption,'项目 '+focus.projectId,(focus.milestone?'节点 ':'任务 ')+focus.taskId,'来源 '+revision.slice(0,12)].filter(Boolean).join(' · '));
            if(!focus.milestone&&version!==undefined)button('打开项目专聊',()=>open({
              projectId:focus.projectId,taskId:focus.taskId,version,project:'',title:'',reason:'',conflict:focus.coordinate,
              validate:async()=>{
                const fresh=await patrol.evidence(row.id);
                if(!live()||!fresh?.item||fresh.revision!==revision||fresh.version!==version)throw Error();
                return fresh.valid;
              }
            }));
            else if(item.navigate)button('进入项目',item.navigate);
          }
          // Use the same gateway and evidence checks as the native welcome suggestions.
          const overview=await source?.overview?.().catch(()=>undefined);
          if(!live())return;
          if(!snapshot.valid() || (overview && !(await patrol.evidence(row.id))?.valid())){
            body.replaceChildren();return;
          }
          if(!live())return;
          const shared=overview?.actions&&patrol.reportFor(overview.actions);
          if(shared?.ai&&shared.revision===revision&&overview?.actions){
            note('AI 建议 · '+shared.provider+' · '+new Date(shared.at).toLocaleString());
            for(const {index,text} of shared.lines){
              const task=overview.actions[index];
              note(task.title+' · '+text+'。'+task.reason+' · '+task.projectId+' / '+task.taskId+' · 来源 '+task.version);
              button('专聊 · '+task.project,()=>open({...task,validate:async()=>{
                const check=await task.validate();
                return ()=>snapshot.valid()&&check()&&shared.lines===patrol.reportFor(overview.actions!)?.lines;
              }}));
            }
            return;
          }
          const extra=overview?.actions?.filter(a=>a.version!==undefined&&
            (a.projectId!==item?.focus.projectId||a.taskId!==item.focus.taskId)).slice(0,2)??[];
          if(!item&&!extra.length)note('暂无可操作建议');
          for(const action of extra){
            note('本地日程 · '+action.title+' · '+action.reason+' · '+action.projectId+' / '+action.taskId+' · 来源 '+action.version);
            button('专聊 · '+action.project,()=>open({...action,validate:async()=>{
              const check=await action.validate();
              if(!live()||!(await patrol.evidence(row.id))?.valid())throw Error();
              return ()=>snapshot.valid()&&check();
            }}));
          }
        }catch{if(live())body.textContent='证据不可用，请核对授权并重新巡检。';}
      };
    }
  };
  const unsubscribe=patrol.subscribe(refresh);
  refresh();
  return {refresh,dispose(){disposed=true;unsubscribe();for(const node of nodes.values())node.remove();nodes.clear();}};
}
