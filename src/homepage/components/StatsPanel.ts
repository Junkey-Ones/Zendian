/**
 * StatsPanel — 山隐数据统计面板（纯展示控件）
 *
 * 展示周期切换、去重指标汇总与可下钻项目明细，不包含业务逻辑，不读写 Vault。
 */

export interface StatsRangeOption {
  key: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

export interface StatsFileEntry {
  title: string;
  relativePath: string;
  onOpen: () => void;
}

export type StatsMetric = "task" | "note" | "clock";

export interface StatsTrendPoint {
  start: string;
  end: string;
  task: number;
  note: number;
  clock: number;
  incomplete: boolean;
}

export interface StatsProjectRow {
  focusSeconds?: number;
  key: string;
  name: string;
  tone?: number;
  completedTasks: number;
  updatedNotes: number;
  focusLabel: string;
  latestTitle?: string;
  expanded?: boolean;
  files?: readonly StatsFileEntry[];
  onToggleExpand?: () => void;
  onOpenProject?: () => void;
  onViewAllFiles?: () => void;
}

export interface StatsPanelModel {
  trend?: readonly StatsTrendPoint[];
  metric?: StatsMetric;
  onMetric?: (metric: StatsMetric) => void;
  rangeLabel: string;
  ranges: readonly StatsRangeOption[];
  completedTasks: number;
  updatedNotes: number;
  focusLabel: string;
  rows: readonly StatsProjectRow[];
  footnote?: string;
  error?: string;
  onPrevRange?: () => void;
  onNextRange?: () => void;
  onRetry?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TONE_COUNT = 5;

function toneOf(value: number | undefined, fallback: number): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : fallback;
  return String(n % TONE_COUNT);
}

function createChevronIcon(doc: Document, direction: "prev" | "next" | "down"): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    direction === "prev"
      ? "M15 18l-6-6 6-6"
      : direction === "next"
        ? "M9 18l6-6-6-6"
        : "M6 9l6 6 6-6",
  );
  svg.appendChild(path);
  return svg;
}

function createStatIcon(doc: Document, kind: "task" | "note" | "clock" | "file"): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", kind === "file" ? "13" : "18");
  svg.setAttribute("height", kind === "file" ? "13" : "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.65");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const p = (d: string) => {
    const el = doc.createElementNS(SVG_NS, "path");
    el.setAttribute("d", d);
    svg.appendChild(el);
  };
  if (kind === "task") {
    p("M9 11l2.2 2.2L15.5 9");
    p("M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z");
  } else if (kind === "note" || kind === "file") {
    p("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z");
    p("M14 2v6h6");
  } else {
    const c = doc.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", "12");
    c.setAttribute("cy", "12");
    c.setAttribute("r", "9");
    svg.appendChild(c);
    p("M12 7v5l3 2");
  }
  return svg;
}

/**
 * 将山隐数据统计面板渲染到目标容器。
 */
