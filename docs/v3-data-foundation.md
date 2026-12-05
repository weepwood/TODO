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

## V3 组织、时间和批量事务扩展（后续开发）

基于 8118bad 继续扩展同一正式 V3 源码及 fresh schema，不创建新研究路径。上面的验收数据与范围是历史基线，以下为本轮增量：

- 新增 folders、tags、sections、checklist_items、reminders 独立表，task_tags/task_dependencies 关系表；清单 folder_id、任务 section_id/parent_id/sort_key；复合外键确保归属，关系命令拒绝跨空间引用、失效目标、父子与依赖混合循环。保留已存在的软删除任务引用，不允许新关联指向删除目标。父子任务可以跨清单；分组必须属于任务清单。
- 文件夹/标签/分组创建与重命名、清单归类、任务归类/移动/排序、检查项创建编辑、任务重新打开、任务调度及提醒创建编辑通过同一命令/Outbox/回执路径；关系表按差集修改。排序使用固定宽十六进制 rank + UUID 决定同 rank 顺序，尚无锚点并发校验及自动重平衡。检查项与提醒仍缺显式删除命令。
- 时间契约区分 date、floating、instant、zoned；zoned 必须同时提交民用时间、IANA 区域及明确选择的 UTC 瞬间，客户端 Intl 和 PostgreSQL 均核对；DST 缺口拒绝、重复分钟可选两个瞬间。允许 1900–9998 年日期；实际平台时区数据库版本差异仍需验证。提醒仅配置与同步，不代表操作系统已投递。
- task.completeBatch 支持 2–100 个已确认任务，严格检查各自 revision/lifecycle/依赖（同一批完成的依赖允许）；本地锁定全部参与者直至权威确认或明确放弃。一个服务端事务、一个游标、完整变化帧；拒绝后保留操作原文；客户端拒绝已知批次回执对应的不完整确认。不支持任意混合命令批次。
- 本地 listTasks 使用 rank+ID 索引和键集分页；新增 listCatalog/listChildren，按种类和任务查询独立记录。普通任务编辑仍不全量扫描；首批初始化仍全量，关系检查按可达图遍历，深层依赖及极端规模压力待验收。分页锚点移动时不提供固定历史快照。

本轮统一验收 `sh tests/v3/check-all.sh`：原有 536/536，V3 本地/容量 13/13，真实 PostgreSQL/HTTP 集成 1/1（包含 5 SQLite 模拟客户端与 Chromium、WebKit 真浏览器，7 个最终一致、cursor=32、15 条实体）；Rust 32 通过/6 原有 ignored；TS、领域边界、Deno Edge 类型检查、Web build 均通过。额外 SQL 断言：关系复合外键、浏览器角色禁止查询、循环/无效标签/分组拒绝、依赖阻塞、批次冲突、AFTER UPDATE 注入故障时实体/游标/回执同时回滚、原请求重试、完整帧分页、客户端部分确认拒绝、两种 DST fold 选择及 gap 拒绝。全部使用合成数据及私有临时数据库。
容量测试（Node SQLite，单次合成简化任务）：10k/50k/100k 初始化 413.95/2264/4246.25 ms，单条编辑 1.47/0.51/0.41 ms，100 条分页 1.16/3.93/0.99 ms；每次普通编辑 6 get、5 put、0 scan、0 remove。不能外推到真机 IPC/UI、网络、真实复杂任务。

仍未完成：重复规则/实例/例外、习惯/定量打卡、专注和计时器所有权、积分与兑换、完整日历/模板/自定义属性、附件对象存储、自动化/操作历史/CLI/MCP 统一接入、通用跨实体命令、任务和目录物理删除、排序重平衡、日志回执保留与分页初始化、真实认证/设备后台及完整 UI 切换。旧运行路径未改变；新 V3 wire/数据库格式仍处开发阶段，按 fresh schema 验收，不对前一开发版 V3 进行迁移，不覆盖任何既有数据。禁止将这些局部验收视为最终生产准入。

## V3 重复任务、习惯、专注与积分（后续开发）

基于 2c33a49 继续扩展同一正式 V3 源码与 fresh schema。旧 V2 主入口保持不变，未接入真实 Supabase、未迁移或清理已有数据。

