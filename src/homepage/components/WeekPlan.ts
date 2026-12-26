/**
 * WeekPlan — 山隐七日甘特图（纯展示控件）
 *
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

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

function clampDayIndex(value: number, maxIndex: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(maxIndex, Math.trunc(value)));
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

function formatRangeText(days: WeekPlanModel["days"]): string {
  if (days.length === 0) return "";
  const first = days[0].label.trim();
  const last = days[days.length - 1].label.trim();
  if (!first) return last;
  if (!last || first === last) return first;
  return `${first} - ${last}`;
}

function formatRowRange(
  days: WeekPlanModel["days"],
  start: number,
  end: number,
  isPoint: boolean,
): string {
  const startLabel = days[start]?.label.trim() ?? "";
  if (isPoint || start === end) return startLabel;
  const endLabel = days[end]?.label.trim() ?? "";
  if (!startLabel) return endLabel;
  if (!endLabel || startLabel === endLabel) return startLabel;
  return `${startLabel} - ${endLabel}`;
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

  const root = doc.createElement("section");
  root.className = "zd-week-plan";
  const range = model.days.length ? model.days[0].key + " 至 " + model.days[dayCount - 1].key : "";
  root.setAttribute("aria-label", "七日计划 " + range);
  root.style.setProperty("--zd-wp-days", String(Math.max(1, dayCount)));

  // ── 顶部栏：标题、未排期提示、周切换与今天按钮 ──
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
  titleEl.textContent = model.days[0]?.today ? "未来七天" : "七日计划 " + range;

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

  // ── 日期表头 ──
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
  const visibleGroups = model.groups.filter((group) => group.rows.length > 0);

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
    const groupEl = doc.createElement("section");
    groupEl.className = "zd-week-plan__group";
    groupEl.dataset.tone = String(groupIndex % GROUP_TONE_COUNT);

    const groupHeader = doc.createElement("div");
    groupHeader.className = "zd-week-plan__group-header";

    const groupName = doc.createElement("span");
    groupName.className = "zd-week-plan__group-name";
    groupName.textContent = group.name.trim() || "未分组";
    groupName.title = groupName.textContent;
    groupHeader.appendChild(groupName);

    groupEl.appendChild(groupHeader);

    const rowsWrap = doc.createElement("div");
    rowsWrap.className = "zd-week-plan__rows";

    for (const row of group.rows) {
      const start = clampDayIndex(row.start, maxIndex);
      const end = row.point ? start : Math.max(start, clampDayIndex(row.end, maxIndex));

      const rowBtn = doc.createElement("button");
      rowBtn.type = "button";
      rowBtn.className = "zd-week-plan__row";
      rowBtn.setAttribute("aria-label", row.label);
      rowBtn.title = row.label;
      rowBtn.addEventListener("click", () => {
        row.onOpen();
      });

      const rowHead = doc.createElement("div");
      rowHead.className = "zd-week-plan__row-head";

      const titleSpan = doc.createElement("span");
      titleSpan.className = "zd-week-plan__row-title";
      titleSpan.textContent = row.title.trim() || "未命名任务";
      rowHead.appendChild(titleSpan);

      const rangeText = formatRowRange(model.days, start, end, row.point);
      if (rangeText) {
        const rowRange = doc.createElement("span");
        rowRange.className = "zd-week-plan__row-range";
        rowRange.textContent = rangeText;
        rowHead.appendChild(rowRange);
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
        track.appendChild(point);
      } else {
        const bar = doc.createElement("span");
        bar.className = "zd-week-plan__bar";
        bar.style.gridColumn = `${start + 1} / ${end + 2}`;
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