export function renderStatsPanel(
  container: HTMLElement,
  model: StatsPanelModel,
): void {
  const doc = container.ownerDocument;

  const root = doc.createElement("section");
  root.className = "zd-stats-panel";
  root.setAttribute("aria-label", "数据统计");

  // ── 顶部周期栏 ──
  const header = doc.createElement("header");
  header.className = "zd-stats-panel__header";

  const pager = doc.createElement("div");
  pager.className = "zd-stats-panel__pager";

  if (model.onPrevRange) {
    const prevBtn = doc.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "zd-stats-panel__nav-btn";
    prevBtn.setAttribute("aria-label", "上一周期");
    prevBtn.appendChild(createChevronIcon(doc, "prev"));
    prevBtn.addEventListener("click", () => model.onPrevRange?.());
    pager.appendChild(prevBtn);
  }

  const rangeText = doc.createElement("span");
  rangeText.className = "zd-stats-panel__range-label";
  rangeText.textContent = model.rangeLabel;
  pager.appendChild(rangeText);

  if (model.onNextRange) {
    const nextBtn = doc.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "zd-stats-panel__nav-btn";
    nextBtn.setAttribute("aria-label", "下一周期");
    nextBtn.appendChild(createChevronIcon(doc, "next"));
    nextBtn.addEventListener("click", () => model.onNextRange?.());
    pager.appendChild(nextBtn);
  }

  header.appendChild(pager);

  if (model.ranges.length > 0) {
    const tabs = doc.createElement("div");
    tabs.className = "zd-stats-panel__tabs";
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "统计周期");

    for (const opt of model.ranges) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-stats-panel__tab";
      btn.textContent = opt.label;
      btn.setAttribute("aria-pressed", opt.active ? "true" : "false");
      if (opt.active) btn.dataset.active = "true";
      btn.addEventListener("click", () => opt.onSelect());
      tabs.appendChild(btn);
    }

    header.appendChild(tabs);
  }

  root.appendChild(header);

  if (model.error) {
    const err = doc.createElement("div");
    err.className = "zd-stats-panel__error";
    err.setAttribute("role", "alert");
    const msg = doc.createElement("p");
    msg.className = "zd-stats-panel__error-text";
    msg.textContent = model.error;
    err.appendChild(msg);
    if (model.onRetry) {
      const retry = doc.createElement("button");
      retry.type = "button";
      retry.className = "zd-stats-panel__retry-btn";
      retry.textContent = "重试";
      retry.addEventListener("click", () => model.onRetry?.());
      err.appendChild(retry);
    }
    root.appendChild(err);
    container.replaceChildren(root);
    return;
  }

  // ── 3 张核心汇总卡 ──
  const cards = doc.createElement("div");
  cards.className = "zd-stats-panel__cards";
  const defs: readonly { kind: "task" | "note" | "clock"; label: string; value: string; unit?: string }[] = [
    { kind: "task", label: "完成任务", value: String(model.completedTasks), unit: "次" },
    { kind: "note", label: "更新笔记", value: String(model.updatedNotes), unit: "篇" },
    { kind: "clock", label: "专注记录", value: model.focusLabel.trim() || "未记录" },
  ];
  const buttons = new Map<StatsMetric, HTMLButtonElement>();
  for (const def of defs) {
    const card = doc.createElement("button");
    card.type = "button";
    card.title = "查看" + def.label + "趋势和项目排名";
    buttons.set(def.kind, card);
    card.className = "zd-stats-panel__card";

    const icon = doc.createElement("span");
    icon.className = "zd-stats-panel__card-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.appendChild(createStatIcon(doc, def.kind));

    const bodyWrap = doc.createElement("div");
    bodyWrap.className = "zd-stats-panel__card-body";

    const lbl = doc.createElement("span");
    lbl.className = "zd-stats-panel__card-label";
    lbl.textContent = def.label;

    const valWrap = doc.createElement("div");
    valWrap.className = "zd-stats-panel__card-val-wrap";

    const val = doc.createElement("span");
    val.className = "zd-stats-panel__card-val";
    val.textContent = def.value;
    valWrap.appendChild(val);

    if (def.unit) {
      const unit = doc.createElement("span");
      unit.className = "zd-stats-panel__card-unit";
      unit.textContent = def.unit;
      valWrap.appendChild(unit);
    }

    bodyWrap.appendChild(lbl);
    bodyWrap.appendChild(valWrap);
    card.appendChild(icon);
    card.appendChild(bodyWrap);
    cards.appendChild(card);
  }
  root.appendChild(cards);

  const chart = doc.createElement("section");
  chart.className = "zd-stats-trend";
  root.appendChild(chart);
  const entries: { row: StatsProjectRow; wrap: HTMLElement; cells: HTMLElement[] }[] = [];

  // ── 项目明细 ──
  const tableCard = doc.createElement("div");
  tableCard.className = "zd-stats-panel__table-card";

  const tableTitle = doc.createElement("h4");
  tableTitle.className = "zd-stats-panel__table-title";
  tableTitle.textContent = "项目明细";
  tableCard.appendChild(tableTitle);

  if (model.rows.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-stats-panel__empty";
    empty.textContent = "当前周期暂无可统计的项目活动";
    tableCard.appendChild(empty);
  } else {
    const list = doc.createElement("div");
    list.className = "zd-stats-panel__list";

    const colHead = doc.createElement("div");
    colHead.className = "zd-stats-panel__col-head";
    colHead.setAttribute("aria-hidden", "true");
    for (const label of ["项目", "完成任务", "更新笔记", "专注记录", "最近更新"]) {
      const cell = doc.createElement("span");
      cell.textContent = label;
      colHead.appendChild(cell);
    }
    list.appendChild(colHead);

    model.rows.forEach((row, index) => {
      const wrap = doc.createElement("div");
      wrap.className = "zd-stats-panel__row-wrap";
      wrap.dataset.tone = toneOf(row.tone, index);
      if (row.expanded) wrap.dataset.expanded = "true";

      const rowEl = doc.createElement("div");
      rowEl.className = "zd-stats-panel__row";

      const nameCell = doc.createElement("div");
      nameCell.className = "zd-stats-panel__row-name-cell";

      if (row.onToggleExpand) {
        const toggleBtn = doc.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "zd-stats-panel__toggle";
        toggleBtn.setAttribute("aria-expanded", row.expanded ? "true" : "false");
        toggleBtn.setAttribute("aria-label", `${row.expanded ? "收起" : "展开"} ${row.name} 明细`);
        toggleBtn.appendChild(createChevronIcon(doc, "down"));
        toggleBtn.addEventListener("click", () => row.onToggleExpand?.());
        nameCell.appendChild(toggleBtn);
      }

      if (row.onOpenProject) {
        const nameBtn = doc.createElement("button");
        nameBtn.type = "button";
        nameBtn.className = "zd-stats-panel__project-btn";
        nameBtn.textContent = row.name;
        nameBtn.addEventListener("click", () => row.onOpenProject?.());
        nameCell.appendChild(nameBtn);
      } else {
        const nameSpan = doc.createElement("span");
        nameSpan.className = "zd-stats-panel__project-name";
        nameSpan.textContent = row.name;
        nameCell.appendChild(nameSpan);
      }

      rowEl.appendChild(nameCell);

      const tasksCell = doc.createElement("span");
      tasksCell.className = "zd-stats-panel__metric";
      tasksCell.dataset.label = "完成";
      tasksCell.textContent = `${row.completedTasks} 项`;

      const notesCell = doc.createElement("span");
      notesCell.className = "zd-stats-panel__metric";
      notesCell.dataset.label = "笔记";
      notesCell.textContent = `${row.updatedNotes} 篇`;

      const focusCell = doc.createElement("span");
      focusCell.className = "zd-stats-panel__metric";
      focusCell.dataset.label = "专注";
      focusCell.textContent = row.focusLabel.trim() || "未记录";

      const latestCell = doc.createElement("span");
      latestCell.className = "zd-stats-panel__latest";
      latestCell.textContent = row.latestTitle?.trim() || "—";

      rowEl.appendChild(tasksCell);
      rowEl.appendChild(notesCell);
      rowEl.appendChild(focusCell);
      rowEl.appendChild(latestCell);
      wrap.appendChild(rowEl);

      if (row.expanded && row.files && row.files.length > 0) {
        const filesWrap = doc.createElement("div");
        filesWrap.className = "zd-stats-panel__files";
        for (const f of row.files) {
          const fBtn = doc.createElement("button");
          fBtn.type = "button";
          fBtn.className = "zd-stats-panel__file-btn";
          fBtn.title = f.relativePath;
          fBtn.appendChild(createStatIcon(doc, "file"));
          const fName = doc.createElement("span");
          fName.textContent = f.title;
          fBtn.appendChild(fName);
          fBtn.addEventListener("click", () => f.onOpen());
          filesWrap.appendChild(fBtn);
        }
        if (row.onViewAllFiles && row.updatedNotes > row.files.length) {
          const moreBtn = doc.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "zd-stats-panel__view-all-btn";
          moreBtn.textContent = `查看全部 ${row.updatedNotes} 篇 ›`;
          moreBtn.addEventListener("click", () => row.onViewAllFiles?.());
          filesWrap.appendChild(moreBtn);
        }
        wrap.appendChild(filesWrap);
      }

      entries.push({ row, wrap, cells: [tasksCell, notesCell, focusCell] });
      list.appendChild(wrap);
    });

    tableCard.appendChild(list);
  }

  root.appendChild(tableCard);

  const selectMetric = (metric: StatsMetric) => {
    const index = defs.findIndex(def => def.kind === metric);
    const label = defs[index].label;
    buttons.forEach((card, key) => card.setAttribute("aria-pressed", String(key === metric)));
    renderTrend(chart, model.trend ?? [], metric, label);
    const value = ({ row }: typeof entries[number]) => metric === "clock" ? row.focusSeconds ?? 0
      : metric === "note" ? row.updatedNotes : row.completedTasks;
    const sorted = [...entries].sort((a, b) => value(b) - value(a));
    const max = sorted.length ? value(sorted[0]) : 0;
    for (const entry of sorted) {
      entry.wrap.parentElement?.appendChild(entry.wrap);
      entry.cells.forEach((cell, i) => {
        const active = i === index && value(entry) > 0;
        cell.classList.toggle("is-ranked", active);
        cell.style.setProperty("--relative", active ? value(entry) / max * 100 + "%" : "0%");
      });
    }
    tableTitle.textContent = "项目明细" + (max ? " · 按" + label + "排序" : "");
  };
  buttons.forEach((button, key) => button.addEventListener("click", () => {
    model.onMetric?.(key);
    selectMetric(key);
  }));
  selectMetric(model.metric ?? "task");

  const noteText = model.footnote?.trim() || "更新笔记按文件身份去重，专注仅统计已记录的计时会话。";
  const footnote = doc.createElement("p");
  footnote.className = "zd-stats-panel__footnote";
  footnote.textContent = noteText;
  root.appendChild(footnote);

  container.replaceChildren(root);
}

