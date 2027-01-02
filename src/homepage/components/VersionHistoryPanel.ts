/**
 * VersionHistoryPanel — 山隐版本历史与差异对照面板（纯展示控件）
 *
 * 区分自动快照、手动检查点、安全副本、删除记录与外部来源。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type VersionSourceKind = "auto" | "manual" | "safety" | "delete" | "external";

export type VersionFileStatus = "M" | "U" | "D";

export interface VersionChangedFile {
  path: string;
  status: VersionFileStatus;
  selected?: boolean;
  onSelect: () => void;
}

export interface VersionEntry {
  id: string;
  title: string;
  timestamp: string;
  path?: string;
  source: VersionSourceKind;
  sourceLabel?: string;
  recoverable: boolean;
  selected?: boolean;
  /** 是否展开提交内的改动文件列表（VS Code Git 交互） */
  expanded?: boolean;
  files?: readonly VersionChangedFile[];
  filesLoading?: boolean;
  filesEmptyText?: string;
  onSelect: () => void;
}

export interface VersionDiffLine {
  kind: "context" | "removed" | "added";
  leftLine?: number;
  rightLine?: number;
  text: string;
}

export interface VersionDiffPreview {
  leftLabel: string;
  rightLabel: string;
  lines: readonly VersionDiffLine[];
  truncated?: boolean;
  identical?: boolean;
  onCopySnippet?: () => void;
  onRestorePreview?: (trigger: HTMLButtonElement) => void;
}

export interface VersionFilterChip {
  key: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

export interface VersionHistoryPanelModel {
  title?: string;
  scopeNote?: string;
  filters?: readonly VersionFilterChip[];
  entries: readonly VersionEntry[];
  diff?: VersionDiffPreview;
  corruptedWarning?: string;
  externalGuidance?: string;
  headerActions?: readonly { label: string; onClick: (trigger: HTMLButtonElement) => void }[];
  onCreateCheckpoint?: (trigger: HTMLButtonElement) => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const SOURCE_TEXT: Record<VersionSourceKind, string> = {
  auto: "自动快照",
  manual: "命名检查点",
  safety: "安全副本",
  delete: "删除记录",
  external: "外部来源",
};

function createHistoryIcon(doc: Document): SVGSVGElement {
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

  const arc = doc.createElementNS(SVG_NS, "path");
  arc.setAttribute("d", "M3 12a9 9 0 1 0 3-6.7L3 8");
  svg.appendChild(arc);

  const arrow = doc.createElementNS(SVG_NS, "path");
  arrow.setAttribute("d", "M3 3v5h5");
  svg.appendChild(arrow);

  const hand = doc.createElementNS(SVG_NS, "path");
  hand.setAttribute("d", "M12 7v5l3 2");
  svg.appendChild(hand);
  return svg;
}

/**
 * 将山隐版本历史与差异对照面板渲染到目标容器。
 */
export function renderVersionHistoryPanel(
  container: HTMLElement,
  model: VersionHistoryPanelModel,
): void {
  const doc = container.ownerDocument;
  const heading = model.title?.trim() || "版本历史与恢复";

  const root = doc.createElement("section");
  root.className = "zd-ver-panel";
  root.setAttribute("aria-label", heading);

  const header = doc.createElement("header");
  header.className = "zd-ver-panel__header";

  const titleWrap = doc.createElement("div");
  titleWrap.className = "zd-ver-panel__title-wrap";

  const iconEl = doc.createElement("span");
  iconEl.className = "zd-ver-panel__icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.appendChild(createHistoryIcon(doc));

  const titleEl = doc.createElement("h3");
  titleEl.className = "zd-ver-panel__title";
  titleEl.textContent = heading;

  titleWrap.appendChild(iconEl);
  titleWrap.appendChild(titleEl);

  if (model.scopeNote) {
    const scope = doc.createElement("span");
    scope.className = "zd-ver-panel__scope";
    scope.textContent = model.scopeNote;
    titleWrap.appendChild(scope);
  }

  header.appendChild(titleWrap);

  if ((model.headerActions && model.headerActions.length > 0) || model.onCreateCheckpoint) {
    const actionsWrap = doc.createElement("div");
    actionsWrap.className = "zd-ver-panel__header-actions";
    if (model.headerActions) {
      for (const act of model.headerActions) {
        const sBtn = doc.createElement("button");
        sBtn.type = "button";
        sBtn.className = "zd-ver-panel__secondary-btn";
        sBtn.textContent = act.label;
        sBtn.dataset.versionAction = "rules";
        sBtn.addEventListener("click", () => act.onClick(sBtn));
        actionsWrap.appendChild(sBtn);
      }
    }
    if (model.onCreateCheckpoint) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-ver-panel__primary-btn";
      btn.textContent = "新建检查点";
      btn.dataset.versionAction = "create";
      btn.addEventListener("click", () => model.onCreateCheckpoint?.(btn));
      actionsWrap.appendChild(btn);
    }
    header.appendChild(actionsWrap);
  }

