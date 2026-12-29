import { Notice, type App } from "obsidian";
import type { ProjectConsoleData, ResearchQuestionItem } from "../types";
import type { Task } from "../../services/TaskSyncService";
import { projectSnapshot } from "../../services/project-snapshot";
import { formatDate } from "../../utils/date";
import { isPortableProjectPath } from "../../utils/project-path";

interface Options {
  app: App; data: ProjectConsoleData; tasks: readonly Task[]; path: string;
  kind: string; status: string; files: string[]; version?: number;
  ask?:()=>Promise<void>;
  complete:(task:Task)=>Promise<void>;
  edit: (task: Task) => void; question: (q: ResearchQuestionItem) => void;
  open: (path: string) => void; add: () => void; stages: () => void;
}

export function renderSnapshot(host: HTMLElement, o: Options) {
  const today = formatDate(new Date());
  const s = projectSnapshot(o.data,o.tasks,today);
  const panel = host.createEl("section",{cls:"zd-snapshot",attr:{"aria-label":"项目进展与行动"}});
  const header = panel.createDiv("zd-snapshot-head");
  header.createSpan({text:o.status});
  const pending=o.tasks.filter(t=>!t.completed);
  const blocked=pending.filter(t=>t.blockedBy?.length || t.state==="waiting");
  const overdue=pending.filter(t=>t.due && t.due<today);
  header.createSpan({text:`完成 ${o.tasks.length-pending.length}/${o.tasks.length} · 待办 ${pending.length}`});
  if(blocked.length) header.createSpan({text:`受阻 ${blocked.length}`});
  if(overdue.length) header.createSpan({text:`逾期 ${overdue.length}`});
  if(o.ask){
    const ask=o.ask;
    const button=header.createEl("button",{text:"问般若",attr:{type:"button",title:"在项目会话中准备提问，不自动发送"}});
    button.onclick=async()=>{
      if(button.disabled) return;
      button.disabled=true;
      try { await ask(); }
      catch { new Notice("无法准备提问，请检查般若授权、项目版本与可用标签页"); }
      finally { button.disabled=false; }
    };
  }
  const staged = o.kind === "research" || o.kind === "skill";
  if (staged) {
    const stage = header.createEl("button",{text:s.stage?.label ? "阶段 · "+s.stage.label : "阶段未记录 · 补充",attr:{type:"button"}});
    stage.onclick = o.stages;
  }
  const deadline = o.data.metadata?.deadline;
  if (s.milestone) header.createSpan({text:s.milestone.name + " · " + s.milestone.date});
  if (deadline) header.createSpan({text:(o.kind === "course" ? "考试 " : "截止 ") + deadline});
  if (!deadline && !s.milestone && !staged) header.createSpan({text:"暂无已排节点"});
  const row = (label:string,title:string,reason:string,run:()=>void,parent=panel) => {
    const button = parent.createEl("button",{cls:"zd-snapshot-row",attr:{type:"button"}});
    button.createSpan({text:label});
    const body = button.createDiv();
    body.createDiv({text:title});
    if (reason) body.createDiv({cls:"zd-brief-hint",text:reason});
    button.createSpan({text:"›"});
    button.onclick = run;
    return button;
  };
  const schedule=(t:Task,reason:string)=>[reason,
    t.startDate && t.startDate+" 开始",
    t.due && !reason.includes(t.due) && !reason.includes("今天截止") && t.due+(t.dueTime?" "+t.dueTime:"")+" 截止"
  ].filter(Boolean).join(" · ");
  for (const [i,{task,reason,conflict}] of s.actions.entries()) {
    const sub = task.subtasks?.find(t => !t.completed);
    const line=panel.createDiv("zd-snapshot-action");
    const el = row(i ? "随后" : "下一步",task.text,[schedule(task,reason),conflict ? "需协调日期" : "",sub?.text].filter(Boolean).join(" · "),()=>o.edit(task),line);
    el.dataset.taskId = task.id;
    const done=line.createEl("input",{cls:"zd-snapshot-check",attr:{type:"checkbox","aria-label":"完成 "+task.text,title:"标记完成"}});
    done.onchange=async()=>{
      if(done.disabled || !done.checked) return;
      done.disabled=true;
      try {await o.complete(task);}
      finally {done.checked=false;done.disabled=false;}
    };
  }
  if (!s.actions.length && !s.risks.length) {
    const future = o.tasks.filter(t => !t.completed && t.startDate && t.startDate > today)
      .sort((a,b)=>a.startDate!.localeCompare(b.startDate!))[0];
    if (future) row("计划中",future.text,future.startDate + " 开始",()=>o.edit(future));
    else row("下一步","添加任务","暂无待办",o.add);
  }
  const risk = blocked[0] ?? s.risks.find(t => !s.actions.some(a => a.task.id === t.id));
  if (risk) {
    const reason = risk.blockedBy?.length ? "等待 " + risk.blockedBy.join("、") :
      risk.state === "question" ? "待确认" : risk.state === "waiting" ? "等待中" :
      risk.due && risk.due < today ? "已逾期 " + risk.due : "前后安排冲突";
    row("需协调",risk.text,schedule(risk,reason),()=>o.edit(risk));
  }
  if (s.questions.length) row("待验证",s.questions[0].text,s.questions.length > 1 ? "共 " + s.questions.length + " 个未解决问题" : "",()=>o.question(s.questions[0]));
  const memories=[...(o.data.workMemory??[])].reverse().sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  for(const state of ["decision","pending"] as const){
    const item=memories.find(m=>m.state===state);
    if(!item) continue;
    const live=!item.source || (isPortableProjectPath(item.source) && item.source.endsWith(".md") && item.source.startsWith(o.path+"/") &&
      Number.isFinite(item.sourceMtime) && o.app.vault.getFileByPath(item.source)?.stat.mtime===item.sourceMtime);
    const line=panel.createDiv("zd-snapshot-memory");
    line.createEl("strong",{text:state==="decision"?"已决定":"待决定"});
    line.createSpan({text:live?item.text:"依据待核对，请查看工作记忆"});
    line.createSpan({cls:"zd-brief-hint",text:"工作记忆 · "+item.updatedAt.slice(0,10)});
  }
  if (s.lastDone) {
    const task = s.lastDone;
    row("已完成",task.text,formatDate(new Date(task.completedAt!)),()=>o.edit(task));
  }
  const paths = o.files.filter(p=>p.startsWith(o.path + "/") && p.endsWith(".md") && isPortableProjectPath(p));
  const last = o.app.workspace.getLastOpenFiles?.().find(p=>paths.includes(p));
  const resume = last && o.app.vault.getFileByPath(last);
  // A deliberate task link outranks incidental edits or unrelated recent tabs.
  const link=s.actions[0]?.task.linkedFile;
  const linkedPath=link && o.path+"/"+link;
  const linked=linkedPath && isPortableProjectPath(linkedPath) && paths.includes(linkedPath)
    ? o.app.vault.getFileByPath(linkedPath):null;
  const file = linked || resume || paths.map(p=>o.app.vault.getFileByPath(p)).find(Boolean);
  if (file) {
    const original = file.path;
    row(linked ? "任务依据" : resume ? "继续阅读" : "近期笔记",original.slice(o.path.length+1),"修改于 " + formatDate(new Date(file.stat.mtime)),()=>{
      if (file.path.startsWith(o.path+"/") && o.app.vault.getFileByPath(file.path) === file) o.open(file.path);
    });
  }
  panel.createDiv({cls:"zd-brief-hint",text:"本机分析 · 项目主页.home" +
    (o.version?" · 文件修改于 "+new Date(o.version).toLocaleString():"")});
}
