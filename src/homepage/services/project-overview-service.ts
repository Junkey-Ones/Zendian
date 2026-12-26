import type { ProjectConsoleData, ProjectConsoleDeliverable } from "../types";
import type {
  OverviewResourceItem,
  OverviewSectionItem,
  ProjectCategoryKind,
  ProjectOverviewPanelModel,
} from "../components/ProjectOverviewPanel";
import type { ResolvedExternalFolder } from "./external-folder-service";

export interface OverviewRecentFile {
  name: string;
  path: string;
  mtime: number;
}

const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });

export function detectProjectCategoryKind(rawType?: string): ProjectCategoryKind {
  const t = (rawType || "").trim();
  if (t.includes("课")) return "course";
  if (t.includes("研")) return "research";
  if (t.includes("竞")) return "competition";
  if (t.includes("技")) return "skill";
  if (t.includes("生")) return "life";
  return "generic";
}

function deliverableStatusLabel(status?: ProjectConsoleDeliverable["status"]): string {
  if (status === "done") return "已完成";
  if (status === "in-progress") return "制作中";
  return "待制作";
}

export interface BuildProjectOverviewOptions {
  data: ProjectConsoleData;
  statusLabel: string;
  recentFiles: readonly OverviewRecentFile[];
  externalFolders: readonly ResolvedExternalFolder[];
  formatTime: (mtime: number) => string;
  onOpenFile: (path: string) => void;
  onOpenTasks: () => void;
  onOpenExternal: (folder: ResolvedExternalFolder) => void;
}

/**
 * 按五类项目专属语义构建 ProjectOverviewPanelModel（空模块自动收起，零数据时不造假进度）：
 * - 课程：章节自然数字序、作业关联任务、无考试日不倒数；
 * - 科研：实验记录/研究资料与外部断盘提示，不强填阶段；
 * - 竞赛：交付清单区分制作中/已导出/已提交，外部资源提示未入包；
 * - 技能：当前练习与最近文件，只留一个继续入口；
 * - 生活/通用：最近资料与清单日程。
 */
