/** @vitest-environment jsdom */
import '@/providers';
import type { ProviderHost } from '@/core/providers/ProviderHost';
import { SettingsPostCommitError, type EnvSnippet, type EnvironmentScope } from '@/core/types/settings';
import { EnvSnippetManager } from '@/shared/settings/EnvSnippetManager';

const fake = 'ANTHROPIC_API_KEY=synthetic-test-only';
const item: EnvSnippet = { id:'a', name:'same', description:'sample', scope:'provider:claude', envVars:fake,modelAliases:{a:'legacy'} };
function setup(scope:EnvironmentScope='shared', entries:EnvSnippet[]=[]) {
  const container = document.body.createDiv({cls:'claudian-settings-provider-content claudian-settings-provider-content--active'});
  const root = document.body.createDiv();
  const settings = {envSnippets:structuredClone(entries)};
  const apply = vi.fn();
  const get = vi.fn((): string => scope==='shared'?'DEMO=synthetic':fake);
  const mutate = vi.fn(async (fn:(s:typeof settings)=>void)=>{fn(settings);});
  let close!:()=>void;
  let back!:()=>boolean;
  const open: ProviderHost['openBorePanel'] = async spec=>{
    close = ()=>{spec.dispose();root.empty();spec.trigger.focus();};
    back = spec.mount(root.createDiv(),root.createDiv(),close);
  };
  const plugin = {settings,openBorePanel:open,mutateSettings:mutate,applyEnvironmentVariables:apply,
    applyEnvironmentVariablesBatch:apply,getEnvironmentVariablesForScope:get};
  new EnvSnippetManager(container,plugin as never,scope,{getText:()=>undefined} as never,apply);
  function launch(edit=false) {
    const trigger = edit ? container.querySelectorAll<HTMLButtonElement>('.setting-item-control button')[1]
      : container.querySelector<HTMLButtonElement>('.claudian-snippet-header button')!;
    trigger.click();
    return {trigger,name:root.querySelector('input')!,env:root.querySelector('textarea')!,
      cancel:root.querySelector('button')!,save:root.querySelector<HTMLButtonElement>('.mod-cta')!};
  }
  return {launch,root,container,mutate,settings,apply,get,close:()=>close(),back:()=>back()};
}
afterEach(()=>document.body.empty());

it('keeps implicit drafts collapsed, clears on cancel and never applies or persists on close',()=>{
  const f=setup();
  const a=f.launch();
  expect(a.env.closest('details')!.open).toBe(false);
  a.name.value='draft';
  a.env.value='DEMO=fake';
  f.close();
  expect(a.env.value).toBe('');
  const b=f.launch();
  expect(b.name.value).toBe('draft');
  expect(b.env.value).toBe('DEMO=fake');
  b.cancel.click();
  expect(document.activeElement).toBe(b.trigger);
  expect(f.launch().name.value).toBe('');
  expect(f.mutate).not.toHaveBeenCalled();
  expect(f.apply).not.toHaveBeenCalled();
});

it('validates, retries once and resolves the actual provider without applying',async()=>{
  const f=setup();
  const a=f.launch();
  a.save.click();
  expect(f.mutate).not.toHaveBeenCalled();
  a.name.value='new';
  a.env.value=fake;
  a.env.dispatchEvent(new Event('input'));
  f.mutate.mockRejectedValueOnce(Error('test'));
  a.save.click();a.save.click();
  expect(f.back()).toBe(true);
  await vi.waitFor(()=>expect(a.save.disabled).toBe(false));
  expect(f.mutate).toHaveBeenCalledTimes(1);
  expect(a.env.value).toBe(fake);
  a.save.click();
  await vi.waitFor(()=>expect(f.root.children.length).toBe(0));
  expect(f.settings.envSnippets).toMatchObject([{name:'new',scope:'provider:claude'}]);
  expect(f.apply).not.toHaveBeenCalled();
});

it('keeps legacy aliases, targets only the exact ID and closes after post-commit failure',async()=>{
  const f=setup('provider:claude',[item,{...item,id:'b'}]);
  const a=f.launch(true);
  a.name.value='updated';
  f.mutate.mockImplementationOnce(async fn=>{fn(f.settings);throw new SettingsPostCommitError(null);});
  a.save.click();
  await vi.waitFor(()=>expect(f.root.children.length).toBe(0));
  expect(f.settings.envSnippets).toEqual([{...item,name:'updated'},{...item,id:'b'}]);
  expect(f.apply).not.toHaveBeenCalled();
});

it.each(['changed','duplicate','removed','other','switched','source'])('rejects %s inside the transaction',async mode=>{
  const f=setup('provider:claude',mode==='source'?[]:[item]);
  const a=f.launch(mode!=='source');
  a.name.value='unexpected';
  f.mutate.mockImplementationOnce(async fn=>{
    const list=f.settings.envSnippets;
    if(mode==='changed')list[0].envVars='DEMO=changed';
    if(mode==='duplicate')list.push({...item});
    if(mode==='removed')list.pop();
    if(mode==='other')list[0].scope='shared';
    if(mode==='switched')f.container.classList.remove('claudian-settings-provider-content--active');
    if(mode==='source')f.get.mockReturnValue('DEMO=changed');
    fn(f.settings);
  });
  a.save.click();
  await vi.waitFor(()=>expect(a.save.disabled).toBe(false));
  expect(f.mutate).toHaveBeenCalledOnce();
  expect(f.settings.envSnippets.some(s=>s.name==='unexpected')).toBe(false);
  expect(a.name.isConnected).toBe(true);
  expect(f.apply).not.toHaveBeenCalled();
});
