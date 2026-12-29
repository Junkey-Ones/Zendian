import {prepareAnalysis,currentRoute,sendAnalysis,endpoint,type AnalysisRequest} from "../../services/messages-analysis";
import {findProjectHomeFile} from "../services/ProjectHomeFileResolver";
import {boundedAnalysis} from "../../services/analysis-budget";
import { planningDeadline } from "../../services/task-flow";
import { Modal, Notice, type App } from "obsidian";

import { planWeek, type ProjectBrief } from "../../services/assistant-brief";
import type { Task } from "../../services/TaskSyncService";
import { formatDate } from "../../utils/date";

interface Review {
  app: App;
  plan: ReturnType<typeof planWeek<Task>>;
  briefs: ProjectBrief[];
  active: () => boolean;
  edit: (task: Task, day?: string) => void;
}

/** Only resolve references against this prompt's snapshot, never by title or model-provided path. */
export function reviewRows(reply: string, tasks: Task[], week: Review["plan"]["week"]) {
  const rows: unknown = JSON.parse(reply);
  if (!Array.isArray(rows) || !rows.length || rows.length > 3) throw Error("需要 1 至 3 项建议");
  const seen = new Set<number>();
  return rows.map(row => {
    if(!row||typeof row!=="object"||Object.keys(row).some(k=>!["ref","reason","day"].includes(k))) throw Error("未知排期字段");
    const ref = row?.ref;
    if (!Number.isInteger(ref) || ref < 1 || ref > tasks.length || seen.has(ref) ||
      typeof row.reason !== "string" || !row.reason.trim() || row.reason.length > 180) throw Error("任务编号或理由无效");
    seen.add(ref);
    const task = tasks[ref - 1];
    const day = row.day;
    const limit = planningDeadline(task).day;
    if (day != null && (task.startDate || !week.some(d => d.day === day && !d.unavailable) ||
        (limit && day > limit))) throw Error("建议日期与任务期限、已有排期或不可用日期冲突");
    return { task, day: day ?? undefined, reason: row.reason.trim() };
  });
}

export function openWeekReview({ app, plan, briefs, active, edit }: Review) {
  if (!active()) return void new Notice("请授权跨项目读取并刷新主页");
  const tasks = plan.ranked.slice(0, 30);
  const paths=Array.from(new Set([...tasks.map(t=>t.projectPath),...briefs.map(b=>b.projectPath)]));
  const alias=(path:string)=>"P"+(paths.indexOf(path)+1);
  const versions=paths.map(p=>{const file=findProjectHomeFile(app,p);return {file,mtime:file?.stat.mtime};});
  const data = {
    versions:versions.map(v=>v.mtime),
    week: plan.week,
    tasks: tasks.map((t, i) => ({ ref: i + 1, project: alias(t.projectPath), title: t.text.slice(0, 200),
      priority: t.priority, start: t.startDate, due: t.due, time: t.dueTime, chainLimit: t.chainLimit && {day:t.chainLimit.day,time:t.chainLimit.time,kind:t.chainLimit.kind} })),
    briefs: briefs.map(({projectPath, progress, blocker, next}) => ({ project:alias(projectPath), progress, blocker, next })),
  };
  const controller = new AbortController();
  const modal = new Modal(app);
  modal.onClose = () => controller.abort();
  modal.modalEl.addClass("zendian-shared-modal");
  const host = modal.contentEl;
  host.createEl("h2", {text: "跨项目排期"});
  host.createEl("p", {text: `本次包含 ${tasks.length} 项候选任务、七天负载和 ${briefs.length} 份简报。请核对预览。只有隔离分析接口可直接发送。`});
  const preview = host.createEl("details");
  preview.createEl("summary", {text: "核对项目与任务"});
  const shown=preview.createEl("pre",{cls:"zd-confirm-message"});
  let request:AnalysisRequest|undefined;
  let direct=false;
  const input = host.createEl("textarea", {cls: "zd-ai-textarea", attr: {rows:"3", placeholder:"补充安排，例如周三下午有课，周五必须交图", "aria-label":"补充安排"}});
  const send = host.createEl("button", {cls:"mod-cta", text:"生成发送预览"});
  const result = host.createDiv();
  const valid=()=>!controller.signal.aborted && active() && formatDate(new Date())===plan.week[0].day &&
    versions.every(({file,mtime},i)=>!!file && file.stat.mtime===mtime && findProjectHomeFile(app,paths[i])===file);
  input.oninput=()=>{direct=false;request=undefined;shown.empty();send.setText("生成发送预览");result.empty();};
  send.onclick=async()=>{
    if(send.disabled||!valid()) return void new Notice("请检查授权和项目版本，刷新后再试");
    send.disabled=input.disabled=true;
    try{
      if(!request){
        request=await prepareAnalysis(app,"week",{...data,constraints:input.value.slice(0,1000)});
        if(!valid()) throw Error("来源已变化");
        shown.setText(request.envelope.text);
        preview.open=true;
        direct=request.direct;
        send.setText(request.config?"确认发送至官方 API（可能计费）":direct?"确认发送隔离请求":"复制预览");
        if(request.config) result.setText(endpoint+" · "+request.config.model+" · 官方 API 单独计费");
        if(!direct) result.setText("当前接口无法保证隔离，已停用直接发送。");
        return;
      }
      const prepared=request;
      const {envelope}=prepared;
      const matches=()=>valid() && request===prepared && currentRoute(app,prepared) && shown.textContent===envelope.text;
      if(!matches()) throw Error("预览已变化");
      if(!direct){
        await navigator.clipboard.writeText(envelope.text);
        result.setText("已复制，未调用模型");
        return;
      }
      if(!currentRoute(app,prepared)) throw Error("隔离接口不可用，未发送");
      result.setText("正在核对排期…");
      const answer=await boundedAnalysis(app,envelope.text,controller.signal,matches,
        signal=>sendAnalysis(app,prepared,signal,matches),text=>reviewRows(text,tasks,plan.week),envelope.hash);
      const rows = reviewRows(answer, tasks, plan.week);
      result.empty();
      for (const {task, day, reason} of rows) {
        const line = result.createDiv("zd-brief-plan");
        const copy = line.createDiv();
        copy.createEl("strong", {text: task.text});
        copy.createDiv({cls:"zd-brief-hint", text:task.projectPath + (task.due ? " · 截止 " + task.due : "")});
        copy.createDiv({text:reason});
        line.createEl("button", {cls:"zd-brief-link",text:day ? "拟排 " + day.slice(5) : "查看任务"}).onclick = () => {
          if (!valid()) return void new Notice("排期依据已变化，请重新规划");
          modal.close();
          edit(task, day);
        };
      }
    } catch (e) {
      if (!controller.signal.aborted) result.setText(e instanceof SyntaxError ? "回复格式不完整，请查看 Claudian 会话" : String(e));
    } finally {send.disabled=input.disabled=false;}
  };
  modal.open();
}
