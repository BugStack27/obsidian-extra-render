---
date: 2026-12-09
description: 为 echarts/svg 代码块增加弹窗分屏编辑器：左侧带语法高亮的代码、右侧实时图表，边改边看且不丢光标
complete: true
---

# 图表分屏编辑器 - 任务规划

## 需求概述

当前实时预览采用"光标在块内看源码、移出看图表"的互斥替换（`live-preview/extension.ts` + `widget.ts`），且 `echarts`/`svg` 属于自定义语言，块内源码没有语法高亮。用户调一个图表效果需要在"源码态"和"渲染态"之间反复切换，每次回到源码都要重新定位改动点，迭代成本很高。

本需求提供一个**独立的分屏编辑弹窗**：左侧是可编辑、带语法高亮的源码（CM6），右侧是随输入实时更新的图表/SVG。弹窗内光标、滚动位置天然保留，关闭后回到原正文位置，正文本身的 Live Preview 行为不变（仍为既有互斥替换），仅在块上提供显式入口。

非目标：不内联编辑阅读视图；阅读视图只通过渲染块上的铅笔按钮打开同一分屏弹窗（写回直接走文件）。不引入在线服务；不新增第三方 CDN；弹窗不编辑围栏行参数（`width=`/`height=`）。

## 需求澄清记录

| 问题 | 结论 |
|------|------|
| 交互形态 | 弹窗分屏编辑器（不用就地双显、不用侧边浮动） |
| 语法高亮 | `echarts` 按 JSON5 着色，`svg` 按 XML 着色，两者都做 |
| 预览显示时机 | 无偏好；采用"按需打开弹窗"，正文内不额外常驻预览 |
| 弹窗内编辑如何落盘 | 输入防抖写回正文（保留可撤销性），关闭时强制 flush，不做"应用/取消"两段式 |
| 是否编辑围栏参数 | 否，仅编辑块正文；尺寸仍走拖拽写回 |

## Requirements

### 1. 围栏定位逻辑抽取

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/live-preview/fence-locate.ts`：把 `widget.ts` 中的 `findBlockLine` / 围栏内容解析抽成共享工具，提供 `findBlockLine(view, language, source, approxPos)`、`readFenceSource(view, firstLineNumber, lastLineNumber)`、`findFenceAt(view, pos)`（按 `syntaxTree` 取光标所在 FencedCode 的首末行与 info）。`widget.ts` 改为调用共享实现，**行为与现状一致** |
| **涉及文件** | src/live-preview/fence-locate.ts（新增）、src/live-preview/widget.ts、src/live-preview/extension.ts |
| **验收标准** | `npm run build`、`npm run lint` 通过；拖拽改尺寸仍写回正确块（同内容多块取最近）；实时预览互斥替换行为无回归 |
| **依赖** | 无 |

### 2. 分屏编辑器的语法高亮

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/ui/editor-languages.ts`：`echarts` 用 `StreamLanguage` 自定义 JSON5 分词（注释、单/双引号字符串、无引号键、数字、`true/false/null`、标点）；`svg` 用 `@codemirror/legacy-modes` 的 xml 模式；导出 `languageFor(type)` 与基于 Obsidian CSS 变量（`--text-accent`/`--text-string` 类）的 `HighlightStyle` + 基础 `EditorView.theme`，确保明暗主题下可读。`package.json` 增加 `@codemirror/legacy-modes`（打包进 `main.js`） |
| **涉及文件** | src/ui/editor-languages.ts（新增）、package.json |
| **验收标准** | 构建与 lint 通过；无新增运行时外链；`echarts` 块内注释/键/字符串/数字颜色区分，`svg` 块内标签名/属性名/属性值区分；明暗主题均不出现低对比 |
| **依赖** | 无 |

