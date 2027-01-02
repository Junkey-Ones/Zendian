import { supportsBoreTools } from '@/core/execution/borePolicy';
import { setIcon } from 'obsidian';

import type { ProviderPermissionModeOption } from '@/core/providers/types';
import type { ToolbarCallbacks } from '@/features/chat/composer/toolbar/types';
import { t } from '@/i18n/i18n';
import { runToolbarAction, ToolbarMenu, type ToolbarMenuGroup } from '@/shared/toolbar/ToolbarMenu';

type PermissionCallbacks = Pick<ToolbarCallbacks, 'executionMode' | 'getSettings' | 'getUIConfig' | 'onPermissionModeChange'>;

/** Choice among the provider's permission modes. */
export class PermissionToggle {
  private readonly menu: ToolbarMenu;
  private readonly iconEl: HTMLElement;
  private readonly labelEl: HTMLElement;
  private callbacks: PermissionCallbacks;
  private visible = true;

  constructor(parentEl: HTMLElement, callbacks: PermissionCallbacks, menuGroup?: ToolbarMenuGroup) {
    this.callbacks = callbacks;
    this.menu = new ToolbarMenu(parentEl, {
      anchorCls: 'claudian-permission-toggle',
      menuLabel: t('chat.permissionMode.label'),
      closeOnSelect: true,
      group: menuGroup,
      onOpen: () => this.updateDisplay(),
    });
    this.iconEl = this.menu.createChipPart('claudian-toolbar-chip-icon');
    this.labelEl = this.menu.createChipPart('claudian-toolbar-chip-primary claudian-permission-label');
    this.updateDisplay();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.updateDisplay();
  }

  #mode(){
    const settings=this.callbacks.getSettings();
    if(!settings.boreProvider) return settings.permissionMode;
    const state=this.callbacks.executionMode?.();
    if(settings.boreChatOnly||!supportsBoreTools(settings.boreProvider))return 'bore-chat';
    if(!state||state.locked)return 'bore-locked';
    return 'bore:'+state.mode;
  }

  #getOptions(): readonly ProviderPermissionModeOption[] {
    const id=this.callbacks.getSettings().boreProvider;
    if(id){
      const state=this.callbacks.executionMode?.();
      if(!supportsBoreTools(id))
        return [{value:'bore-chat',label:'仅对话',description:'当前范围、模型或侧聊不支持切换项目权限。'}];
      if(this.callbacks.getSettings().boreChatOnly)return [{value:'bore-chat',label:'仅对话',description:'已为本次会话禁用项目工具。'}];
      if(!state||state.locked)return [{value:'bore-locked',label:state?.mode==='readonly'?'只读':'未授权',description:'当前授权范围不可切换，请检查管家授权。'}];
      return [
        {value:'bore:readonly',label:'只读',description:'可查询已授权内容，不写入。'},
        {value:'bore:limited',label:'有限',description:'每轮最多建 6 项任务或短追加一次，其余需确认。'},
        {value:'bore:review',label:'审查',description:'每批写入前预览差异并确认。'},
        {value:'bore:unrestricted',label:'无限制',description:'已授权业务内直接执行，仍禁止终端操作。',bypassesApprovals:true},
      ];
    }
    return this.callbacks.getUIConfig().getPermissionModeOptions?.(this.callbacks.getSettings()) ?? [];
  }

  updateDisplay() {
    const options = this.#getOptions();
    const mode = this.#mode();
    // Settings arrive resolved against the provider's policy; never show a mode that would not run.
    const current = options.find(option => option.value === mode);
    if (!this.visible || !current) {
      this.menu.close(false);
      this.menu.anchorEl.addClass('claudian-hidden');
      return;
    }

    this.menu.anchorEl.removeClass('claudian-hidden');
    const bypasses = current.bypassesApprovals === true;
    this.labelEl.setText(current.label);
    this.iconEl.empty();
    this.iconEl.toggleClass('claudian-hidden', !bypasses);
    if (bypasses) setIcon(this.iconEl, 'shield-alert');
    this.menu.buttonEl.toggleClass('claudian-toolbar-chip--alert', bypasses);
    this.menu.buttonEl.setAttribute('aria-label', t('chat.permissionMode.current', { mode: current.label }));

    this.menu.menuEl.empty();
    const settings=this.callbacks.getSettings();
    const state=settings.boreProvider&&supportsBoreTools(settings.boreProvider)?this.callbacks.executionMode?.():undefined;
    const stillCurrent=()=>{
      const live=this.callbacks.getSettings();
      const now=this.callbacks.executionMode?.();
      return settings.boreProvider===live.boreProvider&&settings.boreChatOnly===live.boreChatOnly&&
        now?.steward===state?.steward&&!now?.locked&&now?.mode===state?.mode;
    };
    if(state&&!state.locked){
      const role=state.steward?'智能管家':'项目与普通会话';
      this.menu.menuEl.createDiv({cls:'bore-mode-scope',text:role+(state.legacy?' · 旧版默认':'')});
    }
    const choices=state&&!state.locked&&settings.boreChatOnly?[]:options;
    for (const choice of choices) {
      this.menu.createItem(this.menu.menuEl, {
        role: 'menuitemradio',
        checked: choice.value === mode,
        label: choice.label,
        detail: choice.description,
        showCheck: true,
        onSelect: () => {
          if(state&&!stillCurrent())return;
          if (choice.value === this.#mode()&&(!state?.legacy||choice.value==='bore-chat')) return;
          runToolbarAction(async () => {
            await this.callbacks.onPermissionModeChange(choice.value);
            this.updateDisplay();
          }, t('chat.permissionMode.changeFailed'));
        },
      });
    }
    if(state&&!state.locked){
      const off=!!settings.boreChatOnly;
      const toggle=this.menu.createItem(this.menu.menuEl,{
        role:'menuitemcheckbox',checked:off,showCheck:false,cls:'bore-chat-ceiling',
        label:'仅对话',detail:off?'关闭后恢复当前角色的工具权限。':'仅本次会话禁用项目工具，重载后恢复。',
        onSelect:()=>runToolbarAction(async()=>{
          if(!stillCurrent())return;
          await this.callbacks.onPermissionModeChange(off?'bore-tools':'bore-chat');
          this.updateDisplay();
        },t('chat.permissionMode.changeFailed')),
      });
      toggle.createSpan({cls:'bore-chat-switch',attr:{'aria-hidden':'true'}});
    }
    this.menu.restoreFocus();
  }
}
