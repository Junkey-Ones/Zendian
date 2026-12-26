import type { FullProjectTimelineResult, TimelineZoomScale } from "../services/task-views";

export interface ProjectTimelineViewModel {
  timeline: FullProjectTimelineResult;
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

/**
 * 渲染支持 7/14/30 天缩放与独立里程碑标记的项目/跨项目甘特视图。
 * 仅使用标准 DOM 与现有语义 class。
 */
export function renderProjectTimelineView(
  container: HTMLElement,
  model: ProjectTimelineViewModel,
): void {
  const { timeline } = model;
  const doc = container.ownerDocument;
  const root = doc.createElement("section");
  root.className = "zd-tl-view";
  root.setAttribute("aria-label", "甘特时间线");

  const header = doc.createElement("div");
  header.className = "zc-timeline-filters";

  const zoomGroup = doc.createElement("div");
  zoomGroup.className = "zc-timeline-filters";
  for (const opt of ZOOM_OPTIONS) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = `zc-timeline-filter${timeline.zoom === opt.key ? " is-active" : ""}`;
    btn.textContent = opt.label;
    btn.setAttribute("aria-pressed", String(timeline.zoom === opt.key));
    btn.addEventListener("click", () => model.onZoom(opt.key));
    zoomGroup.appendChild(btn);
  }
  header.appendChild(zoomGroup);

  const navGroup = doc.createElement("div");
  navGroup.className = "zc-timeline-filters";
  const prevBtn = doc.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "zc-timeline-filter";
  prevBtn.textContent = "上一周期";
  prevBtn.addEventListener("click", () => model.onShift(-1));
  const todayBtn = doc.createElement("button");
  todayBtn.type = "button";
  todayBtn.className = "zc-timeline-filter";
  todayBtn.textContent = "回到今天";
  todayBtn.addEventListener("click", () => model.onToday());
  const nextBtn = doc.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "zc-timeline-filter";
  nextBtn.textContent = "下一周期";
  nextBtn.addEventListener("click", () => model.onShift(1));
  navGroup.append(prevBtn, todayBtn, nextBtn);
  header.appendChild(navGroup);

  if (timeline.unscheduledCount > 0 && model.onOpenUnscheduled) {
    const unschedBtn = doc.createElement("button");
    unschedBtn.type = "button";
    unschedBtn.className = "zc-timeline-filter";
    unschedBtn.textContent = `未排期 ${timeline.unscheduledCount}`;
    unschedBtn.addEventListener("click", () => model.onOpenUnscheduled?.());
    header.appendChild(unschedBtn);
  }

  root.appendChild(header);

  const meta = doc.createElement("div");
  meta.className = "zc-snapshot-meta";
  const first = timeline.days[0]?.key ?? "";
  const last = timeline.days[timeline.days.length - 1]?.key ?? "";
  meta.textContent = `${first} 至 ${last} · 已排期 ${timeline.scheduledCount} 项 · 未排期 ${timeline.unscheduledCount} 项`;
  root.appendChild(meta);

  // 独立里程碑行（不与任务截止点混用）
  if (timeline.milestones.length > 0) {
    const msRow = doc.createElement("div");
    msRow.className = "zc-list";
    const msHead = doc.createElement("div");
    msHead.className = "zc-row-sub";
    msHead.textContent = "◆ 里程碑";
    msRow.appendChild(msHead);
    for (const ms of timeline.milestones) {
      const item = doc.createElement("div");
      item.className = "zc-row";
      item.textContent = `◆ ${ms.name}（${ms.date}${ms.completed ? " · 已完成" : ""}）`;
      msRow.appendChild(item);
    }
    root.appendChild(msRow);
  }

  if (timeline.bars.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zc-empty";
    empty.textContent = "当前时间窗内无排期任务";
    root.appendChild(empty);
    container.replaceChildren(root);
    return;
  }

  const list = doc.createElement("div");
  list.className = "zc-list";
  const totalCols = Math.max(1, timeline.days.length);
  for (const bar of timeline.bars) {
    const row = doc.createElement("button");
    row.type = "button";
    row.className = "zc-row zc-clickable";
    row.setAttribute("aria-label", `${bar.projectName} · ${bar.title} · ${bar.dateLabel ?? ""}`);
    row.addEventListener("click", () => bar.onOpen());

    const main = doc.createElement("div");
    main.className = "zc-row-main";
    const badges: string[] = [];
    if (bar.continuesStart) badges.push("←延续");
    if (bar.startOnly) badges.push("截止未定");
    if (bar.dueOnly) badges.push("仅截止");
    if (bar.overdue) badges.push("逾期");
    if (bar.completed) badges.push("已完成");
    if (bar.continuesEnd) badges.push("延续→");

    const title = doc.createElement("span");
    title.className = "zc-row-text";
    title.textContent = `${bar.title}${badges.length ? ` · ${badges.join(" / ")}` : ""}`;
    const sub = doc.createElement("span");
    sub.className = "zc-row-sub";
    const startPct = Math.round((bar.start / totalCols) * 100);
    const widthPct = Math.max(4, Math.round(((bar.end - bar.start + 1) / totalCols) * 100));
    sub.textContent = `${bar.projectName} · ${bar.dateLabel ?? ""} · 窗口位置 ${startPct}%–${Math.min(100, startPct + widthPct)}%`;

    main.append(title, sub);
    row.appendChild(main);
    list.appendChild(row);
  }

  root.appendChild(list);
  container.replaceChildren(root);
}
