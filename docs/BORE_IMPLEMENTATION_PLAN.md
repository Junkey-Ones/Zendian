# ZENdian × 般若 Bore：开发实施总纲 v1.0

## 2026-12-29 00:14 产品修订（优先）

般若统一使用 ZENdian 的信息结构。上游保留技术能力与许可证，视觉以用户批准稿和宿主实机体验为准。删除管家专用表单与关键词路由。管家由固定全库身份进入同一聊天框架，共用输入、附件、消息流、工具卡和历史，项目会话另按稳定 ID 隔离。设计验收要求对照真实截图，包含明暗、320/410/550 宽度和设置。原先关于独立查询表单、三类本地问答的描述作废。巡检事件最终应以可追溯消息进入历史，撤权后不得回放受限内容。

## 2026-12-28 23:39 批准的设计基线（优先于 19:40 及原总纲的布局）

源目录 `~/Downloads/Bore_demo_20261228_approved/`。常规与今日展开参考 bore_sidebar_demo.png、bore_sidebar_expanded.png 和 bore_sidebar_demo.html。管家参考 bore_steward_demo.png、bore_steward_demo.html。设置参考 bore_settings_native_provider.png、bore_settings_native_steward.png 和 bore_settings_native_demo.html。图片提供视觉基准，HTML 提供交互参考。全部保留在本机，不打包示例图片、数据或 HTML。

1. 全库或项目进度、待办/逾期/阻塞及今日安排在顶部，展开七日安排。空会话按中文时段和节日问候，建议用两至三条线性消息入口。底部机器人为唯一管家入口，原标签、定时、模型和历史操作继续沿用。工作台保留今日重点、工作动态、甘特等，重复推荐交给右窗。
2. 管家独立于专业会话。使用全库合法授权，展示近期运行、优先任务、风险和安排。来源变化时重查，点击只将稳定项目与任务引用带入新草稿，禁止隐式携带当前文件、管家聊天或其他项目。用户主动发送前不触发服务。使用本地规则时明确标识，未经授权不启用模型或写操作。
3. 设置为通用、提供商、配置档、技能、会话、管家、高级七个子页。复用宿主页头、图标导航、描边组卡、单项与组恢复。提供商用下拉，保留每家原生配置、模型、认证、权限和保存机制。管家授权、运营、预算及执行记录以实际能力为准，未实现的功能不得用演示值伪装。
4. 验收包括两个同名项目与过期、撤权、跨会话、取消、幂等、空态与有消息态、宽窄明暗、设置保存与权限不变。检查真实 DOM 与合成传输时分别记录边界。若有用户草稿或正在执行的会话，保留运行实例，不强制热重载。


## 19:40 修订 · 全局管家与专业会话分工（冲突时优先本节）

- 右窗顶部可展示信息。常驻一行任务完成进度，点击展开待办、受阻及逾期。通用会话只汇总已授权的非归档项目，项目会话固定稳定 ID，不因同名或权限不足降级到全库。完成率按任务计数，不能推断论文或里程碑完成度。无授权、无任务和获取失败分别处理。
- 空会话中部给出有依据的下一步，优先呈现到期、重点和阻塞协调。用户发送后随原欢迎区收起，底部模型、权限、会话、历史、日历及项目选择保留。项目入口复用稳定 ID 和源版本校验。规则标为本地建议，模型总结仅在主动授权后运行。
- 智能管家应是常驻独立 Bot。固定入口和铃铛最终定位同一专属会话，铃铛只承担进入和未读。管家使用自己的会话标识和历史，按全库读取授权工作，普通会话和项目会话不得自动传入聊天记录。支持询问今日行动、卡点、进展，复用网关与权威项目记录。日报、定时事件、建议及审计回执按事件 ID 去重显示，点击按当前授权重新取证。保存必要引用，撤权后隐藏失效信息。进入专业工作时显式新开目标项目会话。写操作仍经过预览、版本校验与集中审批。禁止后台模型自动运行。
- 设置沿用 ZENdian 一级导航、原有卡片和行布局、主题及间距。基础含语言和显示，模型含 Provider、CLI、环境与 Profile，工具权限含 MCP、Skills 和审批，会话含历史和交互，管家运营含计划、预算与账本，高级含诊断兼容。先建立原设置字段到分组的映射，复用控件与保存逻辑，验证重启、切换配置及敏感字段保护。Android 隐藏全部 AI 入口。


