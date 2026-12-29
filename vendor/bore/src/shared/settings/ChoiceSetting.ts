import { settingsMenu } from './SettingsMenu';
import type { CommittedControl, SettingsControls } from '@/core/providers/types';
import { t } from '@/i18n/i18n';
import type { AccessibleSetting } from '@/shared/settings/AccessibleSetting';

let nextNameId = 0;

/**
 * Shows a setting's few values side by side instead of in a menu. These are buttons rather than radios: arrow keys
 * would commit every value they pass, and some values act at once, such as archiving sessions.
 */
export function addCommittedChoices<T extends string | boolean>(
  controls: SettingsControls,
  setting: AccessibleSetting,
  options: ReadonlyArray<readonly [value: T, label: string]>,
  getValue: () => T,
  save: (value: T) => Promise<void>,
  onChanged?: () => void,
  presentation: 'buttons' | 'select' | 'menu' = 'buttons',
): CommittedControl {
  const { controlEl, nameEl, settingEl } = setting;
  const native = !!settingEl.closest('.zd-bore-native');
  if (native && options.length === 2 && options.every(([value]) => typeof value === 'boolean')) {
    let binding!:CommittedControl;
    setting.addToggle(toggle=>{
      toggle.toggleEl.setAttribute('aria-label',nameEl.textContent??'');
      binding=controls.bind<boolean>(toggle,()=>getValue()===true,value=>save(value as T),onChanged);
    });
    return binding;
  }
  if (native && presentation === 'select') {
    let binding!: CommittedControl;
    setting.addDropdown(dropdown => {
      for (const [value, label] of options) dropdown.addOption(String(value), label);
      binding = controls.bind<string>(dropdown, () => String(getValue()), async key => {
        const option = options.find(([value]) => String(value) === key);
        if (option) await save(option[0]);
      }, onChanged);
    });
    return binding;
  }
  // Selecting a deadline can immediately archive sessions. Browsing a menu must not commit.
  if (native && presentation === 'menu') {
    let binding!: CommittedControl;
    setting.addButton(control => {
      const button = control.buttonEl;
      button.addClass('dropdown');
      let current = getValue();
      let commit: (value: T) => Promise<void>;
      binding = controls.bind<T>({
        setValue(value) {
          current = value;
          const label = options.find(([key]) => key === value)?.[1] ?? String(value);
          control.setButtonText(label);
          button.setAttribute('aria-label', nameEl.textContent + ' · ' + label);
        },
        onChange(callback) { commit = callback; },
      }, getValue, save, onChanged);
      settingsMenu(button, menu => {
        for (const [value, label] of options) {
          menu.addItem(item => item.setTitle(label).setChecked(value === current).onClick(() => {
            if (button.isConnected && value !== current) return commit(value);
          }));
        }
      });
    });
    return binding;
  }
  const fitsBesideName = options.length <= 2 && options.every(([, label]) => label.length <= 12);
  if (!native) settingEl.toggleClass('claudian-setting-choices--below', !fitsBesideName);
  nameEl.id ||= `claudian-choice-name-${++nextNameId}`;
  const group = native ? controlEl.createDiv({ cls: 'zd-settings-subtabs' }) : controlEl;
  if (!native) group.addClass('claudian-segments');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', nameEl.id);
  const buttons = new Map<T, HTMLButtonElement>();
  let change: (value: T) => Promise<void> = async () => {};
  // The newest choice, which can be ahead of the committed one while it saves.
  let shown: T;
  const show = (value: T): void => {
    shown = value;
    buttons.forEach((button, option) => {
      button.setAttribute('aria-pressed', String(option === value));
      if (native) button.toggleClass('is-active', option === value);
    });
  };
  for (const [value, label] of options) {
    setting.addButton((button) => {
      button.setButtonText(label).onClick(() => {
        if (value === shown) return;
        show(value);
        return change(value);
      });
      button.buttonEl.type = 'button';
      if (native) {
        button.buttonEl.addClass('zd-settings-subtab');
        group.appendChild(button.buttonEl);
      }
      button.buttonEl.toggleClass('claudian-setting-choice--off', value === false);
      buttons.set(value, button.buttonEl);
    });
  }
  return controls.bind<T>({
    setValue: show,
    onChange: (callback) => { change = callback; },
  }, getValue, save, onChanged);
}

/** Lists a setting's fixed values in a menu. `src/features/settings/AGENTS.md` says when to prefer one over buttons. */
export function addCommittedMenu<T extends string>(
  controls: SettingsControls,
  setting: AccessibleSetting,
  options: ReadonlyArray<readonly [value: T, label: string]>,
  getValue: () => T,
  save: (value: T) => Promise<void>,
): void {
  setting.addDropdown((dropdown) => {
    for (const [value, label] of options) dropdown.addOption(value, label);
    controls.bind<string>(dropdown, getValue, value => save(value as T));
  });
}

export const offOnChoices = () => [[false, t('common.off')], [true, t('common.on')]] as const;

export function addOffOn(
  controls: SettingsControls,
  setting: AccessibleSetting,
  getValue: () => boolean,
  save: (value: boolean) => Promise<void>,
  onChanged?: () => void,
): CommittedControl {
  return addCommittedChoices(controls, setting, offOnChoices(), getValue, save, onChanged);
}