export function buildProjectOverviewModel(options: BuildProjectOverviewOptions): ProjectOverviewPanelModel {
  const { data, recentFiles, externalFolders, formatTime, onOpenFile, onOpenTasks, onOpenExternal } = options;
  const kind = detectProjectCategoryKind(data.type);
  const milestones = data.timeline?.milestones ?? [];
  const pendingTasks = data.tasks.filter((t) => !t.completed);
  const sortedByName = recentFiles.slice().sort((a, b) => naturalCompare(a.name, b.name));

  // 外部目录资源统一追加断盘/未入包说明
  const externalResources: OverviewResourceItem[] = externalFolders.map((ext) => ({
    title: ext.label,
    subtitle: ext.statusLabel,
    external: true,
    disconnected: ext.status === "disconnected",
    onOpen: () => onOpenExternal(ext),
  }));

  const stages = milestones.length > 0 && kind !== "skill"
    ? milestones.map((m) => ({
        label: m.name,
        state: m.completed ? ("done" as const) : m.progress > 0 ? ("current" as const) : ("todo" as const),
      }))
    : undefined;

  let continueItem: ProjectOverviewPanelModel["continueItem"];
  let resources: OverviewResourceItem[] = [];
  let listTitle = "当前待办";
  let items: OverviewSectionItem[] = [];

  if (kind === "course") {
    const chapterFile = sortedByName.find((f) => /第\s*\d+|chapter|ch\s*\d+/i.test(f.name)) ?? recentFiles[0];
    continueItem = chapterFile
      ? { label: "继续学习章节", title: chapterFile.name, meta: formatTime(chapterFile.mtime), onOpen: () => onOpenFile(chapterFile.path) }
      : undefined;
    resources = [
      ...sortedByName.slice(0, 6).map((f) => ({ title: f.name, subtitle: formatTime(f.mtime), onOpen: () => onOpenFile(f.path) })),
      ...externalResources,
    ];
    listTitle = "课程作业与复习";
    items = pendingTasks.slice(0, 6).map((t) => ({
      title: t.text,
      meta: t.due ? `截止 ${t.due}` : "未排期",
      statusLabel: t.priority === "P0" ? "紧急" : t.priority === "P1" ? "高" : undefined,
      onOpen: onOpenTasks,
    }));
  } else if (kind === "research") {
    const latest = recentFiles[0];
    continueItem = latest
      ? { label: "继续实验记录", title: latest.name, meta: formatTime(latest.mtime), onOpen: () => onOpenFile(latest.path) }
      : undefined;
    resources = [
      ...recentFiles.slice(0, 5).map((f) => ({ title: f.name, subtitle: formatTime(f.mtime), onOpen: () => onOpenFile(f.path) })),
      ...externalResources,
    ];
    listTitle = "研究推进事项";
    items = pendingTasks.slice(0, 6).map((t) => ({
      title: t.text,
      meta: t.due ? `目标 ${t.due}` : "未设截止",
      onOpen: onOpenTasks,
    }));
  } else if (kind === "competition") {
    const nearest = pendingTasks
      .filter((t) => t.due)
      .sort((a, b) => (a.due || "").localeCompare(b.due || ""))[0];
    continueItem = nearest
      ? { label: "最近截止", title: nearest.text, meta: `截止 ${nearest.due}`, onOpen: onOpenTasks }
      : recentFiles[0]
        ? { label: "最近资料", title: recentFiles[0].name, meta: formatTime(recentFiles[0].mtime), onOpen: () => onOpenFile(recentFiles[0].path) }
        : undefined;
    resources = [
      ...data.deliverables.slice(0, 6).map((d) => ({
        title: d.name,
        subtitle: deliverableStatusLabel(d.status),
        onOpen: () => onOpenFile(d.path),
      })),
      ...externalResources,
    ];
    listTitle = "竞赛交付与待办";
    items = [
      ...data.deliverables.slice(0, 4).map((d) => ({
        title: d.name,
        meta: d.path,
        statusLabel: deliverableStatusLabel(d.status),
        onOpen: () => onOpenFile(d.path),
      })),
      ...pendingTasks.slice(0, 4).map((t) => ({
        title: t.text,
        meta: t.due ? `截止 ${t.due}` : "未排期",
        onOpen: onOpenTasks,
      })),
    ];
  } else if (kind === "skill") {
    const latest = recentFiles[0];
    continueItem = latest
      ? { label: "继续当前练习", title: latest.name, meta: formatTime(latest.mtime), onOpen: () => onOpenFile(latest.path) }
      : undefined;
    resources = [
      ...recentFiles.slice(0, 6).map((f) => ({ title: f.name, subtitle: formatTime(f.mtime), onOpen: () => onOpenFile(f.path) })),
      ...externalResources,
    ];
    listTitle = "练习清单";
    items = pendingTasks.slice(0, 6).map((t) => ({ title: t.text, meta: t.due ? `目标 ${t.due}` : "自由练习", onOpen: onOpenTasks }));
  } else {
    const latest = recentFiles[0];
    continueItem = latest
      ? { label: "最近打开", title: latest.name, meta: formatTime(latest.mtime), onOpen: () => onOpenFile(latest.path) }
      : undefined;
    resources = [
      ...recentFiles.slice(0, 5).map((f) => ({ title: f.name, subtitle: formatTime(f.mtime), onOpen: () => onOpenFile(f.path) })),
      ...externalResources,
    ];
    listTitle = kind === "life" ? "清单与日程" : "当前待办";
    items = pendingTasks.slice(0, 6).map((t) => ({ title: t.text, meta: t.due ? `截止 ${t.due}` : "未排期", onOpen: onOpenTasks }));
  }

  return {
    kind,
    name: data.name,
    subtitle: data.description || undefined,
    statusLabel: options.statusLabel,
    stages,
    continueItem,
    resources: resources.length > 0 ? resources : undefined,
    listTitle: items.length > 0 ? listTitle : undefined,
    items: items.length > 0 ? items : undefined,
  };
}
