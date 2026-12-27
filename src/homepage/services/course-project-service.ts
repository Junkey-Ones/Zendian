/**
 * course-project-service.ts
 * 课程项目纯数据结构分析服务（无 DOM、无 Vault 写入）
 *
 * 职责：
 * 1. 按中文数字 / 阿拉伯数字 / 绪论 / 专题自然排序课程章节
 * 2. 过滤题库批量、备份、模板、附件等噪音文件，避免淹没课程章节与核心资源
 * 3. 对同名章节自动补充相对目录路径以消除歧义（如 笔记 vs 附录）
 * 4. 聚合课程资源（教材 / 课件 / 习题 / 规范 / 综合复习 / 题库）
 * 5. 清洗作业显示标题中与徽章重复的尾注（仅用于显示，不修改原始任务文本）
 */

export interface CourseFileEntry {
  path: string;
  name: string;
  mtime: number;
}

export interface CourseChapterItem {
  file: CourseFileEntry;
  /** 去除扩展名后的标题 */
  title: string;
  /** 相对项目根目录的文件夹路径，例如 "笔记" 或 "附录" */
  relDir: string;
  /** 存在同名章节时必须展示目录以消歧 */
  isDuplicate: boolean;
  /** 是否为当前学习章节 */
  isCurrent: boolean;
  /** 若匹配到真实阅读位置，记录停留的小节标题 */
  readingHeading?: string;
}

export type CourseResourceGroupKey =
  | "review"
  | "textbook"
  | "slides"
  | "exercise"
  | "spec"
  | "bank"
  | "other";

export interface CourseResourceEntry {
  key: CourseResourceGroupKey | "file";
  title: string;
  subtitle: string;
  icon: "book" | "slides" | "exercise" | "spec" | "data" | "doc" | "folder";
  /** 若为单个可直接打开的文件，填其 Vault 相对或完整路径 */
  filePath?: string;
  /** 若为聚合目录/分类，记录包含的文件数量 */
  count: number;
  /** 供前端着色区分的轻量分类 tone（CSS 变量消费） */
  tone: "pine" | "warm" | "slate" | "ochre";
}

export interface CourseStructureResult {
  chapters: CourseChapterItem[];
  currentIndex: number;
  currentChapter: CourseChapterItem | null;
  prevChapter: CourseChapterItem | null;
  nextChapter: CourseChapterItem | null;
  reviewFile: CourseFileEntry | null;
  resources: CourseResourceEntry[];
  questionBankCount: number;
}

const CHAPTER_PATTERN =
  /(?:第\s*([零一二三四五六七八九十百千万\d]+)\s*([章节讲课])|专题\s*([零一二三四五六七八九十百千万\d]+)|chapter\s*(\d+)|\bch\.?\s*(\d+))/i;

const INTRO_PATTERN = /^(?:0*[\s._-]*)?(?:绪论|引言|前言|课程导论|导论|intro(?:duction)?)\b/i;

const EXCLUDE_CHAPTER_DIR_PATTERN = /(?:^|\/)(?:题库批量|题库|question[\s_-]*bank|questions|备份|backup|backups|模板|template|templates|附件|attachments?|\.trash)(?:\/|$)/i;

const BULK_QUESTION_FILE_PATTERN = /^(?:q|qs|题|题目)[\s_-]*\d+\.(?:md|markdown)$/i;

const REVIEW_FILE_PATTERN = /综合复习|复习资料|复习总结|复习提纲|期末复习|exam[\s_-]*review/i;

const CHINESE_DIGIT: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const CHINESE_UNIT: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1000,
  万: 10000,
};

/** 将中文数字或阿拉伯数字字符串解析为整数；无法解析则返回 null */
export function parseCourseNumber(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number.parseInt(s, 10);

  let total = 0;
  let section = 0;
  let current = 0;
  let hasAny = false;

  for (const ch of s) {
    if (ch in CHINESE_DIGIT) {
      current = CHINESE_DIGIT[ch];
      hasAny = true;
    } else if (ch in CHINESE_UNIT) {
      hasAny = true;
      const unit = CHINESE_UNIT[ch];
      if (unit === 10000) {
        section = (section + current) * unit;
        total += section;
        section = 0;
      } else {
        section += (current === 0 ? 1 : current) * unit;
      }
      current = 0;
    } else {
      return null;
    }
  }
  return hasAny ? total + section + current : null;
}

export function stripMarkdownExt(name: string): string {
  return name.replace(/\.(?:md|markdown)$/i, "");
}

function getRelPath(fullPath: string, projectPath: string): string {
  const prefix = projectPath.endsWith("/") ? projectPath : `${projectPath}/`;
  return fullPath.startsWith(prefix) ? fullPath.slice(prefix.length) : fullPath;
}

function getRelDir(relPath: string): string {
  const idx = relPath.lastIndexOf("/");
  return idx >= 0 ? relPath.slice(0, idx) : "";
}

