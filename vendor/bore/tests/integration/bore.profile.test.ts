/** @vitest-environment jsdom */
import '@/providers';
import { ScheduledPromptModal } from '@/features/chat/scheduled/ScheduledPromptModal';
import { createChatFeatureHost } from '@test/helpers/features/chat/ChatFeatureHostFixture';
import { createProjectsFake } from '@test/helpers/features/chat/ProjectsFake';
import {modelCatalogCases} from '@test/helpers/providerModelCatalogs';
import { createFeatureHostFixture } from '@test/helpers/FeatureHostFixture';
import { ProfileEditor } from '@/shared/profiles/ProfileEditor';
import { ProfileService } from '@/app/profiles/ProfileService';
import { ProfileStore } from '@/app/profiles/ProfileStore';
import { ProfileChangedError, type Profile } from '@/core/types/Profile';
import { DEFAULT_CLAUDIAN_SETTINGS } from '@test/helpers/defaultSettings';
import { profileModels } from '@/shared/profiles/profileOptions';

const base = { name:'合成', description:'说明', prompt:'合成提示词', providerId:'unavailable',
  model:'synthetic', permissionMode:'plan', reasoning:'high' };

async function fixture() {
  const files = new Map<string,string>();
  const store = new ProfileStore({
    ensureManagedFolder: async () => {},
    writeManagedFile: async (path:string, value:string) => files.set(path,value),
    readManagedFile: async (path:string) => files.get(path),
    removeManagedFile: async (path:string) => files.delete(path),
  } as never);
  const profiles = new ProfileService([], store, {getCommittedSettings:()=>DEFAULT_CLAUDIAN_SETTINGS} as never);
  const {host} = await createFeatureHostFixture();
  const trigger = document.body.createEl('button');
  let close!: () => void;
  let root!: HTMLElement;
  const saved = vi.fn();
  for (const entry of modelCatalogCases.slice(0,2)) entry.populate(host.settings);
  host.openBorePanel = spec => {
    root = document.body.createDiv();
    close = () => {spec.dispose();root.remove();};
    spec.mount(root.createDiv(),root.createDiv(),close);return Promise.resolve();
  };
  function open(record?:Profile, copy = false) {
    const initial = copy && record ? {...record, id:undefined, name:''} : record;
    new ProfileEditor({settings:host.settings,profiles,openBorePanel:host.openBorePanel},initial,saved,record).open(trigger);
    return {
      name:root.querySelector('input')!,
      prompt:root.querySelectorAll('textarea')[1],
      save:root.querySelector<HTMLButtonElement>('button.mod-cta')!,
      cancel:root.querySelector<HTMLButtonElement>('button:not(.mod-cta)')!,
    };
  }
  return {profiles,files,store,open,close:()=>close(),saved,host};
}

it('rejects a queued stale edit, a deleted source and an external change',async()=>{
  const f=await fixture();
  const a=await f.profiles.save(base);
  const [first,second]=await Promise.allSettled([
    f.profiles.save({...a,prompt:'先写'},a),f.profiles.save({...a,prompt:'后写'},a),
  ]);
  expect(first.status).toBe('fulfilled');
  expect(second.status).toBe('rejected');
  const live=f.profiles.get(a.id)!;
  expect(live.prompt).toBe('先写');
  const path=[...f.files.keys()][0];
  f.files.set(path,JSON.stringify({...live,prompt:'外部更新'}));
  await expect(f.profiles.save(live,live)).rejects.toThrow(ProfileChangedError);
  expect(JSON.parse(f.files.get(path)!).prompt).toBe('外部更新');
  await f.profiles.remove(a.id);
  await expect(f.profiles.save(live,live)).rejects.toThrow(ProfileChangedError);
});

it('retains validation drafts, discards cancel, protects original ID and submits once',async()=>{
  const f=await fixture();
  const original=await f.profiles.save(base);
  const write=vi.spyOn(f.store,'save');
  const form=f.open(original);
  form.prompt.value='草稿';
  f.close();
  const resumed=f.open(original);
  expect(resumed.prompt.value).toBe('草稿');
  resumed.cancel.click();
  expect(write).not.toHaveBeenCalled();
  const edited=f.open(original);
  expect(edited.prompt.value).toBe(base.prompt);
  edited.name.value=' ';
  edited.save.click();
  await vi.waitFor(()=>expect(edited.name.getAttribute('aria-invalid')).toBe('true'));
  edited.name.value='修改';
  edited.save.click();edited.save.click();
  await vi.waitFor(()=>expect(f.saved).toHaveBeenCalledTimes(1));
  expect(write).toHaveBeenCalledTimes(1);
  const current=f.profiles.get(original.id)!;
  expect(current).toEqual({...original,name:'修改'});
  const copy=f.open(current,true);
  expect(copy.name.value).toBe('');
  copy.name.value=current.name;
  copy.save.click();
  await vi.waitFor(()=>expect(copy.name.getAttribute('aria-invalid')).toBe('true'));
  copy.name.value='副本';
  copy.save.click();
  await vi.waitFor(()=>expect(f.saved).toHaveBeenCalledTimes(2));
  expect(f.profiles.list()).toHaveLength(2);
  expect(f.profiles.list().find(p=>p.id!==current.id)).toMatchObject({...base,name:'副本'});
});

it('keeps the new profile prompt after a failed store write and retries once',async()=>{
  const f=await fixture();
  expect(profileModels(f.host.settings).length).toBeGreaterThan(0);
  const form=f.open();
  form.name.value='新建';
  form.prompt.value='两行\n内容';
  vi.spyOn(f.store,'save').mockRejectedValueOnce(Error('synthetic'));
  form.save.click();
  await vi.waitFor(()=>expect(form.save.disabled).toBe(false));
  expect(form.prompt.value).toBe('两行\n内容');
  expect(f.files.size).toBe(0);
  form.save.click();
  await vi.waitFor(()=>expect(f.files.size).toBe(1));
});

it('returns from the new-session model picker without replacing the parent schedule draft',async()=>{
  const f=await fixture();
  await f.profiles.save(base);
  const parent=document.body.createDiv();
  const child=document.body.createDiv();
  const host=await createChatFeatureHost({
    profiles:f.profiles, projects:createProjectsFake([]), settings:f.host.settings,
    scheduledPrompts:{list:()=>[],save:vi.fn(),isBlocked:()=>true,remove:vi.fn(),sendNow:vi.fn(),setPaused:vi.fn()},
    openBorePanel:async spec=>{
      const root=spec.kind==='profile'?child:parent;
      spec.mount(root.createDiv(),root.createDiv(),()=>{
        spec.dispose();
        root.remove();
        spec.trigger.focus();
      });
    },
  });
  new ScheduledPromptModal(host,()=>({value:null,dispose(){}})).open(document.body);
  const text=parent.querySelector('textarea')!;
  text.value='合成父草稿';
  const model=parent.querySelector<HTMLButtonElement>('.claudian-model-btn')!;
  model.click();
  parent.querySelector<HTMLButtonElement>('.claudian-profile-row')!.click();
  parent.querySelector<HTMLButtonElement>('[data-menu-key="plus"]')!.click();
  expect(child.querySelector('input')).not.toBeNull();
  child.querySelector<HTMLButtonElement>('button:not(.mod-cta)')!.click();
  expect(document.activeElement).toBe(model);
  expect(text.value).toBe('合成父草稿');
  parent.querySelector<HTMLButtonElement>('.claudian-letter-cancel')!.click();
  expect(host.scheduledPrompts.save).not.toHaveBeenCalled();
  expect(f.files.size).toBe(1);
});
