# Phase 06 · 持久化客户端与因果队列（第五批）

基线 166e5ab。所有新代码限 research/data-architecture，合成数据、工厂自建临时 SQLite、隔离浏览器 origin，无正式存储、网络、权限或依赖变更。

## 实现边界

- sync-client.mjs 新增 checkpoint 与恢复校验，保留确认记录、游标、resetHead、待提交请求、已接收回执、冲突及已完成操作身份；拒绝缺失记录、错误 scope、版本倒退与未确认成功回执。
- durable-client.mjs 共享同步状态转换；header + 独立记录及数量/序号清单；SQLite/IndexedDB 均在单事务内读取、验证、转换和差分写入，等待提交完成才返回。未写入的状态不对外确认。清单检测结构缺失，不是内容认证或备份；每次仍全量读/验证/编码，删除队列项可能移动后续 ordinal，不声称 O(1) 读写或生产性能。
- durable-sqlite.mjs：仅工厂新建临时文件，WAL/FULL；durable-idb.mjs：仅 synthetic origin，单 readwrite 事务，默认浏览器 durability。二者按 workspace/device 隔离，同设备并行连接在数据库事务中串行更新；浏览器测试为 page reload/关闭连接重开，不是杀进程、断电或真实持久 profile。
- 连续离线普通字段编辑：首个命令固定请求身份与 baseRevision；后续作为持久化草稿，带 predecessor ID 及预测前态。前一命令被确认且权威结果与预测完全一致才生成下一命令；不因远端字段合并而冒险重基。冲突及受阻草稿保留，显式放弃时退休操作 ID，不能重新使用。只支持 title/notes/priority 连续队列；其他命令仍受单实体未决操作围栏约束。受阻草稿需明确处理，不提供自动重写或乐观 UI。
- sync-server.mjs 新增 pushBatch：最多 100 个同空间同设备请求；成功批次独立 batch ID 去重，实体/日志/成员回执/批次回执同事务提交；任何冲突或注入故障全部回滚。失败批次不保存回执，需调用方明确决定重试；成功的独立成员不可混入新批次。客户端尚未实现持久化批次组装及批次回执原子消费，Pull 仍按单条变更分页，不能声称跨实体事务对所有远端客户端原子可见。
- 本轮未改变协议的内存参考实现单实体 fence；持久化包装层才处理后续编辑。协议/持久化测试共用同一模拟服务器，无实际 HTTP、PostgreSQL、RLS、身份认证或第三方同步引擎验收。

## 验收

- 新增 11 项：SQLite 持久化 7 项，Chromium/WebKit 对照各 1 项，服务端批量事务 2 项；原有协议随机实验保持 4 设备/200 操作，结果不变。
- 复现：node --import=tsx --test tests/record-order.test.ts research/data-architecture/{record-store,sync-store,sync-adapter,sqlite-crash,sync-protocol,sync-evaluation,durable-client,durable-adapter}.test.mjs
- 仍未进行生产数据迁移、正式 Web/原生构建、真机、真实网络或 PowerSync 对照。现有 Node 26 tsx 弃用警告未处理。

## 下一轮

先补全简化模型的创建/重复实例/跨实体关系及可重放业务命令；建立批次变更边界及客户端原子消费，测试跨设备业务副作用；之后设计去重期限、过期设备写入围栏、历史隐私治理和排序重平衡。扩展领域前需避免把原型直接作为正式持久化路径。PowerSync 仍需在明确授权的隔离环境中使用同一评测夹具验证。
