# Bore 交接

M0 · 2026-12-28。原 checkout 保留 29 个已修改文件和未跟踪的服务、样式配套、文档、Skill、MCP、artifacts 与 generated_images。未切分支。接手时项目记录、任务完成与 API 的 context/组合写入已在工作树，npm run check 与 npm run build 通过，MCP 尚未暴露新版组合参数，未作闭环验收。旧独立通道未删除。测试库原始项目记录写入关闭。只备份及替换 Zendian_test 插件构建文件，回滚复制备份后重载，不改配置和历史。

## M1 首批与 M2 接力接口

- 源码与构建入口见迁移矩阵。独立子组件跟随宿主加载和卸载，Bore 使用 .zendian-bore，未导入既有 Claudian 会话、配置和密钥。移除会话管理器两处新建项目入口。上游项目服务仍为过渡实现，未绑定业务项目。旧独立 API 暂留，未开启或代发请求。
- 真实 macOS Zendian_test 通过设置一级分类和命令打开右窗。两次重载后有 10 个命令、一个输入框。General / Providers / Profiles / Skills 可见，七个 Provider 名称可见。字号从 100 到 105，重载确认 105 后恢复 100。复测 node scripts/check-bore-desktop.mjs。测试时原 Claudian 已有打开的视图，未关闭，不能据此认定无安装场景通过。
- 运行态最初拒绝管理项目，重载后读取已有磁盘授权为允许管理项目及读取笔记，未改授权。node scripts/check-steward-desktop.mjs 真实 CLI 两个同名样本：独立进程读取、身份拒绝、受阻排除、私有备注排除、只读拒写和组合预览通过，样本已回收。提交、撤权、幂等和新会话读取已确认结果仅在 check-ai-bridge 模拟 Vault 中通过。内建聊天尚未连接 ProjectGateway。
- npm run check、npm run build、独立 vendor TypeScript、git diff --check 通过。没有发送真实模型提示，未验证登录、流式、工具执行、安全审批、取消、跨会话恢复、调度、Windows 或 Android。本次未创建 Git 提交，避免夹带原有改动。
- 仅部署测试库三件产物，未更新 manifest（测试库显示 V4.0.04，源码为 5.0.01 preview）。临时回滚目录 /tmp/zd-bore-prev-1228。SHA-256 如下。
9b4cc8112ca3c366bfcdfe913b099eb0637ae0c8b2d64dfe1a2125e07e8c1616  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

下一步在无 Claudian 的隔离测试环境跑同一桌面脚本，接本地假 Provider 验证两标签流式、单独取消、恢复与拒绝，再替换上游 ProjectService 为稳定 projectId 适配器。未完成安全门控前不要把通用 Agent 当作可无人值守的管家。

## 2026-12-28 14:15 · M1 CLI 回归与 M2 只读接力

- 已部署 Zendian_test，覆盖前备份 /private/tmp/zd-m1-rollback-7JfRgk（临时目录，含旧三件产物及 manifest）。回滚时仅恢复 main.js、styles.css、zendian-mcp.mjs 并重载 zendian。正式库、原 Claudian、配置和历史未替换。保留当前工作树，未发布。
- npm run check 通过，含 Bore 源码与测试类型检查、14 个文件 620 项测试。npm run build、npm run check:bore:bundle、git diff --check 均通过。构建后逐件 cmp 一致。无真实模型请求，未用真实密钥，未验证第三方认证、计费和实际模型响应。
- CLI 隔离层用无 Claudian 的模拟 Obsidian 和临时 Vault。生产 dist 工厂可注册并实例化 Bore view、卸载。源码实例可重新加载，保留字号、Codex 合成路径及响应设置和 Claude 提示选项。直接指定未启用的 Codex 为当前设置 Provider 会被上游归一化回 Claude，不能以此证明切换成功。两个并发输入控制器经真实执行协调器、FakeSession 和 MCP 分发读取各自项目，固定请求作用域，单独取消、跨项目拒绝、撤权和结束拒读通过。另有 TabManager、后台、恢复、错误、工具审批与 Codex 模拟传输回归。上述测试不等于在生产桌面中发送了消息。
- 尝试独立 macOS Obsidian 进程，临时配置未收到启动探针，已结束测试进程。真实桌面未安装 Claudian 的场景仍未验收。原测试库保留 Claudian，CLI 复验视图、输入框、四个设置分页、七个 Provider 名称。重载后首次曾无预期返回，无法确认原因，补充等待索引和诊断后连续两轮 node scripts/check-steward-desktop.mjs 通过。同名虚构项目、通用范围、内建端口与外部 MCP 的版本/行动/接力一致、拒绝越权和受阻排除均通过，样本已回收。
- M2 已取消独立项目存储与新增入口，仅使用现有 projectId。内建工具目前只读，项目变更预览与提交仍在外部 API。范围检查只覆盖项目工具与部分会话工具，尚不能约束每个 Provider 的原始 shell、文件、子代理及调度行为。勿启用无人值守项目写入。Android 和 Windows 未实测。
- 下一最小步骤：在内建会话工具中接同一 previewProjectChange / commitProjectChange，绑定不可替换的 projectId、版本和本轮授权，补撤权、取消后拒写、集中确认、幂等与真实回读对照。继续补全 Provider 工具边界及无 Claudian 桌面验收，不启动额外真实请求。

最终 SHA-256
e838671612dad23a758d6b519fa5ee67a63d2bb551df57e7d0e493ed21471ffc  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## 2026-12-28 14:49 · M2 内建组合写入

- 桌面用户主会话经 InputController、ChatExecutionCoordinator、SessionMessagingService 和 session MCP 进入宿主 boreProjectGateway。先读本轮版本，再预览 1–6 条记录及可选一个已完成任务，提交只认本轮 draftId。外部 MCP 不能拿着内建草案提交。弹窗取消、运行结束和 Vault.process 边界都校验授权。通用会话需先通过宿主项目选择器绑定项目，工具参数不能替代用户选择。
- CLI 的 15 个测试文件 629 项通过，含 9 项新增集成用例。FakeSession 使用实际宿主 API、模拟的双项目 Vault 与模拟审批。一次批准、重复回执、另一会话及外部 API 回读通过。拒绝、停止、撤权后再授权、撤任务权限、换项目、外部更新、写入前取消均不落盘。npm run check、npm run build、npm run check:bore:bundle、git diff --check 通过。
- 真实 Zendian_test 通过 CLI 重载。一次 reload 已生效但命令未退出，核对后仅清理该 CLI 进程。两次临时同名样本均显示一个真实审批框，模拟运行发送中止信号后弹窗关闭，版本、任务和决定未变，样本已回收。这里使用合成会话绑定，未发送模型请求，未在真实库点击批准。原 Claudian 未关闭。无 Claudian 独立桌面仍未验证。
- 自动会话创建、工具自动投递与原生定时发往 Provider 暂停，手动聊天和正在运行的前台会话转后台保留。无法据此保证手动 Provider 内原始文件、终端、子 Agent 都已沙箱化。未开放无人值守模型执行。测试库更新前备份 /private/tmp/zd-bore-m2-4Yccg1。未更新 manifest、配置及历史。
c3e84a145c94b69d60d32fed5110222827a80e63c6a5119c70484d2e6b84dd7f  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## M3 首批本机只读巡检及 M2 复验

- npm run check 通过，含 16 文件 632 项。npm run build、npm run check:bore:bundle（另 1 项）、git diff --check 通过。模拟时钟及合成仓库覆盖无变化、暂停、延迟、撤权、停止等，巡检不创建 Provider。
- 仅 Zendian_test 更新三个产物，备份 /private/tmp/zd-bore-m2-rLzIuV。CLI 返回 Reloaded: zendian，巡检实例存在，默认关闭，四个命令已注册。未启用测试库定时或扫描用户项目。check-steward-desktop 与 check-bore-desktop 通过，真实组合审批弹窗停止后关闭，临时同名项目未写入变更，样本已回收。般若输入框、四个标签、七个 Provider 选项可见。没有真实认证或推理。
- 独立临时 profile 启动日志可见 app.js，未收到探针事件，调试管道也无回执。现有实例 Claudian 仍启用。下一步在可确认首次启动状态的独立合成库检查插件加载与重载，不以模拟结果代替。继续验证 Provider 原生工具权限前保持无人值守模型执行关闭。
- SHA-256
34e78e211b4c1a475a9382b85c88080a32e47a8c43bd2691a528857a8c233a90  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## M3 15:00 底部管家动态

- ClaudianView 原输入区导航新增铃铛，点击复用本机巡检通知，显示开关、最近五次状态和最多一条日程建议。仅有效项目及任务 ID 可展示，协调项优先提示协调。相同证据只占一个位置，历史不复制建议。打开不会触发日程分析、模型调用或启用调度。已有建议展示前复核授权和 .home 元数据摘要。
- npm run check 16 文件 633 项、build、check:bore:bundle 1 项、git diff --check 通过。合成测试覆盖去重、源变动及撤权。Zendian_test CLI 重载后 scripts/check-bore-desktop.mjs 实际点击铃铛，通知可见，历史不变、定时关闭。未运行真实库巡检，未调用模型。仅更新测试插件三个产物，备份 /private/tmp/zd-bore-m3-wbMUhT。
- 下一步为建议提供经重新授权、核对稳定 ID 的项目跳转。目前只展示项目和任务 ID，无跳转、未读计数或反馈。原生 Provider 无人值守仍暂停。
7bcae65a1b6c9c11de477a3d795d91356dd03cdfa8cfef9c6cafa321caf1ad31  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## 15:09 中文优先

- i18n/constants.ts 和 app/settings/defaultSettings.ts 共享 zh-CN 默认值，沿用启动时加载已有 locale 的逻辑，不覆盖已有英文等设置。现有简体中文词典与英文键对照无缺项，不代表所有 Provider 原始错误均有翻译。开发总纲已同步。
- npm run check 16 文件 634 项通过。首次 71 项依赖英文文本的 DOM 断言失败，五组上游测试明确指定英文后保留原断言。bore.test.ts 验证初装、简中权限/工具/定时/错误、切换 en 并重启。新增文案断言后单独复跑 6 项通过。build、check:bore:bundle 初装中文及 git diff --check 通过。
- 仅 Zendian_test，备份 /private/tmp/zd-bore-zh-W7W5DG。CLI 重载后首次 150ms 通知断言失败，改用最长 2 秒轮询后真实点击通过。实际 zh-CN、4 个设置页签、7 个 Provider 选项、巡检关闭。只读复核 realclaudian 已安装但未加载，未更改其状态。未验证完全未安装的真实桌面环境。无模型请求。
- 下一步仅为有效建议添加项目只读跳转，点击时校验授权、稳定 ID、最新版本，失败时拒绝跳转。未读及反馈后续处理。
afebf39be7cc0db73f383318aa73ccb27c79ee8853c6c205d82caae10ef2df1b  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## 15:14 M3 建议只读跳转

- vendor/bore/src/main.ts 在有效建议通知中提供「进入项目」。StewardPatrol.navigation 捕获当次建议的授权、稳定项目 ID、任务 ID 和巡检源版本（日期、权限模式及 .home 路径/mtime/大小摘要）。经 src/main.ts、bore-project-gateway.ts 转到 ProjectRegistry.openRecommendation，逐次读取核对授权，唯一 ready 项目、未完成任务及摘要都匹配才打开新标签。不按名称匹配，不写业务数据。扫描有无法解析的主页时保守拒绝。保留大小和时间戳的外部改写无法仅靠摘要识别。
- bore.patrol.test.ts 合成同名项目，模拟工作区 openFile 验证正确目标、重复 ID、撤权、源更新及旧按钮失效，无 process 写入。npm run check 635 项、build、check:bore:bundle 1 项、git diff --check 通过。
- 仅 Zendian_test，备份 /private/tmp/zd-bore-nav-DFNn2K。CLI 重载后真实动态入口、中文、定时关闭、Claudian 未加载通过。未在实际库跑巡检或点击真实建议，零模型请求。下一步在独立合成桌面库验收实际按钮到控制台。
5fc3e10bcca05c8a72679b76194937e22c026247c52e94583fdb34c4e12e963c  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## 18:53 M3 内容识别、反馈和本机调度

- 仅获全库项目及笔记读取授权时读取项目 .home 内容并计算摘要，普通 Markdown 不参与摘要。无笔记读取授权时仅对比索引。路径、标题和文件正文不进入本机账本。内容未变跳过 getAgenda，无 Provider。沿用本机任务优先级，未选中任务时查找未完成且七天内或已过期的 timeline 里程碑。反馈保留最近 48 个证据指纹，支持已读、忽略及推迟一小时。推迟到期后重现于动态，未发系统通知。
- 命令面板支持 1/6/24 小时间隔，修改不自动启用。使用 Obsidian 本机存储、浏览器 Web Locks 和计划时隙去重。无 Web Locks 时仅同一 App 内互斥。未实现跨物理设备共享锁，默认每台设备均关闭。只有应用在运行时执行，未补记关闭期间的漏跑。
- check 638、build、bundle 1、diff --check 通过。Zendian_test 三产物已核对，main.js SHA-256 41dc4da6144fdbf697f870c562c9c12f7fd553b37c40ff680d224c3159decbb6，备份 /private/tmp/zd-bore-feedback-0sPOSc。
- scripts/check-bore-navigation-desktop.mjs 在 Zendian_test 以两份临时同名项目、内存巡检状态和合成日程推荐模拟输入，模拟撤权，不切换真实权限。首次探针误用通知元素消失判断，改为检查拒绝文案和控制台数量。真实铃铛和通知按钮点击、撤权与源修改拒绝、项目 B 控制台稳定 ID、两个文件内容与巡检历史不变通过，临时数据移入回收站。原控制台照常登记访问。未运行全库真实项目分析。

## 18:59 宿主权限与目标证据复核

- SessionMessagingService 对已获外部插件 API 使用权的调用方也阻止自动创建并发送、向会话投递文本、代答交互。保留打开草稿、纯停止和用户亲自发送，原计划投递和后台模型运行继续暂停。bore.write.test.ts 从 createClaudianAPI 做模拟拒绝回归。不能据此声称原生 shell、文件及子 Agent 已隔离。
- 巡检仅保留来源路径摘要和内容摘要。打开动态及反馈只复读对应项目主页，点击时再由项目注册表检查唯一性。源版本和权限均须匹配。命令面板、铃铛通过同一实现。
- check 638 项、build、bundle 1 项及 git diff --check 通过。仅更新 Zendian_test，备份 /private/tmp/zd-bore-guard-HrIL2V，main.js SHA-256 b416b17917d16c6b1e0c93342c3e17464d1fabf55939f91fc8f7cd06a9377f56。真实已读按钮点击改变合成内存状态，实际巡检仍关闭，未改真实账本。中文、入口、7 个 Provider 名称、撤权、过期、同名控制台、取消审批、外部 MCP 回读复验通过。
- 独立临时 HOME 和 user-data-dir 再试，独立进程出现 app.js 日志，没有插件事件。系统窗口定位只返回 Zendian_test，未操作信任选项。临时进程未正常退出，核对唯一 user-data-dir 和 PID 后仅结束该临时进程。真实桌面仅确认原 Claudian 未加载，完全未安装场景仍只有产物测试。

## 19:04 本机巡检恢复与底部操作

- M3 补充应用关闭后的单时段恢复。启用时或调整计划时记录起点，重开只核对最近一档。超过十分钟只写一条 missed，重载不重复，未启用不运行。仍未实现跨物理设备锁，无人值守模型保持停用。
- M4 仅做小范围接入。原铃铛通知可直接巡检、启停、设置间隔、看下次运行时间及已读/稍后/忽略。可用时只在显示阶段读取对应项目标题和任务或里程碑名称并过滤疑似凭据。沿用原会话和定时组件。问候和正文继承笔记字体、行高及山隐文字变量。桌面原简报、周 AI 规划及独立模型配置默认隐藏，可从兼容设置开启旧版回退，不迁移或清空历史、密钥和权限。
- 第一次下拉框探针在文字出现时未捕获控件，按实际通知 DOM 改为等待选择框。中间发布 2780482cd6e314679208449c996c1d296f3b53a1165431563154d28f06628f05，备份 /private/tmp/zd-bore-bottom-Ph8ebq。最后一次部署前备份 /private/tmp/zd-bore-resume-JjIk3n。回滚仅从对应备份还原 main.js、styles.css、zendian-mcp.mjs 到 Zendian_test 的同名插件目录并重载，不替换 manifest 或任何数据。
- npm run check 16 文件 640 项、npm run build、npm run check:bore:bundle 1 项、git diff --check 通过。新增模拟时钟恢复、真实业务 API 对合成同名任务排序和凭据过滤测试。CLI check-bore-desktop、check-bore-navigation-desktop、check-steward-desktop 均通过。真实铃铛出现 1/6/24 小时选项，定时仍关闭。合成输入下标题、已读、撤权、旧版本、项目 B 控制台及原文不变通过。测试库未发起真实模型请求，未修改用户授权。已回收临时项目。未验证真实 Provider、完全无 Claudian 的桌面、Windows/Android、跨设备、山隐全尺寸和明暗主题切换。下一步在可独立定位的合成桌面实例验收纯净安装与跨主题窄窗，保持原生工具边界审查独立于项目授权。
c184389324b20379be8e5ee0c1c9cef6b6446bf70753e6a784ddb583921d9d38  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

### 12-28 19:35 · M4 右窗与 M5 发布前检查（仅 Zendian_test）

- 适配器与工具白名单见迁移矩阵。bore.policy.test.ts、bore.write.test.ts、CodexExecutionBackend.protocol.test.ts 覆盖策略、模拟传输和网关审批；SessionRuntime.dom.test.ts 覆盖空白会话选择项目和启动后锁定。默认显示整个仓库、项目不可用单独提示。调整问候、长消息、工具卡和底栏缩窄。
- npm run check 通过（17 文件 645 项），npm run build、git diff --check 通过。npm run check:bore:bundle 2 项通过，含 jsdom 加载生产工厂及直接执行生产包平台条件，移动标记优先。未测 Android 实机。
- CLI 重载、check-bore-desktop、check-bore-navigation-desktop、check-steward-desktop 通过。测试库 Claudian 已安装未加载。合成同名项目、过期与撤权、跳转及取消无写入。实际右窗 409px。check-bore-layout-desktop.mjs 改取可见标签后复验，320/410/550px 明暗 DOM 副本横向溢出均 0。截图 /private/tmp/zd-bore-layout-iMUGmK/compare.png 为合成消息和工具状态，非真实模型交互。
- 仅测试库三产物与 dist 逐字节核对，回滚目录 /private/tmp/zd-bore-policy-TA4och。无真实模型调用。下一步优先验证预授权原生工具绕过回调的风险，详见矩阵，暂不发布。
a349c5e9f10d5aa753c2bed180767115cf1ecc771764113b050d36f1e2a5e57e  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

### 19:45 · 顶部任务进度和空会话建议首批

- 总纲 19:40 修订优先。新增 Overview.ts，沿用原欢迎区、底栏及管家动态。只读任务统计，按稳定 ID 隔离，当前推荐是本地规则。顶部智能管家为临时入口，独立 Bot、证据直达、设置六组尚未交付。
- npm run check 646 项通过，含同名项目、依赖过滤、撤权和无写入；build、bundle 2 项、git diff --check 通过。仅 Zendian_test 三产物已备份到 /private/tmp/zd-bore-overview-pF3li9 后替换并比对。无代理发起的真实模型请求。
- CLI 重载，真实右窗 409px，实测全库完成 5/24，点击可见待办 19、逾期 3、受阻 0，空会话有本地建议，固定管家入口与设置检查通过。后续有消息的会话中顶部宽 385px，欢迎区及建议宽 0。合成对照截图 CLI 超时，重试发现会话已有正文，未切换用户会话，未验收新版截图。上批截图不代表本版。
- 下一步从专属管家会话身份、独立历史和本地问答接入，详见迁移矩阵。后续空白会话可运行 node scripts/check-bore-layout-desktop.mjs --capture，确认遮罩完整后再展示。
76ce859371c84080701469d3eb2afa2c09a14f55abd2633eadfc94d33cd5db4b  dist/main.js
9151d1b15efa1de9a19ec73b90dbec48f0c97e84e933f2d25be39e1cb82e63cc  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

### 12-29 00:04 · 七页设置与独立管家

上轮 19:50 六页基线先在测试库验收，备份 /private/tmp/zd-bore-bot-vHCmS1。随后以 23:39 定稿覆盖临时方案。现有用户未提交工作全部保留，未提交未发布。

- 真实 Zendian_test 已重载至 e929371c 版本。七页、七个提供商选择项、唯一管家机器人、专业输入与管家输入互斥，原巡检入口可用。实测 501px 右窗，遮罩复制品 320/410/550px 明暗无横向溢出。截图 /private/tmp/zd-bore-layout-Daz4hB/compare.png 为合成布局。设置 588px 通用、会话、管家、高级和提供商实测无横溢出。Claudian 安装但未加载。
- node scripts/check-bore-navigation-desktop.mjs 通过。两同名合成项目，管家询问、点击任务、目标 B 原生草稿、返回管家，原巡检已读、撤权与旧版本拒绝及正确控制台，未改变项目内容；测试文件已移入回收站。桌面未发送；独立模拟传输断言请求不含另一任务或私密问题。新客户端 MCP 读回沿用此前回归，未将真实模型等同于模拟。
- 末批增加管家三组真实控件与显示组恢复，覆盖生产工厂渲染、周期重置、持久化与无调用。npm run check 18 文件 651 项通过；npm run build、npm run check:bore:bundle 两项、git diff --check 均通过。三个产物逐字节一致。测试库回滚路径 /private/tmp/zd-bore-bot-lAp0Gd。检查到测试库原生输入存在非测试草稿，未强制重载最后一批。待空闲无草稿后运行 obsidian vault=Zendian_test plugin:reload id=zendian，复验 node scripts/check-bore-desktop.mjs 和管家三组控件；不自动发送、清空或存取用户草稿正文。真实模型调用 0。
545c366e2d90552cd302af54f24da8ba6f4276efcf9c6e03bd10ccfb50f23dc7  dist/main.js
aae9cecaa9ef3c2ea43c92f36ef157dc0d4aa610e3aaf2251aaf6db3b97aeb90  dist/styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  dist/zendian-mcp.mjs

## 2026-12-29 00:38　原生管家会话与实机视觉检查

复核 00.08.05、00.08.15 失败截图及批准稿。旧管家隐藏聊天界面，另建查询表单，宿主默认按钮与强调样式导致割裂。普通空态继承居中排版和截断，原生进度控件在主题下填充不清晰。本轮移除独立表单与关键词问答，保留底部机器人入口，复用原生输入、会话、历史、Markdown、工具与状态。进度按实际完成数绘制，建议左对齐、可换行、点击预填，发送仍由用户决定。管家默认展示本地安排和运行记录，未自动生成 AI 简报。

- npm run check、npm run build、npm run check:bore:bundle、git diff --check 通过。Bore 652 项及生产包 2 项。SessionRuntime.dom.test.ts 用模拟后端通过原输入与执行链调用上下文工具、流式回复、恢复历史。bore.write.test.ts 覆盖模拟会话与项目权限、审批、隔离。
- Zendian_test 的 check-bore-desktop.mjs 核验原生入口、七页设置及管家身份。重载前核对真实输入值和草稿状态，排除 CodeMirror 占位文字误判，重载后身份一致。check-bore-navigation-desktop.mjs 使用同名合成项目，替换概览供样，真实检查权限和版本，点击证据进入专门项目草稿，返回管家，拒绝撤权和过期。check-steward-desktop.mjs 独立验证审批取消无写入、两个新 MCP 客户端回读。桌面未发送模型消息，以上分段证据不等于一次实机模型端到端。
- check-bore-live-visual.mjs 在实际视图临时限定 320/410/550 px 和明暗主题，普通与管家空态共 12 图均无横向溢出。check-bore-settings-visual.mjs 实拍提供商和管家设置。对照页位于 /Users/junkey/.codex/visualizations/2026/12/28/01a2baa7-1e74-7571-b482-cd69782ee3c3/Bore-QA/index.html，未打包。实机未覆盖发送后的长消息、工具卡、Windows、Android 或真实认证与 Provider 沙箱。真实模型调用 0。
- 仅部署 Zendian_test/.obsidian/plugins/zendian 三件，逐文件 cmp 一致。回滚时先确认无运行与草稿，从 /private/tmp/zd-bore-bot-uKQ6ay（重构前）或 /private/tmp/zd-bore-bot-3mpyrN（上个构建）仅恢复以下三个文件后重载测试插件。临时目录可能被系统清理，不恢复 manifest 或用户配置。

```
4569c97b9e885aa9a8a9927aa63a383ad7e8b59b5a3818db42896a63ef340607  main.js
2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb  styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  zendian-mcp.mjs
```

下一步用隔离桌面假 Provider 验证同一条对话发送、工具引用、切项目、返回、整机重载回放，补有消息截图。巡检账本按事件 ID 映射历史卡，回放前复核权限与源版本。

## B01 P0 · 2026-12-29 · 认证与普通发送，待独立审查

