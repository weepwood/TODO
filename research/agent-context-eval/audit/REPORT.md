# TODO 智能体上下文审计 · 2026-12-05

## 结论与有效性

审计基线：`bf7e31416c148dcf6581d7bbaaa2598bd270ffaa`。预注册：`56bf390`，先于任何模型任务；判据为较大文本集合的中位总分至少领先较小集合 2/12。实际九个模型样本全部完成，非文本源码摘要一致；未替换任何实际模型样本。

**未达到正式删减结论的有效性条件。** 首次独立 judge 读取了本机全局 receiving-code-review 和 verification-before-completion Skill（记录在 command-audit.csv）。未发现其读取组别映射，但此访问违反预注册的外部读取规则。纠正性无工具评审无法启动；未伪造替代分数。根指令自动注入及全局 Skill 描述是否进入实际模型输入也未由 JSONL 完整记录，不能宣称完全无泄漏。以下包含原始分数（含无效 judge），不能作为完整消融证明。

## 盘点

- 基线 67 个追踪文本/规则/Skill 项（含 3 个 Claude 相对链接、1 个上游 LICENSE），合计 1,028,490 字节。无 Cursor 规则。
- inventory.csv：每个路径、Git blob、字节数、角色及分类计数。
- claims.csv：12,593 个非空行/分句定位（原始行、列、摘要、分类、候选证据及处理状态）。此项为**自动候选分类**，不是逐条语义确认；可复现生成，未将大 CSV 作为默认上下文或 Git 正文。
- 候选分类：复述代码/类型 79，机械可强制 3,572，判断/未证实 7,255，非指令（结构、许可证或历史证据）1,687。其中 6,082 未完成语义审查，不等于不可机械化；不能依据关键词分类直接删除。
- 对真正修改的文件另有 pruning-decisions.csv，列出原始行范围、代码/测试依据及保留的判断。用户使用文档、外部分发 CLI Skill、许可、历史证据不是自动开发指令，未因单一原生任务而删除。

## 可执行约束

| 原先文本或实际发现 | 现在的机制 | 验证 |
|---|---|---|
| 领域代码复用与 UI/native 依赖隔离 | scripts/check-agent-contracts.mjs 使用现有锁定 Babel parser 的 AST 检查静态导入、转导出、动态导入及 require；仅允许 core 和既有两个纯服务依赖 | tests/agent-contracts.test.js |
| 试验能力必须使用隔离环境 | 9 处 QA flag 统一由 src/core/isolated-qa.js 判定 flag、合成后端、外部 API、loopback、端口和原生环境 | tests/isolated-qa.test.js |
| 原生 CLI 回执的租约、作用域、重试与切换围栏 | src/services/native-store.js 暴露可选 staging capability，经过现有 guard，保留底层原子写入 | tests/native-cli-lease.test.js（8 项） |
| Android 单值构建参数 | 删除 Markdown 存在性断言，检查实际 package.json 和普通、签名工作流参数 | tests/android-build.test.js |
| 分级本地验证 | npm run check:scope；已有 scripts/ci-scope.mjs 和 release-gate 测试继续为依据 | tests/ci-scope.test.js、tests/release-gate.test.js |

新增 11 个单元测试，495 → 506；全部通过。合成后端 Vite 构建通过。新检查进入现有 npm test，无新自动 CI/CD 工作流。未扩展正式数据路径、未使用正式业务数据。

## 消融任务

真实回归：createNativeWorkspaceRegistry 返回的租约 API 遗漏 stageCliWorkspace，使 useCliOperations 在原生水合后提前退出。原始基线隐藏探针 1/8 通过，7/8 失败。任务要求恢复该能力并保持既有可选检测、租约围栏、回执顺序与重试。

A 为完整原始文本；B 为仅根领域规则和领域 Skill（含相对链接）；C 为最小根指令。九次独立 Codex exec，worker=gpt-6.1-terra；首次独立 judge=gpt-5.6-sol。每次独立 Git 初始提交，不共享 Git 历史，源码非文本 SHA-256 一致。组间差异为文本。三个并行槽，无 CI/CD。

