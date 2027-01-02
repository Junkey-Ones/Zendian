import {digest} from "../../services/analysis-envelope";
import {boundedAnalysis,dailyLimit,usage} from "../../services/analysis-budget";
import type { ContentPanels } from "../../ui/popout-form";
import { createContentPanel, panelSection } from "../../ui/content-panel";
import { Notice, type App } from "obsidian";
import { validateNextAction, workDelta, hasStoredBrief, planningContext, readBrief, saveBrief, validateBrief, type ProjectBrief } from "../../services/assistant-brief";
import {prepareAnalysis,currentRoute,sendAnalysis,endpoint} from "../../services/messages-analysis";
import type { Task } from "../../services/TaskSyncService";
import type { ProjectConsoleData } from "../types";
import { formatDate, formatRelativeTime } from "../../utils/date";
import { isPortableProjectPath } from "../../utils/project-path";

interface BriefOptions {
  model?:string; reminder?:boolean; homeVersion?:number;
  app: App;
  data: ProjectConsoleData;
  path: string;
  files: string[];
  tasks: readonly Task[];
  panels: ContentPanels;
  newWindow: () => boolean;
  authorized: (preview?: HTMLElement) => boolean;
  refresh: () => void;
  schedule: (brief: ProjectBrief) => void;
  open: (path: string) => void;
}

function action(host: HTMLElement, text: string, run: () => void) {
  const button = host.createEl("button", { text, cls: "zd-brief-link", attr: { type: "button" } });
  button.onclick = run;
  return button;
}

function detail(host: HTMLElement, label: string, text: string) {
  const line = host.createDiv("zd-brief-line");
  line.createSpan({ text: label });
  line.createDiv({ text });
}