### 3. 分屏编辑弹窗骨架

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/ui/chart-editor-modal.ts`：继承 `Modal`，左右 CSS Grid 布局（左侧 CM6 `EditorView`，右侧预览容器）；打开时按语言构建编辑器与 `createBlock` 预览（`track` 复用插件 `trackBlock`，`css-change` 可自动 `refreshTheme`）；正文输入防抖 200ms 触发 `block` 重建/更新；解析错误在右侧显示错误态（沿用 `FenceBlock` 错误展示），不阻断继续编辑；`onClose` 中释放编辑器与图表；`styles.css` 增加弹窗与分栏样式（窄屏降级为上下布局） |
| **涉及文件** | src/ui/chart-editor-modal.ts（新增）、styles.css |
| **验收标准** | 构建与 lint 通过；弹窗可打开/关闭且无 DOM 或 ECharts 实例泄漏；输入后右侧图表在 200ms 级别更新；坏 JSON5 显示错误且不影响再次修正 |
| **依赖** | 2 |

### 4. 弹窗与正文的双向同步

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/ui/editor-bridge.ts`：持有目标 `EditorView`、围栏正文的起始行与原始源码；正文变更后防抖 400ms，用 `findBlockLine` 定位当前块并 `dispatch` 替换块正文（保留围栏行与其他 token），替换后记录新的 `approxPos` 以便连续编辑；关闭时立即 flush 一次并把焦点/光标还原到主编辑器块内；块在编辑期间被外部移除时提示"块已移动，改动未保存"并停止后续写回 |
| **涉及文件** | src/ui/editor-bridge.ts（新增）、src/ui/chart-editor-modal.ts |
| **验收标准** | 构建与 lint 通过；连续输入 10 次仅产生有限撤销步（按防抖批次）；关闭后正文内容与弹窗一致、光标回到块内；外部删除块时不再写入不相关位置 |
| **依赖** | 1、3 |

### 5. 入口接入

| 属性 | 值 |
|------|-----|
| **目标** | `widget.ts` 生成的渲染块增加悬停显示的"编辑"按钮与双击打开：通过 `WidgetContext` 新增 `openEditor(language, source, approxPos, view)` 回调（由 `extension.ts` 注入）；新增 `src/ui/open-editor.ts` 汇总"按视图+位置打开弹窗"逻辑；`main.ts` 注册命令 `edit-current-chart`（光标所在 `echarts`/`svg` 围栏块打开弹窗，源码模式与实时预览均可用）；`svg` 非 SVG 内容不提供入口 |
| **涉及文件** | src/live-preview/widget.ts、src/live-preview/extension.ts、src/ui/open-editor.ts（新增）、src/main.ts、styles.css |
| **验收标准** | 构建与 lint 通过；实时预览中悬停出现编辑按钮、双击可打开；命令面板执行后打开光标所在块对应的弹窗；无图表块时命令给出 Notice 提示；阅读视图渲染不受影响 |
| **依赖** | 3、4 |

### 6. 文档与版本收口

| 属性 | 值 |
|------|-----|
| **目标** | README 增加"分屏编辑"使用说明（入口、快捷键、写回策略、错误处理与限制）；`manifest.json`/`package.json`/`versions.json` 升至 1.2.0（`versions.json` 追加 `"1.2.0": "1.1.0"`）；本文档置 `complete: true` 并在 `Complements` 记录结果 |
| **涉及文件** | README.md、manifest.json、package.json、versions.json、doc/chart-split-editor.md |
| **验收标准** | `npm run build`、`npm run lint` 通过；版本三处一致；README 描述与实现一致；用户重载插件后手动验证清单执行完毕 |
| **依赖** | 5 |

## Complements

### 1. 围栏定位逻辑抽取
- **状态**：✅ 已完成
- **变更文件**：`src/live-preview/fence-locate.ts`（新增：readFenceSource/findFenceAt/findBlockLine，后两者容忍前导空白的围栏）、`src/live-preview/widget.ts`（改为共享 findBlockLine）、`src/live-preview/extension.ts`（改用共享 readFenceSource）
- **审查结果**：通过（复审：抽取前后函数体字节级一致；node 复现 9/9 通过；build/lint 退出码 0）
- **完成时间**：2026-12-09 15:43