**状态：Junkey 已于 2026-12-28 13:44 确认按本方向继续开发。**  
**产品原则：先复用成熟功能，保证正常运行；接入统一项目框架并定向改造，完成真实验收；最后精修 UI。**  
本文件为唯一优先开发路线，覆盖此前 v0.1 产品架构、v0.2 布局修订及用户最后决定；如与旧设计冲突，以本稿为准。Bore 是 ZENdian 内建的完整桌面 Agent/智能管家，不是独立项目管理插件、被阉割的聊天框或另一套工作台。

## 一、不可改变的设计决策

**15:04 中文优先补充**　般若初装默认简体中文（zh-CN）。设置、会话、权限、工具状态、错误、定时任务和管家动态优先使用现有中文词典。保留其他语言选项和已有语言配置，技术名称保持原文。此项即刻生效，无需等待 M4。

1. 复用 Claudian 成熟的 Agent 运行框架、Provider 配置、CLI 检测、模型发现和选择、配置/环境变量切换、工具、MCP、Skills、对话与会话、权限、后台/子 Agent、进度/错误/取消、定时及原交互组件。**不要从零重写。** 采用官方 2.3.66 的最新基线（本地 Claudian 源码 2.3.65，核对正式 release 与对应提交；若当前新版变化，先明确版本差异，不未经验证升级）。
2. Bore 独立于 Claudian 安装状态。基础功能成熟可用后，ZENdian 用户不需要另装 Claudian。先移植已有层，再接入业务能力；避免把整个 Claudian 作为黑箱插件或长期维护两个设置/两个运行时。
3. ZENdian 现有项目是**唯一业务项目实体**。Agent 的项目选择直接绑定 ZENdian 现有 projectId；不提供“在 Bore 内新建项目”或独立项目数据库。未选项目为全仓库通用会话；管家默认以全仓库通用 scope 工作，读取/写入权限独立控制（全仓库范围不等于无条件写入）。已有项目内可有多个会话，所有会话共享同一项目事实源。
4. 沿用现有任务、里程碑、项目主页、Markdown 笔记、流程和甘特。主页不堆 AI 卡片；建议与汇报统一在般若右窗。仅保留入口/未读提示，不设重复“AI 仪表台”。
5. Android 无 Bore AI 功能、不加载 Provider/CLI/Agent/定时运行；不显示管家入口与 AI 卡，不产生模型调用。既有基础项目数据和普通管理功能必须不回退。
6. 不再保留旧 ZENdian 独立 API 接入作为平行用户体验或运行路径。在新 Provider 迁移验收前保留回退开关；验证后停止并清理旧独立接入（保护现有业务记录/历史，敏感配置不迁移到明文）。不要把旧运行和新运行同时打开造成重复调用。
7. 功能优先；仅在功能及定向改造通过验收后做整体视觉精修。布局直接沿用 Claudian，最后继承山隐和原笔记样式，降低复杂度，而非删掉有价值的 Agent 能力。

8. **设置独立一级分类（13:46 最新确认）**：Claudian 原有成熟设置页面先整套移植至 ZENdian 原生设置面板的新增一级大类「般若」，从原“第三方兼容”中分离，不继续把般若当外部 Claudian 兼容入口。保留原设置项及真实生效逻辑（Provider、CLI 路径、模型、配置、环境变量、Skills/MCP、Profile、通用/显示/权限等），首轮只做必要宿主适配、命名与桌面限制，功能验收后才进行分类调整、汉化、去冗余及主题精修。安卓版不显示该类。

## 二、现状与基线盘点（M0）

