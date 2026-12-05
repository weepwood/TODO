# 记录级存储原型 · Phase 04 首批证据

基线 0540386；仅合成数据、本机内存 SQLite。生产保存、同步、认证、权限、数据库文件、附件和冻结实验均未改动。

## 新增契约与转换

- identity-contract.ts：实体、工作空间、设备、操作 ID 分开类型化；保留现有非 UUID 实体 ID，候选的新设备/空间/操作 ID 使用 UUID 形状；版本号与游标采用有界十进制字符串，避免 bigint 精度丢失。不是已上线协议。
- nested-assets.ts：习惯、定量记录、清单、专注会话、计时器、日历事件的已类型化字段分类；实验字段仍隔离。拆分候选不等于当前同步范围。
- record-image.ts：V2 JSON 拆分为根字段与八类记录；保留原有数组顺序、记录正文、嵌套 JSON、空值和可选字段。清单/任务身份与原顺序通过预检、manifest 数量和 ordinal 验证。未知根/任务字段、非法引用、V1 不自动转换。往返比较的是解析后的 JSON 语义，而不是原始字节；manifest 不是内容哈希或签名。

## 附件与独立存储核对

- src/attachments.js：IndexedDB todo-local-attachments-v1/files；id、scope、taskId、name、size、createdAt、sha256、blob；按 scope 和 (scope, taskId) 索引。10 MiB 单文件、50 MiB 作用域、20 个/任务，当前不是云端主快照的一部分。
- src/attachment-archive.js：独立 V1 附件归档，SHA-256 校验、72 MiB 上限；导入按任务/名称/大小/哈希识别重复。迁移须另建附件清单与完整性校验，不能把正文 JSON 往返当成附件迁移成功。
- src/core/local-knowledge.js：todo-obsidian-link-v1: + 编码 ID，独立本机知识关联；不得默认上传本机路径。
- src/core/preference-sync.js：现有可携带偏好是显式发布/应用，设备布局、滚动、快捷键与自动化调度保留本机；不能将全部 localStorage 键按同一策略同步。
- src/core/operation-history.ts 与类型：历史证据及补偿操作独立于业务实体转换，不把历史日志、同步日志和活动记录混为一体。
- 仍需逐项确认其余动态键、账户作用域、原生历史表、外部日历及非主快照业务数据的迁移边界；未读任何真实业务记录。

## SQLite 原型

record-store.mjs 只打开 :memory:，无文件路径参数。单工作空间、root_fields / image_manifest / entity_rows，主键(kind,id)、唯一(kind,ordinal)、JSON 身份检查、延迟外键及任务清单/父任务索引。保留嵌套对象，不提前拆成大量关系表。
支持初始装载、重建与仅 title/notes/priority 的记录 CAS；批量编辑原子提交，版本冲突回滚。尚非领域命令执行器，不执行活动记录、自动化、积分、完成或删除副作用。父子多节点循环、分组、标签和依赖约束目前仍由预检负责，不声称 SQL 已全部覆盖。正式多空间隔离、删除标记、独立排序键、重复实例唯一性、Outbox、持久化故障、并发连接及跨端适配均待实现。

## 实测

- 类型检查、领域导入边界通过；全量单元 533/533（含新增 5 项）；独立 SQLite 4/4（Node 26 内置 SQLite，未接入默认 CI）。
- 100 轮种子随机快照往返；50 条任务的 500 次种子随机编辑与参考快照对照；直接 SQL 约束与失败事务验证。
- benchmark-record-image.mjs：10,000 条默认任务，原快照 5,508,383 B，编辑后单记录 JSON 正文 564 B；单次内存测试装载 320.5 ms、编辑 0.244 ms、重建 71.8 ms。此为单次本机逻辑正文及内存时间，不是磁盘物理写入、真实网络流量、P95 或手机实测。
- 尚未执行正式 Web 构建、原生构建、生产迁移、实际多设备同步或第三方同步引擎实验。Node 26 存在 tsx module.register() 弃用警告。

## 下一步门禁

先以同一记录契约实现隔离的事务/Outbox 与删除、排序、重复任务规则，扩充数据库约束和多空间隔离；再建立可持久化的 SQLite 与 IndexedDB 对照适配器、验证重启和断电模型。之后才比较自研与第三方同步引擎，不启用正式迁移。
