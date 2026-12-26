/**
 * ProjectOverviewPanel — 山隐项目专属概览模块（纯展示控件）
 *
 * 兼容 课程 / 科研 / 竞赛 / 技能 / 生活 / 通用 六类项目；空模块自动收起。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

export type ProjectCategoryKind =
  | "course"
  | "research"
  | "competition"
  | "skill"
  | "life"
  | "generic";

export interface OverviewStageItem {
  label: string;
  state: "done" | "current" | "todo";
}

export interface OverviewResourceItem {
  title: string;
  subtitle?: string;
  external?: boolean;
  disconnected?: boolean;
  onOpen: () => void;
}

export interface OverviewSectionItem {
  title: string;
  meta?: string;
  statusLabel?: string;
  onOpen: () => void;
}

export interface ProjectOverviewPanelModel {
  kind: ProjectCategoryKind;
  name: string;
  subtitle?: string;
  statusLabel?: string;
  tone?: number;
  stages?: readonly OverviewStageItem[];
  continueItem?: {
    label: string;
    title: string;
    meta?: string;
    onOpen: () => void;
  };
  resources?: readonly OverviewResourceItem[];
  listTitle?: string;
  items?: readonly OverviewSectionItem[];
}

const TONE_COUNT = 5;
const KIND_LABEL: Record<ProjectCategoryKind, string> = {
  course: "课程项目",
  research: "科研项目",
  competition: "竞赛项目",
  skill: "技能项目",
  life: "生活项目",
  generic: "项目",
};

function toneOf(value: number | undefined): string {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.abs(Math.trunc(value)) : 0;
  return String(n % TONE_COUNT);
}

/**
 * 将山隐项目专属概览模块渲染到目标容器。
 */
