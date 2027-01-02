import type { App } from "obsidian";
import { ContentPanels } from "../ui/popout-form";
import { createContentPanel } from "../ui/content-panel";

// Commands and workbench share the same open instance for each operation.
const panels = new ContentPanels();
export function closeProjectTools(): void { panels.closeAll(); }

export abstract class ProjectTool {
  protected contentEl!: HTMLElement;
  protected actions!: HTMLElement;
  protected close!: () => void;
  constructor(protected app: App, protected onChanged: () => Promise<void>) {}
  protected size?: { width: number; height: number };
  protected abstract title: string;
  protected abstract caption: string;
  protected abstract icon: string;
  protected abstract onOpen(): void;
  protected onClose(): void {}
  protected back(): boolean { return false; }

  open(newWindow: boolean, trigger: HTMLElement = activeDocument.activeElement as HTMLElement || activeDocument.body): void {
    void panels.open(this.app, {
      key: this.icon, size: this.size, title: this.title, trigger, newWindow,
      render: (host, close) => {
        const { panel, main, actions } = createContentPanel(host, {
          title: this.title, subtitle: this.caption, icon: this.icon, actions: true,
        });
        panel.addClass("zd-project-tool");
        this.contentEl = main;
        this.actions = actions!;
        this.close = close;
        this.onOpen();
        return () => this.back();
      },
      onClose: () => this.onClose(),
    });
  }
}
