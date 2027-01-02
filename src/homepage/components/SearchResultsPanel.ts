/**
 * SearchResultsPanel — 山隐轻搜索结果与预览面板（纯展示控件）
 *
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 * 命中高亮全部通过标准 DOM 节点拼接，不使用 innerHTML。
 */

export type SearchHitKind = "note" | "heading" | "task" | "file";

export interface SearchResultHit {
  id: string;
  kind: SearchHitKind;
  title: string;
  relativePath: string;
  dateLabel?: string;
  snippet?: string;
  query?: string;
  onSelect: () => void;
  onSplit?: () => void;
}

export interface SearchFilterChip {
  key: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

export interface SearchResultsPanelModel {
  query: string;
  totalCount: number;
  filters?: readonly SearchFilterChip[];
  hits: readonly SearchResultHit[];
  loading?: boolean;
  indexingNotice?: string;
  emptyText?: string;
  onQueryInput?: (value: string) => void;
  onClear?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const KIND_TEXT: Record<SearchHitKind, string> = {
  note: "笔记",
  heading: "小节",
  task: "任务",
  file: "文件",
};

function createSearchIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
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

  const handle = doc.createElementNS(SVG_NS, "line");
  handle.setAttribute("x1", "16.65");
  handle.setAttribute("y1", "16.65");
  handle.setAttribute("x2", "21");
  handle.setAttribute("y2", "21");
  svg.appendChild(handle);
  return svg;
}

function createKindIcon(doc: Document, kind: SearchHitKind): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const addPath = (d: string) => {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  };
  if (kind === "task") {
    addPath("M9 11l2.2 2.2L15.5 9");
    addPath("M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z");
  } else if (kind === "heading") {
    addPath("M4 12h16M4 6h16M4 18h10");
  } else {
    addPath("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z");
    addPath("M14 2v6h6");
  }
  return svg;
}

function appendHighlightedText(
  doc: Document,
  target: HTMLElement,
  text: string,
  query: string,
): void {
  const needle = query.trim();
  if (!needle) {
    target.textContent = text;
    return;
  }
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  let cursor = 0;
  let idx = lowerText.indexOf(lowerNeedle, cursor);
  while (idx !== -1) {
    if (idx > cursor) {
      target.appendChild(doc.createTextNode(text.slice(cursor, idx)));
    }
    const mark = doc.createElement("mark");
    mark.className = "zd-search-panel__mark";
    mark.textContent = text.slice(idx, idx + needle.length);
    target.appendChild(mark);
    cursor = idx + needle.length;
    idx = lowerText.indexOf(lowerNeedle, cursor);
  }
  if (cursor < text.length) {
    target.appendChild(doc.createTextNode(text.slice(cursor)));
  }
}

/**
 * 将山隐搜索结果与预览面板渲染到目标容器。
 */