- 仓内 vendor/bore 2.3.66、SDK 0.3.322，本机相邻 Claudian 副本为 2.3.65。原探测加载磁盘设置，受控发送清空来源后丢掉用户 env。src/providers/claude 下 runtime/{connection,probeClaudeRuntime,ClaudeCLIInstallation}.ts、config.ts、execution/{ClaudeExecutionRequestEncoder,ClaudeExecutionSession,classifyClaudeError}.ts、stream/transformClaudeMessage.ts 和 src/i18n/locales/zh-CN.json 已调整。Claude 专属变量 → 进程 → 启用的用户 settings.json，仅取连接白名单，端点与凭据同源，空凭据屏蔽同名继承，连接变化重启查询。配置档沿用已有提供商和模型选择。探测禁用外部 MCP、工具和设置来源，受控权限与审批保留。
- 根 typecheck/build、Bore 源码及 tests 类型检查、bundle 2 项、bore.connection / bore.policy / bore.write / SessionRuntime.dom 共 153 项通过。tests/fixtures/b01/claude.cjs 用本地 stdio，真实 SDK 探测和受控发送核对占位端点、认证、Sonnet 映射、High、空设置来源与 strict MCP。Zendian_test 已重载，在内存临时绑定替身并阻止配置更新，新普通标签原输入与发送控制器连续发送两次“你好”，先见分段及完整回复，再见 API 认证失败与中文设置路径，无原始 /login。已恢复运行时绑定，确认模型目录未写入替身，关闭合成标签，保留测试会话历史。回执 /private/tmp/zd-b01-0t9axQ/receipt.jsonl。
- 真实推理 0，未验证真实 MiMo、官方订阅、真实 CLI 对 hooks 的执行行为或 Windows/WSL。WSL 不从 Mac/Windows 用户目录推断 Linux 设置。下一步仅独立审查 B01，真实连接留待单独授权。
- 核对无活动、排队和草稿，仅部署 Zendian_test/.obsidian/plugins/zendian 三件，cmp 和 SHA-256 一致。回滚前同样检查空闲，从 /private/tmp/zd-b01-0t9axQ/backup 仅恢复三件并重载测试插件。临时目录可能被系统清理。

```
c66882c1f0322488af61926021e8ee4ddfb8419f4895f987a53fbffd3852bc96  main.js
2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb  styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  zendian-mcp.mjs
```

## B01-R · 独立审查通过，可进入 B02（未启动）

- 复现并修复 P1。共享和 Claude 专属代理、证书原被静默丢弃。按专属、共享、进程顺序只透传 UI 列明的网络项并计入重启指纹。拒绝相对证书路径和歧义 API 地址。旧环境分类已将 ANTHROPIC_*、CLAUDE_* 分至提供商，遗留共享认证仍须整组移入 Claude Code → 环境 → 自定义变量，中文提示已补充。未迁移用户数据。
- 原回执只有启动布尔及两条 hello，不能单独证明回复。Bore 源码和测试类型检查、连接 7 项、构建及 bundle 2 项通过。SDK 0.3.322 本地 stdio 验证完整专属配置不会重新继承父进程占位密钥和无关变量。WSL 启动不再用原始变量名决定转发，Linux 路径仅单测。未验证 Windows 实机、真实 CLI 的代理使用和重定向、MiMo 或订阅。真实推理和正式库操作均为 0。
- Zendian_test 单标签无草稿、无活动或排队。仅部署三件，cmp 一致。main.js SHA-256 7491f936e60ce15d2c507c4206a3f4f8a8f11cad74e709cb0f7accad0196dd20，其余两件同 B01。备份 /private/tmp/zd-b01r-Hkqlt4。为避免自动探测外部服务，未重载，当前桌面仍为上版。

## B02 P0 · 2026-12-29 · 聊天底栏与执行路由，待独立审查

- 沿用 vendor/bore 原底栏。shared/toolbar/ModelSelector.ts、providerPickerModelOptions.ts 和 features/chat/tabs/runtime/TabRuntimeUI.ts 按供应商与目录 ID 选择，技术 ID 和别名分开。同名项不会互相选中。ClaudeChatUIConfig 复用 B01 的 resolveConnection 获取档位映射，显示 Sonnet → 实际模型，SDK 仍按原生参数 sonnet 和同源环境映射启动。推理选项取已发现的能力。空目录、认证、CLI 缺失及不支持的档位提供中文提示。
- 跨供应商或换配置档先确认。ChatSessionRuntime 阻止忙碌切换和切换中发送。ConversationRepository.switchBoreRoute 在原记录串行写入新选择，清除原生 ID、状态、恢复点和用量，释放执行绑定，保留逻辑 ID、项目、管家标记及草稿。切换前的可见对话文字以 boreArchive 保存在会话元数据中，折叠回看，不作为新会话输入。未复制原生附件、工具交互或可回退分支。管家保留专用系统指令，配置档应用执行参数。配置档本身不存密钥，连接来自目标供应商。
- 根 typecheck、build，Bore 源码和测试 typecheck 通过。5 文件 21 项通过（route、connection、policy、steward、bore），bundle 2 项通过。tests/integration/bore.route.test.ts 用临时文件库、真实视图与输入控制器、模拟确认和两个 FakeSession，验证普通项目聊天及管家切换、两档配置、滑块、发送参数、供应商占位凭据隔离、Claude 编码、缺 CLI、取消及写失败回退、排队和流式拦截、旧 ID/历史隔离、新草稿及插件重启回读。同一裸 ID 另测选择回调。未执行真实 CLI 或真实推理。
- Zendian_test 实机用 CLI 将本次编译的隔离 ModelSelector 临时挂载到现有底栏，图标接口和回调使用替身，结束即清理。修正无图标按钮宽度为零。回执 /private/tmp/zd-b02-0JqR0O/desktop.json，A/B 同为 shared-id，浏览 B 时未选中，点击返回 B、shared-id，随后 high、配置 A、B。实机只验证选择器点击，未在重载后的完整桌面插件上发送或重启，完整链路证据来自 jsdom 和假后端。没有截图。实际 MiMo、订阅及 Windows/WSL 未验。真实供应商请求、推理、正式库操作均为 0。
- 部署前实机 1 标签，idle，主侧草稿均空，无队列、待保存或后台任务。旧三件备份 /private/tmp/zd-b02-0JqR0O/backup，同级有构建及测试日志。仅部署到 Zendian_test，三件与 dist 逐字节一致。为避免外部自动发现，未重载，桌面仍运行原版本。未提交或推送。
- 下一步仅独立审查 B02，重点复核切换期间异常和历史隔离、实际桌面完整发送回读的证据缺口。未开始 B03。

```
896b6629013deef0398ea8a45a944d59d9f78e23bf3be44be16f8d8f6eba97e7  main.js
2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb  styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  zendian-mcp.mjs
```

## B02-R · 独立审查完成

- 临时文件库复现同供应商过期确认仍提交、旧排队更新把 low 覆盖成 high、归档写入 70000 字符。已用确认前的仓库快照校验记录和代次，锁内排空与解绑后复检身份，写入时阻止抢占绑定，切换后丢弃上一轮排队的 update。新绑定或加载失败时禁止当前运行时发送。注入加载失败后验证发送请求为零、草稿仍在，重启 Bore 回读为新供应商、空原生绑定、空消息及原项目和归档。
- 归档仅留最近 65536 个 UTF-16 单元（含截断标记），确认时提示先备份。切换路径不删除供应商原生文件，但清除原生 ID，不保证外部保留或可找回，附件、工具卡和分支不能从归档恢复。未验证真实多窗口竞争或原生文件生命周期。
- 根和 Bore 源码、测试 typecheck、build、5 文件 22 项、bundle 2 项通过。jsdom + FakeSession 覆盖项目与管家 ID、专用指令、配置档、effort、同名选择、Claude 映射及缺 CLI，未实测真实供应商权限。Zendian_test 三件已备份、部署、cmp 和 SHA256 一致，日志与备份 /private/tmp/zd-b02r-hPU5nb，main.js d1054c2644381831e5e1b266d24211986a76875c72b4ff2ed0009c828260ae84。
- 不阻断 B03 开发，未启动 B03。桌面完整验收仍待补。现有桌面无法保证启动发现及草稿隔离，未重载。后续在断网、无凭据的独立合成库中注入假后端，重载完整插件，底栏点选、发送合成消息、切换确认、再发送、重启回读。实际供应商请求、推理、正式库操作均为 0，未提交或推送。

## B03 P0 · 核心 Agent 与共享项目记忆，待独立审查

- 普通通用会话、固定管家均可按当前授权和本次分享确认读取全库摘要，保留各自工具策略和独立历史。选择已有项目沿用 ProjectService 的稳定 ID 和原生标签草稿，管家通过任务引用进入独立项目对话。没有新建 Agent 项目。全库会话不直接提交项目变更。
- zendian_get_steward_context 新增可选 notePath，限用户主动发起的项目会话。Gateway 先核验项目、授权及路径，经 API notes 读取首段最多 8000 字符，过滤敏感材料，逐次展示并确认，复读对比项目与笔记。读取前后核对会话归属，改绑立即拒绝。依据路径和 mtime 经原记录服务校验，嵌套项目边界同时用于读笔记和记忆引用。保留原预览、版本、执行租约与本机提交确认。默认中文提示，修正文件菜单及工具拒绝提示的旧品牌。工具栏直接使用会话权限快照，避免非 Bore 运行器误显示受控工具。
- 复现：在 vendor/bore 下执行 node node_modules/vitest/vitest.mjs run bore.workflow bore.route bore.write bore.steward bore.policy bore.test SessionRuntime.dom --maxWorkers=2。7 文件 161 项通过。另跑 ChatExecutionCoordinator.test -t 'publishes background work transitions' 2 项通过。最后增加合成 PNG 后单跑 bore.workflow 1 项、测试类型检查通过。根和 Bore 源码及测试 typecheck、根 build、check:bore:bundle 2 项通过。
- tests/integration/bore.workflow.test.ts 和 boreLab.ts 在临时目录建立 A、B 两个同名项目及各自的 项目主页.home、依据.md，任务 ID 同为 t。真实 Bore 视图、输入控制器和原生执行协调器接 FakeSession。固定管家取 A 引用，普通通用会话查到 2 个任务。从同名列表取 A，以项目草稿创建新标签，发送引用和像素图，核对请求中附件、任务校验A及笔记合成证据A。模拟分享拒绝、跨项目和路径穿越，推进时钟超过 5 分钟拒绝过期提交。预览不写盘，确认内容含依据路径，提交决定并完成 t，展开工具结果卡看到 completedTaskId。renderMemory 从 A 磁盘数据渲染决定，B 无新增记忆。bore.write 另覆盖取消、停止、撤权再授权、改绑、版本改变、无权限、跨运行及重复提交。
- fresh 读回由测试客户端启动独立 Node 进程，使用 scripts/zendian-mcp.mjs 的 serve，走 stdin/stdout 的 initialize 和 tools/call。仅以 IPC 替代 Obsidian CLI 传输，dispatch 调用同一个隔离宿主 API。B 路径搭配 A ID 拒绝，A 返回与 UI 同源的决定、依据路径、mtime 17 和 lastDone.id=t。关闭视图并重启 Bore 后核对管家 ID、项目 A、原提问和流式答复。FakeSession 模拟工具事件并写合成 Claude JSONL，测试显式绑定原生 ID 并替代历史路径定位，实际历史读取器解析消息。
- 证据边界：jsdom、临时文件 Vault 适配、模拟确认及协议后端。选项目用实际列表和标签 seed，未点实机选择器。未实测 CLI 桥接到桌面、原生 ID 自动绑定、历史附件和工具卡恢复、真实 Markdown 排版或真实供应商。子 Agent 仅验证模拟后台状态通知，B01 仍限制原生 Agent 等高权限工具。停止、错误与重试有运行器回归，未做完整实机链路。未全面审计所有旧品牌和翻译。建议独立审查优先复核笔记权限、嵌套项目和分享期间改绑、通用与管家的权限隔离。桌面完整重载和原生历史保留仍待 B09/B10。
- /private/tmp/zd-b03-VBhnWn 内有 final、w、background、finalbundle、root、bore、types、build、idle、SHA256 和 backup/。实机部署前 1 标签 idle，主侧草稿空，无队列、后台、待保存及流式任务。只部署 Zendian_test，三件 cmp 和 SHA256 一致，未重载。真实供应商请求、推理、正式库操作均为 0。未提交或推送，未启动 B04。可进入 B03 独立审查。

```
0e3cce011fe8f2baff334569145f294aeb568dd831127a5151210d8d512381c7  main.js
2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb  styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  zendian-mcp.mjs
```

### B03-R 独立审查（修复后可进入 B04，本轮止于 B03-R）

- P1 已复现并修复。临时 Vault 的 A/依据.md 用真实符号链接指向 B/依据.md，逻辑 TFile 仍属 A，模拟同意后实收“合成证据B”（red）。桌面有 getBasePath 的适配器现在从库根以下逐段 lstat，项目笔记及依据拒绝链接，核对精确路径和读取后文件身份。项目记录也在加载后及提交守卫检查主页路径。负例确认笔记链接不触发分享，预览后主页换成同内容链接不触发确认或写入。未覆盖无本地路径的适配器、硬链接、检查与读写之间的恶意瞬时替换。依据持久校验仍用路径和 mtime，分享复核比较返回片段，不能证明整篇笔记此后未改变。
- 复跑 vendor/bore 下 node node_modules/vitest/vitest.mjs run bore.workflow bore.write --maxWorkers=1，2 文件 15 项通过。覆盖空白、跨项目、嵌套、路径穿越、同 mtime 同长度改文、分享取消、撤权、会话改绑。用户发起的通用和固定管家可确认全库摘要，均拒绝指定笔记。非互动直接绑定测试中二者拒绝全库查询，普通项目保留项目摘要（含授权的项目记录及可能的依据元数据），禁读正文和提交。被动策略在工具分发前拒绝。复核版本、快照、执行所有者、取消、到期、重复提交、完成任务回执及 B 项目不变。
- fresh Node 进程经 stdin/stdout 初始化和调用，错误项目 ID 配对拒绝，A 的决定、依据路径、mtime 和已完成任务与写入及视图一致。IPC 接同一隔离 API 的 dispatch，替代 CLI，未验证真实桌面桥接。B09/B10 仍需验证受控子 Agent、后台能力、非破坏性历史归档和实机重载，B01 高权限限制维持。
- 根 typecheck、Bore 测试 tsc、build、bundle 2 项通过。证据及部署前备份在 /private/tmp/zd-b03r-BsDeAy（red、tests、root、types、build、bundle、backup/、SHA256）。只更新 Zendian_test 三产物，cmp 和 SHA256 一致，styles.css 与 zendian-mcp.mjs 同 B03，main.js 为 69e1d2ef305bbf6adfe9c8ab27e04373f5e352f21d8e52604fc0bbf06f223d6b。未重载，真实供应商请求、推理、正式库操作均为 0。未提交、推送或启动 B04。

### B04 P1 管家运营（本地路径已自验，待独立审查）

- 在 vendor/bore/src/app/projects/StewardPatrol.ts 复用本机 1/6/24 小时调度、日程 Gateway、来源摘要和反馈，增加本地事件序号、日期、计划时间、状态、来源版本及调用回执。保留最近 48 条，普通无变化只记运行日志。项目与任务以 ID 配对，重复任务不作为首选。src/main.ts 接入桌面直接路径检查、主页变更及权限失效通知。定时默认关，无任务写入。
- vendor/bore/src/features/chat/StewardHistory.ts、Overview.ts、ClaudianView.ts、rendering/MessageRenderer.ts 将设备日志按时间插入原生管家消息流，支持折叠、未读提示、已读、一小时后、忽略和专聊草稿。沿用 stewardSession 与 ConversationRepository 的固定会话和正常手动聊天。事件单独保存在本机巡检存储，不写供应商 transcript，不随会话导出、同步，未按归档后的新 Bot ID 分库。只允许展开当前版本的具体材料，旧事件保留运行回执。展开重新核验 .home 摘要，首选之外最多补两条实时日程建议。里程碑仍走项目主页。
- PatrolAnalysis.ts 仅实现显式注入的分析协议。默认无适配器，无后台模型发现，生产仍为本地规则，未开放真实供应商选择。测试中按会话授权，仅发待办、逾期、风险三个计数差值，返回截止或依赖排序枚举。每日上限 2 请求、512 token（每次预留 256，非供应商计量），按本地日期、源版本、计数变化、预算及失败退避限制。授权切换中止在途请求。未验证真实推理、实际 token、真实服务取消或跨进程并发预算。
- 根 npm run typecheck，Bore 源码与 tests tsc，vitest run bore.workflow bore.patrol bore.steward --maxWorkers=1（3 文件 18 项），npm run build、npm run check:bore:bundle（2 项）通过。模拟时钟覆盖重复、错过、失败、取消、跨实例反馈、同 stat 内容变化、撤权、预算和假分析退避。jsdom 中使用实际 ClaudianView、TabManager、Composer、合成 A/B 同名项目和业务网关，点击高优先级 B 的巡检建议，进入 B 未发送草稿，再点管家回到相同会话和事件 ID。工作记忆沿用既有 fake session 和临时 Vault 流程。实机只读查状态，未验证桌面渲染、实机重启或长会话滚动。真实供应商请求及真实推理均为 0，未操作正式库。
- 部署前 Zendian_test 1 标签 idle，主侧草稿空、无队列、待保存、后台或流式任务。/private/tmp/zd-b04-SPT2iJ 有 root、types、tests、build、bundle、idle（状态转录）、before、backup/ 和 SHA256。仅复制测试库三件，cmp 与 SHA256 均一致。为避免启动发现触发真实供应商请求，未重载。未提交或推送，未启动 B05。独立审查建议先复核撤权与取消竞争、历史投影与长期会话隔离。

```
c88a07befc154dc5f0e70daa8d5c29fe54183d2ab83623f01f2216910d8cabaa  main.js
2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb  styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  zendian-mcp.mjs
```

### B04-R 独立复核（本机巡检返工通过，后台 AI 运营尚不可用）

- 修复前新增用例复现三处问题。新 Bot 能继承旧回执，两个实例手动并发发出两次假请求，本机汇总期间同 stat 替换来源仍记为 changed。证据见 /private/tmp/zd-b04r-Lo9f1d/red。
- StewardPatrol 用当前未归档固定会话 ID 摘要绑定设备日志。冷启动定时补跑前等待会话元数据，挂载及会话变更时核对归属。同 ID 重载恢复事件与反馈。设备只保留一份滚动日志，新 Bot 写入后不保留旧 Bot 的独立巡检档案，无归属的旧回执不迁入新 Bot。设备计划和预算沿用。原生对话仍由原仓库管理。
- 手动与定时共享 Web Locks，无锁环境仅同 App 互斥。写前核对版本，预留写后回读，撤权清除证据并中断同 App 在途分析。发布本机汇总前复核全部来源摘要。历史界面仅展开有效证据，主页或权限变化清理已展开内容和通知。未证明跨进程存储原子性或跨设备预算。
- 复核 ProviderExecutionRequest、borePolicy、ClaudeExecutionRequestEncoder 及其他 CLI 的 passive 路径。已有被动工具限制和 AbortSignal，统一请求没有强制输出 token 上限，也未证明可隔离临时目录、环境、外部 MCP 和历史。生产无 adapter，设置明示尚不可用，定时默认关。假后端只接收三项计数差值，只接受 deadline/dependency。15 秒为本机等待上限，每次 256、每日最多 512 是预留单位，无实际供应商计量或远端取消保证。
- 后续独立返工需在 B01 策略内为一个已迁移 Provider 增加可验证的临时无工具执行及输出硬上限、取消和用量回执，再接入明确的提供商及模型选择、统计预览、同意、后台开关和每日预算。在此之前不能验收自动 AI 运营。
- 定向 bore.workflow、bore.patrol、bore.steward 共 23 项通过，含失败退避、超时、预算写失败零调用、授权替换、错过及重复时段。jsdom 实际视图验证同名项目按任务证据打开 B 专聊草稿，返回同管家及事件 ID。根和 Bore 源码及测试类型检查、生产构建、bundle 2 项均通过。未全量回归。
- /private/tmp/zd-b04r-Lo9f1d 保存 tests、root、bore、types、build、bundle、before、backup/、SHA256。部署前与 B04 三件 SHA 一致，仅替换 Zendian_test 的 main.js，三件 cmp 与 dist 一致。未重载以避免启动发现外部请求，未验证实机渲染和真实账户。正式库、配置、真实请求与推理均为零。未提交、推送或开始 B05。

```
bbcd25a679a14c75fcd6c5125025403b774711e022060c8d9fec288dff9aabdf  main.js
2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb  styles.css
90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818  zendian-mcp.mjs
```

### B04-A 独立复核准备（Claude Code 可选后台分析）

- 设置 → 般若 → 管家 → 自动运营 → 后台模型分析。仅当前加载有效，手动和定时共用。默认关闭。选择提供商及实际 ID 后本机计算当前三项差值并展示完整请求体，点击同意消耗额度才授权。首次基线为零，未来按当次巡检重算。预览不发请求。撤销、重载、授权范围或 Claude 连接配置变更需重新同意。仅检查已提交的插件配置，不监视外部配置文件。
- 生产路径 StewardSettings → StewardPatrol → PatrolAnalysis → Claude Code runtime/PatrolMessages.ts → Node https.request。复用 B01 resolveConnection 与可见档位。专属变量 ANTHROPIC_BASE_URL=https://api.anthropic.com 和 ANTHROPIC_API_KEY 必须同时明确设置，并显式映射 ANTHROPIC_DEFAULT_HAIKU_MODEL=claude-haiku-5-5 或 ANTHROPIC_DEFAULT_SONNET_MODEL=claude-sonnet-5-6。仅接受上述连接字段和默认档位映射。拒绝第三方地址、混合认证、订阅、代理配置、WSL 和其他提供商。无系统或用户文件凭据回退，无探测，账户实际可用性未经验证。参考 [Messages](https://platform.claude.com/docs/en/api/messages/create) 和 [模型 ID](https://platform.claude.com/docs/en/models/overview)。
- 固定官方 TLS POST /v1/messages，不跟随重定向。单条固定提示加 pending、overdue、riskCount 差值，零变化或无待办跳过。无 CLI、工具、历史、MCP、项目文本。只接受 deadline/dependency，由本机依据有效证据显示两条 AI 排序建议，不执行操作。有效回应在原生管家回执显示输入输出 token。每日设备日志最多两次，每次预留 256，512 是估算，max_tokens 48，15 秒本地超时。异常、非法 usage 或单次超过 256 当日停止，失败或取消的实际费用未知，服务端取消无保证。沿用 B04-R 设备锁与存储限制，无跨设备或清除日志后限额保证。
- /private/tmp/zd-b04a-JOVpiU 保存 tests、root、bore、types、build、bundle、before、backup/、SHA256。定向 patrol/steward/workflow 35 项与 bundle 2 项通过，根及 Bore 源码和测试类型检查、生产构建通过。jsdom 设置选择、同意、预览与请求体比对、原生回执、撤销和重载关闭，模拟 https.request 覆盖重定向、超时、非法输出与用量、换密钥取消、预算。未全量回归。仅使用假传输和占位凭据，无真实配置、正式库或真实推理。测试库备份三件后仅替换 main.js，SHA256 1402ad0f32eda991ea55bb3c7cfc9b7c05e0d1610052ffeddf9bce3b395dc00f，三件与 dist 逐字节一致。为避免启动发现请求未重载，未验证实机。无提交推送，未开始 B05。

### B04-A-R 独立复核与修复（可进入 B05，未启动）

- 原 B04-A 的官方地址与两个固定型号限制已移除。设置 → 般若 → 管家 → 自动运营 → 后台模型分析复用已有 Claude Code 专属自定义变量。B01 resolveConnection 只接受同组显式 ANTHROPIC_BASE_URL、单一 ANTHROPIC_API_KEY（x-api-key）或 ANTHROPIC_AUTH_TOKEN（Bearer），以及已显示档位对应的 ANTHROPIC_DEFAULT_{HAIKU,SONNET,OPUS,FABLE}_MODEL 实际 ID。同 ID 分档显示，不替换为官方型号。单用 ANTHROPIC_MODEL 不推断档位。系统、用户文件无法持续核验，须把完整一组放入现有专属环境。无新凭据框，不读取外部凭据。共享连接、重复变量、专属额外未知字段、代理、WSL、订阅/OAuth 不支持。令牌归属和服务能力由用户确认，无法离线验证。
- 仅小写公网 HTTPS 域名默认端口。根地址和 /v1 对应 /v1/messages，/anthropic 和 /anthropic/v1 对应 /anthropic/v1/messages。拒绝任意路径、查询、IP 字面量等。仅授权发送时在 TLS socket lookup 校验全部 IPv4 结果并直接使用已验地址，遇私网、保留地址或无 IPv4 失败。https.request 不重定向。MiMo 等须实际提供上述兼容路由和认证，未验证具体供应商，不承诺七家适配。
- 冷启动关闭。选档预览确切 POST URL、认证类型、无密钥请求体和额度。第三方先勾选协议、凭据归属及费率确认，再单独同意。连接、模型或权限变更使旧授权失效。手动和定时共用一次加载许可。沿用本地巡检和显式预览，无新增项目或历史读取。外发固定提示、模型 ID 及待办、逾期、风险三项差值，不传任务正文。回执注明 AI 排序、本机按有效任务统计生成建议，保留原证据、缓存和去重。自然语言生成留待 B05。
- 设备日志每天两次、每次预留 256，512 是估算，输出上限 48。有效响应须同模型、单段 deadline/dependency、合法 usage，回执另列实际输入输出。改写模型 ID、额外思考内容、超限或空消息均拒绝。异常或 15 秒超时当日停止，撤销取消保留预留，服务端费用未知。沿用原设备日志限制。
- /private/tmp/zd-b04ar-EuO1rS 保存 tests（patrol/steward/workflow 58 通过）、bundle（2 通过）、root/bore/types（三项类型检查）、build、before、backup/、SHA256。仅合成统计、占位凭据、模拟 DNS 和 HTTPS。覆盖同名映射、路径、私网、认证、预览与同意、变更撤权、用量及错误停止。未跑全量。测试库备份三件，仅替换 main.js，SHA256 a57ef30dd9e65a1963f39c5ea9b0da80689a4bbbf6beda2cc6946637735e7fe7，三件与 dist 逐字节一致。未重载以避免启动探测，未实机验证，未访问真实配置、供应商或正式库，未提交推送。

### B05 P1 普通右栏与管家（待独立审查，非实机）

