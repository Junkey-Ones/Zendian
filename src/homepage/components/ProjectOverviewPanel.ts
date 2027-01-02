import { stateIcon, stateMark } from "./TaskFlow";
import { flowLabel, type FlowSummary } from "../../services/task-flow";
/**
 * ProjectOverviewPanel — 山隐项目专属概览模块（纯展示控件）
 *
 * 兼容 课程 / 科研 / 竞赛 / 技能 / 生活 / 通用 六类项目；空模块自动收起。
 * 参照稿 02（科研）、03（课程）、04（竞赛）、05（技能）、06（生活）设计：
 * - 顶部可选身份卡（嵌入 ProjectConsoleView 时通过 hideHero 避免重复）
 * - 两栏自适应布局：主区（阶段路线 / 计划条 / 章节或案例或日程 / 资源入口）+ 辅助区（待办清单 / 备忘 / 考试 / 节律 / 统计）
 * - 底部可选统计插槽（收进概览，不占用常驻侧栏）
 * - 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type ProjectCategoryKind =
  | "course"
  | "research"
  | "competition"
  | "skill"
  | "life"
  | "generic";

export interface OverviewStageItem {
  label: string;
  state: "done" | "current" | "todo";
  hint?: string;
  title?: string;
  onClick?: () => void;
}

export interface OverviewResourceItem {
  title: string;
  subtitle?: string;
  external?: boolean;
  disconnected?: boolean;
  tone?: "pine" | "warm" | "slate" | "ochre";
  icon?: "data" | "script" | "folder" | "doc" | "book" | "slides" | "exercise" | "spec" | "link" | "package";
  onOpen: () => void;
}

export interface OverviewSectionItem {
  title: string;
  meta?: string;
  statusLabel?: string;
  onOpen: () => void;
}

export interface OverviewRichRow {
  flow?: FlowSummary;
  id?: string;
  title: string;
  meta?: string;
  statusLabel?: string;
  active?: boolean;
  checked?: boolean;
  tone?: "default" | "done" | "warn" | "urgent" | "muted";
  groupLabel?: string;
  actionLabel?: string;
  onToggle?: () => void;
  onOpen?: () => void;
}

export interface OverviewPlanGantt {
  title: string;
  onOpenAll: () => void;
  mount: (host: HTMLElement) => void;
}

export interface OverviewMainCardAction {
  label: string;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}

export interface OverviewMainCard {
  id?: string;
  title: string;
  badge?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** 多个轻量动作按钮（如课程章节 上一章 / 下一章） */
  actions?: readonly OverviewMainCardAction[];
  /** 展示方式：默认列表行；cards 为技能案例卡片网格；timeline 为生活日期分组 */
  layout?: "list" | "cards" | "timeline";
  rows: readonly OverviewRichRow[];
}

export interface OverviewMetricItem {
  label: string;
  value: string;
  hint?: string;
  warn?: boolean;
}

export interface OverviewSideCard {
  id: string;
  title: string;
  meta?: string;
  /** 可选 0-1 完成度进度条（仅真实数据时传入） */
  progressRatio?: number;
  kind: "checklist" | "list" | "notes" | "exam" | "continue" | "metrics" | "slot";
  actionLabel?: string;
  onAction?: () => void;
  items?: readonly OverviewRichRow[];
  text?: string;
  emptyText?: string;
  /** 例如：继续练习按钮（技能仅保留一个）或设置考试日期按钮 */
  primaryButton?: {
    label: string;
    onClick: () => void;
  };
  metrics?: readonly OverviewMetricItem[];
  mountSlot?: (el: HTMLElement) => void;
}

export interface OverviewStatsSummary {
  title?: string;
  /** 0-100 真实任务完成率 */
  completionPct: number;
  completionLabel?: string;
  rows: readonly OverviewMetricItem[];
}

export interface ProjectOverviewPanelModel {
  kind: ProjectCategoryKind;
  name: string;
  subtitle?: string;
  statusLabel?: string;
  tone?: number;
  /** 嵌入 ProjectConsoleView 时隐藏重复标题卡 */
  hideHero?: boolean;
  stages?: readonly OverviewStageItem[];
  stageTitle?: string;
  stageSummary?: string;
  stageAction?: {
    label: string;
    onClick: () => void;
  };
  stageEmpty?: {
    text: string;
    buttonLabel?: string;
    onAction?: () => void;
  };
  /** 卡片式阶段（如稿 05 技能路径） */
  stageLayout?: "track" | "cards";
  continueItem?: {
    label: string;
    title: string;
    meta?: string;
    buttonLabel?: string;
    onOpen: () => void;
  };
  /** 当前项目最值得先处理的一件事；由业务层按真实任务/资料排序后传入。 */
  renderBrief?: (host: HTMLElement) => void;
  nextAction?: {
    kind: "task" | "file" | "empty";
    title: string;
    meta?: string;
    buttonLabel: string;
    onOpen: () => void;
  };
  planGantt?: OverviewPlanGantt;
  mainCards?: readonly OverviewMainCard[];
  sideCards?: readonly OverviewSideCard[];
  statsSummary?: OverviewStatsSummary;
  resources?: readonly OverviewResourceItem[];
  resourcesTitle?: string;
  bindResource?: () => void;
  resourceAction?: {
    label: string;
    onClick: () => void;
  };
  listTitle?: string;
  items?: readonly OverviewSectionItem[];
  /** 可选：概览底部扩展区（如可折叠/切换的热力图与趋势图） */
  bottomSlot?: (el: HTMLElement) => void;
}