export function renderProjectOverviewPanel(
  container: HTMLElement,
  model: ProjectOverviewPanelModel,
): void {
  const doc = container.ownerDocument;

  const root = doc.createElement("section");
  root.className = "zd-proj-overview";
  root.dataset.kind = model.kind;
  root.dataset.tone = toneOf(model.tone);
  root.setAttribute("aria-label", `${model.name} 项目概览`);

  // ── 顶部身份卡 ──
  const hero = doc.createElement("header");
  hero.className = "zd-proj-overview__hero";

  const badges = doc.createElement("div");
  badges.className = "zd-proj-overview__badges";

  const kindBadge = doc.createElement("span");
  kindBadge.className = "zd-proj-overview__badge";
  kindBadge.textContent = KIND_LABEL[model.kind];
  badges.appendChild(kindBadge);

  if (model.statusLabel) {
    const statusBadge = doc.createElement("span");
    statusBadge.className = "zd-proj-overview__badge zd-proj-overview__badge--status";
    statusBadge.textContent = model.statusLabel;
    badges.appendChild(statusBadge);
  }
  hero.appendChild(badges);

  const title = doc.createElement("h3");
  title.className = "zd-proj-overview__title";
  title.textContent = model.name.trim() || "未命名项目";
  hero.appendChild(title);

  if (model.subtitle) {
    const sub = doc.createElement("p");
    sub.className = "zd-proj-overview__subtitle";
    sub.textContent = model.subtitle;
    hero.appendChild(sub);
  }

  root.appendChild(hero);

  // ── 继续入口（如有）──
  if (model.continueItem) {
    const cont = doc.createElement("div");
    cont.className = "zd-proj-overview__card zd-proj-overview__continue";

    const info = doc.createElement("div");
    info.className = "zd-proj-overview__continue-info";

    const kicker = doc.createElement("span");
    kicker.className = "zd-proj-overview__kicker";
    kicker.textContent = model.continueItem.label;

    const cTitle = doc.createElement("span");
    cTitle.className = "zd-proj-overview__continue-title";
    cTitle.textContent = model.continueItem.title;

    info.appendChild(kicker);
    info.appendChild(cTitle);

    if (model.continueItem.meta) {
      const cMeta = doc.createElement("span");
      cMeta.className = "zd-proj-overview__continue-meta";
      cMeta.textContent = model.continueItem.meta;
      info.appendChild(cMeta);
    }

    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "zd-proj-overview__primary-btn";
    btn.textContent = "继续";
    btn.addEventListener("click", () => model.continueItem?.onOpen());

    cont.appendChild(info);
    cont.appendChild(btn);
    root.appendChild(cont);
  }

  // ── 阶段路线（与任务完成率分离）──
  if (model.stages && model.stages.length > 0) {
    const stageCard = doc.createElement("div");
    stageCard.className = "zd-proj-overview__card";

    const sTitle = doc.createElement("h4");
    sTitle.className = "zd-proj-overview__card-title";
    sTitle.textContent = model.kind === "research" ? "研究路线" : "阶段进展";
    stageCard.appendChild(sTitle);

    const track = doc.createElement("ol");
    track.className = "zd-proj-overview__stages";
    for (const stage of model.stages) {
      const li = doc.createElement("li");
      li.className = "zd-proj-overview__stage";
      li.dataset.state = stage.state;

      const dot = doc.createElement("span");
      dot.className = "zd-proj-overview__stage-dot";
      dot.setAttribute("aria-hidden", "true");

      const lbl = doc.createElement("span");
      lbl.className = "zd-proj-overview__stage-label";
      lbl.textContent = stage.label;

      li.appendChild(dot);
      li.appendChild(lbl);
      track.appendChild(li);
    }
    stageCard.appendChild(track);
    root.appendChild(stageCard);
  }

  // ── 核心列表（章节 / 实验 / 交付 / 练习 / 清单）──
  if (model.items && model.items.length > 0) {
    const listCard = doc.createElement("div");
    listCard.className = "zd-proj-overview__card";

    const lTitle = doc.createElement("h4");
    lTitle.className = "zd-proj-overview__card-title";
    lTitle.textContent = model.listTitle?.trim() || "最近资料";
    listCard.appendChild(lTitle);

    const list = doc.createElement("div");
    list.className = "zd-proj-overview__items";
    for (const item of model.items) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__item-row";
      btn.addEventListener("click", () => item.onOpen());

      const iTitle = doc.createElement("span");
      iTitle.className = "zd-proj-overview__item-title";
      iTitle.textContent = item.title;
      btn.appendChild(iTitle);

      if (item.statusLabel) {
        const badge = doc.createElement("span");
        badge.className = "zd-proj-overview__item-badge";
        badge.textContent = item.statusLabel;
        btn.appendChild(badge);
      }

      if (item.meta) {
        const meta = doc.createElement("span");
        meta.className = "zd-proj-overview__item-meta";
        meta.textContent = item.meta;
        btn.appendChild(meta);
      }

      list.appendChild(btn);
    }
    listCard.appendChild(list);
    root.appendChild(listCard);
  }

  // ── 数据 / 脚本 / 外部资源入口 ──
  if (model.resources && model.resources.length > 0) {
    const resCard = doc.createElement("div");
    resCard.className = "zd-proj-overview__card";

    const rTitle = doc.createElement("h4");
    rTitle.className = "zd-proj-overview__card-title";
    rTitle.textContent = model.kind === "research" ? "数据与脚本" : "关联资源";
    resCard.appendChild(rTitle);

    const grid = doc.createElement("div");
    grid.className = "zd-proj-overview__resources";
    for (const res of model.resources) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "zd-proj-overview__res-card";
      if (res.disconnected) btn.dataset.disconnected = "true";
      btn.addEventListener("click", () => res.onOpen());

      const top = doc.createElement("div");
      top.className = "zd-proj-overview__res-top";

      const name = doc.createElement("span");
      name.className = "zd-proj-overview__res-title";
      name.textContent = res.title;
      top.appendChild(name);

      if (res.disconnected) {
        const warn = doc.createElement("span");
        warn.className = "zd-proj-overview__res-warn";
        warn.textContent = "未连接";
        top.appendChild(warn);
      } else if (res.external) {
        const ext = doc.createElement("span");
        ext.className = "zd-proj-overview__res-ext";
        ext.textContent = "↗";
        ext.setAttribute("aria-hidden", "true");
        top.appendChild(ext);
      }
      btn.appendChild(top);

      if (res.subtitle) {
        const sub = doc.createElement("span");
        sub.className = "zd-proj-overview__res-sub";
        sub.textContent = res.subtitle;
        btn.appendChild(sub);
      }

      grid.appendChild(btn);
    }
    resCard.appendChild(grid);
    root.appendChild(resCard);
  }

  container.replaceChildren(root);
}
