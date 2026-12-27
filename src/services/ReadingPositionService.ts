import { App, Component, MarkdownView, Notice, TFile } from "obsidian";

interface Position {
  path: string;
  created: number;
  line: number;
  heading?: string;
  headingOffset?: number;
}

const key = "zendian:last-reading-v1";

export class ReadingPositionService {
  private last: Position | null = null;

  constructor(private app: App) {}

  attach(owner: Component): void {
    const saved = this.app.loadLocalStorage(key);
    if (
      saved &&
      typeof saved.path === "string" &&
      Number.isFinite(saved.created) &&
      Number.isInteger(saved.line) &&
      saved.line >= 0
    ) {
      this.last = {
        path: saved.path,
        created: saved.created,
        line: saved.line,
        heading: typeof saved.heading === "string" && saved.heading.trim() ? saved.heading : undefined,
        headingOffset: typeof saved.headingOffset === "number" && saved.headingOffset >= 0 ? saved.headingOffset : undefined,
      };
    }
    owner.registerInterval(window.setInterval(() => this.capture(), 1500));
    owner.registerEvent(this.app.workspace.on("active-leaf-change", () => this.capture()));
    owner.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      const p = this.last;
      if (p && (p.path === oldPath || p.path.startsWith(oldPath + "/"))) {
        this.save({ ...p, path: file.path + p.path.slice(oldPath.length) });
      }
    }));
    owner.registerEvent(this.app.vault.on("delete", (file) => {
      if (this.last?.path === file.path || this.last?.path.startsWith(file.path + "/")) this.save(null);
    }));
  }

  private save(p: Position | null): void {
    this.last = p;
    this.app.saveLocalStorage(key, p);
  }

  private capture(): void {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const file = view?.file;
    if (!view || !file || file.extension !== "md") return;
    // 仅记录处于前台活跃视图中的文档，避免后台索引或批量写入污染阅读位置
    const line = Math.floor(view.currentMode.getScroll());
    if (!Number.isFinite(line) || line < 0) return;
    const headings = this.app.metadataCache.getFileCache(file)?.headings ?? [];
    const activeHeading = headings.filter((h) => h.position.start.line <= line).pop();
    const heading = activeHeading?.heading;
    const headingOffset = activeHeading ? line - activeHeading.position.start.line : undefined;
    if (
      this.last?.path !== file.path ||
      this.last.created !== file.stat.ctime ||
      this.last.line !== line ||
      this.last.heading !== heading
    ) {
      this.save({
        path: file.path,
        created: file.stat.ctime,
        line,
        ...(heading ? { heading, headingOffset } : {}),
      });
    }
  }

  private resolve(p: Position) {
    const file = this.app.vault.getAbstractFileByPath(p.path);
    return file instanceof TFile && file.stat.ctime === p.created ? file : null;
  }

  current() {
    const p = this.last;
    const file = p && this.resolve(p);
    if (!file || !p) return null;
    const headings = this.app.metadataCache.getFileCache(file)?.headings ?? [];
    const matchedHeading = p.heading
      ? headings.find((h) => h.heading === p.heading)
      : undefined;
    const heading = matchedHeading?.heading ?? headings.filter((h) => h.position.start.line <= p.line).pop()?.heading;

    const open = async (split: boolean) => {
      if (this.resolve(p) !== file) return void new Notice("笔记已变动，请刷新主页");
      try {
        const leaf = split ? this.app.workspace.getLeaf("split", "vertical") : this.app.workspace.getLeaf("tab");
        await leaf.openFile(file);
        if (leaf.view instanceof MarkdownView && leaf.view.file === file) {
          if (matchedHeading) {
            const offset = typeof p.headingOffset === "number" && p.headingOffset >= 0 ? p.headingOffset : 0;
            leaf.view.currentMode.applyScroll(matchedHeading.position.start.line + offset);
          } else {
            leaf.view.currentMode.applyScroll(p.line);
            if (p.heading) {
              new Notice(`原小节「${p.heading}」已变化，已定位到原文相近位置`);
            }
          }
        }
      } catch {
        new Notice("无法打开上次阅读的笔记");
      }
    };
    return {
      title: file.basename,
      path: file.path,
      heading,
      onResume: () => void open(false),
      onSplit: () => void open(true),
    };
  }

  /** 返回属于指定项目目录内的最近真实阅读位置（只读，不产生写入） */
  currentForProject(projectPath: string): { path: string; title: string; heading?: string } | null {
    const p = this.last;
    const prefix = projectPath.endsWith("/") ? projectPath : `${projectPath}/`;
    if (!p || !p.path.startsWith(prefix)) return null;
    const file = this.resolve(p);
    if (!file) return null;
    const headings = this.app.metadataCache.getFileCache(file)?.headings ?? [];
    const matchedHeading = p.heading
      ? headings.find((h) => h.heading === p.heading)
      : undefined;
    const heading = matchedHeading?.heading ?? headings.filter((h) => h.position.start.line <= p.line).pop()?.heading;
    return {
      path: file.path,
      title: file.basename,
      heading,
    };
  }
}
