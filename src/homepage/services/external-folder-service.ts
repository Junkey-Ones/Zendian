import { App, Platform } from "obsidian";

export interface ExternalFolderBinding {
  id: string;
  label: string;
  /** 仅保存在本机 localStorage，绝不写入 .home 或迁移包 */
  localPath: string;
  note?: string;
}

export type ExternalFolderStatus = "connected" | "disconnected" | "unverified";

export interface ResolvedExternalFolder extends ExternalFolderBinding {
  status: ExternalFolderStatus;
  statusLabel: string;
}

const STORAGE_KEY = "zendian:external-folders-v1";

type BindingMap = Record<string, ExternalFolderBinding[]>;

function loadAllBindings(app: App): BindingMap | null {
  try {
    const raw = app.loadLocalStorage?.(STORAGE_KEY);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      return raw as BindingMap;
    }
  } catch {
    return null;
  }
  return {};
}

function saveAllBindings(app: App, map: BindingMap): boolean {
  try {
    if (!app.saveLocalStorage) return false;
    app.saveLocalStorage(STORAGE_KEY, map);
    return true;
  } catch {
    return false;
  }
}

function checkLocalPathExists(localPath: string): ExternalFolderStatus {
  if (!Platform?.isDesktopApp) return "unverified";
  const g = globalThis as unknown as { require?: (id: string) => unknown; window?: { require?: (id: string) => unknown } };
  const req = g.window?.require ?? g.require;
  if (!req) return "unverified";
  try {
    const fs = req("fs") as { existsSync?: (p: string) => boolean };
    if (typeof fs?.existsSync !== "function") return "unverified";
    return fs.existsSync(localPath) ? "connected" : "disconnected";
  } catch {
    return "unverified";
  }
}

function bindingKey(projectId: string | null | undefined, projectPath: string): string {
  return projectId && projectId.trim() ? `id:${projectId}` : `path:${projectPath}`;
}

/**
 * 外部文件夹按设备绑定服务：
 * - 严格按本机设备保存（localStorage），迁移包与 `.home` 不携带电脑绝对路径；
 * - 桌面端实时探测目录挂载状态（connected / disconnected / unverified）；
 * - 外部目录绝不标记为已备份。
 */
export class ExternalFolderService {
  private readonly existsOverride?: (localPath: string) => boolean;

  constructor(private app: App, options?: { existsSync?: (localPath: string) => boolean }) {
    this.existsOverride = options?.existsSync;
  }

  private forUpdate(projectId: string | null | undefined, projectPath: string): BindingMap | null {
    const stored = loadAllBindings(this.app);
    if (!stored) return null;
    const map = { ...stored };
    const key = bindingKey(projectId, projectPath);
    const legacy = bindingKey(null, projectPath);
    if (key !== legacy && !map[key] && Array.isArray(map[legacy])) {
      map[key] = map[legacy];
      delete map[legacy];
    }
    return map;
  }

  getBindings(projectId: string | null | undefined, projectPath: string): ResolvedExternalFolder[] {
    const map = loadAllBindings(this.app) ?? {};
    const key = bindingKey(projectId, projectPath);
    const raw = map[key] ?? (projectId ? map[`path:${projectPath}`] : undefined) ?? [];
    return raw.map((item) => {
      const status: ExternalFolderStatus = this.existsOverride
        ? this.existsOverride(item.localPath)
          ? "connected"
          : "disconnected"
        : checkLocalPathExists(item.localPath);
      const statusLabel = status === "connected"
        ? "已连接（未入项目包备份）"
        : status === "disconnected"
          ? "已断开 · 请检查磁盘或重新定位"
          : "此设备未验证";
      return { ...item, status, statusLabel };
    });
  }

  addBinding(
    projectId: string | null | undefined,
    projectPath: string,
    input: { label: string; localPath: string; note?: string },
  ): { ok: boolean; message: string; binding?: ExternalFolderBinding } {
    const label = input.label.trim();
    const localPath = input.localPath.trim();
    if (!label || !localPath) {
      return { ok: false, message: "请填写显示名称与本机目录路径" };
    }
    const map = this.forUpdate(projectId, projectPath);
    if (!map) return { ok: false, message: "无法读取本机绑定，请重试" };
    const key = bindingKey(projectId, projectPath);
    const list = Array.isArray(map[key]) ? [...map[key]] : [];
    if (list.some(item => item.localPath === localPath)) {
      return { ok: false, message: "此目录已绑定到当前项目" };
    }
    const binding: ExternalFolderBinding = {
      id: `ext-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      localPath,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    };
    list.push(binding);
    map[key] = list;
    if (!saveAllBindings(this.app, map)) return { ok: false, message: "无法保存本机绑定，请重试" };
    return { ok: true, message: "已在本机绑定外部目录（不写入 .home，不随迁移包传输）", binding };
  }

  removeBinding(projectId: string | null | undefined, projectPath: string, id: string): boolean {
    const map = this.forUpdate(projectId, projectPath);
    if (!map) return false;
    const key = bindingKey(projectId, projectPath);
    const list = map[key];
    if (!Array.isArray(list)) return false;
    const next = list.filter((item) => item.id !== id);
    if (next.length === list.length) return false;
    if (next.length === 0) delete map[key];
    else map[key] = next;
    return saveAllBindings(this.app, map);
  }

  openBinding(localPath: string): boolean {
    if (!Platform?.isDesktopApp) return false;
    const g = globalThis as unknown as { require?: (id: string) => unknown; window?: { require?: (id: string) => unknown } };
    const req = g.window?.require ?? g.require;
    if (!req) return false;
    try {
      const electron = req("electron") as { shell?: { openPath?: (p: string) => Promise<string> } };
      if (typeof electron?.shell?.openPath === "function") {
        void electron.shell.openPath(localPath);
        return true;
      }
    } catch {
      // ignore shell open errors
    }
    return false;
  }
}
