# 02 · 菜单与选择器锚点连续展开

基线：04fac39，feat/core-productivity。仅实施已确认的第 02 项，不实施第 03 项。参考项目 Apple Design Skill 与既定连续性动画规范。

## 实现与取舍

- 公共浮层以真实触发器、上下左右定位或右键坐标为来源，初始矩形限制在目标浮层范围内。独立非交互背景层执行 transform，实际 Radix 内容保持最终布局与点击热区；复制实际背景、边框、圆角和阴影，不替换业务 DOM。
- 桌面展开 260ms，移动 390ms，键盘 160ms；支持反向收起的同一非模态触发器使用 233/350ms，减弱动效使用 150ms 淡入淡出或即时关闭。条目间隔 25ms，限制可见条目数量，键盘焦点不等待动画；高亮桌面 150ms、移动 180ms、键盘 100ms。
- 高亮根据真实高亮项位置连续移动，保留已选与禁用样式；过滤、滚动、拓扑变化和尺寸变化时安全落位。输入操作可立即结束展开动画，不锁定热区。
- Select、模态 Dropdown、Context 等保持即时关闭及 Radix 自身焦点/滚动锁清理；同一非模态触发器的指针切换支持反向收起与中途重新展开，关闭期间浮层不参与交互。Escape、外部点击、提交等优先即时关闭。属性及侧向日期浮层不保留退出面板，以保护草稿、悬停及嵌套生命周期。无 WAAPI 时直接落位。
- 基线复现两个既有焦点问题：设置内 Select 按 Escape 同时关闭父弹窗；关闭 Select 后迟到的焦点恢复抢占新输入框，导致预计时长取消前已提交。Select 与其他 Radix 原语依赖不同版本的焦点/关闭基础模块。Vite 对 dismissable-layer、focus-scope、focus-guards 去重，复用已安装的根版本，不变更依赖清单或锁文件；SmartSelect 保留 Escape 的原生焦点恢复，对非 Escape 且已进入其他编辑控件的情况阻止迟到抢焦点。未替换 Radix 的键盘、碰撞定位或关闭机制。
- 原有控件测试中存在旧的添加任务自动打开详情假设，仅在需要时明确打开刚创建任务，保留原断言。
- 不改任务业务模型、布局、依赖版本、路由及正式数据；不实施列表增删重排（03）、全局弹窗抽屉（06）等后续内容。

## 验收

- 普通隔离生产构建成功，主包 558.64kB，现有超过 500kB 的构建警告仍在。
- 全量单元 420/420，包括新增运动计算单元 2 项。
- 最终一次定向浏览器回归 48/48：浮层专项 6、公共设计系统 2、选中动效 6、详情分区 14、控件语言 2、控件 3、桌面列表交互 15。真实菜单子菜单、键盘方向键/Enter/Escape、提醒逐层取消、长列表搜索、触屏选择、日期草稿、侧向面板、既有拖拽和第 01 项均覆盖。
- 两项焦点边界连续三轮复验 6/6。浮层专项测量实际首末帧、目标锚点、点击矩形保持不变、反向关闭和重新打开的当前形状交接（3px 容差）、减弱效果、WAAPI 缺失降级。
- 对照原始基线构建，1440 浅/深、390 浅、320 深下的颜色/日期/提醒面板共 12 组：11 组完全像素一致，390 浅色颜色面板 300×238 中 8 像素不同，尺寸一致。最终构建颜色面板复测 4 组中 3 组一致，另一组仍相差 8 像素；不宣称所有场景逐像素相同。
- 实际桌面与手机动画中间帧截图已检查。运行时截图和日志保存在隔离开发环境：test-results/popover-motion-desktop-mid.png、test-results/popover-motion-mobile-mid.png；/tmp/todo-popover-motion-unit-final.log、/tmp/todo-popover-motion-build-final.log、/tmp/todo-popover-motion-gates.log、/tmp/todo-popover-motion-focus-repeat.log、/tmp/todo-popover-static.log、/tmp/todo-popover-static-repeat.log。原始基线对照 /tmp/todo-popover-base-path、/tmp/todo-popover-base-escape.log、/tmp/todo-popover-baseline-regression.log。
- 尚未验收真实原生 WebView、系统屏幕阅读器、全浏览器矩阵、全量 E2E、全部实验组合及长期性能；尤其需后续验证 Vite 去重在各原生平台的兼容性。未实施第 03 项。
