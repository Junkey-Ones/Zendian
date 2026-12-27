/**
 * DailyReviewPanel — 山隐洞悉 / 每日回顾面板（纯展示控件）
 *
 * 对齐 16-review 效果图：顶部日期切换 + 视图胶囊，左栏「今天的进展」按项目分组，
 * 右栏「继续阅读」与「到期提醒」，底部通栏「今日随记」快捷记录。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type ReviewActionKind = "edit" | "create" | "complete" | "file";

export interface ReviewActionRow {
  id: string;
  time: string;
  kind: ReviewActionKind;
  title: string;
  onOpen: () => void;
}

export interface ReviewProjectGroup {
  key: string;
  name: string;
  tone?: number;
  rows: readonly ReviewActionRow[];
}

export interface ReviewDueItem {
  id: string;
  title: string;
  project?: string;
  dueLabel: string;
  onOpen: () => void;
}

export interface ReviewResumeCard {
  title: string;
  path: string;
  onResume: () => void;
}

export interface DailyReviewPanelModel {
  dateLabel: string;
  completedCount: number;
  dueTodayCount: number;
  totalOpenCount: number;
  groups: readonly ReviewProjectGroup[];
  dueItems: readonly ReviewDueItem[];
  resume?: ReviewResumeCard;
  error?: string;
  onPrevDay: () => void;
  onNextDay: () => void;
  onToday?: () => void;
  onRetry?: () => void;
  onSaveQuickNote?: (content: string) => void | Promise<void>;
  isToday?: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TONE_COUNT = 5;
const ACTION_TEXT: Record<ReviewActionKind, string> = {
  edit: "编辑",
  create: "新建",
  complete: "完成",
  file: "变更",
};

function toneOf(value: number | undefined, fallback: number): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : fallback;
  return String(n % TONE_COUNT);
}

function makeSvg(doc: Document, paths: readonly string[], size = 15): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

const ICON_CHEVRON_LEFT = ["M15 18l-6-6 6-6"] as const;
const ICON_CHEVRON_RIGHT = ["M9 18l6-6-6-6"] as const;
const ICON_CALENDAR = [
  "M3 9h18",
  "M8 2v4M16 2v4",
  "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
] as const;
const ICON_LAYERS = ["M12 2L2 7l10 5 10-5-10-5Z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"] as const;
const ICON_BOOK = ["M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z", "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"] as const;
const ICON_FILE = ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z", "M14 2v6h6"] as const;
const ICON_NOTE = ["M12 20h9", "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"] as const;


/**
 * 将山隐每日回顾（洞悉）面板渲染到目标容器。
 */