const TONE_COUNT = 5;
const KIND_LABEL: Record<ProjectCategoryKind, string> = {
  course: "课程项目",
  research: "科研项目",
  competition: "竞赛项目",
  skill: "技能项目",
  life: "生活项目",
  generic: "项目",
};

const RESOURCE_ICON_SVG: Record<NonNullable<OverviewResourceItem["icon"]>, string> = {
  data: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/></svg>`,
  script: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/></svg>`,
  folder: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>`,
  doc: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
  book: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg>`,
  slides: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20l4-4 4 4"/><path d="M12 2v2"/></svg>`,
  exercise: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="m9 12 2 2 4-4"/></svg>`,
  spec: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`,
  link: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
  package: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
};

const CHECK_SVG = `<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3.2 8.2 3.1 3.1 6.5-6.6"/></svg>`;
const DOC_MINI_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
const ARROW_RIGHT_SVG = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg>`;
const SEARCH_SVG = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m16.6 16.6 4.4 4.4"/></svg>`;

function toneOf(value: number | undefined): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : 0;
  return String(n % TONE_COUNT);
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function makeCardHeader(
  doc: Document,
  title: string,
  options?: { meta?: string; actionLabel?: string; onAction?: () => void },
): HTMLElement {
  const head = doc.createElement("div");
  head.className = "zd-proj-overview__card-head";

  const left = doc.createElement("div");
  left.className = "zd-proj-overview__card-head-left";

  const h = doc.createElement("h4");
  h.className = "zd-proj-overview__card-title";
  h.textContent = title;
  left.appendChild(h);

  if (options?.meta) {
    const meta = doc.createElement("span");
    meta.className = "zd-proj-overview__card-meta";
    meta.textContent = options.meta;
    left.appendChild(meta);
  }
  head.appendChild(left);

  if (options?.actionLabel && options.onAction) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-proj-overview__ghost-btn";
    btn.textContent = options.actionLabel;
    btn.addEventListener("click", () => options.onAction?.());
    head.appendChild(btn);
  }

  return head;
}

function renderStageCard(doc: Document, model: ProjectOverviewPanelModel): HTMLElement | null {
  const hasStages = Boolean(model.stages && model.stages.length > 0);
  if (!hasStages && !model.stageEmpty) return null;

  const card = doc.createElement("section");
  card.className = "zd-proj-overview__card zd-proj-overview__stage-section";

  const defaultTitle =
    model.kind === "research"
      ? "技术路线"
      : model.kind === "skill"
        ? "技能路径"
        : "阶段路线";
  card.appendChild(
    makeCardHeader(doc, model.stageTitle?.trim() || defaultTitle, {
      meta: model.stageSummary,
      actionLabel: model.stageAction?.label,
      onAction: model.stageAction?.onClick,
    }),
  );

  if (!hasStages && model.stageEmpty) {
    const emptyWrap = doc.createElement("div");
    emptyWrap.className = "zd-proj-overview__stage-empty";
    const text = doc.createElement("span");
    text.className = "zd-proj-overview__empty-inline";
    text.textContent = model.stageEmpty.text;
    emptyWrap.appendChild(text);
    if (model.stageEmpty.buttonLabel && model.stageEmpty.onAction) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__secondary-btn";
      btn.textContent = model.stageEmpty.buttonLabel;
      btn.addEventListener("click", () => model.stageEmpty?.onAction?.());
      emptyWrap.appendChild(btn);
    }
    card.appendChild(emptyWrap);
    return card;
  }

  const stages = model.stages!;

  if (model.stageLayout === "cards") {
    const grid = doc.createElement("ol");
    grid.className = "zd-proj-overview__stage-cards";
    for (const stage of stages) {
      const li = doc.createElement("li");
      li.className = "zd-proj-overview__stage-card";
      li.dataset.state = stage.state;

      const dot = doc.createElement("span");
      dot.className = "zd-proj-overview__stage-dot";
      dot.setAttribute("aria-hidden", "true");
      if (stage.state === "done") dot.innerHTML = CHECK_SVG;

      const lbl = doc.createElement("span");
      lbl.className = "zd-proj-overview__stage-card-label";
      lbl.textContent = stage.label;

      const hint = doc.createElement("span");
      hint.className = "zd-proj-overview__stage-card-hint";
      hint.textContent =
        stage.hint || (stage.state === "done" ? "已完成" : stage.state === "current" ? "进行中" : "待开始");

      li.append(dot, lbl, hint);
      grid.appendChild(li);
    }
    card.appendChild(grid);
    return card;
  }

  const track = doc.createElement("ol");
  track.className = "zd-proj-overview__stages";
  for (const stage of stages) {
    const li = doc.createElement("li");
    li.className = "zd-proj-overview__stage";
    li.dataset.state = stage.state;

    const dot = stage.onClick ? doc.createElement("button") : doc.createElement("span");
    dot.className = "zd-proj-overview__stage-dot";
    if (dot instanceof HTMLButtonElement) {
      dot.type = "button";
      dot.title = stage.title || `点击切换「${stage.label}」状态`;
      dot.setAttribute("aria-label", stage.title || `切换研究阶段「${stage.label}」状态`);
      dot.addEventListener("click", () => stage.onClick?.());
    } else {
      dot.setAttribute("aria-hidden", "true");
    }
    if (stage.state === "done") dot.innerHTML = CHECK_SVG;

    const lblWrap = doc.createElement("span");
    lblWrap.className = "zd-proj-overview__stage-copy";

    const lbl = doc.createElement("span");
    lbl.className = "zd-proj-overview__stage-label";
    lbl.textContent = stage.label;
    lblWrap.appendChild(lbl);

    if (stage.hint) {
      const hint = doc.createElement("span");
      hint.className = "zd-proj-overview__stage-hint";
      hint.textContent = stage.hint;
      lblWrap.appendChild(hint);
    }

    li.append(dot, lblWrap);
    track.appendChild(li);
  }
  card.appendChild(track);
  return card;
}

