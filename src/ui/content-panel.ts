import { setIcon } from "obsidian";

/** Shared structure only. Navigation, draft lifetime and commits belong to the caller. */
export function createContentPanel(host: HTMLElement, options: {
  title: string;
  subtitle?: string;
  icon?: string;
  sidebar?: boolean;
  toolbar?: boolean;
  actions?: boolean;
}) {
  const panel = host.createEl("section", { cls: "zd-panel", attr: { "aria-label": options.title } });
  const header = panel.createEl("header", { cls: "zd-panel-head" });
  const icon = header.createSpan({ cls: "zd-panel-icon" });
  if (options.icon) setIcon(icon, options.icon);
  const heading = header.createDiv({ cls: "zd-panel-heading" });
  heading.createEl("h2", { text: options.title, attr: { title: options.title } });
  if (options.subtitle) heading.createDiv({ cls: "zd-panel-caption", text: options.subtitle, attr: { title: options.subtitle } });
  const toolbar = options.toolbar ? panel.createDiv({ cls: "zd-panel-tools" }) : null;
  const body = panel.createDiv({ cls: "zd-panel-scroll" });
  const side = options.sidebar ? body.createEl("aside", { cls: "zd-panel-side" }) : null;
  const main = body.createDiv({ cls: "zd-panel-main" });
  const actions = options.actions ? panel.createEl("footer", { cls: "zd-panel-actions" }) : null;
  return { panel, header, icon, heading, toolbar, side, main, actions };
}

export function panelSection(parent: HTMLElement, title: string, icon: string): HTMLElement {
  const section = parent.createEl("section", { cls: "zd-panel-section" });
  const heading = section.createEl("h3");
  setIcon(heading.createSpan(), icon);
  heading.createSpan({ text: title });
  return section;
}
