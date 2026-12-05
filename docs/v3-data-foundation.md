# V3 正式数据层开发基线（未批准正式切换）

独立开发工作树 TODO-v3-data-20261205，起点 2762e0d。用户确认无需 V2 历史格式/旧客户端兼容；不删除已有开发数据，不双写、不迁移云端。本分支新增正式源代码而非 research 原型。V2 React 入口仍未切换，不能称 V3 整体完成。

## 实现范围
- src/core/v3：严格 UUID、十进制 bigint、精确 JSON 输入、任务与清单实体/命令。本地投影与权威 SQL 命令分别执行，以同一端到端测试约束；仅 list.create、task.create/edit/complete/delete/restore。非完整 V2 业务模型。
- src/services/v3：事务 RecordStore、IndexedDB 账号隔离、原生 SQLite IPC 版本围栏、独立确认/投影/Outbox/冲突/回执/身份记录，列表按 ID 游标分页，持久化后确认；同实体连续离线命令携带前置操作实际版本要求。普通编辑不全量扫描工作空间。
- server/v3 和 supabase/functions/todo-v3-sync：HTTP 请求校验、可信身份解析、握手、Push/Pull/Bootstrap/Ack/设备撤权。Edge 使用现有固定版本 Supabase SDK 和服务端 service_role RPC；未真实部署。private todo_v3 schema、invoker gateway、专用 backend 角色和浏览器禁止直接写入；真实项目角色配置/JWT/RLS 须另验。
- supabase/schema/v3：独立 fresh schema，独立关系型 lists/tasks、复合外键、字段版本、生命周期围栏、workspace lock + commit cursor、操作回执、设备确认游标、安全日志压缩。设备撤销后拒绝所有请求；当前保留完整操作回执和已删除实体，不支持物理清理/TTL。
- 未安装新依赖，已有 node_modules 通过工作树链接复用。Supabase CLI 不存在，SQL 尚未生成正式 migration、未应用到任何真实数据库。

## 验收
`sh tests/v3/check-all.sh` 在 macOS 本机执行成功（2026-12-05）：TS/依赖边界通过，原有 536/536；V3 本地与容量 10/10；独立真实 PostgreSQL + HTTP 集成 1/1（内含五个 SQLite 模拟客户端和 Chromium/WebKit 两个真实浏览器，7 个客户端最终一致；游标 16、9 条实体）；Deno cached-only Edge 类型检查；Web build 通过；Rust 32 通过/6 原有 ignored（含 V3 新增 2 项）。PostgreSQL 临时集群自动清理。浏览器重载不是杀进程/断电。测试认证使用合成 token，非真实 Supabase 登录。
合成 SQLite 容量测试：10k/50k/100k 简化任务，bootstrap 434.25/2119.91/3946.63 ms；单条编辑 0.71/0.44/1.25 ms；100 条键集分页 1.01/0.98/1.31 ms。每次普通编辑 5 get、5 put、0 scan、0 remove。Node SQLite 文件测试，不是 Tauri IPC、真实设备、真实丰富任务、完整网络或统计分位数。一次性初始化仍全量加载。
修复：版本精度、相同游标不同基线拒绝、缺失 checkpoint 拒绝初始化、回执必须被权威实体版本覆盖、事务回滚、字段冲突与前序预测版本错误导致覆盖、分页 SQL 直接 seek、设备越权、日志压缩不得越过未撤销设备 ack。V3 集成场景真实服务端事务，旧研究 70 项不计入本批数字。

## 上线门禁（未达到）
- React 现有页面、原生提醒/后台同步、CLI/MCP/REST/自动化尚未改为 V3 应用服务；正式运行仍用 V2。需覆盖所有实际业务，不能用简单任务模型替代完整项目。不能宣称重构完成。
- 尚未正式实现：文件夹/分组/标签/检查清单/父子依赖/排序重平衡、时间语义/重复实例、习惯/专注/计时器/积分、日历/模板/自定义属性/附件、操作历史补偿、完整多实体事务命令、后台自动重试、回执/冲突/删除历史有界保留、分页一致性 bootstrap。当前键集分页是 ID 顺序，不是手动排序。
- 验收未覆盖真实 Supabase Auth 与权限配置、Windows/Android/iOS 构建真机、Tauri WebView IPC 端到端、浏览器数据驱逐、长期故障、高频并发压力及 UI 全功能回归。未部署、未推送、未清理 V2 代码；切换前必须完成这些门禁。
- 现有能力是正式实现的第一条纵向链路，不建立第二个新的研究架构。后续扩展同一 V3 协议和仓库；以完整功能和跨平台验收门槛为准，不把测试通过的局部范围扩大为全方案完成。