  root.appendChild(header);

  if (model.corruptedWarning) {
    const warn = doc.createElement("div");
    warn.className = "zd-ver-panel__alert zd-ver-panel__alert--error";
    warn.setAttribute("role", "alert");
    warn.textContent = model.corruptedWarning;
    root.appendChild(warn);
  }

  if (model.externalGuidance) {
    const tip = doc.createElement("div");
    tip.className = "zd-ver-panel__alert zd-ver-panel__alert--info";
    tip.textContent = model.externalGuidance;
    root.appendChild(tip);
  }

  if (model.filters && model.filters.length > 0) {
    const filters = doc.createElement("div");
    filters.className = "zd-ver-panel__filters";
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "版本筛选");

    for (const chip of model.filters) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-ver-panel__chip";
      btn.textContent = chip.label;
      btn.setAttribute("aria-pressed", chip.active ? "true" : "false");
      if (chip.active) btn.dataset.active = "true";
      btn.addEventListener("click", () => chip.onSelect());
      filters.appendChild(btn);
    }

    root.appendChild(filters);
  }

  const workspace = doc.createElement("div");
  workspace.className = "zd-ver-panel__workspace";

  // ── 左侧：版本列表 ──
  const listCol = doc.createElement("div");
  listCol.className = "zd-ver-panel__list-col";

  if (model.entries.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-ver-panel__empty";
    empty.textContent = "当前范围暂无可用版本记录";
    listCol.appendChild(empty);
  } else {
    const list = doc.createElement("div");
    list.className = "zd-ver-panel__list";

    for (const entry of model.entries) {
      const group = doc.createElement("div");
      group.className = "zd-ver-panel__entry-group";
      if (entry.expanded) group.dataset.expanded = "true";

      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-ver-panel__entry";
      btn.dataset.source = entry.source;
      btn.setAttribute("aria-expanded", entry.expanded ? "true" : "false");
      btn.setAttribute("aria-pressed", entry.selected ? "true" : "false");
      if (entry.selected) btn.dataset.selected = "true";
      btn.addEventListener("click", () => entry.onSelect());

      const top = doc.createElement("div");
      top.className = "zd-ver-panel__entry-top";

      const caret = doc.createElement("span");
      caret.className = "zd-ver-panel__caret";
      caret.setAttribute("aria-hidden", "true");
      caret.textContent = "▸";
      top.appendChild(caret);

      const title = doc.createElement("span");
      title.className = "zd-ver-panel__entry-title";
      title.textContent = entry.title.trim() || SOURCE_TEXT[entry.source];
      top.appendChild(title);

      const badge = doc.createElement("span");
      badge.className = "zd-ver-panel__source-badge";
      badge.dataset.source = entry.source;
      badge.textContent = entry.sourceLabel?.trim() || SOURCE_TEXT[entry.source];
      top.appendChild(badge);
      btn.appendChild(top);

      const meta = doc.createElement("div");
      meta.className = "zd-ver-panel__entry-meta";

      const time = doc.createElement("span");
      time.textContent = entry.timestamp;
      meta.appendChild(time);

      const rec = doc.createElement("span");
      rec.className = entry.recoverable ? "zd-ver-panel__rec-ok" : "zd-ver-panel__rec-no";
      rec.textContent = entry.recoverable ? "可恢复" : "仅查看";
      meta.appendChild(rec);
      btn.appendChild(meta);

      if (entry.path) {
        const path = doc.createElement("div");
        path.className = "zd-ver-panel__entry-path";
        path.textContent = entry.path;
        path.title = entry.path;
        btn.appendChild(path);
      }

      group.appendChild(btn);

      if (entry.expanded) {
        const filesWrap = doc.createElement("div");
        filesWrap.className = "zd-ver-panel__files";
        if (entry.filesLoading) {
          const loading = doc.createElement("div");
          loading.className = "zd-ver-panel__files-empty";
          loading.textContent = "正在读取改动文件…";
          filesWrap.appendChild(loading);
        } else if (!entry.files || entry.files.length === 0) {
          const empty = doc.createElement("div");
          empty.className = "zd-ver-panel__files-empty";
          empty.textContent = entry.filesEmptyText || "此提交没有可展示的文件改动";
          filesWrap.appendChild(empty);
        } else {
          for (const file of entry.files) {
            const fBtn = doc.createElement("button");
            fBtn.type = "button";
            fBtn.className = "zd-ver-panel__file-row";
            if (file.selected) fBtn.dataset.selected = "true";
            fBtn.setAttribute("aria-pressed", file.selected ? "true" : "false");
            fBtn.title = file.path;
            fBtn.addEventListener("click", () => file.onSelect());

            const slashIdx = file.path.lastIndexOf("/");
            const fileName = slashIdx >= 0 ? file.path.slice(slashIdx + 1) : file.path;
            const dirName = slashIdx >= 0 ? file.path.slice(0, slashIdx) : "";

            const nameWrap = doc.createElement("span");
            nameWrap.className = "zd-ver-panel__file-copy";

            const nameEl = doc.createElement("span");
            nameEl.className = "zd-ver-panel__file-name";
            nameEl.textContent = fileName;
            nameWrap.appendChild(nameEl);

            if (dirName) {
              const dirEl = doc.createElement("span");
              dirEl.className = "zd-ver-panel__file-dir";
              dirEl.textContent = dirName;
              nameWrap.appendChild(dirEl);
            }

            const statusEl = doc.createElement("span");
            statusEl.className = "zd-ver-panel__file-status";
            statusEl.dataset.status = file.status;
            statusEl.textContent = file.status;
            statusEl.setAttribute(
              "title",
              file.status === "M" ? "已修改 (Modified)" : file.status === "U" ? "新增 (Untracked / Added)" : "已删除 (Deleted)",
            );

            fBtn.append(nameWrap, statusEl);
            filesWrap.appendChild(fBtn);
          }
        }
        group.appendChild(filesWrap);
      }

      list.appendChild(group);
    }

    listCol.appendChild(list);
  }

  workspace.appendChild(listCol);

  // ── 右侧：差异对照 ──
  const diffCol = doc.createElement("div");
  diffCol.className = "zd-ver-panel__diff-col";

  if (!model.diff) {
    const emptyDiff = doc.createElement("div");
    emptyDiff.className = "zd-ver-panel__empty";
    emptyDiff.textContent = "选择左侧任一版本查看与当前内容的差异";
    diffCol.appendChild(emptyDiff);
  } else {
    const diffHead = doc.createElement("div");
    diffHead.className = "zd-ver-panel__diff-head";

    const labels = doc.createElement("div");
    labels.className = "zd-ver-panel__diff-labels";
    labels.textContent = `${model.diff.leftLabel} → ${model.diff.rightLabel}`;
    diffHead.appendChild(labels);

    const actions = doc.createElement("div");
    actions.className = "zd-ver-panel__diff-actions";

    if (model.diff.onCopySnippet) {
      const copyBtn = doc.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "zd-ver-panel__secondary-btn";
      copyBtn.textContent = "复制差异";
      copyBtn.addEventListener("click", () => model.diff?.onCopySnippet?.());
      actions.appendChild(copyBtn);
    }

    if (model.diff.onRestorePreview) {
      const restoreBtn = doc.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "zd-ver-panel__primary-btn";
      restoreBtn.textContent = "预览恢复";
      restoreBtn.dataset.versionAction = "restore";
      restoreBtn.addEventListener("click", () => model.diff?.onRestorePreview?.(restoreBtn));
      actions.appendChild(restoreBtn);
    }

    if (actions.childElementCount > 0) {
      diffHead.appendChild(actions);
    }
    diffCol.appendChild(diffHead);

    if (model.diff.identical) {
      const same = doc.createElement("div");
      same.className = "zd-ver-panel__empty";
      same.textContent = "内容与当前版本完全一致";
      diffCol.appendChild(same);
    } else {
      const diffBody = doc.createElement("div");
      diffBody.className = "zd-ver-panel__diff-body";

      for (const line of model.diff.lines) {
        const row = doc.createElement("div");
        row.className = "zd-ver-panel__diff-line";
        row.dataset.kind = line.kind;

        const ln = doc.createElement("span");
        ln.className = "zd-ver-panel__diff-ln";
        ln.textContent =
          line.kind === "added"
            ? String(line.rightLine ?? "")
            : String(line.leftLine ?? line.rightLine ?? "");

        const sign = doc.createElement("span");
        sign.className = "zd-ver-panel__diff-sign";
        sign.setAttribute("aria-hidden", "true");
        sign.textContent = line.kind === "added" ? "+" : line.kind === "removed" ? "−" : " ";

        const code = doc.createElement("code");
        code.className = "zd-ver-panel__diff-text";
        code.textContent = line.text;

        row.appendChild(ln);
        row.appendChild(sign);
        row.appendChild(code);
        diffBody.appendChild(row);
      }

      diffCol.appendChild(diffBody);

      if (model.diff.truncated) {
        const trunc = doc.createElement("div");
        trunc.className = "zd-ver-panel__truncated";
        trunc.textContent = "差异较长，当前仅展示部分片段。";
        diffCol.appendChild(trunc);
      }
    }
  }

  workspace.appendChild(diffCol);
  root.appendChild(workspace);
  container.replaceChildren(root);
}
