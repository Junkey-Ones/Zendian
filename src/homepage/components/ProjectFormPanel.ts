/**
 * ProjectFormPanel — 山隐新建项目 / 项目属性编辑面板（纯展示控件）
 *
 * 新建模式预览真实将创建的目录结构；编辑模式保持物理路径只读并明确说明不移动文件夹。
 * 仅负责将传入的只读模型渲染到目标容器，不包含业务逻辑，不读写 Vault。
 */

import { createSelectMenu } from "./SelectMenu";

export interface ProjectFormDraft {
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
  conflictNotice?: string;
  validationError?: string;
  saving?: boolean;
  onChange: (patch: Partial<ProjectFormDraft>) => void;
  onCancel: () => void;
  onSubmit: () => void;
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

  const root = doc.createElement("aside");
  root.className = "zd-proj-form";
  root.setAttribute("aria-label", heading);

  const header = doc.createElement("header");
  header.className = "zd-proj-form__header";

  const title = doc.createElement("h3");
  title.className = "zd-proj-form__title";
  title.textContent = heading;

  const closeBtn = doc.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "zd-proj-form__close-btn";
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", "关闭");
  closeBtn.addEventListener("click", () => model.onCancel());

  header.appendChild(title);
  header.appendChild(closeBtn);
  root.appendChild(header);

  if (model.conflictNotice) {
    const warn = doc.createElement("div");
    warn.className = "zd-proj-form__alert zd-proj-form__alert--warn";
    warn.setAttribute("role", "alert");
    warn.textContent = model.conflictNotice;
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

  // 编辑模式：只读物理路径
  if (model.mode === "edit" && model.readonlyPath) {
    const pathBox = doc.createElement("div");
    pathBox.className = "zd-proj-form__readonly-path";
    pathBox.textContent = model.readonlyPath;
    body.appendChild(pathBox);

    const pathTip = doc.createElement("p");
    pathTip.className = "zd-proj-form__hint";
    pathTip.textContent = "修改显示名称或分类不会移动文件夹。";
    body.appendChild(pathTip);
  }

  // 项目名称
  const nameField = doc.createElement("label");
  nameField.className = "zd-proj-form__field";
  const nameLbl = doc.createElement("span");
  nameLbl.className = "zd-proj-form__label";
  nameLbl.textContent = model.mode === "create" ? "项目名称" : "显示名称";
  const nameInput = doc.createElement("input");
  nameInput.type = "text";
  nameInput.className = "zd-proj-form__input";
  nameInput.value = model.draft.name;
  nameInput.placeholder = "输入项目名称";
  nameInput.addEventListener("input", () => model.onChange({ name: nameInput.value }));
  nameField.appendChild(nameLbl);
  nameField.appendChild(nameInput);
  body.appendChild(nameField);

  // 分类
  const catField = doc.createElement("div");
  catField.className = "zd-proj-form__field";
  const catLbl = doc.createElement("span");
  catLbl.className = "zd-proj-form__label";
  catLbl.textContent = model.mode === "create" ? "项目类型" : "分类";
  const catSelect = createSelectMenu(doc, {
    value: model.draft.category,
    ariaLabel: catLbl.textContent,
    options: model.categories.map((c) => ({ value: c, label: c })),
    onChange: (value) => model.onChange({ category: value }),
  });
  catField.appendChild(catLbl);
  catField.appendChild(catSelect);
  body.appendChild(catField);

  // 新建模式：将创建目录预览
  if (model.mode === "create" && model.previewTree && model.previewTree.length > 0) {
    const preview = doc.createElement("div");
    preview.className = "zd-proj-form__preview";

    const pTitle = doc.createElement("div");
    pTitle.className = "zd-proj-form__preview-title";
    pTitle.textContent = "将创建";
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
      const li = doc.createElement("li");
      li.className = "zd-proj-form__preview-item";
      li.dataset.depth = String(node.depth);
      const branch = doc.createElement("span");
      branch.className = "zd-proj-form__preview-branch";
      branch.setAttribute("aria-hidden", "true");
      branch.textContent = prefix;
      const name = doc.createElement("span");
      name.className = "zd-proj-form__preview-name";
      name.textContent = node.text;
      li.appendChild(branch);
      li.appendChild(name);
      list.appendChild(li);
    });
    preview.appendChild(list);
    body.appendChild(preview);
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
  body.appendChild(sumField);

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
  body.appendChild(notesField);

  root.appendChild(body);

  const footer = doc.createElement("footer");
  footer.className = "zd-proj-form__footer";

  const cancelBtn = doc.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "zd-proj-form__secondary-btn";
  cancelBtn.textContent = "取消";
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
  footer.appendChild(submitBtn);
  root.appendChild(footer);

  container.replaceChildren(root);
}
