---
date: 2026-12-08
description: 将样例插件改造成 ECharts 渲染插件：渲染 echarts 代码块、编辑/预览双模式、拖动缩放并写回笔记
complete: true
---

# MF ECharts Render 插件改造 - 任务规划

## 需求概述

现有插件是 Obsidian 样例模板（示例命令、状态栏、定时器、modal），需整体改造为只专注一件事的 ECharts 渲染插件：把标记为 `echarts` 的围栏代码块内容（仅书写 ECharts option）渲染为可交互图表；**实时预览（编辑模式）与阅读模式**均自动渲染；支持**拖动右下角改变大小**，尺寸写回代码块首行围栏参数（```echarts width=600 height=360）实现持久化。

技术基线：TypeScript + esbuild + npm；ECharts 按需打包（`echarts/core` + `use()` 注册常用图表与组件，Canvas 渲染）；选项用 JSON5 宽容解析（支持注释、尾逗号）；插件不发起任何网络请求、不执行脚本（无 eval/Function）。

## 需求澄清记录

| 问题 | 结论 |
|------|------|
| 拖动后的尺寸如何持久化 | 写回笔记代码块首行围栏参数（如 ```echarts width=600 height=360） |
| ECharts 库打包方式 | 按需打包常用图表（echarts/core + use 注册；未注册类型渲染为错误提示） |
| 编辑模式光标进入代码块时如何显示 | 光标在块内显示源码（与原生 Mermaid 一致），移出后自动渲染 |

## Requirements

### 1. 插件更名与依赖安装

| 属性 | 值 |
|------|-----|
| **目标** | `manifest.json` 改为本插件身份（id 与文件夹一致）；`package.json` 增加运行时依赖 `echarts ^5.6.0`、`json5 ^2.2.3` 并执行 `npm install` |
| **涉及文件** | manifest.json、package.json |
| **验收标准** | id=`mf-echarts-render`、name/description 更新；manifest 必备字段齐全（id/name/version/minAppVersion/description/isDesktopOnly，isDesktopOnly=false）；npm install 成功 |
| **依赖** | 无 |

### 2. 围栏参数与选项解析工具

| 属性 | 值 |
|------|-----|
| **目标** | `src/utils/fence-params.ts`：解析围栏信息串（如 `echarts width=600 height=360`）得到 `{width?, height?}`（正整数校验，下限 240×140），并提供回写序列化——替换/追加 `width=` `height=` token，**原样保留其他未知 token**；`src/renderer/options-parser.ts`：JSON5 解析代码块内容为 option 对象；空内容、非对象、解析失败均返回 `{error}` 而非抛异常 |
| **涉及文件** | src/utils/fence-params.ts、src/renderer/options-parser.ts |
| **验收标准** | 类型检查通过；对 width/height 齐全、缺失、非法值、非法 JSON5、非对象 JSON 五类输入的返回契约正确（由审查确认） |
| **依赖** | 1 |

### 3. ECharts 按需注册

| 属性 | 值 |
|------|-----|
| **目标** | `src/renderer/echarts-setup.ts`：基于 `echarts/core` 注册 Canvas 渲染器、常用图表（bar/line/pie/scatter/effectScatter/gauge/radar/funnel/heatmap/candlestick/boxplot/treemap/sunburst/sankey/graph/tree/lines）与组件（title/tooltip/grid/legend/dataZoom/toolbox/markPoint/markLine/markArea/visualMap/geo/dataset/transform + UniversalTransition 特性）；导出 `initChart(el)` 封装与 `getIsDark()` 主题判定（读 `document.body` 的 `theme-dark`） |
| **涉及文件** | src/renderer/echarts-setup.ts |
| **验收标准** | `use()` 注册清单引用均有效；类型检查通过；生产构建后 main.js 增量可控（minified ≤ 1MB） |
| **依赖** | 1 |

### 4. 图表视图组件与拖动缩放