function renderPlanGanttCard(doc: Document, gantt: OverviewPlanGantt): HTMLElement {
  const card = doc.createElement("section");
  card.className = "zd-proj-overview__card zd-proj-overview__plan";
  card.appendChild(makeCardHeader(doc, gantt.title, { actionLabel: "全部计划", onAction: gantt.onOpenAll }));
  const host = doc.createElement("div");
  host.className = "zd-task-workspace zd-project-plan";
  card.appendChild(host);
  gantt.mount(host);
  return card;
}

function renderRichRow(doc: Document, item: OverviewRichRow): HTMLElement {
  const isCheckable = typeof item.onToggle === "function";
  if (isCheckable) {
    const row = doc.createElement("div");
    row.className = "zd-proj-overview__rich-row is-checkable";
    if (item.checked) row.dataset.checked = "true";
    if (item.active) row.dataset.active = "true";
    if (item.tone) row.dataset.toneKind = item.tone;

    const ck = doc.createElement("button");
    ck.type = "button";
    ck.className = "zd-proj-overview__checkbox";
    ck.setAttribute("aria-pressed", String(Boolean(item.checked)));
    ck.setAttribute("aria-label", item.checked ? `取消完成：${item.title}` : `完成：${item.title}`);
    if (item.checked) ck.innerHTML = CHECK_SVG;
    const mark = stateMark(item.flow);
    if (mark) {
      ck.dataset.marked = "true";
      ck.appendChild(stateIcon(doc,mark));
    }
    const summary = item.flow && flowLabel(item.flow);
    if (summary) ck.title = summary;
    ck.addEventListener("click", (e) => {
      e.stopPropagation();
      item.onToggle?.();
    });

    const content = item.onOpen ? doc.createElement("button") : doc.createElement("div");
    content.className = "zd-proj-overview__rich-content";
    if (content instanceof HTMLButtonElement) {
      content.type = "button";
      if (item.id) content.dataset.rowId = item.id;
      content.addEventListener("click", () => item.onOpen?.());
    }

    const title = doc.createElement("span");
    title.className = "zd-proj-overview__rich-title";
    title.textContent = item.title;
    if (summary) {
      const info = doc.createElement("span");
      info.className = "zd-flow-meta";
      info.textContent = summary;
      title.appendChild(info);
      title.title = item.title + " · " + summary;
    }
    content.appendChild(title);

    if (item.meta) {
      const meta = doc.createElement("span");
      meta.className = "zd-proj-overview__rich-meta";
      meta.textContent = item.meta;
      content.appendChild(meta);
    }

    row.append(ck, content);

    if (item.statusLabel) {
      const badge = doc.createElement("span");
      badge.className = "zd-proj-overview__item-badge";
      if (item.tone) badge.dataset.toneKind = item.tone;
      badge.textContent = item.statusLabel;
      row.appendChild(badge);
    }
    return row;
  }

  const row = item.onOpen ? doc.createElement("button") : doc.createElement("div");
  row.className = "zd-proj-overview__rich-row";
  if (row instanceof HTMLButtonElement) {
    row.type = "button";
    row.addEventListener("click", () => item.onOpen?.());
  }
  if (item.active) row.dataset.active = "true";
  if (item.tone) row.dataset.toneKind = item.tone;

  const icon = doc.createElement("span");
  icon.className = "zd-proj-overview__rich-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = DOC_MINI_SVG;
  row.appendChild(icon);

  const title = doc.createElement("span");
  title.className = "zd-proj-overview__rich-title";
  title.textContent = item.title;
  title.title = item.title;
  row.appendChild(title);

  if (item.statusLabel) {
    const badge = doc.createElement("span");
    badge.className = "zd-proj-overview__item-badge";
    if (item.tone) badge.dataset.toneKind = item.tone;
    badge.textContent = item.statusLabel;
    row.appendChild(badge);
  }

  if (item.actionLabel) {
    if (item.meta) {
      const meta = doc.createElement("span");
      meta.className = "zd-proj-overview__item-meta zd-proj-overview__item-meta--inline";
      meta.textContent = item.meta;
      row.appendChild(meta);
    }
    const pill = doc.createElement("span");
    pill.className = "zd-proj-overview__row-cta";
    pill.textContent = item.actionLabel;
    const arrow = doc.createElement("span");
    arrow.className = "zd-proj-overview__row-cta-arrow";
    arrow.innerHTML = ARROW_RIGHT_SVG;
    arrow.setAttribute("aria-hidden", "true");
    pill.appendChild(arrow);
    row.appendChild(pill);
  } else if (item.meta) {
    const meta = doc.createElement("span");
    meta.className = "zd-proj-overview__item-meta";
    meta.textContent = item.meta;
    row.appendChild(meta);
  }

  return row;
}