async function openAnalysis(options: BriefOptions, trigger: HTMLButtonElement) {
  const { app, path, data, tasks, files } = options;
  if (!options.authorized()) return void new Notice("请在「兼容 → AI 接口」授权读取笔记，并保持项目打开");
  const model=options.model ? JSON.parse(options.model) as {model:string;provider:string}:undefined;
  const sources: {path: string; mtime: number; excerpt: string; hash:string; truncated: boolean}[] = [];
  const day=formatDate(new Date());
  const terms=[...new Set([...tasks.filter(t=>!t.completed).slice(0,6).map(t=>t.text),
    ...(data.researchQuestions??[]).filter(q=>q.status==="open").map(q=>q.text)]
    .flatMap(s=>s.match(/[a-zA-Z0-9]{3,}|[一-龥]{2,4}/g)??[]))].slice(0,24);
  const score=(text:string)=>terms.reduce((n,t)=>n+Number(text.includes(t)),0);
  const delta=workDelta(app,data,tasks,path);
  const linked=new Set(tasks.filter(t=>!t.completed && t.linkedFile).map(t=>path+"/"+t.linkedFile));
  const candidates=files.filter(p=>isPortableProjectPath(p)&&p.startsWith(path+"/")&&p.endsWith(".md")&&
    !/(密钥|密码|凭据|secret|credential|password|private.key)/i.test(p)).slice(0,80).map(p=>{
      const file=app.vault.getFileByPath(p);
      const meta=file && app.metadataCache?.getFileCache(file);
      return {p,rank:(linked.has(p)?100:0)+score([p.slice(path.length),...meta?.tags?.map(t=>t.tag)??[],...meta?.links?.map(l=>l.link)??[]].join(" "))};
    }).sort((a,b)=>b.rank-a.rank);
  for (const {p} of candidates.slice(0, 5)) {
    if(!options.authorized()) return;
    const f = app.vault.getFileByPath(p);
    if (!f || f.stat.size > 500000) continue;
    const mtime = f.stat.mtime;
    const text = await app.vault.read(f);
    if (!options.authorized() || f.path !== p || f.stat.mtime !== mtime) return void new Notice("材料或授权已变化，请重新分析");
    const body=text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,"");
    if(!body.trim() || /PRIVATE KEY|(?:api[_-]?key|password|token|密码|密钥)\s*[:=：]|sk-[\w-]{16,}/i.test(body)) continue;
    const hit=terms.map(t=>body.indexOf(t)).filter(i=>i>=0).sort((a,b)=>a-b)[0];
    const start=Math.max(0,(hit??0)-240);
    sources.push({ path: p, mtime, hash:await digest(text), truncated: start > 0 || body.length > 1100, excerpt: body.slice(start,start+1100) });
  }
  if (!sources.length) return void new Notice("没有可供分析的 Markdown 笔记，请先添加项目记录");
  if (!trigger.isConnected || !options.authorized()) return;
  const context=planningContext(data);
  const request=await prepareAnalysis(app,"project",{
    day,project:"P1",status:context.status,deadline:context.deadline,stages:context.stages,
    questions:context.questions,milestones:context.timeline,memory:context.memory,
    changes:delta.changes,homeVersion:options.homeVersion,
    tasks:tasks.slice(0,30).map(({text,completed,startDate,due,priority,state,blockedBy},i)=>
      ({ref:i+1,text:text.slice(0,150),completed,startDate,due,priority,state,blockedBy})),
    sources:sources.map(({mtime,hash,excerpt},i)=>({ref:"S"+(i+1),mtime,hash,excerpt})),
  },model);
  const {direct,envelope,config}=request;
  const prompt=envelope.text;
  const controller = new AbortController();
  let previewRoot: HTMLElement | undefined;
  const valid = () => trigger.isConnected && currentRoute(app,request) && !controller.signal.aborted && day===formatDate(new Date()) && options.authorized(previewRoot) && sources.every(s => app.vault.getFileByPath(s.path)?.stat.mtime === s.mtime);
  const unchanged=async()=>{
    for(const s of sources){
      if(!valid()) return false;
      const f=app.vault.getFileByPath(s.path);
      if(!f||f.stat.size>500000||await digest(await app.vault.read(f))!==s.hash) return false;
    }
    return valid();
  };
  if(!valid()) return;
  const title = "项目简报";
  await options.panels.open(app, {
    key: "brief:" + data.projectId, title, trigger, newWindow: options.newWindow(),
    size: { width: 580, height: 660 },
    onClose: () => {
      controller.abort();
      const doc = trigger.ownerDocument;
      if (!doc || previewRoot?.ownerDocument === doc) return;
      // Detaching a popout can reset focus after ContentPanels has returned it.
      doc.defaultView?.setTimeout(() => {
        if (trigger.isConnected && doc.activeElement === doc.body && !doc.querySelector(".modal")) {
          trigger.focus({ preventScroll: true });
        }
      }, 120);
    },
    render(root, close) {
      previewRoot = root;
      const { panel, main: el, actions } = createContentPanel(root, { title, subtitle: data.name, icon: "file-search", actions: true });
      panel.addClass("zd-analysis");
      const scope = panelSection(el, "本次材料", "files");
      scope.createDiv({ cls: "zd-panel-caption", text: path + " · 来源清单仅供本机核对" });
      scope.createDiv({ text: "项目上下文、" + Math.min(tasks.length, 30) + " 项任务、" + sources.length +
        " 篇笔记摘录。每篇最多 1100 字符，正文可能含链接或路径。预览不会发送，保存不会创建任务。" });
      sources.forEach((source, index) => {
        const row = scope.createEl("details");
        row.createEl("summary", { text: "S" + (index + 1) + " · " + source.path.slice(path.length + 1) +
          " · " + source.excerpt.length + " 字符" + (source.truncated ? "（已截取）" : "") });
        row.createDiv({ cls: "zd-analysis-excerpt", text: source.excerpt });
      });
      const preview = el.createEl("details");
      preview.createEl("summary", { text: "核对完整请求 · " + prompt.length + " 字符" });
      const shown = preview.createEl("pre", { text: prompt });
      const matches = () => shown.textContent === prompt && valid();
      const status = el.createDiv({ cls: "zd-panel-caption", attr: { role: "status" } });
      const buttons = el.createDiv("zd-analysis-actions");
      let send: HTMLButtonElement | undefined;
      let busy = false;
      let attempted = false;
      if (direct) {
        const meter=usage(app);
        status.setText("今日已请求 "+meter.calls+"/"+dailyLimit+" 次 · "+prompt.length+" 字符 · "+(config?endpoint+" · "+config.model+" · 官方 API 单独计费":envelope.model)+"。关闭不能保证免除费用。");
        send = action(buttons, config?"确认发送至官方 API（可能计费）":"发送给 Claudian 分析", async () => {
          if (!send || send.disabled || busy || input.value) return;
          attempted = busy = true;
          send.disabled = true;
          save.disabled = true;
          resultPanel.empty();
          input.value = "";
          input.disabled = true;
          status.setText("正在核对来源并等待隔离分析结果…");
          try {
            if(!matches()||!currentRoute(app,request)||!await unchanged()) throw Error("预览、隔离接口或来源已变化，请重新打开");
            const reply=await boundedAnalysis(app,prompt,controller.signal,matches,
              signal=>sendAnalysis(app,request,signal,matches,model),answer=>parse(answer),envelope.hash);
            if(!matches()||!await unchanged()) throw Error("来源已变化，已丢弃回复");
            input.value = reply;
            show();
            status.setText("已收到回复，请核对建议与依据后保存。");
          } catch (err) {
            if (!controller.signal.aborted) status.setText(err instanceof Error ? err.message : "请检查 Claudian 会话");
          } finally {
            busy = false;
            input.disabled = false;
          }
        });
        send.removeClass("zd-brief-link");
      } else status.setText("未检测到可用的隔离分析接口。仅支持手动复制预览、粘贴结果，不会创建聊天会话。");
      action(buttons, "复制预览", async () => {
        if (!matches()||!await unchanged()) return void new Notice("材料、授权或项目已变化");
        try { await navigator.clipboard.writeText(prompt); new Notice("已复制分析材料"); }
        catch { new Notice("无法访问剪贴板，请展开材料手动复制"); }
      }).removeClass("zd-brief-link");
      const raw = el.createEl("details");
      raw.createEl("summary", { text: "手动粘贴或查看 JSON" });
      raw.open = !direct;
      const input = raw.createEl("textarea", { cls: "zd-ai-textarea", attr: { rows: "5", placeholder: "将 AI 返回的简报 JSON 粘贴到这里", "aria-label": "简报 JSON" } });
      const resultPanel = el.createDiv();
      const parse = (answer=input.value) => {
        if(answer.length>6000) throw Error("简报过长");
        if (!valid()) throw Error("材料、授权或项目已变化");
        const draft=JSON.parse(answer);
        if(!draft || typeof draft!=="object" || Object.keys(draft).some(k=>
          !["ref","progress","blocker","next","reason","source","suggestedDate"].includes(k)) ||
          ["progress","blocker","next","reason"].some(k=>typeof draft[k]!=="string"||draft[k].length>120) ||
          (draft.suggestedDate!==undefined && typeof draft.suggestedDate!=="string") ||
          draft.ref!==envelope.ref) throw Error("简报字段或材料编号不匹配");
        const source=sources.find((_,i)=>draft.source==="S"+(i+1));
        if(!source) throw Error("引用编号无效");
        const brief=validateBrief(app,{...draft,projectPath:path,expectedProjectId:data.projectId,source:source.path});
        if (!sources.some(s => s.path === brief.source && s.mtime === brief.sourceMtime)) throw Error("引用不在本次材料中或已更新");
        validateNextAction(brief,tasks,day);
        brief.baseline=delta.baseline;
        brief.sources=sources.map(({path,mtime})=>({path,mtime}));
        return brief;
      };
      const show = () => {
        resultPanel.empty();
        save.disabled = true;
        if (!input.value) return;
        try {
          const b = parse();
          detail(resultPanel, "进展", b.progress);
          detail(resultPanel, "问题", b.blocker);
          detail(resultPanel, "建议", b.next + " " + (b.suggestedDate || ""));
          detail(resultPanel, "依据", b.reason + " · " + b.source);
          save.disabled = false;
        } catch (e) { raw.open = true; resultPanel.setText(e instanceof SyntaxError ? "等待完整的 JSON 简报" : String(e)); }
      };
      input.oninput = () => {
        if (send) send.disabled = attempted || !!input.value;
        show();
      };
      action(actions!, "取消", close).removeClass("zd-brief-link");
      const save = action(actions!, "保存到本机项目主页", async () => {
        if (busy || save.disabled) return;
        save.disabled = busy = true;
        const snapshot = input.value;
        input.disabled = true;
        try {
          if(!matches()||!await unchanged()) throw Error("来源已变化，请重新打开");
          if (snapshot !== input.value) throw Error("简报已更改，请重新核对");
          const brief = parse();
          saveBrief(app, brief.expectedProjectId, brief);
          close();
          options.refresh();
        } catch (error) {
          busy = input.disabled = false;
          if (controller.signal.aborted) return;
          show();
          new Notice("未保存：" + (error instanceof Error ? error.message : "请检查简报格式"));
        }
      });
      save.removeClass("zd-brief-link");
      save.addClass("mod-cta");
      save.disabled = true;
      const first = scope.querySelector("summary");
      first?.focus({ preventScroll: true });
      const doc = root.ownerDocument;
      doc?.defaultView?.setTimeout(() => {
        if (!controller.signal.aborted && first?.isConnected && doc.activeElement === doc.body) {
          first.focus({ preventScroll: true });
        }
      }, 120);
    },
  });
}

