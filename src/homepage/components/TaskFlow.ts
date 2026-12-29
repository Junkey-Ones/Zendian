import { taskMarks, type FlowSummary, type TaskState } from "../../services/task-flow";

export function stateIcon(doc: Document, state: TaskState) {
  const icon = doc.createElement("input");
  icon.type = "checkbox";
  icon.className = "zd-flow-icon";
  icon.dataset.task = taskMarks[state][0];
  icon.checked = state !== "todo";
  icon.tabIndex = -1;
  icon.setAttribute("aria-hidden", "true");
  icon.inert = true;
  return icon;
}

export function stateMark(task?: FlowSummary) {
  if (!task || task.completed) return;
  if (task.blockedBy?.length) return "waiting";
  if (task.state && task.state !== "todo") return task.state;
  if (task.subtasks?.some(s => s.completed)) return "doing";
}

export function renderFlowControls(form: HTMLElement, options: {
  state: TaskState; completed: boolean; requires: string[]; successors: string[];
  load?: () => Promise<{id: string; label: string}[]>;
  change: (state: TaskState, requires: string[]) => void;
}) {
  const doc = form.ownerDocument;
  const wrap = doc.createElement("div");
  wrap.className = "zd-task-drawer__field";
  const label = doc.createElement("span");
  label.className = "zd-task-drawer__label";
  label.textContent = options.completed ? "已完成 · 重开后状态" : "任务状态";
  const states = doc.createElement("div");
  states.className = "zd-flow-states";
  wrap.append(label,states);
  let state = options.state;
  let ids = options.requires.slice();
  for (const key of Object.keys(taskMarks) as TaskState[]) {
    const button = doc.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed",String(key === state));
    button.append(stateIcon(doc,key),taskMarks[key][1]);
    button.onclick = () => {
      states.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed","false");
      button.setAttribute("aria-pressed","true");
      state = key;
      options.change(state,ids);
    };
    states.appendChild(button);
  }
  const heading = doc.createElement("span");
  heading.className = "zd-task-drawer__label";
  heading.textContent = "前置任务 · 全部完成后解锁";
  const pick = doc.createElement("select");
  pick.setAttribute("aria-label","添加前置任务");
  const links = doc.createElement("div");
  links.className = "zd-flow-links";
  wrap.append(heading,pick,links);
  form.appendChild(wrap);
  if (options.successors.length) {
    const next = doc.createElement("span");
    next.className = "zd-flow-meta";
    next.textContent = "后续任务 · " + options.successors.join("、");
    wrap.appendChild(next);
  }
  pick.disabled = true;
  const placeholder = doc.createElement("option");
  placeholder.value = "";
  placeholder.textContent = options.load ? "读取同项目任务…" : "请先选择项目";
  pick.appendChild(placeholder);
  if (!options.load) return;
  void options.load().then(tasks => {
    const redraw = () => {
      pick.replaceChildren(placeholder);
      links.replaceChildren();
      for (const id of ids) {
        const chip = doc.createElement("button");
        chip.type = "button";
        const text = tasks.find(t => t.id === id)?.label ?? "缺失任务";
        chip.textContent = text + " ×";
        chip.setAttribute("aria-label","移除前置关系 " + text);
        chip.onclick = () => {
          ids = ids.filter(value => value !== id);
          options.change(state,ids);
          redraw();
        };
        links.appendChild(chip);
      }
      for (const t of tasks) {
        if (ids.includes(t.id)) continue;
        const item = doc.createElement("option");
        item.value = t.id;
        item.textContent = t.label;
        pick.appendChild(item);
      }
      pick.disabled = pick.options.length < 2;
      placeholder.textContent = pick.disabled ? "暂无可选任务" : "＋ 选择前置任务";
      pick.value = "";
    };
    pick.onchange = () => {
      if (!pick.value || ids.includes(pick.value)) return;
      ids = [...ids,pick.value];
      options.change(state,ids);
      redraw();
    };
    redraw();
  }).catch(() => { placeholder.textContent = "读取失败，请重新打开"; });
}
