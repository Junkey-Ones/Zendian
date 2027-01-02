/**
 * ProjectFormPanel — 山隐新建项目 / 项目属性编辑面板（纯展示控件）
 *
 * 新建模式预览真实将创建的目录结构；编辑模式保持物理路径只读并明确说明不移动文件夹。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

import { detectProjectCategoryKind } from "../services/project-overview-service";

export interface ProjectFormDraft {
  supplementTags?: boolean;
  name: string;
  category: string;
  parentPath?: string;
  summary: string;
  notes: string;
}

export interface ProjectFormPanelModel {
  mode: "create" | "edit";
  draft: ProjectFormDraft;
  categories: readonly string[];
  readonlyPath?: string;
  previewTree?: readonly string[];
  previewPath?: (name: string, parentPath: string) => { targetPath: string; conflict?: string };
  conflictNotice?: string;
  validationError?: string;
  saving?: boolean;
  readonly?: boolean;
  onChange: (patch: Partial<ProjectFormDraft>) => void;
  onCancel: () => void;
  onSubmit: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createTreeNodeIcon(doc: Document, isFolder: boolean): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    isFolder
      ? "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"
      : "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z",
  );
  svg.appendChild(path);
  if (!isFolder) {
    const fold = doc.createElementNS(SVG_NS, "path");
    fold.setAttribute("d", "M14 2v6h6");
    svg.appendChild(fold);
  }
  return svg;
}

function createLockIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const rect = doc.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "5");
  rect.setAttribute("y", "11");
  rect.setAttribute("width", "14");
  rect.setAttribute("height", "10");
  rect.setAttribute("rx", "2");
  svg.appendChild(rect);
  const shackle = doc.createElementNS(SVG_NS, "path");
  shackle.setAttribute("d", "M8 11V7a4 4 0 0 1 8 0v4");
  svg.appendChild(shackle);
  return svg;
}

/**
 * 将山隐新建项目 / 项目属性表单渲染到目标容器。
 */
