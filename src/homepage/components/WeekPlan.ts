/**
 * WeekPlan — 山隐七日甘特图（纯展示控件）
 *
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

import { createSelectMenu } from "./SelectMenu";

export interface WeekPlanModel {
  days: readonly {
    key: string;
    label: string;
    weekday: string;
    today: boolean;
  }[];
  groups: readonly {
    name: string;
    rows: readonly {
      title: string;
      start: number;
      end: number;
      point: boolean;
      label: string;
      onOpen: () => void;
    }[];
  }[];
  unscheduled: number;
  onShift: (delta: number) => void;
  onToday: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_DAY_INDEX = 6;
const GROUP_TONE_COUNT = 5;
const FILTER_ALL = "__all__";

// 仅保存容器内的轻量 UI 状态（项目筛选、折叠态），不修改外部模型也不泄漏内存
const selectedFilterByHost = new WeakMap<HTMLElement, string>();
const collapsedGroupsByHost = new WeakMap<HTMLElement, Set<string>>();

function getCollapsedSet(host: HTMLElement): Set<string> {
  let set = collapsedGroupsByHost.get(host);
  if (!set) {
    set = new Set<string>();
    collapsedGroupsByHost.set(host, set);
  }
  return set;
}

function clampDayIndex(value: number, maxIndex: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(maxIndex, Math.trunc(value)));
}

function formatShortDateKey(key: string, fallback: string): string {
  const match = key.match(/^\d{4}-(\d{2})-(\d{2})$/);
  if (match) return `${match[1]}/${match[2]}`;
  return fallback.trim();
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

  const lineTop = doc.createElementNS(SVG_NS, "line");
  lineTop.setAttribute("x1", "3");
  lineTop.setAttribute("y1", "10");
  lineTop.setAttribute("x2", "21");
  lineTop.setAttribute("y2", "10");
  svg.appendChild(lineTop);

  const pinLeft = doc.createElementNS(SVG_NS, "line");
  pinLeft.setAttribute("x1", "8");
  pinLeft.setAttribute("y1", "2.5");
  pinLeft.setAttribute("x2", "8");
  pinLeft.setAttribute("y2", "6");
  svg.appendChild(pinLeft);

  const pinRight = doc.createElementNS(SVG_NS, "line");
  pinRight.setAttribute("x1", "16");
  pinRight.setAttribute("y1", "2.5");
  pinRight.setAttribute("x2", "16");
  pinRight.setAttribute("y2", "6");
  svg.appendChild(pinRight);

  return svg;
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

function formatRangeText(days: WeekPlanModel["days"]): string {
  if (days.length === 0) return "";
  const first = formatShortDateKey(days[0].key, days[0].label);
  const last = formatShortDateKey(days[days.length - 1].key, days[days.length - 1].label);
  if (!first) return last;
  if (!last || first === last) return first;
  return `${first} - ${last}`;
}

interface ParsedRowMeta {
  continuesStart: boolean;
  continuesEnd: boolean;
  startOnly: boolean;
  dueOnly: boolean;
  overdue: boolean;
  rangeText: string;
  srText: string;
}

function parseRowMeta(
  row: WeekPlanModel["groups"][number]["rows"][number],
  days: WeekPlanModel["days"],
  start: number,
  end: number,
): ParsedRowMeta {
  const winStart = days[0]?.key ?? "";
  const winEnd = days[days.length - 1]?.key ?? "";
  const todayKey = days.find((d) => d.today)?.key ?? "";

  const startMatch = row.label.match(/(\d{4}-\d{2}-\d{2})\s*开始/);
  const dueMatch = row.label.match(/(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?\s*截止/);
  const parsedStart = startMatch?.[1] ?? "";
  const parsedDue = dueMatch?.[1] ?? "";
  const parsedDueTime = dueMatch?.[2] ?? "";

  const effectiveFrom = parsedStart || parsedDue;
  const effectiveTo = parsedDue || parsedStart;

  const continuesStart = Boolean(winStart && effectiveFrom && effectiveFrom < winStart);
  const continuesEnd = Boolean(winEnd && effectiveTo && effectiveTo > winEnd);
  const startOnly = Boolean(parsedStart && !parsedDue);
  const dueOnly = Boolean(!parsedStart && parsedDue);
  const overdue = Boolean(todayKey && parsedDue && parsedDue < todayKey);

  let rangeText = "";
  if (parsedStart && parsedDue) {
    const s = formatShortDateKey(parsedStart, parsedStart);
    const e = formatShortDateKey(parsedDue, parsedDue);
    rangeText = s === e ? `${s}${parsedDueTime ? ` ${parsedDueTime}` : ""}` : `${s} - ${e}`;
  } else if (parsedDue) {
    rangeText = `${formatShortDateKey(parsedDue, parsedDue)}${parsedDueTime ? ` ${parsedDueTime}` : ""} 截止`;
  } else if (parsedStart) {
    rangeText = `${formatShortDateKey(parsedStart, parsedStart)} 开始`;
  } else {
    const sDay = days[start];
    const eDay = days[end];
    const sLabel = sDay ? formatShortDateKey(sDay.key, sDay.label) : "";
    const eLabel = eDay ? formatShortDateKey(eDay.key, eDay.label) : "";
    rangeText = row.point || start === end || !eLabel || sLabel === eLabel
      ? sLabel
      : `${sLabel} - ${eLabel}`;
  }

  const srParts = [row.label.trim() || row.title.trim() || "未命名任务"];
  const startKey = days[start]?.key;
  const endKey = days[end]?.key;
  if (!parsedStart && !parsedDue && startKey) {
    srParts.push(
      row.point || start === end || !endKey
        ? `日期 ${startKey}`
        : `${startKey} 至 ${endKey}`,
    );
  }
  if (continuesStart) srParts.push("延续自窗口之前");
  if (continuesEnd) srParts.push("延续至窗口之后");
  if (startOnly) srParts.push("截止未定");
  if (dueOnly) srParts.push("仅截止日期");
  if (overdue) srParts.push("已逾期");

  return {
    continuesStart,
    continuesEnd,
    startOnly,
    dueOnly,
    overdue,
    rangeText,
    srText: srParts.join("，"),
  };
}

/**
 * 将七日甘特图渲染到目标容器。
 */
