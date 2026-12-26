export interface TaskScheduleValue {
  date: string;
  time: string;
}

const ICONS = {
  calendar: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2v4M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  chevronLeft: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
  chevronRight: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
};

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function getViewportBounds(win: Window): { left: number; top: number; width: number; height: number } {
  const vv = win.visualViewport;
  if (vv) {
    return {
      left: vv.offsetLeft,
      top: vv.offsetTop,
      width: vv.width,
      height: vv.height,
    };
  }
  return {
    left: 0,
    top: 0,
    width: win.innerWidth,
    height: win.innerHeight,
  };
}

export function createTaskSchedulePicker(
  parent: HTMLElement,
  value: TaskScheduleValue,
  onChange: (value: TaskScheduleValue) => void,
): () => void {
  const doc = parent.ownerDocument;
  const win = doc.defaultView ?? window;
  let current = { ...value };
  let panel: HTMLElement | null = null;
  let backdrop: HTMLElement | null = null;
  let activeTrigger: HTMLButtonElement | null = null;
  let rafId: number | null = null;

  const dateTrigger = createTrigger(parent, "calendar", "选择日期", "选择截止日期");
  const timeTrigger = createTrigger(parent, "clock", "选择时间", "选择截止时间");

  const refreshTriggers = (): void => {
    setTriggerValue(dateTrigger, current.date || "选择日期", Boolean(current.date));
    setTriggerValue(timeTrigger, current.time || "选择时间", Boolean(current.time));
  };

  const emit = (next: Partial<TaskScheduleValue>): void => {
    current = { ...current, ...next };
    refreshTriggers();
    onChange({ ...current });
  };

  const cancelRaf = (): void => {
    if (rafId !== null) {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const removeBackdrop = (): void => {
    backdrop?.remove();
    backdrop = null;
  };

  const closePanel = (): void => {
    cancelRaf();
    removeBackdrop();
    panel?.remove();
    panel = null;
    activeTrigger?.setAttribute("aria-expanded", "false");
    activeTrigger = null;
  };

  const positionPanel = (): void => {
    if (!panel || !activeTrigger) return;
    const vp = getViewportBounds(win);
    const margin = 10;
    const gap = 8;
    const isPhoneClass = doc.body.classList.contains("is-phone");
    const isCompact = isPhoneClass || vp.width <= 520 || vp.height <= 520;

    if (isCompact) {
      if (!backdrop) {
        backdrop = doc.body.createDiv({ cls: "zendian-schedule-backdrop" });
        backdrop.addEventListener("click", () => closePanel());
      }
      panel.classList.add("is-compact-sheet");
      // 适配移动端软键盘与动态工具栏：跟随 visualViewport 底部定位并限制最大高度
      const bottomInset = Math.max(margin, Math.round(win.innerHeight - (vp.top + vp.height) + margin));
      const maxH = Math.max(200, Math.round(vp.height - margin * 2 - 8));
      panel.style.setProperty("--zd-sp-bottom", `${bottomInset}px`);
      panel.style.setProperty("--zd-sp-max-h", `${maxH}px`);
      panel.style.left = "";
      panel.style.top = "";
      panel.style.visibility = "visible";
      return;
    }

    removeBackdrop();
    panel.classList.remove("is-compact-sheet");
    panel.style.removeProperty("--zd-sp-bottom");

    const anchorRect = activeTrigger.getBoundingClientRect();
    // 先解除高度限制以读取自然高度
    panel.style.setProperty("--zd-sp-max-h", `${Math.max(200, Math.round(vp.height - margin * 2))}px`);
    const panelRect = panel.getBoundingClientRect();

    const vpRight = vp.left + vp.width;
    const vpBottom = vp.top + vp.height;
    const spaceBelow = vpBottom - margin - (anchorRect.bottom + gap);
    const spaceAbove = anchorRect.top - gap - (vp.top + margin);

    const openAbove = spaceBelow < panelRect.height && spaceAbove > spaceBelow;
    const availableSpace = Math.max(180, Math.round(openAbove ? spaceAbove : spaceBelow));
    const effectiveHeight = Math.min(panelRect.height, availableSpace);

    let left = anchorRect.left;
    if (left + panelRect.width > vpRight - margin) {
      left = vpRight - panelRect.width - margin;
    }
    left = Math.max(vp.left + margin, left);

    let top = openAbove
      ? anchorRect.top - effectiveHeight - gap
      : anchorRect.bottom + gap;
    top = Math.max(vp.top + margin, Math.min(vpBottom - margin - effectiveHeight, top));

    panel.style.setProperty("--zd-sp-max-h", `${availableSpace}px`);
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
    panel.style.visibility = "visible";
  };

  const schedulePosition = (event?: Event): void => {
    if (!panel) return;
    // 忽略弹层内部滚动（如时间列滑动），避免抖动与重排
    if (event?.type === "scroll" && event.target instanceof Node && panel.contains(event.target)) {
      return;
    }
    cancelRaf();
    rafId = win.requestAnimationFrame(() => {
      rafId = null;
      positionPanel();
    });
  };

  const openPanel = (trigger: HTMLButtonElement, kind: "date" | "time"): void => {
    if (activeTrigger === trigger && panel) {
      closePanel();
      return;
    }
    closePanel();
    activeTrigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    panel = doc.body.createDiv({
      cls: `zendian-schedule-popover zendian-schedule-popover--${kind}`,
      attr: { role: "dialog", "aria-label": kind === "date" ? "选择截止日期" : "选择截止时间" },
    });
    panel.style.visibility = "hidden";
    if (kind === "date") renderCalendar(panel, current.date, emit, closePanel);
    else renderTimePicker(panel, current.time, emit, closePanel);
    schedulePosition();
  };

  const onDateClick = () => openPanel(dateTrigger, "date");
  const onTimeClick = () => openPanel(timeTrigger, "time");
  dateTrigger.addEventListener("click", onDateClick);
  timeTrigger.addEventListener("click", onTimeClick);

  const onPointerDown = (event: PointerEvent): void => {
    if (!panel) return;
    const target = event.target as Node;
    if (panel.contains(target) || parent.contains(target) || backdrop?.contains(target)) return;
    closePanel();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && panel) {
      event.stopPropagation();
      const trigger = activeTrigger;
      closePanel();
      trigger?.focus();
    }
  };
  const onResizeOrScroll = (event: Event): void => schedulePosition(event);

  doc.addEventListener("pointerdown", onPointerDown);
  doc.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("resize", onResizeOrScroll);
  win.addEventListener("scroll", onResizeOrScroll, true);
  win.visualViewport?.addEventListener("resize", onResizeOrScroll);
  win.visualViewport?.addEventListener("scroll", onResizeOrScroll);
  refreshTriggers();

  return () => {
    closePanel();
    dateTrigger.removeEventListener("click", onDateClick);
    timeTrigger.removeEventListener("click", onTimeClick);
    doc.removeEventListener("pointerdown", onPointerDown);
    doc.removeEventListener("keydown", onKeyDown, true);
    win.removeEventListener("resize", onResizeOrScroll);
    win.removeEventListener("scroll", onResizeOrScroll, true);
    win.visualViewport?.removeEventListener("resize", onResizeOrScroll);
    win.visualViewport?.removeEventListener("scroll", onResizeOrScroll);
  };
}

function createTrigger(
  parent: HTMLElement,
  icon: "calendar" | "clock",
  placeholder: string,
  label: string,
): HTMLButtonElement {
  const button = parent.createEl("button", {
    cls: `zendian-task-schedule-trigger zendian-task-schedule-trigger--${icon}`,
    attr: { type: "button", "aria-label": label, "aria-haspopup": "dialog", "aria-expanded": "false" },
  });
  const iconEl = button.createSpan({ cls: "zendian-task-schedule-trigger__icon" });
  iconEl.innerHTML = ICONS[icon];
  button.createSpan({ cls: "zendian-task-schedule-trigger__value is-placeholder", text: placeholder });
  return button;
}

function setTriggerValue(button: HTMLButtonElement, text: string, hasValue: boolean): void {
  const value = button.querySelector<HTMLElement>(".zendian-task-schedule-trigger__value");
  if (!value) return;
  value.textContent = text;
  value.classList.toggle("is-placeholder", !hasValue);
}

function renderCalendar(
  panel: HTMLElement,
  selectedValue: string,
  onChange: (value: Partial<TaskScheduleValue>) => void,
  close: () => void,
): void {
  let visibleMonth = parseDate(selectedValue) || new Date();
  visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);

  const render = (): void => {
    panel.empty();
    const header = panel.createDiv({ cls: "zendian-calendar-header" });
    const prev = header.createEl("button", { cls: "zendian-picker-icon-btn", attr: { type: "button", "aria-label": "上个月" } });
    prev.innerHTML = ICONS.chevronLeft;
    header.createDiv({
      cls: "zendian-calendar-month",
      text: `${visibleMonth.getFullYear()}年 ${visibleMonth.getMonth() + 1}月`,
    });
    const next = header.createEl("button", { cls: "zendian-picker-icon-btn", attr: { type: "button", "aria-label": "下个月" } });
    next.innerHTML = ICONS.chevronRight;
    prev.addEventListener("click", () => {
      visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1);
      render();
    });
    next.addEventListener("click", () => {
      visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1);
      render();
    });

    const weekdays = panel.createDiv({ cls: "zendian-calendar-weekdays" });
    for (const day of ["一", "二", "三", "四", "五", "六", "日"]) weekdays.createSpan({ text: day });

    const grid = panel.createDiv({ cls: "zendian-calendar-grid" });
    const mondayOffset = (visibleMonth.getDay() + 6) % 7;
    const firstCell = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1 - mondayOffset);
    const today = formatDate(new Date());
    for (let index = 0; index < 42; index++) {
      const date = new Date(firstCell.getFullYear(), firstCell.getMonth(), firstCell.getDate() + index);
      const dateValue = formatDate(date);
      const button = grid.createEl("button", {
        cls: "zendian-calendar-day",
        text: String(date.getDate()),
        attr: { type: "button", "aria-label": dateValue },
      });
      button.classList.toggle("is-outside", date.getMonth() !== visibleMonth.getMonth());
      button.classList.toggle("is-today", dateValue === today);
      button.classList.toggle("is-selected", dateValue === selectedValue);
      button.addEventListener("click", () => {
        onChange({ date: dateValue });
        close();
      });
    }

    const footer = panel.createDiv({ cls: "zendian-picker-footer" });
    const clear = footer.createEl("button", { cls: "zendian-picker-text-btn", text: "清除", attr: { type: "button" } });
    const todayButton = footer.createEl("button", { cls: "zendian-picker-text-btn is-accent", text: "今天", attr: { type: "button" } });
    clear.addEventListener("click", () => { onChange({ date: "", time: "" }); close(); });
    todayButton.addEventListener("click", () => { onChange({ date: today }); close(); });
  };
  render();
}

