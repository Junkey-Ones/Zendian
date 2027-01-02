/** @vitest-environment jsdom */
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { VaultFileAdapter } from '@/core/storage/VaultFileAdapter';
import type { FeatureHost } from '@/features/FeatureHost';
import { AgentSkillEditor } from '@/features/agent-skills/AgentSkillEditor';
import { AgentSkillManagementCoordinator } from '@/features/agent-skills/AgentSkillManagementCoordinator';
import { AgentSkillRepository } from '@/features/agent-skills/AgentSkillRepository';
import { ClaudeCommandRepository } from '@/features/agent-skills/ClaudeCommandRepository';
import { ClaudeSkillSync, SkillSyncStaleError } from '@/features/agent-skills/ClaudeSkillSync';
import { SkillSyncModal } from '@/features/agent-skills/SkillSyncModal';

function fixture() {
  const trigger = document.body.createEl('button');
  const root = document.body.createDiv();
  let close!: () => void;
  let back!: () => boolean;
  const open: NonNullable<FeatureHost['openBorePanel']> = async spec => {
    close = () => { spec.dispose(); root.empty(); trigger.focus(); };
    back = spec.mount(root.createDiv(), root.createDiv(), close);
  };
  return { trigger, root, open, close: () => close(), back: () => back() };
}
const input = { name:'demo', description:'说明', instructions:'内容' };
afterEach(() => document.body.empty());

it('keeps the skill draft on dismiss, cancels explicitly and serializes retry',async () => {
  const f = fixture();
  const save = vi.fn().mockRejectedValueOnce(new SkillSyncStaleError()).mockResolvedValue({value:input});
  const editor = new AgentSkillEditor(f.open,{title:'技能', initial:null, file:{before:'skills/',after:'/SKILL.md'},save,successMessage:()=>''});
  editor.open(f.trigger);
  f.root.querySelector('input')!.value = 'demo';
  f.close();
  editor.open(f.trigger);
  expect(f.root.querySelector('input')!.value).toBe('demo');
  f.root.querySelector('button')!.click();
  expect(save).not.toHaveBeenCalled();
  editor.open(f.trigger);
  expect(f.root.querySelector('input')!.value).toBe('');
  f.root.querySelector('input')!.value = 'retry';
  const button = f.root.querySelector<HTMLButtonElement>('.mod-cta')!;
  button.click(); button.click();
  expect(f.back()).toBe(true);
  await vi.waitFor(()=>expect(button.disabled).toBe(false));
  expect(save).toHaveBeenCalledTimes(1);
  expect(f.root.querySelector('input')!.value).toBe('retry');
  button.click();
  await vi.waitFor(()=>expect(document.activeElement).toBe(f.trigger));
  expect(save).toHaveBeenCalledTimes(2);
});