export function renderSearchResultsPanel(
  container: HTMLElement,
  model: SearchResultsPanelModel,
): void {
  const doc = container.ownerDocument;

  const root = doc.createElement("section");
  root.className = "zd-search-panel";
  root.setAttribute("aria-label", "搜索结果");

  // ── 顶部搜索框 ──
  if (model.onQueryInput) {
    const searchRow = doc.createElement("div");
    searchRow.className = "zd-search-panel__input-wrap";

    const icon = doc.createElement("span");
    icon.className = "zd-search-panel__search-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.appendChild(createSearchIcon(doc));

    const input = doc.createElement("input");
    input.type = "search";
    input.className = "zd-search-panel__input";
    input.value = model.query;
    input.placeholder = "搜索笔记、小节、路径或任务…";
    input.setAttribute("aria-label", "搜索笔记、小节、路径或任务");
    input.addEventListener("input", () => model.onQueryInput?.(input.value));

    searchRow.appendChild(icon);
    searchRow.appendChild(input);

    if (model.onClear && model.query) {
      const clearBtn = doc.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "zd-search-panel__clear-btn";
      clearBtn.textContent = "清空";
      clearBtn.addEventListener("click", () => model.onClear?.());
      searchRow.appendChild(clearBtn);
    }

    root.appendChild(searchRow);
  }

  // ── 筛选与计数栏 ──
  const metaBar = doc.createElement("div");
  metaBar.className = "zd-search-panel__meta-bar";

  if (model.filters && model.filters.length > 0) {
    const filterGroup = doc.createElement("div");
    filterGroup.className = "zd-search-panel__filters";
    filterGroup.setAttribute("role", "group");
    filterGroup.setAttribute("aria-label", "结果类型筛选");

    for (const chip of model.filters) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-search-panel__chip";
      btn.textContent = chip.label;
      btn.setAttribute("aria-pressed", chip.active ? "true" : "false");
      if (chip.active) btn.dataset.active = "true";
      btn.addEventListener("click", () => {
        if (container.contains(btn)) chip.onSelect();
      });
      filterGroup.appendChild(btn);
    }

    metaBar.appendChild(filterGroup);
  }

  const countEl = doc.createElement("span");
  countEl.className = "zd-search-panel__count";
  countEl.textContent = model.loading ? "检索中…" : `共 ${model.totalCount} 条结果`;
  metaBar.appendChild(countEl);
  root.appendChild(metaBar);

  if (model.indexingNotice) {
    const notice = doc.createElement("div");
    notice.className = "zd-search-panel__notice";
    notice.textContent = model.indexingNotice;
    root.appendChild(notice);
  }

  // ── 空态 ──
  if (model.hits.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-search-panel__empty";
    empty.textContent = model.loading
      ? "正在检索匹配内容…"
      : model.emptyText?.trim() || "未找到匹配结果";
    root.appendChild(empty);
    container.replaceChildren(root);
    return;
  }

  // ── 主体：结果列表 + 选中预览 ──
  const workspace = doc.createElement("div");
  workspace.className = "zd-search-panel__workspace";

  const list = doc.createElement("div");
  list.className = "zd-search-panel__list";

  const preview = doc.createElement("aside");
  preview.className = "zd-search-panel__preview";
  preview.setAttribute("aria-label", "结果预览");

  // 正文扫描可能在用户浏览时重新排序，按命中身份恢复，不沿用行号。
  const previous = container.querySelector<HTMLElement>(".zd-search-panel");
  const sameQuery = previous?.dataset.query === model.query;
  const focused = sameQuery && container.contains(doc.activeElement) ? doc.activeElement : null;
  const focusedId = focused?.closest<HTMLElement>(".zd-search-panel__row")?.dataset.hit;
  const previousId = sameQuery ? focusedId ?? previous?.dataset.preview : undefined;
  const initial = model.hits.find(hit => hit.id === previousId) ?? model.hits[0];
  root.dataset.query = model.query;
  let restoreFocus: HTMLButtonElement | undefined;
  let current: HTMLButtonElement | undefined;

  function showPreview(hit: SearchResultHit, button: HTMLButtonElement): void {
    if (current === button) return;
    current?.removeAttribute("aria-current");
    current = button;
    button.setAttribute("aria-current", "true");
    root.dataset.preview = hit.id;
    const meta = doc.createElement("div");
    meta.className = "zd-search-panel__preview-meta";
    meta.textContent = `预览 · ${KIND_TEXT[hit.kind]} · ${hit.relativePath}`;
    const title = doc.createElement("h4");
    title.className = "zd-search-panel__preview-title";
    appendHighlightedText(doc, title, hit.title.trim() || "未命名", hit.query ?? model.query);
    preview.replaceChildren(meta, title);
    if (hit.snippet) {
      const body = doc.createElement("p");
      body.className = "zd-search-panel__preview-snippet";
      appendHighlightedText(doc, body, hit.snippet, hit.query ?? model.query);
      preview.appendChild(body);
    }
  }

  for (const hit of model.hits) {
    const row = doc.createElement("div");
    row.className = "zd-search-panel__row";
    row.dataset.hit = hit.id;
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-search-panel__hit";
    btn.title = hit.relativePath;
    btn.addEventListener("click", () => {
      if (container.contains(row)) hit.onSelect();
    });
    row.addEventListener("focusin", () => showPreview(hit, btn));
    row.addEventListener("mouseenter", () => showPreview(hit, btn));
    if (hit === initial) showPreview(hit, btn);
    if (hit.id === focusedId) restoreFocus = btn;

    const top = doc.createElement("div");
    top.className = "zd-search-panel__hit-top";

    const kindIcon = doc.createElement("span");
    kindIcon.className = "zd-search-panel__hit-icon";
    kindIcon.dataset.kind = hit.kind;
    kindIcon.setAttribute("aria-hidden", "true");
    kindIcon.appendChild(createKindIcon(doc, hit.kind));

    const kindBadge = doc.createElement("span");
    kindBadge.className = "zd-search-panel__kind";
    kindBadge.dataset.kind = hit.kind;
    kindBadge.textContent = KIND_TEXT[hit.kind];

    const title = doc.createElement("span");
    title.className = "zd-search-panel__hit-title";
    appendHighlightedText(doc, title, hit.title.trim() || "未命名", hit.query ?? model.query);

    top.appendChild(kindIcon);
    top.appendChild(kindBadge);
    top.appendChild(title);

    if (hit.dateLabel) {
      const date = doc.createElement("span");
      date.className = "zd-search-panel__hit-date";
      date.textContent = hit.dateLabel;
      top.appendChild(date);
    }

    btn.appendChild(top);

    const path = doc.createElement("div");
    path.className = "zd-search-panel__hit-path";
    path.textContent = hit.relativePath;
    btn.appendChild(path);

    if (hit.snippet) {
      const snippet = doc.createElement("div");
      snippet.className = "zd-search-panel__hit-snippet";
      appendHighlightedText(doc, snippet, hit.snippet, hit.query ?? model.query);
      btn.appendChild(snippet);
    }

    row.appendChild(btn);
    if (hit.onSplit && hit.kind !== "task") {
      const split = doc.createElement("button");
      split.type = "button";
      split.className = "zd-search-panel__secondary-btn";
      split.textContent = "分栏";
      split.title = `在右侧打开 ${hit.relativePath}`;
      split.setAttribute("aria-label", `分栏打开 ${hit.title} · ${hit.relativePath}`);
      split.addEventListener("click", () => {
        if (container.contains(row)) hit.onSplit?.();
      });
      if (hit.id === focusedId && focused?.classList.contains(split.className)) restoreFocus = split;
      row.appendChild(split);
    }
    list.appendChild(row);
  }

  workspace.append(list, preview);
  root.appendChild(workspace);
  container.replaceChildren(root);
  restoreFocus?.focus({ preventScroll: true });
}
