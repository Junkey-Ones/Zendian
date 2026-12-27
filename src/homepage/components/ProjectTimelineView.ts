/**
 * ProjectTimelineView — 项目与跨项目甘特图（支持 7 / 14 / 30 天缩放与独立里程碑轨）
 *
 * 复用山隐 week-plan.css 视觉语言，纯展示控件，不直接读写 Vault。
 */

import type { FullProjectTimelineResult, TimelineBarItem, TimelineZoomScale } from "../services/task-views";

export interface ProjectTimelineViewModel {
  timeline: FullProjectTimelineResult;
  compactHeader?: boolean;
  /** 项目控制台只展示单个项目时，不显示无意义的项目折叠组。 */
  singleProject?: boolean;
  onZoom: (zoom: TimelineZoomScale) => void;
  onShift: (delta: number) => void;
  onToday: () => void;
  onOpenUnscheduled?: () => void;
}

const ZOOM_OPTIONS: readonly { key: TimelineZoomScale; label: string }[] = [
  { key: "7d", label: "7 天" },
  { key: "14d", label: "14 天" },
  { key: "30d", label: "30 天" },
];

const SVG_NS = "http://www.w3.org/2000/svg";
const GROUP_TONE_COUNT = 5;
const collapsedByHost = new WeakMap<HTMLElement, Set<string>>();

function getCollapsedSet(host: HTMLElement): Set<string> {
  let set = collapsedByHost.get(host);
  if (!set) {
    set = new Set<string>();
    collapsedByHost.set(host, set);
  }
  return set;
}