function extractChapterSortKey(name: string): { isIntro: boolean; num: number | null } {
  const base = stripMarkdownExt(name).trim();
  if (INTRO_PATTERN.test(base)) {
    return { isIntro: true, num: 0 };
  }
  const m = base.match(CHAPTER_PATTERN);
  if (!m) return { isIntro: false, num: null };
  const rawNum = m[1] || m[3] || m[4] || m[5];
  if (!rawNum) return { isIntro: false, num: null };
  return { isIntro: false, num: parseCourseNumber(rawNum) };
}

function compareChapterFiles(
  a: CourseFileEntry,
  b: CourseFileEntry,
  projectPath: string,
): number {
  const ka = extractChapterSortKey(a.name);
  const kb = extractChapterSortKey(b.name);
  if (ka.isIntro !== kb.isIntro) return ka.isIntro ? -1 : 1;
  if (ka.num !== null && kb.num !== null && ka.num !== kb.num) {
    return ka.num - kb.num;
  }
  if (ka.num !== null && kb.num === null) return -1;
  if (ka.num === null && kb.num !== null) return 1;
  const byName = stripMarkdownExt(a.name).localeCompare(stripMarkdownExt(b.name), "zh-CN", {
    numeric: true,
    sensitivity: "base",
  });
  if (byName !== 0) return byName;
  // 同名时优先将「笔记/」排在「附录/」等目录之前，并按相对路径稳定排序
  const dirA = getRelDir(getRelPath(a.path, projectPath));
  const dirB = getRelDir(getRelPath(b.path, projectPath));
  const aIsNotes = /(?:^|\/)(?:\d+_)?笔记(?:$|\/)/.test(dirA);
  const bIsNotes = /(?:^|\/)(?:\d+_)?笔记(?:$|\/)/.test(dirB);
  if (aIsNotes !== bIsNotes) return aIsNotes ? -1 : 1;
  return dirA.localeCompare(dirB, "zh-CN", { numeric: true, sensitivity: "base" });
}

function isQuestionBankFile(relPath: string, name: string): boolean {
  if (/(?:^|\/)(?:题库批量|题库|question[\s_-]*bank|questions)(?:\/|$)/i.test(relPath)) {
    return true;
  }
  return BULK_QUESTION_FILE_PATTERN.test(name);
}

function classifyResourceFile(
  relPath: string,
  name: string,
): CourseResourceGroupKey {
  if (isQuestionBankFile(relPath, name)) return "bank";
  if (REVIEW_FILE_PATTERN.test(name) || REVIEW_FILE_PATTERN.test(relPath)) return "review";
  if (/教材|课本|参考书|textbook|book/i.test(relPath)) return "textbook";
  if (/课件|讲义|ppt|slide|\.pptx?$/i.test(relPath)) return "slides";
  if (/习题|作业|练习|错题|历年试题|真题|试卷|exercise|homework/i.test(relPath)) return "exercise";
  if (/规范|标准|手册|公式|spec|formula/i.test(relPath)) return "spec";
  return "other";
}

/**
 * 清洗任务标题中与状态/排期徽章重复的括号尾注（仅用于展示，绝不修改原始数据）
 */
export function cleanCourseTaskDisplayTitle(
  text: string,
  options: { hasOverdueBadge?: boolean; hasNoDate?: boolean },
): string {
  let out = text.trim();
  if (options.hasOverdueBadge) {
    out = out.replace(/[（(]\s*逾期\s*[)）]\s*$/u, "").trim();
  }
  if (options.hasNoDate) {
    out = out.replace(/[（(]\s*未排期\s*[)）]\s*$/u, "").trim();
  }
  return out || text.trim();
}

