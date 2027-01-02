/** @vitest-environment jsdom */
import '@/providers';
import { createChatFeatureHost } from '@test/helpers/features/chat/ChatFeatureHostFixture';
import { createProjectsFake } from '@test/helpers/features/chat/ProjectsFake';
import { ScheduledPromptModal } from '@/features/chat/scheduled/ScheduledPromptModal';
import type { ListedTask } from '@/features/chat/session-messaging/ScheduledTasks';

async function editor(task?: ListedTask) {
  const save = vi.fn(async () => {});
  const list = vi.fn(() => task ? [task] : []);
  const isBlocked = vi.fn(() => false);
  let close!: () => void;
  let back!: () => boolean;
  const host = await createChatFeatureHost({
    projects: createProjectsFake([]),
    scheduledPrompts: { save, list, isBlocked, sendNow: vi.fn(), setPaused: vi.fn(), remove: vi.fn() },
    openBorePanel: async spec => {
      const root = document.body.createDiv();
      close = () => { spec.dispose(); root.remove(); };
      back = spec.mount(root.createDiv(), root.createDiv(), close);
    },
  });
  function open() {
    new ScheduledPromptModal(host, () => ({value: 'session-a',dispose() {}}), task).open(document.body);
    return {
      title: document.querySelector<HTMLInputElement>('.claudian-letter-title')!,
      text: document.querySelector<HTMLTextAreaElement>('.claudian-letter-body')!,
      cancel: document.querySelector<HTMLButtonElement>('.claudian-letter-cancel')!,
      submit: document.querySelector<HTMLButtonElement>('.claudian-letter-save')!,
    };
  }
  return { open, save, list, isBlocked, close: () => close(), back: () => back() };
}

it('blocks unattended scheduling, keeps implicit drafts and discards on cancel',async () => {
  const f = await editor();
  f.isBlocked.mockReturnValue(true);
  const form = f.open();
  form.title.value = '复核';
  form.text.value = '保留草稿';
  form.text.dispatchEvent(new Event('input'));
  expect(form.submit.disabled).toBe(true);
  form.text.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'Enter'}));
  expect(f.save).not.toHaveBeenCalled();
  f.close();
  const resumed = f.open();
  expect(resumed.text.value).toBe('保留草稿');
  resumed.cancel.click();
  const fresh = f.open();
  expect(fresh.text.value).toBe('');
  fresh.cancel.click();
});

it('consumes date picker back, retries with intact inputs, and commits once', async () => {
  const f = await editor();
  const form = f.open();
  document.querySelector<HTMLButtonElement>('button.claudian-letter-field')!.click();
  expect(f.back()).toBe(true);
  expect(f.back()).toBe(false);
  form.title.value = ' 复核 ';
  form.text.value = ' 合成资料 ';
  form.text.dispatchEvent(new Event('input'));
  f.save.mockRejectedValueOnce(Error('mock'));
  form.submit.click();
  await Promise.resolve();
  expect(form.text.value).toBe(' 合成资料 ');
  expect(form.submit.disabled).toBe(false);
  form.submit.click();
  form.submit.click();
  await Promise.resolve();
  expect(f.save).toHaveBeenCalledTimes(2);
  expect(f.save).toHaveBeenLastCalledWith(expect.objectContaining({title:'复核', text:'合成资料', recipientId:'session-a'}), undefined);
  expect(form.text.isConnected).toBe(false);
});

it('keeps editing bound to the original task and refuses a replaced or removed item',async () => {
  const task: ListedTask = { id:'task-id', title:'合成计划', recipientId:'session-a',
    at:new Date(Date.now()+86400000).toISOString(), message:{sender:{kind:'user'}, text:'旧内容'} };
  const f = await editor(task);
  const form = f.open();
  expect(form.title.value).toBe(task.title);
  form.text.value = '新内容';
  f.list.mockReturnValueOnce([{...task,title:'另一个版本'}]).mockReturnValueOnce([]);
  form.submit.click();
  form.submit.click();
  expect(f.save).not.toHaveBeenCalled();
  expect(form.text.value).toBe('新内容');
  form.submit.click();
  await Promise.resolve();
  expect(f.save).toHaveBeenCalledWith(expect.objectContaining({text:'新内容',at:task.at}),task.id);
});