function renderTimePicker(
  panel: HTMLElement,
  selectedValue: string,
  onChange: (value: Partial<TaskScheduleValue>) => void,
  close: () => void,
): void {
  const now = new Date();
  const match = selectedValue.match(/^(\d{2}):(\d{2})$/);
  let hour = match ? Number(match[1]) : now.getHours();
  let minute = match ? Number(match[2]) : now.getMinutes();

  panel.createDiv({ cls: "zendian-time-title", text: "选择时间" });
  const columns = panel.createDiv({ cls: "zendian-time-columns" });
  const hourColumn = createTimeColumn(columns, "小时", 24, hour, (value) => {
    hour = value;
  });
  const minuteColumn = createTimeColumn(columns, "分钟", 60, minute, (value) => {
    minute = value;
  });

  const footer = panel.createDiv({ cls: "zendian-picker-footer" });
  const clear = footer.createEl("button", { cls: "zendian-picker-text-btn", text: "清除", attr: { type: "button" } });
  const nowButton = footer.createEl("button", { cls: "zendian-picker-text-btn", text: "现在", attr: { type: "button" } });
  const confirm = footer.createEl("button", { cls: "zendian-picker-text-btn is-accent", text: "确定", attr: { type: "button" } });
  clear.addEventListener("click", () => { onChange({ time: "" }); close(); });
  nowButton.addEventListener("click", () => {
    const current = new Date();
    onChange({ time: `${String(current.getHours()).padStart(2, "0")}:${String(current.getMinutes()).padStart(2, "0")}` });
    close();
  });
  confirm.addEventListener("click", () => {
    onChange({ time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` });
    close();
  });

  const win = panel.ownerDocument.defaultView ?? window;
  win.requestAnimationFrame(() => {
    hourColumn.querySelector(".is-selected")?.scrollIntoView({ block: "center" });
    minuteColumn.querySelector(".is-selected")?.scrollIntoView({ block: "center" });
  });
}

function createTimeColumn(
  parent: HTMLElement,
  label: string,
  count: number,
  selected: number,
  onSelect: (value: number) => void,
): HTMLElement {
  const wrapper = parent.createDiv({ cls: "zendian-time-column-wrap" });
  wrapper.createDiv({ cls: "zendian-time-column-label", text: label });
  const column = wrapper.createDiv({ cls: "zendian-time-column", attr: { role: "listbox", "aria-label": label } });
  for (let value = 0; value < count; value++) {
    const button = column.createEl("button", {
      cls: `zendian-time-option${value === selected ? " is-selected" : ""}`,
      text: String(value).padStart(2, "0"),
      attr: { type: "button", role: "option", "aria-selected": String(value === selected) },
    });
    button.addEventListener("click", () => {
      for (const option of column.querySelectorAll(".zendian-time-option")) {
        option.classList.remove("is-selected");
        option.setAttribute("aria-selected", "false");
      }
      button.addClass("is-selected");
      button.setAttribute("aria-selected", "true");
      onSelect(value);
    });
  }
  return column;
}