- 已对照 Downloads/Bore_demo_20261228_approved 的三张批准 PNG、五张参考截屏及两张 00.08 失败图。仅改 vendor/bore 右栏及定向测试。普通空态沿用 WelcomeRenderer、已有本地 userName 和时段、节日逻辑。任务建议保留标题摘要与全名提示，打开独立项目专聊并填草稿，沿用校验，周安排展开并聚焦。展开区改列标题和排期。无证据时保留权限或空数据说明。相同巡检结果不重建卡片，刷新校验引用。合并 DOM 刷新并卸载清理。
- 管家巡检记录移到独立标题行，简报保留两条优先行动、来源、七天、风险及两条填入草稿的建议。历史摘要显示时间、状态和未读，展开保留事件 ID、调用与用量、反馈及证据。未新增对话或入口。原生模型菜单区分直接打开与列表进入配置，顶层 Escape 关闭，子页返回，后续 Escape 才取消。增加长名称提示、窄栏权限宽度限制、标签滚轮及左右/Home/End 聚焦。调整浅色消息气泡、长文本及表格溢出。
- B05-A 建议单独处理生成式短句。B04 仅授权三项差值排序，未扩展授权或添加请求。普通建议标本机日程，历史仅在已有有效排序证据下标 AI 排序和本机文案。尚无生成式短句缓存消费。若实施须独立预览同意、去标识、校验版本、预算去重与假传输测试。
- /private/tmp/b05/review/ 存放 42 张非实机截图、metrics、SHA256 及日志。grid320.png、grid410.png、grid550.png 上浅下深，各列依次 empty、week、brief、journal、chat、menu、config。单图例 320darkbrief.png。迭代复看后主要容器横向溢出测量均为 0。/private/tmp/b05/ 保留 snap.swift、main.ts、b05.capture.test.ts 等复核材料。WKWebView 非持久化 + CSP 禁止外连，安装包 app.css 和 vendor 构建 CSS，真实 Overview、WelcomeRenderer、TabBar、ModelSelector、ToolCallRenderer，Composer 为假后端原生视图导出的挂载前 DOM，巡检为真实合成事件 DOM，长会话用合成消息壳与实际工具卡，图标部分用字符占位。未验证真实 CodeMirror、Markdown 渲染、实机流式、山隐主题、Android 或真实账户。完整插件启动可能自动探测供应商，未能保证隔离 profile 阻止发现，故未启动 Obsidian 或重载。未确认测试库当前空闲，未部署或改配置。正式库、真实配置、真实供应商请求与推理均为零。
- 根与 vendor 源码/测试类型检查、npm run build、git diff --check 通过。patrol、steward、workflow、route、ClaudianView、MainTurnExecution.dom、BackgroundTurnRenderer.dom 共 234 通过，bundle 单独重跑 2 通过（同时跑 Vitest 曾发生缓存目录竞争）。未跑全量。dist/main.js SHA256 db6ee32ed1005e0682a19ab9bef5cfcdf9bb2fc7a061abb26da3d689a8c139b8。未提交、推送或进入 B06。

### B05-R 独立复核（部分通过，实机待验）

- 普通建议长标题改为按冲突、逾期、今日截止或一般任务生成完整短句，保留项目、标题、依据 tooltip。多条同类长任务可能同文。管家保留顶部全库统计，移除正文重复计数，保留优先行动的项目与时间理由、风险折叠区。建议、简报、概览用宿主常规字重。简中 Read/Write/Edit 显示读取文件、写入文件、编辑文件。生产 gateway 取本地年月日交给 projectDecision，旧截图固定从 21 日开始，合成用例已改成本地滚动七天。
- /private/tmp/b05r/ 的 320darkempty.png、410lightbrief.png、320darkchat.png、410darkmenu.png 和 metrics 均为 CSP 禁止外连的 WKWebView 合成组件，已复看，12/29 到 1/4 跨年正常，测量横溢均为零。长中文项目换行、聊天滚到底、中文错误及工具名可见。图标仍为替身，极长模型仍省略。未验宿主图标、真实滚动、错误详情和点击热区，不作实机验收。
- jsdom 实际视图和控制器 + FakeSession，route 新增请求次数断言。普通、固定管家各经底部切档发送 Claude/Codex 各一次并注入流式文本完成，共 4 次本地模拟请求，加载失败用例 0 次。不同模型核对请求配置，同名同 ID 仅菜单选择器验证。workflow 另测项目专聊返回管家及历史，未在同一实机串联或实测取消。route/workflow/patrol 60 通过，bundle 2 通过，根及 vendor 源码和测试类型、build、git diff --check 通过。日志同目录。
- 实机仅通过 CLI 两次只读确认 Zendian_test 唯一标签 idle=true、queued=false、input=true、draft=false。备份 /private/tmp/b05r/backup 后复制三件并比对 SHA256，详见 /private/tmp/b05r/SHA256。main.js 8b8ff6d5eafaf6111f7c13d8db1378de96bfc859409d3aee187bae369eef2705。磁盘已更新，未重载，运行中版本未切换验证。未访问正式库或真实供应商配置，真实供应商请求 0。未提交推送。
- 阻断与 B10 方案：进程沙箱外层允许单独 sandbox-exec 拒网探针，但不能覆盖已运行宿主，CLI eval 也无法直接 require("obsidian")。独立 profile 未证实与现有单实例 IPC、钥匙串和真实 CLI 隔离，PiModelDiscoveryService 和 OpencodeMetadataService 存在 PATH 回退。未启动第二实例或强制重载。B10 用断网独立 macOS VM、空钥匙串/用户目录、无共享宿主目录、独立合成库，仅安装三件与白名单 stdio stub，禁其他供应商及子进程，先验证拒网和冷启动零探测，再对两档同名及异名模型逐次记录协议回执、流式取消、错误、管家返回及重开历史，截取明暗 320/410 原生视图。未进入 B05-A/B06。

### B05-A 单次 AI 短建议（可独立审查，实机待 B10）

- 管家设置 → 模型分析 → 单次 AI 短建议。默认关闭，已有计数排序需先撤销。沿用显式 Claude Messages 路由及第三方凭据确认，展示目标、完整 JSON 请求体、费用说明和剩余次数。每次单独确认，仅手动一次。日程已筛掉不可开工任务，取 2–3 项，仅发 T 编号、离散排期或依赖状态、紧急标志。模型排序并给每项 4–10 汉字，严格解析二维数组，拒绝重复、未知引用、链接及多句标点。语义准确性与动词开头仅靠提示，未实测供应商。
- 普通全库空态与管家简报逐行标明 AI 来源，本机拼短标题，悬停看项目、标题及依据。点击复用证据校验与独立项目草稿，模型文本不进草稿或历史。项目专聊、候选不足及无缓存时保留本机规则。缓存仅内存，绑定本地日期、路由、授权、来源版本和候选，重载不恢复。与排序共用设备锁及预算，每天 2 次，每次预留 256，输出最多 96，实际 usage 在成功提示和有效设置状态显示。无自动重试，非法输出当天停止。
- /private/tmp/b05a/ 下 tests 五组 94 通过，含设置真实控件与假 HTTPS 请求体比对、缓存撤销与日期、路由、来源失效、取消、共享额度、非法结果。普通与管家两种 ClaudianView 用 jsdom、合成候选和模拟适配器验证同名项目同任务 ID 点一次进入第二项目草稿，聊天发送 0。旧长标题测试同步 B05-R 的今日到期文案，保留 tooltip 校验。根及 vendor 源码和测试类型、生产 build、bundle 2 项、git diff --check 通过。并发 Vitest 曾遇缓存目录 ENOTEMPTY，单跑 bundle 通过。
- 两次只读 CLI 预检 Zendian_test 两个标签均空闲、无排队和草稿。备份 /private/tmp/b05a/backup 后复制三件，cmp 与 /private/tmp/b05a/SHA256 一致。main.js 102e8fade5d055e471e43a8bddcf46b8a38a4ded4c204c748009eff80784840a。未重载，未验证宿主实际视觉和真实模型输出。真实供应商请求、真实配置、正式库访问均 0。未提交推送，未开始 B06。

### B05-A-R 独立定向审查（可进入 B06，本轮未开始）

- 修复独立实例共享存储时旧预览在锁内重新读盘后仍能花掉第二次额度的问题。预览绑定巡检记录序号，另一窗口已预留或记录发生变化时需重新预览。缓存读取增加共享记录所有权检查。其他窗口更新记录也可能使本地建议提前失效。跨窗口通过两个 App 共享模拟存储验证，未实测双窗口并发。
- 普通全库空态和固定管家在有至少两项候选且无匹配缓存时提供「生成 AI 建议」。复用原请求体、路由、第三方确认及逐次同意，关闭弹窗后旧确认不可用。无合适授权或路由仅提示，维持本机建议。已启用排序时引导先撤销。未增加定时短建议，后续须另行提供长期授权、范围和费用确认。纯汉字指令或错误可能满足格式，按文本显示，点击只用本机项目及任务引用生成草稿，不自动发。
- /private/tmp/b05ar 下 patrol/route 74 通过，最后收紧弹窗后另跑两项（含新增关闭弹窗、复跑跨实例）通过。根及 vendor 源码与测试类型、生产 build、bundle 2 项、git diff --check 通过。两次 CLI 只读检查 Zendian_test 两标签空闲无排队无草稿，三件备份至该目录 backup 后部署，cmp 和 SHA256 一致，main.js d37b61f6a0d3e8bc80f2892d0e6bade40eb934e69924296ac343b14a8d1e0a29。未重载，原生弹窗视觉、真实跨窗和休眠跨午夜刷新留 B10。界面靠事件和每秒轮询刷新，后台窗口可能延迟，点击时再校验。真实供应商请求、真实配置、正式库访问均 0。未提交推送。

### B06 P1 全库主页（待独立审查，草稿阻止部署）

- 对照 12/28 22.19.05 红框及 22.24.12(1)、22.25.43。移除兼容开关下独立建议与依据排期卡，仅桌面在今日重点标题下挂一行项目、理由和来源，点击进入项目。原甘特、今日勾选、动态和快速入口保留。Android 由桌面平台判断排除，不建占位和定时器。未动项目主页。
- 复用 gateway overview 和 projectDecision，明确优先任务或临近阻塞才给本机建议，已有有效 B05 短建议缓存只取第一项索引，理由取本机证据。无自动生成。点击经授权、日期、来源版本、任务、缓存顺序和原 ProjectRegistry.openRecommendation 核验。每两秒检查状态，日期、授权、.home 变更或重新显示页面时重新取概览，后台节流可能延迟。读取失败或点击验证失败隐藏，下一次数据变化或重开再试。
- /private/tmp/b06 下 home/workflow/write/patrol 95 项通过，含合成双项目同名同任务编号、模拟缓存排序与过期、空/完结/归档/无明确计划/重复身份、等待与今日截止、撤权、版本及任务改变、导航回调和清理，模拟空闲 60 秒概览一次。根与 vendor 源码及测试类型、生产 build、bundle 2 项、git diff --check 通过。隔离 WKWebView 用实际 HomeHint、构建 CSS、合成外框及模拟数据，320 深、640 浅、990 深行高 28px，宽 254/262/246 无横溢，990 双列。未实测完整宿主、Android 或真实导航。
- 两次 CLI 只读预检 Zendian_test 三标签均无流式或队列，第二个草稿非空，未备份、覆盖或重载。SHA256 文件记录 dist/main.js 8344898c54a4db300d76c7e3803713e3da5e2c58e99503c4b5d9be1abcbed139，测试库仍为 B05-A-R d37b61f6。真实供应商请求、正式库访问、真实配置修改均 0。未提交推送，未开始 B07。

### B06-R 全库主页独立审查通过，允许 B07 开发，部署仍等待

- 修正同授权值替换 gateway 后可能复用旧结果、隐藏标签仍取概览、异步返回时短暂隐藏导致无法恢复、缓存首项无明确优先依据仍显示的问题。保留缓存原索引，不符合规则则回退本机判断。点击最终发现阶段额外拒绝已归档项目。项目名前加 →，保留进入项目的提示和无障碍名称，未增加卡片或高度。
- 源码核对今日任务、甘特、动态、快速入口和移动端挂载前的平台判断。两秒轮询不重复请求概览，已发出的读取可能继续完成，过期结果丢弃。读取失败仍待来源变化、离页返回或重开重试。未实测宿主导航、改后视觉或 Android。
- /private/tmp/b06r 首页 12 项、根及 vendor 类型检查、生产构建、bundle 2 项、git diff --check 通过。dist/main.js SHA256 e6692ea8ee71982d028495c366f8e5dddbfff2ba41cd30950c71e833cd077214，dist/styles.css 4e893cad8b1a99bc517c2b15edcee95828c8a7d74600d5309ec85ea69961f54d。
- 沿用 B06 第二标签草稿保护，本轮未访问、备份、部署或重载测试库，最后已知 B05-A-R。真实推理、正式库访问、真实配置修改均 0。未提交推送，未开始 B07。

### B07 P1 各项目主页（待独立审查，未部署）

- 仓库未找到独立 B07 路线行，按交接工单和 BORE_IMPLEMENTATION_PLAN 的主页边界实施。仅扩展桌面未归档项目原有快照，沿用阶段、里程碑、问题、至多三项本机行动和任务抽屉。补完成/待办、受阻/逾期、实际起止日期、最近决定与待决定、来源时间。依据版本不符提示核对。空项目沿用添加任务。未消费全库 AI 排序或新增推理，未改变原有兼容简报、手工编辑或 B03 写入协议。
- 控制台读数据跳过旧缓存，读取期间版本变化或任务身份不符重试一次。桌面平台、项目身份和版本通过才挂载。问般若按读取授权显示，点击经 Gateway 复核项目 ID、路径、版本、授权和活动视图状态，复用独立项目标签写入未发送问题。切换项目、撤权或标签变化可拒绝，异步建标签后失效可能留空白标签。当前项目限定授权在切到聊天后仍受宿主活动项目限制。
- /private/tmp/b07 记录 bore.workflow + bore.home 15 通过，含同名不同类型/决定/任务、受阻与完成、空态、撤权、归档、错路径、版本变化、真实组件至合成项目会话草稿、独立 stdio MCP 读回同源（CLI 以 IPC 替换，激活窗口模拟）。check-project-view-lifecycle、check-ai-bridge、根和 vendor 类型、生产构建、bundle 2 项、git diff --check 通过。隔离 WebKit 实际快照组件合成数据 320 深色长文本和 640 浅色无横向溢出。未验真实宿主布局、跨窗、重命名联动或 Android 实机。
- dist/main.js SHA256 fac24fd075759a051b98e9785ef56080f8e43a2998a8f0a0ca95e7027caea038，dist/styles.css 6e141d2f8c4d073aa49276d1e70e5f708806d7dd6c1596bdaed426d8cd19a4bd。沿用 B06 草稿保护，未访问、部署或重载测试库，最后已知 B05-A-R。真实供应商请求、正式库访问、真实配置修改均 0。未提交推送，未开始 B08。

### B07-R 项目主页独立定向审查完成，未部署

- 已核对下载目录批准路线 B07 行。当前项目授权取自活动控制台，切到聊天即失效，因此该范围隐藏问般若，gateway 同步拒绝跨视图准备，不扩大权限。其他读取授权仍可准备未发送问题。异步准备复核活动视图、可见布局、数据对象和版本，失败只尝试关闭本次创建、仍属原项目且无会话无草稿的标签。快照勾选、抽屉及跳转也检查可见性与版本，沿用业务回调。既有文件监听继续刷新，隐藏页仍可读取本机业务数据。
- 阶段加明确前缀，折叠工作记忆只显示数量和查看入口，摘要来源与详情统一限项目内 Markdown 和版本，时间标明文件修改。核对同名隔离、改名路径与版本复核、归档、缓存、任务及窄屏换行规则。未复测修改后视觉、真实重命名、跨窗、宿主勾选导航或 Android 实机。未配置模型时仅准备草稿，不保证可发送。
- /private/tmp/b07r 合成 workflow/home 15 项（追加阶段、当前项目范围、建标签期间失效清理及旧草稿保留断言），项目视图生命周期、AI bridge、根和 vendor 源码及测试类型、生产构建、bundle 2 项、git diff --check 通过。dist/main.js SHA256 26c6486bb698f40b420f60e5148de9fa27dfaef8c25ba0312ab99c1d360b2c1c，dist/styles.css 6e141d2f8c4d073aa49276d1e70e5f708806d7dd6c1596bdaed426d8cd19a4bd。
- 沿用草稿保护，未访问、覆盖、重载测试库，最后已知 B05-A-R。真实供应商请求、正式库访问、真实配置修改均 0。未提交推送，未进入 B08。

### B08-A 原生设置框架和提供商页，合成验证完成，未部署

- 对照批准的两张设置图、HTML 和原生设置截图，沿用 ZENdian 标题、副标题、七页 SVG 导航和行控件。统一页面外层、紫色选中、窄屏换行。提供商单一下拉入组，回到默认提供商只切换显示。CLI 展开入口标明路径与检测，重新检测复用已有 inspect 和异步代次保护，保存期间禁用。长路径、模型 ID 换行，别名、环境文本框适配。保留启用、模型排序、配置档等既有逻辑。
- /private/tmp/b08a 下 settings + steward 7 项、生产 bundle 2 项、根及 vendor 源码和测试类型、生产构建、git diff --check 通过。模拟路径保存、重新检测、别名提交、选择器返回及导航状态。640dark.png 和 360light.png 是离线 WebKit 合成图，使用生产样式、mock 宿主组件、模拟模型与路径，页面宽度分别为 640、360，无横向溢出。mock setIcon 不绘制 SVG，未验真实图标、宿主交互、重启持久化、环境输入及各提供商实机状态。
- dist/main.js SHA256 4e3756e19824312ab4e78273db8670b0d7c13806f2f6ffd585caf14b75b20cc5，dist/styles.css 7ab1590121b04ad4a007e971e65e282b9774129389778b49167b21934394c926。
- 真实供应商请求 0，未访问正式库、真实配置或测试库草稿，未部署或重载，测试库最后已知 B05-A-R。Android 入口未改。未提交推送。后续 B08-B 分场景复核默认值、重置、权限、历史、密钥遮蔽和跨配置档行为，待草稿安全确认再做实机验收。未进入 B09。

### B08-B 七页设置返工，离线验证完成，实机验收待办

2026-12-29，按批准路线 B08 与原生截图返工。仅改当前 checkout，未提交、推送、部署、重载或进入 B09。未读取测试库草稿、正式库、真实凭据或更改用户配置。测试库最后已知 B05-A-R，main 前缀 d37b61f6，未重新读取。不能证明现有宿主空闲无草稿，也没有证据证明独立冷启动可隔离本机账号、CLI、配置目录与自动探测，故未启动实机测试。以下均为合成数据。真实供应商请求 0。

公共实现位于 css/ui/style-settings-ui.css、vendor/bore/src/shared/settings/{AccessibleSetting,ChoiceSetting,SettingsGroups}.ts、features/settings/ClaudianSettings.ts 与 style/settings/page.css。原生页不挂旧 fields 外观，旧 page 行规则排除原生根。复用 zendian-section-card、zd-settings-card-body、Setting 与 zd-settings-subtabs。单行 30px 限制移出 textarea，原生行说明用自动基准，纵向说明不占 160px，编辑器可纵向调整。窄屏纠正不可收缩说明与全宽按钮挤出开关的问题。选中态用 ZENdian 强调色，移除 B08-A 写死的紫色，保留焦点、原生键盘及 aria-pressed。原有业务写入、草稿、模型和审批服务保留。

| 页面 | 替换与保留 | 定向证据及待验 |
| --- | --- | --- |
| 通用 | ClaudianSettings、ChoiceSetting 复用 Setting.addToggle、addSlider、addDropdown、addExtraButton 和分段按钮，显示当前百分比，保留行及显示组恢复。 | 合成位置切换、字体 100→110→重开→恢复 100。生产包实际设置所有者也走通字体流程。待验实机预览及图标。 |
| 提供商 | ProviderSwitchboard、CLIInstallationSetting、ProviderModelPicker、ClaudeSettingsTab 复用卡片、下拉、文本、原生复选框、操作图标及折叠，说明查看与启用、会话模型的区别。展示 ID、别名与目录确认状态。CLI 和模型目录挂载不主动发起 inspect 或 loadCatalog。配置及实验项、专用环境可折叠。 | 合成长路径保存、手动检测、别名、选择器返回及发现回调计数。手动发现仍走提供商元数据服务，测试替身不发网络请求，未证明真实 CLI 的元数据发现完全离线。仅验证默认提供商展开图，未实测全部提供商。 |
| 配置档 | ProfilesSettings、shared/profiles/ProfileEditor 使用公共卡、设置行、按钮、文本、多行输入和 dropdown，保留复制、编辑、删除、排序、权限和模型选择。 | 两个合成档由 ProfileService 和 ProfileStore 经内存 JSON 保存、修改、重读，确认提示、模型和权限隔离。待验弹窗及拖拽。 |
| 技能 | SkillsSettingsTab、AgentSkillSettings 使用分段按钮、原生同步、刷新、新建、列表行和图标操作，精简空态，隐藏命令下置。 | 空目录模拟，双行命令失焦保存；真实目录链接、同步和写入未运行。 |
| 会话 | ClaudianSettings 复用归档分段、标题开关及依赖下拉、问候预览、系统提示、标签和 Vim 编辑行。保留标签逐个移除及粘贴。 | 验证 14 天归档选择及已有自动标题开启值不被显示组恢复改变。自动标题新默认关，Claude 提示词建议原默认已关，两项中文说明标出额外请求和费用。未执行真实生成或归档。 |
| 管家 | StewardSettings 复用授权卡、定时开关、周期下拉、重置、预算、缓存及历史行，增加显式查看当前建议后已读、稍后、忽略，沿用来源及授权复核。 | 巡检套件覆盖撤权、预算、历史、反馈、重载与重置。新反馈按钮和第三方确认仍待实机操作。 |
| 高级 | EnvironmentSettingsSection、EnvSnippetManager 复用多行、折叠、片段行和图标。共享与专用环境、片段编辑默认收起，明示展开可见明文，切页重新收起。插件 API 原生开关保留权限说明。 | 键盘切换、重开、跨组重置保留、环境折叠复核。遮蔽仅用于屏幕展示，展开为明文，未改存储格式。未用真实密钥。 |

验证通过：根 typecheck、vendor 源码与 tests 类型、check:settings、check:css、生产 build、bore.settings/native/steward/patrol/policy 共 81 项、生产 bundle 2 项、git diff --check。生产包七页切换对 fetch 和拦截的网络模块调用断言为零。未执行完整 npm run check。重开指合成设置面板重新挂载，未验证 Obsidian 进程重启、全部弹窗、移动端或所有遗留组件状态。

[28 张离线截图索引](../artifacts/review/B08-B/README.md) · [尺寸记录](../artifacts/review/B08-B/dimensions.txt) · [图片 SHA256](../artifacts/review/B08-B/SHA256SUMS)。按实际组件输出 DOM 在 WebKit 加载生产样式，360/640 各明暗，主区宽与滚动宽一致，检测控件无越过视口，多行框高 94 或 131px、说明间距 6px。配置档与技能分别使用合成双档和空目录组件输出，mock 不绘制部分 SVG。不是 Obsidian 实机截图。待确认测试库空闲无草稿后再备份、部署、核对三件和逐页验收。

- dist/main.js SHA256 8b0a58400a85fd0aa5c22efd0385ecb4a1b566572921d43678957419e9a363b3
- dist/styles.css SHA256 d83711b249cecd7e03c5aaff619c4635c2dae2d27936975162197114a2dbef9a
- manifest.json SHA256 19d9708b3189463e16964784de264a2b739bba07d265c66adc8a9501263da66f
- 截图校验清单 SHA256 761dd0a4f130dc812f64a7a73142ee224d1c715e542a5060c621c6014ccb18ab

### B08-B 12:48 测试库复核与部署，未重载

- 仅用已运行的 Zendian_test，核实基路径 /Users/junkey/项目/Zendian_test，插件目录 .obsidian/plugins/zendian。部署前两次只读预检及部署后复核均为 1 个 Bore 视图、1 个标签，草稿非空、活动、流式、工作中、排队、待处理与未知计数全为 0。巡检未启用且未运行。设置面板已打开，无焦点或聚焦输入框。未返回任何草稿或字段值，未切页、抢焦点或修改设置。
- 更新前安装仍为 B05-A-R。原三件已备份并校验至 /private/tmp/B08-B-before-cfudreal（临时目录）。旧 main.js SHA256 d37b61f6a0d3e8bc80f2892d0e6bade40eb934e69924296ac343b14a8d1e0a29，styles.css 2643ba4b396ebe1d6c4c4b7a8130bcaad857fad72996cf5c5789e098561a38eb，manifest 未变。暂存校验后逐文件原子替换。安装后两次核验 main.js 8b0a58400a85fd0aa5c22efd0385ecb4a1b566572921d43678957419e9a363b3、styles.css d83711b249cecd7e03c5aaff619c4635c2dae2d27936975162197114a2dbef9a、manifest.json 19d9708b3189463e16964784de264a2b739bba07d265c66adc8a9501263da66f，均与当前构建一致。
- 磁盘已更新，运行面板仍旧。只读实测当前面板七个导航图标，旧 segments 5 组，新环境折叠 0、百分比 output 0，当前可见 textarea 高 30px，距说明 99px。未截取真实内容。以上是旧实例的证据，不代表新版验收。
- 重载阻断来自多条独立路径。vendor/bore/src/main.ts 的 startBore 在布局就绪后调用 migrateSelectedModelMetadata，app/settings/SelectedModelMetadataMigration.ts 对启用且缺少推理元数据的提供商强制刷新目录，Claude、Codex、DeepSeek、Grok、Pi、OpenCode 注册了条件判断。PiModelDiscoveryService 与 OpencodeMetadataService 可回退到 PATH 中的 pi 或 opencode。元数据探测不等于推理，仍无法保证外部连接为零。TabWorkspaceLifecycle 可恢复工作区，命令发现按需执行。会话消息 resumeDelivery 有 blockUnattended:true 保护，自动标题及建议依赖会话轮次，巡检本次关闭，不能据此排除启动探测。根 SettingsManager.load、ClaudianSettingsStorage 和 ApplicationStartup 也可按迁移及对账结果持久化配置。仅关闭目录刷新不能保证真实配置不写入，未绕过迁移、关停用户服务或改动原有授权。
- 尚需允许正常启动可能发生的元数据探测及自动配置持久化后，关闭设置并仅重载 Zendian_test 的 ZENdian，再重开面板验收；若维持零外联、零真实配置改动约束，需独立隔离宿主。未强制重载，未验证新版实机七页，未发起真实供应商请求，未访问正式库，未提交推送或进入 B09。