function renderMainCard(doc: Document, spec: OverviewMainCard): HTMLElement {
  const card = doc.createElement("section");
  card.className = "zd-proj-overview__card zd-proj-overview__main-content";

  const head = makeCardHeader(doc, spec.title, {
    meta: spec.badge,
    actionLabel: spec.actionLabel,
    onAction: spec.onAction,
  });

  const listWrap = doc.createElement("div");

  const renderRows = (query = "") => {
    listWrap.replaceChildren();
    const needle = query.trim().toLocaleLowerCase();
    const rows = needle
      ? spec.rows.filter((r) => `${r.title} ${r.meta || ""} ${r.groupLabel || ""}`.toLocaleLowerCase().includes(needle))
      : spec.rows;

    if (rows.length === 0) {
      const empty = doc.createElement("div");
      empty.className = "zd-proj-overview__empty";
      empty.textContent = needle ? "没有匹配的条目" : spec.emptyText || "暂无记录";
      listWrap.appendChild(empty);
      return;
    }

    if (spec.layout === "cards") {
      const grid = doc.createElement("div");
      grid.className = "zd-proj-overview__case-grid";
      for (const r of rows) {
        const btn = r.onOpen ? doc.createElement("button") : doc.createElement("div");
        btn.className = "zd-proj-overview__case-card";
        if (btn instanceof HTMLButtonElement) {
          btn.type = "button";
          btn.addEventListener("click", () => r.onOpen?.());
        }
        const t = doc.createElement("span");
        t.className = "zd-proj-overview__case-title";
        t.textContent = r.title;
        btn.appendChild(t);
        if (r.meta) {
          const m = doc.createElement("span");
          m.className = "zd-proj-overview__case-meta";
          m.textContent = r.meta;
          btn.appendChild(m);
        }
        grid.appendChild(btn);
      }
      listWrap.appendChild(grid);
      return;
    }

    if (spec.layout === "timeline") {
      const grouped = new Map<string, OverviewRichRow[]>();
      for (const r of rows) {
        const gKey = r.groupLabel || "未注明日期";
        if (!grouped.has(gKey)) grouped.set(gKey, []);
        grouped.get(gKey)!.push(r);
      }
      const tl = doc.createElement("div");
      tl.className = "zd-proj-overview__itinerary";
      for (const [group, items] of grouped) {
        const section = doc.createElement("div");
        section.className = "zd-proj-overview__itin-group";
        const gHead = doc.createElement("div");
        gHead.className = "zd-proj-overview__itin-date";
        gHead.textContent = group;
        section.appendChild(gHead);
        const ul = doc.createElement("ul");
        ul.className = "zd-proj-overview__itin-list";
        for (const item of items) {
          const li = doc.createElement("li");
          li.className = "zd-proj-overview__itin-item";
          if (item.checked) li.dataset.checked = "true";
          const dot = doc.createElement("span");
          dot.className = "zd-proj-overview__itin-dot";
          dot.setAttribute("aria-hidden", "true");
          const btn = item.onOpen ? doc.createElement("button") : doc.createElement("span");
          btn.className = "zd-proj-overview__itin-copy";
          if (btn instanceof HTMLButtonElement) {
            btn.type = "button";
            btn.addEventListener("click", () => item.onOpen?.());
          }
          if (item.meta) {
            const tm = doc.createElement("span");
            tm.className = "zd-proj-overview__itin-time";
            tm.textContent = item.meta;
            btn.appendChild(tm);
          }
          const tx = doc.createElement("span");
          tx.className = "zd-proj-overview__itin-title";
          tx.textContent = item.title;
          btn.appendChild(tx);
          li.append(dot, btn);
          ul.appendChild(li);
        }
        section.appendChild(ul);
        tl.appendChild(section);
      }
      listWrap.appendChild(tl);
      return;
    }

    const list = doc.createElement("div");
    list.className = "zd-proj-overview__items";
    for (const r of rows) {
      list.appendChild(renderRichRow(doc, r));
    }
    listWrap.appendChild(list);
  };

  if (spec.actions && spec.actions.length > 0) {
    const actionsWrap = doc.createElement("div");
    actionsWrap.className = "zd-proj-overview__head-actions";
    for (const act of spec.actions) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__ghost-btn zd-proj-overview__nav-btn";
      btn.textContent = act.label;
      btn.disabled = Boolean(act.disabled);
      if (act.title) btn.title = act.title;
      btn.addEventListener("click", () => {
        if (!act.disabled) act.onClick();
      });
      actionsWrap.appendChild(btn);
    }
    head.appendChild(actionsWrap);
  }

  if (spec.searchable && spec.rows.length > 0) {
    const searchWrap = doc.createElement("label");
    searchWrap.className = "zd-proj-overview__search";
    const sIcon = doc.createElement("span");
    sIcon.className = "zd-proj-overview__search-icon";
    sIcon.innerHTML = SEARCH_SVG;
    sIcon.setAttribute("aria-hidden", "true");
    const input = doc.createElement("input");
    input.type = "search";
    input.className = "zd-proj-overview__search-input";
    input.placeholder = spec.searchPlaceholder || "筛选…";
    input.setAttribute("aria-label", spec.searchPlaceholder || spec.title);
    input.addEventListener("input", () => renderRows(input.value));
    searchWrap.append(sIcon, input);
    head.appendChild(searchWrap);
  }

  card.appendChild(head);
  renderRows("");
  card.appendChild(listWrap);
  return card;
}

