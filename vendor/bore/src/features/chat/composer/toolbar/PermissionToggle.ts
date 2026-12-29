import { supportsBoreTools } from '@/core/execution/borePolicy';
import { setIcon } from 'obsidian';

import type { ProviderPermissionModeOption } from '@/core/providers/types';
import type { ToolbarCallbacks } from '@/features/chat/composer/toolbar/types';
import { t } from '@/i18n/i18n';
import { runToolbarAction, ToolbarMenu, type ToolbarMenuGroup } from '@/shared/toolbar/ToolbarMenu';

type PermissionCallbacks = Pick<ToolbarCallbacks, 'getSettings' | 'getUIConfig' | 'onPermissionModeChange'>;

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
    return settings.boreChatOnly || !supportsBoreTools(settings.boreProvider)?'bore-chat':'bore-tools';
  }

  #getOptions(): readonly ProviderPermissionModeOption[] {
    const id=this.callbacks.getSettings().boreProvider;
    if(id){
      const chat={value:'bore-chat',label:'仅对话',description:'不开放项目工具。仅影响本次会话后续发送，重载后恢复默认。'};
      if(!supportsBoreTools(id)) return [{...chat,description:'当前适配器或侧聊暂不开放受控项目工具。'}];
      return [{value:'bore-tools',label:'受控工具',description:'可按授权查询项目、预览变更并确认提交。原生子代理、终端和自动投递未隔离，暂不开放。'},chat];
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
    for (const choice of options) {
      this.menu.createItem(this.menu.menuEl, {
        role: 'menuitemradio',
        checked: choice.value === mode,
        label: choice.label,
        detail: choice.description,
        showCheck: true,
        onSelect: () => {
          if (choice.value === this.#mode()) return;
          runToolbarAction(async () => {
            await this.callbacks.onPermissionModeChange(choice.value);
            this.updateDisplay();
          }, t('chat.permissionMode.changeFailed'));
        },
      });
    }
    this.menu.restoreFocus();
  }
}
