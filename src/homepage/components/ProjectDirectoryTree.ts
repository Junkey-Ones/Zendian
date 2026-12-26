/**
 * ProjectDirectoryTree — 山隐项目目录树（纯展示控件）
 *
 * 支持 类别 → 项目 → 子文件夹 → 文件 分层按需展开。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type DirectoryNodeKind = "category" | "project" | "folder" | "file";

export interface DirectoryNode {
  id: string;
  kind: DirectoryNodeKind;
  name: string;
  relativePath?: string;
  statusLabel?: string;
  meta?: string;
  tone?: number;
  expanded?: boolean;
  active?: boolean;
  missing?: boolean;
  conflict?: boolean;
  children?: readonly DirectoryNode[];
  onToggle?: () => void;
  onOpen?: () => void;
  onOpenOverview?: () => void;
}

export interface ProjectDirectoryTreeModel {
  title?: string;
  nodes: readonly DirectoryNode[];
  emptyText?: string;
  onCreateProject?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TONE_COUNT = 5;

function toneOf(value: number | undefined, fallback: number): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : fallback;
  return String(n % TONE_COUNT);
}

function createChevronIcon(doc: Document): SVGSVGElement {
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

function createFolderIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z");
  svg.appendChild(path);
  return svg;
}

function createFileIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z");
  svg.appendChild(path);

  const fold = doc.createElementNS(SVG_NS, "path");
  fold.setAttribute("d", "M14 2v6h6");
  svg.appendChild(fold);
  return svg;
}

function renderNode(
  doc: Document,
  node: DirectoryNode,
  depth: number,
  index: number,
): HTMLElement {
  const item = doc.createElement("li");
  item.className = "zd-dir-tree__item";
  item.dataset.kind = node.kind;
  item.dataset.depth = String(depth);
  if (node.kind === "category" || node.kind === "project") {
    item.dataset.tone = toneOf(node.tone, index);
  }
  if (node.active) item.dataset.active = "true";
  if (node.missing) item.dataset.state = "missing";
  else if (node.conflict) item.dataset.state = "conflict";
  if (node.expanded) item.dataset.expanded = "true";

  const row = doc.createElement("div");
  row.className = "zd-dir-tree__row";
  row.style.setProperty("--zd-dt-depth", String(depth));

  const isExpandable = node.kind !== "file" && Boolean(node.onToggle || (node.children && node.children.length > 0));
  if (isExpandable) {
    const toggleBtn = doc.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "zd-dir-tree__toggle";
    toggleBtn.setAttribute("aria-expanded", node.expanded ? "true" : "false");
    toggleBtn.setAttribute("aria-label", `${node.expanded ? "收起" : "展开"} ${node.name}`);
    toggleBtn.appendChild(createChevronIcon(doc));
    if (node.onToggle) {
      toggleBtn.addEventListener("click", () => node.onToggle?.());
    }
    row.appendChild(toggleBtn);
  } else {
    const spacer = doc.createElement("span");
    spacer.className = "zd-dir-tree__spacer";
    spacer.setAttribute("aria-hidden", "true");
    row.appendChild(spacer);
  }

  const icon = doc.createElement("span");
  icon.className = "zd-dir-tree__node-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.appendChild(node.kind === "file" ? createFileIcon(doc) : createFolderIcon(doc));

  const mainBtn = doc.createElement("button");
  mainBtn.type = "button";
  mainBtn.className = "zd-dir-tree__label-btn";
  const labelTitle = node.relativePath ? `${node.name}（${node.relativePath}）` : node.name;
  mainBtn.title = labelTitle;
  mainBtn.setAttribute("aria-label", labelTitle);
  mainBtn.addEventListener("click", () => {
    if (node.onOpen) node.onOpen();
    else if (node.onToggle) node.onToggle();
  });

  mainBtn.appendChild(icon);

  const textWrap = doc.createElement("span");
  textWrap.className = "zd-dir-tree__text";

  const nameSpan = doc.createElement("span");
  nameSpan.className = "zd-dir-tree__name";
  nameSpan.textContent = node.name.trim() || "未命名";
  textWrap.appendChild(nameSpan);

  if (node.relativePath) {
    const pathSpan = doc.createElement("span");
    pathSpan.className = "zd-dir-tree__path";
    pathSpan.textContent = node.relativePath;
    textWrap.appendChild(pathSpan);
  }

  mainBtn.appendChild(textWrap);
  row.appendChild(mainBtn);

  const tail = doc.createElement("div");
  tail.className = "zd-dir-tree__tail";

  if (node.missing) {
    const warn = doc.createElement("span");
    warn.className = "zd-dir-tree__badge zd-dir-tree__badge--warn";
    warn.textContent = "缺失";
    tail.appendChild(warn);
  } else if (node.conflict) {
    const warn = doc.createElement("span");
    warn.className = "zd-dir-tree__badge zd-dir-tree__badge--error";
    warn.textContent = "冲突";
    tail.appendChild(warn);
  } else if (node.statusLabel) {
    const badge = doc.createElement("span");
    badge.className = "zd-dir-tree__badge";
    badge.textContent = node.statusLabel;
    tail.appendChild(badge);
  }

  if (node.meta) {
    const meta = doc.createElement("span");
    meta.className = "zd-dir-tree__meta";
    meta.textContent = node.meta;
    tail.appendChild(meta);
  }

  if (node.onOpenOverview) {
    const ovBtn = doc.createElement("button");
    ovBtn.type = "button";
    ovBtn.className = "zd-dir-tree__overview-btn";
    ovBtn.textContent = "打开主页";
    ovBtn.setAttribute("aria-label", `打开 ${node.name} 项目主页`);
    ovBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      node.onOpenOverview?.();
    });
    tail.appendChild(ovBtn);
  }

  if (tail.childElementCount > 0) {
    row.appendChild(tail);
  }

  item.appendChild(row);

  if (node.expanded && node.children && node.children.length > 0) {
    const list = doc.createElement("ul");
    list.className = "zd-dir-tree__list";
    node.children.forEach((child, childIdx) => {
      list.appendChild(renderNode(doc, child, depth + 1, childIdx));
    });
    item.appendChild(list);
  }

  return item;
}

/**
 * 将山隐项目目录树渲染到目标容器。
 */