export function analyzeCourseProject(
  projectPath: string,
  allFiles: readonly CourseFileEntry[],
  readingPosition?: { path: string; heading?: string } | null,
): CourseStructureResult {
  const withRel = allFiles.map((file) => {
    const relPath = getRelPath(file.path, projectPath);
    const fileName = relPath.slice(relPath.lastIndexOf("/") + 1) || file.name;
    return {
      file,
      relPath,
      fileName,
      relDir: getRelDir(relPath),
      isMd: /\.(?:md|markdown)$/i.test(file.path),
    };
  });

  // 1. 识别课程章节（过滤题库批量 / 备份 / 模板 / 附件）
  const chapterCandidates = withRel.filter(
    (entry) =>
      entry.isMd &&
      !EXCLUDE_CHAPTER_DIR_PATTERN.test(entry.relPath) &&
      !BULK_QUESTION_FILE_PATTERN.test(entry.fileName),
  );

  const matchedChapters = chapterCandidates.filter(
    (entry) =>
      CHAPTER_PATTERN.test(stripMarkdownExt(entry.file.name)) ||
      INTRO_PATTERN.test(stripMarkdownExt(entry.file.name)),
  );

  // 若未命中章节命名规则，退化为排除综合复习与题库后的 Markdown 文件
  const rawChapters =
    matchedChapters.length > 0
      ? matchedChapters
      : chapterCandidates.filter((entry) => !REVIEW_FILE_PATTERN.test(entry.file.name));

  const sortedChapters = rawChapters
    .slice()
    .sort((a, b) => compareChapterFiles(a.file, b.file, projectPath));

  // 统计同名章节用于消歧
  const titleCounts = new Map<string, number>();
  for (const ch of sortedChapters) {
    const t = stripMarkdownExt(ch.file.name).trim();
    titleCounts.set(t, (titleCounts.get(t) ?? 0) + 1);
  }

  // 2. 确定当前章节：优先使用真实阅读位置，否则回退到最近修改的章节
  const chapterPaths = new Set(sortedChapters.map((c) => c.file.path));
  let currentPath: string | null = null;
  let currentReadingHeading: string | undefined;

  if (readingPosition && chapterPaths.has(readingPosition.path)) {
    currentPath = readingPosition.path;
    currentReadingHeading = readingPosition.heading;
  } else if (sortedChapters.length > 0) {
    const mostRecent = sortedChapters
      .slice()
      .sort((a, b) => b.file.mtime - a.file.mtime)[0];
    currentPath = mostRecent?.file.path ?? null;
  }

  const chapters: CourseChapterItem[] = sortedChapters.map((ch) => {
    const title = stripMarkdownExt(ch.file.name).trim();
    const isCurrent = ch.file.path === currentPath;
    return {
      file: ch.file,
      title,
      relDir: ch.relDir,
      isDuplicate: (titleCounts.get(title) ?? 0) > 1,
      isCurrent,
      readingHeading: isCurrent ? currentReadingHeading : undefined,
    };
  });

  const currentIndex = chapters.findIndex((c) => c.isCurrent);
  const currentChapter = currentIndex >= 0 ? chapters[currentIndex] : null;
  const prevChapter = currentIndex > 0 ? chapters[currentIndex - 1] : null;
  const nextChapter =
    currentIndex >= 0 && currentIndex < chapters.length - 1
      ? chapters[currentIndex + 1]
      : null;

  // 3. 综合复习资料入口
  const reviewFile =
    withRel.find((e) => e.isMd && REVIEW_FILE_PATTERN.test(e.file.name))?.file ?? null;

  // 4. 聚合课程资源（避免题库批量文件淹没其他高价值资源）
  const grouped = new Map<CourseResourceGroupKey, typeof withRel>();
  for (const entry of withRel) {
    if (chapterPaths.has(entry.file.path)) continue;
    const key = classifyResourceFile(entry.relPath, entry.file.name);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(entry);
  }

  const questionBankCount = grouped.get("bank")?.length ?? 0;
  const resources: CourseResourceEntry[] = [];

  const addGroupCard = (
    key: CourseResourceGroupKey,
    label: string,
    defaultSubtitle: string,
    icon: CourseResourceEntry["icon"],
    tone: CourseResourceEntry["tone"],
  ) => {
    const entries = grouped.get(key);
    if (!entries || entries.length === 0) return;
    if (entries.length === 1) {
      const only = entries[0];
      resources.push({
        key,
        title: stripMarkdownExt(only.file.name),
        subtitle: key === "review" ? (only.relDir || "核心复习资料") : (only.relDir || defaultSubtitle),
        icon,
        filePath: only.file.path,
        count: 1,
        tone,
      });
      return;
    }
    resources.push({
      key,
      title: label,
      subtitle: `${entries.length} 项资料`,
      icon,
      count: entries.length,
      tone,
    });
  };

  addGroupCard("textbook", "教材", "课程核心教材", "book", "pine");
  addGroupCard("slides", "课件", "讲义与演示文稿", "slides", "warm");
  addGroupCard("exercise", "习题与作业", "课后习题与试卷", "exercise", "ochre");
  addGroupCard("spec", "规范与公式", "标准手册与速查", "spec", "slate");
  addGroupCard("review", "综合复习资料", "总复习与考点整理", "doc", "pine");
  addGroupCard("bank", "题库练习", "批量题目集合", "data", "slate");

  // 少量其他未归类资源（最多补 2 个单文件入口，不刷屏）
  const others = (grouped.get("other") ?? [])
    .slice()
    .sort((a, b) => b.file.mtime - a.file.mtime)
    .slice(0, 2);
  for (const entry of others) {
    resources.push({
      key: "file",
      title: stripMarkdownExt(entry.file.name),
      subtitle: entry.relDir || "课程资料",
      icon: "doc",
      filePath: entry.file.path,
      count: 1,
      tone: "slate",
    });
  }

  return {
    chapters,
    currentIndex,
    currentChapter,
    prevChapter,
    nextChapter,
    reviewFile,
    resources,
    questionBankCount,
  };
}
