import { App, ItemView, Modal, Platform, Scope, type WorkspaceLeaf } from "obsidian";
import { capturePanelAnchor, placePanelWindow, type PanelAnchor } from "./panel-placement";

export const VIEW_TYPE_ZENDIAN_FORM_POPOUT = "zendian-form-popout";

// 已加载的表单可能已有输入。聚焦失败不能销毁它或另开一份。
export async function revealReadyPanel(app: App, leaf: WorkspaceLeaf): Promise<void> {
  try { await app.workspace.revealLeaf(leaf); }
  catch (error) { console.warn("[ZENdian] Could not reveal existing panel.", error); }
}

export interface PopoutFormApi {
  close: () => void;
  leaf: WorkspaceLeaf;
}

export interface PopoutFormOptions {
  title: string;
  icon?: string;
  size: {
    width: number;
    height: number;
  };
  position?: "bottom-right";
  anchor?: PanelAnchor;
  className?: string;
  render: (container: HTMLElement, api: PopoutFormApi) => void | (() => void) | Promise<void | (() => void)>;
}

interface PopoutFormSession extends PopoutFormOptions {
  id: string;
}

const sessions = new Map<string, PopoutFormSession>();
const leafSessions = new WeakMap<WorkspaceLeaf, string>();

export async function openPopoutForm(app: App, options: PopoutFormOptions): Promise<boolean> {
  const sourceWindow = activeWindow;
  const anchor = options.anchor ?? capturePanelAnchor(activeWindow);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let leaf: WorkspaceLeaf | null = null;
  try {
    sessions.set(id, { ...options, id });
    leaf = app.workspace.getLeaf("window");
    leafSessions.set(leaf, id);
    await leaf.setViewState({
      type: VIEW_TYPE_ZENDIAN_FORM_POPOUT,
      active: true,
      state: { sessionId: id },
    });
    if (leaf.view.getViewType() !== VIEW_TYPE_ZENDIAN_FORM_POPOUT) throw new Error("窗口未就绪");
    await revealReadyPanel(app, leaf);
    {
      const popoutWindow = leaf.view.containerEl.ownerDocument.defaultView;
      try { placePanelWindow(popoutWindow, options.size, anchor, options.position, sourceWindow); }
      catch (error) { console.warn("[ZENdian] Could not position popout window.", error); }
    }
    return true;
  } catch (error) {
    sessions.delete(id);
    if (leaf) {
      leafSessions.delete(leaf);
      try { await leaf.detach(); } catch (cleanupError) { console.warn("[ZENdian] Failed to close popout.", cleanupError); }
    }
    console.warn("[ZENdian] Failed to open popout form.", error);
    return false;
  }
}

export class PopoutFormView extends ItemView {
  private session: PopoutFormSession | null = null;
  private sessionId = "";
  private cleanup: (() => void) | null = null;

  getViewType(): string {
    return VIEW_TYPE_ZENDIAN_FORM_POPOUT;
  }

  getDisplayText(): string {
    return this.session?.title || "ZENdian";
  }

  getIcon(): string {
    return this.session?.icon || "panel-top-open";
  }

  async onOpen(): Promise<void> {
    const sessionId = leafSessions.get(this.leaf) || String(this.leaf.getViewState().state?.sessionId || "");
    this.sessionId = sessionId;
    this.session = sessions.get(sessionId) || null;
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();
    container.addClass("zendian-popout-form");
    if (this.session?.className) container.addClass(this.session.className);

    if (!this.session) {
      container.createEl("h2", { text: "面板已过期" });
      container.createDiv({ text: "请关闭此窗口后重新打开。" });
      return;
    }

    const cleanup = await this.session.render(container, {
      leaf: this.leaf,
      close: () => {
        void this.leaf.detach();
      },
    });
    if (typeof cleanup === "function") this.cleanup = cleanup;
  }