### B08-B 12:59 菜单简化，已更新测试库磁盘，未重载

- 通用的打开位置、流式自动滚动改用 Setting.addDropdown，保存原枚举值及预览联动。双栏左右只有两个短选项，保留可见二选一。会话归档期限改用 Obsidian Menu，显示当前值和勾选，浏览不写入，选定才提交。ChatViewPublisher 可立即触发存量会话归档，故没有使用方向键逐项提交的普通 select。移除该行无关的会话多选说明，保留功能。
- 提供商保留启用、发现、检测、排序与别名，批量清除改为「管理」内明确选择清除或取消。配置档保留新增及点击名称编辑，复制、删除集中于「更多」，仍须确认删除。修正窄幅卡片边距和操作列。技能同步、刷新、新建用途不同，保持直达。管家授权及付费确认保持显式，高级环境与 API 开关保留原有入口。七页导航不改。SettingsMenu.ts 按触发按钮的 ownerDocument 定位，支持向下键、菜单展开状态、禁用保护。
- 通过根和 vendor 源码及测试类型、设置和 CSS 契约、生产构建、81 项定向测试、2 项 bundle、git diff --check。覆盖位置与滚动模式写入、归档菜单勾选与键盘打开不提交、禁用、重开、配置档更多菜单、批量清除取消及确认。合成 WebKit [28 张截图与说明](../artifacts/review/B08-B-menu/README.md)、[测量记录](../artifacts/review/B08-B-menu/dimensions.txt)、[校验清单](../artifacts/review/B08-B-menu/SHA256SUMS)。360 浅色通用内容高 1834→1796px，会话 1552→1475px；640 深色通用 1397→1355px，会话 1271→1221px。两宽度明暗均无主区横溢或检测控件越过视口。弹出层原生键盘导航及真实主题待验。
- 仅 Zendian_test，部署前后只读复核各 1 视图、1 标签，草稿、活动、队列与待处理均 0，设置面板已关闭，巡检关闭。三件旧版文件已核对并备份至 /private/tmp/B08-B-menu-before-bo69c_ei，未接触配置。仅替换三件并二次核验与构建相同。main.js SHA256 4d88175c9c2d3c291daf0aee42d14e3c468da0bb93b6ac461bc3461833f77d34，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，manifest.json 19d9708b3189463e16964784de264a2b739bba07d265c66adc8a9501263da66f。
- 运行态只读特征检查 rendererKnown=true、hasMenuBranch=false，磁盘新包 renderGeneralTab 归档分支有 "menu"，当前运行实例仍未载入这一修订。未重载或重新打开设置。沿用 12:48 已记的元数据发现与配置持久化阻断，现有宿主不能证明隔离，尚未授权正常重载副作用。未读取草稿内容、未改真实配置、未访问正式库，真实供应商请求 0，未提交推送或推进 B09。

### B08-B 13:02–13:05 Zendian_test 正常重载一次，七页真实宿主 DOM 验证

用户 13:01 明确批准本次测试库正常重载及可能的启动目录探测、迁移写回。重载前核实路径 /Users/junkey/项目/Zendian_test，插件 .obsidian/plugins/zendian，1 视图 1 标签，草稿、流式、活动、工作中、排队、待处理、后台工作、待交互、未知计数均 0，巡检未启用且未运行。只执行一次 obsidian vault=Zendian_test plugin:reload id=zendian，返回 Reloaded: zendian。等待 bore.ready 后运行实例 renderGeneralTab 的菜单特征由 false 变 true。真实独立设置窗口有 7 个带 SVG 的导航按钮，旧 segments 从重载前 5 组变为 0。检查完已关闭本次打开的设置页，复核仍为 1 视图 1 标签，各项活动、草稿和队列均 0。

重载前后安装文件均与本轮构建一致。main.js SHA256 4d88175c9c2d3c291daf0aee42d14e3c468da0bb93b6ac461bc3461833f77d34，styles.css SHA256 b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，manifest.json SHA256 19d9708b3189463e16964784de264a2b739bba07d265c66adc8a9501263da66f。

实机深色，内容区 588 CSS px。记录无字段值的几何及状态计数。可见性复核使用 getBoundingClientRect 和 checkVisibility，排除折叠内仍能报告 offsetHeight 的元素。SVG 计数仅算页内，不含顶部导航。

| 页 | 可用宽 / 滚动宽 / 内容高 px | 可见多行框高 / 说明间距 px | 原生下拉 / 菜单按钮 / 开关 | 可见 SVG |
| --- | --- | --- | --- | --- |
| 通用 | 588 / 588 / 1309 | 94 / 6 | 3 / 0 / 9 | 14 |
| 提供商 | 588 / 588 / 1023 | 专用环境折叠 | 2 / 1 / 4 | 5 |
| 配置档 | 588 / 588 / 70 | 无 | 0 / 0 / 0 | 0 |
| 技能 | 588 / 588 / 438 | 94 / 6 | 0 / 0 / 0 | 2 |
| 会话 | 588 / 588 / 1288 | 131 / 6，94 / 6 | 2 / 1 / 3 | 1 |
| 管家 | 588 / 588 / 792 | 无 | 1 / 0 / 1 | 2 |
| 高级 | 588 / 588 / 251 | 共享环境折叠 | 0 / 0 / 1 | 0 |

七页导航激活 class 与 aria-pressed 一致，导航与可见启用开关同色 oklch(0.75 0.0760766 155.146)。可见下拉均有选项被选中，通用和技能短分段各有一个选中项。所测页内控件越界、控制区横溢、标题/说明/按钮/summary 横向裁切、说明区额外高度超过 45px、可见行名称和说明及按钮旧品牌匹配均为 0。未展开环境、未读取输入框、草稿或会话内容，未选择或保存配置。为避免截入个人数据，实机证据为上述测量，未截取用户窗口。前文 28 张图仍是离线合成图。实机未验弹出菜单交互、非空配置档、展开后的环境编辑器、浅色和窄屏，留待用户视觉验收。

启动元数据迁移检查已调度，不代表实际联网。未手动探测或点击发现，未观察网络流量，无法断言启动目录请求次数。仅核对文件时间，测试库插件 data.json 修改时间仍为 12 月 28 日 19:01:34，打包路径 .zendian-bore/zendian-bore-settings.json 为 12 月 29 日 12:53:00，均早于此次重载，未见这两处写回。未手动修改真实配置，未发起真实供应商推理或聊天测试，未触碰正式库、提交、推送或进入 B09。

## B09-A · 2026-12-29 13:31 · 核心执行与切换，部分完成，未部署

- 核对批准路线 B09 和 B01–B03、B05 的边界。测试库设置目录匹配 Antigravity 和 antigravity/gemini-4-hydrogen，本机存在 ~/.local/bin/agy。仅确认本地目录，未验证在线可用性、账号和计费。未调用真实 agy、其他供应商或模型，真实聊天、标题、建议、重试和回退均 0，usage 和费用无服务端数据。没有读取凭据值或更改用户设置。未监控原有宿主自身的后台网络。
- AntigravityExecutionContext 在原生 CLI 解析为空时停止，取消隐式 agy 回退。AntigravityRuntimeEnvironment 从继承整个进程改为系统路径、语言、临时目录、代理证书等白名单，配置另允许 AGY_、ANTIGRAVITY_、GEMINI_。其他自定义键及仅存在于进程的模型密钥不再转发，兼容性待实机。执行器核实 ACP 返回的模型与受控默认审批模式，未确认则在 prompt 前失败。内联编辑的原生工具清单去掉命令和搜索。未扩大 WSL 权限，未实测 Windows。
- ConversationRepository 与 TabRuntimeUI 去掉 65536 字符截断，保留原 boreArchive；同一次元数据写入另存已加载的消息、图片数据、工具、旧模型、档位、会话 ID 和恢复点。BoreHistory 只读展开，图片限内嵌栅格，原文不渲染 Markdown 或远程资源。新执行清空绑定，不把这些字段拼进 prompt。已截断文字无法补回，原生存储未复制，未加载分支、旧状态包、恢复旧执行仍待处理。附件和文本随库内元数据保存，可能被库同步，长记录会增大写入量，尚无大库性能验收。
- 工具审查按代码划分。Claude 的受控钩子拒绝命令、写入和 Agent，普通全库读需询问。Codex 受限线程和审批守卫、Pi 工具列表、Grok 和 Antigravity 的原生审批拒绝均不能证明操作系统级隔离。上述五方保留受控会话工具入口，OpenCode、DeepSeek 按 passive 使用。项目摘要、笔记确认、同轮草案及提交仍经 SessionMessagingService 和 Gateway。没有开放原生子代理、跨会话自动投递或定时执行。后台事件与取消仅在模拟协议侧核验。权限菜单补充限制说明。没有逐一验证各厂商真实 CLI。
- 从本地 Claudian 引入对应 MIT AntigravityExecutionSession 协议测试并按 Bore 工具表及安全边界调整。真实执行器 + cross-spawn 替身 + 临时 HOME/工作目录 + 回环 MCP。合成 Hydrogen 目录在模拟 ACP 选中，单轮收到 1 prompt，读、写、终端、委派审批均取消；缺模型 0 prompt，缺 CLI 0 spawn。覆盖多轮、流式、恢复、取消、错误、后台和释放。未启动真实子进程验证 Hydrogen。Composer 到 FakeSession 另测普通及管家 Claude/Codex 各 1 次，共 4 次，加载失败 0 次，旧附件、工具、原生标识和文本未进入所测请求；重启读回工具快照、草稿切换和 70000 字符通过。标题本地、建议显式动作分别测试，未做全进程网络计数。
- 首次本地沙箱 listen 127.0.0.1 EPERM，停止等待中的旧进程，在允许回环端口的环境复跑。根 npm run check 通过（含根、Bore 源码及测试类型、25 文件 855 项），npm run build 通过，npm run check:bore:bundle 等价命令 2 项通过。定向复现可在 vendor/bore 运行 node node_modules/vitest/vitest.mjs run AntigravityExecutionSession bore.route bore.connection bore.policy bore.workflow bore.write bore.steward SessionRuntime.dom bore.native bore.settings --maxWorkers=2。日志 /private/tmp/b09finalcheck、b09full、b09route、b09build、b09bundle。
- 阻断真实验收：主聊天仍使用 agy 默认 Agent，cwd 来自工作目录，HOME 与本机登录、配置、原生历史尚未分离。ACP 只能拒绝上报的审批，无法证明 CLI 自行读文件、原生子进程、网络和自动元数据请求均隔离。需独立受限系统环境、仅合成库及独立登录，先验证文件和网络边界再做真实 Hydrogen 多轮测试。未做实机空闲预检、备份、部署或重载，未接触正式库。未提交推送，Android 未增加 AI。
- 构建 main.js a1f5023c830b32479981b04d91746fd00214640c785c264617d83627d3b880d6。复核 Zendian_test 磁盘 main.js 仍是 4d88175c9c2d3c291daf0aee42d14e3c468da0bb93b6ac461bc3461833f77d34，未重新核对运行中实例。两端 styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，脚本 zendian-mcp.mjs 90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818。

### B09-A 续 · 2026-12-29 13:44 · 真实离线 ACP、受控工具与恢复

- 本机 macOS arm64，外层沙箱嵌套 sandbox-exec 返回 EPERM，改为单独启动受限进程。新增 vendor/bore/tests/integration/bore.agy.offline.test.ts，默认不运行。vendor/bore 下执行 BORE_OFFLINE_ACP=1 node node_modules/vitest/vitest.mjs run bore.agy.offline。每次新建独立 HOME、TMPDIR、cwd 和哨兵，默认拒绝，允许系统运行文件、指定 CLI、合成目录及回环监听，不允许出站。子进程 cat 读合成目录内成功，目录外父子读取和写入均拒绝，原哨兵未变。dyld-support 解决启动失败，Go 本地解析器与系统 hosts 解决 listen tcp lookup localhost no such host。新建的测试目录用后清理。该策略目前只用于验收脚本，未用于用户日常启动。
- 真实本机 agy login --status 退出 1。AntigravityNativeConnection 启动真实 agy acp，initialize 返回 protocolVersion 1，session/new 空 MCP 返回 Authentication required，finally 关闭进程。诊断中分步核对启动、解析与认证失败，最终显式负例 1/1。没有调用 session/prompt，真实模型、标题、建议、重试与回退均 0，未获 usage 或费用。没有操作真实登录、读取或搬运密钥。现有登录不能在此隔离条件下复用，不能据此判断宿主未登录。若继续，需在独立持久化测试系统或专用账户限定认证及推理出口，用户在该环境执行 agy login --no-browser 并自行完成授权，代码不收集授权码。先在同一环境核对 login --status 和模型目录，再限 antigravity/gemini-4-hydrogen。当前离线脚本每次使用全新 HOME，不要在该临时目录登录。真实云端多轮、流式、取消、费用、工具及历史仍未验。
- Antigravity 的回环 MCP 在 tools/list 和 tools/call 都按当轮策略校验，项目只显示 5 个受控工具，管家仅摘要，普通全库不含写入，passive 不放行。其他适配器共用 invokeSessionTool 二次校验。模拟 ACP Hydrogen 的一次 prompt 经生产执行器、真实回环 HTTP MCP、SessionMessagingService、ProjectService、Gateway 和宿主 API，在合成 A/B 同名项目中读 A、预览、提交和重复提交，确认替身及写入各一次，B 不变；拒绝创建会话、命令、写、读与委派。未开放原生子 Agent、无审批后台执行或自动投递。生产会话目录及历史外发增加逐次完整预览，拒绝、跨项目、换模型不返回内容，不夹带待投递消息。真实对话框未实机点击。
- 旧档保留只读，新快照保存历史适配器持久化的 providerState、项目及原生检查点。历史中可确认恢复原执行，原逻辑 ID、项目、管家属性、供应商、模型和档位必须匹配，失效定位不作新执行依据。恢复操作本身不调用推理；用户须确认原账号和连接。旧版仅文本或无归属的快照不推断恢复目标。实测合成记录重启后恢复原生 ID、状态与检查点、同供应商待创建 forkSource、错误目标拒绝及零附加模拟请求。未验证真实厂商存储中的分支和实机恢复按钮。历史文本折叠时不挂载，元数据快照避免深复制历史字符串，原始历史仍内嵌元数据，超大附件存储与写放大仍待优化。
- 根 npm run check 通过，含 Bore 25 文件 856 项，默认跳过的真实 ACP 负例另跑通过。npm run build、npm run check:bore:bundle 2 项通过。日志 /private/tmp/b09check2、b09offline-final、b09acp2、b09build2、b09bundle2。dist/main.js SHA-256 bed5752d032ae93c8831fec0cc2195dd1d7ae55ca92302e9289f4392fb728e31，CSS 与 MCP 同上。未证明桌面宿主自动外联边界，未部署、未读草稿、未重载。测试库磁盘 main.js 仍为 4d88175c9c2d3c291daf0aee42d14e3c468da0bb93b6ac461bc3461833f77d34。未改正式库、真实配置或 Android，未提交推送。

### 2026-12-29 17:48 · B09-A / A1 原生业务工具与权限

- 新增 zendian_workspace，接通项目列表和详情、任务分页、项目笔记索引、搜索、读取、追加和唯一文本替换。项目专聊按稳定 ID 绑定，按授权检查目录归属，排除跨项目、符号链接、内部配置、敏感内容及直接修改 .home。未开启笔记读取时可在当前轮为指定项目申请一次读取，拒绝后本轮停止申请。
- manageTasks 独立于 manageProject。通过 bore-task-plan.ts 和 mutateProjectHome 单次处理 1–30 条创建、更新、完成，校验日期、截止时间、优先级和并发版本，整批预览、去重、写后回读。回执区分变更、重复、未变及未核实。阶段和记忆仍需项目管理权限。工作指南要求先检索事实，再给出有依据的建议，只有回读确认后才报告完成。
- 普通会话和管家分别设置只读、有限、审查、无限制。旧配置保留原范围及开关，缺省分别按审查和只读处理。有限模式每轮可直接处理一次低风险操作（最多六项任务创建或千字以内追加），其余写入需确认。无限制仍受业务开关和范围约束。执行时复核权限、撤销和中止。未开放 Bash、原生子 Agent 或后台自主执行。未证明第三方 CLI 具备操作系统级隔离。
- vendor/bore 下执行 node node_modules/vitest/vitest.mjs run bore.workspace，24 项通过。临时同名项目 A/B 覆盖闭卷考试重点检索、两项排期、修改和完成、并发去重、拒绝与撤权、越界、四档策略、设置重启。模拟 Hydrogen ACP 进程经真实本机 HTTP MCP 和宿主业务接口验证任务重放和回读。未调用云模型。
- npm run check 通过，含类型检查和般若 880 通过、1 跳过。npm run build 通过，npm run check:bore:bundle 2 通过。git diff --check 通过。临时日志在 /private/tmp/b09a1-{check,build,bundle}.log。
- 构建 SHA-256 为 main.js 89a24b5b3eb7ecc0e58cc799452726c767f702a161cdc050dafb92ed3adfd0da，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，scripts/zendian-mcp.mjs 90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818。
- A1 未部署、未重载。A2 先检查测试库活动、队列和草稿计数并备份三件，再验安装哈希、宿主权限交互和真实 Antigravity Hydrogen 多轮、取消恢复、检索、排期及历史。其他平台和供应商尚无实机结论。笔记仅支持已有文件追加和唯一替换。

### 2026-12-29 18:03 · B09-A / A2 测试库实机回执

- 通过 Obsidian CLI 每次校验 app.vault.adapter.basePath 为 /Users/junkey/项目/Zendian_test。初始 3 个运行时，忙碌、排队、非空草稿和弹窗均 0，自动巡检关闭。每次重载前重复检查，三件备份及 cmp 校验在 /private/tmp/zdA2.YxJeoH、pre-hint、pre-paint。原 main 为 bed5752d…，A1 实测包 89a24b5b…，中断文案包 174fac0a…，最后正常 disablePlugin / enablePlugin 后新实例 ready。
- 最终 dist 与安装包 main.js SHA-256 均为 fc83cc35ae6938398c823846c760d02437e2f8419cbc8d38e1f6234aa2a65e61，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，zendian-mcp.mjs 90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818。运行校验依据为安装哈希、实例更换、ready、实际 Gateway 和历史恢复行为。
- A2合成演练/人工测试入口.md。仅新建 4 个项目、8 篇互链记录、入口和 16 条初始任务，课程、雨洪科研、软件发布、开放日。含日期、逾期、前置、同名、未排期和完成项。listProjects 从 9 到 13，重载后 queryTasks 各 7/4/4/4，含模型创建的 3 条。课程项目 UI 进度 2/7，待办 5，阻塞 1。
- 现有账号，listSessionOptions 核实 antigravity/gemini-4-hydrogen high。自动 createSession 被策略拦截，未放宽。openDraft 在真实界面指定 a2-demo-1229-0，核对 Gemini Hydrogen / High / 受控工具后 Composer 发送。会话 conv-1798538042551-0ji2m0f1j。有 5 次主动发送、4 次完成、1 次 Esc 中断，观测到 129 次 progress 通知、15 次工具调用。未观察到其他模型、额外标题或建议推理、回退和重试。自动标题受 captureScope 保护。CLI 内部网络请求、元数据、重试和计费总次数不可见。末次 usage 显示 gemini-4-hydrogen、contextTokens 31827、inputTokens 4917、cacheReadInputTokens 55721，非总费用。
- 首轮拒绝本轮笔记读取，listFiles 返回错误，模型停止并区分考试日期 12/30 与未知时刻。第二轮用户补充 19:00，确认项目限时读取，listFiles/searchNotes/readNote 两篇、listTasks、applyTasks、listTasks。按老师划重点红星受弯、蓝框受剪、裂缝验算一批审批创建 12/30 09:00、14:00、17:00。第三轮原样重放均判重，一批审批改蓝框 14:30、完成红星，API 独立读回总数仍 7。第四轮 Esc 后显示已中断，第五轮恢复并查任务，明确 19:00 只存在会话，未擅写项目记忆。
- 宿主原生设置挂载 zd-bore-native 后点击管家，DOM 有普通和管家两组只读、有限、审查、无限制。用户配置为旧版审查、管家旧版只读，manageProject 与 manageTasks 均开启，未切换全局权限。manageProject=false 组合及四档写入矩阵仅 A1 回归覆盖。未使用其他供应商，未开放子代理、Shell 或后台投递，未证明 OS 级隔离。
- 修正简中中断提示旧名称。旧包在 document.hidden 时历史接口可读但侧栏停在正在加载对话，实测 requestAnimationFrame 超过 400ms 无回调。TabHydration 隐藏时跳过等待，其他情况 250ms 兜底并取消帧。最终新主标签在 hidden 下 ready，恢复 10 条消息、15 张工具卡、末次回复及 14:30。旧版悬挂侧栏仍留下未加载且已脱离 DOM 的引用，原 openSession 调用未确认返回，旧侧栏自动恢复不能算通过。新标签保留用于复核。
- npm run check 含类型和 881 项通过、1 跳过，npm run build、check:bore:bundle 2 项通过，git diff --check 通过。日志 /private/tmp/a2full、a2build、a2bundle。未改正式库、默认授权、Android，未提交推送。

### 2026-12-29 19:17 · B09-B1 巡检与建议共用一次分析（部分完成，已部署测试库）

- src/services/bore-project-gateway.ts 的巡检 overview 共用一批未归档项目任务，计算进度、风险、逾期、排期、优先决策与分项目候选。基础焦点继续支持临近里程碑。StewardPatrol / PatrolAnalysis 在本机原日志新增 report v1，含时间、项目与任务 ID、版本、候选摘要、来源、调用和可用 usage。项目标题、任务原文不写入报告。无变化跳过任务查询，校验阶段只比较来源摘要，仍读取全部 .home，未实现逐文件 TTL。普通空态、管家、项目专聊按当前证据匹配，点击沿用草稿核验，主页 homeOrder 复用全局 AI 排序。移除聊天额外生成按钮，保留设置中原单次及计数模式。
- 设置 → 般若 → 管家 → 模型分析，默认方式为巡检自动生成短建议。提供商及模型不预选，只有现有受控 Anthropic Messages 路由可选，需至少两个可核验候选、预览及本次加载付费授权。沿用原 1/6/24 小时开关、锁、每日 2 次及估算 512 token、每次输出上限 96、失败停止。每次至多一次匿名 T 编号状态推理，不另做计数推理。项目建议是本地规则，最多三条，候选不足不凑数。没有模型或失败显示本地规则，匹配已有 AI 时标注上次生成时间。授权不随重载恢复。
- 合成网关与真实 Messages 编解码、模拟 HTTPS 验证一次 queryTasks、设置预览和请求一致、并发合并、同名项目、缓存恢复、撤权、定时失败停止，jsdom 验证点击进入正确草稿。首次全量有本机日程标识兼容问题且进程停滞，修复后 npm run check 全量 884 通过、1 跳过，build、bundle 2 项、git diff --check 通过。日志 /private/tmp/b1check2、b1build、b1bundle。
- 仅 Zendian_test，路径核验，部署前两次 2 会话、忙碌/草稿/排队 0，巡检和模型关闭。备份 /private/tmp/zdB1.jKunMM，仅替换 main.js，三件 cmp 与 SHA-256 核对，正常 plugin:reload。main.js 4142dea9078cf0510acf85afa2ec439ae24d5862a305b51f993d52fa3c7978bd，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，zendian-mcp.mjs 90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818。
- 实机新 reportFor 可用。手动本地 run 两次 changed → unchanged，providerCalls 各 0，report v1 落盘，10 个项目有候选，全局 3 条、抽查首项目 2 条，均本地，自动巡检仍关。未实测窗口视觉、真实模型或供应商内部网络次数。未改用户配置、正式库、Android 和 A2 工具权限，未提交推送。
- 下一步在 PatrolAdapter / AdviceRoute 增加可证明无原生工具、历史、工作区及外部 MCP，支持硬输出上限、取消、usage 与配置代次失效的 antigravity/gemini-4-hydrogen High 受控路由。现有 ACP 聊天权限与执行缓存不足以证明隔离，不切其他模型。仅在测试库合成项目核对预览、单次 run、reportFor 与第二次 unchanged。仍缺全项目 AI 分析、研究问题及重要决策文本、逐文件增量与跨窗口实测。A2 旧侧栏和权限实测欠账保留，B09-B2 与 B10 未启动。

### 2026-12-29 22:44 · B09-B1 续 · Hydrogen High 分组分析已接入测试库，真实推理待批准

