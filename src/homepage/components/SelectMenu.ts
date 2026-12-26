/**
 * SelectMenu — 山隐 5.0 轻量自定义下拉选择器（纯标准 DOM）
 *
 * 规避各平台原生 <select> 在自定义箭头下仍渲染系统三角的双箭头问题。
 * 支持点击展开、视口自适应向上翻转、点击外部或按 Escape 收起、方向键上下切换与 Enter 确认。
 */

export interface SelectMenuOption {
  value: string;
  label: string;
}

export interface SelectMenuProps {
  value: string;
  placeholder?: string;
  ariaLabel?: string;
  options: readonly SelectMenuOption[];
  onChange: (value: string) => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createChevron(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M6 9l6 6 6-6");
  svg.appendChild(path);
  return svg;
}

export function createSelectMenu(doc: Document, props: SelectMenuProps): HTMLElement {
  const win = doc.defaultView ?? window;
  const wrap = doc.createElement("div");
  wrap.className = "zd-select-menu";

  const selected = props.options.find((o) => o.value === props.value);
  const trigger = doc.createElement("button");
  trigger.type = "button";
  trigger.className = "zd-select-menu__trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  if (props.ariaLabel) trigger.setAttribute("aria-label", props.ariaLabel);

  const labelSpan = doc.createElement("span");
  labelSpan.className = selected
    ? "zd-select-menu__value"
    : "zd-select-menu__value zd-select-menu__value--placeholder";
  labelSpan.textContent = selected ? selected.label : (props.placeholder ?? "请选择");

  const chevron = doc.createElement("span");
  chevron.className = "zd-select-menu__chevron";
  chevron.setAttribute("aria-hidden", "true");
  chevron.appendChild(createChevron(doc));

  trigger.append(labelSpan, chevron);

  const list = doc.createElement("ul");
  list.className = "zd-select-menu__list";
  list.setAttribute("role", "listbox");
  list.hidden = true;

  const updatePlacement = () => {
    const vv = win.visualViewport;
    const vpTop = vv ? vv.offsetTop : 0;
    const vpHeight = vv ? vv.height : win.innerHeight;
    const margin = 12;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = vpTop + vpHeight - margin - rect.bottom - 4;
    const spaceAbove = rect.top - 4 - (vpTop + margin);
    const desired = Math.min(240, Math.max(80, props.options.length * 36 + 8));
    const openTop = spaceBelow < desired && spaceAbove > spaceBelow;
    wrap.dataset.placement = openTop ? "top" : "bottom";
    const maxH = Math.max(120, Math.round(openTop ? spaceAbove : spaceBelow));
    wrap.style.setProperty("--zd-sm-max-h", `${maxH}px`);
  };

  const close = () => {
    list.hidden = true;
    wrap.dataset.open = "false";
    delete wrap.dataset.placement;
    trigger.setAttribute("aria-expanded", "false");
    doc.removeEventListener("pointerdown", handleOutside, true);
    win.removeEventListener("resize", handleViewportChange);
    win.removeEventListener("scroll", handleViewportChange, true);
    win.visualViewport?.removeEventListener("resize", handleViewportChange);
  };

  const handleOutside = (event: Event) => {
    if (!wrap.isConnected || !wrap.contains(event.target as Node)) close();
  };

  const handleViewportChange = (event: Event) => {
    if (!wrap.isConnected) {
      close();
      return;
    }
    if (event.type === "scroll" && event.target instanceof Node && list.contains(event.target)) {
      return;
    }
    updatePlacement();
  };

  const open = (focusOption = false) => {
    if (!wrap.isConnected) return;
    updatePlacement();
    list.hidden = false;
    wrap.dataset.open = "true";
    trigger.setAttribute("aria-expanded", "true");
    doc.addEventListener("pointerdown", handleOutside, true);
    win.addEventListener("resize", handleViewportChange);
    win.addEventListener("scroll", handleViewportChange, true);
    win.visualViewport?.addEventListener("resize", handleViewportChange);
    if (focusOption && optionEls.length > 0) {
      const idx = Math.max(0, props.options.findIndex((o) => o.value === props.value));
      optionEls[idx]?.focus();
    }
  };

  const optionEls: HTMLLIElement[] = [];
  for (const opt of props.options) {
    const item = doc.createElement("li");
    item.className = "zd-select-menu__option";
    item.tabIndex = -1;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", opt.value === props.value ? "true" : "false");
    if (opt.value === props.value) item.dataset.selected = "true";
    item.textContent = opt.label;
    item.addEventListener("click", () => {
      close();
      if (opt.value !== props.value) {
        props.onChange(opt.value);
      }
    });
    item.addEventListener("keydown", (event) => {
      const idx = optionEls.indexOf(item);
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        trigger.focus();
      } else if (event.key === "ArrowDown" && idx < optionEls.length - 1) {
        event.preventDefault();
        optionEls[idx + 1].focus();
      } else if (event.key === "ArrowUp" && idx > 0) {
        event.preventDefault();
        optionEls[idx - 1].focus();
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        item.click();
        trigger.focus();
      }
    });
    optionEls.push(item);
    list.appendChild(item);
  }

  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    if (list.hidden) open(false);
    else close();
  });

  trigger.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !list.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && list.hidden) {
      event.preventDefault();
      open(true);
    }
  });

  wrap.append(trigger, list);
  return wrap;
}
