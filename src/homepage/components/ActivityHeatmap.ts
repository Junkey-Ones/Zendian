export interface ActivityHeatmapDay {
  date: string;
  value: number;
}

export interface ActivityHeatmapSummary {
  label: string;
  value: string | number;
  unit?: string;
}

export interface ActivityHeatmapOptions {
  minWeeks?: number;
  maxWeeks?: number;
  tooltipUnit?: string;
  summary?: ActivityHeatmapSummary[];
  onSelectDay?: (dateKey: string) => void;
  showDayDetail?: boolean;
  thresholds?: readonly [number, number, number, number];
}

/**
 * Mounts the compact activity rhythm used by both the homepage and project analytics.
 * The returned disposer must be called before the host is emptied.
 */
export function mountActivityHeatmap(
  host: HTMLElement,
  input: ActivityHeatmapDay[],
  options: ActivityHeatmapOptions = {},
): () => void {
  const days = [...input].sort((left, right) => left.date.localeCompare(right.date));
  const minWeeks = options.minWeeks ?? 8;
  const maxWeeks = options.maxWeeks ?? 52;
  const tooltipUnit = options.tooltipUnit ?? "次活动";

  const wrap = host.createDiv({ cls: "homepage-heatmap-wrap zd-activity-heatmap-wrap" });
  const monthsEl = wrap.createDiv({ cls: "homepage-heatmap-months", attr: { "data-months": "" } });
  const bodyEl = wrap.createDiv({ cls: "homepage-heatmap-body" });
  const dayLabelsEl = bodyEl.createDiv({ cls: "homepage-heatmap-days" });
  for (const label of ["一", "二", "三", "四", "五", "六", "日"]) {
    dayLabelsEl.createDiv({ cls: "homepage-heatmap-day-label", text: label });
  }
  const gridEl = bodyEl.createDiv({ cls: "homepage-heatmap-grid" });

  const legend = wrap.createDiv({ cls: "homepage-heatmap-legend" });
  legend.createSpan({ cls: "homepage-heatmap-legend-label", text: "少" });
  for (let level = 0; level <= 4; level++) {
    const swatch = legend.createDiv({
      cls: "homepage-heatmap-cell homepage-heatmap-legend-cell",
      attr: { "data-level": String(level), "aria-hidden": "true" },
    });
    if (options.thresholds) {
      const low = level ? options.thresholds[level - 1] : 0;
      const high = options.thresholds[level];
      swatch.title = (high ? (low === high - 1 ? String(low) : low + "–" + (high - 1)) : low + "+") + " 篇";
    }
  }
  legend.createSpan({ cls: "homepage-heatmap-legend-label", text: "多" });

  const detail = options.showDayDetail ? legend.createSpan({ cls: "zd-rhythm-detail" }) : null;
  let summaryEl: HTMLElement | null = null;
  if (options.summary?.length) {
    const summary = host.createDiv({ cls: "homepage-rhythm-summary zd-activity-heatmap-summary" });
    summaryEl = summary;
    for (const item of options.summary) {
      const stat = summary.createDiv({ cls: "homepage-rhythm-stat" });
      stat.createDiv({ cls: "homepage-rhythm-stat-label", text: item.label });
      const valueRow = stat.createDiv({ cls: "homepage-rhythm-stat-value-row" });
      valueRow.createSpan({ cls: "homepage-rhythm-stat-value", text: String(item.value) });
      if (item.unit) valueRow.createSpan({ cls: "homepage-rhythm-stat-unit", text: item.unit });
    }
  }

  let frame: number | null = null;
  let disposed = false;
  let lastWeeks = 0;

  const render = () => {
    if (disposed || !host.isConnected) return;
    const styles = window.getComputedStyle(host);
    const cellSize = Number.parseFloat(styles.getPropertyValue("--rhythm-cell-size")) || 14;
    const cellGap = Number.parseFloat(styles.getPropertyValue("--rhythm-cell-gap")) || 3;
    const labelsWidth = dayLabelsEl.offsetWidth || 16;
    const availableWidth = Math.max(0, bodyEl.clientWidth - labelsWidth - 8);
    const visibleWeeks = Math.max(
      minWeeks,
      Math.min(maxWeeks, Math.floor((availableWidth + cellGap) / (cellSize + cellGap))),
    );
    if (visibleWeeks === lastWeeks) return;
    lastWeeks = visibleWeeks;
    const visibleDays = days.slice(-visibleWeeks * 7);
    host.style.setProperty("--rhythm-weeks", String(visibleWeeks));

    const maxValue = Math.max(1, ...days.map((day) => day.value));
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    const range = visibleDays.length ? `${visibleDays[0].date} – ${todayKey} · ${visibleWeeks} 周` : "";
    if (detail) {
      detail.textContent = range;
      gridEl.onmouseleave = () => { detail.textContent = range; };
    }
    gridEl.empty();
    for (const [index, day] of visibleDays.entries()) {
      const ratio = day.value / maxValue;
      const level = options.thresholds ? options.thresholds.filter(t => day.value >= t).length : day.value <= 0 ? 0 : ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
      const isFuture = day.date > todayKey;
      const clickable = !isFuture && Boolean(options.onSelectDay);
      const cell = gridEl.createDiv({
        cls: `homepage-heatmap-cell${clickable ? " is-clickable" : ""}`,
        attr: {
          "data-level": String(level),
          "data-date": day.date,
          "aria-label": clickable
            ? `${day.date} · ${day.value} ${tooltipUnit}（点击查看当日回顾）`
            : `${day.date} · ${day.value} ${tooltipUnit}`,
          ...(clickable ? { role: "button", tabindex: detail && day.date !== todayKey ? "-1" : "0" } : {}),
        },
      });
      if (isFuture) cell.addClass("is-future");
      if (detail && day.date === todayKey) cell.addClass("is-today");
      if (clickable) {
        if (detail) {
          cell.onblur = () => { detail.textContent = range; };
          cell.onmouseenter = cell.onfocus = () => {
            detail.textContent = day.date + " 周" + "一二三四五六日"[index % 7] + " · " + day.value + " " + tooltipUnit;
          };
        }
        cell.addEventListener("click", () => options.onSelectDay?.(day.date));
        cell.addEventListener("keydown", (evt) => {
          if (detail && evt.key.startsWith("Arrow")) {
            const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[evt.key];
            if (!step) return;
            evt.preventDefault();
            const next = gridEl.children[index + step] as HTMLElement | undefined;
            if (next?.classList.contains("is-clickable")) {
              cell.tabIndex = -1;
              next.tabIndex = 0;
              next.focus();
            }
            return;
          }
          if (evt.key === "Enter" || evt.key === " ") {
            evt.preventDefault();
            options.onSelectDay?.(day.date);
          }
        });
      }
    }

    monthsEl.empty();
    const monthMarks: Array<{ col: number; text: string }> = [];
    let previousMonth = "";
    visibleDays.forEach((day, index) => {
      const month = day.date.slice(5, 7);
      if (!month || month === previousMonth) return;
      previousMonth = month;
      const col = Math.floor(index / 7) + 1;
      const text = `${Number(month)}月`;
      const last = monthMarks[monthMarks.length - 1];
      if (!last) {
        monthMarks.push({ col, text });
        return;
      }
      if (last.col === 1 && col <= 2) {
        monthMarks[monthMarks.length - 1] = { col, text };
        return;
      }
      if (col - last.col >= (detail ? 2 : 3)) {
        monthMarks.push({ col, text });
      }
    });
    for (const mark of monthMarks) {
      const label = monthsEl.createSpan({
        cls: "homepage-heatmap-month-label",
        text: mark.text,
      });
      label.style.gridColumn = String(mark.col);
      if (detail && mark.col === visibleWeeks) label.addClass("is-end");
    }
  };

  const scheduleRender = () => {
    if (disposed) return;
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      frame = null;
      render();
    });
  };

  const observer = typeof ResizeObserver === "undefined"
    ? null
    : new ResizeObserver(scheduleRender);
  observer?.observe(bodyEl);
  scheduleRender();

  return () => {
    disposed = true;
    observer?.disconnect();
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    wrap.remove();
    summaryEl?.remove();
  };
}