  async onClose(): Promise<void> {
    this.cleanup?.();
    this.cleanup = null;
    const sessionId = this.sessionId || String(this.leaf.getViewState().state?.sessionId || "");
    if (sessionId) sessions.delete(sessionId);
    leafSessions.delete(this.leaf);
    this.sessionId = "";
    const container = this.containerEl.children[1] as HTMLElement | undefined;
    container?.empty();
  }
}

interface ContentPanelOptions {
  size?: PopoutFormOptions["size"];
  onClose?: () => void;
  key: string;
  title: string;
  trigger: HTMLElement;
  newWindow: boolean;
  render: (host: HTMLElement, close: () => void) => (() => boolean) | void;
}

export function panelUsesWindow(enabled: boolean): boolean {
  return enabled && Platform.isDesktopApp && !Platform.isMobile;
}

/** One registry per source view. A child step consumes Back before the host closes. */
export class ContentPanels {
  private readonly entries = new Map<string, { close: () => void; focus: () => void }>();

  closeAll(): void {
    for (const entry of this.entries.values()) entry.close();
    this.entries.clear();
  }

  async open(app: App, options: ContentPanelOptions): Promise<void> {
    const { key, title, trigger } = options;
    const existing = this.entries.get(key);
    if (existing) return existing.focus();
    let disposed = false;
    let release = () => {};
    let back: (() => boolean) | void;
    const entry = {
      close: () => { disposed = true; },
      focus: () => {},
    };
    this.entries.set(key, entry);
    const mount = (host: HTMLElement, close: () => void) => {
      if (disposed) { close(); return; }
      entry.close = close;
      const win = host.ownerDocument.defaultView;
      const root = host.createDiv({ cls: "zd-content-panel" });
      root.setAttribute("role", "region");
      root.setAttribute("aria-label", title);
      back = options.render(root, close);
      const escape = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        if (!back?.()) close();
      };
      const onKey = (event: KeyboardEvent) => {
        if (root.contains(event.target as Node)) escape(event);
      };
      win?.addEventListener("keydown", onKey, true);
      entry.focus = () => {
        win?.focus();
        const first = Array.from(root.querySelectorAll<HTMLElement>("input, button")).find(el => el.getClientRects().length);
        first?.focus({ preventScroll: true });
      };
      release = () => {
        win?.removeEventListener("keydown", onKey, true);
        if (this.entries.get(key) !== entry) return;
        this.entries.delete(key);
        options.onClose?.();
        if (trigger.isConnected) trigger.focus({ preventScroll: true });
      };
    };
    if (panelUsesWindow(options.newWindow)) {
      const opened = await openPopoutForm(app, {
        title, icon: "folder", size: options.size ?? { width: 760, height: 560 },
        anchor: capturePanelAnchor(trigger.ownerDocument.defaultView),
        className: "zendian-homepage",
        render: (host, api) => {
          mount(host, api.close);
          return () => release();
        },
      });
      if (opened || disposed || !this.entries.has(key)) return;
    }
    class ContentModal extends Modal {
      onOpen(): void {
        this.modalEl.addClass("zd-content-modal");
        if (options.size) this.modalEl.setCssProps({
          "--zd-content-width": `${options.size.width}px`,
          "--zd-content-height": `${options.size.height}px`,
        });
        this.modalEl.setAttribute("aria-label", title);
        this.contentEl.addClasses(["zendian-popout-form", "zendian-homepage"]);
        mount(this.contentEl, () => this.close());
      }
      onHistoryBack(): void {
        if (!back?.()) this.close();
      }
      onClose(): void {
        release();
        this.contentEl.empty();
      }
    }
    const modal = new ContentModal(app);
    // Obsidian handles Escape before DOM listeners. Give the child step
    // precedence over the built-in Modal close binding.
    modal.scope = new Scope(modal.scope);
    modal.scope.register([], "Escape", event => {
      if (event.isComposing) return false;
      event.preventDefault();
      event.stopPropagation();
      modal.onHistoryBack();
      return false;
    });
    try { modal.open(); }
    catch (error) {
      this.entries.delete(key);
      modal.close();
      throw error;
    }
  }
}
