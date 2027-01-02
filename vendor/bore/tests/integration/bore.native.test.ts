/** @vitest-environment jsdom */
import { Menu } from '../__mocks__/obsidian';
import { App } from 'obsidian';
import { createObsidianPlugin } from '../helpers/ObsidianSettingsHost';
import { DEFAULT_CLAUDIAN_SETTINGS } from '../helpers/defaultSettings';
import { ClaudianSettingTab } from '@/features/settings/ClaudianSettings';
import { renderStewardSettings } from '@/features/settings/StewardSettings';
import { ProfileStore } from '@/app/profiles/ProfileStore';
import { ProfileService } from '@/app/profiles/ProfileService';
import { writeFileSync } from 'node:fs';

it('mounts eight native panels with synthetic settings and preserves existing choices', async () => {
  const app = new App();
  const settings = structuredClone(DEFAULT_CLAUDIAN_SETTINGS);
  expect(settings.enableAutoTitleGeneration).toBe(false);
  settings.enableAutoTitleGeneration = true;
  const host = { settings, app, providerHost: { settings, getEnvironmentVariablesForScope: () => "" }, profiles: { list: () => [
    { id: 'a', name: '阅读', model: 'mock-reader', providerId: 'claude', permissionMode: 'plan' },
    { id: 'b', name: '复核', model: 'mock-review', providerId: 'codex', permissionMode: null },
  ] },
    storage: { getAdapter: () => ({ verifyManagedPath: async () => false, inspectFolderLink: async () => "missing", exists: async () => false, list: async () => ({ files: [], folders: [] }) }) },
    mutateSettings: async (fn: (s: typeof settings) => void) => { fn(settings); },
  };
  const tab = new ClaudianSettingTab(app, createObsidianPlugin(app), host as never);
  tab.stewardPanel = el => renderStewardSettings(el, { remaining: 2, period: 6, enabled: false } as never);
  const root = document.body.createDiv({ cls: 'zd-bore-native' });
  const close = tab.mount(root);
  const tabs = root.querySelectorAll<HTMLButtonElement>(':scope > .zd-settings-subtabs button');
  expect(tabs).toHaveLength(8);
  for (const button of tabs) {
    button.click();
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  expect(settings.enableAutoTitleGeneration).toBe(true);
  expect(root.querySelector('output')?.textContent).toBe('100%');
  if (process.env.BORE_CAPTURE) writeFileSync('/tmp/b08b/pages', root.outerHTML);
  expect(root.querySelectorAll('[data-profile-id]')).toHaveLength(2);
  tabs[2].click();
  const more = root.querySelector<HTMLButtonElement>('[data-profile-id] button[aria-haspopup=menu]')!;
  more.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const actions = Menu.instances.at(-1)!;
  expect(actions.items.map(item => item.icon)).toEqual(['copy', 'trash-2']);
  actions.hide();
  expect(more.getAttribute('aria-expanded')).toBe('false');
  tabs[3].click();
  const commands = root.querySelector<HTMLTextAreaElement>('.claudian-settings-skills textarea')!;
  commands.value = 'demo-a\ndemo-b';
  commands.dispatchEvent(new Event('input'));
  commands.dispatchEvent(new Event('blur'));
  await vi.waitFor(() => expect(settings.hiddenCommands).toEqual(['demo-a', 'demo-b']));
  tabs[4].click();
  const archive = root.querySelector<HTMLButtonElement>('.claudian-settings-sessions button[aria-haspopup=menu]')!;
  archive.disabled = true;
  archive.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  expect(archive.getAttribute('aria-expanded')).toBe('false');
  archive.disabled = false;
  archive.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
  const menu = Menu.instances.at(-1)!;
  expect(menu.items.map(item => item.checked)).toEqual([true, false, false, false]);
  expect(settings.sessionAutoArchiveAfter).toBe('off');
  menu.items[2].clickHandler!();
  menu.hide();
  await vi.waitFor(() => expect(settings.sessionAutoArchiveAfter).toBe('14d'));
  tabs[7].click();
  const env = root.querySelector<HTMLDetailsElement>('details.zd-environment')!;
  expect(env.open).toBe(false);
  env.open = true;
  tabs[0].click();
  expect(env.open).toBe(false);
  const [position, scroll] = root.querySelectorAll<HTMLSelectElement>('.claudian-display-option select:not(.is-measuring)');
  expect(position.value).toBe('right-sidebar');
  position.value = 'left-sidebar';
  position.dispatchEvent(new Event('change'));
  scroll.value = 'always';
  scroll.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(settings.autoScrollMode).toBe('always'));
  await vi.waitFor(() => expect(settings.chatViewPlacement).toBe('left-sidebar'));
  expect(position.getAttribute('aria-labelledby')).toBeTruthy();
  const slider = root.querySelector<HTMLInputElement>('input[type=range]')!;
  slider.value = '110';
  slider.dispatchEvent(new Event('input'));
  slider.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(settings.chatFontScale).toBe(110));
  tabs[7].click();
  const api = root.querySelector<HTMLElement>('.claudian-settings-advanced .checkbox-container')!;
  const original = settings.allowPluginAPIActions;
  api.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
  await vi.waitFor(() => expect(settings.allowPluginAPIActions).toBe(!original));
  close();
  const dispose = tab.mount(root);
  expect(root.querySelector('output')?.textContent).toBe('110%');
  expect(root.querySelector<HTMLSelectElement>('.claudian-display-option select')?.value).toBe('left-sidebar');
  expect(root.querySelector('.claudian-settings-sessions button[aria-haspopup=menu]')?.textContent).toContain('14');
  expect(root.querySelector('.claudian-settings-advanced .checkbox-container')?.classList.contains('is-enabled')).toBe(!original);
  root.querySelector<HTMLButtonElement>('.zendian-card-reset')!.click();
  await vi.waitFor(() => expect(settings.chatFontScale).toBe(100));
  expect(settings.enableAutoTitleGeneration).toBe(true);
  expect(settings.allowPluginAPIActions).toBe(!original);
  dispose();
  root.remove();
});

it('round trips independent profile prompts, models and permissions through managed JSON', async () => {
  const files = new Map<string, string>();
  const store = new ProfileStore({
    verifyManagedPath: async () => true,
    listManagedFolderEntries: async () => [...files.keys()].map(path => ({ path, type: 'file' })),
    ensureManagedFolder: async () => {},
    writeManagedFile: async (path: string, value: string) => files.set(path, value),
    readManagedFile: async (path: string) => files.get(path),
  } as never);
  const coordinator = { getCommittedSettings: () => DEFAULT_CLAUDIAN_SETTINGS } as never;
  const profiles = new ProfileService([], store, coordinator);
  const first = await profiles.save({ name: '甲', description: '', prompt: '甲\n甲', model: 'synthetic-a',
    providerId: 'claude', reasoning: null, permissionMode: 'plan' });
  const second = await profiles.save({ ...first, id: undefined, name: '乙', prompt: '乙', providerId: 'codex',
    model: 'synthetic-b', permissionMode: null });
  await profiles.save({ ...first, prompt: '更新甲' });
  const reopened = new ProfileService((await store.load()).records, store, coordinator);
  expect(reopened.get(first.id)).toEqual({ ...first, prompt: '更新甲' });
  expect(reopened.get(second.id)).toEqual(second);
});