| 属性 | 值 |
|------|-----|
| **目标** | `src/renderer/chart-view.ts`：`EChartsBlock` 类——DOM 构建（容器/图表区/右下角缩放把手/错误提示区）、init + setOption（setOption 异常降级为错误提示并保留原始 source 便于排查）、ResizeObserver 联动 `chart.resize()`、指针拖动改变宽高（拖动中实时生效，松手回调 `onResizeEnd(w,h)`）、`dispose()` 完整清理、`refreshTheme()` 明暗主题重建；`styles.css`：块容器、把手（hover 显示、`nwse-resize`、不遮挡图表交互）、错误样式，全部使用 Obsidian CSS 变量。宽度缺省 100%，高度缺省取设置值（默认 360） |
| **涉及文件** | src/renderer/chart-view.ts、styles.css |
| **验收标准** | 组件可脱离页面上下文以 `(el, source, size, callbacks)` 构造；拖动最小尺寸 240×140 生效；resize 后 canvas 无变形；dispose 后无悬挂监听/观察器 |
| **依赖** | 2、3 |

### 5. 阅读模式渲染接入与 main.ts 重写

| 属性 | 值 |
|------|-----|
| **目标** | `src/renderer/reading-view.ts`：注册 `echarts` 代码块处理器；通过 `ctx.getSectionInfo(el)` 取围栏行解析尺寸；用 `MarkdownRenderChild` 包装 `EChartsBlock` 管理生命周期；`onResizeEnd` 优先用同文件活跃编辑器改围栏行，否则 `vault.process` 按 lineStart 替换（替换前校验该行确为 ```echarts 围栏，不匹配则 Notice 提示不动文件）。`src/main.ts` 重写为最简生命周期：**删除全部样例代码**（ribbon/statusbar/3 个命令/modal/click 监听/定时器），仅保留 loadSettings、注册代码块处理器、注册设置页、注册 `css-change` 监听（主题切换时遍历存活图表 `refreshTheme()`） |
| **涉及文件** | src/renderer/reading-view.ts、src/main.ts |
| **验收标准** | `npm run build` 通过；阅读模式下 ```echarts 块渲染为图表，围栏 width/height 生效；拖动松手后笔记首行参数更新，重开笔记尺寸保持；样例功能全部消失（无遗留命令/ribbon/定时器） |
| **依赖** | 4 |

### 6. 实时预览渲染接入

| 属性 | 值 |
|------|-----|
| **目标** | `src/live-preview/extension.ts` + `src/live-preview/widget.ts`：CodeMirror 6 ViewPlugin（经 `registerEditorExtension` 注册）；仅当 `editorLivePreviewField` 为真时生效（源码模式保持原文）；用 `@codemirror/language` 的 `syntaxTree` 定位视口内 info 以 `echarts` 开头的 `FencedCode` 节点；光标/选区与块范围相交时显示源码，否则以 `WidgetType` 替换整块；Widget 的 `eq()` 比较源码文本与尺寸参数，避免无关编辑重建图表；拖动尺寸写回用 `editor.dispatch` 替换围栏行 |
| **涉及文件** | src/live-preview/extension.ts、src/live-preview/widget.ts |
| **验收标准** | `npm run build` 通过；实时预览下块自动渲染，光标进入变源码、移出恢复；在其他段落输入不引起图表闪烁重建；拖动写回后围栏行与图表同步；源码模式不渲染 |
| **依赖** | 3、4 |

### 7. 设置页

| 属性 | 值 |
|------|-----|
| **目标** | `src/settings.ts`：重写为 `{defaultWidth, defaultHeight}`（`defaultWidth=0` 表示 100% 撑满；数字输入，校验下限）；`src/main.ts` 接线：注册新设置页、`EChartsBlock` 创建时注入默认尺寸 |
| **涉及文件** | src/settings.ts、src/main.ts（少量接线） |
| **验收标准** | 修改默认宽高后新渲染的图表生效；`loadData/saveData` 持久化正常；类型检查通过 |
| **依赖** | 5 |

### 8. 文档与最终门禁