export function renderAssistantBrief(host: HTMLElement, options: BriefOptions) {
  const { app, data, tasks, path } = options;
  if (!data.projectId || data.archived) return;
  const brief = readBrief(app, path, data.projectId);
  const stale = !brief && hasStoredBrief(app,data.projectId);
  if(stale && options.reminder && options.authorized()){
    const key="zendian:review:"+data.projectId,day=formatDate(new Date());
    if(app.loadLocalStorage(key)!==day){
      app.saveLocalStorage(key,day);
      new Notice(data.name+" · 简报依据有变化，可在概览中复核");
    }
  }
  const panel = host.createEl("details", { cls: "zd-project-brief" });
  panel.open = !!brief;
  const header = panel.createEl("summary");
  header.createEl("strong", { text: "AI 简报" });
  header.createSpan({text: brief ? formatRelativeTime(brief.acceptedAt) : stale ? "依据已变化 · 待更新" : "按需分析项目资料"});
  if (brief) {
    detail(panel, "进展", brief.progress);
    detail(panel, "问题", brief.blocker);
    detail(panel, "建议", brief.next);
    const feedback=(state:ProjectBrief["feedback"])=>{
      const active=readBrief(app,path,brief.expectedProjectId);
      if(active?.acceptedAt!==brief.acceptedAt) return options.refresh();
      saveBrief(app,brief.expectedProjectId,{...active,feedback:state});
      options.refresh();
    };
    detail(panel, "依据", brief.reason);
    action(panel, "查看原文 · " + brief.source.split("/").pop(), () => { const active = readBrief(app,path,data.projectId); if (active?.acceptedAt === brief.acceptedAt) options.open(active.source); else options.refresh(); });
    if(brief.feedback) action(panel,brief.feedback==="later"?"已稍后 · 恢复建议":"不相关 · 恢复建议",()=>feedback(undefined));
    else {
      action(panel,"稍后",()=>feedback("later"));
      action(panel,"不相关",()=>feedback("dismissed"));
    }
    if (!brief.feedback && !tasks.some(t => t.text.trim() === brief.next)) {
      action(panel, "拟定任务 " + (brief.suggestedDate || ""), () => {
        if (readBrief(app, path, data.projectId)?.acceptedAt !== brief.acceptedAt) return void new Notice("依据已变化，请重新分析");
        options.schedule(brief);
      });
    }
    action(panel, "移除简报", () => { saveBrief(app, brief.expectedProjectId, null); options.refresh(); });
  }
  if(stale) action(panel,"清除旧简报",()=>{saveBrief(app,data.projectId!,null);options.refresh();});
  const analyze = action(panel, brief ? "重新分析" : "用 AI 分析项目", () => {
    if (analyze.disabled) return;
    analyze.disabled = true;
    void openAnalysis(options, analyze).catch(e => new Notice(e instanceof Error && /^分析材料|^材料中/.test(e.message)
      ? e.message : "无法读取分析材料，请检查笔记和权限")).finally(() => { analyze.disabled = false; });
  });
}
