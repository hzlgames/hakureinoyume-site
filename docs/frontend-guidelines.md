# 前端规范

这份规范按当前项目的实际代码整理，目标是让后续页面保持轻量、统一、可维护。

## 项目边界

- 采用 Next.js App Router，页面入口放在 `src/app/**/page.tsx`。
- 视觉系统以全局 CSS 变量为主，不额外引入 UI 框架。
- 可复用组件放在 `src/app/_components`，只承载稳定的结构和语义，不包太多业务内容。
- 页面级内容可以保留在页面组件里；当同一结构出现 3 次以上，再抽成组件。

## 主题与设计变量

- 颜色优先使用 CSS 变量，不在 JSX 中散落硬编码色值。
- 首页现有变量以 `--bg-color`、`--text-primary`、`--accent`、`--glass-*` 为主。
- 首页、后台、认证页和工具共用 `globals.css` 的主题变量。自定义首页背景只设置 `--home-image`。
- 新增主题色时必须同时提供背景、正文、弱文本、边框、强调色、玻璃面板、进度条状态。

## 布局规范

- 页面外壳只负责空间关系：顶部固定导航、主内容最大宽度、响应式断点。
- 卡片内容不要直接承担栅格职责；栅格由父级 `.home-dashboard` 或页面壳处理。
- 移动端优先保证单列可读，避免使用依赖绝对定位才能成立的内容关系。
- 不在页面中继续增加新的大尺寸浮层容器，现有视觉核心是背景图加玻璃面板。

## 组件复用

当前已沉淀的轻量组件：

- `GlassPanel`：复用 `.glass-panel` 的玻璃面板。
- `DashboardCard`：复用 `.glass-panel.p-24` 的仪表盘卡片。
- `CardHeader` 使用语义标题，右侧可放简短状态或操作。图标按需添加。
- `ProgressBar`：统一项目进度条，内部自动限制 0-100。

- `SiteHeader` 提供全站搜索、导航和账号操作。工具名称、链接、图标和搜索提示统一在 `tools/catalog.ts` 中维护。
- `ToolHeading` 和 `ToolGroup` 负责标题、返回路径和工具分组。ZJU 详情页使用 `ZjuToolShell`，复用 `CoursePicker`、`JobLog` 和 `ZjuDownloads`。
- `AuthShell` 与 `PasswordInput` 统一账号表单和密码可见性控制。

## React/Next 规范

- 优先 Server Component；只有需要状态、事件、浏览器 API 的文件才使用 `"use client"`。
- Client Component 中的 `useEffect` 只处理浏览器副作用，例如主题写入、接口轮询、canvas 绘制。
- 避免在 JSX 中重复写大块结构；稳定模式抽到 `_components`，具体数据留在页面附近。
- 避免无用 import，尤其是图标库 import，保持 bundle 输入干净。
- 内联 `style` 只用于动态值，例如进度百分比、CSS 变量注入；静态视觉放到 CSS。

## CSS 规范

- 全局 CSS 中按顺序放：tokens/reset/base/utilities/layout/components/page-specific/responsive。
- 新 class 名尽量按组件语义命名，不按颜色或临时位置命名。
- 过渡效果只写必要属性，避免长期使用 `transition: all` 扩大副作用。
- 统一使用现有圆角、阴影、玻璃边框，不给每个新卡片发明一套视觉参数。
- 对重复尺寸优先沉淀变量或复用 class，例如卡片 padding、图标尺寸、列表间距。

## 交互与检查

- 先展示用户需要选择的对象，再展示主操作和结果。把低频选项、凭据配置和长日志收进可展开区域。
- 按钮直接写明动作。图标按钮提供可访问名称，装饰图标避免重复表达同一信息。无可用操作的内容不做成按钮。
- 明确区分加载中、尚未查询、空结果和请求失败。切换课程或账号时清理旧结果，危险操作确认目标和后果。
- 检查鼠标、键盘和触屏路径。检查手机窄屏、桌面宽屏、明暗主题、长名称、对话框、焦点返回和空列表。浏览器回归入口见[开发与部署](operations/development-and-deployment.md#站点导航回归)。