function renderTrend(chart: HTMLElement, points: readonly StatsTrendPoint[], metric: StatsMetric, label: string): void {
  chart.replaceChildren();
  chart.hidden = !points.length;
  if (!points.length) return;
  const doc = chart.ownerDocument;
  const header = doc.createElement("div");
  header.className = "zd-stats-trend__head";
  const title = doc.createElement("strong");
  const step = points.length ? (Date.parse(points[0].end) - Date.parse(points[0].start)) / 86400000 + 1 : 1;
  title.textContent = label + "趋势" + (step > 1 ? " · 每 " + step + " 天一组" : "");
  const hint = doc.createElement("span");
  hint.textContent = metric === "task" ? "趋势按次数统计，项目明细只计当前已完成的任务"
    : metric === "note" ? "同一笔记跨日更新，周期总数只计一篇" : "仅统计已记录的专注时长";
  header.append(title, hint);
  chart.appendChild(header);
  const peak = Math.max(...points.map(p => p[metric]));
  const missing = metric === "note" && points.some(p => p.incomplete);
  if (!peak && !missing) {
    const empty = doc.createElement("div");
    empty.className = "zd-stats-trend__empty";
    empty.textContent = "该时段暂无" + label + (metric === "clock" ? "" : "记录");
    chart.appendChild(empty);
    return;
  }
  if (missing) hint.textContent = "虚线表示缺少笔记明细，统计仅包含已有记录";
  const peakIndex = points.findIndex(p => p[metric] === peak);
  const plot = doc.createElement("div");
  plot.className = "zd-stats-trend__plot";
  const format = (v: number) => metric === "clock" ? (v < 60 ? v + " 秒" : Math.round(v / 60) + " 分钟")
    : v + (metric === "task" ? " 次" : " 篇");
  const short = (date: string) => date.slice(5).replace("-", "/");
  points.forEach((p, index) => {
    const point = doc.createElement("div");
    point.className = "zd-stats-trend__point";
    const value = p[metric];
    const partial = metric === "note" && p.incomplete;
    const period = p.start === p.end ? p.start : p.start + " 至 " + p.end;
    const detail = period + " · " + (partial ? (value ? format(value) + "，部分明细缺失" : "缺少明细") : format(value));
    point.title = detail;
    point.tabIndex = index === 0 ? 0 : -1;
    point.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const target = event.key === "ArrowLeft" ? point.previousElementSibling : point.nextElementSibling;
      if (target) {
        point.tabIndex = -1;
        (target as HTMLElement).tabIndex = 0;
        (target as HTMLElement).focus();
      }
    });
    point.setAttribute("role", "img");
    point.setAttribute("aria-label", detail);
    const bar = doc.createElement("span");
    bar.className = "zd-stats-trend__bar";
    bar.style.setProperty("--level", peak ? value / peak * 100 + "%" : "0%");
    if (value) bar.dataset.filled = "true";
    if (partial) bar.dataset.partial = "true";
    const amount = doc.createElement("span");
    amount.className = "zd-stats-trend__value";
    if (value && (points.length <= 7 || index === peakIndex)) amount.textContent = format(value);
    const date = doc.createElement("span");
    date.className = "zd-stats-trend__date";
    if (points.length <= 7 || index === 0 || index === points.length - 1 || index === Math.floor(points.length / 2)) {
      date.textContent = short(index === points.length - 1 ? p.end : p.start);
    }
    const normal = hint.textContent;
    for (const event of ["focus", "mouseenter"]) point.addEventListener(event, () => { hint.textContent = detail; });
    for (const event of ["blur", "mouseleave"]) point.addEventListener(event, () => { hint.textContent = normal; });
    bar.appendChild(amount);
    point.append(bar, date);
    plot.appendChild(point);
  });
  chart.appendChild(plot);
}