export function renderProjectFormPanel(
  container: HTMLElement,
  model: ProjectFormPanelModel,
): void {
  const doc = container.ownerDocument;
  const heading = model.mode === "create" ? "新建项目" : "项目属性";

  const previous = container.querySelector<HTMLElement>(".zd-proj-form__body");
  const scroll = previous?.scrollTop ?? 0;
  const active = doc.activeElement;
  const focusCategory = previous?.contains(active) && active?.tagName === "SELECT";
  const root = doc.createElement("aside");
  root.className = "zd-proj-form";
  root.dataset.mode = model.mode;
  root.dataset.projectKind = detectProjectCategoryKind(model.draft.category);
  root.setAttribute("aria-label", heading);

  const header = doc.createElement("header");
  header.className = "zd-proj-form__header";

  const title = doc.createElement("h3");
  title.className = "zd-proj-form__title";
  title.textContent = heading;

  header.appendChild(title);
  const subtitle = doc.createElement("div");
  subtitle.className = "zd-panel-caption";
  subtitle.textContent = model.mode === "create" ? "项目名称与存放目录决定创建位置" : model.readonly ? "项目已归档，仅供查看" : "编辑项目信息，保留原有文件位置";
  subtitle.title = subtitle.textContent;
  header.appendChild(subtitle);
  root.appendChild(header);

  if (model.conflictNotice || model.previewPath) {
    const warn = doc.createElement("div");
    warn.className = "zd-proj-form__alert zd-proj-form__alert--warn";
    warn.setAttribute("role", "alert");
    warn.textContent = model.conflictNotice ?? "";
    warn.hidden = !model.conflictNotice;
    root.appendChild(warn);
  }

  if (model.validationError) {
    const err = doc.createElement("div");
    err.className = "zd-proj-form__alert zd-proj-form__alert--error";
    err.setAttribute("role", "alert");
    err.textContent = model.validationError;
    root.appendChild(err);
  }

  const body = doc.createElement("div");
  body.className = "zd-proj-form__body";

  const fields = doc.createElement("div");
  fields.className = "zd-proj-form__fields";
  const location = doc.createElement("div");
  location.className = "zd-proj-form__location";
  body.append(fields, location);

  // 编辑模式：只读物理路径
  if (model.mode === "edit" && model.readonlyPath) {
    const pathField = doc.createElement("div");
    pathField.className = "zd-proj-form__field";

    const pathLbl = doc.createElement("span");
    pathLbl.className = "zd-proj-form__label zd-proj-form__label--inline";
    pathLbl.appendChild(createLockIcon(doc));
    const lblText = doc.createElement("span");
    lblText.textContent = "存放路径（只读）";
    pathLbl.appendChild(lblText);

    const pathBox = doc.createElement("div");
    pathBox.className = "zd-proj-form__readonly-path";
    pathBox.textContent = model.readonlyPath;

    const pathTip = doc.createElement("p");
    pathTip.className = "zd-proj-form__hint";
    pathTip.textContent = "修改显示名称或分类不会移动文件夹。";

    pathField.append(pathLbl, pathBox, pathTip);
    location.appendChild(pathField);
    const label = doc.createElement("label");
    label.className = "zd-proj-form__hint";
    const check = doc.createElement("input");
    check.type = "checkbox";
    check.checked = Boolean(model.draft.supplementTags);
    check.disabled = Boolean(model.saving);
    check.addEventListener("change", () => model.onChange({ supplementTags: check.checked }));
    const tagText = doc.createElement("span");
    tagText.textContent = "保存时为项目内的 Markdown 补齐分类和项目名标签，保留已有标签";
    label.append(check, tagText);
    location.appendChild(label);
  }

  // 项目名称
  const nameField = doc.createElement("label");
  nameField.className = "zd-proj-form__field";
  const nameLbl = doc.createElement("span");
  nameLbl.className = "zd-proj-form__label";
  nameLbl.textContent = model.mode === "create" ? "项目名称" : "显示名称";
  const nameInput = doc.createElement("input");
  nameInput.autofocus = true;
  nameInput.type = "text";
  nameInput.className = "zd-proj-form__input";
  nameInput.value = model.draft.name;
  nameInput.placeholder = "输入项目名称";
  nameInput.addEventListener("input", () => model.onChange({ name: nameInput.value }));
  nameField.appendChild(nameLbl);
  nameField.appendChild(nameInput);
  fields.appendChild(nameField);

  // 分类
  const catField = doc.createElement("div");
  catField.className = "zd-proj-form__field";
  const catLbl = doc.createElement("span");
  catLbl.className = "zd-proj-form__label";
  catLbl.textContent = model.mode === "create" ? "项目类型" : "分类";
  const catSelect = doc.createElement("select");
  catSelect.className = "zd-proj-form__select dropdown";
  catSelect.setAttribute("aria-label", catLbl.textContent);
  for (const category of new Set([...model.categories, model.draft.category])) {
    const option = doc.createElement("option");
    option.textContent = option.value = category;
    catSelect.appendChild(option);
  }
  catSelect.value = model.draft.category;
  catSelect.addEventListener("change", () => model.onChange({ category: catSelect.value }));
  catField.appendChild(catLbl);
  catField.appendChild(catSelect);
  fields.appendChild(catField);

  // 新建模式：存放目录（当宿主传入 parentPath 时显示）
  if (model.mode === "create" && model.draft.parentPath !== undefined) {
    const parentField = doc.createElement("label");
    parentField.className = "zd-proj-form__field";
    const parentLbl = doc.createElement("span");
    parentLbl.className = "zd-proj-form__label";
    parentLbl.textContent = "存放目录";
    const parentInput = doc.createElement("input");
    parentInput.type = "text";
    parentInput.className = "zd-proj-form__input zd-proj-form__input--mono";
    parentInput.value = model.draft.parentPath;
    parentInput.placeholder = "例如：1_课程";
    parentInput.addEventListener("input", () => model.onChange({ parentPath: parentInput.value }));
    parentField.append(parentLbl, parentInput);
    fields.appendChild(parentField);
  }

  // 新建模式：将创建目录预览
  if (model.mode === "create" && model.previewTree && model.previewTree.length > 0) {
    const preview = doc.createElement("div");
    preview.className = "zd-proj-form__preview";

    const pTitle = doc.createElement("div");
    pTitle.className = "zd-proj-form__preview-title";
    pTitle.appendChild(createTreeNodeIcon(doc, true));
    const pTitleText = doc.createElement("span");
    pTitleText.textContent = "将创建";
    pTitle.appendChild(pTitleText);
    preview.appendChild(pTitle);

    const list = doc.createElement("ul");
    list.className = "zd-proj-form__preview-list";
    const parsed = model.previewTree.map((raw) => {
      const stripped = raw.replace(/\t/g, "  ");
      const trimmed = stripped.trimStart();
      const spaces = stripped.length - trimmed.length;
      const depth = Math.floor(spaces / 2);
      return { depth, text: trimmed };
    });
    parsed.forEach((node, idx) => {
      let isLast = true;
      for (let j = idx + 1; j < parsed.length; j++) {
        if (parsed[j].depth < node.depth) break;
        if (parsed[j].depth === node.depth) {
          isLast = false;
          break;
        }
      }
      let prefix = "";
      for (let d = 0; d < node.depth; d++) {
        let hasMoreAtDepth = false;
        for (let j = idx + 1; j < parsed.length; j++) {
          if (parsed[j].depth < d) break;
          if (parsed[j].depth === d) {
            hasMoreAtDepth = true;
            break;
          }
        }
        prefix += d === node.depth - 1
          ? (isLast ? "└─ " : "├─ ")
          : (hasMoreAtDepth ? "│  " : "   ");
      }
      const isFolder = node.text.endsWith("/");
      const li = doc.createElement("li");
      li.className = "zd-proj-form__preview-item";
      li.dataset.depth = String(node.depth);
      const branch = doc.createElement("span");
      branch.className = "zd-proj-form__preview-branch";
      branch.setAttribute("aria-hidden", "true");
      branch.textContent = prefix;
      const iconWrap = doc.createElement("span");
      iconWrap.className = "zd-proj-form__preview-icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.appendChild(createTreeNodeIcon(doc, isFolder));
      const name = doc.createElement("span");
      name.className = isFolder
        ? "zd-proj-form__preview-name zd-proj-form__preview-name--folder"
        : "zd-proj-form__preview-name";
      name.textContent = node.text;
      li.append(branch, iconWrap, name);
      list.appendChild(li);
    });
    const updatePath = () => {
      if (!model.previewPath) return;
      const parent = body.querySelector<HTMLInputElement>(".zd-proj-form__input--mono");
      const current = model.previewPath(nameInput.value, parent?.value ?? "");
      const first = list.querySelector(".zd-proj-form__preview-name");
      if (first) first.textContent = current.targetPath + "/";
      const warning = root.querySelector<HTMLElement>(".zd-proj-form__alert--warn");
      if (warning) {
        warning.textContent = current.conflict ?? "";
        warning.hidden = !current.conflict;
      }
    };
    nameInput.addEventListener("input", updatePath);
    body.querySelector(".zd-proj-form__input--mono")?.addEventListener("input", updatePath);
    preview.appendChild(list);
    location.appendChild(preview);
  }

  // 简短介绍
  const sumField = doc.createElement("label");
  sumField.className = "zd-proj-form__field";
  const sumLbl = doc.createElement("span");
  sumLbl.className = "zd-proj-form__label";
  sumLbl.textContent = "简短介绍";
  const sumInput = doc.createElement("input");
  sumInput.type = "text";
  sumInput.className = "zd-proj-form__input";
  sumInput.value = model.draft.summary;
  sumInput.placeholder = "一句话说明项目目标";
  sumInput.addEventListener("input", () => model.onChange({ summary: sumInput.value }));
  sumField.appendChild(sumLbl);
  sumField.appendChild(sumInput);
  fields.appendChild(sumField);

  // 目标与说明
  const notesField = doc.createElement("label");
  notesField.className = "zd-proj-form__field";
  const notesLbl = doc.createElement("span");
  notesLbl.className = "zd-proj-form__label";
  notesLbl.textContent = "目标与说明（Markdown）";
  const notesArea = doc.createElement("textarea");
  notesArea.className = "zd-proj-form__textarea";
  notesArea.rows = 4;
  notesArea.value = model.draft.notes;
  notesArea.placeholder = "- 核心目标\n- 关键约束";
  notesArea.addEventListener("input", () => model.onChange({ notes: notesArea.value }));
  notesField.appendChild(notesLbl);
  notesField.appendChild(notesArea);
  fields.appendChild(notesField);

  root.appendChild(body);
  body.addEventListener("input", () => root.querySelector(".zd-proj-form__alert--error")?.remove());
  if (model.saving || model.readonly) {
    for (const control of body.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")) {
      control.disabled = true;
    }
  }

  const footer = doc.createElement("footer");
  footer.className = "zd-proj-form__footer";

  const cancelBtn = doc.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "zd-proj-form__secondary-btn";
  cancelBtn.textContent = model.readonly ? "关闭" : "取消";
  cancelBtn.disabled = !!model.saving;
  cancelBtn.addEventListener("click", () => model.onCancel());

  const submitBtn = doc.createElement("button");
  submitBtn.type = "button";
  submitBtn.className = "zd-proj-form__primary-btn";
  submitBtn.textContent = model.saving
    ? "处理中…"
    : model.mode === "create"
      ? "创建项目"
      : "保存修改";
  submitBtn.disabled = Boolean(model.saving);
  submitBtn.addEventListener("click", () => model.onSubmit());

  footer.appendChild(cancelBtn);
  if (!model.readonly) footer.appendChild(submitBtn);
  root.appendChild(footer);

  container.replaceChildren(root);
  body.scrollTop = scroll;
  if (!model.saving) {
    const target = model.readonly ? cancelBtn : focusCategory ? catSelect : nameInput;
    target.focus({ preventScroll: true });
    if (model.validationError && !nameInput.value.trim()) body.scrollTop = 0;
  }
}
