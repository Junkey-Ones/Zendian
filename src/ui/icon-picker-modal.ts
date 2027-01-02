import { App, getIcon, Notice } from "obsidian";
import { ContentPanels } from "./popout-form";
import { createContentPanel } from "./content-panel";
import { getPluginDataPath } from "../utils/plugin-paths";
import { normalizeSvgIconColors, parseSafeSvg } from "../utils/safe-svg";

/** Obsidian 内置 Lucide 图标子集（常用文件/文件夹相关） */
const LUCIDE_ICON_IDS = [
  "file", "file-text", "file-code", "file-plus", "file-minus", "file-search",
  "file-check", "file-x", "file-clock", "file-heart", "file-key", "file-lock",
  "file-output", "file-input", "file-spreadsheet", "file-badge", "file-axis-3d",
  "file-box", "file-chart", "file-cog", "file-diff", "file-digit", "file-down",
  "file-edit", "file-warning",
  "folder", "folder-open", "folder-plus", "folder-minus", "folder-check",
  "folder-clock", "folder-closed", "folder-cog", "folder-heart", "folder-key",
  "folder-lock", "folder-search", "folder-tree", "folder-up",
  "image", "film", "music", "headphones", "video", "camera",
  "pen-tool", "palette", "brush", "eraser",
  "globe", "link", "mail", "message-square",
  "table", "layout-dashboard", "presentation",
  "archive", "package", "database", "server", "hard-drive", "disc",
  "braces", "brackets", "code", "terminal", "bug",
  "calendar", "clock", "bookmark", "tag", "hash",
  "settings", "sliders", "toggle-left", "power",
  "heart", "star", "flag", "zap", "sun", "moon",
  "lock", "shield", "key", "eye", "eye-off",
  "check", "x", "plus", "minus", "arrow-right", "arrow-left",
  "chevron-right", "chevron-left", "chevron-down", "chevron-up",
  "search", "filter", "sort-asc", "refresh-cw",
  "copy", "scissors", "clipboard", "trash", "save",
  "upload", "download", "share", "external-link",
  "home", "map", "compass", "navigation",
  "users", "user", "user-plus", "user-minus",
  "bell", "inbox", "send",
  "git-branch", "git-commit", "git-merge", "git-pull-request",
  "microscope", "beaker", "test-tubes",
];

interface PickerOptions {
  trigger: HTMLElement;
  subtitle: string;
  newWindow: boolean;
  libraries: () => readonly string[];
  current?: string;
  reset?: string;
  choose: (id: string | null) => void | Promise<void>;
}

const safePart = (part: string) => !!part && part !== "." && !part.includes("..") && !/[\\/:\0]/.test(part);

/** 每个设置页或文件树模块持有自己的会话，选择时只调用打开它的控件。 */
export class IconPicker {
  private readonly panels = new ContentPanels();
  private owner?: HTMLElement;
  private subtitle?: string;
  private dispose?: () => void;

  close(): void {
    this.dispose?.();
    this.panels.closeAll();
    this.owner = undefined;
  }

