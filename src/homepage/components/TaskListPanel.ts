import { stateIcon, stateMark } from "./TaskFlow";
import { completionHint, flowLabel, type FlowSummary } from "../../services/task-flow";
/**
 * TaskListPanel — 山隐任务列表面板（纯展示控件）
 *
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type TaskListPriority = "urgent" | "high" | "normal" | "low";

export interface TaskListRow {
  id: string;
  title: string;
  flow?: FlowSummary;
  expandedTasks?: Set<string>;
  onToggleSubtask?: (index: number) => Promise<void>;
  completed: boolean;
  dateLabel?: string;
  priority: TaskListPriority;
  overdue?: boolean;
  point?: boolean;
  startOnly?: boolean;
  label: string;
  onToggle: (completed: boolean) => void;
  onOpen: () => void;
}

export interface TaskListGroup {
  key: string;
  name: string;
  tone?: number;
  collapsed?: boolean;
  rows: readonly TaskListRow[];
  onToggleCollapse?: () => void;
}

export interface TaskListFilterChip {
  key: string;
  label: string;
  count?: number;
  active: boolean;
  onSelect: () => void;
}

export interface TaskListPanelModel {
  compactMeta?: boolean;
  singleProject?: boolean;
  title?: string;
  scheduledCount: number;
  unscheduledCount: number;
  filters?: readonly TaskListFilterChip[];
  groups: readonly TaskListGroup[];
  error?: string;
  onRetry?: () => void;
  onCreate?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TONE_COUNT = 5;
const PRIORITY_LABEL: Record<TaskListPriority, string> = {
  urgent: "紧急",
  high: "高",
  normal: "普通",
  low: "低",
};

// 按宿主容器保存搜索词，重渲染时不丢失，不污染外部模型
const searchQueryByHost = new WeakMap<HTMLElement, string>();

function toneOf(value: number | undefined, fallback: number): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : fallback;
  return String(n % TONE_COUNT);
}

function createListIcon(doc: Document): SVGSVGElement {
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

  for (const y of ["6", "12", "18"]) {
    const line = doc.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", "9");
    line.setAttribute("y1", y);
    line.setAttribute("x2", "20");
    line.setAttribute("y2", y);
    svg.appendChild(line);

    const dot = doc.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", "4.5");
    dot.setAttribute("cy", y);
    dot.setAttribute("r", "1");
    svg.appendChild(dot);
  }
  return svg;
}

function createSearchIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const circle = doc.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", "11");
  circle.setAttribute("cy", "11");
  circle.setAttribute("r", "7");
  svg.appendChild(circle);
  const handle = doc.createElementNS(SVG_NS, "path");
  handle.setAttribute("d", "M16.5 16.5L21 21");
  svg.appendChild(handle);
  return svg;
}

function createChevronDownIcon(doc: Document): SVGSVGElement {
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
  path.setAttribute("d", "M6 9l6 6 6-6");
  svg.appendChild(path);
  return svg;
}

/**
 * 将山隐任务列表面板渲染到目标容器。
 */