### 2. 分屏编辑器的语法高亮
- **状态**：✅ 已完成
- **变更文件**：`src/ui/editor-languages.ts`（新增：自定义 JSON5 StreamLanguage、legacy-modes XML、基于 --code-* 变量的 HighlightStyle 与主题）、`package.json`（新增 @codemirror/legacy-modes、@lezer/highlight 开发依赖）
- **审查结果**：通过（初审判 ❌ 因弹窗尚未接线被 tree-shaking 裁剪；变更集 5 接入后 `main.js` 已包含 StreamLanguage 与 --code-* 颜色，build/lint 退出码 0）
- **完成时间**：2026-12-09 15:47

### 3. 分屏编辑弹窗骨架
- **状态**：✅ 已完成
- **变更文件**：`src/ui/chart-editor-modal.ts`（新增：Modal 左右分栏、CM6 编辑器、200ms 预览防抖、错误态、Esc/Mod-Enter、完整释放）、`styles.css`（弹窗与分栏，窄屏上下布局）
- **审查结果**：通过（初审判 ❌：onClose 先销毁编辑器导致取不到最终源码 + 临时脚本触发 lint；已改为先取 finalSource，临时文件删除后复审 ✅）
- **完成时间**：2026-12-09 15:45

### 4. 弹窗与正文的双向同步
- **状态**：✅ 已完成
- **变更文件**：`src/ui/editor-bridge.ts`（新增：400ms 防抖写回、关闭 flush、光标还原、块消失/无闭合围栏停止写回）、`src/ui/open-editor.ts`（接线）
- **审查结果**：通过（初审 ❌ 缺少接线且关闭值错乱，补接线并修复后复审又发现缩进围栏写不回；开/闭围栏正则改为容忍前导空白，node 复现 6/6 通过后三审 ✅）
- **完成时间**：2026-12-09 15:48

### 5. 入口接入
- **状态**：✅ 已完成
- **变更文件**：`src/live-preview/widget.ts`（悬停编辑按钮 + 双击，openEditor 缺省时行为不变）、`src/live-preview/extension.ts`（注入 openEditor）、`src/ui/open-editor.ts`（新增：打开弹窗的唯一入口 + 防重复打开）、`src/main.ts`（命令 edit-current-chart）、`styles.css`（按钮样式与触屏常显）
- **审查结果**：通过（按钮事件不被 CM6 吞掉、命令定位与 Notice 正确、阅读视图零改动；按建议补防双击叠开与触屏常显）
- **完成时间**：2026-12-09 15:46

### 6. 文档与版本收口
- **状态**：✅ 已完成
- **变更文件**：`README.md`（Split editor 章节、Privacy 写回说明）、`manifest.json`/`package.json`/`package-lock.json`/`versions.json`（1.2.0 四处一致）
- **审查结果**：通过（README 与 400ms/200ms/Esc/Mod-Enter/命令名/高亮逐项对齐；build/lint 退出码 0）
- **完成时间**：2026-12-09 15:49

### 7. 补：阅读视图编辑入口与写回安全
- **状态**：✅ 已完成
- **背景**：用户反馈阅读模式没有任何入口，且实时预览未见按钮（打包产物已含按钮，属未重载插件）。
- **变更文件**：`src/ui/file-bridge.ts`（新增：无编辑器场景经 `vault.process` 串行写回，保留 CRLF 行尾）、`src/ui/edit-button.ts`（新增：两视图共用铅笔按钮）、`src/ui/open-editor.ts`（新增 `openChartEditorForFile`，与实时预览共用单弹窗守卫）、`src/renderer/reading-view.ts`（渲染块挂按钮，传 section 文本）、`src/live-preview/fence-locate.ts`（抽 `findFenceLines`/`findClosingFenceLine`/块身份指纹与歧义计数，兼容 CRLF）、`src/live-preview/widget.ts`、`styles.css`
- **写回安全**：按“语言 + 正文 + 开围栏行 + 前后行”指纹校验；目标块被外部改动/删除、或无闭合围栏时停止写回并提示；完全相同的重复块无法区分，直接拒绝保存并提示。
- **审查结果**：通过（共 4 轮：修复重复块误写、CRLF 定位、完全重复块歧义、行尾保持；最终 39 项脚本断言全部通过，build/lint exit=0）
- **完成时间**：2026-12-09 16:33