  open(app: App, opts: PickerOptions): void {
    const same = this.owner === opts.trigger && this.subtitle === opts.subtitle;
    if (!same) this.close();
    this.owner = opts.trigger;
    this.subtitle = opts.subtitle;
    const title = "选择图标";
    let disposed = false;
    let observer: IntersectionObserver | undefined;
    const dispose = () => {
      disposed = true;
      observer?.disconnect();
      if (this.dispose === dispose) {
        this.owner = undefined;
        this.dispose = undefined;
      }
    };
    if (!same) this.dispose = dispose;
    void this.panels.open(app, {
      key: "icon-picker", title, trigger: opts.trigger, newWindow: opts.newWindow,
      size: { width: 492, height: 476 },
      onClose: dispose,
      render: (root, close) => {
        const { panel, main, actions, toolbar } = createContentPanel(root, {
          title, subtitle: opts.subtitle, icon: "shapes", toolbar: true, actions: true,
        });
        panel.addClass("zd-icon-picker");
        const input = toolbar!.createEl("input", { attr: { type: "search", placeholder: "搜索图标名称", "aria-label": "搜索图标名称" } });
        const select = toolbar!.createEl("select", { attr: { "aria-label": "图标库" } });
        const libs = new Set(["Lucide", ...opts.libraries().filter(safePart)]);
        for (const lib of libs) select.createEl("option", { value: lib, text: lib });
        const preferred = opts.current?.split("/")[0];
        select.value = preferred && libs.has(preferred) ? preferred : "Lucide";
        const grid = main.createDiv({ cls: "zd-icon-grid", attr: { role: "group", "aria-label": "图标" } });
        const status = actions!.createSpan({ attr: { role: "status" } });
        const cancel = actions!.createEl("button", { text: "取消" });
        cancel.onclick = close;
        const reset = opts.reset ? actions!.createEl("button", { text: opts.reset }) : null;
        let saving = false;
        let generation = 0;
        const choose = async (id: string | null) => {
          if (disposed || saving || !panel.isConnected || this.owner !== opts.trigger) return;
          saving = true;
          panel.inert = true;
          try {
            if (id?.includes("/") && !opts.libraries().includes(id.split("/")[0])) throw new Error("图标库已卸载，请重新选择");
            await opts.choose(id);
            close();
          } catch (e) {
            saving = panel.inert = false;
            new Notice(e instanceof Error ? e.message : String(e));
            input.focus();
          }
        };
        if (reset) reset.onclick = () => void choose(null);
        const base = getPluginDataPath(app, "icons");
        const currentLucide = opts.current?.startsWith("lucide-") ? opts.current.slice(7) : "";
        const lucide = currentLucide ? [currentLucide, ...LUCIDE_ICON_IDS.filter(n => n !== currentLucide)] : LUCIDE_ICON_IDS;
        const lists = new Map<string, readonly string[]>([["Lucide", lucide]]);
        const cache = new Map<string, SVGElement>();
        const draw = async () => {
          const token = ++generation;
          const live = () => !disposed && generation === token && this.owner === opts.trigger;
          observer?.disconnect();
          grid.empty();
          main.parentElement?.scrollTo(0, 0);
          const lib = select.value;
          if (!libs.has(lib)) return;
          const dir = base + "/" + lib;
          let names = lists.get(lib);
          if (!names) {
            status.setText("加载中…");
            try {
              const listing = await app.vault.adapter.list(dir);
              if (!live()) return;
              names = listing.files.filter(path => path.startsWith(dir + "/") && path.endsWith(".svg"))
                .map(path => path.slice(dir.length + 1, -4)).filter(safePart);
              const selected = opts.current?.slice(lib.length + 1);
              if (selected && lib === preferred && names.includes(selected)) names = [selected, ...names.filter(n => n !== selected)];
              lists.set(lib, names);
            } catch {
              if (live()) status.setText("图标库读取失败");
              return;
            }
          }
          const query = input.value.trim().toLowerCase();
          const loadSvg = async (button: HTMLButtonElement) => {
            const name = button.value;
            const id = lib + "/" + name;
            try {
              let svg = cache.get(id);
              if (!svg) {
                const raw = await app.vault.adapter.read(dir + "/" + name + ".svg");
                if (!live()) return;
                const parsed = parseSafeSvg(raw);
                if (!parsed) throw new Error("SVG 无效");
                parsed.removeAttribute("width");
                parsed.removeAttribute("height");
                svg = normalizeSvgIconColors(parsed);
                cache.set(id, svg);
              }
              if (live()) {
                button.prepend(svg.cloneNode(true));
                button.disabled = false;
              }
            } catch {
              if (live()) button.title = name + " · 图标不可用";
            }
          };
          if (lib !== "Lucide") {
            observer = new IntersectionObserver((entries, io) => {
              for (const entry of entries) {
                if (!live() || !entry.isIntersecting) continue;
                io.unobserve(entry.target);
                void loadSvg(entry.target as HTMLButtonElement);
              }
            }, { root: main.parentElement, rootMargin: "100px" });
          }
          for (const name of names) {
            if (query && !name.toLowerCase().includes(query)) continue;
            const id = lib === "Lucide" ? "lucide-" + name : lib + "/" + name;
            const svg = lib === "Lucide" ? getIcon(name) : null;
            if (lib === "Lucide" && !svg) continue;
            const button = grid.createEl("button", { cls: "zd-icon-option", attr: {
              type: "button", value: name, title: name, "aria-label": name, "aria-pressed": String(opts.current === id),
            } });
            if (svg) button.appendChild(svg);
            else { button.disabled = true; observer?.observe(button); }
            button.createSpan({ text: name });
            button.onclick = () => { if (live()) void choose(id); };
          }
          const count = grid.childElementCount;
          status.setText(count + " 个图标");
          if (!count) grid.createDiv({ cls: "zd-icon-empty", text: query ? "未找到匹配的图标" : "此图标库暂无图标" });
        };
        select.onchange = input.oninput = () => void draw();
        void draw();
        input.focus();
        window.setTimeout(() => {
          const doc = input.ownerDocument;
          if (!disposed && input.isConnected && doc.activeElement === doc.body) input.focus();
        }, 160);
      },
    });
  }
}
