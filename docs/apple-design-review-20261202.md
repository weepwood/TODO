# Apple Design · TODO 首批交互审查

基线 d9e0935，Skill 上游 ab027f02f51572fcf494cbc182dd26b888a1d2bd。平台：Tauri/Web 桌面及 Android/PWA；目标是高频任务管理，不移植 Apple 专属系统行为。检查真实源码、上一批日历截图、隔离浏览器行为。上游许可及引用边界见 .agents/skills/apple-design/SOURCE.md。

## 已处理

| 发现 | 参考（HIG 页面 › 章节） | 实施 |
| --- | --- | --- |
| 功能组合按钮没有当前选择反馈，独立开关后无法区分预设与自定义 | [Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles) › Best practices；[Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) › Best practices | 由实际可见模块推导预设，文字、勾选标识及 aria-pressed；显示启用数量，后台设置不参与匹配 |
| 开关只有小控件可点击，说明和控制语义未关联 | [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) › Mobility；[Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles) › Best practices | label 关联原有 Switch、aria-describedby，扩大可点击标签与触摸行 |
| 周期编辑在临时浮层内显式保存，点击外部可能丢弃草稿；无效输入在 DateControl 内未传递到保存校验 | [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers) › Best practices、Platform considerations；[Modality](https://developer.apple.com/design/human-interface-guidelines/modality) › Best practices | 复用 Radix Modal，桌面短对话框、窄屏 sheet，明确取消/保存，外部指针不关闭，关闭后恢复触发器焦点；DateControl 可选 draftMode 将无效草稿传给编辑器，阻止错误保存 |

同时查阅 layout、typography、color、designing-for-macos、designing-for-ios、settings、motion 及 cross-platform。使用语义 Token、现有 Lucide/Radix；不引入额外设计依赖、玻璃材质或全局重绘。不改业务数据格式、同步及原有 QA 围栏（仅增加本机4341预览来源）。

## 后续优先级（候选，尚未全部验证或实施）

1. 高频任务详情：渐进呈现低频参数、窄屏属性可读性、保持键盘路径；区分立即生效和显式提交的编辑器。
2. 全局导航与搜索：当前页、返回及焦点恢复，避免布局变化破坏操作位置。
3. 看板、四象限和甘特时间线：拖拽替代操作、精确状态反馈、可控滚动。
4. 日期与提醒：重复、截止、相对提醒的规则表达及无效输入反馈。
5. 动效及材质：优先共享交互状态、短时可中断反馈与 reduced-motion；仅在明确导航层需要时探索半透明材质。完整真机、屏幕阅读器、缩放、主题对比和跨平台验收后移。

不声称 Apple 官方认证，不将参考文档当作应用安装/运行依赖。

## 定向验证
6 项单元测试通过；累计 5 项隔离浏览器冒烟通过。截图发现底部面板在390px下仍使用居中定位，已修正为安全区域内完整底部布局、日期字段纵排，补充视口矩形断言，2 项周期用例重新通过；再次人工检查截图。普通构建成功，周期入口关闭用例通过，实验移动用例按条件跳过。全量、真机、深色与系统辅助技术验收未执行，入口分包警告仍在。

## 自定义属性增量审查
参考 Entering data / Text fields / Pickers / Toggles 的 Best practices，Layout › Visual hierarchy、Accessibility › Mobility，以及 typography、color、designing-for-macos、designing-for-ios 和 cross-platform。配置使用明确名称、类型和选项，属性值按类型采用文本框、数字、选择器、日期、复选框，避免要求用户记忆选项；高频基础属性保留在上方，低频自定义属性折叠并显示填写数量。编辑显式提交/取消、取消后恢复焦点，归档不清除数据。实际桌面截图和390px底部面板截图已检查，视口边界断言通过。未执行完整辅助技术、文字缩放、深色及真机验收。

## 高级任务视图增量审查
参照 Layout 的渐进呈现、Searching 的统一发现入口、Entering data 与 Pickers 的类型匹配、Feedback 的就近状态反馈；同时考虑 Accessibility、Typography、Color 及 macOS/iOS 平台差异。复用原有 SmartSelect、Modal、CheckInput 和 DateControl，筛选条件显式提交、可取消、重置、一键清除；已应用摘要展示实际匹配数、排序及字段数，归档字段被忽略时提示。已检查桌面结果和390px底部面板截图及视口边界。未验证全部主题、系统辅助技术、文字缩放及原生设备。

## 多任务合并增量审查
复用显式提交 Modal 和类型匹配控件；明确主任务、来源回收站、内容数量及拒绝原因，取消不写数据，保留撤销。修复通用实体对话框重复渲染及焦点回退；定向浏览器检查通过。未验证移动真机或完整辅助技术。

## 看板增量交互
分组使用现有选择器，字段开关按需展开；保留拖拽的下拉替代操作与持久化反馈。定向浏览器覆盖选择器跨列、字段与刷新，未执行全尺寸视觉及辅助技术验收。

## 看板标签、属性及WIP增量交互
采用原有选择器和数量控件，只有属性分组才显示清单和属性选择器，只有状态分组才显示WIP配置。通过明确的只读分组说明及文字超额反馈表达操作后果，避免依赖颜色或多值任务跨列拖拽猜测。现有卡片进入任务详情编辑。定向浏览器验证已通过，未做完整主题、辅助技术和窄屏截图审查。

## 命名看板预设与卡片属性
参考 Layout、Settings、Pickers、Feedback、Modality、Accessibility、Typography、Color 以及桌面/移动平台差异。预设作为按需打开的短对话框；当前匹配采用勾选与按钮文字提示，重命名和删除明确作用对象，删除确认不涉及任务。卡片属性按清单选择，已选项可单独移除；不可用配置保留，界面提示。桌面截图及焦点恢复已核对，完整移动端、辅助技术和跨主题验收未执行。

## 风险排序及专业四象限增量审查
参考 Layout、Settings、Pickers、Feedback、Modality、Accessibility、Typography、Color、macOS/iOS平台差异。规则由短对话框集中配置，界面就近显示生效依据和只读原因；失效配置有提示，取消不写入。排序明确估计含义，遵循进度功能开关；桌面截图核对。嵌套选择器Escape优先级、移动端完整视觉、系统辅助技术和主题验收后移。

## 项目时间线基础交互
遵循 Layout、Accessibility、Typography、Color、Pickers、Feedback、Modality 及桌面/移动平台差异，固定行名与日期表头、语义化日期输入和明确范围摘要，周期/计划标记及进度数值并行，未安排任务渐进呈现；任务条与名称复用详情入口。390px内部滚动、固定列和页面宽度断言通过；实际截图发现日期末尾截断，增宽后复核。未执行全部主题、系统辅助技术及原生设备验收。

## 时间线尺度与缩放
结合 Scroll views、Sliders、Layout、Accessibility、Typography、Color、Feedback、Pickers 及跨平台指导，采用有界缩放、原生滚动与键盘输入、倍率反馈及日期定位锚点；沿用现有分段控件和主题Token。周/月刻度压缩但保留真实日期几何；检查桌面月视图及390px周视图截图，修复截断标签和窄条文字。未验证双指缩放、完整系统辅助技术、原生及所有主题。

## 时间线直接编辑
参考 Drag and drop › Best practices / Providing feedback、Gestures、Feedback、Modality、Accessibility、Layout、Typography、Color、macOS/iOS 与跨平台指导。独立编辑模式提供可见手柄与实时草稿反馈，保留原条并显示预览，取消不写入；复用日期面板作为键盘及移动替代路径，保存、取消、失效反馈和焦点恢复。桌面和390px移动截图核查，修正撤销后残留提示。未验证原生触摸拖拽、完整辅助技术和所有主题。

## 时间线依赖关系
参考 Charts、Layout、Accessibility、Typography、Color、Scroll views、Feedback、macOS/iOS与跨平台原则；连接线按需显示，不依赖颜色区分日期冲突（虚线及文字），以直接关联聚焦减少干扰，窄屏保留文字详情及打开任务的替代路径。实际桌面、390px截图检查及刷新恢复回归完成。完整辅助技术、密集连线可读性、全部主题和原生设备未验收。

## 时间线阶段与里程碑
参考 Charts、Layout、Accessibility、Typography、Color、Feedback、Modality、Pickers、macOS/iOS及跨平台指导。阶段归纳既有分组，完成率与已记录进度覆盖分别注明；低频概览折叠，里程碑通过独立形状及文字传达日期和状态，日期编辑复用现有面板、取消及焦点恢复。核对桌面与390px截图后补齐节点日期网格和窄屏双按钮布局。未全面验证组合密集布局、所有主题、系统辅助技术及原生。

## 关键路径 CPM
参考 Charts、Charting data、Layout、Accessibility、Typography、Color、Feedback、macOS/iOS及跨平台指导。模型假设与数据不足反馈靠近结果；摘要在图前，明细在图后折叠，关键任务同时采用文字/边框、关键边线宽，保持原计划几何。桌面图表及390px问题列表截图检查，修复摘要与明细组件同key造成的编辑残留，回归通过。完整辅助技术、密集图布局、大数据性能及原生未验收。

## 时间线延期风险
参考 Charts、Charting data、Layout、Accessibility、Typography、Color、Feedback、macOS/iOS及跨平台指导。摘要保留缺少日期与未触发风险的差别，风险原因渐进呈现、可筛选及打开任务；颜色搭配明确文字，窄屏指标2列。实际桌面甘特图及390px风险列表截图核对。未全面验证组合密集布局、所有主题、系统辅助技术和原生设备。

## 时间线预设、进度与显示配置
参考 Settings、Modality、Charts、Charting data、Accessibility、Layout、Typography、Color、Feedback、macOS/iOS与跨平台原则。高频操作保留、低频开关渐进展开，预设显式管理与确认覆盖/删除，匹配由实际状态而非选择记忆推导；项目统计区分完成率/覆盖范围内加权进度，窄屏两列。桌面与390px截图核对，折叠时删除节点的焦点回退已复验。完整辅助技术、所有主题及原生未验收。

## 日历多图层
参考 Settings、Charts、Charting data、Accessibility、Layout、Typography、Color、Feedback 及 macOS/iOS 跨平台指导。保留高频日期/内容筛选，低频图层开关折叠；记录以文字前缀区分而非仅用颜色，默认行为不变，历史标记明确只读。检查桌面和390px截图，调整专注时长优先顺序。未全面验收系统辅助技术、全部主题与原生设备。

## 日历显示配置
参考 Settings、Layout、Typography、Color、Accessibility、Charts、Charting data、Feedback、macOS/iOS及跨平台指导。使用既有Modal、Segmented、SmartSelect和原生颜色输入，低频配置独立收纳；草稿预览、显式保存及取消、原配置恢复。保留任务清单语义配色，图例区分清单色与固定色，不以颜色作为唯一识别依据。浅色桌面/390px深色移动及更多门户截图复核，统一门户配色与密度。未全面验收系统辅助技术、全部颜色对比率、其他主题及原生。

## 产品收敛01：功能分级与导航
参考 Sidebars、Tab bars、Menus、Layout、Accessibility、Typography、Color、macOS/iOS及跨平台指导。独立桌面与移动导航固定，默认高频入口、保留更多及命令检索，旧配置保持稳定。复用Radix菜单/底部面板，未固定当前页选中反馈、菜单当前页标识、Esc焦点恢复、移动完整名称与短标签、容量反馈；实际1440px/390px/320px截图核对，缩短设置说明。所有主题、系统辅助技术与原生未完整验收。

## 产品收敛02：快速录入与今日任务
参考 Text fields、Buttons、Feedback、Modality、Layout、Accessibility、Typography、Color 与跨平台指导。保留输入上下文、连续录入和显式详情操作；解析预览按需出现，任务建议及批量入口渐进收纳，今日实际任务列表优先。1440px与390px截图复核后修复摘要断行，定向复验通过。系统输入法真实设备、所有主题及辅助技术未全面验收。

## 产品收敛03：任务详情轻量化
参考 Disclosure controls、Layout、Accessibility、Typography、Color、Feedback、Text fields、macOS/iOS与跨平台指导。按实际内容渐进展示高级属性、低频空分区与历史，折叠状态保留文字摘要、既有编辑及用户偏好；不重建基础控件。1440px与390px截图核对后压缩单列组织属性标签和值的排列，保留触摸尺寸。真实本机附件增删、草稿和计时折叠、排序、提醒取消回归通过；完整辅助技术与原生未验收。

## 产品收敛04：任务视图整合
参考 Segmented controls、Menus、Drag and drop、Layout、Accessibility、Typography、Color 与 macOS/iOS 指导。复用现有分段控件、看板组件及选择器，保留清单上下文与选中详情、清晰视图状态、窄屏触摸尺寸。全局看板仍独立，清单内不出现跨清单分组；仅状态分组展示完成记录开关。检查实际1440px/390px截图及拖拽和跨范围拒绝，未进行原生与完整辅助技术验收。

## 产品收敛05：日历与每日规划
参考 Segmented controls、Menus、Drag and drop、Layout、Accessibility、Typography、Color 与 macOS/iOS 指导。统一工作区入口和日期上下文，复用已有日期控件、时间轴、安排事务，低频规划设置和只读比较渐进展示。不同时间概念使用明确文字，不以虚构连续时间块表示历史专注。检查1440px浅色与390px深色截图、实际安排/撤销及日历视图恢复；完整辅助技术、原生及实验组合仍未验收。

## 产品收敛06：专注与习惯
参考 Buttons、Disclosure controls、Segmented controls、Feedback、Layout、Accessibility、Typography、Color 与 macOS/iOS 指导。常用时长按钮组保留明确选择状态，修复原Field标签对首个按钮可访问名称的污染；自定义及队列按需呈现，活动计时不受折叠影响。今日打卡使用主操作并保留取消、月度记录及原有专业配置；检查1440px浅色和390px深色实图，普通及隔离浏览器定向回归通过。完整辅助技术与原生未验收。