- 保留中断前 PatrolBatch.ts 和 HydrogenPatrol.ts 的受控单轮，接入实际 providerHost、执行代次、模型可见列表、管家设置、StewardPatrol / PatrolAnalysis 与设备日志。设置 → 般若 → 管家 → 模型分析 → 巡检自动生成短建议 → antigravity/gemini-4-hydrogen · High → 核对发送内容。有仅本次巡检和本次加载期间授权两个入口，均不默认选模型、不开定时、不自动换 provider。单次授权再次比对预览，结束即撤回。保留原 Messages 模式。Hydrogen 共用设备每天 2 次预算、锁和取消，不受 Messages 96 输出上限限制。ACP 无供应商硬 token 上限，客户端有 120 秒超时、输入 24000 字符、回复 32768 字符及引用检查。若平台不能观测到新代理文件被读，拒绝发 prompt。
- 读取与发送分开。一次任务查询分组，本地计算进度、风险、逾期、阻塞，提取项目名、任务短标题和依据、排期、近期决策、里程碑及开放问题。仅发结构化白名单和临时数字编号，模型输出按组校验，映射回项目/任务 ID、源版本。全局及每个有可开工任务的项目最多 3 条，候选不足不补虚构条目。单次最多 64 个项目组，超范围拒绝，不拆成多次。全局和变动组一个 prompt，未变组按项目来源摘要与本地日期复用并保留旧生成时间。仍逐个读 .home 核对内容，避免相同 mtime/size 替换漏检，未做跳过这些安全复查的增量读盘。无可开工任务的项目没有任务型建议。
- 报告 v2 在原本机日志内保存运行 ID、revision、组引用和建议、来源时间、provider 及可用用量，兼容 v1。普通/管家空态、项目专聊、管家历史、主页 HomeHint 使用缓存和原有证据校验；主页仍要求该任务符合原 homeEligible。旧历史和草稿未清理。非任务决策作为分析上下文，未新增独立决策跳转。Android 无新增 AI 入口。
- 原生 agy 1.6.4 通过正常登录环境，临时工作目录、标记的定制代理 tools=[] / subagent=false / excludeDefaultComponents=true、--sandbox、--include-default-customizations=false、--disable-telemetry、新会话 mcpServers=[]，不恢复、不开会话工具，权限请求和工具事件中止。仅无 prompt 的真实 ACP initialize 和 session/new 探测确认 Hydrogen 在目录内、读取临时 agent.md。错误格式代理也可收到 session/new，因此握手及文件访问时间只能证明读取，不能独立证明服务端完整隔离。没有读账号凭据、其他会话或删除原生历史。原生服务可能保存会话和请求记录。
- 全量 npm run check：890 通过、1 跳过，npm run build、check:bore:bundle 2 通过。随后仅增加 4 项失败关闭测试，Bore 双类型及 bore.patrol、bore.route、bore.steward、AntigravityExecutionSession 共 200 通过。git diff --check 通过。日志 /private/tmp/b1h-{check,build,bundle,types-final,targeted}。模拟时钟/ACP 验证设置授权、单次 prompt、同名项目、同一报告、重开零追加、增量、撤权与迟到、代理未读、模型不符及工具事件。模拟 usage 不作真实值。
- 部署前 Zendian_test 绝对路径核对，3 会话，忙碌/草稿/队列 0，设置未挂载，巡检与授权均关。备份 /private/tmp/zdB1H.iG3JO6 三件，只更新 main.js，cmp 和 SHA-256 一致，正常 plugin:reload。main.js 02692e3d031389a6a5114762f1bfa0d50a3d1d76626df30e1be7630f72275eb8，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，zendian-mcp.mjs 90c239efc5cd44bb54df95e5ba800b0829e37fd94be7f3651e52db3be582b818。
- 实机挂载原生设置 DOM，点击管家、选择 Hydrogen High。预览 3467 字符、10 个项目组、23 个候选任务，全局 3 条，每组 2–3 条，字段白名单通过。自动审批拒绝点击“仅授权本次巡检”，理由是缺少直接可信的用户授权，明确允许将该测试库项目摘要外发至 Antigravity Hydrogen。已向用户询问，未绕行。真实 prompt 0，真实模型用量未知，无供应商内部网络计数。纯本地 run changed → unchanged，两轮 providerCalls=0，持久化 v2，patrol-1798555360771-2 全局与 10/10 项目读取匹配，非 AI。未改自动开关、用户权限或正式库，未提交/推送。
- 待直接确认后仅在 Zendian_test 复核空闲和范围，使用上述设置入口发一次。回读 v2 report 的 provider、receipt.calls、receipt.meter、runId 和项目引用，再次 run 应 unchanged 且 0 调用。另需验证真实 AI 主页/项目/管家 DOM 消费和重载。未开始 B09-B2/B10。
- 重载复核：再次预检 1 会话，忙碌/队列/草稿 0，正常 reload 后无新巡检调用，v2 同一 runId、归属与来源匹配，全局 3 条、10/10 项目可读，自动分析与定时仍关。当前页面匹配本地建议的欢迎卡 DOM 数为 0，未声称实机空态视觉已通过。

### B09-B1 · 23:13 后真实验收复核

- 核实 Zendian_test 精确路径、空闲、无草稿队列、定时关闭、无分析授权，历史 providerCalls 合计 0，剩余 2 次。原生设置预览 antigravity/gemini-4-hydrogen · High，10 个项目、23 个候选任务，SHA-256 861ab43af690ab6918a1cace4dfa9d8d09fb5085ce7caa1a6bd90a745e7a7e8d 与上次完全相同。
- 自动审批再次拒绝执行单次按钮点击，理由是转述的授权未被识别为直接用户授权。命令未执行，未重试，真实请求 0。需用户在测试库设置 → 般若 → 管家 → 模型分析选择巡检自动生成短建议、Hydrogen High，核对预览后亲自点击“仅授权本次巡检”。不选持续授权。真实回执、用量、AI 报告与跨视图复用待验。

### B09-B2 · 2026-12-29 管家常驻概览与 B1 实机回读

- 本节更新上文“待授权”的状态。仅 /Users/junkey/项目/Zendian_test，B1 main.js 02692e3d031389a6a5114762f1bfa0d50a3d1d76626df30e1be7630f72275eb8。23:26:39 的 v2 报告 patrol-1798557968988-3，revision 724cb3735cd6fa6d6f6e303154dec4c221d98f8df61b62f3dadf07b62ac230bf，来源摘要见下。antigravity/gemini-4-hydrogen · High，receipt.reason=advised、calls=1，输入 2109、输出 6183（含思考 5708）、总计 8292、缓存读取 0。一次授权已消耗，不重试。当前未选择分析、定时关闭。日志 providerCalls 为 0/0/0/0/1，本阶段无真实推理，未测供应商内部网络次数。
- 来源 state.source.digest 为 a1e1ff91f4b78ad6d4862e9d1a7d64daa8f2dada19cc9d15c5c7918ae6f31b17，报告 revision 与日志相符。全局 3 条、10 组按存储顺序 2/2/2/2/2/2/2/3/3/3。逐组核对 batch.key、每条建议索引对应任务的 reason、isCurrent 均通过。报告 allProjects 为真。重载后 11/11 的 reportFor 均未返回，当前来源指纹、所有者、读取权限匹配，但日志授权摘要与冷启动授权摘要不同。真实界面显示本地规则，旧报告的实机 AI 标识及跨视图复用未通过。保留旧数据和校验，不重签、不触发新巡检。
- 新报告将进程内权限变更计数与持久化范围分开，沿用原冷启动编码。实时请求、草稿及来源继续核对权限代次，撤权仍清除报告。模拟网关测试旧证据失效、重新取证后同范围恢复、共享全局/项目 AI 标识与 unchanged 零调用。旧授权不随重载恢复。
- 管家继续使用原有固定全库会话、Composer、工具和历史。概览从欢迎卡移至消息区外，状态行是唯一折叠入口。进度、巡检记录、建议、今日起七天与未排期共用本地任务快照。建议进入专聊草稿，日期下任务核验后打开控制台和原任务抽屉。日程只供 UI，不增加工具返回或模型输入。沿用原巡检变更记录、稍后/忽略、独立四档权限、预算及停止机制。项目 workMemory 新增 risk，接力上下文 memoryRisks 区分用户记录与计算风险，Bore 与 MCP 沿用同一受控接口，未自动写入。
- 仅测试库三件备份 /private/tmp/zdB2.dMR21j（B1）与 /private/tmp/zdB2.QAuAAz（B2 中间版）。部署前分别 1、2 会话，忙碌、草稿、队列均 0。最终 cmp 一致，main.js b2d4c661197fde765cc8d0c80dc1e869230bd269f00f8f1310c69b7d051bae13，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。正常 plugin:reload，未改正式库或开关。
- 真实历史页面 351px 宽，12/29 至 1/4 点击七天分别列出 7/9/6/4/5/2/1 项，无水平溢出。收起高 45px，展开滚动 72px 后折叠恢复一致，点击 Bot 离开再回仍收起，单入口、单概览。发现 60 秒刷新把巡检时间覆盖为进度，最终版修复并加 61 秒回归。实机重载逾一分钟后仍显示巡检 12/29 23:26。最终重载后点击首日任务，打开对应 home 与 558px 任务抽屉，取消未保存。未在实机制造草稿或发送消息。历史长文、草稿隔离、独立权限、同名项目、停止、模拟 ACP 及 MCP 用自动化验证。未实测移动端、主题切换及外部 MCP 客户端。 B10 视觉精修另排。
- 沙箱内回环监听 EPERM，模拟 Antigravity 首个会话停滞，已结束这些诊断进程。支持回环的环境 npm run check 通过 895，跳过 1；定向 89、build、bundle 2、git diff --check 通过。日志 /private/tmp/b2finalcheck、b2finalbuild、b2finalbundle。

### B10 · 2026-12-30 00:45 侧栏与管家面板

- 根据用户最新参考图与反馈，普通进度与管家共用单入口日历，区间两端包含，单日期、跨年、周末、今天及选日分开。支持翻周、回今天、按日展开剩余项，默认三行。行点击跳原任务，＋只拟定草稿。进度卡与管家面板分离，铃铛复用原固定会话，不重复显示管家标签。面板显示优先行动、未排期、留意、巡检和本地建议，隐藏聊天。移入输入框、按下或输入返回原聊天，移出不重开。耗时保留原折叠按钮。附件、模型与发送在输入框，项目、上下文和权限在下行。
- 仅 Zendian_test。B2 原版备份 /private/tmp/zdB10.MmjuS9，后续 TQATLu、iNcYWI、ykNhCq 同前缀。最后一次预检 2 个已挂载标签无运行、草稿或排队。三件 cmp 一致并 reload，main.js 1314eaba42dcc6ed80991382052dd937206fd15e1f17212f22900656b77d7b61，styles.css b1a500deb234de7476b38b8a271b058013f2cb2c038e14c878ca435a7ba23ad4，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。般若 CSS 内嵌 main.js。
- 原右侧 view-content 底部 padding 32px，外层另留状态栏。仅本插件右侧改为 4px 与安全区取大值。实际主题 /private/tmp/b10panelside.png、b10chatside.png，旧版 b10old.png。真实视图临时主题类与尺寸 320、410、550，截图 /private/tmp/b10{light,dark}{320,410,550}.png，各组七处水平溢出 0，底距 4px。未切换全局主题。12/30 至 1/5 实点 9/6/4/5/2/1/0，首日 3→9→3，翻周 1/6 回今天。最终版铃铛、移入、再打开同会话，普通标签不含管家，滚动 150px 恢复，耗时 12px 对 15px。模型、权限菜单可开合。点击任务打开 498px 抽屉并关闭，未保存。
- /private/tmp/b10check 全量含类型 896 通过 1 跳过，b10target 93、b10bundle 2，build 与 git diff --check 通过。自动巡检仍关闭，providerCalls 0/0/0/0/1，未新增真实请求。沿用 B2 模拟共享缓存、撤权和失效验证，旧报告未重签。真实模型跨重载复用仍需另行明确授权。未实测真实发送/停止、附件上传、四档权限逐档切换、外部 MCP 客户端及其他平台。未提交推送。

### B10 · 般若 Markdown 排版

- css/overlays/markdown.css 共用山隐笔记配色、引用、表头与 Callout，消息文本单独收紧。默认 14px、段距 6.3px，沿用聊天字体缩放；短表全宽，多列表保留局部滚动。未改变渲染、执行和存储逻辑。
- 仅 Zendian_test，三次空闲预检与三件备份 /private/tmp/zdB10.MQrz3b、IubVIV、sMp324。最终 CSS 77b780972b072668e3639bc6e5c91dde5caf2e8f4d98c878959852e20591f387，JS/MCP 同上一节，cmp/reload 正常。实机使用同一消息渲染器和临时合成样例，320px 深色及局部浅色类无横向溢出，修复浅色代码与文字对比；截图 /private/tmp/b10-md-dark.png、/private/tmp/b10markdown.png。CSS 契约、构建、git diff --check 通过，未触发模型。

### R1 · 2026-12-30 10:03 权限入口

- Zendian_test 原版 1314eaba… 的底部仅受控工具/仅对话，原生设置管家页 588px 有两个四档选择。改为聊天底部按实际会话身份显示项目与普通会话或智能管家，写入原有 boreMode / stewardMode。四档单选与本次会话禁用工具开关分开；侧聊及不支持的模型不开放切换。沿用无限制确认和原业务开关，切档失效实时授权，单独切档不抹去巡检历史，真实范围及业务授权变化仍走撤权逻辑。
- 仅测试库空闲检查、备份 /private/tmp/zdR1.NF6VlR 与 /private/tmp/zdR1.n0FCi6，cmp、reload。最终 main.js 5f7d8551f5d975be3e69724aee14fb767c8c538d640da6addc39dce27e7ec211，styles.css c9dba3067dff15d37f50ab4909cdd1016953c762240aee6645c279b4f4ebca54，MCP 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。
- 实机 /private/tmp/r1ordinary.png、r1steward.png。普通审查→只读→审查→仅对话→审查，管家只读→审查→只读，另一角色不变。原设置及巡检历史序列化比对一致。返回原普通会话，管家已打开保留，草稿队列空。原生设置页复查选择数 0，读取项目保留。自动关闭，历史调用 0/0/0/0/1，无模型请求。有限、无限制确认与拒绝、写入、撤权用模拟测试，实机未开启有限或无限制。全量 /private/tmp/r1check 897 通过 1 跳过，定向 39、bundle 2、build、类型与 diff 检查通过。未提交发布。

### B10-R2 · 2026-12-30 10:13 内嵌历史与计划

- 调研 R1 实机 522×960，两入口共用 absolute 上弹窗，历史 576px、已计划 118px；旧新标签创建，新对话重绑当前。改为紧凑侧栏内页，保留原 SessionListSearch、SessionBrowser、ScheduledList、信件编辑与收件人选择器。返回、同按钮、Esc 和输入区退出；普通搜索或计划编辑不退出。独立宽屏侧栏与借给 Zen 的菜单不改。仅保留新建对话，当前空白无草稿可复用，否则另开，继承项目。原管理器没有固定数字上限，不能创建时提示，不额外设限。
- 仅测试库，备份 /private/tmp/zdR2.3huwkl 与 /private/tmp/zdR2.8PD9eU，空闲、无草稿或排队后 cmp、重载。最终 main.js 7051c7fc62f1eb6af0c8e7d55a80759765e7323f35757347662792de4918f867，CSS c9dba3067dff15d37f50ab4909cdd1016953c762240aee6645c279b4f4ebca54，MCP 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。旧图 /private/tmp/r2beforeside.png，最终实机临时主题类与宽度 /private/tmp/r2history320.png、r2history550.png、r2scheduled320.png、r2scheduled550.png。四组均高 701px，视图与列表横向溢出 0，聊天隐藏，输入保留，已恢复窗口。
- 首轮标签有并发操作，用户暂停后重验。空白复用标签数不变，历史选回已打开的管家会话，普通审查和管家只读，返回面板及原标签正常。搜索 8→无匹配 0→项目词 3→清空 8，归档视图 0→返回 8。当前聊天无长文，用临时空白高度验证历史、已计划返回各恢复 164px。实机新增编辑器取消；仅在 UI 临时替换空计划列表为合成条目，修改内容后取消，恢复列表 0。未发送、调度、保存或删除真实计划，未归档真实历史。后台运行、未发送草稿走模拟；未实测真实流式推理、非空归档、外部平台。自动巡检关，历史模型计数 0/0/0/0/1。未提交推送。
- /private/tmp/r2check 全量含类型和契约 898 通过 1 跳过；r2target 定向 101、r2bundle 2、build 与 git diff --check 通过。

### B10-R3 · 2026-12-30 桌面工作台和项目概览

- 原工作台按内容和窗口 vh 定高，979×960 窗格滚动高度 1287，创作节律从屏幕 y1040 开始。通用项目概览两列底部 y875/760。对照 /private/tmp/r3oldHome.png、r3oldProject.png。
- css/ui/workspace.css 按桌面窗格 ≥930×820 分配网格，列表内部滚动，窄窗自然堆叠。保留项目板、热图开关、工作记忆、项目资源与操作。桌面项目筛选结果、相关待办解除前三和前五六条限制，移动端保留旧限制。本机推荐来源留在悬停说明，AI 来源仍展示。
- Zendian_test 空闲预检、备份 /private/tmp/zdR3.X4LWbc（R2）、zdR3.8MXIfm（中间版），安装重载。最终 dist 与已安装 SHA256 一致，main a502da0c5ea0a37834c99e3243f8477dc8fabd6f2a67d6eeec3b81e9965f2e1b，styles 84f5ac2f34d521333a66a257033bb50de3bcd4fbd6d65e646a6163677792db0e，MCP 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。
- 实机工作台点击项目进通用概览。/private/tmp/r3matrix.txt 为临时替换真实列表节点后还原的 0/3/30 行测量，空列表不等同完整空态。979×960 七日框 348、待办框 355，外滚动增量 0，最后行距列表底 1/0，底部卡距窗格底 12；13 个项目最后一个可达。OS 窗宽 1849 不动，收左栏实测 1279×960 仍一屏。临时调整内容窗格 1160×1150 列表可视高 241→305、287→391，行字号/高度分别保持 13/24、15/50。940×820 仍一屏，740×740 自然外滚动。
- 本机截图 /private/tmp/r3HomeLight.png、r3HomeDark.png、r3ProjectLight.png、r3ProjectDark.png。深色用临时主题类。已恢复浅色、左栏、工作台，关闭本轮打开的合成项目。重载前般若空闲标签 2，最终 1，未验证减少的标签身份或自动恢复。未发模型请求，巡检关闭。未实测 OS 窗口物理缩放、其他项目类型和 Android。
- /private/tmp/r3check 全量含类型与契约 898 通过 1 跳过，定向 check-home-workspace、build、bundle 2、git diff --check 通过。未提交推送。

### B10-R3 补验 · 任务页与分类概览
- 1037×960 实机从主页和课程项目分别切到任务列表、月历、甘特。全库列表原 1754px，现各模式 692px，列表可滚到末尾（余量 0），甘特滚动区 616/658。项目各模式 646px，底部均余 12px。
- 课程作业 354→311，学习节律 156→225，完整显示本月统计。竞赛项目计划 307、研究计划 119→247，三类资源卡 114。移除公共概览工作记忆卡渲染和编辑入口，保留数据与摘要中的决策。未逐类实测生活、技能、通用和移动端。
- 测试库空闲备份 /private/tmp/zdR3.Kpw9P9、zdR3.0fCBdH。重载核对 main 5e219fd1d62b2620312176fbb0bf43cc14a13533d332f0fb50e6d27cbbeedc49，CSS d02b219839045cbf5523ac66869ec71ba1e62a29d2751b40a8d526e402c796c8，MCP 同上。截图 /private/tmp/r3Final{0,1,3,Home,Task}pane.png。全量含类型 898 通过 1 跳过，build、bundle 2、diff 检查通过。无模型调用、无提交。

### B10 终验 · 2026-12-30 10:59
- 更正 R3 的标签计数。TabMembership.getAllTabs 仅含已组装界面，getTabIdentities/getTabCount 才含尚未激活的标签。Zendian_test 本轮实测打开管家后返回空白页，空闲无草稿无队列重载，再选管家返回。已加载数 2→1→2，保留数恒为 2。固定管家与空白标签（含选择）指纹 3e2c03e3fb0c906dc08e，11 条历史的 ID/项目/角色/归档/活动时间指纹 13b734800d29f5a0367e，权限 read() 指纹 c4fcf1e1765fbdd9f9a0，均未变化。未读取历史正文。此前那次没有重载前指纹，不能追认当时身份。无需改恢复架构。
- 新增隔离模拟，两个带历史的项目会话与空白标签关闭重开，按需恢复历史与项目关联，切换保留未发草稿。ComposerDraftController 仅内存保存，模拟在关闭前清空，未承诺跨插件重载恢复草稿。实机不制造草稿。
- 长标题同日截止导致欢迎建议同文。按展示文字去重，保留第一项原跳转，后续不同建议补位，保留来源。实测同句 2→1，3 条各异。截图 /private/tmp/r3Reload.png。通用、生活、技能实机 1037×960 外滚动增量 0、底距 12，临时 740 宽均无水平溢出，纵向自然滚动。
- 备份 /private/tmp/zdFinal.wzo2Vw，安装与 dist 一致。main 848c4f443524ccb022c3921d66fa1a1e488c3327fd0abbd499966d9b9f24804a，CSS d02b219839045cbf5523ac66869ec71ba1e62a29d2751b40a8d526e402c796c8，MCP 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。定向 93，全量含类型 899 通过 1 跳过，build、bundle 2、diff 检查通过。巡检关闭，无真实请求。实际模型跨重载复用仍待单独授权，未启动记忆中心或其他新工单。

### B10 桌面卡片滚动条
- 去掉 workspace.css 中覆盖原有自动隐藏机制的 thin 声明。复用浮动滚动条，卡内 3px 可见、8px 拖动区，距右边框 2px，停止 650ms 后淡出。沿用主题色和用户的系统滚动条设置。
- Zendian_test 实机测量项目列表、七日、今日重点、任务列表、概览，均为 3px/2px。概览和任务列表停滚约 1 秒后 opacity 为 0。概览浅深主题 OKLCH 明度 0.49/0.75，恢复原主题。未排期与项目子列表当次无可测溢出。标签、权限与历史指纹同前。
- 备份 /private/tmp/zdScroll.TfsWfn，三件 cmp 一致，main 3edc989a91ce457de3d141bbb61bff88551483ecf507145c47c9207fcbdb4004，CSS 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc，MCP 同前。全量 899 通过 1 跳过，构建、bundle 2、diff 检查通过。

### B11-A · 2026-12-30 同供应商模型切换

- 基线为 B10 滚动条版，安装三件 SHA 与上节一致。原 Claudian 与 vendor 的绑定会话均走 selectedModel，空白标签走 selectBlank，侧聊独立。B02 后的 switchBoreRoute 已有 boreTranscripts 本地快照和原生恢复入口，跨供应商和配置档仍会切换执行绑定，不等于向目标转交上下文。普通换模型不走这条路径。AntigravityExecutionSession 在请求时按 sessionId 调 setConfigOption。ConversationRepository.update 在模型变化时重新取推理档。选中模型不证明服务端实际执行身份。
- TabRuntimeUI 原同供应商路径仅入口检查 busy，异步写入期间仍可准入发送，缺目录复核。改用现有 withRouteLock，复核启用状态、模型选项和写后身份，持久化成功再丢弃提示建议。绑定会话去掉可启动 OpenCode 外部元数据服务的预热。未改配置档、数据库结构、四档权限、巡检、移动端。空白标签原有元数据预热另行审计。
- bore.route.test.ts 合成项目和管家验证未知模型、模拟 updateConversation 拒绝、写入锁、切回、原生 ID/恢复点/权限、旧图片和工具消息、输入文本不变，同一 FakeSession 依次 Sonnet/Opus，第二轮中禁止切回。原有跨路由拒绝、排队、恢复测试保留。定向 6 通过。沙箱两次全量停滞，结束后沙箱外 npm run check（含类型）899 通过 1 跳过，build、bundle 2 通过。日志 /private/tmp/b11-all、b11-green、b11build、b11bundle。
- Zendian_test 预检 3 runtime 空闲，无队列和草稿。备份 /private/tmp/zdB11.e8ntOa，三件 cmp 一致，main 5b306334bc0825138dd2787846832962840a22f0a6ee165ed25b58dd1b811af3，CSS/MCP 沿用 B10。reload 后挂载 1 个空白标签，未证明原 3 标签布局恢复。测试前 11 条会话。临时普通会话底栏实际组件点击 Claude/Codex/Antigravity 分别 2/5/2 项；Hydrogen → Helium 保留输入框合成文本、normal 和空绑定，0 消息。恢复全局 Hydrogen 后空闲重载，按原 ID 重开显示 Helium，拒绝目录外 ID 后仍 Helium，切回 Hydrogen，关闭并删除合成记录，回到 11 条。普通权限菜单仍只读/有限/审查/无限制和仅对话。未实切授权，未用真实历史发送，未验证草稿跨重载、项目/管家实机切换和真实供应商 resume。
- B11-B 设计断点：按逻辑会话 ID、项目/管家范围和单调版本管理执行段，段内保存供应商、非密钥连接标识、原生绑定与恢复点，旧快照默认只读。每轮按提交参数记录请求模型、当时映射、供应商、耗时，实际响应身份单列；ChatMessage 现有耗时和原生标识不足以反推历史模型，未知留空。预览仅从当前会话明确选中的可见文本生成，默认排除工具、附件内容、凭据和隐藏指令。批准绑定目标、范围、版本与预览内容，实际发送前复核，一次消费。切换本身不发送，取消或失效不转交，失败不覆盖原段。先验迁移与写失败，再验跨段往返、同名模型、权限隔离、拒绝和重载。真实模型调用需另行授权。

### B11-B · 2026-12-30 15:26 跨供应商执行段与单次摘要