export function renderProjectDirectoryTree(
  container: HTMLElement,
  model: ProjectDirectoryTreeModel,
): void {
  const doc = container.ownerDocument;
  const heading = model.title?.trim() || "项目目录";

  const root = doc.createElement("section");
  root.className = "zd-dir-tree";
  root.setAttribute("aria-label", heading);

  const header = doc.createElement("header");
  header.className = "zd-dir-tree__header";

  const titleWrap = doc.createElement("div");
  titleWrap.className = "zd-dir-tree__title-wrap";

  const iconEl = doc.createElement("span");
  iconEl.className = "zd-dir-tree__icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.appendChild(createFolderIcon(doc));

  const titleEl = doc.createElement("h3");
  titleEl.className = "zd-dir-tree__title";
  titleEl.textContent = heading;

  titleWrap.appendChild(iconEl);
  titleWrap.appendChild(titleEl);
  header.appendChild(titleWrap);

  if (model.onCreateProject) {
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-dir-tree__create-btn";
    btn.textContent = "+ 新建项目";
    btn.addEventListener("click", () => model.onCreateProject?.());
    header.appendChild(btn);
  }

  root.appendChild(header);

  if (model.nodes.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-dir-tree__empty";
    empty.textContent = model.emptyText?.trim() || "暂无可浏览的项目目录";
    root.appendChild(empty);
    container.replaceChildren(root);
    return;
  }

  const list = doc.createElement("ul");
  list.className = "zd-dir-tree__list zd-dir-tree__list--root";
  model.nodes.forEach((node, index) => {
    list.appendChild(renderNode(doc, node, 0, index));
  });

  root.appendChild(list);
  container.replaceChildren(root);
}