## 完成总结

- 6 个变更集全部通过审查，版本 1.2.0，`npm run build` 与 `npm run lint` 退出码均为 0。
- 新增能力：渲染块悬停铅笔按钮或双击打开分屏编辑器（左高亮源码 / 右实时图表）；echarts 按 JSON5、svg 按 XML 着色；编辑防抖 400ms 写回正文并合并撤销步；关闭时 flush 并把光标还原到块正文；列表内缩进围栏同样支持；块移动/无闭合围栏时停止写回并提示。
- 审查过程中修复的真实缺陷：关闭弹窗丢失最终编辑、tree-shaking 导致功能未打包、缩进围栏无法写回、双击按钮叠开多个弹窗；后续补充阅读视图入口时又修复了重复块误写、CRLF 定位与行尾改写、完全重复块歧义。
- 遗留：插件运行在 Obsidian 内，UI 行为（按钮显隐、分栏布局、光标还原、大图性能）仍需用户重载插件后手动验证一次；完全相同的重复块不支持在弹窗内保存；阅读视图拖拽改尺寸沿用既有 CRLF 限制（`split('\n')` + 行首围栏正则，CRLF 笔记可能提示 Block moved）；弹窗不编辑围栏宽高参数；仅识别反引号围栏（既有局限）。

## 变更记录：分屏编辑器四项修复（2026-12-10）

- **悬浮卡与原生 tooltip 重合**：data chip 的 `title` 属性改为 `aria-label`，悬停只保留自定义数据源预览卡。
- **左侧代码行号**：编辑器扩展新增 `lineNumbers()`；`.mf-chart-editor-modal .cm-gutters` 透明底 + 右分隔线（仅作用于弹窗编辑器，不影响宿主编辑器）。
- **Ctrl+Z 偶发失效（根因）**：弹窗内是裸 `EditorView`，此前没有任何 `history()`/keymap 扩展，Mod-z 落到浏览器原生 contenteditable undo，DOM 与 CM state 不同步所以时灵时不灵。现补 `history()` + `keymap.of([Mod-Enter 关闭, ...historyKeymap, ...defaultKeymap])`；`@codemirror/commands` 加入 devDependency（esbuild external，运行时由 Obsidian 提供，产物中为 `require("@codemirror/commands")`）。
- **data= 无法清除**：data chip 旁新增 ✕ 清除按钮（仅已声明时显示，`editor.dataClear` 中英文案）；点击走 `applyData('')` → 本地 params 更新 → `onParamsChange({data:''})` 写回围栏行（`serializeFenceParams` 空值删 token）→ 数据面板移除、预览刷新；若 option 仍含 `@占位符`，预览显示「未声明 data=」错误引导。
- **验证**：`npm run build` / `npm run lint` 退出 0；修复项经审查 Agent 逐项核对。
- **左侧代码去掉自动换行**：移除编辑器扩展中的 `EditorView.lineWrapping`，长行改为横向滚动（与行号栏共存，更贴近代码编辑器习惯）。
- **编辑器体验补充**：光标颜色改为 `var(--text-normal)`（裸 CM6 按浅色主题画黑光标，暗色模式下不可见）；keymap 增加 `indentWithTab`（Tab 可缩进）；data chip 去掉 `aria-label`——Obsidian 会对带 aria-label 的元素弹系统 tooltip，仍会与悬浮预览卡叠层，chip 本身有可见文本足以表达含义。