export function renderTaskListPanel(
  container: HTMLElement,
  model: TaskListPanelModel,
): void {
  const doc = container.ownerDocument;
  const heading = model.title?.trim() || "任务列表";
  const initialQuery = searchQueryByHost.get(container) ?? "";

  const root = doc.createElement("section");
  root.className = "zd-task-list";
  root.setAttribute("aria-label", heading);

  // ── 顶部栏 ──
  const header = doc.createElement("header");
  header.className = "zd-task-list__header";

  const titleWrap = doc.createElement("div");
  titleWrap.className = "zd-task-list__title-wrap";

  const iconEl = doc.createElement("span");
  iconEl.className = "zd-task-list__icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.appendChild(createListIcon(doc));

  const titleEl = doc.createElement("h3");
  titleEl.className = "zd-task-list__title";
  titleEl.textContent = heading;

  const summary = doc.createElement("span");
  summary.className = "zd-task-list__summary";
  const total = model.scheduledCount + model.unscheduledCount;
  summary.textContent = `共 ${total} 项 · 已排期 ${model.scheduledCount} · 未排期 ${model.unscheduledCount}`;

  titleWrap.appendChild(iconEl);
  titleWrap.appendChild(titleEl);
  titleWrap.appendChild(summary);
  header.appendChild(titleWrap);

  if (model.onCreate) {
    const createBtn = doc.createElement("button");
    createBtn.type = "button";
    createBtn.className = "zd-task-list__create-btn";
    createBtn.textContent = "+ 新建任务";
    createBtn.addEventListener("click", () => model.onCreate?.());
    header.appendChild(createBtn);
  }

  root.appendChild(header);

  // ── 错误态 ──
  if (model.error) {
    const errBox = doc.createElement("div");
    errBox.className = "zd-task-list__error";
    errBox.setAttribute("role", "alert");

    const errMsg = doc.createElement("p");
    errMsg.className = "zd-task-list__error-text";
    errMsg.textContent = model.error;
    errBox.appendChild(errMsg);

    if (model.onRetry) {
      const retryBtn = doc.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "zd-task-list__retry-btn";
      retryBtn.textContent = "重试";
      retryBtn.addEventListener("click", () => model.onRetry?.());
      errBox.appendChild(retryBtn);
    }

    root.appendChild(errBox);
    container.replaceChildren(root);
    return;
  }

  const visibleGroups = model.groups.filter((g) => g.rows.length > 0);
  const showToolbar = Boolean((model.filters && model.filters.length > 0) || visibleGroups.length > 0 || initialQuery);

  let searchInput: HTMLInputElement | null = null;
  let clearSearchBtn: HTMLButtonElement | null = null;
  const groupRecords: Array<{
    el: HTMLElement;
    countEl: HTMLElement;
    rowsWrap: HTMLElement | null;
    searchRows: Array<{ el: HTMLElement; haystack: string }>;
  }> = [];
  let noMatchEl: HTMLElement | null = null;

  const applySearch = (rawQuery: string) => {
    const needle = rawQuery.trim().toLowerCase();
    searchQueryByHost.set(container, rawQuery);
    if (clearSearchBtn) clearSearchBtn.hidden = !rawQuery;

    let totalMatched = 0;
    for (const rec of groupRecords) {
      let groupMatched = 0;
      for (const r of rec.searchRows) {
        const match = !needle || r.haystack.includes(needle);
        r.el.hidden = !match;
        if (match) groupMatched++;
      }
      rec.el.hidden = needle.length > 0 && groupMatched === 0;
      rec.countEl.textContent = needle.length > 0 ? `${groupMatched} 项` : `${rec.searchRows.length} 项`;
      if (needle.length > 0 && groupMatched > 0 && rec.rowsWrap) {
        rec.rowsWrap.hidden = false;
      }
      totalMatched += groupMatched;
    }
    if (noMatchEl) {
      noMatchEl.hidden = !(needle.length > 0 && totalMatched === 0);
    }
  };

  if (showToolbar) {
    const toolbar = doc.createElement("div");
    toolbar.className = "zd-task-list__toolbar";

    if (model.filters && model.filters.length > 0) {
      const filterBar = doc.createElement("div");
      filterBar.className = "zd-task-list__filters";
      filterBar.setAttribute("role", "group");
      filterBar.setAttribute("aria-label", "任务筛选");

      for (const chip of model.filters) {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "zd-task-list__filter-chip";
        btn.setAttribute("aria-pressed", chip.active ? "true" : "false");
        if (chip.active) btn.dataset.active = "true";
        btn.addEventListener("click", () => chip.onSelect());

        const labelSpan = doc.createElement("span");
        labelSpan.textContent = chip.label;
        btn.appendChild(labelSpan);

        if (typeof chip.count === "number") {
          const countSpan = doc.createElement("span");
          countSpan.className = "zd-task-list__filter-count";
          countSpan.textContent = String(chip.count);
          btn.appendChild(countSpan);
        }

        filterBar.appendChild(btn);
      }

      toolbar.appendChild(filterBar);
    }

    if (visibleGroups.length > 0 || initialQuery) {
      const searchWrap = doc.createElement("div");
      searchWrap.className = "zd-task-list__search-wrap";

      const sIcon = doc.createElement("span");
      sIcon.className = "zd-task-list__search-icon";
      sIcon.setAttribute("aria-hidden", "true");
      sIcon.appendChild(createSearchIcon(doc));

      searchInput = doc.createElement("input");
      searchInput.type = "search";
      searchInput.className = "zd-task-list__search-input";
      searchInput.value = initialQuery;
      searchInput.placeholder = "搜索任务…";
      searchInput.setAttribute("aria-label", "搜索当前列表中的任务");
      searchInput.addEventListener("input", () => {
        applySearch(searchInput?.value ?? "");
      });

      clearSearchBtn = doc.createElement("button");
      clearSearchBtn.type = "button";
      clearSearchBtn.className = "zd-task-list__search-clear";
      clearSearchBtn.textContent = "×";
      clearSearchBtn.setAttribute("aria-label", "清除搜索");
      clearSearchBtn.hidden = !initialQuery;
      clearSearchBtn.addEventListener("click", () => {
        if (searchInput) {
          searchInput.value = "";
          applySearch("");
          searchInput.focus();
        }
      });

      searchWrap.append(sIcon, searchInput, clearSearchBtn);
      toolbar.appendChild(searchWrap);
    }

    root.appendChild(toolbar);
  }

  // ── 空态 ──
  if (visibleGroups.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-task-list__empty";
    empty.textContent = "当前筛选下暂无任务";
    root.appendChild(empty);
    container.replaceChildren(root);
    return;
  }

  // ── 分组列表 ──
  const body = doc.createElement("div");
  body.className = "zd-task-list__body";

  visibleGroups.forEach((group, groupIndex) => {
    const groupEl = doc.createElement("section");
    groupEl.className = "zd-task-list__group";
    groupEl.dataset.tone = toneOf(group.tone, groupIndex);
    if (group.collapsed) groupEl.dataset.collapsed = "true";

    const groupHeaderTag = group.onToggleCollapse ? "button" : "div";
    const groupHeader = doc.createElement(groupHeaderTag);
    groupHeader.className = "zd-task-list__group-header";
    if (groupHeader instanceof HTMLButtonElement) {
      groupHeader.type = "button";
      groupHeader.setAttribute("aria-expanded", group.collapsed ? "false" : "true");
      groupHeader.addEventListener("click", () => group.onToggleCollapse?.());

      const chevron = doc.createElement("span");
      chevron.className = "zd-task-list__group-chevron";
      chevron.setAttribute("aria-hidden", "true");
      chevron.appendChild(createChevronDownIcon(doc));
      groupHeader.appendChild(chevron);
    }

    const groupName = doc.createElement("span");
    groupName.className = "zd-task-list__group-name";
    groupName.textContent = group.name.trim() || "未分组";
    groupHeader.appendChild(groupName);

    const groupCount = doc.createElement("span");
    groupCount.className = "zd-task-list__group-count";
    groupCount.textContent = `${group.rows.length} 项`;
    groupHeader.appendChild(groupCount);

    if (!model.singleProject) groupEl.appendChild(groupHeader);

    const rowsWrap = doc.createElement("div");
    rowsWrap.className = "zd-task-list__rows";
    rowsWrap.hidden = Boolean(group.collapsed);

    const searchRows: Array<{ el: HTMLElement; haystack: string }> = [];
    for (const row of group.rows) {
      const rowEl = doc.createElement("div");
      rowEl.className = "zd-task-list__row";
      if (row.completed) rowEl.dataset.completed = "true";
      if (row.overdue && !row.completed) rowEl.dataset.overdue = "true";

      const checkWrap = doc.createElement("label");
      checkWrap.className = "zd-task-list__check-wrap";
      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "zd-task-list__checkbox";
      checkbox.checked = row.completed;
      checkbox.setAttribute(
        "aria-label",
        row.completed ? `取消完成：${row.title}` : `标记完成：${row.title}`,
      );
      const mark = stateMark(row.flow);
      const hint = row.flow && completionHint(row.flow);
      checkWrap.appendChild(checkbox);
      if (mark) {
        checkWrap.dataset.marked = "true";
        checkWrap.appendChild(stateIcon(doc,mark));
      }
      if (hint) {
        checkWrap.title = hint;
        checkbox.setAttribute("aria-label", row.title + "，" + hint + "，查看详情");
      }
      checkbox.addEventListener("change", () => {
        checkbox.checked = row.completed;
        if (hint) row.onOpen();
        else row.onToggle(!row.completed);
      });

      const openBtn = doc.createElement("button");
      openBtn.type = "button";
      openBtn.className = "zd-task-list__row-btn";
      const description = row.priority === "normal" ? row.label : row.label + "，优先级：" + PRIORITY_LABEL[row.priority];
      openBtn.setAttribute("aria-label", description);
      openBtn.title = description;
      openBtn.addEventListener("click", () => row.onOpen());

      const titleSpan = doc.createElement("span");
      titleSpan.className = "zd-task-list__row-title";
      titleSpan.textContent = row.title.trim() || "未命名任务";
      const summary = row.flow && flowLabel(row.flow);
      if (summary) {
        const stack = doc.createElement("span");
        stack.className = "zd-flow-stack";
        const info = doc.createElement("span");
        info.className = "zd-flow-meta";
        info.textContent = summary;
        stack.append(titleSpan,info);
        openBtn.appendChild(stack);
        openBtn.title = description + " · " + summary;
        openBtn.setAttribute("aria-label",openBtn.title);
      } else openBtn.appendChild(titleSpan);

      const meta = doc.createElement("span");
      meta.className = "zd-task-list__row-meta";

      if (row.dateLabel) {
        const dateSpan = doc.createElement("span");
        dateSpan.className = "zd-task-list__date";
        dateSpan.textContent = model.compactMeta
          ? row.dateLabel.replace("（截止未定）", "").replace(/ 截止$/, row.overdue && !row.completed ? "" : " 截止")
          : row.dateLabel;
        meta.appendChild(dateSpan);
      }

      if (row.overdue && !row.completed && !(row.dateLabel?.includes("逾期"))) {
        const overdueTag = doc.createElement("span");
        overdueTag.className = "zd-task-list__overdue";
        overdueTag.textContent = "逾期";
        meta.appendChild(overdueTag);
      }

      if (row.point && !model.compactMeta) {
        const pointDot = doc.createElement("span");
        pointDot.className = "zd-task-list__point";
        if (row.startOnly) pointDot.dataset.startOnly = "true";
        pointDot.setAttribute("aria-hidden", "true");
        meta.appendChild(pointDot);
      }

      if (row.priority !== "normal" && !(model.compactMeta && row.completed)) {
        const pri = doc.createElement("span");
        pri.className = "zd-task-list__priority";
        pri.dataset.priority = row.priority;
        pri.textContent = PRIORITY_LABEL[row.priority];
        meta.appendChild(pri);
      }

      if (meta.childElementCount > 0) {
        openBtn.appendChild(meta);
      }

      rowEl.appendChild(checkWrap);
      rowEl.appendChild(openBtn);
      if (row.flow?.subtasks?.length && row.onToggleSubtask) {
        rowEl.classList.add("has-subtasks");
        const expand = doc.createElement("button");
        expand.type = "button";
        expand.className = "zd-flow-expand";
        expand.setAttribute("aria-label","子任务 · " + row.title);
        const children = doc.createElement("div");
        children.className = "zd-flow-children";
        const disclose = (open: boolean) => {
          expand.setAttribute("aria-expanded",String(open));
          expand.textContent = open ? "⌄" : "›";
          children.hidden = !open;
          if (open) row.expandedTasks?.add(row.id);
          else row.expandedTasks?.delete(row.id);
        };
        expand.onclick = () => disclose(children.hidden);
        disclose(!!row.expandedTasks?.has(row.id));
        row.flow.subtasks.forEach((sub,index) => {
          const line = doc.createElement("label");
          const box = doc.createElement("input");
          box.type = "checkbox";
          box.checked = sub.completed;
          box.disabled = row.completed;
          if (row.completed) line.title = "请先重开主任务";
          const text = doc.createElement("span");
          text.textContent = sub.text;
          line.append(box,text);
          children.appendChild(line);
          box.onchange = async () => {
            const boxes = children.querySelectorAll("input");
            boxes.forEach(input => input.disabled = true);
            try { await row.onToggleSubtask?.(index); }
            finally {
              box.checked = sub.completed;
              boxes.forEach(input => input.disabled = row.completed);
            }
          };
        });
        rowEl.append(expand,children);
      }
      rowsWrap.appendChild(rowEl);

      searchRows.push({
        el: rowEl,
        haystack: `${group.name} ${row.title} ${row.flow?.subtasks?.map(s => s.text).join(" ") ?? ""} ${row.dateLabel ?? ""} ${PRIORITY_LABEL[row.priority]}`.toLowerCase(),
      });
    }

    groupEl.appendChild(rowsWrap);
    groupRecords.push({ el: groupEl, countEl: groupCount, rowsWrap, searchRows });
    body.appendChild(groupEl);
  });

  noMatchEl = doc.createElement("div");
  noMatchEl.className = "zd-task-list__empty";
  noMatchEl.hidden = true;
  const noMatchText = doc.createElement("span");
  noMatchText.textContent = "未找到匹配任务";
  const resetBtn = doc.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "zd-task-list__filter-chip";
  resetBtn.textContent = "清除搜索";
  resetBtn.addEventListener("click", () => {
    if (searchInput) {
      searchInput.value = "";
      applySearch("");
      searchInput.focus();
    }
  });
  noMatchEl.append(noMatchText, resetBtn);
  body.appendChild(noMatchEl);

  root.appendChild(body);
  container.replaceChildren(root);

  if (initialQuery) {
    applySearch(initialQuery);
  }
}
