import {Modal,Notice,Setting,type App} from "obsidian";
import type {ProjectConsoleData} from "../types";
import {applyRecord,planRecord} from "../../services/project-records";
import {confirmAction} from "../../ui/confirm-modal";
import {isPortableProjectPath} from "../../utils/project-path";

type Memory=NonNullable<ProjectConsoleData["workMemory"]>[number];
const labels={goal:"目标",constraint:"约束",decision:"已决定",risk:"风险",pending:"待解决",handoff:"工作接力"};

export function renderMemory(host:HTMLElement,app:App,data:ProjectConsoleData,path:string,open:(p:string)=>void,
  save:(change:ReturnType<typeof planRecord>)=>Promise<boolean>) {
  const rows=[...(data.workMemory??[])].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const details=host.createEl("details",{cls:"zd-project-brief"});
  const head=details.createEl("summary");
  head.createEl("strong",{text:"工作记忆"});

  const live=(m:Memory)=>m.source && isPortableProjectPath(m.source) && m.source.startsWith(path+"/") &&
    m.source.endsWith(".md") && app.vault.getFileByPath(m.source)?.stat.mtime===m.sourceMtime;
  head.createSpan({text:rows.length?rows.length+" 条 · 查看依据与编辑":"记录决定与下一步"});
  const button=(el:HTMLElement,text:string,click:()=>void)=>{
    el.createEl("button",{text,cls:"zd-brief-link",attr:{type:"button"}}).onclick=click;
  };
  function edit(item?:Memory) {
    const modal=new Modal(app), el=modal.contentEl;
    let state=item?.state??"handoff",text=item?.text??"",reason=item?.reason??"";
    el.createEl("h3",{text:"工作记忆 · "+data.name});
    new Setting(el).setName("类型").addDropdown(x=>x.addOptions(labels).setValue(state).onChange(v=>state=v as Memory["state"]));
    new Setting(el).setName("内容").addTextArea(x=>x.setValue(text).onChange(v=>text=v));
    new Setting(el).setName("理由或依据").addTextArea(x=>x.setValue(reason).onChange(v=>reason=v));
    if(item?.source) el.createDiv({text:"修改后以手动记录为准，解除原文绑定。"});
    button(el,"保存",async()=>{
      try {
        const change=planRecord(data,{kind:"memory",itemId:item?.id,projectPath:path,expectedProjectId:data.projectId!,text,state,reason});
        if(await save(change)) modal.close();
      } catch {new Notice("请填写单行内容与理由，每项最多 300 字，最多 40 条记录");}
    });
    modal.open();
  }
  button(details,"添加记录",()=>edit());
  for(const m of rows){
    const line=details.createDiv("zd-memory-line");
    line.createEl("strong",{text:labels[m.state]+" · "+m.updatedAt.slice(0,10)});
    line.createDiv({text:m.text});
    line.createDiv({cls:"zd-brief-hint",text:m.reason});
    if(m.source && live(m)) button(line,"查看原文",()=>{if(live(m)) open(m.source!);});
    else if(m.source) line.createSpan({text:"依据待核对"});
    button(line,"修改",()=>edit(m));
    button(line,"忘记",async()=>{
      if(await confirmAction(app,{title:"忘记这条工作记忆？",message:m.text,confirmText:"忘记"}))
        await save({kind:"memory",itemId:m.id,old:m,reason:"用户忘记"});
    });
  }
}
export {applyRecord};