it('isolates managed edits, repair and conversion, previews a conflict and rejects a stale plan before writes',async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'zd-skills-')));
  const local = (id:string) => {
    const target = path.resolve(dir,id);
    if (!target.startsWith(dir+path.sep)) throw Error('outside');
    return target;
  };
  const adapter = {
    getBasePath:()=>dir, exists:(id:string)=>fs.stat(local(id)).then(()=>true,()=>false),
    mkdir:(id:string)=>fs.mkdir(local(id),{recursive:true}),
    read:(id:string)=>fs.readFile(local(id),'utf8'),
    readBinary:(id:string)=>fs.readFile(local(id)),
    rename:(a:string,b:string)=>fs.rename(local(a),local(b)),
    trashSystem:async (id:string)=>{await fs.rename(local(id),local('trash-'+path.basename(id)));return true;},
    list:async(id:string)=>{
      const entries=await fs.readdir(local(id),{withFileTypes:true});
      const names=(folder:boolean)=>entries.filter(e=>e.isDirectory()===folder).map(e=>id+'/'+e.name);
      return {files:names(false),folders:names(true)};
    },
  };
  try {
    const files = new VaultFileAdapter({vault:{adapter}} as never);
    const repo = new AgentSkillRepository(files);
    const commands = new ClaudeCommandRepository(files);
    const service = new AgentSkillManagementCoordinator(repo,async()=>{},commands);
    await expect(service.create({...input,name:'../bad'})).rejects.toThrow();
    const first = (await service.create(input)).value;
    await expect(service.create(input)).rejects.toThrow();
    await service.update('demo',first.revision,{...input,description:'新版'});
    await expect(service.update('demo',first.revision,input)).rejects.toThrow();
    const current = (await repo.list()).skills[0];
    await service.update('demo',current.revision,{...input,name:'renamed'});
    await adapter.mkdir('.agents/skills/bad');
    await fs.writeFile(local('.agents/skills/bad/SKILL.md'),'---\nname: bad\n---\nbody');
    const draft = await repo.readForRepair('bad');
    await service.repair('bad',draft.revision,input);
    await adapter.mkdir('.claude/commands/nested');
    await fs.writeFile(local('.claude/commands/nested/task.md'),'---\ndescription: test\n---\nbody');
    const command = (await commands.list()).commands[0];
    await service.convertCommand(command,{...input,name:'converted'});
    expect(await adapter.exists('trash-task.md')).toBe(true);
    expect((await repo.list()).skills.map(s=>s.name).sort()).toEqual(['converted','demo','renamed']);
    await adapter.mkdir('.claude/skills/demo');
    const source = local('.claude/skills/demo/SKILL.md');
    await fs.writeFile(source,'---\nname: demo\ndescription: test\n---\nbody');
    const sync = new ClaudeSkillSync(files);
    const plan = await sync.plan();
    const f = fixture();
    const execute = vi.spyOn(sync,'execute');
    await new SkillSyncModal(f.open,sync,vi.fn(),op=>op()).open(f.trigger);
    const name = f.root.querySelector<HTMLInputElement>('[data-field="nameField"]')!;
    f.root.querySelector<HTMLInputElement>('[value="replace"]')!.click();
    name.value='new-name';
    name.dispatchEvent(new Event('input'));
    expect(f.root.querySelector<HTMLInputElement>('[value="replace"]')!.checked).toBe(false);
    f.root.querySelector<HTMLButtonElement>('.mod-cta')!.click();
    expect(f.root.textContent).toContain('.agents/skills/new-name/SKILL.md');
    expect(f.back()).toBe(true);
    expect(f.root.querySelector<HTMLInputElement>('[data-field="nameField"]')!.value).toBe('new-name');
    f.root.querySelector('button')!.click();
    expect(execute).not.toHaveBeenCalled();
    await fs.appendFile(source,'changed');
    await expect(sync.execute(plan,new Map([[plan.items[0].id,{action:'apply',name:'new-name'}]]))).rejects.toThrow(SkillSyncStaleError);
    expect(await adapter.exists('.agents/skills/new-name')).toBe(false);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

it('lists every long source, including trash and link-only actions, without running a sync', async () => {
  const f = fixture();
  const items = Array.from({length:24},(_,i)=>({
    id:'.claude/skills/'+'合成长路径'.repeat(12)+i,kind:i===0?'link':i===1?'leftover':'package',
    proposedName:'demo-'+i,description:'合成',instructions:'body',fingerprint:'test',issues:[],
  }));
  const sync = {plan:async()=>({state:'folder',shared:[],items}),getBlockingReasons:()=>new Map(),execute:vi.fn()};
  await new SkillSyncModal(f.open,sync as unknown as ClaudeSkillSync,vi.fn(),op=>op()).open(f.trigger);
  f.root.querySelector<HTMLButtonElement>('.mod-cta')!.click();
  const rows = f.root.querySelectorAll('.zd-skill-path');
  expect(rows).toHaveLength(items.length);
  items.forEach((item,i)=>expect(rows[i].textContent).toContain(item.id));
  for (const i of [0,1]) expect(rows[i].textContent).not.toContain('.agents/');
  expect(rows[23].textContent).toContain('.agents/skills/demo-23/SKILL.md');
  f.root.querySelector('button')!.click();
  expect(sync.execute).not.toHaveBeenCalled();
});
