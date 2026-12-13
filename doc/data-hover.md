---
date: 2026-12-10
complete: true
description: 数据悬浮统一设计：单列迷你表卡片，笔记编辑器 @列名 悬浮 + 分栏编辑器列 chip / data= chip 悬浮共用
---

# 数据悬浮卡片

## 需求概述

笔记编辑器（实时预览/源码模式）里，`@列名` 占位符只有分裂编辑器才可预见数据；分栏编辑器的列 chip 走原生 `title` 多行文本、`data=` chip 走 5×6 宽表格预览，两处悬浮视觉不一致且原生 tooltip 不可控。本次新增编辑器内 `@名字` 悬浮，并用一套统一的悬浮卡片重设计全部数据悬浮。

## 设计方案（用户选定）

三个方向（单列迷你表 / 统计概览 / 值流标签）对比后选定**单列迷你表**：

- 头部：`@列名`（等宽、强调色）+ 右侧 `类型 · N 行`（微弱色）。
- 主体：行号 + 值的迷你两列表；数值右对齐 `tabular-nums`，空值 `—` 弱化，超过 6 行以 `…` 行收尾。
- 底部：数值列显示 `范围 min – max`，有坏值时补 `N 个值无法解析`（warning 色），右侧来源（`#^块id` / 文件名，等宽弱化）。
- `data=` chip 悬浮：同一套 chrome，主体为 4 列 × 4 行紧凑网格 + `+N 行 / +N 列`。
- 错误态：中性底 + 红色边框、红色标题；未知列时正文列出可用列 chips（可行动诊断，见 [[render-error-diagnostics]]）。未声明 `data=` 时悬浮同样报错并说明占位符不会替换。

## 实现要点

| 模块 | 内容 |
|------|------|
| `src/ui/data-hover-card.ts` | 卡片 chrome 与四类内容构建器（列 / 来源 / 错误 / 加载）、`attachHoverCard`（260ms 延迟、`pointer-events:none`、点击即收）与 `placeCard`（视口边缘翻转） |
| `src/live-preview/data-hover.ts` | 笔记编辑器扩展：echarts 围栏内 `@名字` 的变量着色（`cm-mf-var`，源码态可见）+ `hoverTooltip`；`createPlaceholderHover` 供分栏编辑器复用（getter 读取实时 `data=`） |
| `src/ui/source-preview.ts` | 改为对 `attachHoverCard` + `fillSourceCard` 的薄封装，旧宽表格样式移除 |
| `src/ui/editor-data-panel.ts` | 列 chip 去掉原生 `title`，改挂同款悬浮卡；头部补充「点击插入」提示 |
| `styles.css` | 新增 `.mf-hover-card*` 样式；`.cm-mf-var` 选择器从 `.mf-chart-editor-modal` 放开到 `.cm-line` |

## 关键决策

1. **不用原生 `title`**：不可样式化、多行拥挤，且与自定义悬浮叠层（此前 data chip 已因同类问题移除 `aria-label`）。
2. **悬浮只读**：卡片 `pointer-events:none`，不承载交互；完整视图仍走数据映射对话框。
3. **数据引用判定与渲染一致**：悬浮解析走共享 `DataResolver`（含缓存与编辑缓冲 overlay），所见表即图表所见。
4. **错误优先**：未知列 / 未声明 `data=` 均在悬浮层直接点名并列出可用列，不与渲染错误面板文案分叉。

## 验收标准

- build + lint 通过。
- 笔记编辑器（实时预览与源码模式）：光标进入 echarts 块后 `@列名` 呈变量着色；悬浮出现单列迷你表卡片；未声明 `data=` 或列名不存在时出现错误卡并列可用列。
- 分栏编辑器：列 chip 悬浮为同款卡片且点击插入不受影响；`data=` chip 悬浮为紧凑网格卡。
- 暗色/浅色主题均可读；卡片不遮挡、不拦截指针。

## 2026-12-10 视觉修订（用户反馈）

1. **分栏编辑器行号背景**：`.cm-gutters` 由透明改为 `var(--background-secondary)`，与代码区（`--background-primary`）形成层次。
2. **悬浮窗白边**：Obsidian 定制版 CodeMirror 会把 `create()` 返回的元素当作 `.cm-tooltip`，注入自带背景/边框（`#f5f5f5` + `#bbb`，基础主题在插件样式之后注入）。且 `hoverTooltip` 还会在外层再包一个 `.cm-tooltip-hover` 容器，同样带主题底色——白边实际来自这层外壳。修复：透明宿主 `.mf-hover-host`（`!important` 重置）+（仅当其包含我方宿主时）`:has(> .mf-hover-host)` 剥掉外层 `.cm-tooltip-hover` 的背景/边框/阴影/内边距，内层 `.mf-hover-card` 由插件独占绘制。
3. **悬浮窗右侧被相邻面板遮挡**：Obsidian 的 CM 定制把 tooltip 默认定位从 `fixed` 改成 `absolute` 并渲染在编辑器内部，卡片靠近右侧会滑到相邻面板（分栏编辑器中为预览面板）的层叠上下文下面。两个 hover 扩展均注入 `tooltips({ position: 'fixed' })`（fork 自带 transform 祖先检测并回退 absolute）。注意：该配置作用于所在编辑器内的全部 CM tooltip。
4. **数据列头部**：去掉「点击插入到光标处」提示，`editor.dataHint` 键随之删除；点击插入行为不变。