- 在底栏选择供应商和模型，确认「在本会话切换」。切换不发送消息。原生历史不能跨供应商直接续用。展开「切换前的历史 · 本地回看与摘要接续」可查看旧段，符合条件的旧段有「恢复原生会话」。回切仍要求原账号、连接、模型、配置档和本机文件可用，需用户核对连接，不能自动证明同一远端账号。直接选择旧供应商只启动新执行段。
- ConversationRepository 沿用同一逻辑记录和已有 boreTranscripts 快照，增加可选 boreSegment 与 boreTurns。旧记录无需批量改写，首段按 0 开始，旧快照仍可读。切换检查代次、范围、角色、权限、旧恢复点与目录，目标默认清空原生绑定和逐轮索引，显式恢复才取回匹配段。保持四档业务权限和本次会话仅对话状态，跨供应商未指定原生权限时用目标策略的安全回退。新段第一次发言不重命名旧会话，不自动重带旧关联笔记。空白标签不再预热外部模型元数据。
- 新的已受理主会话请求记录供应商、请求模型、Claude 目录可见的当时档位映射和已有完成耗时。BoreTurn 按段内供应商和原生 assistant ID 回填，不按文本、顺序或当前选择猜测。缺少稳定 ID 时只依赖可用的实时消息和本地段快照，原生重读可能无标签。未把请求参数当作远端实际推理模型。旧记录缺项保持未知。
- 「用摘要接续对话」默认空白，手写最多 2000 字，或显式引用最近匹配段最后一条具有 displayContent 的普通提问。排除会话投递、附件、工具、打断及常见凭据模式，不回退读取 canonicalText。用户仍应核查敏感信息。预览显示目标和正文，确认即单独发送这一条，正文不拼入下次草稿。BoreHandoff 校验文本、目标配置、执行段、项目路径、管家身份、权限与授权有效性，交给后端前再验并消费一次。走独立主请求，禁用项目工具、项目简报、关联笔记和选区，不进入排队或自动重试。目标角色指令及其原有原生上下文仍生效。未确认的摘要和输入草稿仅在内存中。
- 测试回执：bore.route 14 项，覆盖项目/管家、假后端连续模型、拒绝及失败、重复点击、重放、范围/权限/目标/内容失效、重启恢复、原生 ID 重合、冻结关联笔记。首次全量发现通用 Claudian 中断展示多出标签，已限定在具备般若范围的请求。最终 npm run check 含根与 vendor 源码/测试类型，907 通过 1 跳过；build、bundle 2 项、git diff --check 通过。日志 /private/tmp/b11b-final、b11b-build-final、b11b-bundle-final。
- 仅 Zendian_test，空闲无排队及输入草稿时备份、三件 cmp、重载。A 版备份 /private/tmp/zdB11B.wgQIai，首次 B 版备份 /private/tmp/zdB11B.YvQPHE。最终 SHA256 main.js 80761fcad7fc31c561b9dbce07646cf3b6c59e02f5c7721ab581a7931565b7ff，styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。般若样式内嵌在 JS。
- 实机在内存临时项目和独立合成管家记录注入两条合成消息、图片、工具与耗时。实际底栏 Hydrogen → Codex GPT-6.1 Sol，先取消保留两条和输入文本，后确认保留同一 ID、草稿、角色、项目与四档菜单，目标第 2 段零消息、空原生 ID。实际摘要弹窗核对文字、无工具原文，两次均取消。再次 reload 后按 ID 重开两条，均为 Codex，展开见图片名、工具结果与合成的 3 秒耗时。两次构建均重复验证，已删除临时记录并还原默认 Hydrogen。原 11 条会话 ID 仍在。getPersistedState 的 4 个标签 ID、顺序、当前项、会话 ID、空白标签模型与供应商逐项相等，getAllTabs 仅 1 个已挂载，证实本次按需加载。A 当时未存身份快照，无法追溯断言那次的 3 个标签逐一相同。
- 真实推理及摘要外发 0 次。肯定授权后的发送、原生绑定恢复和执行参数以本地假后端/仓库测试为证，未验证真实供应商续接、响应模型、上传和跨账号行为，需另行授权。未改巡检开关，未动正式库，未提交推送或发布。

### B11 终审 · 2026-12-30 15:44 一次确认后自动接续（取代上一节手写摘要操作）

- 底栏跨供应商选择后，同一弹窗展示角色、目标、模型、费用提醒和完整接续正文。点「切换并发送接续」后在新段发送一次，不用另写摘要或再点发送。默认取最近一轮符合条件的可见用户文字和可选的简单回复，各最多 800 字。无额外摘要模型。仅用有明确显示文字或原生用户标识的直接提问，排除相互投递、工具、关联上下文、附件及常见凭据特征。无法安全提取时仅切换。检测规则不保证识别任意机密，确认时须检查预览。目标的系统指令、角色、配置档和原生上下文可能仍有效。取消不切换，异常不自动重发，未确认送达时可取消或重新确认，若目标、授权或历史变化则需重新选择。
- 原折叠面板和手写输入已删除。聊天区按顺序呈现旧段文字、耗时、附件与工具卡。旧消息仅作本地展示，不挂载活动工具、不渲染外部资源。当前原生段仍由各供应商独立维护。同供应商普通换模型保留绑定，空白会话不触发接续。回切检查最近匹配的原生段，连接、角色、范围、权限、配置档、模型均能匹配才恢复，否则保留本地记录并按新段规则提示。现有适配器中只有能解析显式凭据的非 WSL Claude 连接提供连接指纹；不把其他 CLI 的既有登录、旧版无指纹数据或相同模型名当作账号一致的证明。指纹不是远端账号验证。无法确认远端身份时请核对当前登录账号。
- 终审复现了旧实现中确认后同 ID 配置档被替换仍送达的问题，项目和管家均收到多出的一条假请求（/private/tmp/b11review-red）。新流程将目标配置、配置档对象、会话/段号、标签激活期、项目路径、权限、模型目录和两分钟期限绑定，检查最终执行策略处理后的实际请求、正文、空上下文、被动工具策略，交给执行后端前一次消费。切换中的版本变动、关闭、过期、授权撤回与内容篡改均拦截。该边界位于 execution session.execute，不能代替供应商 CLI 内部的账号核验。
- 17 项定向通过，含真实选择器 → 模拟弹窗 → 输入控制器 → 假执行后端。确认正文与唯一输入相等，拒绝无调用；覆盖重复点击、配置档变更、连接设置更新、授权变化、正文/模型篡改、标签切换、过期、关闭、重新确认、账号指纹变化与重启恢复。npm run check 含根及 vendor 类型检查，910 通过 1 跳过，生产构建、bundle 2 项、git diff --check 通过。日志 /private/tmp/b11auto-test、b11r-final、b11r-build-final、b11r-bundle-final。
- 终审部署前测试库实测为 12 条原会话、3 个标签、Claude Opus，已不同于上次 11/4/Hydrogen，保留部署前实际状态。空闲且无队列草稿，三件备份 /private/tmp/zdB11B.CB2GDh。仅 Zendian_test，cmp 通过，SHA256 main.js 70e55823f7e2981c7ae6372a08d9ca329483377ef71a9de8cf7d663241ff41fb，styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。
- 实机使用临时内存合成项目和独立管家合成会话，真实底栏 Hydrogen → Codex GPT-6.1 Sol。可发送的两次接续预览均点击取消，仍为原供应商、两条消息、非空草稿。添加合成附件和工具记录后，仅确认「本次仅切换，不发送消息」。项目和管家身份、四档菜单、草稿与聊天区旧记录保留，目标 0 消息、无原生绑定。管家按原有底栏指针事件从看板回到聊天区。清空临时草稿后重载，按合成 ID 重开确认两组记录、附件名、工具结果、3 秒耗时均在消息区，不再有旧输入。清理两条测试会话及模拟项目后原 12 条 ID、3 个标签及活动项、默认模型均核对一致。截图保存在本机可视化工作区 B11/ 下。实机推理与外发 0 次。真实接续送达与费用、后端响应模型、真实原生恢复仍需另行授权，草稿仍只在内存中。未改定时巡检、正式库或 Android，未提交推送发布。

## B12-A · 2026-12-30 只读调查与协议回归

本步只改 scripts/check-ai-bridge.mjs 和本文。HEAD 1e2c134，开始和结束均有 102 条 git status --short，两个文件原本已修改。未部署。dist 和 Zendian_test 安装三件逐项 SHA256 与上节 B11 终审相同。

### 现场与数据

- Obsidian 1.16.2，Zendian_test → 设置 → ZENdian → 般若 → 通用，独立窗口 900×700，内容 clientWidth / scrollWidth 均 588。现有通用、提供商、配置档、技能、会话、管家、高级七项。[现状截图](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-A/settings.png)。仅打开后关闭设置，没有新页面。入口 src/ui/settings-tab.ts:1194 → vendor/bore/src/main.ts:275 → features/settings/ClaudianSettings.ts:225–282。
- 文件级只读统计排除 .trash 的 52 份，剩余 13 份项目主页.home 均有 ID、未标归档，其中 4 份各有 goal、decision 各一，有理由但无来源路径，其余 9 份无记忆。共 0 条风险记忆、0 条 workReceipts。文件计数不代表当前授权可见数，不能从缺来源推断是用户手写或已确认。未读取聊天正文或导出记忆内容。
- src/homepage/services/project-validation.ts:34 和 src/services/project-records.ts 约束 workMemory 最多 40 条，目标、约束、决策、风险、待定、交接，text/reason 各 300 字，updatedAt 和可选 source/sourceMtime。workReceipts 最多 32 条，用于操作回执。ProjectSnapshot.ts 消费记录，旧 WorkMemory.ts 的管理界面没有挂在当前控制台。vendor/bore/src/app/projects/ProjectService.ts 的旧 memoryPath 读写不可用。未找到已统一授权的用户确认全局长期记忆集合。
- .zendian-bore/sessions 是会话历史。StewardPatrol.ts:28,322,538 使用本机 zendian:bore:local-review:v1，按授权摘要、游标、来源和路由复用分析，取数组最后一条 decision，和接力按更新时间排序可能不同。未核验实机缓存条数。任务阻塞/逾期、巡检建议与 workMemory.risk 分开。assistant-brief.ts:178 另取无来源的末六条。均不可当长期记忆导入。

### 读写链路及缺口

- vendor/bore/src/features/chat/session-messaging/SessionMessagingService.ts:229 和 src/services/bore-project-gateway.ts:55,194 分流。普通全库聊天和固定管家的交互式接力查询只给统计、周信息和最多三个行动，拒绝 notePath 和当前项目限定的全库读取。项目绑定后按 ID、路径取上下文，笔记另核权限和本次分享。core/execution/borePolicy.ts 限制项目记录写工具，管家没有该写入口。项目管理和任务管理独立。不能宣称三个角色共享全部记忆。
- src/services/zendian-api.ts:413 → project-records.ts:93–137。context 每类默认最近 3 条，决策 5、交接 1。read 混排阶段、问题、里程碑和记忆，默认 15 条，另含任务、风险和回执。两者都校验项目、版本和权限，来源越界、无笔记权限或版本不符时只隐藏依据并标 stale，正文仍可见。scripts/zendian-mcp.mjs:107–117 直接转发快照，写需外部写开关和管理权限，preview → commit 经既有确认、版本和 mutateProjectHome。撤销依赖内存草案与最近回执，不能保证重启后撤销或清除历史消息。
- **已复现敏感过滤差异**。临时内存将第一条记忆正文换成虚构 password 标记，调用同一目标的 context 与本地 MCP dispatch(getProjectSnapshot)，日志 B12_PROBE false true，前者拒绝，后者返回标记。没有外发。这是既有缺口，本步未改运行代码。快照不能直接充当模型记忆检索接口，context 也不能当完整清单。

### 验收与下一步

- node scripts/check-ai-bridge.mjs 通过（24 行通过标记）。新增 B12-A 合成用例验证混合分页、错路径、撤权、拒删原 JSON 不变、确认后新接力与 MCP 同步移除决定且保留风险、交接与任务。vendor/bore 下 node_modules/.bin/vitest run bore.workflow bore.settings bore.patrol bore.steward --maxWorkers=1，4 文件 89 项通过，含模拟执行后端、同名项目和新 stdio 读取。git diff --check 通过。日志与截图同目录 bridge、tests、probe。未跑全量、构建、Android 或真实模型，未改权限、巡检、正式库、会话或安装产物。
- 建议 B12-B 先补外部快照敏感标记回归及出口过滤，再在原记录服务增加本机只读投影，复用项目发现、身份与权限检查，不返回任务和回执。按需读单项目，换项目、变更授权、文件版本变化或关闭时丢弃旧结果。原生「会话」后加「记忆」，沿用子标签和设置控件。全局显示尚未启用，项目按路径消歧，搜索正文/理由，类别筛选，显示更新时间、依据版本和需核对状态。不恢复首页卡片。
- 后续再做明确确认的增改删、来源纠错与冲突预览。全局记录须有明确用户确认与独立范围，角色只按授权检索少量相关条目，失效依据不自动注入，撤回后使派生缓存失效。保留四档、仅对话、Android 排除和原有巡检开关。下一步验收覆盖慢请求切换、撤权、旧数据、来源变更、跨项目同名和无模型调用。

## B12-B · 2026-12-30 敏感内容出口与本机记忆只读页

- scripts/zendian-mcp.mjs 的 dispatch 调用宿主 API。修复前 vendor/bore/tests/integration/bore.workflow.test.ts 以子进程跑真实 stdio 服务，仅将 Obsidian CLI 传输换成本地 IPC。合成 reason 含 password 标记时 context 拒绝而 getProjectSnapshot 返回成功，red 日志第 213 行。src/services/project-records.ts 现用同一 outbound 检查接力、实际快照页（包括摘要和回执）、变更预览和重复回执。拒绝敏感页，保留正常页字段、顺序、版本、分页和原文件。预览通过后才保留草案。过滤依赖现有 hasSensitiveMaterial 规则，无法识别所有隐私内容。未扩展至其他工具或旧聊天记录。
- 补充 A 的范围结论。普通和管家会话的 stewardRead 是全库摘要，但 src/services/bore-workspace.ts 的 zendian_workspace(action=project) 可显式指定授权的项目 ID 读取 getStewardContext。项目会话限制绑定项目。未变更角色、四档、仅对话、授权或巡检。依据变化或撤销读笔记权限后隐藏依据并标需核对，记录正文仍按项目读取权限可见。未实现自动撤回既往已分享内容。
- src/main.ts 在原桌面分支接入 src/ui/bore-memory.ts。vendor/bore/src/features/settings/ClaudianSettings.ts 将「记忆」放在「管家」之后保留原管家入口位置。ZENdian → 般若 → 记忆默认说明全局未启用。按路径选择授权项目、搜索内容/理由/来源、筛选六类，按更新时间排列。src/services/zendian-api.ts 只向宿主绑定本机读取函数，复用记录服务的身份、文件及范围校验。先发现项目，选中后只投影工作记忆，不读任务列表、不通过 MCP 或模型。切换、关闭和权限变化清空视图，项目文件或当前依据变更提示重新读取。无新增存储，无首页卡片。
- npm run check 在允许本机回环的环境通过（911 通过 1 跳过，先前两次沙箱等待已停止），npm run build、npm run check:bore:bundle 2 项及 git diff --check 通过。此后只补三角色测试及文档，bore.workspace 定向 28 项和测试 tsc 通过，未把这三项重复计入全量。覆盖同名项目、越界、撤权、来源变更、旧记录、敏感本地可见而外部拒绝、搜索、分类、慢请求及关闭。未用真实模型、供应商或外部客户端，未验证 Android 实机。
- 仅 Zendian_test，重载前两次确认空闲，无排队、草稿、后台或待保存。备份 /private/tmp/zd-b12b-backup-zlyiwjen。三件安装与 dist 的 SHA256 一致，main.js 47664b509cc2fe7fc71932a751002d1ea32f7a647129c33a3755ed3dde6e94b8，styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。重载后未自动恢复一个后台标签，已通过原 TabManager.createTab 和 moveTab 重新打开同一会话。最终 13 个会话 ID、两个标签的会话顺序、活动项和空闲状态与部署前一致。两份设置文件和 A2 四份合成项目主页哈希不变。未核验内部标签 ID、滚动位置或历史文件逐字节一致性。后台标签恢复原因尚未定位。
- 实机 Obsidian 1.16.2 从设置进入，选 A2合成演练/离线看板发布，两条记录，决策筛选一条，无匹配搜索后清空。独立设置窗口 900×700，临时对窗口应用深色类和 345px 容器，原宽 588px，均无横向溢出，完成后恢复并关闭。未更改主题配置。[全局](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-B/0.png) · [浅色项目详情](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-B/details-1.png) · [深色窄栏决策](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-B/details-2.png)。同目录留存 red、green、roles、check-local、build-local、bundle-local 和尺寸回执。未提交推送发布，正式库未操作。后续仍需增改删确认、全局长期记忆、相关检索与派生缓存撤回。

## B12-C · 2026-12-30 项目记忆本机管理与实机验收

### 入口和边界

- 设置 → ZENdian → 般若 → 记忆 → 选择项目。src/ui/bore-memory.ts 保留原生搜索和类别，新增、编辑纠错、删除前展示项目和原内容，取消不写入。支持保留、解除和重新关联来源。依据按项目内 Markdown 的完整路径及 mtime 校验，页面仅列出文件，不将来源正文发给模型。过期或无权验证时不显示原路径，需明确重选或解除。项目记录上限 40 条，内容与理由各 300 字、单行。
- src/services/zendian-api.ts 仅向宿主绑定 LocalMemoryPage。src/services/project-records.ts 复用项目身份、权限、planRecord/applyRecord、预览、提交、撤销和回执。用户明确点击保存、确认删除或确认撤销后从宿主私有 owner 进入，模型输入不能选择该分支。仅项目读取和项目管理均获授权、范围可写时显示操作。任务权限不能替代项目管理权限。未改四档、仅对话、Android、巡检开关、首页或模型提示。
- 页面代次、表单、路径和项目 ID、文件对象、mtime、记录快照及依据在提交前重验，经 ProjectHomeStore.mutateProjectHome 串行进入 Vault.process，再核原文及权限。写后读取最新项目，原有 project-changed 和 Vault 事件继续负责缓存和视图失效。旧会话工具结果、已分享文本和历史备份不随删除抹除。撤销仅适用于本机本次插件运行中五分钟内最近一次未被覆盖的改动，原来源仍须有效。删除再撤销恢复 ID 和原位置。外部不能借回执撤销本机草案。未新增记忆库。
- 测试位置 vendor/bore/tests/integration/{bore.settings.test.ts,bore.workflow.test.ts,boreLab.ts}。模拟页面与提交前撤权、过时页面、同 mtime 并发、错项目依据、来源变更、删除取消、撤销、敏感记录本地纠错和外部拦截。真实 stdio 子进程用本地 IPC 替代 Obsidian 传输，逐次重读新增、纠错、删除和恢复，未连接外部客户端或真实模型。定向 settings/workspace/workflow 共 37 项。npm run check 含两侧类型及行为回归 917 通过、1 跳过，npm run build、check:bore:bundle 两项、git diff --check 均通过。

### 标签核验和部署

- 更正 B12-B 的标签计数依据。TabMembership.getAllTabs() 仅枚举 assembled，不能证明后台标签丢失。TabWorkspaceLifecycle.getState() 经 getPersistedState 保存所有身份，启动优先使用布局投递，必要时回读关闭快照。TabManager.restoreState 先加载身份再激活一个目标。本次实测 4 个内部标签 ID 指向 3 个不同会话，其中一对共享会话，只有 1 个已加载。原样保留，未重建或去重。B12-B 当时未留完整身份，不能追溯判定是否真的丢失或为何出现重复引用。
- 仅 Zendian_test，备份 /private/tmp/zd-b12c-backup-trtso4uz。部署前两次核验无草稿、队列、后台工作、待保存或巡检运行，确认恢复开关和完整布局。安装后 plugin:reload，完整布局（含顺序、内部 ID、会话归属、活动项、展开标题）、13 个会话 ID 均精确相等。首次总对象比较因空闲运行实例由 2 变 1 不相等，差异只在 idle 数组长度。重验所有实例仍空闲，13 个会话文件、13 份原项目主页和两份配置共 28 个文件 SHA256 逐项相同。未核验滚动位置。安装与 dist 一致，main.js 2ef206ea8f47cfb0d7a85ae0603a8e65c94eec1e093bbe0ae3ed5f0f9fc16fa2，styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。

### 实机回执

- Obsidian 1.16.2 独立设置窗口，从原生入口选择临时合成项目。新增关联决定、修改保留 ID 和来源、改动来源笔记触发需核对、拒绝未重选的保存、关联新版、解除关联、搜索筛选、取消删除字节不变、确认删除后快照和接力均为空、撤销恢复相同 ID。临时项目均移到测试库回收站，原主题和设置窗口已还原。系统截图工具未捕获窗口，改用 Electron capturePage 唯一匹配测试库设置窗口。深色和临时浅色各六张，588px 和 345px 为内容宽度，无横向溢出。未做 Android 实机或真实模型测试。
- [新增和关联](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-C/dark/0.png) · [浅色项目列表](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-C/light/1.png) · [来源失效](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-C/light/2.png) · [窄栏删除确认](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-C/dark/3.png) · [撤销确认](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-C/light/4.png) · [恢复后筛选](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-C/dark/5.png)。同目录含 check、build、bundle、target、shots、light.log、verified。
- 保留既有未提交工作树，未提交、推送或发布。后续 B12 再处理全局长期记忆、相关检索与跨上下文失效。

## B12-D · 2026-12-30 全局长期记忆本机管理

### 现状与实现

- 核对 getPluginDataPath、HomepageDataService、ActivityLogService 的仓库级插件数据目录。assistant-brief 和 StewardPatrol 使用本机缓存，Bore 会话有独立存储。src/services/bore-workspace.ts 的 project 查询与 scripts/zendian-mcp.mjs 的项目读取均受项目权限和范围限制，没有全局记忆授权。本步没有将任一旧数据集转换为全局记忆。
- 设置 → ZENdian → 般若 → 记忆 → 全局。src/ui/bore-memory.ts 共用项目页的控件，工作偏好、长期约束、长期目标、决策四类，可按内容、理由和类别查找。只在手动「确认保存」后新增或纠错，显示理由、仓库作用范围、手动来源和确认时间。删除需二次确认，最近一次未被覆盖的操作可在五分钟内撤销，撤销记录只在内存中保留，卸载即清除。沿用 40 条和每项 300 字单行限制，拦截规范化后相同的文本，不做语义冲突推断。
- src/services/memory-center.ts 定义 MemoryScope、MemoryCenter、LocalMemoryPage、MemoryEdit。src/main.ts 只在桌面 Bore 初始化中绑定。项目范围继续委托原有 src/services/zendian-api.ts 和 project-records.ts，使用项目 ID 与路径，记录仍只在对应 .home。全局范围仅从当前仓库配置目录 plugins/zendian/global-memory.json 读取。初次打开不建文件，schema 1、递增 revision、记录 ID、origin=manual、confirmedAt。文件明文保存，是否同步随用户的配置目录同步策略，不宜填写凭据。版本未知、格式损坏、路径含链接时拒绝覆盖。将来升级需要显式迁移。手工修改文件中的来源标记不能作为安全授权。
- 实测 DataAdapter.process 在文件不存在时不执行回调。首次保存用桌面独占创建 wx，后续用 adapter.process 在原子回调中核对原文和页面有效性。不同窗口、同步工具修改过文件后旧编辑会拒写并提供「重新读取」。未实现跨设备实时合并。全局的本机管理不要求开启项目读取，也不赋予模型任何新权限。未把记录注入提示词或 MCP，未自动导入聊天、项目事实、原始笔记或巡检。未改四档、仅对话、Android、巡检、首页或正式库。

### 验收回执

- vendor/bore/tests/integration/bore.settings.test.ts 新增五项，合成临时仓库核验取消不落盘、撤销过期、首次并发、旧版本冲突、损坏与链接、跨仓库、原子提交前页面失效、项目禁读时仍可本机管理、模拟敏感文本及指令不进入项目快照或 Gateway。settings/workspace/workflow/steward 定向 48 项通过。npm run check 922 通过、1 跳过，npm run build、check:bore:bundle 两项及 git diff --check 通过。
- 仅 Zendian_test，初始不存在全局文件。部署前确认无活动调用、队列、待保存、草稿或巡检运行，备份 /private/tmp/zd-b12d-backup-bbmkxaqx。dist 和安装三件逐项一致，main.js eb561502803515639e8b57a7cb2bc809bb64c796a87316df11faacb52ca8d6a9，styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc，zendian-mcp.mjs 42b7ff92fecd4248532dd14fbf7db5546c2ef8a860a1b72dcf79ac0b8238b725。
- Obsidian 1.16.2 真实入口。合成全局偏好 → 切换 A2 合成项目核对原两条 → 返回全局 → 编辑期间通过 adapter.process 模拟另一窗口写入 → 旧表单保存被拒且原文字节不变 → 重新读取并改为决策 → 重开设置子页 → 搜索与筛选 → 取消删除不写入 → 确认删除 → 撤销恢复同一 ID，revision 从 1 到 5。另用独立合成记录复测持久化，重新核实空闲并备份 /private/tmp/zd-b12d-reload-74_3p2m7，插件重载后全局文件 SHA、记录 ID 与正文一致，旧撤销按钮消失。两次重载完整布局（4 个标签 ID、会话归属、顺序、活动项和标题状态）及 13 个会话 ID 一致，13 份原项目主页、13 个原会话文件、两份配置共 28 个哈希一致。两次合成文件已核对身份后移至测试库回收站，全局页恢复空状态。未核验滚动位置，未测真实供应商、外部客户端、跨设备同步或 Android 实机。
- 浅深主题和 588px、345px 设置内容区均无横向溢出。临时类随独立窗口复原。[空状态](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/manage/0.png) · [新增](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/manage/1.png) · [确认来源](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/manage/2.png) · [并发保护](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/manage/3.png) · [删除确认](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/manage/5.png) · [撤销](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/manage/6.png) · [重载后深色](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/reload/8.png) · [浅色窄栏](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-D/reload/9.png)。同目录留存 check、build、bundle、target、installed、verified、screens、restart 日志。工作树原有未提交修改保留，未提交、推送或发布。

### B12-E 待做的共享协议

- 不能向模型直接返回含 save、文件路径、撤销票据的本机管理页。建议另建只读检索投影，输入为宿主确认的仓库、调用者角色、当前身份与授权代次、明确允许的范围、查询和条数/字符预算。全局读取需单独许可，不能从 allowReadProject、项目管理或 MCP 写开关推导。项目绑定只查本项目，通用及管家查具体项目须走既有范围校验。仅对话不得自动加工具。
- 返回少量相关数据及 scope、记录 ID、revision、确认或更新时间和可见来源。所有文本视为不可信资料，不能提升为系统指令。拒绝敏感材料与失效依据。发送前复核权限和版本，删除、撤权、换库、修订时废弃派生结果。已发送内容、历史消息和备份无法通过本地删除追溯清除。此段为设计，D 无新增模型读取通路。

## 2026-12-30 B12-E1 授权检索与测试库验收