- 工作目录：`/Users/junkey/项目/Zendian`；Claudian 本地参考：`/Users/junkey/项目/Claudian`。Codex 使用已有 ZENdian 共享项目记忆会话。保留用户当前未提交改动，不覆盖、不 reset，不另开会话或独立任务。
- 之前的共享协议因 5h 额度中断。实际源码曾出现 `src/services/task-flow.ts` 的 completion 更新，`src/services/project-records.ts` 的 context/原子组合 handoff，`src/services/zendian-api.ts` 的 steward context；此前未确认 MCP 暴露、构建/部署。开始前重新调查 git diff、现有测试/构建回执及测试仓库版本，注明哪些已实现、哪些只是半成品，不能直接视为完成。
- 现有 ZENdian A–D 基础为保留对象：工作台推荐、项目快照、任务/变更预览和提交回执、workMemory（项目记录）、增量监测/本地规则、预算及缓存等。把已有逻辑复用或重构接到 Bore gateway，避免重做。
- Claudian 2.3.66 官方 release：https://github.com/YishenTu/claudian/releases/tag/2.3.66 。MIT © 2025 Yishen Tu 版权、MIT 许可证、第三方声明保留；核对每个迁移模块的依赖与许可证，保留来源及代码对照表。
- 上游源码有实际功能路径与 UI：`src/features/chat/composer`、`tabs`、`conversation`、`execution`、`input`、`rendering`、`scheduled`、`session-messaging`、`projects` 等及 Provider/工具适配。先以真实文件树确认 exact paths，不能假设路径或接口。
- 输出到项目文档（建议现有 docs 目录下 `BORE_IMPLEMENTATION_PLAN.md`、`BORE_MIGRATION_MATRIX.md`、`BORE_PROGRESS.md`；若已有相同文档则维护原文档，不创造重复体系）。每个里程碑记录源版本、实际 diff、测试命令/结果、尚未验证、下一步、是否已部署测试仓库。源码/测试/文档分阶段小提交，保持可回滚。
- 不发真实密钥、个人文件内容或费用未经批准的真实模型请求；测试用合成仓库和 stub/mock/provider 可用性探测。真实 Provider 与用户实际 vault 的联调需明确测试范围和用户授权，避免发送整个仓库上下文。不宣称模型已连接或自测真实 token，除非有真实回执。

**M0 退出门槛**：迁移来源和依赖矩阵、现状/未提交状态快照、实际本地 build/test 基线、回滚策略已写入文档；原项目不受影响。若已有缺损先补最小小步保护基础，不无限盘点，尽快进入 M1。

## 三、实际开发路线（阶段门槛，不按虚构天数）

### M1：完整成熟 Agent 框架平迁至 ZENdian（第一优先）
目标：不安装 Claudian 也能在 ZENdian 的原生桌面右侧面板运行完整基本 Agent。此阶段复用上游组件与样式，无需为了 Bore 品牌重做。

| 工作包 | 实现要求 | 通过条件 |
|---|---|---|
| M1.1 迁移骨架 | 复用上游入口/生命周期、Host adapter/Obsidian workspace、view 注册/卸载；独立模块边界及构建依赖；与 ZENdian 既有命名空间隔离、只桌面加载 | 插件启停/重载无泄漏，Claudian 禁用/未安装仍可打开 Bore view；Android 不 import Node/CLI/AI |
| M1.2 Providers | 保留 Claude Code、Codex、Antigravity、DeepSeek Harness、Grok Build、OpenCode、Pi 等上游已支持适配器；模型发现/别名、推理强度、配置/Profile、CLI 路径检测、环境变量、认证、连接质量和真实 capability；按平台/Provider 隐藏不可用控件 | 不重复独立接入；多 Provider 配置读写、检测失败/切换行为与上游一致；无硬编码“所有模型均支持” |
| M1.2b 一级设置大类 | 将 Claudian 现有成熟设置整体平迁到 ZENdian 设置的独立一级「般若」；原第三方兼容不再承载 Bore 主配置。首版保持配置项、行为和认证路径，不做全面 UI 重写 | 在 ZENdian 设置打开般若即可配置实际 Provider/CLI/模型/Profile/MCP/Skills/权限，修改后正确生效、重启可恢复、敏感字段不泄露；Android 隐藏 |
| M1.3 Chat / Session | 原生流式消息、历史/恢复、新会话/标签、搜索/改名/置顶/归档、队列、取消、后台、子 Agent、跨会话受控通信；保留工具卡与交互询问 | 2 个同时活动会话独立；取消只影响一个 run；恢复真实 session；工具状态和错误可回看 |
| M1.4 工具和渲染 | @ 文件/选区/附件/会话，/ 命令与 Skills，MCP 连接/配置，基本读/搜/写/终端/代码执行、选区 diff、Markdown/LaTeX/代码/表格/引用/图片/Mermaid、图表/计算器/动态组件能力按适配器可用性接入 | 基本 Agent 能在受控合成示例中完成多步骤读/搜、建议、用户授权修改；无安全边界绕过；引用位置和 tool receipt 对应 |
| M1.5 权限与状态 | 保留 Claudian 已成熟的 Provider 对应权限模式和菜单、上下文用量、耗时/真实 usage、步骤、风险、停止；需要明确授权的操作由执行层校验 | 只读/审批/受限自动区分，取消/错误/拒绝/文件冲突均 fail closed；未知 usage 标为未知而非编造 |
| M1.6 保留成熟 UI | 直接移植原底部 composer、tab badge、popover、历史、定时入口、工具卡片、等待趣味文案。只做必要命名、host适配，不做大规模美化 | 与原截图基本交互一致，可拖动窄窗，不因 UI 设计卡住功能验收 |