function renderSideCard(doc: Document, spec: OverviewSideCard): HTMLElement {
  const card = doc.createElement("section");
  card.className = `zd-proj-overview__card zd-proj-overview__side-card is-${spec.kind}`;
  if (spec.id === "research-questions") card.dataset.overviewQuestions = "true";
  card.appendChild(
    makeCardHeader(doc, spec.title, {
      meta: spec.meta,
      actionLabel: spec.actionLabel,
      onAction: spec.onAction,
    }),
  );

  if (typeof spec.progressRatio === "number" && Number.isFinite(spec.progressRatio)) {
    const bar = doc.createElement("div");
    bar.className = "zd-proj-overview__progress";
    const fill = doc.createElement("div");
    fill.className = "zd-proj-overview__progress-fill";
    fill.style.setProperty("--zd-po-progress", `${clampPct(spec.progressRatio * 100)}%`);
    bar.appendChild(fill);
    card.appendChild(bar);
  }

  if (spec.kind === "continue") {
    const box = doc.createElement("div");
    box.className = "zd-proj-overview__continue-box";
    if (spec.text) {
      const t = doc.createElement("div");
      t.className = "zd-proj-overview__continue-box-title";
      t.textContent = spec.text;
      box.appendChild(t);
    }
    if (spec.emptyText) {
      const sub = doc.createElement("div");
      sub.className = "zd-proj-overview__continue-box-meta";
      sub.textContent = spec.emptyText;
      box.appendChild(sub);
    }
    if (spec.primaryButton) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__primary-btn zd-proj-overview__block-btn";
      btn.textContent = spec.primaryButton.label;
      btn.addEventListener("click", () => spec.primaryButton?.onClick());
      box.appendChild(btn);
    }
    card.appendChild(box);
    return card;
  }

  if (spec.kind === "exam") {
    if (spec.text) {
      const txt = doc.createElement("div");
      txt.className = "zd-proj-overview__exam-text";
      txt.textContent = spec.text;
      card.appendChild(txt);
    } else if (spec.emptyText) {
      const empty = doc.createElement("div");
      empty.className = "zd-proj-overview__empty-inline";
      empty.textContent = spec.emptyText;
      card.appendChild(empty);
    }
    if (spec.primaryButton) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__secondary-btn";
      btn.textContent = spec.primaryButton.label;
      btn.addEventListener("click", () => spec.primaryButton?.onClick());
      card.appendChild(btn);
    }
    return card;
  }

  if (spec.kind === "notes") {
    if (spec.text && spec.text.trim()) {
      const memo = doc.createElement("div");
      memo.className = "zd-proj-overview__memo";
      memo.textContent = spec.text.trim();
      card.appendChild(memo);
    } else {
      const empty = doc.createElement("div");
      empty.className = "zd-proj-overview__empty-inline";
      empty.textContent = spec.emptyText || "暂无备忘，点击编辑补充目标或说明";
      card.appendChild(empty);
    }
    return card;
  }

  if (spec.kind === "metrics" && spec.metrics) {
    const grid = doc.createElement("div");
    grid.className = "zd-proj-overview__side-metrics";
    for (const m of spec.metrics) {
      const row = doc.createElement("div");
      row.className = "zd-proj-overview__stat-row";
      if (m.warn) row.dataset.warn = "true";
      const lbl = doc.createElement("span");
      lbl.className = "zd-proj-overview__stat-label";
      lbl.textContent = m.label;
      const val = doc.createElement("span");
      val.className = "zd-proj-overview__stat-value";
      val.textContent = m.value;
      if (m.hint) val.title = m.hint;
      row.append(lbl, val);
      grid.appendChild(row);
    }
    card.appendChild(grid);
    return card;
  }

  if (spec.kind === "slot" && spec.mountSlot) {
    const slot = doc.createElement("div");
    slot.className = "zd-proj-overview__side-slot";
    spec.mountSlot(slot);
    card.appendChild(slot);
    return card;
  }

  // checklist / list
  const items = spec.items ?? [];
  if (items.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-proj-overview__empty-inline";
    empty.textContent = spec.emptyText || "暂无记录";
    card.appendChild(empty);
  } else {
    const list = doc.createElement("div");
    list.className = "zd-proj-overview__items";
    for (const item of items) {
      list.appendChild(renderRichRow(doc, item));
    }
    card.appendChild(list);
  }

  if (spec.primaryButton) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-proj-overview__secondary-btn";
    btn.textContent = spec.primaryButton.label;
    btn.addEventListener("click", () => spec.primaryButton?.onClick());
    card.appendChild(btn);
  }

  return card;
}

