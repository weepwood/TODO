# 连续性动画专项 01：分段与导航

基线 eeac8b6a0e787cf45016fcf1b5bed1aae68611d9，独立 feat/core-productivity。用户确认仅01，保持静止UI、业务、路由与依赖。

- 复用公共 Segmented、桌面主导航、清单侧栏及移动底栏。一个非交互运动层，移动底栏复用原指示器，其余在运动时接管原背景/阴影和既有强调标记，结束回原静止样式；实际按钮语义、DOM和热区不移动。多选不接入，禁用不触发，原系统工具按钮不参与接管。仅变换动画期间的渲染层级，绝对层初始化尺寸不引起文档流重排。
- WAAPI transform 33个路径采样；共享参数位于 motion.js，不重复添加CSS时长变量。桌面280ms、移动420ms、键盘180ms，前后缘差15%时长，横向高度/纵向宽度压缩至85%（键盘90%），cubic-bezier(.32,.72,0,1)计算。实际动画中断取现帧矩形；取消旧动画，接管当前形状。没有真实物理速度继承（10范围）。减弱动效150ms仅透明度；API缺失/失败、跨行、源或目标不可见、拓扑变动、窗口缩放、滚动等直接恢复静止样式。保留原ARIA与焦点。
- 参考项目Apple Design Skill固定版本 Motion、Accessibility、Layout、Typography、Color、Segmented controls、Tab bars、Sidebars、macOS/iOS和跨平台指导；不引入新组件依赖。
- 算法单元3/3；专项6个用例重复3轮18/18；最终相关浏览器31/31，覆盖矩形首末帧、伸展压缩、反向接管、实际热区、键盘、动态固定与禁用、减弱动效、WAAPI缺失、触屏模拟、320/390/1440及其他原工作台回归。首轮逐帧测试曾发现约2px差异，修复按压态测量并等待WAAPI暂停就绪后保持原断言。真实中间帧及静止截图检查。与git archive的基线普通构建对照，1440浅/深、1024浅、390浅、320深的13组控件截图最终全部像素一致；其后只收窄主导航选择器排除系统工具并完成最终回归。证据 /tmp/todo-selection-static-final.log、/tmp/todo-selection-motion-repeat.log、/tmp/todo-selection-motion-final-regression.log、test-results/selection-motion-*.png；基线静态对照路径见 /tmp/todo-selection-baseline-path。
- 普通构建通过（原有主包超500kB警告保留）。最终全量单元416/417；基线独立副本413/414，同一失败 tests/task-actions.test.js:14「跨清单移动校验目标分组并保留其他字段」。moveTaskToList 跨清单写入 customStage:undefined，而原严格比较期待属性不存在。未改业务/测试，未弱化门禁。全量浏览器、系统屏幕阅读器、真实Tauri/Android WebView、全部主题及长期性能未验收；不宣称所有静止场景或绝对无像素误差。跨行、隐藏及窗口变化使用安全降级；工作台内容共享与拖拽手势属后续范围。
- 严格遵守用户“原有测试全部通过”及“验收后提交”，本轮代码和记录仅保留本机，未提交/推送，未实施02。需用户授权独立修复既有业务问题或明确豁免该已知基线失败后再提交；不操作正式数据。

## 基线修复与最终收口

用户单独授权修复跨清单移动失败并完成01提交推送。moveTaskToList 仅在跨清单时删除 customStage 自有属性；同清单换分组保留绑定，基础stage及其他字段不变，不修改源对象，返回原清单不复活旧绑定，非法分组/完成/删除仍拒绝。原 task-actions 断言未动；task-status 增加自有属性断言及边界回归。独立 eeac8b6 加两文件修复单元415/415，整合418/418，定向19/19；普通隔离构建通过，主包554.84kB仍有历史体积警告。
扩大普通浏览器回归34项，33通过，唯一旧 v113 快速录入描述断言失败，在原 eeac8b6 构建复现。按已批准产品收敛02契约更新该测试为精确可访问描述，保留原解析标题与时间断言并增加语法帮助和两个创建按钮检查；未改产品。v113与录入收敛5/5最终复验，累计37项不同浏览器用例通过，非一次完整套件。01原31项、真实跨清单移动、普通构建实验入口隐藏均通过。证据 /tmp/todo-selection-fix-only.log、/tmp/todo-selection-baseline-fix-all.log、/tmp/todo-selection-fixed-e2e.log、/tmp/todo-selection-v113-baseline.log、/tmp/todo-selection-v113-final.log。静态像素对照继承未修改的01动画验收，不声称本轮重新截图全量。仍未进行全浏览器套件、原生WebView、完整辅助技术或全部隔离实验组合；不实施02，不合并、不发布、不操作正式数据。