阶段产物：构建通过、真实 Obsidian 桌面测试仓库打开，Claudian 不安装也可使用。初轮没有配置真实 Provider 可以标为未验证，mock 测试不能伪装成真实功能；如果有真实授权的最小校验才运行，记明模型/有效成本。在新框架未通过前，不贸然删除旧接入。

**说明：**原生 Project 功能的项目范围语义、会话归属和过滤保留，但不导入一套新的业务项目实体；M1 可以仅保留过渡性的接口/适配 mock，M2 一次替换成正式 ZENdian 数据。原 Claudian 复杂项目创建/布局管理等重复业务入口不能在最终产品出现。Side chat、分叉/回滚、多窗格等次要高级场景可在主流程通过后逐项回归；不以牺牲成熟有价值能力作为“轻量化”。

### M2：项目体系及统一业务操作适配（定向改造核心）
- 维护一个 `ProjectScope`：`{kind:'vault'}`（不选项目/通用）或 `{kind:'project',projectId:stableId}`。只用 ZENdian 现有项目数据；不另建 Project 数据库、记忆或创建项目入口。Bore 选择项目/当前文件自动关联直接从工作台读取，未绑定为空则 vault；后台管家默认 vault。启动 run 后固定 scope+授权快照；切换 UI 不改变已在执行 run 的范围。新会话可跟随当前工作台，已有会话归属固定，跨项目明确用户选择。同名/重命名/移动/删除项目以稳定 ID 和版本隔离。
- Scope、风险权限和 Provider 权限不是一个概念；vault scope 允许经授权的全仓库检索，不自动授予批量写入/删除/外发/终端。后台 Profile 默认只读；低风险写入白名单必须显式设定动作类别、projectId/范围、预算、时限、数量；其余审批。即使原 Provider 的“Accept edits/YOLO”也不能绕过 ZENdian gateway 操作的安全规则或平台约束。
- 内置 Agent、定时管家及外部 MCP 同一 ProjectGateway，禁止平行任务写入；读取采用已有 ZENdian snapshot/record/task 服务。优先检查并完成中断的共享协议（task-flow setCompletion、project-records context/atomic handoff、zendian-api getStewardContext），补充 MCP 可见工具及测试，而非任意替换原实现。
- 建议统一工具契约（以实际现有命名兼容为准）：`listProjects`、`getProjectSnapshot(projectId)`、`listTasks`、`getTask`、`getStewardContext`、`searchNotes`、`queryProjectMemory`；数据返回 projectId、sourceRevision、sourcePath+heading/taskId/时间、状态；源失效提示。
- 改写 via `previewProjectChange`/ `commitProjectChange`：结构化 action、changeId/expectedRevision/idempotencyKey、diff、目标/影响、权限、引用。审批回执一次，原子提交，失败可核查、不覆盖版本冲突，不重复写；必要时原任务服务和 Markdown 结构同步。Undo 仅在原版本和回执可验证，冲突不伪造撤销成功。拒绝、取消、外部文件新变化后重新预览。
- @ 引用增补 ZENdian 项目、任务、里程碑、记忆（显式选择内容），不默认全文件/全仓库。真实 run 只拉相关片段。外部 MCP 的 scope、token、权限、回执遵循同一规则；敏感配置/历史不得出现在普通文件、模型输入或日志。
- 验收：两个同名项目，移动/重命名/删除、跨项目 scope、版本冲突/重复点击/撤销、任务勾选/新增、源引用精确、内置和外部 MCP 对同一项目测试数据一致；在模拟 vault 运行写入，原项目数据不污染。
- 若现有 direct API 尚有旧功能调用，迁移到成熟 Provider 结构，双方都不启动重复调度器。保留旧配置迁移回退路径但不保留旧独立 AI 接入 UI。