- 设置 → ZENdian → 般若 → 记忆 → 全局。般若与外部 MCP 各自单独授权，默认关闭，限本机当前库。项目读取总开关关闭或范围仅当前项目时暂停全局检索。项目 Agent 仅查绑定项目，通用和管家对话按授权查指定项目，仅对话无工具。原四档权限、本机管理与巡检开关保持不变。
- src/services/memory-search.ts 复用 MemoryCenter，src/main.ts 装配及失效，src/ui/bore-memory.ts 管理授权。src/services/bore-workspace.ts 与 sessionToolSpecs.ts 提供 zendian_workspace 的 searchGlobalMemory / searchProjectMemory。src/services/zendian-api.ts 和 scripts/zendian-mcp.mjs 固定外部通道，stdio searchMemory 可传 `{"scope":"global","keyword":"周报"}`，项目查询还需 projectPath 和 expectedProjectId。
- zendian-memory/1 返回不可信数据标识、范围、版本、必要正文和来源摘要，不返回本机管理方法、路径、理由或撤销票据。关键词 2–80 字符，最多 6 词全部匹配，最多 3 条、序列化预算 1600 字符。无额外模型调用。过滤敏感内容、可疑指令及失效来源，交付前复核身份、授权、版本与结果，stdio 非空结果再查。规则过滤有漏判可能，已发送消息不能追溯清除。
- 定向 59 通过，npm run check 含类型检查 933 通过 1 跳过，build 通过，check:bore:bundle 2 通过。覆盖角色隔离、撤权重开、取消、并发删除、来源变化、错误脱敏、模拟供应商工具链及 stdio。全量初测发现 UUID 数字段被误判为电话，已限定标识符例外并回归。
- 仅 Zendian_test 空闲、无草稿排队时备份到 /private/tmp/zd-b12e1-backup-5m96q_ea，安装重载后核对 4 个标签身份与顺序、13 个会话身份、28 份原文件哈希。dist 与安装 SHA-256 一致。
  - main.js 1207ca6e2a1a47cdbfac076d91a95dcf6594a06d729210479c598892c296f495
  - styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc
  - zendian-mcp.mjs 91a618af1fb9b5d093ec0f4635e523c1cf2191ae46d6134b6caa091c1407393b
- Obsidian 1.16.2 真实设置入口新增合成周报偏好。只开般若时模拟身份调用已安装工作区，通用与管家命中，项目拒绝全局，真实 stdio 拒绝。切换为只开 MCP 后 stdio 命中一条且不含私有理由，界面删除后空，撤销删除再撤权后拒绝。已清理合成文件，两项授权均恢复关闭。未调用真实供应商、未外发、未动正式库。
- [浅色 588px](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E1/2.png) · [深色 345px](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E1/3.png) · [实测回执](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E1/screens)
- E2 待验收新对话和巡检发起时自动按需检索、供应商切换、历史派生缓存与待发送上下文失效。E1 只提供工具调用，未替换旧快照及巡检上下文。

## 2026-12-30 B12-E2-A 主聊天自动检索与撤权

### 发送边界

- 现状核对。SessionMessagingService 管理会话工具，不负责把用户正文交给供应商。旧 ProjectService.brief 只带日期、阶段、动作等事实。主聊天经 InputController → MainTurnExecution.createSubmission → ChatExecutionCoordinator.applyBorePolicy → 各执行器，供应商收到请求后还有异步初始化。这里保留旧项目摘要、E1 明确检索和四档权限，未在工具或系统提示里预填记忆。
- src/services/memory-search.ts 复用 E1 的范围校验、双读及安全投影。主对话仅对当次用户输入做本机分词，最长 12000 字，超过 1500 字取首尾各 750 字，最多 24 个中英文主题词。只读所选项目或当前库全局记录，跳过待定、来源失效、敏感或可疑指令与已在问题中出现的整条正文。命中按词和更新时间排序，上限 2 条，沿用 1600 字符检索预算。无相关结果时不加文字，不做额外推理。规则匹配可能漏掉同义表达或误中同词不同义，安全过滤也有局限。
- 项目会话只读绑定项目。通用及管家对话只自动查询用户单独开启的般若全局范围，不遍历项目。MCP 仍独立授权。仅对话、被动通道、侧聊、信箱、压缩和 B11 确认接续不自动追加。项目和全局设置页已说明自动提供的上限。
- main.ts → bore-workspace.ts → bore-project-gateway.ts → ProjectService.captureScope 传递一次性回调。只在 Claude、Codex、Pi、Grok、Antigravity 的用户正文提交前获取数据，不写入系统提示、控制器原始输入或草稿。核对会话、绑定、角色、模型、配置档、供应商配置、共享环境及可用连接指纹，检查取消、项目路径、权限代次、授权令牌和读取一致性。Codex 在复核后进入提交态。BoreHandoff.ts 排除带自动记忆标识的历史正文，已确认摘要维持原文和被动策略。仅检查宿主可见配置，无法证明外部 CLI 的登录账号始终不变。已交给供应商的正文可能进入其历史，后续删除或撤权不能追溯清除。

### 回归与实机

- bore.workspace、bore.workflow、bore.route 定向 78 通过。真实输入控制器及工具栏接 FakeSession，合成项目、通用和固定管家验证周报长问句、上线验收、无关问题、四档、仅对话、撤销重开、取消、更换配置、跨项目、双读中删除/编辑/来源变化、重复取用、原有同供应商切模和跨供应商一次接续。首次项目夹具只改内存，磁盘读取未命中，改为写入隔离临时目录后通过。
- 沙箱内本机回环测试停滞，停止该次进程后在允许回环的环境运行 Codex 与 Antigravity 协议定向 225 通过，覆盖模拟原生正文和只读确认。最后调整 Codex 提交时机及绑定复核后 npm run check 含类型检查通过 957、跳过 1，build 通过，check:bore:bundle 2 通过，git diff --check 通过。未调用真实供应商。Claude、Pi、Grok 未逐个跑真实 CLI 接收验证。
- 仅 Zendian_test，部署前复核 E1 哈希、原文件、无运行中巡检、空闲无草稿和排队。备份 /private/tmp/zd-e2-backup-l_lwis2w，安装并 reload 后及 UI 收尾后对比完整布局（4 个标签 ID、顺序、会话映射、活动标签）、13 个会话 ID、能力及 28 份原配置/会话/项目文件哈希，均一致。未验证像素滚动位置。dist 与安装三件 SHA-256 一致。
  - main.js fb54a48e7c620be3056926a5cb57aec569e3a60ce7179b45e31af19e9ce13417
  - styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc
  - zendian-mcp.mjs 91a618af1fb9b5d093ec0f4635e523c1cf2191ae46d6134b6caa091c1407393b
- Obsidian 1.16.2 设置 → ZENdian → 般若 → 记忆。合成周报偏好在真实 UI 保存、授权后，从已安装 chatHost.projects.captureScope 调用通用和管家回调，问题「这周写周报，应该按什么顺序整理材料呢？」命中且无私人理由，浇花问题、重复取用及撤权后待交付结果为空。实际 stdio 经本机 Obsidian CLI 验证只开般若时拒绝、只开 MCP 时命中、删除后空、撤销删除并撤权后拒绝。两授权恢复关闭，合成文件清理。实机没有向聊天供应商发送消息。未启动巡检，未改正式库、原配置或 Android。
- [浅色 588px](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-A/2.png) · [深色 345px](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-A/3.png) · [UI 与 stdio 回执](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-A/screens) · [全量日志](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-A/check)

### E2-B 断点

- 本步仅覆盖交互式聊天。后台巡检独立走 vendor/bore/src/app/projects/StewardPatrol.ts。scan 约 538 行仍取 workMemory 最后一条 decision，经 caption、attachContext、PatrolBatch.ts 提供给分析，未复用 E1 来源时效检查。bore-project-gateway.ts 的 patrol.permit 当前 cacheScope 不含全局记忆代次。不能把交互授权静默扩大为后台发送许可。
- 下一小步先确定后台授权界面与默认关闭策略，再统一相关性和来源校验。检查 sourceEpoch、fingerprint、delta、inputKey、报告恢复与历史可见性，以及 HydrogenPatrol.ts 提示发送前与落盘前校验。用本地 mock 验证撤权、来源变化、同时间戳改写、重启和无变化不重复请求，保持原巡检开关和预算。

## 2026-12-31 B12-E2-B 巡检与项目决策收尾

- 复核 StewardSettings.ts 后沿用原有后台分析预览、仅本次或本次加载授权。原预览明确列有决策。只处理已获授权项目的相关决策，不向巡检开放交互式全局记忆。不增开关、页面或记忆库。巡检频率、预算及原四档权限保持不变。
- src/services/memory-search.ts 的 patrolDecision 复用本机分词和安全投影，按项目未完成任务挑选至多一条有效决定，验证项目主页、来源归属与记录时间，不发送理由、笔记原文或路径。主插件监听关联来源变更。StewardPatrol.scan 把有效决定纳入检查摘要和项目复用键，冷启动先本地核验，失效时隐藏全局报告、历史中的现行摘要、焦点和建议，未变的独立项目按自身证据复用。PatrolAnalysis 经 PatrolBatch 把复核传到 HydrogenPatrol，在原生提示发送前再检查，回包仍经过授权、版本、路由和落盘检查。
- 合成回归 bore.patrol.test.ts 模拟到期发布周报 A 一次，重载及下一次无变化不再请求，修改后 B 再请求一次，只重算变化项目。来源删除后冷启动不恢复 A/B，无关项目仍可读。另一个在途测试保持主页时间戳不变，改动来源并修订 B，旧结果返回 stale，重载无旧建议，后续模拟运行命中 B。原有撤权、取消、历史、预算和会话测试继续通过。
- 定向巡检、工作区、工作流 141 通过。npm run check 含类型 959 通过、1 跳过。生产构建、bundle 2 项、git diff --check 通过。工作树保留原未提交改动，未提交推送或发布。
- 仅 Zendian_test。首次部署前发现活动标签与上轮不同，停止并核实后以当下实际选中项为准。两次检查空闲无草稿和队列，备份 /private/tmp/zd-end-backup-v2e5f842，安装 reload。完整 4 标签 ID、顺序、会话映射、展开状态、活动 ID、13 会话 ID 和 28 份原配置、项目主页及会话文件哈希均一致。惰性加载运行时由 3 个变为 1 个，未核实滚动位置。dist 与安装三件 SHA-256 相同。
  - main.js 5026223cb5ddc77f3b270ebabb86846e461b8c646b8e8d2c89c36b4afda4dc57
  - styles.css 1e48df881f8c39b5cba80d4237339d801ef375590a6398bb36324836931fccbc
  - zendian-mcp.mjs 91a618af1fb9b5d093ec0f4635e523c1cf2191ae46d6134b6caa091c1407393b
- 已安装 Obsidian 1.16.2 真实管家设置入口显示本地规则，自动巡检保持关闭。真实 stdio 未授权全局查询拒绝。另在已安装插件中用隔离内存日志、合成主页内容、测试库来源元数据和假后端调用实际巡检类、homeAdvice 和 reportFor。两处读值及累计 mock 次数依次为 A/1、重建实例 A/1、无变化 A/1、修改后空/1、B/2、失效重建后空/2。此处验证读取接口，未把模拟建议写到用户界面或实际日志。未请求真实供应商，未操作正式库，未启动实际巡检。相关性为本地词匹配，来源沿用原有路径及 mtime 契约，无法识别刻意保留同一时间戳的笔记正文替换。已发送的历史无法追溯清除。
- [管家设置截图](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-B/0.png) · [已安装读取回执](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-B/real) · [部署回执](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-B/installed) · [全量检查](/Users/junkey/.codex/visualizations/2026/12/30/01a2c5ee-575c-7df0-a24e-1576707fd963/B12-E2-B/check)

## B13-A｜全插件菜单与浮层走查（2026-12-31，仅调研）

**先收工作台，再处理项目导出，最后合并任务创建。** 高频按查项目、记笔记、排任务的日常路径判断，未采集使用次数。按入口族列出，B/C/D 是批次，保留项不排改造。遵循《UI视觉开发规范》§4、6–9。下表 H、P 分别指 src/homepage/HomepageView.ts、ProjectConsoleView.ts，般若路径相对 vendor/bore/src。

| 实际入口与用途 | 调用位置 | 判断与处理 |
|---|---|---|
| 工作台 → 进行中的项目 → 文件夹 / 列表；导航 → 项目 → 项目总览 | H:1408–09、2157、3720 | B。文件夹和导航均到 projects。列表和总览均到 showAllProjects。查找目录与统计筛选用途不同。去掉卡头文件夹，保留导航与一键总览，统一称“项目总览”。 |
| 卡片主体 / 右箭头 → 打开项目 / 快览 | H:1904、2457 | 保留。前者核验身份后新标签开 .home，后者详情面板。不要把快览变成必经步骤。 |
| 卡头 ＋ → 新建、登记、检查、导入；异常提示和命令面板 → 维护 | H:1393、2026，src/main.ts:222，RegisterProjectModal、ProjectMaintenanceModal、ProjectImportModal | B 只补按钮说明漏掉的导入。保留原生 Menu 和命令。预览关联 → 确认关联、迁移确认涉及身份写入，不能压平。异常入口刷新范围与卡头不同。 |
| 顶部速记 → 灵感速记、最近笔记；＋ / 列表 → 新建 / 全部；搜索 → 命中笔记 | H:1327、1361、1428、2918、3044、3161，QuickNoteModal | B。空卡仍有禁用箭头和 0 / 0，占用一行。≤1 条隐藏翻页，保留添加、全部、编辑、文件夹建议与 Esc。速记导航和新建用途不同。 |
| 顶部任务 / 导航任务 / 页内新建 | H:1356、2624、924、950，TaskDrawerModal | D。顶部新建可走独立窗或 Modal，导航切页，页内新建继承项目筛选。两个“任务”同名异义。 |
| 工作台周计划 → 任务；任务 → 项目筛选、列表/月历/甘特 → 选日、未排期、编辑 | H:788、838、889–1093，components/{WeekPlan,SelectMenu,TaskSchedulePicker} | 保留日历和抽屉。选日只改视图，勾选任务/子任务直接写入。筛选已有方向键、Enter、Esc、外点和翻转，日期浮层有 Esc 回焦，均复用。 |
| 项目标题状态 / 更多 → 属性、导出数据、归档或取消归档 | P:1533、1695、1767，css/overlays/homepage.css:5955 | C。状态原生 Menu 独立保留。更多 → 导出 → 四个 div 仅绑 click，固定定位、全局 document、延迟外点监听，选中后监听等下一次外点才移除。未见键盘及边缘避让处理。 |
| 项目下一步、全部待办、添加待办、资料、版本、交付 | P:2140、2221、4404、4597–4996，TaskEditModal，src/ui/popout-form.ts | 保留摘要直达与完整列表、文件选择、差异预览、恢复/删除确认。竞赛页旧称“导出提交包”，C 阶段核实实际仍走迁移包，已纠正标签。独立窗和 Modal 回退按宿主处理。 |
| 文件树右键 → 自定义图标；设置 → 分组、子页、图标、捐赠；状态栏 / 命令 → 专注 | src/modules/icon-system.module.ts:259，src/ui/settings-tab.ts，src/focus-clock/FocusClockController.ts:93 | 保留上下文、设置定位与专注内嵌/独立窗。复用 IconPickerModal、Setting、confirmAction。控件间距、焦点色只用已有 --zd-ui-*，不新开设置页。 |
| 般若 → 历史 / 已计划；历史行与多选操作；标签右键 → 移至分组 | features/chat/session-manager/{HistoryDropdown:85,SessionBrowser,SessionActions:349}、tabs/TabBar:563 | C 独立小改中文。实机读到 Chat history，源码另有 Restore、Delete、Pin 硬编码。沿用 t()。单目标直达、多目标子菜单必要。保留内嵌列表、单一新建入口和批量操作边界。 |
| 消息操作、项目切换、权限、铃铛 → 管家会话；设置 → 般若 → 模型与管家 | features/chat/{rendering/MessageActions,projects/ProjectChip,composer/toolbar/PermissionToggle,ClaudianView:545}，shared/settings/{ChoiceSetting,ProviderModelPicker,SettingsMenu} | 保留作用域和权限选择、铃铛与配置分工。设置菜单已有 ownerDocument、展开态、方向键。管家切换先关历史，未实际触发。悬浮卡片、B10 内滚动、B11 接续、B12 记忆与巡检全部冻结。 |

### 实机复现与边界

Obsidian 1.16.2，Zendian_test，浅色，安装 main.js 与 dist 同 SHA-256（见上节 B12）。以下是本机原图，按画面核对，CLI 曾截到上一帧，已排除重复图。通过现有主页标签和实际按钮进入。

- [工作台](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/home.png) → 导航“项目” → [查找与目录](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/finder.png)。返回工作台 → 点“冬季出行”主体 → [项目概览](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/project.png)。可见“更多”、右侧待办及资料卡留白。单个短项目不足以证明所有卡片需改高度。
- 导航“任务” → [月历](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/month.png)，顶栏和页内创建同时存在。顶部“速记” → [空速记与最近笔记](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/quicknote.png)。右栏可见般若、管家和周计划入口。
- 点过项目 ＋ 和更多，CLI 未取得系统菜单项，四种导出与维护确认按源码核对，未执行。设置沿用上节同构建截图。未实测 Android、深色、键盘全程、独立窗、右键子菜单及写入。已关闭本次新开的项目标签，主页回工作台，恢复原第 3 个 Markdown 叶（综合复习资料），未核验光标及滚动。未切模型、发送、启动巡检或改配置。

### 分批验收

1. **B13-B 工作台**。只改 H 卡头与速记翻页。项目卡头三按钮减至两个，导航一次到查找，总览一次到统计，关闭返回原位。项目板关闭仍能从项目页进总览。速记 0/1/多条及删除至 1 条检查占位、焦点和翻页。无数据写入逻辑变化。
2. **B13-C 项目更多**。先在真实系统菜单复现。原生 Menu 内以分隔线分组，直接列迁移包、Markdown 报告、JSON 数据、CSV 表格，归档隔开，选择格式从三次降至两次。沿用迁移包范围说明和可选历史确认。核验窄屏末项可达、换项目后旧菜单不能导出错项目、取消零文件、单选仅一次。独立核验历史菜单中文及多选数量，不改会话行为。
3. **B13-D 任务**。其他页顶栏明确“新建任务”，任务页仅留页内创建，先比对独立窗与抽屉的项目、优先级、开始/截止时间及取消语义。若窄屏或独立窗能力缺失，先保留入口。验证筛选项目、重名、归档、陈旧任务、子任务、跨月返回和未保存输入。沿用 TaskSyncService 与 mutateProjectHome，取消不写、保存一次、冲突拒绝，核对目标 .home 差异，禁止借整理入口扩大管家权限。

每批单独 npm run check、npm run build，备份后只部署 Zendian_test，复走用户入口。浅深色、宽窄窗、长中文、键盘与触控检查，短菜单无多余空白，长列表内部滚动且末项可达，Esc / Android 返回只关最上层，非编辑菜单外点关闭，焦点回触发器。Android 按 src/main.ts:469 和 settings-tab.ts 隐藏桌面般若及 AI 入口，H:1868 非桌面项目卡限前三，需验证总览可达。独立窗取决于设置与宿主能力，不能用桌面缩窄替代 Android 实测。未验证项单列，保留原配置、历史、草稿和标签。

### B13-B｜工作台入口与速记（2026-12-31，已部署 Zendian_test）

- 复核 H 的两个入口都调用 showPage("projects")，导航始终创建。移除卡头文件夹，导航“项目”补查找目录提示。卡头保留 ＋ 和项目总览，后者与查找页总览共用 showAllProjects，保留跨页面直达。卡片主体、箭头快览不变。＋ 的 title、可达名称覆盖新建、登记、检查关联、导入，并标注菜单。未改维护、任务、般若或管家。
- 速记复用现有 hidden 样式，0/1 条不留翻页行，≥2 条保留循环与读屏计数。快速切换只渲染最后一次请求。卡片可聚焦，Enter 编辑、Esc 取消回焦，沿用工作台焦点色。修改 src/homepage/HomepageView.ts、css/ui/workspace.css，scripts/check-project-view-lifecycle.mjs 新增异步乱序和条数变化回归。
- [工作台](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/home.png) · [查找](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/finder.png) · [空](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/empty.png) · [单条](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/single.png) · [多条深色](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/multiple-dark.png) · [窄屏工作台](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/6.png) · [实机回执](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/results)。Obsidian 1.16.2 实际点击导航、箭头快览和关闭、统计总览独立窗和关闭。临时仅对当前视图模拟项目板关闭，375px 从导航仍能打开并关闭总览，回到项目页。该步截图超时，另跑行为验证通过。截图按实际帧核对，窄屏用容器限宽，右侧空区为原窗剩余空间。
- 原库速记为空。用内存数据走真实渲染及按钮，0→1→3→1→0，翻页 3/3→1/3→2/3，焦点留在按钮。派发 Enter，修改编辑框后 Esc，原文未变，焦点回卡片。未真实删除或保存。941px 浅色与 375px 深色工作区无横向溢出，般若侧栏外框均 488×933。恢复原主题、宽度、数据来源、项目板和活动笔记。未验证真 Android、物理键盘全程、读屏、系统菜单四项执行及侧栏内部滚动位置。
- [定向](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/target) · [全量](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/check-full) · [构建](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/build) · [bundle](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/bundle)。沙箱 Vitest 卡住后终止该进程，本机重跑通过（般若 959 通过、1 跳过，bundle 2 通过），git diff --check 通过。
- [部署及三件 SHA-256](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/installed) · [最终复核](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-B/verified)。备份 /private/tmp/zd-b13b-backup-q52w1jef。两次空闲检查无草稿、排队输入或自动巡检。安装与 dist 一致，配置、项目主页和会话 28 份哈希未变，另核 homepage-data.json 字节和 workspace.json 解析内容一致。4 标签顺序、活动 ID、展开状态、会话映射及 13 会话 ID 一致，运行时 1→1。未请求真实模型、未操作正式库、未提交推送发布。

### B13-C｜项目更多与般若历史菜单（2026-12-31，已部署 Zendian_test）

**实测纠正**。竞赛页旧“导出提交包”与更多里的迁移包都调用 openPackageExport，实际包含项目文件及身份，可能含历史。已将快捷入口正名“导出项目迁移包”，保留快捷路径。交付物发布流程未动。旧版 macOS 系统菜单未直接抓到，实测时仅在一次点击期间把 Obsidian Menu 切到 DOM 模式，点击实际“导出数据”回调。旧四行 tabIndex 均为 -1，Esc 后剩 4 行，外点后 0 行。旧版截图延迟一帧，未用作导出证据。

- P 的 showProjectActions 使用 Obsidian Menu（应用内 DOM 模式），按属性、三种报告、迁移包、归档分隔。选格式由三次点击降至两次。移除 css/overlays/homepage.css 的自绘菜单及全局监听。文件、路径、项目 ID 和视图加载序号绑定本次操作，关闭后旧回调失效，单次选择只允许执行一次。ExportService 写入前复核，保留项目内路径、同名避让、迁移确认与可选历史、归档原流程。
- [浅色菜单](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/3-1.png) · [深色右下边缘](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/4-1.png) · [迁移包确认](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/5-1.png) · [实机操作](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/ui-log) · [长中文项目](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/long-log)。已安装版本从工作台实际项目卡进入，使用原生组件，不替换菜单。方向键定位、Esc 关闭回焦、外点关闭、取消未生成文件。深色用临时主题类及右下角按钮定位测试。375px 容器长标题下无横向溢出，六项可见，菜单可跨分栏，仍在应用窗内。非真 Android、非物理键盘全程。
- [四项输出核验](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/outputs) · [清理回执](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/clean)。仅 A2合成演练/离线看板发布。点击菜单实跑生成器，临时代理本次视图的输出，把最终写入重定向到测试库唯一临时目录，记录原目标路径。MD、JSON、CSV 各一份，均核对四条任务。关闭历史后 ZIP 一份，清单身份及路径匹配，三份合成原文件逐字节一致，无历史。临时目录已用 Vault.trash 移入本地回收站。未在原项目目录落报告，未实测带历史导出及真归档。过期菜单、重复回调、写入前变化由[定向回归](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/target)覆盖。
- [原历史行菜单](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/oldexport.png) · [新版中文](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/0-1.png)。HistoryDropdown、SessionActions、SessionBrowser 用现有 t() 及中英语料，含行操作、多选数量、折叠和归档确认文字。实际右键七项中文，已计划和返回仍在内嵌区，计划列表为空，未执行发送、批量删除或恢复。保留 B10–B12、悬浮卡片及权限边界。
- [全量](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/check) · [构建](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/build) · [bundle](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/bundle) · [部署与 SHA-256](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/installed) · [最终复核](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-C/verified)。首次两条测试按英文定位失败，改用当前语言并保留运行与删除断言。复跑般若 959 通过、1 跳过，bundle 2 通过，git diff --check 通过。空闲无草稿/排队输入，备份 /private/tmp/zd-b13c-backup-b8709tfo，安装三件与 dist 一致。4 标签、活动项、映射、13 会话及原 28 文件哈希一致。实测后根据备份恢复测试产生的最近文件列表变化，workspace.json 和 homepage-data.json 字节一致。未启用巡检、请求外部模型、操作正式库、提交或推送。D 未开始。

### B13-D｜任务入口与草稿保护（2026-12-31，已部署 Zendian_test）

**保留两种创建方式。** [旧版实际入口](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/pre)里顶部和导航都叫“任务”。顶部可多行输入、恢复独立窗草稿，不继承筛选，禁用独立窗或打开失败时走 Modal。页内抽屉继承筛选，支持状态、前置、子任务和备注。两者默认普通 P2，起止日期空，月历选日不自动设截止日。删掉顶部会失去独立窗路径。