- 新增 series、habits、checkins、focus_sessions、rewards、redemptions 六张独立业务表；task 增加 occurrence 与 points。每个实体由共享 UUID 注册表、工作空间复合外键及私有 schema 权限约束。服务端 life_apply 由统一 push 在完成鉴权、工作空间锁、幂等和因果校验后执行；回执、业务记录和变更帧同事务提交。
- 重复任务：支持固定日/周/月周期、间隔、起止日期、月底锚点和闰年，显式 materialize 生成实际 task。完成后重复独立模式，初始实例按 series 唯一，后继按 series+previous_id 唯一；series.advance 原子完成当前实例、按显式民用完成日和当前规则计算下一日期、必要时创建后继，持久化完成日期，参与实体锁及完整帧回执验证。禁止通用 complete/reopen/批量完成绕过完成后重复事务；截止/归档时允许无后继。固定重复和完成后重复不可直接互改，既有实例保存创建时规则 revision 与模板内容。尚无独立规则版本历史、指定星期/工作日/月度特殊规则、例外/漏做/跳过、完整撤销或自动生成调度。
- 习惯：二值（0/1）和定量（以定义单位的非负整数计量），每个 habit+day 唯一日记录，允许显式 CAS 修正；归档阻止新打卡但保留历史修正。不同设备的同日提交保留冲突，不累加重复请求。尚无多条定量事件、目标/节奏历史、习惯通知或与专注自动联动。
- 专注：每工作空间最多一个 running session，记录开始/结束、设备所有权与关联任务；完成/取消/接管受实体版本约束，接管后原设备不能完成，记录最短 1 分钟、最长 24 小时。接管允许该空间有写权限的设备；时间由客户端明确提供，不证明实际用户活动；未实现暂停/恢复、番茄钟、离线重叠历史去重或系统后台服务。
- 积分：沿用完成任务事实派生余额（signed points）减去未退款兑换记录，不重复累计同一任务；奖励定价版本与历史成本快照，兑换在工作空间锁内重新计算权威余额，退款幂等；重新打开/删除或修正已完成任务可使历史余额下降甚至为负，保留原兑换，不把已经发生的历史抹掉。未实现目标/统计界面。
- 客户端增加 scoped business-key 索引、按习惯日期分页、派生钱包及独立业务实体查询。投影重建先移除全部受影响记录，再恢复确认状态，避免远端同一业务键与本地乐观记录冲突；钱包与业务记录/Outbox/游标同事务更新，缺失钱包元数据时拒绝打开。确认记录的业务身份不可改；bootstrap 拒绝重复键和完成后重复链循环。普通编辑仍 6 get、5 put、0 scan、0 remove。初次 bootstrap 仍全量，钱包非数值损坏检查并非完整数据库校验。

统一验收 `sh tests/v3/check-all.sh` 本轮执行通过：原有 536/536，V3 本地/容量 16/16，真实 PostgreSQL/HTTP 综合集成 1/1（5 个 SQLite 模拟客户端 + Chromium/WebKit，最终 cursor=59、30 条实体、7 客户端一致；另一个隔离空间真实两个 PostgreSQL 连接并行兑换只成功一笔），Rust 32 通过/6 既有 ignored，TS/领域边界/Deno Edge 检查/Web build 均通过。合成测试包括同日打卡/固定重复/计时器重复创建、完成后重复并发及后继插入失败全回滚、终止日期、旧规则版本、计时器接管后旧设备拒绝、余额投影回滚、并发兑换/重复退款、重复完成积分派生、先 pull 后回执、浏览器重载和此前关系/时间/批量故障场景。HTTP 认证仍为合成 token，五个 SQLite 客户端不是五台真实设备。
本机 Node SQLite 单次合成数据：10k/50k/100k 初始化 419.52/1950.35/3953.66 ms；普通单条编辑 1.14/0.35/0.42 ms；100 条分页 1.04/0.92/0.99 ms。不能外推到真机、网络、完整复杂数据负载或性能分位数。
未完成整体 V3 切换：上述功能仍有列明的语义边界；日历/模板/自定义属性、附件、自动化、补偿历史、AI/CLI/MCP、React 接入、删除与排序治理、分页初始化、回执历史保留、真实认证和移动端后台/真机验收仍未完成。未生成正式 Supabase migration（独立 schema 实验，无本机 CLI），未部署、未推送或发布。不宣称全方案完成。

## V3 日历、模板、自定义属性、附件与外部操作入口（后续开发）

基于 e861259 延续同一正式 V3 源码与 fresh schema。新增 calendar_events、templates、field_definitions、field_values、attachment_manifests 五张业务表，仍通过统一 push、workspace lock、CAS、回执与变更帧提交；无真实 Supabase 修改、无 V2 切换。