### M3：持久共享记忆、运营与成本（Bore 智能管家的产品价值）
**事实源**：ZENdian project/task/milestone/note/workMemory；不是模型输出，不是完整聊天日志。Bore 可读写候选记录、经授权的用户决策和任务更新；同一项目内对话/外部 MCP/后台共同读取。无选中项目的通用会话按授权查看全仓库小索引，只按需深入相关项目。
- 记忆项建议字段：memoryId, projectId, kind（fact/decision/work-receipt/observation）, content, provenance, sourceRevision, updatedAt, status(user-confirmed/candidate/expired), expiresAt。Markdown 最新源优先，用户可查询来源/纠错/删除/标记过期。候选观察不当已确认事实；原对话 history/sessionId 单独保留。沿用和扩展已有 workMemory，避免单独记忆数据库制造冲突。
- 检索：显式 @ → 当前任务/项目快照 → 高价值匹配记忆/证据 → 相关笔记片段 → 必要全文。优先本地结构化数据、相关哈希和范围过滤，避免重复读全文、整库 embeddings 或无限 prompt。上下文/用量有 provider telemetry 接实际值，缺失时显式估计/未知。
- 复用 Claudian schedule 基础：一次/间隔/每天/星期、立即运行、暂停、编辑、同/独立会话、Profile/模型/设备时区、错过窗口和 busy queue；必要时按项目 ID 适配。`scheduleId+plannedAt` 幂等，设备级锁，Mac/Windows 不重复运行；若不能可靠共享锁默认只有指定设备调度。应用打开且设备在线才运行，休眠/关闭错过记录可查，不让积压无限重跑。
- 预设管家（默认通用）：每天晨检/可选收尾/周报，用户定义 Profile、频率、scope、预算和推送阈值。流程：触发→本地 mtime/size/hash+关键链接变更→筛意义→无变化 0 模型调用（记录并静默）→有变化最小快照/模型与预算 gate→批量分析→有证据建议→排序/去重/过期→只推重要变化→如需改数据进入审批→记录回执更新 cursor。
- 管家总结包含“建议先进入哪个项目、原因、重要风险、进展证据、下步动作”。主页推荐不抢主区；动态消息内容以主结论/行动为主，不重复输出所有统计或日志。项目内则使用 scoped 动态/会话分析具体进度、阻塞、建议和任务安排。
- 推荐对象建议：recommendationId, projectId, kind, priority, title, reason, actions[], evidence[], generatedAt, sourceRevision, expiry, feedback, fingerprint。用户可以已读/进入项目/展开交流/忽略/稍后；相同 fingerprint 合并，不刷屏；新的证据才再次出现。项目进度来自业务数据，不用模型猜百分比。
- 预算：日/每次/后台与交互分开；用于执行限制的 client estimate 明确不是实际计费，真实 usage 从 Provider；本地规则缓存、短时间变动合并、按项目增量、最少 relevant snippets、批量推理、按需求选低成本 Profile、单 flight、并发限制、退避，超预算明确停止不悄悄换模型。错误/额度/权限不可无休止重试。
- 运行记录：runId、parentRunId、sessionId、scheduleId、projectScope、model/provider、开始/结束、事件序号、所读证据、权限、usage或未知、工具回执、审批/取消/失败/错过/无变化。管家动态是结论收件箱，run ledger 是可查历史，不能用后台过程刷聊天。跨会话和子 Agent 继承 scope、授权、预算；父取消传递给子，已提交结果有独立回执。
- 验收：无变化的完整 scheduler 流程实际 provider call count=0；一个重要变化只推一次；反馈不重复提醒；跨设备、防并发重复、错过、暂停/恢复、预算、失败限额、数据过期/记忆修改重要路径、后台审批不自动写。

