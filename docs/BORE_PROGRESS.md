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