export function renderWeekPlan(
  container: HTMLElement,
  model: WeekPlanModel,
): void {
  const doc = container.ownerDocument;
  const dayCount = model.days.length;
  const maxIndex = dayCount > 0 ? Math.min(MAX_DAY_INDEX, dayCount - 1) : MAX_DAY_INDEX;
  const allVisibleGroups = model.groups.filter((group) => group.rows.length > 0);
  const groupNames = Array.from(
    new Set(allVisibleGroups.map((g) => g.name.trim() || "未分组")),
  );
  const collapsedSet = getCollapsedSet(container);

  let activeFilter = selectedFilterByHost.get(container) ?? FILTER_ALL;
  if (activeFilter !== FILTER_ALL && !groupNames.includes(activeFilter)) {
    activeFilter = FILTER_ALL;
    selectedFilterByHost.set(container, FILTER_ALL);
  }

  const root = doc.createElement("section");
  root.className = "zd-week-plan";
  const range = model.days.length ? `${model.days[0].key} 至 ${model.days[dayCount - 1].key}` : "";
  root.setAttribute("aria-label", `七日计划 ${range}`.trim());
  root.style.setProperty("--zd-wp-days", String(Math.max(1, dayCount)));

  // ── 顶部栏：标题、未排期提示、项目筛选、周切换与今天按钮 ──
  const header = doc.createElement("header");
  header.className = "zd-week-plan__header";

  const titleWrap = doc.createElement("div");
  titleWrap.className = "zd-week-plan__title-wrap";

  const iconEl = doc.createElement("span");
  iconEl.className = "zd-week-plan__icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.appendChild(createCalendarIcon(doc));

  const titleEl = doc.createElement("h3");
  titleEl.className = "zd-week-plan__title";
  titleEl.textContent = model.days[0]?.today ? "未来七天" : "七日计划";

  titleWrap.appendChild(iconEl);
  titleWrap.appendChild(titleEl);

  if (model.unscheduled > 0) {
    const unscheduledBadge = doc.createElement("span");
    unscheduledBadge.className = "zd-week-plan__unscheduled";
    unscheduledBadge.textContent = `未排期 ${model.unscheduled} 项`;
    titleWrap.appendChild(unscheduledBadge);
  }

  const controls = doc.createElement("div");
  controls.className = "zd-week-plan__controls";

  if (groupNames.length >= 2) {
    const filterWrap = doc.createElement("div");
    filterWrap.className = "zd-week-plan__filter";
    const filterMenu = createSelectMenu(doc, {
      value: activeFilter,
      ariaLabel: "按项目筛选七日计划",
      options: [
        { value: FILTER_ALL, label: "全部项目" },
        ...groupNames.map((name) => ({ value: name, label: name })),
      ],
      onChange: (value) => {
        selectedFilterByHost.set(container, value);
        renderWeekPlan(container, model);
      },
    });
    filterWrap.appendChild(filterMenu);
    controls.appendChild(filterWrap);
  }

  const todayBtn = doc.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = "zd-week-plan__today-btn";
  todayBtn.textContent = "今天";
  todayBtn.setAttribute("aria-label", "回到今天");
  todayBtn.addEventListener("click", () => {
    model.onToday();
  });

  const pager = doc.createElement("div");
  pager.className = "zd-week-plan__pager";

  const prevBtn = doc.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "zd-week-plan__nav-btn";
  prevBtn.setAttribute("aria-label", "上一周");
  prevBtn.appendChild(createChevronIcon(doc, "prev"));
  prevBtn.addEventListener("click", () => {
    model.onShift(-7);
  });

  const rangeEl = doc.createElement("span");
  rangeEl.className = "zd-week-plan__range";
  rangeEl.textContent = formatRangeText(model.days);

  const nextBtn = doc.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "zd-week-plan__nav-btn";
  nextBtn.setAttribute("aria-label", "下一周");
  nextBtn.appendChild(createChevronIcon(doc, "next"));
  nextBtn.addEventListener("click", () => {
    model.onShift(7);
  });

  pager.appendChild(prevBtn);
  pager.appendChild(rangeEl);
  pager.appendChild(nextBtn);

  controls.appendChild(todayBtn);
  controls.appendChild(pager);

  header.appendChild(titleWrap);
  header.appendChild(controls);
  root.appendChild(header);

  // ── 日期表头（窄屏吸顶） ──
  if (dayCount > 0) {
    const timelineHead = doc.createElement("div");
    timelineHead.className = "zd-week-plan__grid-head";

    const axisLabel = doc.createElement("div");
    axisLabel.className = "zd-week-plan__axis-label";
    axisLabel.textContent = "任务（按项目）";
    timelineHead.appendChild(axisLabel);

    const daysHead = doc.createElement("div");
    daysHead.className = "zd-week-plan__days-head";

    for (const day of model.days) {
      const dayCell = doc.createElement("div");
      dayCell.className = "zd-week-plan__day-cell";
      dayCell.dataset.dayKey = day.key;
      if (day.today) {
        dayCell.dataset.today = "true";
      }

      const dateText = doc.createElement("span");
      dateText.className = "zd-week-plan__day-date";
      dateText.textContent = day.label;

      const weekText = doc.createElement("span");
      weekText.className = "zd-week-plan__day-weekday";
      weekText.textContent = day.weekday;

      dayCell.appendChild(dateText);
      dayCell.appendChild(weekText);

      if (day.today) {
        const todayTag = doc.createElement("span");
        todayTag.className = "zd-week-plan__day-today-tag";
        todayTag.textContent = "今天";
        dayCell.appendChild(todayTag);
      }

      daysHead.appendChild(dayCell);
    }

    timelineHead.appendChild(daysHead);
    root.appendChild(timelineHead);
  }

  // ── 主体：分组列表或空态 ──
  const visibleGroups = activeFilter === FILTER_ALL
    ? allVisibleGroups
    : allVisibleGroups.filter((g) => (g.name.trim() || "未分组") === activeFilter);

  if (visibleGroups.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-week-plan__empty";

    const emptyIcon = doc.createElement("div");
    emptyIcon.className = "zd-week-plan__empty-icon";
    emptyIcon.setAttribute("aria-hidden", "true");
    emptyIcon.appendChild(createCalendarIcon(doc));

    const emptyTitle = doc.createElement("p");
    emptyTitle.className = "zd-week-plan__empty-title";
    emptyTitle.textContent = "这七天暂无已排期任务";

    empty.appendChild(emptyIcon);
    empty.appendChild(emptyTitle);

    if (model.unscheduled > 0) {
      const emptyHint = doc.createElement("p");
      emptyHint.className = "zd-week-plan__empty-hint";
      emptyHint.textContent = `还有 ${model.unscheduled} 项待排期任务`;
      empty.appendChild(emptyHint);
    }

    root.appendChild(empty);
    container.replaceChildren(root);
    return;
  }

  const body = doc.createElement("div");
  body.className = "zd-week-plan__body";

  visibleGroups.forEach((group, groupIndex) => {
    const displayName = group.name.trim() || "未分组";
    const toneIndex = groupNames.indexOf(displayName);
    const isCollapsed = collapsedSet.has(displayName);

    const groupEl = doc.createElement("section");
    groupEl.className = "zd-week-plan__group";
    groupEl.dataset.tone = String((toneIndex >= 0 ? toneIndex : groupIndex) % GROUP_TONE_COUNT);
    if (isCollapsed) groupEl.dataset.collapsed = "true";

    const groupHeader = doc.createElement("button");
    groupHeader.type = "button";
    groupHeader.className = "zd-week-plan__group-header";
    groupHeader.setAttribute("aria-expanded", isCollapsed ? "false" : "true");

    const chevron = doc.createElement("span");
    chevron.className = "zd-week-plan__group-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.appendChild(createChevronIcon(doc, "down"));

    const groupName = doc.createElement("span");
    groupName.className = "zd-week-plan__group-name";
    groupName.textContent = displayName;
    groupName.title = displayName;

    const groupCount = doc.createElement("span");
    groupCount.className = "zd-week-plan__group-count";
    groupCount.textContent = `${group.rows.length}`;
    groupCount.setAttribute("aria-label", `${group.rows.length} 项任务`);

    groupHeader.appendChild(chevron);
    groupHeader.appendChild(groupName);
    groupHeader.appendChild(groupCount);

    const rowsWrap = doc.createElement("div");
    rowsWrap.className = "zd-week-plan__rows";
    rowsWrap.hidden = isCollapsed;

    groupHeader.addEventListener("click", () => {
      const nextCollapsed = !rowsWrap.hidden;
      rowsWrap.hidden = nextCollapsed;
      if (nextCollapsed) {
        collapsedSet.add(displayName);
        groupEl.dataset.collapsed = "true";
      } else {
        collapsedSet.delete(displayName);
        delete groupEl.dataset.collapsed;
      }
      groupHeader.setAttribute("aria-expanded", nextCollapsed ? "false" : "true");
    });

    groupEl.appendChild(groupHeader);

    for (const row of group.rows) {
      const start = clampDayIndex(row.start, maxIndex);
      const end = row.point ? start : Math.max(start, clampDayIndex(row.end, maxIndex));
      const meta = parseRowMeta(row, model.days, start, end);

      const rowBtn = doc.createElement("button");
      rowBtn.type = "button";
      rowBtn.className = "zd-week-plan__row";
      if (meta.overdue) rowBtn.dataset.overdue = "true";
      rowBtn.setAttribute("aria-label", meta.srText);
      rowBtn.title = meta.srText;
      rowBtn.addEventListener("click", () => {
        row.onOpen();
      });

      const rowHead = doc.createElement("div");
      rowHead.className = "zd-week-plan__row-head";

      const titleSpan = doc.createElement("span");
      titleSpan.className = "zd-week-plan__row-title";
      titleSpan.textContent = row.title.trim() || "未命名任务";
      rowHead.appendChild(titleSpan);

      const rangeWrap = doc.createElement("span");
      rangeWrap.className = "zd-week-plan__row-range";
      if (meta.overdue) {
        const overdueTag = doc.createElement("span");
        overdueTag.className = "zd-week-plan__overdue-tag";
        overdueTag.textContent = "逾期";
        rangeWrap.appendChild(overdueTag);
      }
      if (meta.rangeText) {
        const rangeTextNode = doc.createElement("span");
        rangeTextNode.textContent = meta.rangeText;
        rangeWrap.appendChild(rangeTextNode);
      }
      if (rangeWrap.childElementCount > 0) {
        rowHead.appendChild(rangeWrap);
      }

      const track = doc.createElement("div");
      track.className = "zd-week-plan__track";
      track.setAttribute("aria-hidden", "true");

      for (let i = 0; i < dayCount; i++) {
        const slot = doc.createElement("span");
        slot.className = "zd-week-plan__slot";
        slot.style.gridColumn = `${i + 1} / ${i + 2}`;
        if (model.days[i]?.today) {
          slot.dataset.today = "true";
        }
        if (i >= start && i <= end) {
          slot.dataset.active = "true";
          if (row.point && i === start) {
            slot.dataset.point = "true";
          }
        }
        track.appendChild(slot);
      }

      if (row.point) {
        const point = doc.createElement("span");
        point.className = "zd-week-plan__point";
        point.style.gridColumn = `${start + 1} / ${start + 2}`;
        if (meta.overdue) point.dataset.overdue = "true";
        track.appendChild(point);
      } else {
        const bar = doc.createElement("span");
        bar.className = "zd-week-plan__bar";
        bar.style.gridColumn = `${start + 1} / ${end + 2}`;
        if (meta.continuesStart) bar.dataset.continuesStart = "true";
        if (meta.continuesEnd) bar.dataset.continuesEnd = "true";
        if (meta.startOnly) bar.dataset.startOnly = "true";
        if (meta.overdue) bar.dataset.overdue = "true";
        track.appendChild(bar);
      }

      rowBtn.appendChild(rowHead);
      rowBtn.appendChild(track);
      rowsWrap.appendChild(rowBtn);
    }

    groupEl.appendChild(rowsWrap);
    body.appendChild(groupEl);
  });

  root.appendChild(body);
  container.replaceChildren(root);
}