### M4：交互风格精修、组件与可用性（M1–M3 实测通过后）
使用用户提供的五张 Claudian 样式参考，v0.2 原型“底部操作”作为功能/交互参考，不照 HTML 重写上游成熟组件。UI 使用现有 ZENdian / Obsidian theme variables、山隐主题、原笔记 renderer 与中文；不做额外管理台。

- 空会话：居中“般若 Bore”、短问候和关联内容，小而克制。默认无长卡片、无顶栏模型/权限/项目、无四重持久导航。无需重新设计工作台。
- 底部 nav：左原会话 tabs/badges（可横向滚）；右管家动态铃铛+未读数（新增小入口）、新标签、新对话、定时任务、历史；运行/错误/待审批/未读使用原会话标记。状态含真实用途，空闲时不占用长期空间。运行中可转后台继续新会话。
- 输入：原 @ 文件/选区/附件/项目/任务/记忆、/ 指令和 Skills、队列、发送/停止；框内底部 Provider/模型、推理强度滑杆、context usage gauge、权限菜单；模态菜单向上浮出，保留 Claudian 行为，窄时模型文本截断。
- 输入框下方无边框 info row：当前项目/整个仓库、关联内容，启动后固定 projectId；必要时短状态。顶端不再安排重复信息。设置通过 ZENdian 设置的独立一级「般若」分类进入，历史/模型菜单可跳转；整个原设置先保持功能，M4 才调整结构、汉化与统一风格。
- 动态铃铛仅按需打开，同一正文区域像管家主动消息（时间、结论、来源、进入项目/展开聊天/稍后），不要做大面积固定卡片。点击展开带 projectId/evidence 到会话；运行记录从历史、定时、usage 进入；不新增顶部大标签。自动任务在原日历入口完成全部操作。
- 工具卡折叠、进度、错误、取消、子 Agent、趣味文案按实际 run 事件展示。等待中文文案保留并项目化，可关闭。原 Markdown 渲染（LaTeX、代码、Mermaid、引用、表格）适配窄栏体量，以笔记样式统一。按需交互图表、计算器、动态组件（声明式/沙盒，禁止任意执行不可信脚本），选区 diff 采用原成熟机制。图表/组件插入笔记先预览，可编辑、可移植。
- 源码锚点（本地 2.3.65 调研，迁移前核对官方 2.3.66）：`src/features/chat/composer/toolbar/InputToolbar.ts` 原布局 ModelSelector → ContextUsageMeter → PermissionToggle；`ComposerInfoRow.ts` input 下项目与关联；`src/features/chat/tabs/TabBar.ts` 会话状态；`src/style/components/input.css` nav/input/queue；`src/style/components/tabs.css`；`src/style/toolbar/model-selector.css` 与 `permission-toggle.css`；histories/scheduled-list 复用。不要用另写的 HTML prototype 替换这些。
- 视觉验收：真实 Obsidian macOS/Windows 窄栏 320–550px，浅色/深色主题、山隐、中文字号、键盘输入法、超长模型名、菜单定位、标签溢出、空态、工具状态、审批冲突、动效与可访问性。手机仅原工作台与任务。

