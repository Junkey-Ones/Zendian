import {patrolOptions,patrolMessage} from '@/providers/claude/runtime/PatrolMessages';
import {Notice} from 'obsidian';
import type { StewardPatrol,PatrolGateway } from '@/app/projects/StewardPatrol';
import { AccessibleSetting } from '@/shared/settings/AccessibleSetting';

/** Local controls share the existing device scheduler and its authorization checks. */
export function renderStewardSettings(container:HTMLElement, patrol?:StewardPatrol, gateway?:PatrolGateway,read?:()=>Record<string,unknown>,once=false){
  container.empty();
  const access=gateway?.permit();
  const section=(name:string,reset?:()=>void)=>{
    const card=container.createDiv({cls:'zendian-section-card zd-settings-card'});
    const header=card.createDiv({cls:'zendian-section-heading zd-settings-card-head'});
    header.createDiv().createEl('h3',{text:name});
    if(reset)header.createEl('button',{cls:'zendian-card-reset',text:'恢复本组',attr:{type:'button'}}).onclick=reset;
    return card.createDiv({cls:'zendian-section-content zd-settings-card-body'});
  };
  const row=(parent:HTMLElement,name:string,desc:string,value?:string)=>{
    const setting=new AccessibleSetting(parent).setName(name).setDesc(desc);
    if(value)setting.controlEl.createSpan({text:value});
    return setting;
  };
  if(!once){
    const permissions=section('管家授权');
    row(permissions,'访问范围','沿用 ZENdian 项目授权，管家不会扩大读取范围。',!access?'未获全库授权':access.canReview?'全库 · 项目与笔记':'全库 · 仅项目');
    row(permissions,'管理确认','专业会话的项目变更需先预览并确认。','管家只读');
    row(permissions,'使用模型','专业会话单独选择提供商。后台分析需单独授权。',patrol?.adviceStatus??patrol?.selectedAnalysis??'本地规则');
  }
  if(!patrol)return;
  const update=(change:()=>void)=>{
    try{
      if(!gateway?.permit()||access?.grant!==gateway.permit()?.grant)throw Error();
      change();
    }catch{new Notice('设置未生效，请核对授权或本机存储');}
    renderStewardSettings(container,patrol,gateway,read,once);
  };
  const operations=section(once?'单次 AI 短建议':'自动运营',!once&&access?()=>update(()=>patrol.resetSchedule()):undefined);
  if(!once){
    const toggle=row(operations,'定时巡检',!access?'需要全库项目访问授权。':patrol.nextAt?'下次巡检 · '+new Date(patrol.nextAt).toLocaleString():'仅在本机打开仓库时运行。');
    toggle.addToggle(control=>control.setValue(patrol.enabled).setDisabled(!access).onChange(value=>update(()=>patrol.setEnabled(value))));
    const interval=row(operations,'巡检周期','按本机时间检查有意义的项目变化。');
    interval.addDropdown(control=>{
      for(const hours of [1,6,24])control.addOption(String(hours),'每 '+hours+' 小时');
      control.setValue(String(patrol.period)).setDisabled(!access).onChange(v=>update(()=>patrol.setPeriod(Number(v) as 1|6|24)));
    });
    for(const [setting,reset] of [[toggle,()=>patrol.setEnabled(false)],[interval,()=>patrol.setPeriod(1)]] as const){
      if(access)setting.addExtraButton(b=>{
        b.setIcon('rotate-ccw').setTooltip('恢复默认').onClick(()=>update(reset));
        b.extraSettingsEl.addClass('zd-settings-row-reset');
      });
    }
  }
  const options=access?.canReview&&read?patrolOptions(read):[];
  const active=patrol.adviceStatus??patrol.selectedAnalysis;
  row(operations,'今日模型额度','排序与短建议共享，每次预留 256 token，合计估算 512。','可用 '+patrol.remaining+' 次');
  const ai=row(operations,'模型分析',active??(options.length?once?'仅手动生成。选择模型以核对请求，确认前不会发送。':
    '手动和定时巡检共享本次加载的授权。仅变化时发送，重载后关闭。':
    '不支持后台分析。需全库项目与笔记授权，请在提供商 → Claude Code → 自定义变量整组配置 ANTHROPIC_BASE_URL（公网 HTTPS 根地址、/anthropic、/v1 或 /anthropic/v1）、ANTHROPIC_API_KEY 或 ANTHROPIC_AUTH_TOKEN 和可见档位映射（如 ANTHROPIC_DEFAULT_SONNET_MODEL）。不读取系统或用户文件，不支持共享连接、订阅、代理、私网或 WSL。'));
  if(once&&patrol.selectedAnalysis){
    operations.createEl('p',{text:'已启用后台计数排序。如需单次建议，请先在管家设置中撤销排序授权。'});
    return;
  }
  if(active){
    ai.controlEl.createEl('button',{text:'撤销授权 / 取消'}).onclick=()=>{
      patrol.selectAnalysis();
      renderStewardSettings(container,patrol,gateway,read,once);
    };
  }else if(options.length){
    const mode=ai.controlEl.createEl('select',{cls:'dropdown',attr:{'aria-label':'分析方式'}});
    if(!once)mode.add(new Option('后台计数排序','rank'));
    mode.add(new Option('单次 AI 短建议','advice'));
    mode.hidden=once;
    const select=ai.controlEl.createEl('select',{cls:'dropdown',attr:{'aria-label':'后台提供商及模型'}});
    select.add(new Option('选择提供商及模型',''));
    options.forEach(option=>select.add(new Option(option.provider,option.provider)));
    const preview=operations.createDiv();
    let ticket=0;
    mode.onchange=select.onchange=async()=>{
      const id=++ticket;
      preview.empty();
      const selected=options.find(o=>o.provider===select.value);
      if(!selected)return;
      try{
        const advice=once||mode.value==='advice'?await patrol.previewAdvice(selected):undefined;
        const delta=advice?undefined:await patrol.preview();
        if(id!==ticket||!selected.valid?.()||gateway?.permit()?.grant!==access?.grant)return;
        if(advice){
          preview.createEl('p',{text:'POST '+selected.endpoint+' · '+selected.provider+' · 仅本次发送以下匿名任务状态生成短建议。标题本机映射，今日有效，重载或来源变化失效。按提供商费率计费，输出最多 96 token，失败当日停止，取消仍可能计费。'});
          preview.createEl('pre',{text:JSON.stringify(advice.body,null,2)});
        }else if(delta){
        preview.createEl('p',{text:'POST '+selected.endpoint+' · '+selected.provider+' · AI 只排序，本机根据任务证据生成建议。发送固定提示、模型 ID 和 当前待办、逾期、风险差值预览。首次以零为基线，以后按巡检时差值更新，全零不发送。'});
        preview.createEl('pre',{text:JSON.stringify(patrolMessage(selected.model,delta),null,2)});
        preview.createEl('p',{text:'每天本机最多 2 次，每次预留 256 token，512 为估算，输出上限 48。实际用量见管家回执。失败当日停用，取消不保证服务端停止计费。'});
        }
        let confirmed=!selected.thirdParty;
        const consent=preview.createEl('button',{text:advice?'同意发送以上匿名状态并付费生成一次':'同意消耗 API 额度并启用'});
        consent.disabled=!confirmed||!!advice&&!patrol.remaining;
        if(selected.thirdParty){
          const label=document.createElement('label');
          const box=document.createElement('input');
          box.type='checkbox';
          box.onchange=()=>{confirmed=box.checked;consent.disabled=!confirmed||!!advice&&!patrol.remaining;};
          label.append(box,'我确认此第三方地址支持 Anthropic Messages，以上认证凭据属于该服务，按其费率计费。');
          consent.before(label);
        }
        consent.onclick=()=>update(()=>{
          if((once&&!container.isConnected)||!confirmed||select.value!==selected.provider||!container.contains(consent))throw Error();
          if(id!==ticket||!selected.valid?.()||!gateway?.permit()?.canReview)throw Error();
          if(!advice){patrol.selectAnalysis(selected);return;}
          void advice.generate().then(usage=>new Notice(usage??'巡检忙，请稍后核对额度'),
            ()=>new Notice('未生成建议，请检查授权、任务变化和剩余额度')).finally(()=>{
              if(container.isConnected)renderStewardSettings(container,patrol,gateway,read,once);
            });
        });
      }catch{preview.createEl('p',{text:'无法预览，保持关闭。短建议至少需要两项可核验的任务。'});}
    };
  }
  if(once)return;
  row(operations,'缓存与去重','按来源版本和内容变化合并重复建议。','已启用');
  const history=section('执行记录');
  const labels={changed:'内容有变化',unchanged:'无变化',failed:'检查失败',missed:'错过执行窗口',denied:'未授权',stale:'来源已变化'};
  if (access?.canReview && patrol.currentFocus()) {
    const feedback = row(history, '建议反馈', '打开后核对当前建议，仅在本机记录处理结果。');
    feedback.addButton(button => button.setButtonText('查看建议').onClick(async () => {
      button.setDisabled(true);
      try {
        const item = await patrol.suggestion();
        if (!item?.valid() || !item.caption || !feedback.settingEl.isConnected) throw Error();
        feedback.setDesc(item.caption);
        feedback.controlEl.empty();
        let pending = false;
        for (const [action, label] of [['read', '已读'], ['later', '一小时后提醒'], ['ignore', '忽略']] as const) {
          feedback.addButton(control => control.setButtonText(label).onClick(async () => {
            if (pending || !feedback.settingEl.isConnected) return;
            pending = true;
            try {
              await item.feedback(action);
              if (feedback.settingEl.isConnected) renderStewardSettings(container, patrol, gateway, read);
            } catch {
              feedback.setDesc('建议已失效，请重新打开管家设置。');
              feedback.controlEl.empty();
            }
          }));
        }
      } catch {
        feedback.setDesc('当前建议不可用，请核对来源和授权。');
      }
    }));
  }
  const entries=access?patrol.history().slice(-5).reverse():[];
  if(!entries.length)history.createEl('p',{text:access?'暂无本机巡检记录。':'授权后查看本机巡检记录。'});
  for(const entry of entries)row(history,new Date(entry.at).toLocaleString(),labels[entry.status],'模型请求 '+entry.providerCalls);
}
