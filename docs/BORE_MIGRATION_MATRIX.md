# Bore 迁移矩阵

[官方 2.3.66](https://github.com/YishenTu/claudian/releases/tag/2.3.66) 标签 841e4062b8916c10aaf69a6a76daf3129675476d → 87895db4da8c1767292fbe7f982b9751bdea19be。../Claudian 是无 Git 元数据的 2.3.65 副本。diff -qr 排除 .DS_Store 后有 94 行差异，包括 Provider 设置、Profile、Skills 编辑、Codex/OpenCode 会话工具。以正式标签为准。vendor/bore 保留同路径源码及 MIT © 2025 Yishen Tu，独立构建，禁止复制到上游插件目录。

|上游路径（相对 vendor/bore）|接入与边界|验收范围|
|---|---|---|
|src/main.ts、app/startup、composition|由 ZENdian 管理子组件生命周期，独立 view 与存储|M1 桌面启停|
|src/features/settings、agent-skills、app/profiles|宿主一级般若挂载原面板|M1 设置切换与恢复|
|src/providers、core/process|原 CLI、模型与权限实现，SDK 及 MCP 依赖见 package.json|M1 未批准真实调用|
|src/features/chat/{composer,tabs,conversation,execution,rendering,session-messaging}、src/style|原组件与 CSS，CodeMirror/Obsidian 由宿主提供，Chart.js 用于组件|M1 入口与交互|
|src/features/chat/projects、app/projects|禁用独立创建，待接 projectId|M2|
|src/features/chat/scheduled、core/session-tools|保留上游实现，待接业务权限与预算|M3|

构建工具保留 SDK import.meta、静态资源压缩及 Electron timer 处理。上游 bun.lock 作为比对基准。发布前须核对依赖许可及运行时分发条件。

## 构建与许可

首次构建在根目录安装原依赖，另执行 `npm ci --prefix vendor/bore --ignore-scripts`。上游要求 Node 24，本次本机 Node 26.15.1 有 engines 警告。锁文件为本次 npm 解析结果，未声称与 Bun 全树相同。独立检查用 `cd vendor/bore && node_modules/.bin/tsc --noEmit`。根目录 npm run build 使用原 SDK 适配和资源插件，在 main.js 尾部封装桌面工厂，移动端不执行。样式与标识符在构建时将 claudian- 前缀替换为 zendian-bore-，需继续回归 Pi 命令、组件与外部互操作。修改 vendor 源码后需重新构建。

直接依赖核对自 package-lock.json。CodeMirror commands/state/view 6.10.0/6.5.0/6.38.6、Lezer Markdown 1.7.2、MCP SDK 1.32.3、Chart.js 4.6.3、cross-spawn 7.1.2、jsonc-parser 3.3.1、ws 8.23.1 为 MIT，yaml 2.9.0 为 ISC。Claude Agent SDK 0.3.322 单独受 Anthropic 条款约束，不能按上游 MIT 处理。声明见 vendor/bore/THIRD_PARTY_NOTICES.md。未对外发布。

## M1 隔离测试与 M2 项目读取

|实际代码|变更与证据|
|---|---|
|vendor/bore/tests、vitest.config.mts|取上游 2.3.66 的 13 组会话、输入、DOM、执行与 Codex 协议测试，连同依赖的模拟宿主、传输和 fixtures。调整会话工具测试以显式进入有效运行。新增 bore.test.ts 与 bore.bundle.smoke.ts。|
|src/main.ts、vendor/bore/src/app/startup/ApplicationStartup.ts、app/storage/SharedStorageService.ts|宿主注入受权的项目列表与 getStewardContext。移除独立 ProjectStore 初始化和读取。根据项目主页、权限、活动窗口变化刷新投影。|
|vendor/bore/src/app/projects/ProjectService.ts、app/conversations/ConversationRepository.ts|仅缓存稳定 ID 与展示所需字段。同名补路径，重复 ID 不开放，拒绝无效 ID 创建会话。旧项目和独立记忆的写方法均拒绝。|
|vendor/bore/src/features/chat/input/MainTurnExecution.ts、execution/ChatExecutionCoordinator.ts、session-messaging/SessionMessagingService.ts|主会话提交锁定范围。交给 Provider 前开启工具，结束、异常或取消时失效。项目会话不开放全库调度工具，跨项目会话读写受限。|
|vendor/bore/src/core/session-tools、core/prompt/projectPrompt.ts|新增无参数项目接力读取，沿用原工具策略和 JSON-RPC 分发。移除提示中另建或改写项目记忆文件的指示。|
|scripts/check-steward-desktop.mjs|通过 Obsidian CLI 对临时同名项目比较外部 MCP 和内建会话工具端口，回收样本。此处模拟进入运行，真实输入控制器链路另由 CLI 的 FakeSession 测试。|

新环境先执行根目录 npm ci 及 npm ci --prefix vendor/bore --ignore-scripts。npm run check 已包含 check:bore。构建之后单独执行 npm run check:bore:bundle。构建工作流同步补上 Node 24 和 vendor 安装步骤，没有触发发布。

## M2 写入层

- 宿主 src/services/bore-project-gateway.ts 固定目标及权限版本，src/services/zendian-api.ts 与 project-records.ts 共用项目记录事务，src/ui/confirm-modal.ts 接受取消信号。
- vendor/bore/src/core/session-tools 与 features/chat/session-messaging 复用统一工具分发。项目变更只在交互运行期间有效，按运行对象隔离草案。多 Provider 共用的上游 schema 只支持简单标量，故用 changesJson 承载记录数组，解析后再走宿主字段白名单。
- vendor/bore/tests/integration/bore.write.test.ts 使用实际 ZENdian API 及模拟 Vault。scripts/check-steward-desktop.mjs 额外验证真实弹窗关闭和未写入。未验收真实模型、完整 Native CLI 权限边界或成功批准真实库写入。

## M3 本机只读巡检

- vendor/bore/src/app/projects/StewardPatrol.ts 复用 RepeatRule 和 contentDigest，vendor/bore/src/main.ts 注册立即、历史、启用、暂停命令。src/services/bore-project-gateway.ts 复核全库项目读取授权，具有笔记读取授权时才调用已有日程汇总。无 Provider 路径，模型预算为零。
- 每小时可选，默认关闭。按日期和 .home 路径、大小、修改时间摘要跳过重复汇总，不检测保留时间与大小的原位改写。记录最近 48 次状态和可用计数。仅运行中定时器延迟超过十分钟记录漏跑，应用关闭期间无补记。单实例去重，尚无跨设备锁、模型预算调度和主动推送。
- vendor/bore/tests/integration/bore.patrol.test.ts 模拟时钟回归。真实桌面仅核对命令注册和关闭状态。

- M3 管家动态入口由 features/chat/ClaudianView.ts 复用 navActionsEl，main.ts 复用巡检记录通知。宿主 bore-project-gateway.ts 从 getAgenda.decision 选取稳定 ID 和协调标志，StewardPatrol.currentFocus 复核权限与摘要。验证见 bore.patrol.test.ts 及 scripts/check-bore-desktop.mjs。

## M3 反馈与权限回归

- StewardPatrol 复用 RepeatRule 与 contentDigest。按日期和项目内容集跳过无变化日程，推荐只保留一个，读取时复核目标。状态使用设备本地存储，最近 48 条运行、48 个反馈指纹。已读、稍后、忽略不改项目文件。旧版按 mtime/size 调度的描述只适用于早期构建。
- src/services/bore-project-gateway.ts、src/homepage/services/ProjectRegistry.ts 共用宿主项目授权及身份检查，任务或里程碑可定位原项目。scripts/check-bore-navigation-desktop.mjs 使用真实窗口和临时同名项目，推荐选择和权限撤销使用局部模拟。vendor/bore/tests/integration/bore.patrol.test.ts 验证重启、时钟、同时间戳变化和反馈。
- SessionMessagingService 和 ScheduledMessages 共同阻止自动运行。外部插件客户端的模拟拒绝见 bore.write.test.ts。真实 CLI 登录、原生工具安全沙箱、跨设备分布式锁未验收。

## M4 首批宿主适配

- vendor/bore/src/main.ts 的铃铛与命令使用同一个 StewardPatrol，本机间隔及恢复沿用 RepeatRule。vendor/bore/src/style/components/messages.css 由上游样式入口打包至桌面工厂，使用宿主字体、行高及山隐文字变量。
- src/types/settings.types.ts 中 aiBridge.legacyBriefEnabled 默认 false。AiBridgePanel 提供明确的回退开关，HomepageView 和 ProjectConsoleView 仅在开启后展示旧 AI 分析，原普通日程、任务、项目快照与 workMemory 保留。

## M4 / M5 桌面工具边界与发布门槛（12-28 19:35）

入口为 ChatExecutionCoordinator → core/execution/borePolicy.ts → 各适配器 → invokeSessionTool。权限菜单只收窄当前会话，重载后按宿主上限重新计算，不改 Provider 用户配置。涉及业务写入仍须走网关预览、核对版本及审批。下表是适配器实施范围，七个设置入口不代表七个服务已连通。

|路径|当前约束|证据与缺口|
|---|---|---|
|Claude|手动审批、严格 MCP，项目禁原生文件工具，通用会话仅逐次询问读取；阻止 shell、外部工具和子代理|实际 hook 合成请求，未接真实 SDK 服务|
|Codex|请求只读、禁网络和提权、关闭 shell 等能力，核对线程回执，不符不启动 turn|模拟进程协议正反例。只读可覆盖项目外路径，未证明本机配置及预授权 MCP 被隔离|
|Pi|启动参数限制工具名或关闭工具|未实测 CLI 对参数及扩展的执行|
|Grok、Antigravity|拒绝非会话工具的 ACP 权限请求|不能保证每个动作均触发回调|
|DeepSeek、OpenCode|宿主仅对话，关闭会话工具|旧历史兼容及服务端行为待测|
|侧聊、后台|侧聊被动，关闭自动标题等附带请求，后台模型仍停用|手动发送及主动附加材料仍可能交给所选服务|

**发布前阻断项**：逐提供方在空配置和含预授权工具的隔离配置下检查原生读写、网络、扩展、子代理及取消。先用本地替身监测实际文件与网络副作用。不能验证的通道不得用于无人值守。项目权限只约束经过网关的操作。补无 Claudian 安装的独立桌面、Windows、Android 实机和山隐主题切换。真实认证与模型请求另行授权。

**升级与恢复**：仅测试库，保留原 manifest、data.json、会话、权限和 .home。升级前分别备份三个产物、比对目标路径，升级后逐一核对 SHA-256，再重载并验证设置、导航及取消。回滚时停用测试插件，将本批备份中的 main.js、styles.css、zendian-mcp.mjs 一起还原，比对后重载。临时备份可能被系统清理。旧接入仅保留兼容设置回退，切换前停止当前执行，禁止并行调度，不清空旧凭据。尚未演练实际降级。

## 19:40 产品修订（覆盖此前空顶栏与铃铛定位）

|模块|已接入|下一验收门槛|
|---|---|---|
|顶部任务汇总|ClaudianView → Overview → boreProjectGateway.overview；授权后按稳定 ID 或全库非归档项目读任务，点击展开刷新，分钟级更新|实机项目切换与撤权；大库改为任务事件驱动失效，区分不可用原因|
|空会话建议|原 welcome 内挂载本地建议，过滤等待、依赖和未来计划，按到期日及优先级排序；已有正文不占位|加入带源版本的证据与项目直达；同名项目明确标注；真实用户主动授权前不做模型总结|
|智能管家|顶部文字与原铃铛均可进入原巡检动态，仅为过渡|在会话存储中标记唯一 Bot 身份，复用原标签与消息渲染。先用本地命令回答今日行动、阻塞及进度；切换专业会话不得混入历史。事件消息去重、未读、撤权和历史恢复均需验证|
|设置|保留现有一级般若与原设置，尚未重排|盘点原四页字段到基础、模型、工具权限、会话、管家运营、高级六组；先在原生设置容器复用行组件，验证配置读写、切换和重载，避免并行设置源|

## 12-28 23:39 批准版 → 12-29 00:04 交付状态

|参考|实现与事实源|验证与后续|
|---|---|---|
|sidebar demo / expanded|Overview、WelcomeRenderer、bore-project-gateway；projectDecision 复用 planWeek。中文按本地日期、用户称呼、节日和时段问候。机器人替换铃铛。HomepageView 重复卡只在旧版回退时出现|真实桌面唯一入口与七日展开，合成明暗 DOM 和冻结日期通过。规则优先，无模型生成建议|
|steward demo|StewardChat 本机独立会话，vault 本地存储键 zendian:bore:steward-chat:v1。仅存最近 12 次提问类别和时间，重读项目生成答案。今日、阻塞、进度三类本地查询。最近巡检摘要及巡检入口复用 StewardPatrol|实际任务点击→专门草稿→返回管家已测。测试中仅替换管家数据投影与持久化为合成样本。完整历史消息、自动日报事件流、风险逐项展开、独立受控模型执行仍待接入|
|任务引用|action.validate 核对授权、项目 ID/路径、任务内容和 mtime，并查 getStewardContext。项目草稿 selectExplicit(null)，只预填稳定 ID、任务 ID、版本，不触发发送|桌面验草稿，FakeSession 验发送与会话工具，两者分别验证。原生 CLI 扩展或预授权 MCP 的强隔离未证实|
|settings native|宿主 renderPageHeader 与七项 zd-settings-subtab，ProviderSwitchboard 原行为改用 select。ClaudianSettings 延迟挂载，StewardSettings 复用 Setting、Toggle、Dropdown、组卡与本机账本|显示组及巡检组支持恢复。保留配置、环境和密钥；未做服务商配置整组清空。各 Provider 的高级折叠、恢复、长名称和所有嵌套编辑器需继续验收。管家授权仅展示当前状态，不修改授权。后台模型停用，未提供虚拟预算开关|

### 2026-12-29 原生会话修订

| 范围 | 实现及证据 | 待验 |
|---|---|---|
| 管家身份 | StewardChat、ClaudianView、ConversationRepository 保存 boreKind，复用原生 tab、composer 与消息流。桌面重载身份一致 | 有消息的整机重载回放 |
| 上下文 | MainTurnExecution、ChatExecutionCoordinator、bore-project-gateway 约束全库摘要和项目操作。FakeSideBackend 与 FakeSession 覆盖自然语言、工具、流和隔离 | 各真实 Provider 原生工具与系统边界 |
| 右栏与设置 | Overview、messages.css、ProviderSwitchboard。实机 12 个右栏空态及两页设置截图 | 流式长消息、工具卡全尺寸截图，余下设置页视觉复核 |
| 巡检 | 原账本在会话内展开，本地日程按权限生成 | 按事件 ID 去重并在历史中保留经授权的简报卡 |