### M5：整体验收、旧实现退役、测试仓库交付
- 验证真实插件构建、单元/集成/冒烟，使用用户真正的交互入口和合成测试项目：不安装 Claudian；可打开新会话、设置 Provider、模型选择、查询、@ 文件/任务、工具/Skills/MCP、审批、取消、子 Agent、后台、历史、定时零调用、跨会话、记忆共享。
- 未授权模型调用/真实个人文件保护；可用设备真实入口核验；未测 Windows/实际 Provider/Android 明确标注而非虚假通过。Android 确认无额外 AI UI/import/runtime/model call，正常项目管理。
- 验证原项目主界面、任务甘特、笔记/同步/数据完整性，不因功能开发删除原工作台。
- 旧 direct 独立 AI 配置完成迁移、停止双运行路径；回滚版本可恢复，保留已存业务数据；不要把 secret 列入 logs 或 commit。
- 用户先前已要求构建更新到测试仓库：只更新已确定的测试插件位置，先备份、校验产物 hash/版本、重载验证；不能将半成品覆盖生产 vault 或对外发布。不得擅自更换分支、重写历史。
- 每一阶段都有便于继续的 checkpoint 与测试结果。若额度/阻塞，保存工作、报告具体剩余和下一步；遇到可逆问题自行解决。没有真实完成证据不得宣布完成。

## 四、工程设计与质量检查表
| 测试 | 验收 |
|---|---|
| 安装/卸载/重载 | 无 Claudian 依赖；监听器、进程、runtime clean-up；仅桌面懒加载 |
| 现有项目体系 | 项目稳定 ID，无重复项目库；vault 通用，项目隔离，已有会话 scope 固定 |
| Agent 生命周期 | 流式、有序事件、工具卡、子 Agent、异步队列、多会话、取消、安全恢复；事件/结果不串会话 |
| Provider | 官方配置、认证/CLI 检测失败、unsupported 模型、断流、rate limit、无真实授权时禁请求 |
| 许可与变更 | 不可信工具内容不能越权；项目 scope、权限不混；审批幂等/拒绝/过期/冲突/回执/撤销 |
| 通用与定时 | 管家 vault scope 默认只读；0 call 无变化，锁、resume、预算、反馈、错过、终止 |
| 记忆 | 用户确认的决策与候选观察区分、访问范围/版本/来源、过期及忘记、外部 MCP 同一 API |
| UI | 原 Claudian 交互下移、山隐和笔记渲染、宿主窄窗、深浅、中文、错误/空态 |
| 兼容性 | Android 不加载 AI，现有项目/任务/甘特/笔记不退化；测试仓库可回滚 |

## 五、Codex 执行指令（开始即按此跑）
先以只读检查恢复实际现场并把本稿及迁移矩阵写入项目文档（不得添加私密内部工具、密钥或个人资料）。锁定 upstream 版本；建立第一条最小可用的完整 Agent 骨架，不再围绕原独立 AI 冗余做补丁。按里程碑小批实施，每步测试并保留可回滚 checkpoint；遇到可逆障碍自行解决，不以“给个建议”或“已规划”结束。若实际现有半成品阻塞 M1，先收敛完成最小兼容步骤，不能大规模重写。范围保持为已经确认的 Bore 产品，不开始其它项目。优先功能验证，不能先重做 UI。

**本轮关键交付**：M0 基线文档＋M1 真实可加载、独立运行的内建 Agent 骨架及首批保留功能验收；继续推进 M2/M3 后再 M4，不跳级。若单轮受限，明确实际已完成哪些模块、方法/测试、精确下一步，不以“已移植全部”代替证据。使用 ZENdian 现有会话；模型 6.3 Astra，Low。后续只有已有确认授权范围内的工作才能续跑，不另开任务。

## 六、参考资料
- Claudian 2.3.66：[官方发布](https://github.com/YishenTu/claudian/releases/tag/2.3.66)、[源仓库](https://github.com/YishenTu/claudian)
- [Scheduled Tasks](https://github.com/YishenTu/claudian/blob/2.3.66/docs/scheduled-tasks.md)、[Cross-session](https://github.com/YishenTu/claudian/blob/2.3.66/docs/cross-session-messaging.md)、[Profiles](https://github.com/YishenTu/claudian/blob/2.3.66/docs/profiles.md)
- 已交付 v0.2 交互原型仅为布局参考；以此开发总纲及实际 Claudian 组件为准。