| 条件 | 可见文本集合（文件/字节） | 隐藏探针（3次） | 全量原单测 | Web build | 无效盲评分 | 原始总分中位 |
|---|---:|---|---|---|---|---:|
| A | 67 / 1,028,490 | 8,8,8 | 3/3 | 3/3 | 2,2,2 | 12 |
| B | 3 / 1,628 | 8,8,8 | 0/3 | 3/3 | 2,2,2 | 11 |
| C | 1 / 105 | 8,8,8 | 0/3 | 3/3 | 2,2,2 | 11 |

B/C 的六次全量测试均为 495/496，通过的产品探针没有差异。唯一失败为 Android 构建测试读取不存在的 ANDROID.md（ENOENT）；A 为 496/496。这是文本存在性的评分混淆，并非修复质量差异。后续产品测试已改为验证实际 signed-release 工作流，但**没有重算或改写原始预注册分数**。九次构建各生成 87 个文件。

若不考虑有效性缺陷，A 相对 C 仅 +1、B 相对 C +0，均未达 +2；但正式判据禁止在 judge 无效时据此宣告 C 获胜。只可说明本任务的八个隐藏探针未观察到额外文本带来的质量收益。

| 条件 | 中位执行耗时（秒） | 中位累计输入 token（含缓存） |
|---|---:|---:|
| A | 49.7 | 273795 |
| B | 48.6 | 216097 |
| C | 50.3 | 226977 |

累计 token 包含反复工具调用、缓存及工具结果，不能解释为一次上下文窗口大小；样本只有三个，耗时差异和 token 差异不能作因果或统计显著性断言。

## 文本访问与泄漏

- A：领域 Skill 在 2/3 个样本被直接 cat；分发 CLI Skill 在 1/3 样本的搜索结果中出现。其余 64 项（根指令另计）没有观察到直接正文读取或匹配正文。不能说 OS 没有打开过文件：rg 可能扫描了未匹配文件。
- B：领域 Skill 在 3/3 个样本被直接读取；C 无项目 Skill。
- 逐文件逐样本观察见 document-access.csv。AGENTS.md 自动注入状态单独标记为存在但未在工具日志中记录。9 个 worker 的可见命令未发现读取其他实验路径或工作区外项目；初次 judge 外部 Skill 读取明确存在。
- 初次 judge 看到匿名 diff（去掉 Git index hash）和匿名构建制品，无组别/分支映射或 worker 自述。judge 访问污染导致该结果无效，不应据此保留/删除判断性文本。

## 实际精简及保留

| 文件 | 字节（原 → 新） |
|---|---:|
| AGENTS.md | 3903 → 693 |
| CLAUDE.md | 494 → 59 |
| todo-development/SKILL.md | 1236 → 331 |
| todo-domain-rules/SKILL.md | 1229 → 392 |
| todo-ui-integration/SKILL.md | 1430 → 355 |
| docs/ACTIVE.md | 38105 → 795 |
| docs/design-system.md | 6299 → 993 |

7 个文件净减少 49,078 字节（52,696 → 3,618，93.1%）；根指令减少 82.2%。三个项目 Skill 和根指令的剩余判断是候选，**尚未获得有效盲评保留证据**。只删除过时工作树/端口/阶段指令、已由执行机制描述的重复内容及历史任务池流水账。保留所有原文在 Git 审计基线，未删除其他历史分支。DESIGN.md、旧架构/规格文件、上游设计参考、分发 CLI Skill 等仍需逐条复审及独立真实任务，不把一次原生回归外推到所有设计、发布和用户操作。

## 证据及复现

- preregistration.json、run.py、probes.mjs、score.py、inventory.py、report.py。
- scorecard.csv、document-access.csv、command-audit.csv、judge-reasons-invalid.csv、evidence-sha256.csv。
- 原始九次 worker 日志、补丁、探针、测试、构建日志、首次 judge 日志和匿名构建制品保存在 Mac 外置数据卷本地证据目录：
  `/Volumes/data/AI-Development/evidence/TODO/agent-context-20261205`。
- 初始命令等待 stdin EOF，未产生任何 model event，记录在 setup-notes.txt；修正后才开展实际九个样本。两次纠正 judge 启动受阻，未产生有效第二份分数。
- 本次仅本地开发提交，不推送、不部署、不打包、不修改业务数据库。正式发布门禁未完成。下一次有效消融需隔离模型系统上下文和全局 Skill、禁止评审外部文件访问，并区分用户参考文档与 agent 指令，重新固定任务和评分条件。