| 属性 | 值 |
|------|-----|
| **目标** | `README.md` 重写为使用说明：语法示例（仅写 option）、拖动缩放交互、支持的图表类型清单、JSON5 说明、不支持类型/地图的提示、安全声明（无网络、无脚本执行） |
| **涉及文件** | README.md |
| **验收标准** | `npm run build` + `npm run lint` 全绿；README 与实际行为一致。用户侧手动验收清单：1) 新笔记写 ```echarts + 简单 option，阅读模式渲染；2) 实时预览渲染，光标进出切换源码/图表；3) 拖右下角缩放，围栏行出现 width/height，重开笔记保持；4) 切换明暗主题图表跟随；5) 写错 JSON 显示错误提示不崩溃 |
| **依赖** | 6、7 |

## Complements

### 1. 插件更名与依赖安装
- **状态**：✅ 已完成
- **变更文件**：`manifest.json`（id=mf-echarts-render、name/description 更新）、`package.json`（新增 dependencies：echarts ^5.6.0、json5 ^2.2.3）
- **审查结果**：通过（证据：manifest 必备字段校验输出、`node -e` 输出版本 5.6.0 / 2.2.3、node_modules 存在）
- **完成时间**：2026-12-08 15:39

### 2. 围栏参数与选项解析工具
- **状态**：✅ 已完成
- **变更文件**：`src/utils/fence-params.ts`（围栏参数解析/序列化，含下限钳制、未知 token 保留）、`src/renderer/options-parser.ts`（JSON5 解析，空/非对象/解析失败返回 `{ok:false,error}`）
- **审查结果**：通过（证据：`npx tsc` 退出码 0；jiti 实跑五类输入契约全部符合，含钳制与幂等性；次要观察不阻断）
- **完成时间**：2026-12-08 15:44

### 3. ECharts 按需注册
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/echarts-setup.ts`（33 项 use 注册：17 图表 + 14 组件 + UniversalTransition + CanvasRenderer；initChart/getIsDark）
- **审查结果**：通过（证据：tsc 退出码 0；独立打包 885,532 字节 ≤1MB；逐名比对 echarts 5.6.0 类型声明全部命中）
- **完成时间**：2026-12-08 15:52

### 4. 图表视图组件与拖动缩放
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/chart-view.ts`（EChartsBlock：DOM/错误态/ResizeObserver/pointer capture 拖动/refreshTheme/dispose）、`styles.css`（块容器、16px 把手 nwse-resize、错误样式，全 Obsidian 变量）
- **审查结果**：通过（证据：tsc/eslint 退出码 0；构造签名 (el, source, size, callbacks, defaults) 与最小尺寸钳制、监听清理、错误态 source 保留逐条核实；附一条 CSS 特异性小建议已修正）
- **完成时间**：2026-12-08 16:05

### 5. 阅读模式渲染接入与 main.ts 重写
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/reading-view.ts`（代码块处理器 + MarkdownRenderChild + 双通道尺寸写回含围栏校验）、`src/main.ts`（最简生命周期 + css-change 主题联动 + 图表实例集合 tracked/dispose）
- **审查结果**：通过（证据：`npm run build` 成功、eslint 0 error；grep 确认无 ribbon/statusBar/addCommand/Modal/setInterval 残留；写入双通道均校验 echarts 围栏后才落盘，不匹配时 Notice）
- **完成时间**：2026-12-08 16:12

### 6. 实时预览渲染接入
- **状态**：✅ 已完成
- **变更文件**：`src/live-preview/extension.ts`（ViewPlugin：editorLivePreviewField 门控、FencedCode/CodeInfo 识别、选区相交显示源码、视口内块级替换）、`src/live-preview/widget.ts`（WidgetType：eq 复用、destroy 清理、内容匹配+approxPos 就近写回围栏行）；main.ts 已 `registerEditorExtension`
- **审查结果**：通过（证据：build/eslint 复跑 0 error；源码提取剔除首尾围栏行、边界相交判定、eq 与 destroy 链路逐条核实；写回仅替换围栏行并保留其他参数）
- **完成时间**：2026-12-08 16:21

### 7. 设置页
- **状态**：✅ 已完成
- **变更文件**：`src/settings.ts`（defaultWidth/defaultHeight、下限校验、经典 display() 设置页）、`src/main.ts`（getDefaults 实时读 settings）、`src/renderer/chart-view.ts`（移除临时 FALLBACK_DEFAULTS）
- **审查结果**：通过（证据：tsc/eslint 0 problem；width=0 全宽 / 高度 MIN_HEIGHT 钳制 / 非法输入不写入逐条核实；eslint.config.mts 规则豁免理由经 obsidian 1.12.3 typings 取证成立）
- **完成时间**：2026-12-08 16:35

### 8. 文档与最终门禁
- **状态**：✅ 已完成
- **变更文件**：`README.md`（使用说明：语法示例、缩放交互、图表清单、JSON5、安全声明）
- **审查结果**：通过（证据：`npm run build` 退出码 0、main.js 928,902 字节；`npm run lint` 0 problem；README 断言与实现逐项交叉核对一致；两条措辞建议已修正）
- **完成时间**：2026-12-08 16:45

