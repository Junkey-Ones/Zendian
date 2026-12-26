/**
 * ResumePanel — 首页「继续工作」轻量横条（纯展示控件）
 *
 * 仅负责将传入的只读模型渲染到目标容器，不读写 Vault，不绑定全局事件。
 */

export interface ResumePanelModel {
  title: string;
  path: string;
  heading?: string;
  onResume: () => void;
  onSplit: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createBookmarkIcon(doc: Document): SVGSVGElement {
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

  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M6 4.5A2.5 2.5 0 0 1 8.5 2h7A2.5 2.5 0 0 1 18 4.5v16.75a.5.5 0 0 1-.8.4L12 17.75l-5.2 3.9a.5.5 0 0 1-.8-.4V4.5Z");
  svg.appendChild(path);

  return svg;
}

/**
 * 向空容器追加「继续工作」轻量横条。
 */
export function renderResumePanel(
  container: HTMLElement,
  model: ResumePanelModel,
): void {
  const doc = container.ownerDocument;

  const panel = doc.createElement("section");
  panel.className = "zd-resume-panel";
  panel.setAttribute("aria-label", "继续工作");

  const main = doc.createElement("div");
  main.className = "zd-resume-panel__main";

  const iconWrap = doc.createElement("div");
  iconWrap.className = "zd-resume-panel__icon";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.appendChild(createBookmarkIcon(doc));

  const body = doc.createElement("div");
  body.className = "zd-resume-panel__body";

  const headerRow = doc.createElement("div");
  headerRow.className = "zd-resume-panel__header";

  const kicker = doc.createElement("span");
  kicker.className = "zd-resume-panel__kicker";
  kicker.textContent = "继续工作";
  headerRow.appendChild(kicker);

  const titleText = model.title.trim() || "未命名笔记";
  const titleEl = doc.createElement("span");
  titleEl.className = "zd-resume-panel__title";
  titleEl.textContent = titleText;
  titleEl.title = titleText;
  headerRow.appendChild(titleEl);

  const headingText = model.heading?.trim();
  if (headingText) {
    const headingEl = doc.createElement("span");
    headingEl.className = "zd-resume-panel__heading";
    headingEl.textContent = headingText;
    headingEl.title = headingText;
    headerRow.appendChild(headingEl);
  }

  body.appendChild(headerRow);

  const pathText = model.path.trim();
  if (pathText) {
    const pathEl = doc.createElement("div");
    pathEl.className = "zd-resume-panel__path";
    pathEl.textContent = pathText;
    pathEl.title = pathText;
    body.appendChild(pathEl);
  }

  main.appendChild(iconWrap);
  main.appendChild(body);

  const actions = doc.createElement("div");
  actions.className = "zd-resume-panel__actions";

  const resumeBtn = doc.createElement("button");
  resumeBtn.type = "button";
  resumeBtn.className = "zd-resume-panel__btn zd-resume-panel__btn--primary";
  resumeBtn.textContent = "继续阅读";
  resumeBtn.addEventListener("click", () => {
    model.onResume();
  });

  const splitBtn = doc.createElement("button");
  splitBtn.type = "button";
  splitBtn.className = "zd-resume-panel__btn zd-resume-panel__btn--secondary";
  splitBtn.textContent = "右侧打开";
  splitBtn.addEventListener("click", () => {
    model.onSplit();
  });

  actions.appendChild(resumeBtn);
  actions.appendChild(splitBtn);

  panel.appendChild(main);
  panel.appendChild(actions);

  container.appendChild(panel);
}
