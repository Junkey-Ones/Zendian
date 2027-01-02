import type {MemorySharing} from "../services/memory-search";
import { Setting } from "obsidian";
import { globalCategories, type LocalMemory, type MemoryCenter, type LocalMemoryPage, type MemoryEdit } from "../services/memory-center";
import type { ZENdianAPIV1 } from "../services/zendian-api";

const projectCategories={
  goal:"目标",constraint:"约束",decision:"决策",risk:"风险",pending:"待解决",handoff:"交接",
};
const date=(value:string|number)=>new Date(value).toLocaleString("zh-CN",{hour12:false});

// A mounted settings panel owns its requests. No model, persistent index or session state.
export function mountMemory(host:HTMLElement, api:Pick<ZENdianAPIV1,"listProjects"|"getCapabilities">, read:MemoryCenter, sharing?:MemorySharing) {
  let generation=0, writing="";
  let sourcePaths=new Set<string>();
  let selectedId:string|null=null;
  let selected="", query="", category="";
  let rows:LocalMemory[]=[];
  const grant=()=>{
    const c=api.getCapabilities();
    return JSON.stringify([c.allowReadProject,c.scope,c.scope==="current-project"?c.currentProjectPath:null,c.allowReadNotes,c.allowManageProject]);
  };
  const render=async(message="")=>{
    const request=++generation, access=grant();
    const global=selected==="";
    const name=global?"全局记忆":"项目记忆";
    const categories:Record<string,string>=global?globalCategories:projectCategories;
    rows=[];sourcePaths.clear();writing="";
    host.empty();
    const card=host.createDiv("zd-settings-card").createDiv("zd-settings-card-body");
    const scope=new Setting(card).setName("记忆范围").setDesc(global?"授权仅限本机当前仓库。关闭不撤回已发送内容。":"项目会话只检索绑定项目，按读取权限自动向模型提供最多 2 条相关记忆。");
    const filters=card.createDiv();
    const actions=host.createDiv({attr:{"aria-live":"polite"}});
    const results=host.createDiv("zd-memory-results");
    const live=()=>request===generation&&grant()===access;
    const status=(title:string,desc:string)=>{
      results.empty();
      new Setting(results).setName(title).setDesc(desc);
    };
    let page:LocalMemoryPage|undefined;
    let form=0;

    const edit=(item?:LocalMemory,operation:"edit"|"delete"|"undo"="edit")=>{
      const save=page?.save;
      if(!live()||!page||!save||writing)return;
      const ticket=++form;
      const current=()=>ticket===form&&live();
      filters.hidden=true;results.empty();actions.empty();
      const editor=results.createDiv("zd-settings-card").createDiv("zd-settings-card-body");
      const remove=operation==="delete", undo=operation==="undo";
      const title=remove?"删除这条记忆？":undo?"撤销上次修改？":item?"编辑记忆":"新增记忆";
      new Setting(editor).setName(title).setDesc(global?"全局 · 当前仓库 · 手动确认":selected);
      let text=item?.text??"", reason=item?.reason??"", state=item?.state??(global?"preference":"goal");
      const notes=!remove&&!undo?page.sources():[];
      sourcePaths.clear();
      const outdated=item?.stale||item?.source&&!notes.some(n=>n.path===item.source&&n.mtime===item.sourceMtime);
      let source=outdated?"stale":item?.source??"";
      if(remove||undo){
        new Setting(editor).setName(remove?item!.text:page.undoLabel??"恢复修改前的记录").setDesc(remove?
          (global?"删除当前仓库的这条全局记忆，保留项目记录和已有聊天。":"仅删除此项目的这条记忆，保留来源笔记和已有聊天。"):"仅限五分钟内最近一次未被覆盖的本机操作。");
      }else{
        new Setting(editor).setName("类别").addDropdown(c=>{
          c.selectEl.setAttribute("aria-label","编辑类别");
          c.addOptions(categories).setValue(state).onChange(value=>{state=value as LocalMemory["state"];});
        });
        const field=(name:string,value:string,change:(v:string)=>void)=>new Setting(editor).setName(name).addTextArea(c=>{
          c.inputEl.rows=2;
          c.inputEl.setAttribute("aria-label",name);
          c.setValue(value).onChange(change);
        });
        field("记忆内容",text,v=>{text=v;});
        field("记录理由",reason,v=>{reason=v;});
        if(!global){
          const evidence=new Setting(editor).setName("来源笔记");
          const explain=()=>{
            const note=notes.find(n=>n.path===source);
            sourcePaths=new Set(note?[note.path]:[]);
            evidence.setDesc(source==="stale"?"原依据需核对。请重新选择笔记或明确解除关联。":note?
              "关联版本 · "+date(note.mtime):"不读取笔记正文。仅列出已授权的项目内 Markdown 笔记。");
          };
          evidence.addDropdown(c=>{
            c.selectEl.setAttribute("aria-label","来源笔记");
            if(outdated)c.addOption("stale","需核对");
            c.addOption("",item?.source||item?.stale?"解除关联":"不关联");
            for(const n of notes)c.addOption(n.path,n.path.slice(selected.length+1));
            c.setValue(source).onChange(v=>{source=v;explain();});
          });
          explain();
        }
      }
      const feedback=editor.createDiv({cls:"setting-item-description",attr:{role:"status"}});
      if(!remove&&!undo)feedback.textContent=global?"确认后保存到本仓库，内容和理由各限 300 字、单行。请勿填写密码或密钥。":"内容和理由各限 300 字、单行。授权的助手和外部工具可读取项目记忆。";
      const buttons=new Setting(editor);
      buttons.addButton(b=>b.setButtonText("取消").onClick(()=>{if(current()&&!writing)paint();}));
      buttons.addButton(b=>{
        b.setButtonText(remove?"确认删除":undo?"确认撤销":global?"确认保存":"保存记忆");
        if(remove)b.setWarning();else b.setCta();
        b.onClick(async()=>{
          if(!current()||writing||!page)return;
          let change:MemoryEdit;
          if(remove)change={itemId:item!.id,forget:true};
          else if(undo)change={undo:page.undo!};
          else{
            if([text,reason].some(v=>!v.trim()||v.length>300||/[\r\n]/.test(v))){
              feedback.textContent="请填写内容和理由，每项单行且不超过 300 字。";return;
            }
            const note=notes.find(n=>n.path===source);
            if(source&&!note){feedback.textContent="请重新选择来源或解除关联。";return;}
            change={itemId:item?.id,text:text.trim(),reason:reason.trim(),state,
              ...(note?{source:note.path,sourceMtime:note.mtime}:{})};
          }
          writing=page.home;
          b.setDisabled(true);
          for(const control of editor.querySelectorAll("textarea,select"))control.setAttribute("disabled","");
          feedback.textContent="正在保存…";
          try{
            await save(change,current);
            if(current())await render(remove?"已删除":undo?"已撤销":"已保存");
          }catch(error){
            if(!current())return;
            writing="";b.setDisabled(false);
            for(const control of editor.querySelectorAll("textarea,select"))control.removeAttribute("disabled");
            feedback.textContent=error instanceof Error?error.message:"保存失败，请重新读取";
            if(global&&!buttons.settingEl.querySelector("[data-refresh-memory]"))buttons.addButton(reload=>{
              reload.buttonEl.setAttribute("data-refresh-memory","");
              reload.setButtonText("重新读取").onClick(()=>{if(current()&&!writing)void render();});
            });
          }
        });
      });
      editor.scrollIntoView?.({block:"nearest"});
    };
    const paint=()=>{
      if(!live()||writing||!page)return;
      filters.hidden=false;
      form++;
      sourcePaths.clear();
      actions.empty();
      const toolbar=new Setting(actions).setName(message||name);
      if(page.save){
        if(page.undo)toolbar.addButton(b=>b.setButtonText("撤销上次修改").onClick(()=>edit(undefined,"undo")));
        toolbar.addButton(b=>b.setButtonText("新增记忆").setDisabled(rows.length>=40).onClick(()=>edit()));
        if(rows.length>=40)toolbar.setDesc("已达 40 条上限，请先整理。");
      }else toolbar.setDesc("当前只读，修改需要项目管理权限。");
      const needle=query.trim().toLowerCase();
      const matches=rows.filter(m=>(!category||m.state===category)&&
        [m.text,m.reason,m.source??"",categories[m.state]].some(value=>value.toLowerCase().includes(needle)));
      if(!matches.length){
        status(rows.length?"没有匹配的记忆":global?"暂无全局记忆":"此项目暂无工作记忆",
          rows.length?"试试其他关键词或类别。":global?"可手动记录工作偏好、长期约束、目标或决策。聊天、项目记录和巡检结果不会自动加入。":"任务、笔记和巡检提示不会自动列为记忆。");
        return;
      }
      results.empty();
      toolbar.setName((message?message+" · ":"")+name+" "+matches.length+" / "+rows.length);
      const body=results.createDiv("zd-settings-card").createDiv("zd-settings-card-body");
      for(const m of matches){
        const source=global?"来源 · 手动确认 · 当前仓库":m.stale?"需核对 · 依据已变化、不可用或未授权":
          m.source?"依据 · "+m.source+"（"+date(m.sourceMtime!)+"）":"未记录笔记来源";
        const desc=host.ownerDocument.createDocumentFragment();
        for(const text of ["理由 · "+m.reason,source,(global?"确认 · ":"更新 · ")+date(m.updatedAt)]){
          const line=host.ownerDocument.createElement("div");
          line.textContent=text;
          desc.append(line);
        }
        const row=new Setting(body).setName(categories[m.state]+" · "+m.text).setDesc(desc);
        if(page.save)row.addButton(b=>b.setButtonText("编辑").onClick(()=>edit(m)))
          .addButton(b=>b.setButtonText("删除").onClick(()=>edit(m,"delete")));
      }
    };
    status("正在读取可见项目…","");
    try{
      const list=await api.listProjects().catch(()=>({ok:false,data:[]}));
      if(!live())return;
      const projects=(list.ok?list.data??[]:[]).filter(p=>p.projectId&&!p.archived);
      const project=projects.find(p=>p.path===selected&&p.projectId===selectedId);

      scope.addDropdown(control=>{
        control.selectEl.setAttribute("aria-label","记忆范围");
        control.addOption("","全局");
        for(const p of projects)control.addOption(p.path,"项目 · "+p.path);
        if(!global&&!project)control.addOption(selected,"项目已不可用");
        control.setValue(selected).onChange(value=>{
          if(!live())return;
          selectedId=projects.find(p=>p.path===value)?.projectId??null;
          selected=value;query="";category="";void render();
        });
      });
      if(!global&&!project?.projectId){
        status("项目已不可用","请重新选择项目并核对当前授权范围。");
        return;
      }
      if(global&&sharing){
        const cap=api.getCapabilities();
        const paused=!cap.allowReadProject||cap.scope==="current-project";
        if(paused)scope.setDesc("全局检索已暂停。需在管家中启用读取项目并开放全库范围。本机管理不受影响。");
        for(const [channel,title,detail] of [
          ["bore","般若检索全局记忆","通用和管家对话会自动向当前模型提供最多 2 条相关记忆，也可按需查询。"],
          ["mcp","外部 MCP 检索全局记忆","连接本仓库的 MCP 客户端可按关键词读取，每次最多 3 条。"]
        ] as const){
          let prior=sharing.state(channel),syncing=false;
          const setting=new Setting(filters).setName(title).setDesc(detail);
          setting.addToggle(c=>{
            c.toggleEl.setAttribute("aria-label",title);
            c.setValue(!!prior).setDisabled(paused&&!prior).onChange(value=>{
              if(syncing||!live())return;
              try{
                if(value&&paused)throw Error();
                sharing.set(channel,prior,value);
                setting.setDesc(detail);
              }catch{setting.setDesc("授权变更未生效，请重新核对当前开关。");}
              prior=sharing.state(channel);
              syncing=true;
              try{c.setValue(!!prior).setDisabled(paused&&!prior);}finally{syncing=false;}
            });
          });
        }
      }
      new Setting(filters).setName("搜索").addText(control=>{
        control.inputEl.setAttribute("aria-label","搜索"+name);
        control.setPlaceholder("内容、理由或来源").setValue(query).onChange(value=>{query=value;paint();});
      });
      new Setting(filters).setName("类别").addDropdown(control=>{
        control.selectEl.setAttribute("aria-label","记忆类别");
        control.addOption("","全部类别").addOptions(categories).setValue(category).onChange(value=>{category=value;paint();});
      });
      status("正在读取"+name+"…","");
      const data=await read(global?{kind:"global"}:
        {kind:"project",projectPath:project!.path,expectedProjectId:project!.projectId!});
      if(!live())return;
      page=data;
      rows=data.rows.sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
      paint();
    }catch{
      if(live()){
        filters.empty();
        status("暂时无法读取",global?"请检查全局记忆文件的版本、格式和访问权限。原文件未被覆盖。":"项目或授权可能已变化，请重新选择范围。");
        new Setting(results).addButton(b=>b.setButtonText("重新读取").onClick(()=>{if(live())void render();}));
      }
    }
  };
  void render();
  return {
    invalidate(path?:string){
      if(path&&(!selected||writing===path))return;
      if(path&&!path.endsWith(".home")&&!sourcePaths.has(path)&&!rows.some(m=>m.source===path))return;
      generation++;rows=[];sourcePaths.clear();writing="";host.empty();
      new Setting(host).setName("资料或权限已变化").addButton(b=>b.setButtonText("重新读取").onClick(()=>{
        selected="";selectedId=null;query="";category="";void render();
      }));
    },
    dispose(){generation++;rows=[];sourcePaths.clear();writing="";host.empty();},
  };
}