function formatShortDate(key: string): string {
  const m = key.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}/${m[2]}` : key;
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

function buildBarAriaLabel(bar: TimelineBarItem): string {
  const tags: string[] = [];
  if (bar.continuesStart) tags.push("延续自窗口之前");
  if (bar.continuesEnd) tags.push("延续至窗口之后");
  if (bar.startOnly) tags.push("截止未定");
  if (bar.dueOnly) tags.push("仅截止日期");
  if (bar.overdue) tags.push("已逾期");
  if (bar.completed) tags.push("已完成");
  return [bar.projectName, bar.title, bar.dateLabel ?? "", ...tags].filter(Boolean).join("，");
}

/**
 * 渲染支持 7/14/30 天缩放与独立里程碑标记的项目/跨项目甘特视图。
 */
export function renderProjectTimelineView(
  container: HTMLElement,
  model: ProjectTimelineViewModel,
): void {
  const { timeline } = model;
  const doc = container.ownerDocument;
  const dayCount = Math.max(1, timeline.days.length);
  const firstKey = timeline.days[0]?.key ?? "";
  const lastKey = timeline.days[timeline.days.length - 1]?.key ?? "";
  const collapsedSet = getCollapsedSet(container);

  const root = doc.createElement("section");
  root.className = "zd-week-plan zd-tl-view";
  if (model.singleProject) root.dataset.singleProject = "true";
  root.dataset.zoom = timeline.zoom;
  root.setAttribute("aria-label", `甘特时间线 ${firstKey} 至 ${lastKey}`);
  root.style.setProperty("--zd-wp-days", String(dayCount));

  // ── 顶部栏：标题 + 缩放 + 翻页 + 未排期入口 ──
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
  titleEl.textContent = model.compactHeader && firstKey
    ? firstKey.slice(0, 4) === lastKey.slice(0, 4)
      ? firstKey.slice(0, 4) + " 年"
      : firstKey.slice(0, 4) + " – " + lastKey.slice(0, 4)
    : timeline.zoom === "7d" ? "七日甘特图" : timeline.zoom === "14d" ? "十四日甘特图" : "三十日甘特图";

  titleWrap.append(iconEl, titleEl);

  if (timeline.unscheduledCount > 0) {
    if (model.onOpenUnscheduled) {
      const unschedBtn = doc.createElement("button");
      unschedBtn.type = "button";
      unschedBtn.className = "zd-week-plan__unscheduled zd-week-plan__unscheduled--btn";
      unschedBtn.textContent = `${model.compactHeader ? "全部未排期" : "未排期"} ${timeline.unscheduledCount} 项`;
      if (model.compactHeader) unschedBtn.title = "查看全部未排期任务，含已完成";
      unschedBtn.addEventListener("click", () => model.onOpenUnscheduled?.());
      titleWrap.appendChild(unschedBtn);
    } else {
      const unschedBadge = doc.createElement("span");
      unschedBadge.className = "zd-week-plan__unscheduled";
      unschedBadge.textContent = `未排期 ${timeline.unscheduledCount} 项`;
      titleWrap.appendChild(unschedBadge);
    }
  }

  const controls = doc.createElement("div");
  controls.className = "zd-week-plan__controls";

  const zoomGroup = doc.createElement("div");
  zoomGroup.className = "zd-tl-view__zoom";
  zoomGroup.setAttribute("role", "group");
  zoomGroup.setAttribute("aria-label", "时间尺度");
  for (const opt of ZOOM_OPTIONS) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-tl-view__zoom-btn";
    btn.textContent = opt.label;
    btn.setAttribute("aria-pressed", String(timeline.zoom === opt.key));
    if (timeline.zoom === opt.key) btn.dataset.active = "true";
    btn.addEventListener("click", () => model.onZoom(opt.key));
    zoomGroup.appendChild(btn);
  }
  controls.appendChild(zoomGroup);

  const todayBtn = doc.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = "zd-week-plan__today-btn";
  todayBtn.textContent = "今天";
  todayBtn.setAttribute("aria-label", "回到今天");
  todayBtn.addEventListener("click", () => model.onToday());
  controls.appendChild(todayBtn);

  const pager = doc.createElement("div");
  pager.className = "zd-week-plan__pager";

  const prevBtn = doc.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "zd-week-plan__nav-btn";
  prevBtn.setAttribute("aria-label", "上一周期");
  prevBtn.appendChild(createChevronIcon(doc, "prev"));
  prevBtn.addEventListener("click", () => model.onShift(-1));

  const rangeEl = doc.createElement("span");
  rangeEl.className = "zd-week-plan__range";
  rangeEl.textContent = firstKey && lastKey ? `${formatShortDate(firstKey)} - ${formatShortDate(lastKey)}` : "";

  const nextBtn = doc.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "zd-week-plan__nav-btn";
  nextBtn.setAttribute("aria-label", "下一周期");
  nextBtn.appendChild(createChevronIcon(doc, "next"));
  nextBtn.addEventListener("click", () => model.onShift(1));

  pager.append(prevBtn, rangeEl, nextBtn);
  controls.appendChild(pager);

  header.append(titleWrap, controls);
  root.appendChild(header);

  if (!model.compactHeader) {
    const meta = doc.createElement("div");
    meta.className = "zd-tl-view__meta";
    meta.textContent = `${firstKey} 至 ${lastKey} · 已排期 ${timeline.scheduledCount} 项 · 未排期 ${timeline.unscheduledCount} 项`;
    root.appendChild(meta);
  }

  // ── 可横向滚动的甘特画布（宽尺度与窄屏下保持任务列粘性固定） ──
  const scroller = doc.createElement("div");
  scroller.className = "zd-tl-view__scroller";

  const canvas = doc.createElement("div");
  canvas.className = "zd-tl-view__canvas";

  // 日期表头
  const gridHead = doc.createElement("div");
  gridHead.className = "zd-week-plan__grid-head zd-tl-view__grid-head";

  const axisLabel = doc.createElement("div");
  axisLabel.className = "zd-week-plan__axis-label zd-tl-view__sticky-col";
  axisLabel.textContent = model.compactHeader ? `区间任务 · ${timeline.bars.length} 项` : "任务（按项目）";
  gridHead.appendChild(axisLabel);

  const daysHead = doc.createElement("div");
  daysHead.className = "zd-week-plan__days-head";
  const dayCells: HTMLElement[] = [];
  const weekend = timeline.days.map(day => day.weekday === "周六" || day.weekday === "周日");
  for (const day of timeline.days) {
    const cell = doc.createElement("div");
    cell.className = "zd-week-plan__day-cell";
    cell.dataset.dayKey = day.key;
    if (weekend[dayCells.length]) cell.dataset.weekend = "true";
    dayCells.push(cell);
    if (day.today) cell.dataset.today = "true";

    const dateSpan = doc.createElement("span");
    dateSpan.className = "zd-week-plan__day-date";
    const shortDay = day.key.endsWith("-01")
      ? Number(day.key.slice(5, 7)) + "/1"
      : String(Number(day.key.slice(-2)));
    dateSpan.textContent = model.compactHeader ? shortDay : day.label;
    if (model.compactHeader) cell.title = day.key + " " + day.weekday;
    cell.appendChild(dateSpan);

    if (timeline.zoom !== "30d") {
      const wdSpan = doc.createElement("span");
      wdSpan.className = "zd-week-plan__day-weekday";
      wdSpan.textContent = day.weekday;
      cell.appendChild(wdSpan);
    }

    if (day.today && timeline.zoom !== "30d") {
      const todayTag = doc.createElement("span");
      todayTag.className = "zd-week-plan__day-today-tag";
      todayTag.textContent = "今天";
      cell.appendChild(todayTag);
    }

    daysHead.appendChild(cell);
  }
  gridHead.appendChild(daysHead);
  canvas.appendChild(gridHead);

  // 独立里程碑轨道（不与任务截止点混用）
  if (timeline.milestones.length > 0) {
    const msRow = doc.createElement("div");
    msRow.className = "zd-tl-view__milestone-row";
    msRow.setAttribute("aria-label", "里程碑节点");

    const msAxis = doc.createElement("div");
    msAxis.className = "zd-tl-view__milestone-axis zd-tl-view__sticky-col";
    msAxis.textContent = "◆ 里程碑";
    msRow.appendChild(msAxis);

    const msTrack = doc.createElement("div");
    msTrack.className = "zd-week-plan__track zd-tl-view__milestone-track";
    for (let i = 0; i < dayCount; i++) {
      const slot = doc.createElement("span");
      slot.className = "zd-week-plan__slot";
      slot.style.gridColumn = `${i + 1} / ${i + 2}`;
      if (timeline.days[i]?.today) slot.dataset.today = "true";
      if (weekend[i]) slot.dataset.weekend = "true";
      msTrack.appendChild(slot);
    }

    for (const ms of timeline.milestones) {
      const col = Math.max(0, Math.min(dayCount - 1, Math.trunc(ms.column)));
      const marker = doc.createElement("span");
      marker.className = "zd-tl-view__milestone-marker";
      marker.style.gridColumn = `${col + 1} / ${col + 2}`;
      if (ms.completed) marker.dataset.completed = "true";
      const label = `里程碑：${ms.name}（${ms.date}${ms.completed ? "，已完成" : ""}）`;
      marker.title = label;
      marker.setAttribute("aria-label", label);
      msTrack.appendChild(marker);
    }

    msRow.appendChild(msTrack);
    canvas.appendChild(msRow);
  }

  // 主体分组
  if (timeline.bars.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-week-plan__empty";
    const emptyTitle = doc.createElement("p");
    emptyTitle.className = "zd-week-plan__empty-title";
    emptyTitle.textContent = "当前时间窗内无排期任务";
    empty.appendChild(emptyTitle);
    if (timeline.unscheduledCount > 0) {
      const hint = doc.createElement("p");
      hint.className = "zd-week-plan__empty-hint";
      hint.textContent = `还有 ${timeline.unscheduledCount} 项待排期任务`;
      empty.appendChild(hint);
    }
    canvas.appendChild(empty);
  } else {
    const body = doc.createElement("div");
    body.className = "zd-week-plan__body";

    type Interval = { start: number; end: number };
    let hovered: Interval | undefined;
    let focused: Interval | undefined;
    const highlightDates = () => {
      const range = hovered ?? focused;
      dayCells.forEach((cell, index) => {
        if (range && index >= range.start && index <= range.end) cell.dataset.highlighted = "true";
        else delete cell.dataset.highlighted;
      });
    };

    const groupsMap = new Map<string, { name: string; bars: TimelineBarItem[] }>();
    for (const bar of timeline.bars) {
      const key = bar.projectKey || bar.projectName || "default";
      const entry = groupsMap.get(key) ?? { name: bar.projectName || "未分组", bars: [] };
      entry.bars.push(bar);
      groupsMap.set(key, entry);
    }

    let groupIndex = 0;
    for (const [groupKey, group] of groupsMap.entries()) {
      const isCollapsed = !model.singleProject && collapsedSet.has(groupKey);
      const groupEl = doc.createElement("section");
      groupEl.className = "zd-week-plan__group";
      groupEl.dataset.tone = String(groupIndex % GROUP_TONE_COUNT);
      if (isCollapsed) groupEl.dataset.collapsed = "true";
      groupIndex++;

      const rowsWrap = doc.createElement("div");
      rowsWrap.className = "zd-week-plan__rows";
      rowsWrap.hidden = isCollapsed;
      if (!model.singleProject) {
        const groupHeader = doc.createElement("button");
        groupHeader.type = "button";
        groupHeader.className = "zd-week-plan__group-header zd-tl-view__group-header";
        groupHeader.setAttribute("aria-expanded", isCollapsed ? "false" : "true");

        const headerSticky = doc.createElement("span");
        headerSticky.className = "zd-tl-view__group-sticky";
        const chevron = doc.createElement("span");
        chevron.className = "zd-week-plan__group-chevron";
        chevron.setAttribute("aria-hidden", "true");
        chevron.appendChild(createChevronIcon(doc, "down"));
        const gName = doc.createElement("span");
        gName.className = "zd-week-plan__group-name";
        gName.textContent = group.name;
        gName.title = group.name;
        const gCount = doc.createElement("span");
        gCount.className = "zd-week-plan__group-count";
        gCount.textContent = String(group.bars.length);
        headerSticky.append(chevron, gName, gCount);
        groupHeader.appendChild(headerSticky);

        groupHeader.addEventListener("click", () => {
          const nextCollapsed = !rowsWrap.hidden;
          rowsWrap.hidden = nextCollapsed;
          if (nextCollapsed) {
            collapsedSet.add(groupKey);
            groupEl.dataset.collapsed = "true";
          } else {
            collapsedSet.delete(groupKey);
            delete groupEl.dataset.collapsed;
          }
          groupHeader.setAttribute("aria-expanded", nextCollapsed ? "false" : "true");
        });

        groupEl.appendChild(groupHeader);
      }

      for (const bar of group.bars) {
        const start = Math.max(0, Math.min(dayCount - 1, Math.trunc(bar.start)));
        const end = bar.point ? start : Math.max(start, Math.min(dayCount - 1, Math.trunc(bar.end)));
        const srLabel = buildBarAriaLabel(bar);

        const rowBtn = doc.createElement("button");
        rowBtn.type = "button";
        rowBtn.className = "zd-week-plan__row";
        if (bar.completed) rowBtn.dataset.completed = "true";
        if (bar.overdue && !bar.completed) rowBtn.dataset.overdue = "true";
        rowBtn.setAttribute("aria-label", srLabel);
        rowBtn.title = srLabel;
        if (model.compactHeader) {
          const interval = { start, end };
          rowBtn.addEventListener("mouseenter", () => { hovered = interval; highlightDates(); });
          rowBtn.addEventListener("mouseleave", () => { hovered = undefined; highlightDates(); });
          rowBtn.addEventListener("focus", () => { focused = interval; highlightDates(); });
          rowBtn.addEventListener("blur", () => { focused = undefined; highlightDates(); });
        }
        rowBtn.addEventListener("click", () => bar.onOpen());

        const rowHead = doc.createElement("div");
        rowHead.className = "zd-week-plan__row-head zd-tl-view__sticky-col";
        const titleSpan = doc.createElement("span");
        titleSpan.className = "zd-week-plan__row-title";
        titleSpan.textContent = bar.title.trim() || "未命名任务";
        rowHead.appendChild(titleSpan);

        const rangeWrap = doc.createElement("span");
        rangeWrap.className = "zd-week-plan__row-range";
        if (bar.overdue && !bar.completed) {
          const tag = doc.createElement("span");
          tag.className = "zd-week-plan__overdue-tag";
          tag.textContent = "逾期";
          rangeWrap.appendChild(tag);
        }
        if (bar.dateLabel) {
          const dt = doc.createElement("span");
          dt.textContent = bar.dateLabel;
          rangeWrap.appendChild(dt);
        }
        if (rangeWrap.childElementCount > 0) rowHead.appendChild(rangeWrap);

        const track = doc.createElement("div");
        track.className = "zd-week-plan__track";
        track.setAttribute("aria-hidden", "true");

        for (let i = 0; i < dayCount; i++) {
          const slot = doc.createElement("span");
          slot.className = "zd-week-plan__slot";
          slot.style.gridColumn = `${i + 1} / ${i + 2}`;
          if (timeline.days[i]?.today) slot.dataset.today = "true";
          if (weekend[i]) slot.dataset.weekend = "true";
          if (i >= start && i <= end) {
            slot.dataset.active = "true";
            if ((bar.point || bar.dueOnly) && i === start) slot.dataset.point = "true";
          }
          track.appendChild(slot);
        }

        if (bar.startOnly) {
          const startMarker = doc.createElement("span");
          startMarker.className = "zd-week-plan__start-only";
          startMarker.style.gridColumn = `${start + 1} / ${start + 2}`;
          if (bar.completed) startMarker.dataset.completed = "true";
          track.appendChild(startMarker);
        } else if (bar.point || bar.dueOnly) {
          const point = doc.createElement("span");
          point.className = "zd-week-plan__point";
          point.style.gridColumn = `${start + 1} / ${start + 2}`;
          if (bar.overdue && !bar.completed) point.dataset.overdue = "true";
          if (bar.completed) point.dataset.completed = "true";
          track.appendChild(point);
        } else {
          const barEl = doc.createElement("span");
          barEl.className = "zd-week-plan__bar";
          barEl.style.gridColumn = `${start + 1} / ${end + 2}`;
          if (bar.continuesStart) barEl.dataset.continuesStart = "true";
          if (bar.continuesEnd) barEl.dataset.continuesEnd = "true";
          if (bar.overdue && !bar.completed) barEl.dataset.overdue = "true";
          if (bar.completed) barEl.dataset.completed = "true";
          track.appendChild(barEl);
        }

        rowBtn.append(rowHead, track);
        rowsWrap.appendChild(rowBtn);
      }

      groupEl.appendChild(rowsWrap);
      body.appendChild(groupEl);
    }

    canvas.appendChild(body);
  }

  scroller.appendChild(canvas);
  root.appendChild(scroller);

  // 独立里程碑可读清单（防止多里程碑同日或宽窗口下标签重叠）
  if (timeline.milestones.length > 0) {
    const msChips = doc.createElement("div");
    msChips.className = "zd-tl-view__milestone-list";
    for (const ms of timeline.milestones) {
      const chip = doc.createElement("span");
      chip.className = "zd-tl-view__milestone-chip";
      if (ms.completed) chip.dataset.completed = "true";
      chip.textContent = `◆ ${ms.name} · ${formatShortDate(ms.date)}${ms.completed ? "（已完成）" : ""}`;
      msChips.appendChild(chip);
    }
    root.appendChild(msChips);
  }

  container.replaceChildren(root);
}
