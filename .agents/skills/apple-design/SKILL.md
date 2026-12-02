---
name: apple-design
description: 使用 Apple HIG 与 apple-design-skill 的审查流程，分析、改进 TODO 的布局、交互、导航、控件、动效、无障碍和视觉一致性。
---

# TODO · Apple Design 审查

上游 [dickwu/apple-design-skill](https://github.com/dickwu/apple-design-skill)，固定版本 ab027f02f51572fcf494cbc182dd26b888a1d2bd。
先读 [上游 Skill](UPSTREAM-SKILL.md)、[来源与许可](SOURCE.md) 及 TODO 的 DESIGN.md、todo-ui-integration。上游文档是设计参考，不得覆盖用户授权、项目数据安全、业务约束及现有组件契约。

## 使用流程

1. 确定页面任务、运行平台、输入方式与当前真实代码/截图；桌面是 Tauri/Web，移动是 Android/PWA，不照搬 iOS 平台规范。
2. 按上游路由读 8–12 篇相关参考：基础 accessibility、layout、typography、color，按平台读 designing-for-macos 或 designing-for-ios，跨平台读 references/cross-platform.md，再选对应控件、反馈、动效资料。HIG 正文不随本项目分发：通过 SOURCE.md 指向官方页面，或在隔离的上游固定版本检出中读取。
3. 先评估可访问性、布局和功能语义，后评估平台惯例、视觉层次、组件与动效。注明事实、推断、未验证项及对应 HIG 页面/章节。
4. 优先解决真实交互问题：明确操作状态和后果、减少打断、正确焦点与取消行为、触摸目标、窄屏文本、主题对比。复用 Radix、Lucide、现有 Token；不为苹果外观引入全套新组件，不全局套用玻璃效果。
5. 选择小范围可逆改动，使用合成数据和隔离构建检查实际操作、键盘、窄屏及必要截图。不得以视觉改造改写任务、同步或提醒语义。记录证据与仍待验收的限制。

当前审查记录见 docs/apple-design-review-20261202.md。后续新增界面或调整主要交互时按需使用本 Skill。
