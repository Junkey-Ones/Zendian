import { Notice, Setting } from 'obsidian';

import type { ProfileMove } from '@/core/types/Profile';
import { SettingsPostCommitError } from '@/core/types/settings';
import type { SettingsFeatureHost } from '@/features/settings/ClaudianSettings';
import { t } from '@/i18n/i18n';
import { LiveListSorter } from '@/shared/components/LiveListSorter';
import { createProviderIconSvg } from '@/shared/icons';
import { confirmDelete } from '@/shared/modals/ConfirmModal';
import { ProfileEditor } from '@/shared/profiles/ProfileEditor';
import { describeProfile, profileModels } from '@/shared/profiles/profileOptions';
import { isRTL } from '@/utils/textDirection';

import { settingsMenu } from '@/shared/settings/SettingsMenu';

export interface ProfilesSettings {
  render(): void;
  dispose(): void;
}

export function createProfilesSettings(container: HTMLElement, host: SettingsFeatureHost): ProfilesSettings {
  const move = async (id: string, to: ProfileMove): Promise<void> => {
    try {
      await host.profiles.move(id, to);
    } catch (error) {
      new Notice(t(error instanceof SettingsPostCommitError ? 'settings.refreshFailed' : 'settings.profiles.failure'));
    }
    render();
  };
  const sorter = new LiveListSorter({
    axis: 'y',
    ignoreSelector: '.setting-item-control',
    onDrop: (id, targetId, placement) => move(id, { targetId, placement }),
  });

  const afterSave = ({id}: {id: string}) => {
    render();
    const row = Array.from(container.querySelectorAll<HTMLElement>('[data-profile-id]')).find(el => el.dataset.profileId === id);
    row?.querySelector<HTMLElement>('button.mod-quiet')?.focus({preventScroll:true});
  };

  const render = (): void => {
    if (sorter.deferRender(render)) return;
    // A card moved with the keyboard keeps focus on the button it was moved from.
    const active = container.ownerDocument.activeElement;
    const label = active && container.contains(active) ? active.getAttribute('aria-label') : null;
    // Synced profiles can share a name, and so their buttons' labels.
    const profileId = active?.closest('[data-profile-id]')?.getAttribute('data-profile-id');
    sorter.beginRender();
    container.empty();
    const card = container.createDiv({ cls: 'zendian-section-card zd-settings-card zd-profile-list' });
    const header = new Setting(card).setName(t('settings.tabs.profiles')).setDesc(t('settings.profiles.help'));
    header.addButton(button => button.setButtonText(t('settings.profiles.add')).setCta()
      .onClick(() => new ProfileEditor(host, undefined, afterSave).open(button.buttonEl)));
    const list = card.createDiv({ cls: 'zendian-section-content zd-settings-card-body' });
    const models = profileModels(host.settings);
    for (const profile of host.profiles.list()) {
      const { name, description } = profile;
      const item = list.createDiv({
        cls: 'setting-item',
        attr: { 'data-profile-id': profile.id, role: 'group', 'aria-label': name, 'aria-description': t('settings.profiles.reorder', { name }) },
      });
      // Pressing anywhere on the card outside its actions drags it; arrow keys on its buttons move it.
      sorter.attach([item], { id: profile.id });
      item.addEventListener('keydown', (event) => {
        const earlier = isRTL(list) ? 'ArrowRight' : 'ArrowLeft';
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const back = event.key === 'ArrowUp' || event.key === earlier;
        void move(profile.id, { offset: back ? -1 : 1 });
      });
      const { icon, model, choices, detail } = describeProfile(host.settings, profile, models);
      const top = item.createDiv({ cls: 'zd-profile-provider' });
      if (icon) createProviderIconSvg(icon, { width: 20, height: 20, parent: top, className: 'claudian-profile-icon', dataProvider: profile.providerId });
      const actions = item.createDiv({ cls: 'setting-item-control' });
      // The name is the keyboard and accessible control for opening the card; its click bubbles to the card's.
      const info = item.createDiv({ cls: 'setting-item-info' });
      item.appendChild(actions);
      const edit = info.createEl('button', {
        cls: 'mod-quiet', attr: { type: 'button', 'aria-label': t('settings.profiles.edit', { name }) },
      });
      edit.createSpan({ cls: 'setting-item-name', text: name, attr: { title: name } });
      item.addEventListener('click', (event) => {
        if (!actions.contains(event.target as Node)) new ProfileEditor(host, profile, afterSave, profile).open(edit);
      });
      if (description) info.createDiv({ cls: 'setting-item-description', text: description, attr: { title: description } });
      const setup = info.createDiv({ cls: 'setting-item-description', attr: { title: detail } });
      setup.createDiv({ text: model });
      setup.createDiv({ text: choices });
      const more = actions.createEl('button', {
        text: '更多', cls: 'dropdown', attr: { 'aria-label': name + ' · 更多操作' },
      });
      settingsMenu(more, menu => {
        menu.addItem(entry => entry.setIcon('copy').setTitle(t('settings.profiles.duplicate', { name })).onClick(() => {
          if (item.isConnected) new ProfileEditor(host, { ...profile, id: undefined, name: '' }, afterSave, profile).open(more);
        }));
        menu.addItem(entry => entry.setIcon('trash-2').setWarning(true)
          .setTitle(t('settings.profiles.delete', { name })).onClick(async () => {
            if (!item.isConnected || !await confirmDelete(host.app, t('settings.profiles.confirm', { name }))) return;
            if (!item.isConnected) return;
            try {
              await host.profiles.remove(profile.id);
            } catch {
              new Notice(t('settings.profiles.failure'));
              return;
            }
            if (item.isConnected) render();
          }));
      });
    }
    if (!label || !profileId) return;
    [...container.querySelectorAll<HTMLElement>('[data-profile-id] button')].find(button => (
      button.getAttribute('aria-label') === label
      && button.closest('[data-profile-id]')?.getAttribute('data-profile-id') === profileId
    ))?.focus();
  };

  return { render, dispose: () => sorter.dispose() };
}
