/** @vitest-environment jsdom */
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import * as obsidian from 'obsidian';
import {createPluginFixture} from '@test/helpers/ClaudianPluginFixture';
import type Bore from '@/main';

// Load exactly the desktop factory shipped in the root artifact. No installed plugins or native CLI.
it('opens and unloads the production Bore factory without Claudian installed',async()=>{
  const filename=resolve('../../dist/main.js');
  const source=readFileSync(filename,'utf8');
  const offset=source.lastIndexOf('function loadBoreDesktop(){');
  expect(offset).toBeGreaterThan(0);
  const realRequire=createRequire(resolve('package.json'));
  const denied = vi.fn(() => { throw Error('No network in smoke tests'); });
  const localRequire=(name:string)=>{
    if(name==='obsidian') return obsidian;
    if(name.replace(/^node:/,'')==='child_process') return new Proxy({}, {get:()=>()=>{throw Error('No CLI in smoke tests');}});
    if(/^(node:)?(https?|tls|net|dgram)$/.test(name)) {
      return {...realRequire(name),request:denied,get:denied,connect:denied,createConnection:denied};
    }
    return realRequire(name);
  };
  vi.stubGlobal('fetch', denied);
  const load=new Function('require','__filename','__dirname',source.slice(offset)+'\nreturn loadBoreDesktop();');
  const {Runtime,css}=load(localRequire,filename,resolve('../../dist')) as {Runtime:typeof Bore;css:string};
  const fixture=createPluginFixture(Runtime);
  fixture.installVaultFiles({});
  try {
    expect(css).toContain('.zendian-bore-input');
    const plugin=fixture.plugin;
    const disposers:Array<()=>void>=[];
    plugin.register=fn=>{disposers.push(fn);};
    expect(fixture.app).not.toHaveProperty('plugins.plugins.realclaudian');
    plugin.projectGateway={patrol:{permit:()=>({grant:'synthetic',canReview:true}),review:async()=>{throw Error('No scheduled review');}},change:async()=>{throw Error("no write");},access:()=>null,list:async()=>[],context:async()=>{throw Error('no access');}};
    plugin.onload();
    await plugin.ready;
    expect(plugin.settings.locale).toBe('zh-CN');
    const registrations=vi.mocked(plugin.registerView).mock.calls;
    expect(registrations).toHaveLength(1);
    expect(registrations[0][0]).toBe('zendian-bore-view');
    const view=registrations[0][1](new obsidian.WorkspaceLeaf());
    expect(view.getDisplayText()).toBe('般若 Bore');
    expect(plugin.addCommand).toHaveBeenCalledWith(expect.objectContaining({id:'open-view'}));
    const settings=document.createElement('div');
    settings.className='zd-bore-native';
    const dispose=plugin.renderBoreSettings(settings);
    const tabs=settings.querySelectorAll<HTMLButtonElement>(':scope > .zd-settings-subtabs button');
    expect(Array.from(tabs,b=>b.textContent)).toEqual(['通用','提供商','配置档','技能','会话','管家','记忆','高级']);
    expect(settings.querySelectorAll('select[aria-label="当前提供商"] option')).toHaveLength(7);
    expect(settings.querySelectorAll('.zd-settings-subtab-icon')).toHaveLength(8);
    expect(settings.querySelectorAll('select[aria-label="当前提供商"]')).toHaveLength(1);
    for (const button of tabs) {
      button.click();
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    expect(denied).not.toHaveBeenCalled();
    if (process.env.BORE_CAPTURE) {
      for (const option of settings.querySelectorAll('option')) option.toggleAttribute('selected', option.selected);
      for (const input of settings.querySelectorAll('input')) {
        input.setAttribute('value', input.value);
        input.toggleAttribute('checked', input.checked);
      }
      writeFileSync('/tmp/b08b/production', settings.outerHTML);
      writeFileSync('/tmp/b08b/bore.css', css);
    }
    tabs[5].click();
    expect(tabs[5].getAttribute('aria-pressed')).toBe('true');
    expect(tabs[0].getAttribute('aria-pressed')).toBe('false');
    expect(settings.querySelector('.zendian-bore-settings-steward')?.textContent).toContain('管家授权');
    expect(settings.querySelectorAll('.zendian-bore-settings-steward .zd-settings-card')).toHaveLength(3);
    expect(settings.querySelectorAll('.zendian-bore-settings-steward select:not(.is-measuring) option')).toHaveLength(3);
    expect(settings.querySelector('.zendian-bore-settings-steward .zendian-card-reset')).toBeTruthy();
    tabs[0].click();
    const scale = settings.querySelector<HTMLInputElement>('input[type=range]')!;
    scale.value = '110';
    scale.dispatchEvent(new Event('input'));
    scale.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(plugin.settings.chatFontScale).toBe(110));
    dispose();
    const close = plugin.renderBoreSettings(settings);
    expect(settings.querySelector('output')?.textContent).toBe('110%');
    settings.querySelector<HTMLButtonElement>('.zendian-card-reset')!.click();
    await vi.waitFor(() => expect(plugin.settings.chatFontScale).toBe(100));
    expect(plugin.settings.enableAutoTitleGeneration).toBe(false);
    expect(denied).not.toHaveBeenCalled();
    close();
    plugin.onunload();
    for(const dispose of disposers)dispose();
    await expect(plugin['applicationShutdownPromise']).resolves.toBeUndefined();
  } finally {
    await fixture.dispose();
    vi.unstubAllGlobals();
  }
});

it('skips the shipped desktop factory on mobile even with a conflicting desktop flag',()=>{
  const source=readFileSync(resolve('../../dist/main.js'),'utf8');
  const calls=source.slice(0,source.lastIndexOf('function loadBoreDesktop(){'));
  expect(calls.match(/loadBoreDesktop\(\)/g)).toHaveLength(1);
  const guard=calls.match(/((\w+)\.Platform\.isDesktopApp&&!\2\.Platform\.isMobile&&typeof loadBoreDesktop=="function")\)try\{[^{}]*\{[^{}]*\}=loadBoreDesktop\(\)/);
  if(!guard) throw Error('Review the new production desktop guard');
  const enter=new Function(guard[2],'loadBoreDesktop','if('+guard[1]+')loadBoreDesktop()');
  const factory=vi.fn();
  for(const isDesktopApp of [false,true]) enter({Platform:{isDesktopApp,isMobile:true}},factory);
  expect(factory).not.toHaveBeenCalled();
  enter({Platform:{isDesktopApp:true,isMobile:false}},factory);
  expect(factory).toHaveBeenCalledTimes(1);
});
