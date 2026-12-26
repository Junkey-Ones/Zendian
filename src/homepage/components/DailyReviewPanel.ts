/**
 * DailyReviewPanel — 山隐每日回顾面板（纯展示控件）
 *
 * 按项目列出当日实际动作、继续阅读入口，并将「当日完成」「选中日期到期」与「全部未完成」严格区分。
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
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TONE_COUNT = 5;
const ACTION_TEXT: Record<ReviewActionKind, string> = {
  edit: "编辑",
  create: "新建",
  complete: "完成",
  file: "文件变更",
};

function toneOf(value: number | undefined, fallback: number): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : fallback;
  return String(n % TONE_COUNT);
}

function createChevronIcon(doc: Document, direction: "prev" | "next"): SVGSVGElement {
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
  path.setAttribute("d", direction === "prev" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6");
  svg.appendChild(path);
  return svg;
}

/**
 * 将山隐每日回顾面板渲染到目标容器。
 */
export function renderDailyReviewPanel(
  container: HTMLElement,
  model: DailyReviewPanelModel,
): void {
  const doc = container.ownerDocument;

  const root = doc.createElement("section");
  root.className = "zd-review-panel";
  root.setAttribute("aria-label", `${model.dateLabel} 每日回顾`);

  // ── 顶部日期与指标栏 ──
  const header = doc.createElement("header");
  header.className = "zd-review-panel__header";

  const pager = doc.createElement("div");
  pager.className = "zd-review-panel__pager";

  const prevBtn = doc.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "zd-review-panel__nav-btn";
  prevBtn.setAttribute("aria-label", "前一日");
  prevBtn.appendChild(createChevronIcon(doc, "prev"));
  prevBtn.addEventListener("click", () => model.onPrevDay());

  const dateEl = doc.createElement("span");
  dateEl.className = "zd-review-panel__date";
  dateEl.textContent = model.dateLabel;

  const nextBtn = doc.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "zd-review-panel__nav-btn";
  nextBtn.setAttribute("aria-label", "下一日");
  nextBtn.appendChild(createChevronIcon(doc, "next"));
  nextBtn.addEventListener("click", () => model.onNextDay());

  pager.appendChild(prevBtn);
  pager.appendChild(dateEl);
  pager.appendChild(nextBtn);
  header.appendChild(pager);

  if (model.onToday) {
    const todayBtn = doc.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "zd-review-panel__today-btn";
    todayBtn.textContent = "回到今天";
    todayBtn.addEventListener("click", () => model.onToday?.());
    header.appendChild(todayBtn);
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

  // ── 三个严格分离的计数指标 ──
  const stats = doc.createElement("div");
  stats.className = "zd-review-panel__stats";
  const statDefs: readonly { label: string; value: number }[] = [
    { label: "当日完成", value: model.completedCount },
    { label: "选中日期到期", value: model.dueTodayCount },
    { label: "全部未完成", value: model.totalOpenCount },
  ];
  for (const s of statDefs) {
    const card = doc.createElement("div");
    card.className = "zd-review-panel__stat";
    const val = doc.createElement("span");
    val.className = "zd-review-panel__stat-val";
    val.textContent = String(s.value);
    const lbl = doc.createElement("span");
    lbl.className = "zd-review-panel__stat-label";
    lbl.textContent = s.label;
    card.appendChild(val);
    card.appendChild(lbl);
    stats.appendChild(card);
  }
  root.appendChild(stats);

  // ── 双栏主体 ──
  const grid = doc.createElement("div");
  grid.className = "zd-review-panel__grid";

  // 左栏：当日进展
  const timelineCol = doc.createElement("div");
  timelineCol.className = "zd-review-panel__card";

  const tlTitle = doc.createElement("h4");
  tlTitle.className = "zd-review-panel__card-title";
  tlTitle.textContent = "当日进展";
  timelineCol.appendChild(tlTitle);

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

      gHead.appendChild(gName);
      gHead.appendChild(gCount);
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

        const title = doc.createElement("span");
        title.className = "zd-review-panel__action-title";
        title.textContent = row.title.trim() || "未命名";

        btn.appendChild(time);
        btn.appendChild(badge);
        btn.appendChild(title);
        groupEl.appendChild(btn);
      }

      timelineCol.appendChild(groupEl);
    });
  }

  grid.appendChild(timelineCol);

  // 右栏：继续阅读 + 到期提醒
  const sideCol = doc.createElement("div");
  sideCol.className = "zd-review-panel__side";

  if (model.resume) {
    const resumeCard = doc.createElement("div");
    resumeCard.className = "zd-review-panel__card zd-review-panel__resume";

    const rTitle = doc.createElement("h4");
    rTitle.className = "zd-review-panel__card-title";
    rTitle.textContent = "继续阅读";

    const rBody = doc.createElement("div");
    rBody.className = "zd-review-panel__resume-body";

    const rName = doc.createElement("div");
    rName.className = "zd-review-panel__resume-title";
    rName.textContent = model.resume.title;

    const rPath = doc.createElement("div");
    rPath.className = "zd-review-panel__resume-path";
    rPath.textContent = model.resume.path;

    rBody.appendChild(rName);
    rBody.appendChild(rPath);

    const rBtn = doc.createElement("button");
    rBtn.type = "button";
    rBtn.className = "zd-review-panel__primary-btn";
    rBtn.textContent = "继续阅读";
    rBtn.addEventListener("click", () => model.resume?.onResume());

    const rRow = doc.createElement("div");
    rRow.className = "zd-review-panel__resume-row";
    rRow.appendChild(rBody);
    rRow.appendChild(rBtn);

    resumeCard.appendChild(rTitle);
    resumeCard.appendChild(rRow);
    sideCol.appendChild(resumeCard);
  }

  const dueCard = doc.createElement("div");
  dueCard.className = "zd-review-panel__card";

  const dueTitle = doc.createElement("h4");
  dueTitle.className = "zd-review-panel__card-title";
  dueTitle.textContent = `到期提醒（${model.dueItems.length}）`;
  dueCard.appendChild(dueTitle);

  if (model.dueItems.length === 0) {
    const emptyDue = doc.createElement("div");
    emptyDue.className = "zd-review-panel__empty";
    emptyDue.textContent = "无待提醒的到期任务";
    dueCard.appendChild(emptyDue);
  } else {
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
        const proj = doc.createElement("div");
        proj.className = "zd-review-panel__due-project";
        proj.textContent = item.project;
        left.appendChild(proj);
      }

      const due = doc.createElement("span");
      due.className = "zd-review-panel__due-label";
      due.textContent = item.dueLabel;

      btn.appendChild(left);
      btn.appendChild(due);
      dueCard.appendChild(btn);
    }
  }

  sideCol.appendChild(dueCard);
  grid.appendChild(sideCol);
  root.appendChild(grid);
  container.replaceChildren(root);
}
