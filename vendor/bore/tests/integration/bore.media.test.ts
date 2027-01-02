/** @vitest-environment jsdom */
import { MarkdownView, TFile, WorkspaceLeaf } from 'obsidian';
import { createInlineEditHarness, disposeInlineEditHarnesses, instructionInput, showReplacementPreview, submitInstruction } from '@test/helpers/features/inline-edit/InlineEditDOMHarness';
import { InlineEditModal } from '@/features/inline-edit/ui/InlineEditModal';
import { ImagePreviewModal, localImageSource } from '@/shared/modals/ImagePreviewModal';
import { setLocale } from '@/i18n/i18n';

afterEach(disposeInlineEditHarnesses);

async function fixture() {
  const h=await createInlineEditHarness();
  setLocale('en');
  const view=new MarkdownView(new WorkspaceLeaf());
  const file=Object.assign(new TFile(),{path:'one/note.md'});
  view.file=file;
  view.editor=h.editor;
  vi.spyOn(h.app.workspace,'getActiveViewOfType').mockReturnValue(view);
  vi.spyOn(h.app.vault,'getAbstractFileByPath').mockReturnValue(file);
  const write=vi.spyOn(h.editor,'replaceRange');
  const modal=new InlineEditModal(h.app,h.plugin,h.component,h.editor,view,
    {mode:'selection',selectedText:'hello'},file.path,h.owner);
  const result=modal.openAndWait();
  await vi.waitFor(()=>expect(instructionInput()).toBeTruthy());
  return {h,view,write,result};
}

it('applies a reviewed replacement only once',async()=>{
  const {h,write,result}=await fixture();
  const button=await showReplacementPreview(h);
  button.click();button.click();
  expect(await result).toMatchObject({decision:'accept'});
  expect(write).toHaveBeenCalledTimes(1);
  expect(h.editorView.state.doc.toString()).toBe('Hi world');
});

it.each(['same-name','range','revision','disabled'])('blocks a stale %s',async mode=>{
  const {h,view,write,result}=await fixture();
  const button=await showReplacementPreview(h);
  if(mode==='same-name')view.file=Object.assign(new TFile(),{path:'two/note.md'});
  if(mode==='range')h.changeSelection();
  if(mode==='revision')h.editorView.dispatch({changes:{from:0,insert:'!'}});
  if(mode==='disabled')h.plugin.settings.providerConfigs.claude={enabled:false};
  button.click();
  expect(await result).toMatchObject({decision:'reject'});
  expect(write).not.toHaveBeenCalled();
});

it('drops remote images before mounting and disposes local preview',async()=>{
  const open=vi.fn();
  const trigger=document.body.createEl('button');
  const preview=new ImagePreviewModal();
  preview.open(trigger,{src:'https://example.invalid/image.png',name:'external'},open);
  expect(open).not.toHaveBeenCalled();
  expect(localImageSource('file:///tmp/private')).toBe(false);
  expect(localImageSource('data:image/png;base64,AAAA')).toBe(true);
});

it('cancels an in-flight fake response when the owner closes',async()=>{
  const {h,write,result}=await fixture();
  submitInstruction();
  await vi.waitFor(()=>expect(h.backend.sessions[0]?.getSnapshot().status).toBe('executing'));
  h.owner.dispose();
  expect(await result).toMatchObject({decision:'reject'});
  expect(write).not.toHaveBeenCalled();
});

it('cancels on a provider transition before a pending request can apply',async()=>{
  const {h,write,result}=await fixture();
  submitInstruction();
  await vi.waitFor(()=>expect(h.backend.sessions[0]?.getSnapshot().status).toBe('executing'));
  await h.plugin.providerHost.executionLifecycleRegistry.runTransition(['claude'],async()=>{});
  expect(await result).toMatchObject({decision:'reject'});
  expect(write).not.toHaveBeenCalled();
  expect(h.backend.sessions[0].getSnapshot().status).not.toBe('executing');
});

it('retries a failed instruction with a fresh mock run',async()=>{
  const {h,write,result}=await fixture();
  submitInstruction();
  await vi.waitFor(()=>expect(h.backend.sessions[0]?.getSnapshot().status).toBe('executing'));
  h.backend.sessions[0].fail('mock');
  await vi.waitFor(()=>expect(instructionInput().disabled).toBe(false));
  submitInstruction('retry');
  await vi.waitFor(()=>expect(h.backend.sessions[1]?.getSnapshot().status).toBe('executing'));
  h.backend.sessions[1].emitText('<replacement>retry</replacement>');
  h.backend.sessions[1].complete();
  await vi.waitFor(()=>expect(document.querySelector('button.accept')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('button.accept')!.click();
  expect(await result).toMatchObject({decision:'accept'});
  expect(write).toHaveBeenCalledTimes(1);
});

it('closes a local preview and cleans up a pending host',async()=>{
  const trigger=document.body.createEl('button');
  const preview=new ImagePreviewModal();
  const end=vi.fn();
  let mount!:()=>void;
  preview.open(trigger,{name:'local',src:'data:image/png;base64,AAAA'},async spec=>{
    mount=()=>{spec.mount(document.body.createDiv(),document.body.createDiv(),end);};
  });
  preview.close();mount();
  await Promise.resolve();
  expect(end).toHaveBeenCalledOnce();
  expect(document.querySelector('img')).toBeNull();
});

it('rejects on editor switch without sending',async()=>{
  const {h,write,result}=await fixture();
  vi.mocked(h.app.workspace.getActiveViewOfType).mockReturnValue(null);
  h.app.workspace.trigger('active-leaf-change',null);
  expect(await result).toMatchObject({decision:'reject'});
  expect(h.backend.sessions).toHaveLength(0);
  expect(write).not.toHaveBeenCalled();
});

it('keeps the cursor command at the original insertion point',async()=>{
  const {createInlineEditCommand}=await import('@/features/inline-edit/inlineEditCommand');
  const h=await createInlineEditHarness();
  setLocale('en');
  const view=new MarkdownView(new WorkspaceLeaf());
  const file=Object.assign(new TFile(),{path:'one/note.md'});
  view.file=file; view.editor=h.editor;
  vi.spyOn(h.app.workspace,'getActiveViewOfType').mockReturnValue(view);
  vi.spyOn(h.app.vault,'getAbstractFileByPath').mockReturnValue(file);
  h.editor.getSelection=()=>'';
  h.editor.getLine=()=> 'hello world';
  h.editor.lineCount=()=>1;
  const write=vi.spyOn(h.editor,'replaceRange').mockImplementation(()=>{});
  const cmd=createInlineEditCommand({host:h.plugin,component:h.component,sessions:h.owner});
  const end=cmd.editorCallback!(h.editor,view);
  await vi.waitFor(()=>expect(document.querySelector('input.claudian-inline-input')).toBeTruthy());
  const input=document.querySelector<HTMLInputElement>('input.claudian-inline-input')!;
  input.value='insert';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await vi.waitFor(()=>expect(h.backend.sessions[0]?.getSnapshot().status).toBe('executing'));
  h.backend.sessions[0].emitText('<replacement>here</replacement>');
  h.backend.sessions[0].complete();
  await vi.waitFor(()=>expect(document.querySelector('button.accept')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('button.accept')!.click();
  await end;
  expect(write).toHaveBeenCalledWith('here',{line:0,ch:5},{line:0,ch:5});
});
