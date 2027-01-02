import {messagesSettings} from "./MessagesSettings";
/**
 * AiBridgePanel — Claudian 适配与受控操作预览双栏组件（对照稿 21）
 *
 * 复用于设置页「AI 接口」与项目控制台顶栏「AI 助手」弹窗。
 */

import { getIcon, Notice, type App } from "obsidian";
import type { AiBridgeScope, AiBridgeSettings } from "../../types/settings.types";
import type { Task, TaskSyncService } from "../../services/TaskSyncService";
import {
  previewProjectTagChanges,
  type ProjectTagPlan,
} from "../services/project-tag-service";
import {
  analysisModels,
  buildProjectContextPrompt,
  executeAiCommandPlan,
  openClaudianDraft,
  parseAiCommand,
  probeClaudianBridge,
  type AiCommandPlan,
  type AiProjectOption,
} from "../../services/claudian-bridge-service";

export interface AiBridgePanelOptions {
  app: App;
  settings: AiBridgeSettings;
  projects: AiProjectOption[];
  currentProject?: AiProjectOption | null;
  currentProjectTasks?: readonly Task[];
  currentProjectFiles?: readonly { name: string; path: string }[];
  taskSyncService: Pick<TaskSyncService, "getTasks" | "addTask">;
  onUpdateSettings: (next: AiBridgeSettings) => Promise<void> | void;
  onExecuted?: () => Promise<void> | void;
}

const PRIORITY_LABELS: Record<"urgent" | "high" | "medium" | "low", string> = {
  urgent: "紧急",
  high: "高",
  medium: "普通",
  low: "低",
};

function appendIcon(el: HTMLElement, name: string): void {
  const icon = getIcon(name);
  if (icon) el.appendChild(icon);
}