## 完成总结

- **变更集 1–8 全部完成并通过审查**：样例插件已改造为 MF ECharts Render。
- **改了什么**：`echarts` 围栏代码块（仅写 ECharts option，JSON5 宽容解析）在阅读模式与实时预览自动渲染为图表；右下角拖动缩放，尺寸写回围栏行（```echarts width=600 height=360），跨会话持久；明暗主题自动跟随（css-change 重建）；设置页配置默认宽高；错误内容显示提示与源码，不崩溃。
- **架构**：src/main.ts（70 行最简生命周期）、renderer/（echarts 按需注册、选项解析、图表视图、阅读模式处理器）、live-preview/（CM6 ViewPlugin + Widget）、utils/（围栏参数）；打包产物 main.js ≈907KB（≤1MB 预算）。
- **遗留事项**：
  1. 插件尚未在 vault 启用——需在 **设置 → 第三方插件** 中启用「MF ECharts Render」后做手动验收（规划文档 CS8 清单：渲染/光标进出/拖动写回/主题切换/错误提示）。
  2. 已知限制（不阻断）：`~~~` 波浪线围栏与缩进围栏不支持写回；map 系列需自行注册 GeoJSON，未注册类型显示错误提示；formatter 仅支持字符串形式（不执行脚本）。

## 补记

- **2026-12-10 数据引用错误诊断**：引用不存在的列时错误面板在源码区用红色背景标出坏 `@列名`（`span.mf-render-token-error`，前后边界防误标），所在行高亮并自动滚动；option 引用占位符但围栏行未声明 `data=` 时报「option 引用了 @xxx，但围栏行没有声明 data= 数据源。」（实测 ECharts 收到占位符字符串会静默画错图，不再放行）；分裂编辑器 `@column` 变量标注从灰底改为强调色底+描边。详见 `doc/data-reference-diagnostics.md`。

- **2026-12-10 渲染错误诊断**：失败面板升级为「本地化原因 + 行列定位 + 行号源码并高亮错误行 + 原始解析器细节弱化展示」；JSON5 报错从解析器文案提取 `at L:C` 并补偿 trim 前导偏移；`initChart`/`setOption` 等渲染异常经基类 `safeMount` 兜底为「渲染失败：…」面板，不再穿透构造函数；`data=` 数据错误仍按原合成文案显示。详见 `doc/render-error-diagnostics.md`。

- **2026-12-08 图表背景透明化**：ECharts 内置 dark 主题自带深蓝底色（#100C2A），与笔记背景不协调。`chart-view.ts` 渲染时默认注入 `backgroundColor: 'transparent'`（在用户 option 之前合并，用户仍可自行覆盖）；主题的文字/坐标轴配色维持不变。已重新构建 main.js，`npm run build` + `npm run lint` 通过。

- **2026-12-08 深色模式文字自动提亮**：笔记里的 option 按浅色页面写死了文字色（标题 `#0F172A`、副标题/轴标签 `#64748B`、图例 `#475569`、数据标签 `#334155`），深色模式下这些颜色压在深底上不可读，且 option 优先级高于 ECharts dark 主题，主题无法兜底。新增 `src/renderer/theme-adapt.ts`：仅在深色模式渲染前遍历 option，对**文字类**子树（`textStyle`/`subtextStyle`/`label`/`upperLabel`/`axisLabel`/`axisName`/`nameTextStyle`/`pageTextStyle`/`handleLabel`/gauge 的 `title`、`detail`）内的 `color` 做对比度校正——相对笔记背景 `--background-primary` 不足 4.5:1 时，按 HSL 亮度镜像（`L' = 1 − 0.72L`）提亮并保留色相/透明度、饱和度上限 0.45；已达到对比度的颜色、系列色、坐标轴/网格线、`color` 调色板一律不动；option 自带浅色 `backgroundColor` 视为「为浅色而写」，整体跳过。`chart-view.ts` 在 `getIsDark()` 为真时套用。验证：真实笔记 option 在浅色/深色两套背景下渲染截图比对（标题 → `#e1e7f4` 对比度 13.45，副标题 → `#9ba6b7`，图例 → `#b3bdcc`，标记线标签 `#B91C1C` → `#d59090`），浅色模式输出与改动前逐字节一致；`npm run build` + `npm run lint` 通过。