function renderStatsSummaryCard(doc: Document, stats: OverviewStatsSummary): HTMLElement {
  const card = doc.createElement("section");
  card.className = "zd-proj-overview__card zd-proj-overview__stats-card";
  card.appendChild(makeCardHeader(doc, stats.title?.trim() || "项目统计"));

  const body = doc.createElement("div");
  body.className = "zd-proj-overview__stats-body";

  const ringWrap = doc.createElement("div");
  ringWrap.className = "zd-proj-overview__ring-wrap";
  const ring = doc.createElement("div");
  ring.className = "zd-proj-overview__ring";
  const pct = clampPct(stats.completionPct);
  ring.style.setProperty("--zd-po-completion", `${pct}%`);
  ring.setAttribute("aria-label", `${stats.completionLabel || "任务完成率"} ${Math.round(pct)}%`);
  const ringVal = doc.createElement("span");
  ringVal.className = "zd-proj-overview__ring-value";
  ringVal.textContent = `${Math.round(pct)}%`;
  ring.appendChild(ringVal);
  const ringLbl = doc.createElement("span");
  ringLbl.className = "zd-proj-overview__ring-label";
  ringLbl.textContent = stats.completionLabel || "任务完成率";
  ringWrap.append(ring, ringLbl);

  const list = doc.createElement("div");
  list.className = "zd-proj-overview__stats-list";
  for (const m of stats.rows) {
    const row = doc.createElement("div");
    row.className = "zd-proj-overview__stat-row";
    if (m.warn) row.dataset.warn = "true";
    const lbl = doc.createElement("span");
    lbl.className = "zd-proj-overview__stat-label";
    lbl.textContent = m.label;
    const val = doc.createElement("span");
    val.className = "zd-proj-overview__stat-value";
    val.textContent = m.value;
    val.title = m.hint || m.value;
    row.append(lbl, val);
    list.appendChild(row);
  }

  body.append(ringWrap, list);
  card.appendChild(body);
  return card;
}

