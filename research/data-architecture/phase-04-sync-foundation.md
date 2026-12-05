# Phase 04 · 记录事务与跨存储同步基础（第三批）

基线 4bf09de。本轮为合成任务原型，不接入 V2 正式保存、Supabase、认证、真实账号或冻结研究。SQLite 使用工厂自行创建的临时文件，IndexedDB 仅允许由 Playwright 路由拦截的 synthetic origin，浏览器新建隔离 context，无外部请求。

## 已验证的候选设计

- record-order.ts：16 位小写十六进制字符串表示 64 位排序键；BigInt 中点运算避免浮点精度，边界耗尽显式拒绝。初始 100,000 个键顺序、唯一性通过测试。并发排序尚无服务端仲裁、重平衡或跨清单顺序语义。
- occurrence-identity.ts：固定日期重复使用 (seriesId, scheduledDate)，完成后重复使用 (seriesId, previousId)；JSON tuple 避免拼接歧义。只是候选键，不生成实例，不实施正式唯一索引，也未验证全部旧重复规则与例外的语义。
- sync-command.mjs：两个存储后端共享命令校验及状态变换。仅支持简化任务的 title/notes/priority、move、delete、restore、purge；不是完整 V2 领域执行器，不处理活动、积分、提醒、任务关系、创建、习惯或专注。
- sync-store.mjs：临时文件 SQLite WAL + FULL synchronous；任务/操作/回执在同一事务提交。按 (workspace, entity) 和 (workspace, operation) 隔离，版本 CAS；同操作同内容返回原始回执，异内容拒绝；失败批次全回滚。
- sync-idb.mjs：独立 IndexedDB 三对象仓，同一 readwrite 事务提交业务记录、序号与待上传操作。等待事务完成才返回。浏览器默认 durability 不等同于 SQLite FULL。两端操作队列顺序相同；SQLite 使用全局本地 seq、IDB 使用空间内 seq，seq 不是云游标，比较排除其数值。
- 回收站恢复必须显式且版本匹配；purge 保留身份和版本、清空任务当前正文并阻止任何后续编辑/恢复；历史请求/回执、备份仍可能含旧内容，不代表隐私意义上的彻底删除。正式 tombstone 保留及过期设备 bootstrap 仍待设计。
- simulateAck 只模拟确认队首操作，重复确认无害；未建立服务器回执认证、游标、网络重试及跨设备合并。
- 同 rank 的比较统一 SQLite UTF-8 BINARY 与浏览器 UTF-8 比较；拒绝不完整 Unicode 字符串以避免跨运行时编码变更。当前仅为候选契约，不改变历史格式。

## 验收

- TypeScript 严格检查及领域依赖边界通过。
- 专项测试 17/17：上轮 SQLite 4 项、记录排序/实例键 3 项、持久化同步事务 7 项、Chromium/WebKit 对照 2 项、独立 SQLite WAL 崩溃探针 1 项。
- 对照涵盖编辑、幂等、回滚、移动、删除、恢复、purge、工作空间隔离、队首确认、重新打开；两个 IndexedDB 连接同 revision 竞写只允许一个成功；拒绝非法 Unicode。浏览器仅隔离合成页面。
- WAL 探针独立于应用存储：子进程在写业务记录后但写 outbox 前、写 outbox 后但 commit 前、commit 后遭 SIGKILL；重新打开均为预期完整状态，integrity_check=ok。不是实际断电、文件系统损坏或 Tauri 测试。
- 复现：node --import=tsx --test tests/record-order.test.ts research/data-architecture/{record-store,sync-store,sync-adapter,sqlite-crash}.test.mjs；npm test 为默认回归，research 测试须显式执行。
- 不增加依赖；使用既有 Playwright、Vite 间接依赖 esbuild 及 Node 26 内置 SQLite。Node 22 CI、Firefox、真实移动设备、真实云端、正式 Web/原生构建未验收。

## 下一阶段

先补齐候选协议 Push/Pull、服务端事务收件箱与全局提交游标、收据及去重期限；构建双/多设备模拟服务器和故障矩阵（断网、超时、重复、乱序、游标过期、旧客户端）；再使用相同夹具评估 PowerSync 与自研方案，不启用正式迁移。当前无需安装第三方服务或访问 Supabase。