export function renderAiBridgePanel(container: HTMLElement, options: AiBridgePanelOptions): void {
  container.empty();
  const root = container.createDiv({ cls: "zd-ai-panel" });

  let settings: AiBridgeSettings = { ...options.settings };
  let probe = probeClaudianBridge(options.app);
  let draftInput = "";
  /** 仅记录用户显式手动选择的项目，绝不默认填为 currentProject 以免绕过消歧 */
  let manualProjectPath: string | null = null;
  let executing = false;
  let scanningTags = false;
  let tagPlanPreview: ProjectTagPlan | null = null;
  let tagPlanKey = "";
  let activeRequestId: string | null = null;
  let lastResult: { ok: boolean; text: string } | null = null;

  const getTagPlanKey = (plan: AiCommandPlan): string => {
    if (plan.kind !== "maintain-tags" || !plan.project) return "";
    return `${plan.project.path}::+${plan.addTag || ""}::-${plan.removeTag || ""}`;
  };

  const getPlan = (): AiCommandPlan => {
    const plan = parseAiCommand(draftInput, options.projects, {
      currentProject: options.currentProject ?? null,
      settings,
    });
    if ((plan.kind === "create-task" || plan.kind === "maintain-tags") && manualProjectPath) {
      const picked = options.projects.find((p) => p.path === manualProjectPath) ?? null;
      if (picked) {
        plan.project = picked;
        plan.ambiguousProjects = [];
        plan.targetFileLabel =
          plan.kind === "create-task" ? `${picked.path}/项目主页.home` : `${picked.path}/*.md (YAML tags)`;
        plan.warnings = plan.warnings.filter(
          (w) => !w.includes("未自动匹配") && !w.includes("候选项目") && !w.includes("手动选择所属项目"),
        );
      }
    }
    return plan;
  };

  const render = (): void => {
    root.empty();

    // ── 左栏：Claudian 适配与权限边界 ──
    const leftCard = root.createDiv({ cls: "zd-ai-card" });
    const leftHead = leftCard.createDiv({ cls: "zd-ai-card__head" });
    leftHead.createEl("h3", { cls: "zd-ai-card__title", text: "Claudian 适配" });

    const checkBtn = leftHead.createEl("button", {
      cls: "zd-ai-btn zd-ai-btn--ghost",
      attr: { type: "button" },
    });
    const checkIcon = checkBtn.createSpan({ cls: "zd-ai-btn__icon" });
    appendIcon(checkIcon, "refresh-cw");
    checkBtn.createSpan({ text: "检查连接" });
    checkBtn.addEventListener("click", () => {
      probe = probeClaudianBridge(options.app);
      new Notice(
        probe.status === "ready"
          ? `Claudian API v${probe.apiVersion} 已连接就绪`
          : probe.status === "unauthorized"
            ? "检测到 Claudian，请在 Claudian 设置中开启插件 API 授权"
            : probe.status === "no-api"
              ? "已检测到 Claudian，未暴露实验性 API"
              : "未检测到已启用的 Claudian 插件",
      );
      render();
    });

    // 连接状态行
    const statusRow = leftCard.createDiv({ cls: "zd-ai-status" });
    const badgeTone =
      probe.status === "ready"
        ? "is-ready"
        : probe.status === "unauthorized" || probe.status === "no-api"
          ? "is-warn"
          : "is-off";
    const badgeLabel =
      probe.status === "ready"
        ? `已连接 · API v${probe.apiVersion}`
        : probe.status === "unauthorized"
          ? "待授权 · API v" + (probe.apiVersion || "1")
          : probe.status === "no-api"
            ? "已安装 · 无 API"
            : "未连接";
    statusRow.createSpan({ cls: `zd-ai-badge ${badgeTone}`, text: badgeLabel });
    if (probe.pluginVersion) {
      statusRow.createSpan({ cls: "zd-ai-ver", text: `realclaudian ${probe.pluginVersion}` });
    }
    leftCard.createEl("p", { cls: "zd-ai-desc", text: probe.detail });

    // 授权范围下拉
    const scopeRow = leftCard.createDiv({ cls: "zd-ai-row" });
    scopeRow.createSpan({ cls: "zd-ai-row__label", text: "授权范围" });
    const scopeSelect = scopeRow.createEl("select", {
      cls: "zd-ai-select",
      attr: { "aria-label": "AI 授权范围" },
    });
    const scopes: Array<{ value: AiBridgeScope; label: string }> = [
      { value: "current-project", label: "仅当前项目" },
      { value: "all-projects", label: "全部项目" },
      { value: "readonly", label: "只读模式" },
    ];
    for (const sc of scopes) {
      const opt = scopeSelect.createEl("option", { value: sc.value, text: sc.label });
      if (sc.value === settings.scope) opt.selected = true;
    }
    scopeSelect.addEventListener("change", () => {
      settings = { ...settings, scope: scopeSelect.value as AiBridgeScope, allowReadNotes: false, allowEditNotes: false };
      void options.onUpdateSettings(settings);
      render();
    });

    // 读取正文与写入分别授权，默认关闭。
    const permList = leftCard.createDiv({ cls: "zd-ai-perms" });
    const toggleRows: Array<{
      label: string;
      hint: string;
      checked: boolean;
      disabled?: boolean;
      onToggle: (v: boolean) => void;
    }> = [
      {
        label: "读取项目资料",
        hint: "读取项目摘要、任务、交付与统计报告",
        checked: settings.allowReadProject,
        onToggle: (v) => {
          settings = { ...settings, allowReadProject: v, allowManageProject:false, allowReadNotes: false, allowEditNotes: false };
          void options.onUpdateSettings(settings);
          render();
        },
      },
      {
        label: "旧版独立简报（回退）",
        hint: "仅在需要恢复旧项目简报与周计划时开启。配置和历史保留，不自动发送材料。",
        checked: settings.legacyBriefEnabled === true,
        onToggle: value => {
          settings={...settings,legacyBriefEnabled:value};
          void options.onUpdateSettings(settings);
          render();
        },
      },
      {
        label: "每日复盘提醒",
        disabled: !settings.legacyBriefEnabled,
        hint: "打开项目时提醒核对过期简报，每个项目每天一次，不会自动发送材料",
        checked: !!settings.reviewReminder,
        onToggle: v=>{ settings={...settings,reviewReminder:v};void options.onUpdateSettings(settings);render(); },
      },
      {
        label: "管理项目和记录",
        hint: "般若可按模式新建、编辑属性和维护记录。登记和归档需确认，新建和登记仅限全项目授权的全局或管家会话",
        checked: !!settings.allowManageProject && settings.scope !== "readonly" && settings.allowReadProject,
        disabled: settings.scope === "readonly" || !settings.allowReadProject,
        onToggle: v => {
          settings = { ...settings, allowManageProject: v };
          void options.onUpdateSettings(settings);
          render();
        },
      },
      {
        label: "管理任务",
        hint: "创建、修改、完成或重新打开任务，外部写入逐次确认",
        checked: settings.allowManageTasks && settings.scope !== "readonly",
        disabled: settings.scope === "readonly",
        onToggle: (v) => {
          settings = { ...settings, allowManageTasks: v };
          void options.onUpdateSettings(settings);
          render();
        },
      },
      {
        label: "读取笔记与文件目录",
        hint: settings.scope === "current-project" ? "仅当前项目的文件和正文" : "包含项目外的全库可见文件名、笔记正文与双链",
        checked: !!settings.allowReadNotes && settings.allowReadProject,
        disabled: !settings.allowReadProject,
        onToggle: (v) => {
          settings = { ...settings, allowReadNotes: v, allowEditNotes: false };
          void options.onUpdateSettings(settings);
          render();
        },
      },
      {
        label: "编辑 Markdown 笔记",
        hint: "允许新建、追加和精确替换，逐次确认，禁止删除文件",
        checked: !!settings.allowEditNotes && !!settings.allowReadNotes && settings.allowReadProject && settings.scope !== "readonly",
        disabled: !settings.allowReadNotes || !settings.allowReadProject || settings.scope === "readonly",
        onToggle: (v) => {
          settings = { ...settings, allowEditNotes: v };
          void options.onUpdateSettings(settings);
          render();
        },
      },
    ];

    for (const item of toggleRows) {
      const row = permList.createDiv({ cls: "zd-ai-perm-row" });
      const copy = row.createDiv({ cls: "zd-ai-perm-copy" });
      copy.createSpan({ cls: "zd-ai-perm-label", text: item.label });
      copy.createSpan({ cls: "zd-ai-perm-hint", text: item.hint });
      const toggle = row.createEl("input", {
        cls: "zd-ai-switch",
        attr: { type: "checkbox", "aria-label": item.label },
      });
      toggle.checked = item.checked;
      toggle.disabled = Boolean(item.disabled);
      toggle.addEventListener("change", () => item.onToggle(toggle.checked));
    }

    if (settings.legacyBriefEnabled) {
      messagesSettings(options.app,permList,render);
      const modelRow=permList.createDiv("zd-ai-perm-row");
      const modelCopy=modelRow.createDiv("zd-ai-perm-copy");
      modelCopy.createSpan({cls:"zd-ai-perm-label",text:"项目简报模型"});
      const picker=modelCopy.createEl("select",{cls:"zd-ai-select",attr:{"aria-label":"项目简报模型"}});
      picker.createEl("option",{text:"Claudian 默认模型",value:""});
      if(settings.briefModel) picker.createEl("option",{text:settings.briefModel,value:settings.briefModel}).selected=true;
      picker.onchange=()=>{settings={...settings,briefModel:picker.value};void options.onUpdateSettings(settings);};
      const discover=modelRow.createEl("button",{text:"读取可用模型",attr:{type:"button"}});
      discover.onclick=async()=>{
        try {
          const models=await analysisModels(options.app);
          if(!models.length) return void new Notice("未读取到 Claudian 可用模型");
          for(const m of models){
            const value=JSON.stringify(m);
            if(!Array.from(picker.options).some(x=>x.value===value)) picker.createEl("option",{text:m.provider+" · "+m.model,value});
          }
        }catch{new Notice("请检查 Claudian API 授权");}
      };
    }
    // 永久禁止行：删除文件
    const dangerRow = permList.createDiv({ cls: "zd-ai-perm-row is-locked" });
    const dangerCopy = dangerRow.createDiv({ cls: "zd-ai-perm-copy" });
    dangerCopy.createSpan({ cls: "zd-ai-perm-label", text: "删除文件" });
    dangerCopy.createSpan({ cls: "zd-ai-perm-hint", text: "安全红线，无法开启" });
    dangerRow.createSpan({ cls: "zd-ai-badge is-danger", text: "永久禁止" });

    // 发送上下文到 Claudian 草稿箱
    const contextTarget = options.currentProject ?? options.projects.find((p) => !p.archived) ?? options.projects[0];
    if (contextTarget) {
      const sendBox = leftCard.createDiv({ cls: "zd-ai-draft-action" });
      const sendBtn = sendBox.createEl("button", {
        cls: "zd-ai-btn zd-ai-btn--secondary",
        attr: { type: "button" },
      });
      const sendIcon = sendBtn.createSpan({ cls: "zd-ai-btn__icon" });
      appendIcon(sendIcon, "sparkles");
      sendBtn.createSpan({
        text: `向 Claudian 预填「${contextTarget.name}」上下文草稿`,
      });
      sendBtn.disabled = !settings.allowReadProject || probe.status !== "ready";
      if (!settings.allowReadProject) {
        sendBtn.title = "请先开启「读取项目资料」权限";
      } else if (probe.status !== "ready") {
        sendBtn.title = probe.detail;
      }
      sendBtn.addEventListener("click", () => {
        void (async () => {
          const tasks =
            options.currentProject && options.currentProject.path === contextTarget.path && options.currentProjectTasks
              ? options.currentProjectTasks
              : await options.taskSyncService.getTasks(contextTarget.path);
          const files =
            options.currentProject && options.currentProject.path === contextTarget.path && options.currentProjectFiles
              ? options.currentProjectFiles
              : [];
          const prompt = buildProjectContextPrompt(contextTarget, tasks, files);
          const res = await openClaudianDraft(options.app, prompt);
          new Notice(res.message);
        })();
      });
    }

    // ── 右栏：操作预览与确认执行 ──
    const rightCard = root.createDiv({ cls: "zd-ai-card zd-ai-card--preview" });
    const rightHead = rightCard.createDiv({ cls: "zd-ai-card__head" });
    rightHead.createEl("h3", { cls: "zd-ai-card__title", text: "操作预览" });
    rightHead.createSpan({ cls: "zd-ai-badge is-ready", text: "先预览 · 后确认" });

    const inputWrap = rightCard.createDiv({ cls: "zd-ai-input-wrap" });
    const textarea = inputWrap.createEl("textarea", {
      cls: "zd-ai-textarea",
      attr: {
        rows: "3",
        placeholder: "输入自然语言指令，例如：为「结构设计竞赛」创建复核计算书任务，12月30日截止，高优先级",
        "aria-label": "AI 仓库管理指令",
      },
    });
    textarea.value = draftInput;

    // 快捷示例芯片
    const sampleProject = options.currentProject?.name || options.projects[0]?.name || "当前项目";
    const samples = [
      `为「${sampleProject}」创建数据复核任务，明天截止，高优先级`,
      `为「${sampleProject}」添加标签 #项目/${sampleProject}`,
    ];
    const chipBar = rightCard.createDiv({ cls: "zd-ai-chips" });
    for (const sample of samples) {
      const chip = chipBar.createEl("button", {
        cls: "zd-ai-chip",
        text: sample,
        attr: { type: "button" },
      });
      chip.addEventListener("click", () => {
        draftInput = sample;
        manualProjectPath = null;
        tagPlanPreview = null;
        tagPlanKey = "";
        activeRequestId = null;
        lastResult = null;
        render();
      });
    }

    const previewBox = rightCard.createDiv({ cls: "zd-ai-preview-box" });
    const renderPreviewOnly = (): void => {
      previewBox.empty();
      const plan = getPlan();

      if (plan.kind === "empty") {
        previewBox.createDiv({ cls: "zd-ai-empty", text: plan.hint });
      } else if (plan.kind === "blocked") {
        const alert = previewBox.createDiv({ cls: "zd-ai-alert is-danger" });
        alert.createDiv({ cls: "zd-ai-alert__title", text: "已拦截高风险指令" });
        alert.createDiv({ cls: "zd-ai-alert__text", text: plan.reason });
      } else {
        const kv = previewBox.createDiv({ cls: "zd-ai-kv" });
        const addKv = (label: string, value: string) => {
          const item = kv.createDiv({ cls: "zd-ai-kv__item" });
          item.createSpan({ cls: "zd-ai-kv__label", text: label });
          item.createSpan({ cls: "zd-ai-kv__value", text: value });
        };

        if (plan.kind === "create-task") {
          addKv("操作类型", "创建项目任务");
          addKv("任务名称", plan.taskTitle);
          addKv("所属项目", plan.project ? `${plan.project.name}（${plan.project.path}）` : "待选择");
          if (plan.startDate) addKv("开始日期", plan.startDate);
          addKv(
            "截止日期",
            plan.due ? `${plan.due}${plan.dueTime ? ` ${plan.dueTime}` : ""}` : "未排期",
          );
          addKv("优先级", PRIORITY_LABELS[plan.priority]);
          addKv("写入位置", plan.targetFileLabel);
        } else {
          addKv("操作类型", "维护 Markdown YAML 标签");
          addKv("所属项目", plan.project ? `${plan.project.name}（${plan.project.path}）` : "待选择");
          addKv("添加标签", plan.addTag ? `#${plan.addTag}` : "无");
          addKv("移除标签", plan.removeTag ? `#${plan.removeTag}` : "无");
          addKv("作用范围", plan.targetFileLabel);
        }

        const currentTagKey = getTagPlanKey(plan);
        if (plan.kind === "maintain-tags" && tagPlanPreview && tagPlanKey === currentTagKey) {
          const summary = previewBox.createDiv({ cls: "zd-ai-alert is-ok" });
          const c = tagPlanPreview.counts;
          summary.createDiv({
            cls: "zd-ai-alert__text",
            text: `已扫描 ${c.scanned} 篇 Markdown：新增 ${c.add}、移除 ${c.remove}、替换 ${c.replace}、无须修改 ${c.unchanged}、跳过/异常 ${c.skipped}`,
          });
        }

        // 若未匹配或存在歧义项目，提供显式下拉消歧
        const needPick = !plan.project || plan.ambiguousProjects.length > 1;
        if (needPick && options.projects.length > 0) {
          const pickRow = previewBox.createDiv({ cls: "zd-ai-row zd-ai-pick-row" });
          pickRow.createSpan({ cls: "zd-ai-row__label", text: "确认目标项目" });
          const select = pickRow.createEl("select", { cls: "zd-ai-select" });
          select.createEl("option", { value: "", text: "请选择所属项目…" });
          const candidates = plan.ambiguousProjects.length > 1 ? plan.ambiguousProjects : options.projects;
          for (const proj of candidates) {
            const opt = select.createEl("option", {
              value: proj.path,
              text: `${proj.name}（${proj.path}）`,
            });
            if (proj.path === (plan.project?.path || manualProjectPath)) opt.selected = true;
          }
          select.addEventListener("change", () => {
            manualProjectPath = select.value || null;
            tagPlanPreview = null;
            tagPlanKey = "";
            renderPreviewOnly();
          });
        }

        for (const warn of plan.warnings) {
          const w = previewBox.createDiv({ cls: "zd-ai-alert is-warn" });
          w.createDiv({ cls: "zd-ai-alert__text", text: warn });
        }
      }

      if (lastResult) {
        const resEl = previewBox.createDiv({
          cls: `zd-ai-alert ${lastResult.ok ? "is-ok" : "is-danger"}`,
        });
        resEl.createDiv({ cls: "zd-ai-alert__text", text: lastResult.text });
      }

      const actions = previewBox.createDiv({ cls: "zd-ai-actions" });
      const cancelBtn = actions.createEl("button", {
        cls: "zd-ai-btn zd-ai-btn--ghost",
        text: "清空",
        attr: { type: "button" },
      });
      cancelBtn.disabled = !draftInput && !lastResult;
      cancelBtn.addEventListener("click", () => {
        draftInput = "";
        manualProjectPath = null;
        tagPlanPreview = null;
        tagPlanKey = "";
        activeRequestId = null;
        lastResult = null;
        textarea.value = "";
        renderPreviewOnly();
      });

      const currentTagKey = getTagPlanKey(plan);
      const hasValidTagPreview =
        plan.kind === "maintain-tags" &&
        Boolean(tagPlanPreview) &&
        tagPlanKey === currentTagKey;
      const plannedTagChangeCount = hasValidTagPreview && tagPlanPreview
        ? tagPlanPreview.counts.add + tagPlanPreview.counts.remove + tagPlanPreview.counts.replace
        : 0;
      const hasInvalidDateWarning =
        plan.kind === "create-task" && plan.warnings.some((w) => w.startsWith("无效日期"));
      const currentProjectScopeBlocked =
        settings.scope === "current-project" &&
        (!options.currentProject?.path ||
          ((plan.kind === "create-task" || plan.kind === "maintain-tags") &&
            Boolean(plan.project) &&
            plan.project!.path !== options.currentProject.path));

      const canScanTags =
        !executing &&
        !scanningTags &&
        plan.kind === "maintain-tags" &&
        Boolean(plan.project) &&
        plan.ambiguousProjects.length === 0 &&
        Boolean(plan.addTag || plan.removeTag) &&
        settings.scope !== "readonly" &&
        settings.allowMaintainTags &&
        !currentProjectScopeBlocked;

      const canExecute =
        !executing &&
        !scanningTags &&
        (plan.kind === "create-task" || plan.kind === "maintain-tags") &&
        Boolean(plan.project) &&
        plan.ambiguousProjects.length === 0 &&
        settings.scope !== "readonly" &&
        (plan.kind === "create-task" ? settings.allowManageTasks : settings.allowMaintainTags) &&
        !currentProjectScopeBlocked &&
        !hasInvalidDateWarning &&
        (plan.kind === "create-task" || (hasValidTagPreview && plannedTagChangeCount > 0));

      if (plan.kind === "maintain-tags") {
        const scanBtn = actions.createEl("button", {
          cls: "zd-ai-btn zd-ai-btn--secondary",
          text: scanningTags ? "扫描中…" : hasValidTagPreview ? "重新扫描" : "扫描预览",
          attr: { type: "button" },
        });
        scanBtn.disabled = !canScanTags;
        scanBtn.addEventListener("click", () => {
          if (!canScanTags || plan.kind !== "maintain-tags" || !plan.project) return;
          scanningTags = true;
          lastResult = null;
          renderPreviewOnly();
          void (async () => {
            try {
              const scanned = await previewProjectTagChanges(options.app, plan.project!.path, {
                addTag: plan.addTag,
                removeTag: plan.removeTag,
              });
              tagPlanPreview = scanned;
              tagPlanKey = getTagPlanKey(plan);
            } catch (error) {
              lastResult = {
                ok: false,
                text: `扫描失败：${error instanceof Error ? error.message : String(error)}`,
              };
            } finally {
              scanningTags = false;
              renderPreviewOnly();
            }
          })();
        });
      }

      const confirmBtn = actions.createEl("button", {
        cls: "zd-ai-btn zd-ai-btn--primary",
        text: executing
          ? "执行中…"
          : plan.kind === "maintain-tags"
            ? hasValidTagPreview
              ? plannedTagChangeCount > 0
                ? `确认修改 ${plannedTagChangeCount} 篇笔记`
                : "无需修改"
              : "请先扫描预览"
            : "确认创建",
        attr: { type: "button" },
      });
      confirmBtn.disabled = !canExecute;
      confirmBtn.addEventListener("click", () => {
        if (!canExecute) return;
        executing = true;
        lastResult = null;
        if (!activeRequestId) {
          activeRequestId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        }
        const requestId = activeRequestId;
        renderPreviewOnly();
        void (async () => {
          try {
            const res = await executeAiCommandPlan(options.app, plan, settings, {
              taskSyncService: options.taskSyncService,
              currentProjectPath: options.currentProject?.path ?? null,
              requestId,
              getLatestSettings: () => settings,
              tagPlan: plan.kind === "maintain-tags" && hasValidTagPreview ? tagPlanPreview ?? undefined : undefined,
            });
            lastResult = { ok: res.ok, text: res.message };
            new Notice(res.message);
            if (res.ok && !res.duplicateSkipped) {
              draftInput = "";
              textarea.value = "";
              manualProjectPath = null;
              tagPlanPreview = null;
              tagPlanKey = "";
              await options.onExecuted?.();
            }
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            lastResult = { ok: false, text: `执行失败：${msg}` };
            new Notice(lastResult.text);
          } finally {
            activeRequestId = null;
            executing = false;
            renderPreviewOnly();
          }
        })();
      });
    };

    textarea.addEventListener("input", () => {
      draftInput = textarea.value;
      tagPlanPreview = null;
      tagPlanKey = "";
      activeRequestId = null;
      lastResult = null;
      renderPreviewOnly();
    });

    renderPreviewOnly();
  };

  render();
}