- 日历：独立事件创建/编辑/归档，date/floating/instant/zoned 四种时间值，必须同类且严格 end>start；全天按排他结束日期表示，zoned 比较明确 UTC 瞬间。未实现外部 ICS/CalDAV 导入、周期事件、日历范围索引与完整 UI。
- 模板：独立版本、创建/编辑/归档、以指定模板版本实例化普通任务；复制标题、备注、优先级、清单、时长与积分，历史任务不受模板编辑影响。尚未复制子任务、检查项、提醒、自定义属性、附件和相对日期。
- 自定义属性：清单范围的稳定 UUID 定义与独立 task+field 唯一记录；支持 text/number/select/multi/date/boolean/url 七种类型，null 表示清空，选择项仅追加或重排，不能删除历史选项或改变字段类型。多选按定义顺序规范化，避免 JS/SQL Unicode 排序差异。任务跨清单移动后历史值保留但不可编辑，禁止猜测同名字段映射；字段归档/任务非 pending 阻止写入。URL 仅存储保守 HTTP(S) 文本，不触发网络请求，暂不覆盖完整 URL 语法。暂未接入字段统计/搜索/筛选与 UI。
- 附件分为同步 manifest、本地二进制缓存和独立 HTTP 二进制传输；元数据存在不代表内容已经上传。文件名禁止路径和控制字符，内容 SHA-256+精确字节数验证，最大 10 MiB。Chromium/WebKit 真实 IndexedDB ArrayBuffer 缓存（WebKit Blob 持久化测试曾失败，已改二进制 ArrayBuffer），每账号/工作空间本地 50 MiB、每任务 20 文件；重载、隔离、归档拒绝、哈希和配额通过。服务器对保留的 manifest 也限制每空间 50 MiB、每任务 20 个；归档不释放服务器容量，待安全清理机制。未实现原生独立文件缓存、断点续传/后台上传、缓存与 manifest 的跨存储事务、备份及物理清理。
- HTTP 文件接口仅允许经核验的 actor/device/generation 操作有效附件；只读成员可以下载但不可上传，撤权、归档、删除任务禁止传输。对象键由服务端 scope/id/hash 派生，不接受外部路径；上传/下载都校验实际内容，provider putIfAbsent 不覆盖已有对象，下载使用 application/octet-stream。外部存储无法与 PostgreSQL 同一事务提交，传输前后再验权限，撤权竞态可能产生不可访问的孤儿对象；不能撤销已下载的数据。真实 HTTP 测试使用内存私有对象 provider，非 Supabase Storage。Edge 源码新增可选 Supabase Storage provider，默认关闭；要求固定私有 bucket todo-v3-attachments 及不超过 10 MiB 的对象大小配置，独立 restrictive policy 阻止 anon/authenticated 直连，部署前审查真实存储策略。实际 bucket、权限、认证、对象存储运行及费用未验证，未创建 bucket。SQL policy 在合成 storage.objects 表（含宽松既有策略）验证，不能等同于真实服务验收。
- 外部 CapturePort 是已绑定账号/工作空间的受信宿主接口，不是公开 REST 或独立认证。限定 task.create/edit/schedule、template.instantiate、calendar.create；宿主每次检查 action/requestId/command，拒绝调用者注入 scope/设备。持久化 capture 请求身份、原操作、序列与状态；同 ID 同内容重试返回原意图，改内容拒绝，区分 queued/awaiting-confirmation/confirmed/conflict，不能把本地入队当服务器成功。普通 UI 操作仍只保留原身份标记。真实 CLI/MCP/REST/AI 认证、授权生命周期及外部工具接线尚未完成。
- 检查并修复：字段选项与附件内容身份不可更改、字段业务键重复、附件路径注入、对象内容篡改、撤权期间传输、宽松既有存储策略绕过、外部请求复用与状态证据缺失。未声称处理所有威胁；依然需要上生产前针对真实 Supabase 的安全审计、配额和日志治理。

统一验收 `sh tests/v3/check-all.sh` 本轮执行通过：原有 536/536；V3 本地/容量 19/19；真实 PostgreSQL/HTTP 综合集成 1/1（5 SQLite 模拟客户端、Chromium/WebKit 两个真实浏览器，最终 cursor=77、36 条实体、7 个客户端一致；独立并行兑换场景保持通过）。Rust 32 通过/6 既有 ignored；TS/领域边界、Deno cached-only Edge 类型检查、Web build 通过。新增集成包括日历合法区间及原始 HTTP/SQL 拒绝、模板版本、Unicode 多选、同 task+field 并发冲突、历史值保留、附件元数据与真实 HTTP 二进制、重复上传、错误哈希/长度、跨账号/空间、只读权限、归档/删除/撤权、传输中撤权、对象内容错误、容量限制、restrictive policy 合成测试、两个浏览器持久化重载与配额。外部 CapturePort 重试/拒绝/状态验证使用合成 SQLite。
本机 Node SQLite 单次合成数据：10k/50k/100k 初始化 412.81/2052.22/4005.03 ms；普通单条编辑 1.34/0.40/0.41 ms；100 条分页 1.11/0.87/1.02 ms；每次普通编辑 6 get、5 put、0 scan、0 remove。非真实设备/IPC/完整业务性能；附件缓存的配额扫描与网络二进制不计入普通编辑指标。

整体仍未完成：补全既有高级业务语义、通用混合事务及补偿/撤销历史、排序重平衡、实体删除与对象清理、分页一致初始化及回执保留、真实 CLI/MCP/REST/AI、自动化、全部 React 页面接入、真实移动端/Windows/iOS、原生 IPC 端到端及生产 Supabase 配置。未生成正式 migration、未部署、未推送或发布；不将局部数据层通过视为全应用切换完成。
