#!/usr/bin/env node

/**
 * 生成 ZENdian 5.0「山隐」P0 无隐私测试库与 15 项统一任务样例。
 * 不会修改或删除目标目录中的 .obsidian/ 或 .claudian/。
 *
 * 用法：
 *   node scripts/generate-p0-fixtures.mjs /Users/junkey/项目/Zendian_test
 */

import fs from 'node:fs';
import path from 'node:path';

const targetRoot = process.argv[2];
if (!targetRoot) {
  console.error('用法: node scripts/generate-p0-fixtures.mjs <目标测试仓库路径>');
  process.exit(1);
}

const resolvedRoot = path.resolve(targetRoot);
const ensureDir = (rel) => {
  const dir = path.join(resolvedRoot, rel);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const writeFile = (rel, content) => {
  const full = path.join(resolvedRoot, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
};
const writeJson = (rel, data) => writeFile(rel, JSON.stringify(data, null, 2) + '\n');

const NOW = '2026-12-26T12:00:00+08:00';

// 统一 15 项任务样例（2026-12-26 至 2027-01-01：9 项已排期、6 项未排期）
const UNIFIED_TASKS = {
  course: [
    {
      id: 'p0-task-01',
      text: '第九章复习：换算截面推导',
      priority: 'P1',
      completed: false,
      startDate: '2026-12-26',
      due: '2026-12-27',
      dueTime: '20:00',
      created: '2026-12-20',
      linkedNote: '10_课程/混凝土结构基本原理/笔记/第09章 变形与裂缝.md',
      tags: ['复习'],
      progress: 40,
      subtasks: [
        { id: 'p0-sub-01', text: '整理短期刚度公式', completed: true },
        { id: 'p0-sub-02', text: '完成两道裂缝验算例题', completed: false },
      ],
    },
    {
      id: 'p0-task-02',
      text: '第八章受扭构件作业',
      priority: 'P2',
      completed: false,
      due: '2026-12-29',
      created: '2026-12-21',
      linkedNote: '10_课程/混凝土结构基本原理/笔记/第08章 受扭构件.md',
    },
    {
      id: 'p0-task-03',
      text: '整理期中错题本（逾期）',
      priority: 'P0',
      completed: false,
      due: '2026-12-24',
      created: '2026-12-18',
    },
    {
      id: 'p0-task-04',
      text: '阅读补充讲义（未排期）',
      priority: 'P3',
      completed: false,
      created: '2026-12-22',
    },
    {
      id: 'p0-task-05',
      text: '整理综合复习提纲（未排期）',
      priority: 'P2',
      completed: false,
      created: '2026-12-23',
      linkedNote: '10_课程/混凝土结构基本原理/笔记/综合复习资料.md',
    },
  ],
  research: [
    {
      id: 'p0-task-06',
      text: '数据复核',
      priority: 'P0',
      completed: false,
      startDate: '2026-12-26',
      due: '2026-12-28',
      dueTime: '18:00',
      created: '2026-12-22',
      linkedNote: '30_研究/黄土高原生态水文与土地利用变化综合观测研究项目/实验记录/2026-12-26 径流观测.md',
      tags: ['数据'],
    },
    {
      id: 'p0-task-07',
      text: '跨年文献综述定稿',
      priority: 'P1',
      completed: false,
      startDate: '2026-12-30',
      due: '2027-01-03',
      created: '2026-12-24',
    },
    {
      id: 'p0-task-08',
      text: '仅开始日：校准雨量计',
      priority: 'P2',
      completed: false,
      startDate: '2026-12-28',
      created: '2026-12-25',
    },
    {
      id: 'p0-task-09',
      text: '补充站点经纬度表（未排期）',
      priority: 'P3',
      completed: false,
      created: '2026-12-25',
    },
    {
      id: 'p0-task-10',
      text: '检查外部磁盘备份清单（未排期）',
      priority: 'P1',
      completed: false,
      created: '2026-12-26',
    },
  ],
  competition: [
    {
      id: 'p0-task-11',
      text: '数据复核',
      priority: 'P1',
      completed: true,
      completedAt: '2026-12-26T10:30:00+08:00',
      due: '2026-12-26',
      created: '2026-12-20',
      tags: ['交付'],
    },
    {
      id: 'p0-task-12',
      text: '导出图纸与计算书',
      priority: 'P0',
      completed: false,
      startDate: '2026-12-27',
      due: '2026-12-31',
      dueTime: '23:59',
      created: '2026-12-21',
    },
    {
      id: 'p0-task-13',
      text: '核对模型加载工况（已完成可取消）',
      priority: 'P2',
      completed: true,
      completedAt: '2026-12-25T16:00:00+08:00',
      due: '2026-12-28',
      created: '2026-12-19',
    },
    {
      id: 'p0-task-14',
      text: '准备答辩 PPT 草稿（未排期）',
      priority: 'P2',
      completed: false,
      created: '2026-12-22',
    },
    {
      id: 'p0-task-15',
      text: '确认队员分工说明（未排期）',
      priority: 'P3',
      completed: false,
      created: '2026-12-23',
    },
  ],
};

function makeHomeData({ id, name, type, folder, description, tasks = [], milestones = [], deliverables = [] }) {
  return {
    version: 1,
    projectId: id,
    name,
    type,
    folder,
    description,
    status: 'active',
    priority: 'medium',
    createdAt: NOW,
    updatedAt: NOW,
    tasks,
    milestones,
    deliverables,
    activities: [],
  };
}

// 1. 课程项目
const courseDir = '10_课程/混凝土结构基本原理';
writeJson(`${courseDir}/项目主页.home`, makeHomeData({
  id: 'proj-p0-course-concrete',
  name: '混凝土结构基本原理',
  type: '课程',
  folder: courseDir,
  description: 'P0 基线测试课程项目：包含第八/九章、嵌入复习资料、同名文件及 >200 文件目录。',
  tasks: UNIFIED_TASKS.course,
  milestones: [
    { id: 'ms-course-1', title: '期末考试复习节点', deadline: '2027-01-08', deliverables: [], completed: false },
  ],
}));

writeFile(`${courseDir}/笔记/第08章 受扭构件.md`, `---
tags:
  - 课程/混凝土结构基本原理
  - 章节/第八章
aliases:
  - 受扭构件
---

# 第八章 受扭构件

## 8.1 纯扭构件受力特点

混凝土纯扭构件开裂前可按弹性理论近似计算，开裂后进入空间桁架受力阶段。

## 8.2 弯剪扭复合受扭

- 抗扭纵筋沿截面周边均匀对称布置
- 抗扭箍筋应封闭并设置 135° 弯钩
`);

const longTableRows = Array.from({ length: 24 }, (_, i) => {
  const n = i + 1;
  return `| 工况 ${n} | ${(100 + n * 4.5).toFixed(1)} | ${(0.12 + n * 0.008).toFixed(3)} | ${n % 2 === 0 ? '满足' : '复核'} |`;
}).join('\n');

writeFile(`${courseDir}/笔记/第09章 变形与裂缝.md`, `---
tags:
  - 课程/混凝土结构基本原理
  - 章节/第九章
aliases:
  - 变形与裂缝
  - 换算截面笔记
---

# 第九章 变形与裂缝

## 9.1 短期刚度与挠度验算

受弯构件短期刚度 $B_s$ 随荷载水平变化，需考虑裂缝间受拉混凝土的协同工作效应。

## 9.2 换算截面

在弹性阶段进行截面几何特征计算时，常用**换算截面**法将钢筋面积按弹性模量比 $\\alpha_E = E_s / E_c$ 换算为等效混凝土面积：

$$
A_0 = A_c + (\\alpha_E - 1) A_s
$$

$$
I_0 = I_c + (\\alpha_E - 1) A_s (h_0 - y_0)^2
$$

## 9.3 长表格与滚动稳定性样本

| 荷载工况 | 弯矩 $M_k$ (kN·m) | 裂缝宽度 $w_{\\max}$ (mm) | 状态 |
| --- | ---: | ---: | --- |
${longTableRows}
`);

writeFile(`${courseDir}/附录/第09章 变形与裂缝.md`, `---
tags:
  - 课程/混凝土结构基本原理
  - 附录
---

# 第九章 变形与裂缝（附录同名副本）

本文件与 \`笔记/第09章 变形与裂缝.md\` 同名但位于不同目录，用于验证：
1. 搜索结果区分相对路径
2. 续读定位不误跳同名文件
3. 活动去重统计按文件身份计数
`);

writeFile(`${courseDir}/笔记/综合复习资料.md`, `---
tags:
  - 课程/混凝土结构基本原理
  - 复习
---

# 综合复习资料

## 重点索引

- 必看小节：[[第09章 变形与裂缝#9.2 换算截面]]
- 易混概念：受扭箍筋间距与弯剪扭相关性

## 嵌入预览测试

![[第09章 变形与裂缝#9.2 换算截面]]

## 延迟图片占位（无外网依赖）

> 下面使用内联 SVG data URI 模拟大尺寸图表占位，用于观察滚动与排版：

![示意图](data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='220'%3E%3Crect width='640' height='220' fill='%23eef2ef' stroke='%234a665a'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%232f4239' font-size='18'%3E%E6%8D%A2%E7%AE%97%E6%88%AA%E9%9D%A2%E7%A4%BA%E6%84%8F%E5%9B%BE%EF%BC%88%E6%B5%8B%E8%AF%95%E5%8D%A0%E4%BD%8D%EF%BC%89%3C/text%3E%3C/svg%3E)
`);

// >200 个文件目录（205 个）
ensureDir(`${courseDir}/题库批量`);
for (let i = 1; i <= 205; i++) {
  const num = String(i).padStart(3, '0');
  writeFile(`${courseDir}/题库批量/q-${num}.md`, `# 练习题 ${num}\n\n课程：混凝土结构基本原理\n编号：Q-${num}\n`);
}

// 2. 科研项目（长标题 + 外部资源断开）
const researchDir = '30_研究/黄土高原生态水文与土地利用变化综合观测研究项目';
writeJson(`${researchDir}/项目主页.home`, makeHomeData({
  id: 'proj-p0-research-loess',
  name: '黄土高原生态水文与土地利用变化综合观测研究项目',
  type: '研究',
  folder: researchDir,
  description: 'P0 基线测试科研项目：验证长标题换行、跨年任务与外部资源断开提示。',
  tasks: UNIFIED_TASKS.research,
}));
writeFile(`${researchDir}/实验记录/2026-12-26 径流观测.md`, `# 2026-12-26 径流观测\n\n- 状态：待数据复核\n- 关联任务：数据复核（12/26–12/28）\n`);
writeFile(`${researchDir}/外部数据/断盘说明.md`, `# 外部数据挂载说明\n\n- 模拟外部路径：\`/Volumes/OfflineDisk/LoessRawData\`（当前未挂载）\n- 验收点：不可标记为已备份，需明确提示重新定位。\n`);

// 3. 竞赛项目（交付物）
const compDir = '20_竞赛/结构设计竞赛';
writeJson(`${compDir}/项目主页.home`, makeHomeData({
  id: 'proj-p0-comp-structure',
  name: '结构设计竞赛',
  type: '竞赛',
  folder: compDir,
  description: 'P0 基线测试竞赛项目：包含交付物、同名任务（数据复核）与已完成任务。',
  tasks: UNIFIED_TASKS.competition,
  deliverables: [
    { id: 'del-comp-1', name: '计算书初稿.pdf', path: '交付物/计算书初稿', status: 'in-progress', description: '初稿', updatedAt: NOW },
    { id: 'del-comp-2', name: '模型导出包.zip', path: '交付物/模型导出包', status: 'in-progress', description: '已导出，尚未提交', updatedAt: NOW },
  ],
}));
writeFile(`${compDir}/交付物/说明.md`, `# 交付清单说明\n\n区分三个状态：完成制作、已导出、已提交。\n`);

// 4. 空项目
const emptyDir = '40_技能/空项目测试';
writeJson(`${emptyDir}/项目主页.home`, makeHomeData({
  id: 'proj-p0-empty',
  name: '空项目测试',
  type: '技能',
  folder: emptyDir,
  description: 'P0 空状态测试：0 任务、0 笔记。',
}));

// 5. 重名 / 独立副本
const dupA = '50_生活/重名副本测试';
const dupB = '50_生活/独立副本_重名';
writeJson(`${dupA}/项目主页.home`, makeHomeData({
  id: 'proj-p0-dup-a',
  name: '重名测试项目',
  type: '生活',
  folder: dupA,
  description: '用于验证重名但 projectId 不同的两个项目不会合并。',
}));
writeJson(`${dupB}/项目主页.home`, makeHomeData({
  id: 'proj-p0-dup-b',
  name: '重名测试项目',
  type: '生活',
  folder: dupB,
  description: '独立副本，拥有不同 projectId。',
}));
writeFile(`${dupA}/清单.md`, '# 清单（目录 A）\n');
writeFile(`${dupB}/清单.md`, '# 清单（目录 B）\n');

// 6. P0 旧数据样本与损坏样本（置于 _p0_samples/，避免干扰正常项目扫描）
writeJson('_p0_samples/unified-15-tasks.json', {
  window: { start: '2026-12-26', end: '2027-01-01' },
  counts: { total: 15, scheduled: 9, unscheduled: 6 },
  tasksByProject: UNIFIED_TASKS,
});
writeJson('_p0_samples/legacy-settings-flat.json', {
  'homepage@@enabled': true,
  'borderTheme@@accentColor': '#2f5d50',
  'editorEnhance@@typewriterMode': false,
});
writeJson('_p0_samples/legacy-home-missing-fields.json', {
  name: '旧版缺字段项目',
  tasks: [{ text: '只有标题的旧任务', priority: 'high', completed: false }],
});
writeFile('_p0_samples/corrupted-history-index.json', '{ "version": 1, "projects": { "broken": [ }\n');

console.log(`✓ 已在 ${resolvedRoot} 生成 5.0 P0 测试库与 15 项统一任务样例（含 205 个批量文件与旧/损坏样本）。`);
