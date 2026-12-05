# 数据架构专项 · 01—03 首批证据

基线：4b0f74f，integration/local-preview-20261205。仅审查代码与合成数据；不读取真实业务记录、修改数据库或启用冻结实验。

## 数据资产与目标边界

现行根字段和 TaskRecord 字段分类由 src/core/data/asset-catalog.ts 强制覆盖类型；新增已类型化字段必须显式分类。分类是迁移候选策略，不是当前同步行为。

| 资产 | 当前载体/入口 | 后续治理 |
|---|---|---|
| 工作空间及备份 | todo-workbench-v1、todo-workbench-backup；native-store STORE_KEYS；SQLite snapshots/workspace_store/backups | V2 不变，迁移前后语义及顺序验证 |
| 云端主数据 | todo_workspaces.state、revision、task_deltas；三份 Supabase migration | 行级实体与游标，保持旧写入围栏 |
| 同步元数据 | todo-cloud-meta、todo-cloud-base、todo-conflict-backup、todo-field-merge-backup、todo-native-migration-backup；IndexedDB todo-sync-baseline-v1 | 回执、基线与诊断分离，绝不能当业务实体上传 |
| Web 试验 | web-workspace-store / web-workspace-shards / storage-switch-protocol | 保持合成隔离，不转正式 |
| 搜索与本地快速录入 | SQLite task_search、direct_capture_requests、cli_capture_meta、cli_binding | 搜索索引可重建；请求回执不可丢失 |
| 通知 | SQLite delivered/reminder_retry；Android alarm registry、后台 revision intent | 规则与设备交付状态分离 |
| 会话 | Android Keystore；平台认证适配 | 仅安全存储，绝不进入同步负载 |
| 偏好 | view/board/calendar-display/calendar-layers/detail-density/detail-order/list-view-mode/matrix/module/planner/weekly-hours/workspace-modes/appearance/panel-layout/scroll-memory/shortcuts/project-timeline/work-hours | 区分账号、平台与设备；检查实际作用域及选择性同步 |
| 独立业务及历史 | focus-queue、period-goals、period-snapshots、review-snapshots、review-goals、review-goal-history、smart-lists、deadline-smart-lists、workflow-rules、calendar-feeds、recovery-history | 不可因迁移主快照而遗漏，逐个核对所有权及保留策略 |
| 外部请求 | docs/ai-integration/schema.sql、todo-external、CLI/MCP | 幂等及权限边界；生产部署状态未验证 |

## 已建立的约束

- 预检 inspectWorkspace 为独立只读诊断，检查根版本、集合身份、重复 ID、收集箱、目录/清单/分组/标签/父子/依赖引用及循环、未知根字段和任务字段。
- 复用现行 migrateState 的业务校验，但不把它的自动修正视为无损迁移；错误仅返回分类与路径，不泄露业务内容。未知字段不静默删除，进入审查。
- 日期/时间分类保留现有编码：civil-date、wall-time、civil-deadline、instant 等；时区策略尚未定稿，不自动转换历史值。
- 不改变生产保存、导入、云端权限或同步入口；预检通过不等于可执行迁移。

## 未完成与进入下一阶段的门禁

1. 完成嵌套扩展字段、附件、平台本地配置、所有动态存储键及原生表的逐字段/作用域/来源盘点；上表是首批目录而非穷尽清单。
2. 明确旧数据的默认值与兼容性修复、状态语义、重复实例身份、排序键及删除标记；补充无损往返与版本矩阵。
3. 设计并测试独立记录级 Schema，数据库约束与跨实体事务必须在隔离库中验证；不在本轮实施生产迁移。
4. 同步方案选择前完成自研与第三方的同数据集故障实验、兼容/许可/费用评估。
