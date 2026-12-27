/**
 * MonthCalendar — 山隐月历排期组件（纯展示控件）
 *
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export interface MonthCalendarItem {
  id: string;
  title: string;
  project?: string;
  dateLabel?: string;
  priority?: "urgent" | "high" | "normal" | "low";
  tone?: number;
  point?: boolean;
  completed?: boolean;
  label: string;
  onOpen: () => void;
}

export interface MonthCalendarDay {
  key: string;
  day: number;
  inMonth: boolean;
  today: boolean;
  selected: boolean;
  bars: readonly {
    id: string;
    title: string;
    tone?: number;
    point?: boolean;
    startOnly?: boolean;
    continuesStart?: boolean;
    continuesEnd?: boolean;
    label: string;
    onOpen: () => void;
  }[];
  overflowCount?: number;
}

export interface MonthCalendarModel {
  monthLabel: string;
  weekdays?: readonly string[];
  days: readonly MonthCalendarDay[];
  selectedDateLabel: string;
  selectedItems: readonly MonthCalendarItem[];
  unscheduledCount: number;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectDay: (key: string) => void;
  onPrevDay?: () => void;
  onNextDay?: () => void;
  onOpenUnscheduled?: () => void;
  /** 可选：将选中日期详情栏渲染到外部容器，避免与外层侧栏形成三栏挤压 */
  sideHost?: HTMLElement;
  /** 当外层已有独立的未排期任务卡片时隐藏底部重复入口 */
  hideUnscheduledFooter?: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;
const PRIORITY_TEXT: Record<NonNullable<MonthCalendarItem["priority"]>, string> = {
  urgent: "紧急",
  high: "高",
  normal: "普通",
  low: "低",
};
const TONE_COUNT = 5;

function toneOf(value: number | undefined): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : 0;
  return String(n % TONE_COUNT);
}

function createCalendarIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const rect = doc.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "3");
  rect.setAttribute("y", "4");
  rect.setAttribute("width", "18");
  rect.setAttribute("height", "18");
  rect.setAttribute("rx", "2.5");
  svg.appendChild(rect);

  const line = doc.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", "3");
  line.setAttribute("y1", "10");
  line.setAttribute("x2", "21");
  line.setAttribute("y2", "10");
  svg.appendChild(line);

  const pinL = doc.createElementNS(SVG_NS, "line");
  pinL.setAttribute("x1", "8");
  pinL.setAttribute("y1", "2.5");
  pinL.setAttribute("x2", "8");
  pinL.setAttribute("y2", "6");
  svg.appendChild(pinL);

  const pinR = doc.createElementNS(SVG_NS, "line");
  pinR.setAttribute("x1", "16");
  pinR.setAttribute("y1", "2.5");
  pinR.setAttribute("x2", "16");
  pinR.setAttribute("y2", "6");
  svg.appendChild(pinR);

  return svg;
}