function renderResourcesCard(doc: Document, model: ProjectOverviewPanelModel): HTMLElement | null {
  const hasItems = Boolean(model.resources && model.resources.length > 0);
  if (!hasItems && model.kind === "generic") return null;

  const resCard = doc.createElement("section");
  resCard.className = "zd-proj-overview__card zd-proj-overview__res-section";

  const defaultResTitle =
    model.kind === "research"
      ? "数据与脚本"
      : model.kind === "course"
        ? "课程资源"
        : model.kind === "competition"
          ? "外部文件夹与资料入口"
          : model.kind === "skill"
            ? "常用资料与练习"
            : model.kind === "life"
              ? "关联笔记与资料"
              : "关联资源";

  resCard.appendChild(
    makeCardHeader(doc, model.resourcesTitle?.trim() || defaultResTitle, {
      actionLabel: model.resourceAction?.label,
      onAction: model.resourceAction?.onClick,
    }),
  );

  if (!hasItems) {
    const empty = doc.createElement("div");
    empty.className = "zd-proj-overview__stage-empty";
    const msg = doc.createElement("span");
    msg.className = "zd-proj-overview__empty-inline";
    msg.textContent =
      model.kind === "research"
        ? "尚未绑定数据或脚本目录"
        : model.kind === "skill"
          ? "尚未绑定外部案例或工具目录"
          : model.kind === "competition"
            ? "尚未绑定工程资料或资源目录"
            : model.kind === "course"
              ? "尚未关联课程资源目录"
              : model.kind === "life"
                ? "暂无关联笔记或资源目录"
                : "尚未绑定资源目录";
    empty.appendChild(msg);
    if (model.bindResource) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__secondary-btn";
      btn.textContent = "+ 绑定目录";
      btn.addEventListener("click", model.bindResource);
      empty.appendChild(btn);
    }
    resCard.appendChild(empty);
    return resCard;
  }

  const grid = doc.createElement("div");
  grid.className = "zd-proj-overview__resources";
  for (const res of model.resources!) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-proj-overview__res-card";
    if (res.disconnected) btn.dataset.disconnected = "true";
    if (res.tone) btn.dataset.resTone = res.tone;
    btn.addEventListener("click", () => res.onOpen());

    const iconKey = res.icon || (res.external ? "folder" : model.kind === "course" ? "book" : "doc");
    const iconEl = doc.createElement("span");
    iconEl.className = "zd-proj-overview__res-icon";
    iconEl.setAttribute("aria-hidden", "true");
    iconEl.innerHTML = RESOURCE_ICON_SVG[iconKey];

    const copy = doc.createElement("span");
    copy.className = "zd-proj-overview__res-copy";

    const top = doc.createElement("span");
    top.className = "zd-proj-overview__res-top";

    const name = doc.createElement("span");
    name.className = "zd-proj-overview__res-title";
    name.textContent = res.title;
    name.title = res.title;
    top.appendChild(name);

    if (res.disconnected) {
      const warn = doc.createElement("span");
      warn.className = "zd-proj-overview__res-warn";
      warn.textContent = "未连接";
      top.appendChild(warn);
    } else if (res.external) {
      const ext = doc.createElement("span");
      ext.className = "zd-proj-overview__res-ext";
      ext.textContent = "↗";
      ext.setAttribute("aria-hidden", "true");
      top.appendChild(ext);
    }
    copy.appendChild(top);

    if (res.subtitle) {
      const sub = doc.createElement("span");
      sub.className = "zd-proj-overview__res-sub";
      sub.textContent = res.subtitle;
      copy.appendChild(sub);
    }

    btn.append(iconEl, copy);
    grid.appendChild(btn);
  }
  resCard.appendChild(grid);
  return resCard;
}

/**
 * 将山隐项目专属概览模块渲染到目标容器。
 */