export function renderDailyReviewPanel(
  container: HTMLElement,
  model: DailyReviewPanelModel,
): void {
  const doc = container.ownerDocument;

  const root = doc.createElement("section");
  root.className = "zd-review-panel";
  root.setAttribute("aria-label", `${model.dateLabel} 每日回顾`);

  // 日期导航
  const header = doc.createElement("header");
  header.className = "zd-review-panel__header";

  const pager = doc.createElement("div");
  pager.className = "zd-review-panel__pager";

  const prevBtn = doc.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "zd-review-panel__nav-btn";
  prevBtn.setAttribute("aria-label", "前一日");
  prevBtn.appendChild(makeSvg(doc, ICON_CHEVRON_LEFT, 14));
  prevBtn.addEventListener("click", () => model.onPrevDay());

  const dateChip = doc.createElement("span");
  dateChip.className = "zd-review-panel__date";
  dateChip.append(makeSvg(doc, ICON_CALENDAR, 14), doc.createTextNode(model.dateLabel));

  const nextBtn = doc.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "zd-review-panel__nav-btn";
  nextBtn.setAttribute("aria-label", "下一日");
  nextBtn.appendChild(makeSvg(doc, ICON_CHEVRON_RIGHT, 14));
  nextBtn.addEventListener("click", () => model.onNextDay());

  pager.append(prevBtn, dateChip, nextBtn);
  header.appendChild(pager);

  if (model.onToday && !model.isToday) {
    const todayBtn = doc.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "zd-review-panel__today-btn";
    todayBtn.textContent = "回到今天";
    todayBtn.addEventListener("click", () => model.onToday?.());
    pager.appendChild(todayBtn);
  }


  root.appendChild(header);

  // ── 错误态：禁止显示「全部完成」──
  if (model.error) {
    const errBox = doc.createElement("div");
    errBox.className = "zd-review-panel__error";
    errBox.setAttribute("role", "alert");

    const msg = doc.createElement("p");
    msg.className = "zd-review-panel__error-text";
    msg.textContent = model.error;
    errBox.appendChild(msg);

    if (model.onRetry) {
      const retryBtn = doc.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "zd-review-panel__primary-btn";
      retryBtn.textContent = "重试加载";
      retryBtn.addEventListener("click", () => model.onRetry?.());
      errBox.appendChild(retryBtn);
    }

    root.appendChild(errBox);
    container.replaceChildren(root);
    return;
  }

  // ── 双栏主体（左：今天的进展 / 右：继续阅读 + 到期提醒）──
  const grid = doc.createElement("div");
  grid.className = "zd-review-panel__grid";

  // 左栏：今天的进展
  const timelineCol = doc.createElement("div");
  timelineCol.className = "zd-review-panel__card zd-review-panel__progress-card";

  const tlHead = doc.createElement("div");
  tlHead.className = "zd-review-panel__card-head";

  const tlTitleWrap = doc.createElement("div");
  tlTitleWrap.className = "zd-review-panel__card-title-wrap";
  const tlIcon = doc.createElement("span");
  tlIcon.className = "zd-review-panel__card-icon";
  tlIcon.appendChild(makeSvg(doc, ICON_LAYERS, 16));
  const tlTitle = doc.createElement("h4");
  tlTitle.className = "zd-review-panel__card-title";
  tlTitle.textContent = model.isToday ? "今日进展" : "当日进展";
  tlTitleWrap.append(tlIcon, tlTitle);

  const summaryPills = doc.createElement("div");
  summaryPills.className = "zd-review-panel__mini-stats";
  for (const [lbl, val] of [
    ["当日完成", model.completedCount],
    ["当日到期", model.dueTodayCount],
    ["全部未完成", model.totalOpenCount],
  ] as const) {
    const pill = doc.createElement("span");
    pill.className = "zd-review-panel__mini-stat";
    pill.textContent = `${lbl} ${val}`;
    summaryPills.appendChild(pill);
  }
  tlHead.append(tlTitleWrap, summaryPills);
  timelineCol.appendChild(tlHead);

  const visibleGroups = model.groups.filter((g) => g.rows.length > 0);
  if (visibleGroups.length === 0) {
    const empty = doc.createElement("div");
    empty.className = "zd-review-panel__empty";
    empty.textContent = "该日期暂无已记录的活动";
    timelineCol.appendChild(empty);
  } else {
    visibleGroups.forEach((group, groupIndex) => {
      const groupEl = doc.createElement("section");
      groupEl.className = "zd-review-panel__group";
      groupEl.dataset.tone = toneOf(group.tone, groupIndex);

      const gHead = doc.createElement("div");
      gHead.className = "zd-review-panel__group-head";

      const gName = doc.createElement("span");
      gName.className = "zd-review-panel__group-name";
      gName.textContent = group.name.trim() || "未分组";

      const gCount = doc.createElement("span");
      gCount.className = "zd-review-panel__group-count";
      gCount.textContent = `${group.rows.length} 项`;

      gHead.append(gName, gCount);
      groupEl.appendChild(gHead);

      for (const row of group.rows) {
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "zd-review-panel__action-row";
        btn.addEventListener("click", () => row.onOpen());

        const time = doc.createElement("span");
        time.className = "zd-review-panel__time";
        time.textContent = row.time;

        const badge = doc.createElement("span");
        badge.className = "zd-review-panel__action-badge";
        badge.dataset.kind = row.kind;
        badge.textContent = ACTION_TEXT[row.kind];

        const fIcon = doc.createElement("span");
        fIcon.className = "zd-review-panel__action-file-icon";
        fIcon.appendChild(makeSvg(doc, ICON_FILE, 14));

        const title = doc.createElement("span");
        title.className = "zd-review-panel__action-title";
        title.textContent = row.title.trim() || "未命名";

        const arrow = doc.createElement("span");
        arrow.className = "zd-review-panel__action-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.appendChild(makeSvg(doc, ICON_CHEVRON_RIGHT, 14));

        btn.title = title.textContent;
        btn.append(time, badge, fIcon, title, arrow);
        groupEl.appendChild(btn);
      }

      timelineCol.appendChild(groupEl);
    });
  }

  grid.appendChild(timelineCol);

  // 右栏：继续阅读 + 到期提醒
  const sideCol = doc.createElement("div");
  sideCol.className = "zd-review-panel__side";

  const resumeCard = doc.createElement("div");
  resumeCard.className = "zd-review-panel__card zd-review-panel__resume";
  const rHead = doc.createElement("div");
  rHead.className = "zd-review-panel__card-title-wrap";
  const rIcon = doc.createElement("span");
  rIcon.className = "zd-review-panel__card-icon";
  rIcon.appendChild(makeSvg(doc, ICON_BOOK, 16));
  const rTitle = doc.createElement("h4");
  rTitle.className = "zd-review-panel__card-title";
  rTitle.textContent = "继续阅读";
  rHead.append(rIcon, rTitle);
  resumeCard.appendChild(rHead);

  if (model.resume) {
    const rBox = doc.createElement("div");
    rBox.className = "zd-review-panel__resume-box";

    const docIcon = doc.createElement("span");
    docIcon.className = "zd-review-panel__resume-doc-icon";
    docIcon.appendChild(makeSvg(doc, ICON_FILE, 18));

    const rBody = doc.createElement("div");
    rBody.className = "zd-review-panel__resume-body";

    const rName = doc.createElement("div");
    rName.className = "zd-review-panel__resume-title";
    rName.textContent = model.resume.title;

    const rPath = doc.createElement("div");
    rPath.className = "zd-review-panel__resume-path";
    rPath.textContent = model.resume.path;

    rBody.append(rName, rPath);

    const rBtn = doc.createElement("button");
    rBtn.type = "button";
    rBtn.className = "zd-review-panel__primary-btn";
    rBtn.textContent = "继续";
    rBtn.addEventListener("click", () => model.resume?.onResume());

    rBox.append(docIcon, rBody, rBtn);
    resumeCard.appendChild(rBox);
  } else {
    const rEmpty = doc.createElement("div");
    rEmpty.className = "zd-review-panel__empty";
    rEmpty.textContent = "暂无最近阅读记录";
    resumeCard.appendChild(rEmpty);
  }
  sideCol.appendChild(resumeCard);

  // 到期提醒卡
  const dueCard = doc.createElement("div");
  dueCard.className = "zd-review-panel__card";

  const dueHead = doc.createElement("div");
  dueHead.className = "zd-review-panel__card-title-wrap";
  const dueIcon = doc.createElement("span");
  dueIcon.className = "zd-review-panel__card-icon";
  dueIcon.appendChild(makeSvg(doc, ICON_CALENDAR, 16));
  const dueTitle = doc.createElement("h4");
  dueTitle.className = "zd-review-panel__card-title";
  dueTitle.textContent = "到期提醒";
  const dueBadge = doc.createElement("span");
  dueBadge.className = "zd-review-panel__count-badge";
  dueBadge.textContent = String(model.dueItems.length);
  dueHead.append(dueIcon, dueTitle, dueBadge);
  dueCard.appendChild(dueHead);

  if (model.dueItems.length === 0) {
    const emptyDue = doc.createElement("div");
    emptyDue.className = "zd-review-panel__empty";
    emptyDue.textContent = "无待提醒的到期任务";
    dueCard.appendChild(emptyDue);
  } else {
    const dueList = doc.createElement("div");
    dueList.className = "zd-review-panel__due-list";
    for (const item of model.dueItems) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-review-panel__due-row";
      btn.addEventListener("click", () => item.onOpen());

      const left = doc.createElement("div");
      left.className = "zd-review-panel__due-main";

      const title = doc.createElement("div");
      title.className = "zd-review-panel__due-title";
      title.textContent = item.title;
      left.appendChild(title);

      if (item.project) {
        const proj = doc.createElement("span");
        proj.className = "zd-review-panel__due-project";
        proj.textContent = item.project;
        left.appendChild(proj);
      }

      const due = doc.createElement("span");
      due.className = "zd-review-panel__due-label";
      due.textContent = item.dueLabel;

      btn.append(left, due);
      dueList.appendChild(btn);
    }
    dueCard.appendChild(dueList);
  }

  sideCol.appendChild(dueCard);
  grid.appendChild(sideCol);
  root.appendChild(grid);

  // ── 底部通栏：今日随记 ──
  if (model.onSaveQuickNote) {
    const noteBar = doc.createElement("div");
    noteBar.className = "zd-review-panel__quick-note";

    const noteLabel = doc.createElement("span");
    noteLabel.className = "zd-review-panel__quick-note-label";
    noteLabel.append(makeSvg(doc, ICON_NOTE, 15), doc.createTextNode("今日随记"));

    const noteInput = doc.createElement("input");
    noteInput.type = "text";
    noteInput.className = "zd-review-panel__quick-note-input";
    noteInput.placeholder = "记录今天的收获、问题或需要提醒的事项…";
    noteInput.setAttribute("aria-label", "今日随记");

    const saveBtn = doc.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "zd-review-panel__quick-note-btn";
    saveBtn.textContent = "记录";

    const submit = async () => {
      const text = noteInput.value.trim();
      if (!text || saveBtn.disabled) return;
      saveBtn.disabled = true;
      try {
        await model.onSaveQuickNote?.(text);
        if (noteInput.value.trim() === text) noteInput.value = "";
      } finally {
        saveBtn.disabled = false;
      }
    };

    saveBtn.addEventListener("click", () => void submit());
    noteInput.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter" && !evt.isComposing) {
        evt.preventDefault();
        void submit();
      }
    });

    noteBar.append(noteLabel, noteInput, saveBtn);
    root.appendChild(noteBar);
  }

  container.replaceChildren(root);
}