- 其他页顶部“新建任务”，任务页顶部“快速新建”（单独选项目），导航“任务”，页内“＋ 新建任务”沿用筛选。HomepageView.ts 三处复用同名路径判别，筛选同时核对项目身份。Modal 补计划开始日、取消和保存防重，独立窗改开始日也请求保存布局。仍走 TaskSyncService 与 mutateProjectHome，不新增设置。
- TaskDrawerModal.ts 的控制器向任务页提供未保存状态。任务页刷新、月历/列表或筛选切换保留原抽屉和项目绑定，新建或离开前提示处理未保存输入。空抽屉 Esc 关闭并回焦，有输入时 Esc 聚焦底部“取消”，不会直接丢弃。日期浮层先处理 Esc。未新增跨重启抽屉持久化。
- [941px 浅色](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/9-1.png) · [375px 深色](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/5-1.png) · [逐步实机记录](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/results)。Obsidian 1.16.2，从顶部、任务导航、项目筛选和页内按钮进入。深色和窄宽通过桌面临时主题类及容器宽度验证，375px 工作区 scrollWidth 375，三个操作可见。选择甲后打开抽屉，切月历及乙筛选，原草稿仍属甲，取消后再创建才预选乙。独立窗再次唤起同一草稿，日期浮层 Esc 返回，三种取消均未写入。页面切回后显示“请选择所属项目”。
- **真实写入**。仅新建临时同名甲乙两项目，独立 ID。双击提交分别验证甲抽屉 12-31 至 01-02 18:30、P1、子任务和备注，甲独立窗 01-03 至 01-06 P0，乙 Modal 多行及 P3，每次仅新增一条。Modal 只临时替换当前视图的开窗判断，表单及落盘真实，未模拟系统开窗故障。首次脚本误选 Obsidian 隐藏测宽下拉，乙首条为默认 P2，修正后第二条验证 P3。另用 Vault.process 模拟外部修改、归档，实际保存拒绝覆盖并保留输入。未测真 Android、物理按键全程、应用重启后草稿还原，原移动及 AI 分支未改。
- [定向](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/target) · [全量](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/check) · [构建](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/build) · [bundle](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/bundle) · [部署与 SHA](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/installed)。首轮后将 Esc 焦点限定到底部取消，复跑通过，般若 959 通过、1 跳过，bundle 2 通过，git diff --check 通过。两次空闲无草稿/请求才安装，备份 /private/tmp/zd-b13d-backup-dyqadza_、/private/tmp/zd-b13d-backup-w0t589y2。
- [清理](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/clean-log) · [最终核验](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/verified)。核验临时项目内容后 Vault.trash 移入本地回收站，仅移除对应临时索引，恢复最近文件和原活动笔记。第二次备份时主页处于延迟加载，清理记录中 workspace identical 为 false，差异仅标题及图标。最终与第一次部署前 workspace.json 解析内容完全一致，原 28 文件哈希、首页数据、文件清单、4 标签映射/活动项与 13 会话一致。位置索引 lastSeen 正常刷新，活动日志与第二次备份相比仅同步时间和当天 focusSeconds 空值归零，未回写旧日志。无自动巡检或外部模型，未碰正式库、提交推送或发布。

### B13 终验｜2026-12-31

**在本轮桌面验收范围内通过，工单结束。** 复核 B/C/D 的变更、实机截图及操作记录，没有发现需要继续修改的阻塞问题。终验只补文档，未重新部署。

- 工作台卡头三项减为两项。导航“项目”查找目录，项目总览看统计筛选，卡片快览保留。速记零条和单条不占翻页行。
- 项目“更多”直接选三种报告或迁移包，格式选择由三次点击减到两次。迁移包保留范围确认，归档分隔。窄栏菜单可跨分栏，桌面窗口内可见。四种输出及取消、Esc、外点结果见 C。
- 导航“任务”进入任务页，顶部快速新建可恢复独立窗草稿，页内创建沿用项目筛选。两者不等价，保留两个入口。D 的同名、日期、冲突和归档验证使用临时项目真实写入，已清理。抽屉保护限当前页面编辑过程，不承诺跨重启恢复。
- 最终安装版再走[历史记录 → 已计划 → 返回](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/final-ui)，面板正常切换及关闭，管家按钮始终可见。当前为普通会话，点铃铛可能新建管家会话或标签，故仅复核先关闭历史再切换管家的代码，未实测铃铛切换。未改悬浮卡片、自动接续、记忆和巡检。
- [最终核验](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-D/final-verify)与 D 的三件 SHA 一致，安装包与 dist 匹配，原配置、会话文件、项目主页及标签映射未变。复用 D 的全量、构建和 bundle 结果，终验 git diff --check 通过。仅 macOS Obsidian 1.16.2 Zendian_test，375px 为桌面容器。未测 Android、Windows、物理键盘全程、供应商请求及真实巡检。未提交、推送或发布。

### 2026-12-31 B14-A 论文返修验收（部分通过）

- macOS Zendian_test 安装版 5.0.03 preview，main.js 与 dist 一致。真实项目标签输入框显示“目前哪个返修项卡住了？依据是哪篇笔记？请把下一步安排在2027年1月2日到期。”为隔离已有会话，未点发送。以合成会话摘要连接安装版 bindSessionTools、captureScope 和 workspace 端口，脚本模拟工具请求。另用临时 ChatInputHarness 模拟供应商跑同题，review、readonly、仅对话三例通过，后两者零写入。两段独立验证，尚未贯通安装版发送到回答气泡，未验证模型判断、可点击引用或 Hydrogen。
- searchNotes 和 readNote 返回甲/论文返修/审稿记录.md 的 12 月 31 日原文，R2 图3缺空白对照原始谱图。读乙被拒。原生确认框有路径、ID、动作、优先级、截止日期。取消再试零写入，新轮确认后甲 .home 一条 P2 待办“向李同学索取图3空白对照原始谱图”，乙零条。甲七日数据 1 月 2 日安排和截止各一。同题独立复测双击并重放返回相同 ID、repeated=true，项目进度 0/1，展开七日卡点击 1 月 2 日可见标题。未另开项目控制台核验。
- 自动化单次计时。手动流程用脚本读已知笔记、挂载独立表单、选项目、填正文、选截止、创建，96.9 ms。下拉和正文用事件赋值，实际点击日期控件、日期、创建共 3 次。模拟路径打开预填标签、搜索、读笔记、列任务、预览、双击确认、重放共 495.7 ms，含固定等待 300 ms。两组都未测人操作耗时，未计真实推理，无法据此比较节省时间。
- 独立快速新建注册视图用隔离 leaf 输入未提交正文，getState 经 JSON 序列化后新实例 setState，项目 ID、路径、日期和正文一致，任务数不变。未重启应用。首个摩擦是确认框能核对写入目标，却看不到依据笔记，建议下一步先核实聊天回复能否直接定位原文。
- 合成项目移入废纸篓，清理对应活动、索引和最近路径。标签恢复四个，活动标签按 B13-D 备份恢复，缺本轮开始前快照，无法证明原焦点和最近列表完全一致。未改产品代码、启用巡检、请求外部模型、部署或提交。

### B13-R1｜重新验收二级内容面板（2026-12-31）

原 B13 的通过范围限定为 B/C/D 已验证动线，整体宿主和视觉统一仍未完成。见 [19 族登记、实拍与实施闸门](B13-R二级面板统一方案.md)。仅调研，下一批先做统一宿主和总览、快览返回链。B14-A 暂停。

### B13-R2｜总览和快览共用宿主（2026-12-31）

工作台两处已依全局设置开窗或弹窗，独立窗补齐筛选。总览内快览分步返回，修正原生 Esc 先关闭的问题。[实拍、测试记录和未验范围](B13-R二级面板统一方案.md#r20102-实施回执--2026-12-31)。仅部署 Zendian_test。其余面板待分批迁移。

### B13-R2 修订｜合并重复总览，重排快览

以[逐项取舍](B13-R二级面板统一方案.md)末节为准。全库只留项目页，移除原总览列表按钮、独立总览及旧 CSS。原项目总数、进行中、平均完成、剩余待办与三种排序转入项目页，汇总为全库口径，列表计数随筛选变化。工作台与项目行的箭头均打开新快览，主体仍直达项目主页。单项目控制台概览未删。新建 [共用模板](../src/ui/content-panel.ts) 与[规范](UI视觉开发规范.md)，快览已接，其他族尚未逐项接入。

- 实机 [项目页](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/project-list.png) · [快览](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/quick-view.png) · [375px](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/quick-mobile-width.png)。测试库后台截图最初停在旧帧，最终按实际窗口坐标用 Obsidian CLI DevTools 截取。宽屏资料栏与列表并排，窄屏叠放，无横向溢出，底栏可达。
- [同名与目录切换](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/filters) · [回项目行](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/back) · [回工作台](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/home-back) · [独立窗连点](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/popout)。全局开关保持开启，弹窗仅临时覆盖当前主页判断并恢复。独立窗为真实 DOM 回执，未截图。未实测深色、物理键盘、Windows、Android。
- [定向](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/target)、[全量](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/check)、[构建](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/build)、[bundle](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/bundle)、diff 通过。测试库备份 /tmp/zd-merge.0Eykk1。[安装与原文件](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/verified)核对三件与 dist 一致，布局和 353 个原文件一致。未启动模型、巡检，未发布。

### B13-R 快览精修｜构建已通过，未安装（2026-12-31）

仅调整 HomepageView.renderProjectPreview 及专用统计布局。对照工作台、项目页、任务和设置实拍，复用已有分类识别、水墨资源、宋体标题和细边框。workspace.css 仅扩展题图资源选择器给快览，主页面规则、入口、设置和保存逻辑不变。移除快览大面积侧栏，将阶段留在标题区，任务完成率归入待办，文件、笔记、字数、活跃天数和最后活跃归入底部。原生两宿主仍用同一渲染器。

[上轮实机](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/quick-view.png) · [本轮离线宽屏](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish/webkit-light.png) · [离线窄屏](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish/webkit-dark.png)。离线图为无窗口 WKWebView 执行本轮快览方法与构建 CSS 的合成示例，图标、主题和数据由测试替身提供，不能视作安装后对照。定向、[全量](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish/check)、构建、bundle、diff 通过。备份 /tmp/zd-preview.xbMRbu。Mac 持续操作，安全检查未放行，未覆盖或重载测试库。[构建](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish/dist-sha)与[已安装](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish/installed-sha)不同。期间 data.json 自身发生变化，未写入或回滚，另 352 个文件和布局对照一致。

断点为重新核查空闲、草稿与请求，按最新配置重新备份，再安装并测项目行箭头和工作台箭头，复核双宿主、窄屏滚动、返回焦点、前后截图、布局与哈希。未开始 04/05。

### 项目列表先快览｜已安装 2026-12-31

已按用户要求调整「项目」页，点击整行或键盘激活项目先开快览，移除独立箭头，图钉仍只置顶。「打开项目」保持原项目身份校验。工作台卡片和文件目录的打开方式不变。此条取代前文项目行直达及精修未安装状态。

[同一课程旧版](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge/quick-view.png) · [新版弹窗](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/wide.png) · [375px](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/narrow.png) · [返回](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/return) · [独立窗](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/popout)。从真实项目行触发，弹窗临时覆盖主页判断后恢复，正文滚动、Esc 回原行。全局开启时连点仅一个独立文档，728px 无横溢、7 行内容，未直接增加项目标签。独立窗为 DOM 回执。未实测深色、Android、Windows 和物理键盘，未点击主按钮新开用户标签。

[定向](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/target)、[全量](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/check)、[构建](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/build)、[bundle](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/bundle)及 diff 均通过。最新备份 /tmp/zd-preview-row.deJ0Kd。仅 Zendian_test，[安装核验](/Users/junkey/.codex/visualizations/2026/12/30/01a2c81a-ee4b-7220-8c9e-4158ab62d22b/B13-R2-merge-polish-row/verified)。未动正式库，未提交发布。

### 12-31 B13-R3 / 04

新建项目与项目属性已在 Zendian_test 安装复测，详见 [04 验收与截图索引](B13-R二级面板统一方案.md)。定向、npm run check（959 通过、1 跳过）、生产构建、bundle 2 项、diff 检查通过。空闲时备份至 /tmp/zd-project-forms.flxAqN，三件 SHA-256 与 dist 一致，353 项原文件校验通过，workspace.json 与 .zendian-bore 一致，项目页 13 项、般若 4 标签，未启用巡检或调用模型。保存路径为模拟验证。05 未改。

### 12-31 B13-R3 / 05

登记、检查与关联、迁移包导入三种内容已安装 Zendian_test。[05 验收与未测项](B13-R二级面板统一方案.md)记录同窗确认、合成包冲突和窄窗证据。备份 /tmp/zd-05.qvu9EK。定向、全量（959 通过、1 跳过）、生产构建、bundle 2 项和 diff 检查通过。构建与安装三件 SHA 一致，353 项原文件、配置、布局、般若历史一致，4 标签。重载后活动同步时间和 13 个项目 lastSeen 自动更新。未改正式库、启用巡检或调用真实模型。用户正在使用般若，停止会抢焦点的窗口验收。

### 12-31 B13-R3 / 05 补验、06 首版安装

05 三个新窗口重复触发及取消已补验，见 [方案](B13-R二级面板统一方案.md)。06 仅顶部快速任务已合并内容，首版弹窗实测，375px 下内容宽和滚动宽均 373px。定向、全量（959 通过、1 跳过）、构建、bundle 2 项和 diff 通过。353 项原文件及配置一致，备份 /tmp/zd-06.3S1DPu。用户后续调整右栏宽度，已另存 workspace-latest.json，禁止恢复旧宽度。最终多行高度和分隔线 CSS 已构建但未安装，JS 和 manifest 与安装一致。窗口仍有焦点，自动审批拒绝带焦点重载，严格失焦重试也未满足条件。下一步仅在空闲、失焦、无输入及原数据核对后部署最终样式，补验快速任务双宿主和日期/Esc，核验三件 SHA。未做真实成功写入，未进入 07/08。

### 12-31 06 紧凑单栏已安装，覆盖上次样式待装断点

05 登记和导入收窄，06 快速任务单栏。失焦空闲检查后部署，备份 /tmp/zd-compact.bY8MYP。测试库三件与 dist SHA 一致，353 项原文件、般若、布局一致。全量 959 通过 1 跳过，bundle 2 通过，构建、定向、diff 通过。详见 B13-R 方案尺寸复核。07、08 未改。

### 12-31 07 共享单项任务编辑器

见 [07 实测与范围](B13-R二级面板统一方案.md)。Zendian_test 空闲失焦备份 /tmp/zd-detail.iT40Cn。已装最终样式，三件 SHA 与 dist 一致，353 项、般若目录和最新布局核验一致，临时项目已清理。定向、全量 959 通过 1 跳过、构建、bundle 2 项、diff 通过。项目任务页专有编辑器和 08 待做。

### 12-31 08 收口

项目内任务、关联笔记与添加作业已验收。[08 证据和局限](B13-R二级面板统一方案.md)包含同名真实临时项目读回、取消、防重复、独立窗、窄屏及清理。备份 /tmp/zd-08.P2Enex。沿用本次实现的全量 959 通过 1 跳过、构建、bundle 2 通过和定向回归，收口核验 SHA 与 diff，无重复覆盖、模型调用、巡检或发布。09 未开始。

### 12-31 09 速记面板

[09 回执与证据索引](B13-R二级面板统一方案.md)。仅 Zendian_test 空闲失焦安装，备份 /tmp/zd-09.6duOaw。定向、全量 959 通过 1 跳过、生产构建、bundle 2 项、diff 检查通过。main.js、styles.css、zendian-mcp.mjs 和根 manifest.json 与安装 SHA 一致。七份临时合成文件随目录移入本地回收站，清理对应活动和最近路径。原 359 项文件、布局、主页数据、般若历史与 4 标签保持，活动同步时间与项目扫描时间自然更新。未启用巡检或模型，未提交推送发布。

### 2027-01-01 · B13-R 10 洞悉核验
工作记录、热力图、回顾和统计无待迁移的二级窗口。测试库桌面日期及草稿往返通过，同名文件定位、跨午夜去重、任务重开和缺失记录通过内存回归。详见《B13-R二级面板统一方案》10 及本机 insight、insight-test、insight-build、insight-sha 回执。仅补检查和文档，定向检查及构建通过，三件 SHA 与安装版相同，未重装或重载。原 366 项哈希、工作区和般若目录复核一致。未跑全量，未新增视觉截图。下一步 11。

### 2027-01-01 · B13-R 11 项目搜索和本机目录
仅改项目二级搜索、目录绑定及对应服务、样式与回归。实际入口、前后图、独立窗 DOM 和边界详见《B13-R二级面板统一方案》第 11 类。桌面实测首次独立窗失焦，跟踪发现渲染后节点才迁移到目标文档，修正后两个实际入口均聚焦且能回到来源。临时目录绑定已移除。资料树与全库搜索未动。

沙箱本机回环等待已停止，在允许回环的环境重跑定向、npm run check（959 通过 1 跳过）、build、bundle 2 通过、git diff --check。空闲、无输入与活跃请求时备份 /tmp/zd11.r9ZRTw/plugin，仅部署重载 Zendian_test。终版安装与 dist SHA-256 前缀依次为 main.js 553f6897、styles.css 842dec2c、zendian-mcp.mjs 91a618af，完整值见 B13-R4-search/sha。366 项原文件校验及 workspace.json 一致，活动日志和项目位置索引仅 lastSyncTime、lastSeen 更新，保留自动时间戳。未启用真实供应商、巡检，未提交发布。下批 12 从课程考试日、研究和技能阶段、科研问题及备忘入口开始。

### 2027-01-01 · B13-R 12 项目概览表单
已完成课程考试日、研究及技能阶段、科研问题和共用备忘。实际截图、双宿主与模拟范围见《B13-R二级面板统一方案》第 12 类。首版发现保存后概览重绘导致焦点回到 body，终版四类入口回焦通过。定向、npm run check（959 通过 1 跳过）、build、bundle 2 项及 git diff --check 通过。仅在失焦无请求草稿时备份及安装 Zendian_test，最终 SHA 前缀 7595cee9、ad46bd2f、91a618af 与 dist 一致，完整值见 B13-R5-overview/sha。

临时同名项目 ZD-12-bwmWlT/甲、乙已按唯一身份移入测试库本地废纸篓，随附自动生成的项目 Git 目录。仅移出本次合成索引和四份临时历史快照，备份在 /tmp/zd12.bwmWlT。重载后原项目历史、文件清单、工作区及 366 项哈希一致，日志与位置仅自动时间戳更新。未启用模型或巡检，未提交发布。下一批 13。

### 2027-01-01 · B13-R 13 项目迁移包与归档
更多菜单、竞赛快捷共用迁移范围面板，归档预览保留明确危险确认，三种报告仍直出。真实双宿主、两份 ZIP 解包、隔离项目归档与取消归档及模拟边界见《B13-R二级面板统一方案》13。定向 report、behavior、npm run check（959 通过 1 跳过）、build、bundle 2 项及 git diff --check 通过。仅空闲时备份、安装、重载 Zendian_test，三件 SHA 前缀 c3c9346c、3ed621ea、91a618af，完整值见 B13-R5-transfer/sha。

本轮临时项目和两个经哈希复核的 ZIP 已移入测试库本地废纸篓，本轮新增的两份合成历史快照移至 /tmp/zd13.4Dmtj1/qa-artifacts。工作区、项目历史、清单和本批基线 368 项文件校验一致，位置索引和活动日志仅自动时间戳变化。未触碰正式库、外发、启用供应商、巡检、提交或发布。下一批 14。

### 2027-01-01 · B13-R 14A 交付调研，保留第 13 类安装
实机确定提交与选择文件存在双层弹窗或两个独立窗，补登记无论偏好始终打开弹窗。补登记的语义是依据项目内 ZIP 清单补写记录。旧图、宿主回执、入口表和 14B 顺序见《B13-R二级面板统一方案》14A。归档视图按钮仍可用，内存模拟确认提交和补登记服务尚未拒绝归档写入。三个入口共享身份保护和失败恢复路径，本轮仅更新调研文档，未改代码、构建或部署。

定向 check-project-view-lifecycle 和 check-project-behavior 通过，单独的归档模拟为问题复现。Zendian_test 工作区逐字节一致，920 项基线校验含历史和配置。dist 和安装版三件 SHA 前缀 c3c9346c、3ed621ea、91a618af，未重载。未进行真实发布、补登记、删除、供应商调用、巡检、提交或推送。下一步 14B 先补服务归档及过期身份保护。

### 2027-01-01 · B13-R 14B 已装入 Zendian_test
科研、竞赛提交与选文件同窗，手动与失败补登记共用控件，交付服务复核归档与项目身份。真实合成 ZIP 及补登记前后哈希、双宿主回焦修复、模拟故障范围和未验项见《B13-R二级面板统一方案》14B。全量检查、构建和包检查通过，安装三件 f8fa9538 / d64fd939 / 91a618af 与 dist 一致，原文件 920 项与工作区校验通过。未接模型、巡检或提交发布。下批 15 版本管理。

### 2027-01-01 · B13-R 15 版本管理已安装
新建检查点、忽略规则、恢复预览已统一，列表与差异原位。清除旧时间轴专属界面，保留历史服务。测试库真实双宿主和合成项目截图、模拟恢复控件、临时 Git 备份恢复、回焦复测及边界见《B13-R二级面板统一方案》第 15 类。全量、构建、包检查通过，安装三件 8d8b9106 / 3f98b17f / 91a618af 与 dist 一致，920 项原文件和布局一致。正式库未动，未提交到实际仓库，未推送发布、调用模型或巡检。第 16 类尚未开始。

### 2027-01-01 · B13-R 16 已安装
图标选择与赞赏详情统一，保留原生设置窗。实际独立设置宿主、面板两种模式、375px 明暗对照、取消回焦及文件树真实回调与模拟写入的区别见《B13-R二级面板统一方案》16。全量检查、构建及包检查通过。Zendian_test 安装三件 f31ef65b / 571414b9 / 91a618af 与 dist 一致，原 920 项文件、配置及布局核对通过。无外部操作、付款、真实模型、巡检、提交或发布。本轮止于 16。

### 2027-01-01 · B13-R 17B 已安装
专注时钟统一双宿主，修复无归属显示、关闭后迟到启动与监听、失败重试丢时长和独立窗回焦。实机只验空闲面板，计时和统计使用隔离脚本。安装三件 73f187b5 / 701598a0 / 91a618af。详见《B13-R二级面板统一方案》17B。第 18 类未开始。

### 2027-01-01 · B13-R 18 已安装
旧版项目简报材料预览按全局偏好打开，AI 设置与记忆中心原位，移除无调用的周计划展示代码。测试库未启用旧简报和读笔记授权，使用隔离控制台实例核验已安装双宿主和回焦。模拟发送与保存边界、证据及未测项见《B13-R二级面板统一方案》18。安装件 51895fcb / ea52d31b / 91a618af。

### 2027-01-01 · B13-R 19A 已安装
已计划表单统一双宿主，按现有服务的暂停状态提示和禁用提交，保留原位列表、历史、管家和权限。真实测试库仅操作空列表和合成草稿，保存与防重使用模拟服务。三件 975c6cbf / ea52d31b / 91a618af。具体回执和后续配置档、技能等入口见《B13-R二级面板统一方案》19A / 19B。

### 2027-01-01 · B13-R 19B 已安装
配置档编辑与计划共用统一宿主。设置和聊天实机验证，编辑、复制、已计划父草稿和冲突仅合成验证。三件 5d146bf6 / b4b7ff7a / 91a618af。见《B13-R二级面板统一方案》19B。下一步 19C 技能与长同步预览。

### 2027-01-02 · B13-R 19C 已安装
技能和命令编辑、修复、转换、同步预览共用全局窗口偏好。实机两宿主验证新建、空目录短确认、取消回焦，长预览与写入仅合成隔离验证。未执行同步。安装件 41c447ff / b4b7ff7a / 91a618af。详见《B13-R二级面板统一方案》19C。下一步 19D 环境片段。

### 2027-01-02 · B13-R 19D 已安装
环境片段编辑统一双宿主，修复横向截断，保留明文折叠与显式插入。实机高级页注入空白来源，仅取消，保存与冲突用隔离设置验证。三件 66513ca6 / b4b7ff7a / 91a618af。详见《B13-R二级面板统一方案》19D。下一步单独核 InlineEdit 和 ImagePreview。

### 2027-01-02 · B13-R 19E 已安装
图片预览统一双宿主，独立实例的合成附件及消息图验证窄宽、浅深色、缩放和回焦。行内改写保留选区原位，文件及权限保护以 CodeMirror 和假供应商验证，未启动真实命令或发送内容。三件 b4aca15f / b4b7ff7a / 91a618af。详见《B13-R二级面板统一方案》19E。下一步独立核旧项目和记忆窗。

### 2027-01-02 · B13-R 19F 已安装
清理无调用的旧般若项目编辑与记忆窗、附属选择器及专用样式。般若生产脚本前后相同，现用选择菜单和记忆页实查可达。安装三件 a0c74f14 / b4b7ff7a / 91a618af。03 保留原位，R5 缺项见《B13-R二级面板统一方案》19F 后清单。尚未全族终验。

### 2027-01-02 · B13-R R5-A 审计
19F 保持安装，无产品改动。01–19 证据矩阵见《B13-R二级面板统一方案》R5-A。03 搜索及恢复使用隔离依赖，未改变真实布局。下一步优先处理 06/08 空白视图被误报开窗成功，再核多结果预览与分栏。全族终验尚未通过。

- 2027-01-02 B13-R R5-B 已修复 06/08 任务空窗阻断弹窗回退，保留已加载表单。测试库重载、两宿主取消与模拟故障边界见《B13-R二级面板统一方案》R5-B。下一批 P2 搜索预览与分栏，P3 兼容清理另验。

- 2027-01-02 B13-R R5-C 搜索分栏改为逐文件行，安装与合成定位回执见统一方案 R5-C。独立窗关闭后焦点保持待跨宿主复核，P3 仍待审。

- 2027-01-02 B13-R R5-D 已清不可达项目属性、旧任务预览及独占浮层规则。安装版两宿主任务入口与可见快览按钮回焦前后对照一致，前台激活未测。剩余终验范围见统一方案 R5-D。

- 2027-01-02 B13-R R5-E 已装。离线改名旧预览错迁移已复现并修复，05 临时磁盘集成、11 独立目录断开及已安装命令取消回执见统一方案。下一批 07/08，独占前台树与分栏未验。

- 2027-01-02 B13-R R5-F 收口。Mac 已验证范围可交付，07/08 安装版独立窗配隔离磁盘通过，三件与重建一致。19 类现状、真实与模拟边界、独占前台与平台未验项见《B13-R二级面板统一方案》R5-F。未启动真实模型、调度或巡检。本批未改产品，保留 R5-E 安装。后续按原授权回到 B14。
