import type { DirectoryNode } from "../components/ProjectDirectoryTree";

export interface DirectoryFileItem {
  name: string;
  path: string;
  mtime: number;
}

interface RootFolder {
  name: string;
  order?: number;
  renderIcon?: (host: HTMLElement) => void;
}

export interface BuildDirectoryTreeOptions {
  rootFolders?: readonly RootFolder[];
  expandAll?: boolean;
  files: readonly DirectoryFileItem[];
  projectPath: string;
  expandedPaths: ReadonlySet<string>;
  query?: string;
  formatTime?: (mtime: number) => string;
  onToggleFolder: (folderRelPath: string) => void;
  onOpenFile: (filePath: string) => void;
}

interface FolderBucket {
  name: string;
  relPath: string;
  folders: Map<string, FolderBucket>;
  files: Array<{ item: DirectoryFileItem; relPath: string }>;
  totalFiles: number;
}

const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });

function toRelativePath(filePath: string, projectPath: string): string {
  const prefix = projectPath.endsWith("/") ? projectPath : `${projectPath}/`;
  return filePath.startsWith(prefix) ? filePath.slice(prefix.length) : filePath;
}

/**
 * 将项目文件列表投影为按真实目录层级排列的 DirectoryNode 树。
 * - 不截断 >200 个文件目录，确保展开后可到达末项；
 * - 文件夹与文件均按自然数字序排列（适合第八章、第九章等章节）；
 * - 存在同名文件或搜索关键词时自动展示相对路径，避免误开。
 */
export function buildProjectDirectoryNodes(options: BuildDirectoryTreeOptions): DirectoryNode[] {
  const { files, projectPath, expandedPaths, formatTime, onToggleFolder, onOpenFile } = options;
  const trimmedQuery = options.query?.trim().toLocaleLowerCase() ?? "";
  const isSearching = trimmedQuery.length > 0;

  const filtered = files
    .map((item) => ({ item, relPath: toRelativePath(item.path, projectPath) }))
    .filter(({ item, relPath }) => {
      if (!isSearching) return true;
      return relPath.toLocaleLowerCase().includes(trimmedQuery) || item.name.toLocaleLowerCase().includes(trimmedQuery);
    });

  // 统计同名文件，便于在树中直接区分相对路径
  const nameCounts = new Map<string, number>();
  for (const { item } of filtered) {
    const key = item.name.toLocaleLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  const root: FolderBucket = {
    name: "",
    relPath: "",
    folders: new Map(),
    files: [],
    totalFiles: 0,
  };

  const folders = new Map(options.rootFolders?.map(folder => [folder.name, folder]));
  for (const { name } of folders.values()) {
    if (isSearching && !name.toLocaleLowerCase().includes(trimmedQuery)) continue;
    root.folders.set(name, { name, relPath: name, files: [], folders: new Map(), totalFiles: 0 });
  }

  for (const entry of filtered) {
    const parts = entry.relPath.split("/").filter(Boolean);
    if (parts.length <= 1) {
      root.files.push(entry);
      root.totalFiles++;
      continue;
    }
    let current = root;
    current.totalFiles++;
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i];
      const relPath = parts.slice(0, i + 1).join("/");
      let child = current.folders.get(segment);
      if (!child) {
        child = {
          name: segment,
          relPath,
          folders: new Map(),
          files: [],
          totalFiles: 0,
        };
        current.folders.set(segment, child);
      }
      child.totalFiles++;
      current = child;
    }
    current.files.push(entry);
  }

  const toNodes = (bucket: FolderBucket): DirectoryNode[] => {
    const order = (name: string) => bucket === root ? folders.get(name)?.order ?? Infinity : Infinity;
    const folderNodes: DirectoryNode[] = Array.from(bucket.folders.values())
      .sort((a, b) => order(a.name) - order(b.name) || naturalCompare(a.name, b.name))
      .map((folder) => {
        const expanded = options.expandAll || isSearching || expandedPaths.has(folder.relPath);
        return {
          id: `dir:${folder.relPath}`,
          kind: "folder",
          name: folder.name,
          renderIcon: bucket === root ? folders.get(folder.name)?.renderIcon : undefined,
          meta: `${folder.totalFiles} 项`,
          expanded,
          children: expanded ? toNodes(folder) : [],
          onToggle: () => onToggleFolder(folder.relPath),
        };
      });

    const fileNodes: DirectoryNode[] = bucket.files
      .slice()
      .sort((a, b) => naturalCompare(a.item.name, b.item.name))
      .map(({ item, relPath }) => {
        const isDuplicate = (nameCounts.get(item.name.toLocaleLowerCase()) ?? 0) > 1;
        return {
          id: `file:${item.path}`,
          kind: "file",
          name: item.name,
          relativePath: isSearching || isDuplicate ? relPath : undefined,
          meta: formatTime ? formatTime(item.mtime) : undefined,
          onOpen: () => onOpenFile(item.path),
        };
      });

    return [...folderNodes, ...fileNodes];
  };

  return toNodes(root);
}

