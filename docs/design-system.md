# TODO 设计系统：可执行契约入口

组件、令牌与交互的现状以实现、运行中的组件展厅和测试为准。

| 契约 | 权威实现 / 检查 |
|---|---|
| 主题、尺寸与动效 | `src/design-system/tokens.css`、`motion.js`、`tests/design-ownership.test.js` |
| 公共控件与浮层 | `src/design-system/Controls.jsx`、`controls.css`、`src/ui.jsx` |
| 表单反馈及可访问关系 | `src/design-system/FieldFeedback.jsx`、`e2e/ui-design-system.spec.js` |
| 视图偏好与隔离 | `src/core/view-preferences.js`、`tests/view-preferences.test.js` |
| 展厅 | `src/design-system/ComponentGallery.jsx` |

应用页面应优先复用现有控件，按实际用途选择即时提交或表单草稿。视觉和操作体验须以真实视口验收，不能从代码结构推断通过。组件展厅演示不能变更用户工作空间。

旧版本的几何数值、迁移细节和验收记录保存在 `bf7e314:docs/design-system.md`，不作为当前规则。