export function renderProjectOverviewPanel(
  container: HTMLElement,
  model: ProjectOverviewPanelModel,
): void {
  const doc = container.ownerDocument;

  const root = doc.createElement("section");
  root.className = "zd-proj-overview";
  root.dataset.kind = model.kind;
  root.dataset.tone = toneOf(model.tone);
  root.setAttribute("aria-label", `${model.name} 项目概览`);

  // ── 顶部身份卡（独立渲染时展示；嵌入 ProjectConsoleView 时由统一页头承担）──
  if (!model.hideHero) {
    const hero = doc.createElement("header");
    hero.className = "zd-proj-overview__hero";

    const badges = doc.createElement("div");
    badges.className = "zd-proj-overview__badges";

    const kindBadge = doc.createElement("span");
    kindBadge.className = "zd-proj-overview__badge";
    kindBadge.textContent = KIND_LABEL[model.kind];
    badges.appendChild(kindBadge);

    if (model.statusLabel) {
      const statusBadge = doc.createElement("span");
      statusBadge.className = "zd-proj-overview__badge zd-proj-overview__badge--status";
      statusBadge.textContent = model.statusLabel;
      badges.appendChild(statusBadge);
    }
    hero.appendChild(badges);

    const title = doc.createElement("h3");
    title.className = "zd-proj-overview__title";
    title.textContent = model.name.trim() || "未命名项目";
    hero.appendChild(title);

    if (model.subtitle) {
      const sub = doc.createElement("p");
      sub.className = "zd-proj-overview__subtitle";
      sub.textContent = model.subtitle;
      hero.appendChild(sub);
    }

    root.appendChild(hero);
  }

  // ── 主区 + 辅助区（稿 02–06 两栏架构）──
  const mainCol = doc.createElement("div");
  mainCol.className = "zd-proj-overview__main-col";

  if (model.nextAction) {
    const next = doc.createElement("section");
    next.className = "zd-proj-overview__card zd-proj-overview__next-action";
    next.dataset.kind = model.nextAction.kind;

    const copy = doc.createElement("div");
    copy.className = "zd-proj-overview__next-action-copy";
    const eyebrow = doc.createElement("span");
    eyebrow.className = "zd-proj-overview__kicker";
    eyebrow.textContent = "下一步";
    const title = doc.createElement("strong");
    title.className = "zd-proj-overview__next-action-title";
    title.textContent = model.nextAction.title;
    copy.append(eyebrow, title);
    if (model.nextAction.meta) {
      const meta = doc.createElement("span");
      meta.className = "zd-proj-overview__continue-meta";
      meta.textContent = model.nextAction.meta;
      copy.appendChild(meta);
    }

    const action = doc.createElement("button");
    action.type = "button";
    action.className = "zd-proj-overview__primary-btn";
    action.textContent = model.nextAction.buttonLabel;
    action.addEventListener("click", () => model.nextAction?.onOpen());
    next.append(copy, action);
    mainCol.appendChild(next);
  }

  model.renderBrief?.(mainCol);

  // 继续入口（如有且非 skill 重复卡片）
  if (model.continueItem) {
    const cont = doc.createElement("div");
    cont.className = "zd-proj-overview__card zd-proj-overview__continue";

    const info = doc.createElement("div");
    info.className = "zd-proj-overview__continue-info";

    const kicker = doc.createElement("span");
    kicker.className = "zd-proj-overview__kicker";
    kicker.textContent = model.continueItem.label;

    const cTitle = doc.createElement("span");
    cTitle.className = "zd-proj-overview__continue-title";
    cTitle.textContent = model.continueItem.title;

    info.append(kicker, cTitle);

    if (model.continueItem.meta) {
      const cMeta = doc.createElement("span");
      cMeta.className = "zd-proj-overview__continue-meta";
      cMeta.textContent = model.continueItem.meta;
      info.appendChild(cMeta);
    }

    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-proj-overview__primary-btn";
    btn.textContent = model.continueItem.buttonLabel || "继续";
    btn.addEventListener("click", () => model.continueItem?.onOpen());

    cont.append(info, btn);
    mainCol.appendChild(cont);
  }

  // 阶段路线（与任务完成率分离）
  const stageEl = renderStageCard(doc, model);
  if (stageEl) mainCol.appendChild(stageEl);

  // 紧凑计划时间线（科研 / 竞赛）
  if (model.planGantt) {
    mainCol.appendChild(renderPlanGanttCard(doc, model.planGantt));
  }

  // 专属主内容卡片（课程章节 / 技能案例 / 生活日程 / 自定义）
  if (model.mainCards && model.mainCards.length > 0) {
    for (const card of model.mainCards) {
      mainCol.appendChild(renderMainCard(doc, card));
    }
  }

  // 兼容旧 items 字段
  if (model.items && model.items.length > 0) {
    const listCard = doc.createElement("section");
    listCard.className = "zd-proj-overview__card";
    listCard.appendChild(makeCardHeader(doc, model.listTitle?.trim() || "最近资料"));

    const list = doc.createElement("div");
    list.className = "zd-proj-overview__items";
    for (const item of model.items) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__item-row";
      btn.addEventListener("click", () => item.onOpen());

      const iTitle = doc.createElement("span");
      iTitle.className = "zd-proj-overview__item-title";
      iTitle.textContent = item.title;
      btn.appendChild(iTitle);

      if (item.statusLabel) {
        const badge = doc.createElement("span");
        badge.className = "zd-proj-overview__item-badge";
        badge.textContent = item.statusLabel;
        btn.appendChild(badge);
      }

      if (item.meta) {
        const meta = doc.createElement("span");
        meta.className = "zd-proj-overview__item-meta";
        meta.textContent = item.meta;
        btn.appendChild(meta);
      }

      list.appendChild(btn);
    }
    listCard.appendChild(list);
    mainCol.appendChild(listCard);
  }

  // 资源入口（科研：数据与脚本；课程：课程资源；竞赛：外部文件夹；生活：关联笔记）
  const resEl = renderResourcesCard(doc, model);
  if (resEl) mainCol.appendChild(resEl);

  const hasMain = mainCol.childElementCount > 0;
  const hasSide = Boolean((model.sideCards && model.sideCards.length > 0) || model.statsSummary);
  if (hasSide) {
    const sideCol = doc.createElement(hasMain ? "aside" : "div");
    sideCol.className = hasMain ? "zd-proj-overview__side-col" : "zd-proj-overview__side-grid";
    sideCol.setAttribute("aria-label", "项目摘要与清单");

    if (model.sideCards) {
      for (const sc of model.sideCards) {
        sideCol.appendChild(renderSideCard(doc, sc));
      }
    }
    if (model.statsSummary) {
      sideCol.appendChild(renderStatsSummaryCard(doc, model.statsSummary));
    }

    if (hasMain) {
      const layout = doc.createElement("div");
      layout.className = "zd-proj-overview__grid";
      layout.appendChild(mainCol);
      layout.appendChild(sideCol);
      root.appendChild(layout);
    } else {
      root.appendChild(sideCol);
    }
  } else {
    root.appendChild(mainCol);
  }

  if (model.bottomSlot) {
    const bottom = doc.createElement("div");
    bottom.className = "zd-proj-overview__bottom";
    model.bottomSlot(bottom);
    root.appendChild(bottom);
  }

  container.replaceChildren(root);
}