function createChevronIcon(doc: Document, direction: "prev" | "next"): SVGSVGElement {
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
  path.setAttribute("d", direction === "prev" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6");
  svg.appendChild(path);

  return svg;
}

/**
 * 将山隐月历排期组件渲染到目标容器。
 */
export function renderMonthCalendar(
  container: HTMLElement,
  model: MonthCalendarModel,
): void {
  const doc = container.ownerDocument;
  const weekdays = model.weekdays?.length === 7 ? model.weekdays : DEFAULT_WEEKDAYS;

  const root = doc.createElement("section");
  root.className = "zd-month-cal";
  root.setAttribute("aria-label", `${model.monthLabel}月历排期`);

  const layout = doc.createElement("div");
  layout.className = "zd-month-cal__layout";

  // ── 左侧：月历主卡 ──
  const mainCard = doc.createElement("div");
  mainCard.className = "zd-month-cal__main";

  const header = doc.createElement("header");
  header.className = "zd-month-cal__header";

  const titleWrap = doc.createElement("div");
  titleWrap.className = "zd-month-cal__title-wrap";

  const iconEl = doc.createElement("span");
  iconEl.className = "zd-month-cal__icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.appendChild(createCalendarIcon(doc));

  const titleEl = doc.createElement("h3");
  titleEl.className = "zd-month-cal__title";
  titleEl.textContent = model.monthLabel;

  titleWrap.appendChild(iconEl);
  titleWrap.appendChild(titleEl);

  const controls = doc.createElement("div");
  controls.className = "zd-month-cal__controls";

  const todayBtn = doc.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = "zd-month-cal__today-btn";
  todayBtn.textContent = "今天";
  todayBtn.setAttribute("aria-label", "回到今天");
  todayBtn.addEventListener("click", () => {
    model.onToday();
  });

  const pager = doc.createElement("div");
  pager.className = "zd-month-cal__pager";

  const prevMonthBtn = doc.createElement("button");
  prevMonthBtn.type = "button";
  prevMonthBtn.className = "zd-month-cal__nav-btn";
  prevMonthBtn.setAttribute("aria-label", "上个月");
  prevMonthBtn.appendChild(createChevronIcon(doc, "prev"));
  prevMonthBtn.addEventListener("click", () => {
    model.onPrevMonth();
  });

  const nextMonthBtn = doc.createElement("button");
  nextMonthBtn.type = "button";
  nextMonthBtn.className = "zd-month-cal__nav-btn";
  nextMonthBtn.setAttribute("aria-label", "下个月");
  nextMonthBtn.appendChild(createChevronIcon(doc, "next"));
  nextMonthBtn.addEventListener("click", () => {
    model.onNextMonth();
  });

  pager.appendChild(prevMonthBtn);
  pager.appendChild(nextMonthBtn);
  controls.appendChild(todayBtn);
  controls.appendChild(pager);

  header.appendChild(titleWrap);
  header.appendChild(controls);
  mainCard.appendChild(header);

  // 星期表头
  const weekdayRow = doc.createElement("div");
  weekdayRow.className = "zd-month-cal__weekdays";
  weekdayRow.setAttribute("aria-hidden", "true");
  for (const label of weekdays) {
    const cell = doc.createElement("div");
    cell.className = "zd-month-cal__weekday";
    cell.textContent = label;
    weekdayRow.appendChild(cell);
  }
  mainCard.appendChild(weekdayRow);

  // 日期网格
  const grid = doc.createElement("div");
  grid.className = "zd-month-cal__grid";
  grid.setAttribute("role", "grid");

  // 同周相邻两天保留同一任务的行号。换周或从溢出列表重新出现时重新标注标题。
  let previous = new Map<string, number>();
  for (const [index, day] of model.days.entries()) {
    if (index % 7 === 0) previous.clear();
    const lanes = new Map<string, number>();
    for (const bar of day.bars) {
      const lane = previous.get(bar.id);
      if (lane !== undefined && bar.continuesStart) lanes.set(bar.id, lane);
    }
    const used = new Set(lanes.values());
    for (const bar of day.bars) {
      if (lanes.has(bar.id)) continue;
      let lane = 1;
      while (used.has(lane)) lane++;
      used.add(lane);
      lanes.set(bar.id, lane);
    }
    const cell = doc.createElement("div");
    cell.className = "zd-month-cal__cell";
    cell.setAttribute("role", "gridcell");
    if (!day.inMonth) cell.dataset.outside = "true";
    if (day.today) cell.dataset.today = "true";
    if (day.selected) cell.dataset.selected = "true";
    cell.addEventListener("click", () => {
      model.onSelectDay(day.key);
    });

    const dayBtn = doc.createElement("button");
    dayBtn.type = "button";
    dayBtn.className = "zd-month-cal__day-btn";
    dayBtn.setAttribute("aria-pressed", day.selected ? "true" : "false");
    if (day.today) dayBtn.setAttribute("aria-current", "date");
    const countTotal = day.bars.length + (day.overflowCount ?? 0);
    dayBtn.setAttribute(
      "aria-label",
      `${day.key}${day.today ? "，今天" : ""}${countTotal > 0 ? `，${countTotal} 项任务` : ""}`,
    );
    dayBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      model.onSelectDay(day.key);
    });

    const dayNum = doc.createElement("span");
    dayNum.className = "zd-month-cal__day-num";
    dayNum.textContent = String(day.day);
    dayBtn.appendChild(dayNum);
    cell.appendChild(dayBtn);

    if (day.bars.length > 0) {
      const barsWrap = doc.createElement("div");
      barsWrap.className = "zd-month-cal__bars";

      for (const bar of day.bars) {
        const barBtn = doc.createElement("button");
        barBtn.type = "button";
        barBtn.className = bar.point ? "zd-month-cal__point-chip" : "zd-month-cal__bar-chip";
        barBtn.dataset.tone = toneOf(bar.tone);
        const joined = bar.continuesStart && previous.has(bar.id);
        const extendsRight = bar.continuesEnd && index % 7 !== 6 &&
          model.days[index + 1]?.bars.some(next => next.id === bar.id);
        if (joined) barBtn.dataset.continuesStart = "true";
        if (extendsRight) barBtn.dataset.continuesEnd = "true";
        barBtn.style.gridRow = String(lanes.get(bar.id));
        barBtn.title = bar.label;
        if (!joined && extendsRight) {
          let span = 1;
          while (index % 7 + span < 7 && model.days[index + span]?.bars.some(next => next.id === bar.id)) span++;
          barBtn.style.setProperty("--zd-mc-span", String(span));
        }
        barBtn.setAttribute("aria-label", bar.label);
        barBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          bar.onOpen();
        });

        if (bar.point) {
          const diamond = doc.createElement("span");
          diamond.className = "zd-month-cal__diamond";
          if (bar.startOnly) diamond.dataset.startOnly = "true";
          diamond.setAttribute("aria-hidden", "true");
          barBtn.appendChild(diamond);
        }

        const text = doc.createElement("span");
        text.className = "zd-month-cal__chip-text";
        text.textContent = joined ? "" : bar.title.trim() || "未命名任务";
        barBtn.appendChild(text);

        barsWrap.appendChild(barBtn);
      }

      if (day.overflowCount && day.overflowCount > 0) {
        const moreBtn = doc.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "zd-month-cal__overflow";
        moreBtn.style.gridRow = String(Math.max(...used) + 1);
        moreBtn.textContent = `另 ${day.overflowCount} 项`;
        moreBtn.setAttribute("aria-label", `查看 ${day.key} 其余 ${day.overflowCount} 项任务`);
        moreBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          model.onSelectDay(day.key);
        });
        barsWrap.appendChild(moreBtn);
      }

      cell.appendChild(barsWrap);
    }

    previous = lanes;
    grid.appendChild(cell);
  }

  mainCard.appendChild(grid);

  // ── 右侧：选中日期详情栏 ──
  const sideCard = doc.createElement("aside");
  sideCard.className = "zd-month-cal__side";
  sideCard.setAttribute("aria-label", `${model.selectedDateLabel} 排期详情`);

  const sideHead = doc.createElement("div");
  sideHead.className = "zd-month-cal__side-header";

  const sideTitleWrap = doc.createElement("div");
  sideTitleWrap.className = "zd-month-cal__side-title-wrap";

  const sideIcon = doc.createElement("span");
  sideIcon.className = "zd-month-cal__side-icon";
  sideIcon.setAttribute("aria-hidden", "true");
  sideIcon.appendChild(createCalendarIcon(doc));

  const sideTitle = doc.createElement("h4");
  sideTitle.className = "zd-month-cal__side-title";
  sideTitle.textContent = model.selectedDateLabel.replace(/\s+/g, "") + " · " + model.selectedItems.length + "项";

  sideTitleWrap.appendChild(sideIcon);
  sideTitleWrap.appendChild(sideTitle);
  sideHead.appendChild(sideTitleWrap);

  if (model.onPrevDay || model.onNextDay) {
    const dayPager = doc.createElement("div");
    dayPager.className = "zd-month-cal__pager";

    const prevDayBtn = doc.createElement("button");
    prevDayBtn.type = "button";
    prevDayBtn.className = "zd-month-cal__nav-btn";
    prevDayBtn.setAttribute("aria-label", "前一天");
    prevDayBtn.disabled = !model.onPrevDay;
    prevDayBtn.appendChild(createChevronIcon(doc, "prev"));
    if (model.onPrevDay) {
      prevDayBtn.addEventListener("click", () => model.onPrevDay?.());
    }

    const nextDayBtn = doc.createElement("button");
    nextDayBtn.type = "button";
    nextDayBtn.className = "zd-month-cal__nav-btn";
    nextDayBtn.setAttribute("aria-label", "后一天");
    nextDayBtn.disabled = !model.onNextDay;
    nextDayBtn.appendChild(createChevronIcon(doc, "next"));
    if (model.onNextDay) {
      nextDayBtn.addEventListener("click", () => model.onNextDay?.());
    }

    dayPager.appendChild(prevDayBtn);
    dayPager.appendChild(nextDayBtn);
    sideHead.appendChild(dayPager);
  }

  sideCard.appendChild(sideHead);

  if (model.selectedItems.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-month-cal__empty";
    empty.textContent = "当天暂无排期任务";
    sideCard.appendChild(empty);
  } else {
    const list = doc.createElement("div");
    list.className = "zd-month-cal__item-list";

    for (const item of model.selectedItems) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-month-cal__item";
      btn.dataset.tone = toneOf(item.tone);
      if (item.completed) btn.dataset.completed = "true";
      btn.setAttribute("aria-label", item.label);
      btn.addEventListener("click", () => item.onOpen());

      const titleRow = doc.createElement("div");
      titleRow.className = "zd-month-cal__item-title";
      const projectPrefix = item.project?.trim();
      const taskTitleText = item.title.trim() || "未命名任务";
      const nameSpan = doc.createElement("span");
      nameSpan.className = "zd-month-cal__item-name";
      nameSpan.textContent = taskTitleText;
      titleRow.appendChild(nameSpan);
      if (item.priority && item.priority !== "normal") {
        const priSpan = doc.createElement("span");
        priSpan.className = "zd-month-cal__priority";
        priSpan.dataset.priority = item.priority;
        priSpan.textContent = PRIORITY_TEXT[item.priority];
        titleRow.appendChild(priSpan);
      }

      btn.appendChild(titleRow);

      if (projectPrefix || item.dateLabel) {
        const metaRow = doc.createElement("div");
        metaRow.className = "zd-month-cal__item-meta";

        if (projectPrefix) {
          const project = doc.createElement("span");
          project.className = "zd-month-cal__item-project";
          project.textContent = projectPrefix;
          project.title = projectPrefix;
          metaRow.appendChild(project);
        }

        if (item.dateLabel) {
          const dateSpan = doc.createElement("span");
          dateSpan.className = "zd-month-cal__item-date";
          dateSpan.textContent = item.dateLabel;
          metaRow.appendChild(dateSpan);
        }

        btn.appendChild(metaRow);
      }

      list.appendChild(btn);
    }

    sideCard.appendChild(list);
  }

  // 未排期入口提示
  if (!model.hideUnscheduledFooter && model.unscheduledCount > 0) {
    if (model.onOpenUnscheduled) {
      const unBtn = doc.createElement("button");
      unBtn.type = "button";
      unBtn.className = "zd-month-cal__unscheduled";
      unBtn.textContent = `未排期（${model.unscheduledCount} 项）`;
      unBtn.addEventListener("click", () => model.onOpenUnscheduled?.());
      sideCard.appendChild(unBtn);
    } else {
      const unBadge = doc.createElement("div");
      unBadge.className = "zd-month-cal__unscheduled";
      unBadge.textContent = `未排期（${model.unscheduledCount} 项）`;
      sideCard.appendChild(unBadge);
    }
  }

  layout.appendChild(mainCard);
  if (model.sideHost) {
    root.dataset.externalSide = "true";
    const sideWrap = doc.createElement("div");
    sideWrap.className = "zd-month-cal zd-month-cal--side-only";
    sideWrap.appendChild(sideCard);
    model.sideHost.replaceChildren(sideWrap);
  } else {
    layout.appendChild(sideCard);
  }
  root.appendChild(layout);
  container.replaceChildren(root);
}