export interface GlobalDirectoryProject {
  rootFolders?: readonly RootFolder[];
  id: string;
  name: string;
  category: string;
  folderPath: string;
  files: readonly DirectoryFileItem[];
  missing?: boolean;
  conflict?: boolean;
}

export interface BuildGlobalDirectoryTreeOptions {
  projects: readonly GlobalDirectoryProject[];
  expandedIds: ReadonlySet<string>;
  query?: string;
  formatTime?: (mtime: number) => string;
  onToggle: (id: string) => void;
  onOpenFile: (filePath: string) => void;
  onOpenProjectOverview: (project: GlobalDirectoryProject) => void;
}

/**
 * 构建跨项目全局「类别 → 项目 → 子文件夹 → 文件」目录树。
 * 支持从首页直接逐层进入章节文件（无需先经过项目主页），也支持点击「打开主页」进入概览。
 */
export function buildGlobalDirectoryNodes(options: BuildGlobalDirectoryTreeOptions): DirectoryNode[] {
  const { projects, expandedIds, formatTime, onToggle, onOpenFile, onOpenProjectOverview } = options;
  const trimmed = options.query?.trim().toLocaleLowerCase() ?? "";
  const isSearching = trimmed.length > 0;

  const byCategory = new Map<string, GlobalDirectoryProject[]>();
  for (const project of projects) {
    const cat = project.category?.trim() || "未分类";
    const list = byCategory.get(cat) ?? [];
    list.push(project);
    byCategory.set(cat, list);
  }

  const categoryNodes: DirectoryNode[] = [];
  const sortedCats = Array.from(byCategory.keys()).sort(naturalCompare);

  for (let cIdx = 0; cIdx < sortedCats.length; cIdx++) {
    const cat = sortedCats[cIdx];
    const catId = `cat:${cat}`;
    const catProjects = (byCategory.get(cat) ?? []).slice().sort((a, b) => naturalCompare(a.name, b.name));

    const projectNodes: DirectoryNode[] = [];
    for (const proj of catProjects) {
      const projId = `proj:${proj.id}`;
      const projMatches = isSearching && (
        proj.name.toLocaleLowerCase().includes(trimmed) ||
        proj.folderPath.toLocaleLowerCase().includes(trimmed)
      );
      const expanded = isSearching || expandedIds.has(projId);
      // 全局视图用标签页展示一级目录，切换标签时不会触发树节点的展开事件。
      const childFiles = expanded ? buildProjectDirectoryNodes({
        files: proj.files,
        projectPath: proj.folderPath,
        rootFolders: proj.rootFolders,
        expandAll: true,
        expandedPaths: new Set(),
        query: projMatches ? "" : trimmed,
        formatTime,
        onToggleFolder: (folderRelPath) => onToggle(`${projId}/${folderRelPath}`),
        onOpenFile,
      }) : [];

      if (isSearching && !projMatches && childFiles.length === 0) continue;
      projectNodes.push({
        id: projId,
        kind: "project",
        name: proj.name,
        tone: cIdx,
        meta: proj.files.length || proj.rootFolders?.length ? `${proj.files.length} 个文件` : "空项目",
        missing: proj.missing,
        conflict: proj.conflict,
        expanded,
        children: childFiles,
        onToggle: () => onToggle(projId),
        onOpen: () => onToggle(projId),
        onOpenOverview: () => onOpenProjectOverview(proj),
      });
    }

    if (isSearching && projectNodes.length === 0) continue;
    const catExpanded = isSearching || expandedIds.has(catId);
    categoryNodes.push({
      id: catId,
      kind: "category",
      name: cat,
      tone: cIdx,
      meta: `${projectNodes.length} 个项目`,
      expanded: catExpanded,
      children: catExpanded ? projectNodes : [],
      onToggle: () => onToggle(catId),
    });
  }

  return categoryNodes;
}
