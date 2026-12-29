/** @vitest-environment jsdom */
import { Menu } from '../__mocks__/obsidian';
import { Setting } from 'obsidian';
import { ProviderSwitchboard } from '@/features/settings/ProviderSwitchboard';
import { setLocale } from '@/i18n/i18n';
import { renderCLIInstallationSetting } from '@/shared/settings/CLIInstallationSetting';
import { renderProviderModelsSection } from '@/shared/settings/ProviderModelsSection';
import { frameSettingsGroups } from '@/shared/settings/SettingsGroups';

it('switches the native view and returns to the preferred provider without enabling anything', () => {
  setLocale('zh-CN');
  const root = document.createElement('div');
  root.className = 'zd-bore-native';
  const change = vi.fn();
  const picker = new ProviderSwitchboard(root, [
    { id: 'claude', name: '模拟甲' }, { id: 'codex', name: '模拟乙' },
  ], id => { change(id); picker.select(id); }, 'claude');
  picker.select('claude');
  const select = root.querySelector<HTMLSelectElement>('select[aria-label="当前提供商"]')!;
  const reset = root.querySelector<HTMLElement>('.zd-settings-row-reset')!;
  expect(reset.hidden).toBe(true);
  select.value = 'codex';
  select.dispatchEvent(new Event('change'));
  expect(reset.hidden).toBe(false);
  reset.click();
  expect(change.mock.calls).toEqual([['codex'], ['claude']]);
  expect(select.value).toBe('claude');
  expect(root.querySelector('.claudian-switchboard')).toBeNull();
});

it('checks only the mock CLI, saves a custom path once and commits a long model alias', async () => {
  setLocale('zh-CN');
  const root = document.createElement('div');
  root.className = 'zd-bore-native';
  document.body.append(root);
  const page = root.createDiv({ cls: 'claudian-settings-provider-content claudian-settings-provider-content--active' });
  let path = '';
  const save = vi.fn((value: string) => { path = value; });
  const inspect = vi.fn(async () => ({ path: path || '/demo/bin/example', source: 'auto' as const, version: '1.2.3' }));
  const cli = renderCLIInstallationSetting({
    container: page, name: 'CLI 路径', cliName: '模拟提供商', placeholder: '自动检测',
    getValue: () => path, onChange: save, inspect,
    renderEnablement: el => { new Setting(el).addToggle(toggle => toggle.setValue(true)); },
  });
  await Promise.resolve();
  page.querySelector<HTMLButtonElement>('.claudian-cli-installation-header')!.click();
  const retry = page.querySelector<HTMLButtonElement>('.claudian-cli-installation-location button')!;
  expect(retry.textContent).toBe('重新检测');
  expect(inspect).not.toHaveBeenCalled();
  retry.click();
  expect(retry.disabled).toBe(true);
  await Promise.resolve();
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
  const input = cli.text.inputEl;
  input.value = '/demo/' + 'long-path-'.repeat(8) + '/bin/example';
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('blur'));
  await vi.waitFor(() => expect(retry.disabled).toBe(false));
  expect(save).toHaveBeenCalledTimes(1);
  expect(page.querySelector('.claudian-cli-installation-path')?.textContent).toBe(input.value);
  new Setting(page).setName('模型').setHeading();
  const id = 'example-' + 'model-'.repeat(10);
  const setAlias = vi.fn(async () => {});
  let draft: string | undefined;
  const changeSelection = vi.fn(async () => {});
  const discover = vi.fn(async () => ({ changed: false }));
  const picker = renderProviderModelsSection(page, 'claude', '模拟提供商', {
    getSnapshot: () => ({ models: [{ id, name: '示例模型' }], selectedIds: [id], aliases: {},
      status: 'ready', stale: false, discoveredCount: 1 }),
    refresh: discover, observe: () => () => {}, markStale() {},
    setAlias, changeSelection, async dispose() {},
  }, {
    getText: () => draft === undefined ? undefined : { value: draft, phase: 'editing' },
    editText: (_, value) => { draft = value; }, discardText: () => { draft = undefined; },
    saveText: (_, write) => write(), onTextSettled: () => () => {},
  });
  frameSettingsGroups(page);
  expect(discover).not.toHaveBeenCalled();
  page.querySelector<HTMLButtonElement>('.claudian-provider-model-picker-controls button')!.click();
  expect(discover).toHaveBeenCalledExactlyOnceWith({ force: true });
  const alias = page.querySelector<HTMLInputElement>('.claudian-provider-model-picker-selected-alias')!;
  alias.value = '模型别名'.repeat(20);
  alias.dispatchEvent(new Event('input'));
  alias.dispatchEvent(new Event('blur'));
  expect(setAlias).toHaveBeenCalledWith(id, alias.value);
  const manage = page.querySelector<HTMLButtonElement>('.claudian-provider-model-picker-selected-heading button')!;
  manage.click();
  const first = Menu.instances.at(-1)!;
  first.items[0].clickHandler!();
  first.hide();
  expect(changeSelection).not.toHaveBeenCalled();
  manage.click();
  const second = Menu.instances.at(-1)!;
  second.items[1].clickHandler!();
  second.hide();
  expect(changeSelection).toHaveBeenCalledExactlyOnceWith({ type: 'clear' });
  picker.dispose();
  root.remove();
});
