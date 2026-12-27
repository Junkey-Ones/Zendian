/**
 * ProjectDirectoryTree — 山隐项目结构化视图（纯展示控件）
 *
 * 按 类别 → 项目行（名称 / 状态 / 最近打开 / 操作）展开为「子文件夹标签栏 + 文件列表」卡片。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type DirectoryNodeKind = "category" | "project" | "folder" | "file";

export interface DirectoryNode {
  id: string;
  kind: DirectoryNodeKind;
  name: string;
  relativePath?: string;
  renderIcon?: (host: HTMLElement) => void;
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
  /** 可选表头文案覆盖（用于单项目文件树避免出现「项目名称 / 状态」等全局管理文案） */
  columnLabels?: {
    name?: string;
    status?: string;
    meta?: string;
    action?: string;
  };
  onCreateProject?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TONE_COUNT = 5;

/** 记录每个项目当前选中的子文件夹 tab（仅界面态） */
const selectedFolderByProject = new Map<string, string>();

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

function createExternalOpenIcon(doc: Document): SVGSVGElement {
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

  const box = doc.createElementNS(SVG_NS, "path");
  box.setAttribute("d", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6");
  svg.appendChild(box);

  const arrow = doc.createElementNS(SVG_NS, "path");
  arrow.setAttribute("d", "M15 3h6v6M10 14L21 3");
  svg.appendChild(arrow);
  return svg;
}

interface FlattenedFileEntry {
  node: DirectoryNode;
  folderLabel: string;
}

function collectFiles(nodes: readonly DirectoryNode[], folderLabel: string): FlattenedFileEntry[] {
  const out: FlattenedFileEntry[] = [];
  for (const n of nodes) {
    if (n.kind === "file") {
      out.push({ node: n, folderLabel });
    } else if (n.children?.length) {
      out.push(...collectFiles(n.children, n.name || folderLabel));
    }
  }
  return out;
}

function renderExpandedProjectPanel(doc: Document, project: DirectoryNode): HTMLElement {
  const panel = doc.createElement("div");
  panel.className = "zd-dir-tree__project-panel";

  const children = project.children ?? [];
  const folderNodes = children.filter((c) => c.kind === "folder");
  const rootFiles = children.filter((c) => c.kind === "file");

  interface FolderTab {
    id: string;
    label: string;
    renderIcon?: DirectoryNode["renderIcon"];
    files: FlattenedFileEntry[];
  }

  const tabs: FolderTab[] = [];
  for (const folder of folderNodes) {
    tabs.push({
      id: folder.id,
      renderIcon: folder.renderIcon,
      label: folder.name.trim() || "未命名目录",
      files: collectFiles(folder.children ?? [], folder.name.trim() || "目录"),
    });
  }
  if (rootFiles.length > 0) {
    tabs.push({
      id: `${project.id}::__root__`,
      label: "项目文件",
      files: rootFiles.map((f) => ({ node: f, folderLabel: "根目录" })),
    });
  }

  if (tabs.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-dir-tree__panel-empty";
    empty.textContent = "该项目暂无可浏览的笔记或文档";
    panel.appendChild(empty);
    return panel;
  }

  const stored = selectedFolderByProject.get(project.id);
  const firstNonEmpty = tabs.find((t) => t.files.length > 0) ?? tabs[0];
  let activeTabId = tabs.some((t) => t.id === stored) ? (stored as string) : firstNonEmpty.id;
  selectedFolderByProject.set(project.id, activeTabId);

  const fileListEl = doc.createElement("div");
  fileListEl.className = "zd-dir-tree__file-list";

  const pageSize = 40;
  const renderFiles = (tabId: string, offset = 0) => {
    if (!offset) fileListEl.replaceChildren();
    const tab = tabs.find((t) => t.id === tabId) ?? tabs[0];
    if (!tab || tab.files.length === 0) {
      const empty = doc.createElement("div");
      empty.className = "zd-dir-tree__panel-empty";
      empty.textContent = `「${tab?.label ?? "当前目录"}」下暂无文件`;
      fileListEl.appendChild(empty);
      return;
    }
    for (const entry of tab.files.slice(offset, offset + pageSize)) {
      const row = doc.createElement("button");
      row.type = "button";
      row.className = "zd-dir-tree__file-row";
      const fileTitle = entry.node.relativePath
        ? `${entry.node.name}（${entry.node.relativePath}）`
        : entry.node.name;
      row.title = fileTitle;
      row.addEventListener("click", () => entry.node.onOpen?.());

      const left = doc.createElement("span");
      left.className = "zd-dir-tree__file-main";
      const fIcon = doc.createElement("span");
      fIcon.className = "zd-dir-tree__file-icon";
      fIcon.appendChild(createFileIcon(doc));
      const fName = doc.createElement("span");
      fName.className = "zd-dir-tree__file-name";
      fName.textContent = entry.node.name.trim() || "未命名文件";
      left.append(fIcon, fName);

      const catSpan = doc.createElement("span");
      catSpan.className = "zd-dir-tree__file-folder";
      catSpan.textContent = entry.folderLabel;

      const timeSpan = doc.createElement("span");
      timeSpan.className = "zd-dir-tree__file-time";
      timeSpan.textContent = entry.node.meta || "";

      const openIcon = doc.createElement("span");
      openIcon.className = "zd-dir-tree__file-open";
      openIcon.setAttribute("aria-hidden", "true");
      openIcon.appendChild(createExternalOpenIcon(doc));

      row.append(left, catSpan, timeSpan, openIcon);
      fileListEl.appendChild(row);
    }
    const next = offset + pageSize;
    if (next < tab.files.length) {
      const more = doc.createElement("button");
      more.type = "button";
      more.className = "zd-dir-tree__more";
      more.textContent = `加载更多（剩余 ${tab.files.length - next} 个文件）`;
      more.addEventListener("click", () => {
        more.remove();
        renderFiles(tabId, next);
        (fileListEl.children[next] as HTMLElement | undefined)?.focus({ preventScroll: true });
      });
      fileListEl.appendChild(more);
    }
  };

  if (tabs.length) {
    const tabBar = doc.createElement("div");
    tabBar.className = "zd-dir-tree__folder-tabs";
    tabBar.setAttribute("role", "tablist");
    tabBar.setAttribute("aria-label", `${project.name} 子目录`);

    for (const tab of tabs) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = `zd-dir-tree__folder-tab${tab.id === activeTabId ? " is-active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(tab.id === activeTabId));
      const iconWrap = doc.createElement("span");
      iconWrap.className = "zd-dir-tree__folder-tab-icon";
      iconWrap.appendChild(createFolderIcon(doc));
      tab.renderIcon?.(iconWrap);
      const textSpan = doc.createElement("span");
      textSpan.className = "zd-dir-tree__folder-name";
      textSpan.textContent = tab.label;
      btn.title = tab.label;
      btn.append(iconWrap, textSpan);
      {
        const count = doc.createElement("span");
        count.className = "zd-dir-tree__folder-tab-count";
        count.textContent = String(tab.files.length);
        btn.appendChild(count);
      }
      btn.addEventListener("click", () => {
        activeTabId = tab.id;
        selectedFolderByProject.set(project.id, tab.id);
        tabBar.querySelectorAll<HTMLButtonElement>(".zd-dir-tree__folder-tab").forEach((el, idx) => {
          const isAct = tabs[idx]?.id === tab.id;
          el.classList.toggle("is-active", isAct);
          el.setAttribute("aria-selected", String(isAct));
        });
        renderFiles(tab.id);
      });
      tabBar.appendChild(btn);
    }

    panel.appendChild(tabBar);
  }

  renderFiles(activeTabId);
  panel.appendChild(fileListEl);
  return panel;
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
    if (node.kind === "project" && node.onToggle) node.onToggle();
    else if (node.onOpen) node.onOpen();
    else if (node.onToggle) node.onToggle();
  });

  mainBtn.appendChild(icon);

  const textWrap = doc.createElement("span");
  textWrap.className = "zd-dir-tree__text";

  const nameSpan = doc.createElement("span");
  nameSpan.className = "zd-dir-tree__name";
  nameSpan.textContent = node.kind === "category" && node.children
    ? `${node.name.trim() || "未分类"}（${node.children.length}）`
    : (node.name.trim() || "未命名");
  textWrap.appendChild(nameSpan);

  if (node.relativePath && node.kind !== "project") {
    const pathSpan = doc.createElement("span");
    pathSpan.className = "zd-dir-tree__path";
    pathSpan.textContent = node.relativePath;
    textWrap.appendChild(pathSpan);
  }

  mainBtn.appendChild(textWrap);
  row.appendChild(mainBtn);

  const tail = doc.createElement("div");
  tail.className = "zd-dir-tree__tail";

  if (node.kind === "project") {
    const statusCell = doc.createElement("span");
    statusCell.className = "zd-dir-tree__status-cell";
    if (node.missing) {
      const warn = doc.createElement("span");
      warn.className = "zd-dir-tree__badge zd-dir-tree__badge--warn";
      warn.textContent = "缺失";
      statusCell.appendChild(warn);
    } else if (node.conflict) {
      const warn = doc.createElement("span");
      warn.className = "zd-dir-tree__badge zd-dir-tree__badge--error";
      warn.textContent = "冲突";
      statusCell.appendChild(warn);
    } else {
      const badge = doc.createElement("span");
      badge.className = "zd-dir-tree__badge zd-dir-tree__badge--active";
      badge.textContent = node.statusLabel || "进行中";
      statusCell.appendChild(badge);
    }
    tail.appendChild(statusCell);
  } else if (node.missing || node.conflict || node.statusLabel) {
    const badge = doc.createElement("span");
    badge.className = `zd-dir-tree__badge${node.missing ? " zd-dir-tree__badge--warn" : node.conflict ? " zd-dir-tree__badge--error" : ""}`;
    badge.textContent = node.missing ? "缺失" : node.conflict ? "冲突" : (node.statusLabel ?? "");
    tail.appendChild(badge);
  }

  if (node.meta && node.kind !== "category") {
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

  if (node.expanded) {
    if (node.kind === "project") {
      item.appendChild(renderExpandedProjectPanel(doc, node));
    } else if (node.children && node.children.length > 0) {
      const list = doc.createElement("ul");
      list.className = "zd-dir-tree__list";
      node.children.forEach((child, childIdx) => {
        list.appendChild(renderNode(doc, child, depth + 1, childIdx));
      });
      item.appendChild(list);
    }
  }

  return item;
}

/**
 * 将山隐项目结构化视图渲染到目标容器。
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

  if (model.onCreateProject) {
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
    titleWrap.append(iconEl, titleEl);
    header.appendChild(titleWrap);

    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-dir-tree__create-btn";
    btn.textContent = "+ 新建项目";
    btn.addEventListener("click", () => model.onCreateProject?.());
    header.appendChild(btn);

    root.appendChild(header);
  }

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

  const colHead = doc.createElement("li");
  colHead.className = "zd-dir-tree__col-head";
  colHead.setAttribute("aria-hidden", "true");
  const colName = doc.createElement("span");
  colName.textContent = model.columnLabels?.name ?? "项目名称";
  const colStatus = doc.createElement("span");
  colStatus.className = "zd-dir-tree__col-status";
  colStatus.textContent = model.columnLabels?.status ?? "状态";
  const colMeta = doc.createElement("span");
  colMeta.className = "zd-dir-tree__col-meta";
  colMeta.textContent = model.columnLabels?.meta ?? "文件概览";
  const colAct = doc.createElement("span");
  colAct.className = "zd-dir-tree__col-act";
  colAct.textContent = model.columnLabels?.action ?? "操作";
  colHead.append(colName, colStatus, colMeta, colAct);
  list.appendChild(colHead);

  model.nodes.forEach((node, index) => {
    list.appendChild(renderNode(doc, node, 0, index));
  });

  root.appendChild(list);
  container.replaceChildren(root);
}
