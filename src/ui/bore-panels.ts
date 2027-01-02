import type { App } from "obsidian";
import { createContentPanel } from "./content-panel";
import { ContentPanels } from "./popout-form";

interface BoreEditor {
  kind: "schedule" | "profile" | "skill" | "sync" | "environment" | "image";
  compact?: boolean;
  key: string;
  title: string;
  trigger: HTMLElement;
  mount(main: HTMLElement, actions: HTMLElement, close: () => void, setTitle: (title: string) => void): () => boolean;
  dispose(): void;
}

/** Bore owns the editor and its permissions. The workspace owns presentation and lifetime. */
export function borePanels(app: App, css: string, useWindow: () => boolean) {
  const panels = new ContentPanels();
  return {
    dispose: () => panels.closeAll(),
    open: (editor: BoreEditor) => {
      const { key, title, trigger } = editor;
      const layout = {
        schedule: { width: 520, height: 536, icon: "calendar-clock", cls: "zendian-bore-letter" },
        profile: { width: 510, height: 590, icon: "layout-grid", cls: "zd-profile-editor" },
        skill: { width: 540, height: 574, icon: "file-text", cls: "zd-skill-editor" },
        image: { width: 760, height: 560, icon: "image", cls: "zd-image-viewer" },
        environment: { width: 470, height: 504, icon: "braces", cls: "zd-env-editor" },
        sync: { width: 540, height: editor.compact ? 362 : 638, icon: "folder-sync", cls: "zd-skill-sync" },
      }[editor.kind];
      const doc = trigger.ownerDocument;
      const list = trigger.closest(".zendian-bore-scheduled-list")?.parentElement;
      const focusKey = trigger.dataset.focusKey;
      return panels.open(app, {
        key, title, trigger, newWindow: useWindow(), size: { width: layout.width, height: layout.height },
        render(root, close) {
          if (root.ownerDocument !== document) root.createEl("style", { text: css });
          const { panel, main, actions, heading } = createContentPanel(root, { title, icon: layout.icon, actions: true });
          panel.addClass(layout.cls);
          return editor.mount(main, actions!, close, label => {
            const h = heading.querySelector("h2");
            if (h) h.textContent = h.title = label;
            panel.setAttribute("aria-label", label);
          });
        },
        onClose() {
          editor.dispose();
          doc.defaultView?.setTimeout(() => {
            if (doc.activeElement !== doc.body || doc.querySelector(".zd-content-modal")) return;
            if (editor.kind !== "schedule") {
              if (trigger.isConnected) trigger.focus({ preventScroll: true });
              return;
            }
            if (!list?.isConnected || doc.querySelector(".modal")) return;
            const buttons = Array.from(list.querySelectorAll<HTMLElement>("[data-focus-key]"));
            (buttons.find(b => b.dataset.focusKey === focusKey) ??
              buttons.find(b => b.dataset.focusKey === "add"))?.focus({ preventScroll: true });
          }, 120);
        },
      });
    },
  };
}
