/**
 * ProjectFilterUtils — 项目筛选和排序工具函数
 */

import type { HomepageProject } from "../types";
import type { ProjectFilter } from "../components/ProjectFilterBar";

/**
 * 根据筛选条件过滤项目列表
 */
export function filterProjects(projects: HomepageProject[], filter: ProjectFilter): HomepageProject[] {
  let filtered = [...projects];

  // 按状态筛选
  if (filter.status !== "all") {
    filtered = filtered.filter((p) => p.status === filter.status);
  }

  // 按类型筛选
  if (filter.type !== "all") {
    filtered = filtered.filter((p) => p.type === filter.type);
  }

  return filtered;
}

/**
 * 根据排序方式排序项目列表
 */
export function sortProjects(projects: HomepageProject[], sortBy: ProjectFilter["sortBy"]): HomepageProject[] {
  const sorted = [...projects];

  switch (sortBy) {
    case "activity":
      // 按活跃度排序（最近活跃的排前面）
      return sorted.sort((a, b) => {
        const aActivity = a.lastActiveTime || 0;
        const bActivity = b.lastActiveTime || 0;
        return bActivity - aActivity;
      });

    case "time":
      // 按创建时间排序（新到旧）
      return sorted.sort((a, b) => {
        const aTime = a.createdTime || 0;
        const bTime = b.createdTime || 0;
        return bTime - aTime;
      });

    case "name":
      // 按名称排序（A-Z）
      return sorted.sort((a, b) => {
        return a.name.localeCompare(b.name, "zh-CN");
      });

    default:
      return sorted;
  }
}

/**
 * 应用筛选和排序
 */
export function applyFilterAndSort(projects: HomepageProject[], filter: ProjectFilter): HomepageProject[] {
  const filtered = filterProjects(projects, filter);
  const sorted = sortProjects(filtered, filter.sortBy);
  return sorted;
}

/** 多词可跨字段匹配，同等相关度下优先最近更新的项目。 */
export function findProjects(projects: HomepageProject[], query: string, category: string): HomepageProject[] {
  const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();
  const term = normalize(query);
  const words = term.split(/\s+/).filter(Boolean);
  return projects.flatMap(project => {
    if (category && project.type !== category) return [];
    const name = normalize(project.name);
    const fields = normalize([project.name, project.type, project.folderPath, project.description].join(" "));
    if (!words.every(word => fields.includes(word))) return [];
    const score = !term ? 0 : name === term ? 4 : name.startsWith(term) ? 3
      : words.every(word => name.includes(word)) ? 2 : words.some(word => name.includes(word)) ? 1 : 0;
    return [{ project, score }];
  }).sort((a, b) => b.score - a.score || b.project.updatedAt - a.project.updatedAt ||
    a.project.name.localeCompare(b.project.name, "zh-CN")).map(item => item.project);
}
