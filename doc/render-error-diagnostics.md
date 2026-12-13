---
date: 2026-12-10
complete: true
description: 渲染失败时展示可定位、可行动的诊断信息（原因、行列、错误行高亮、原始细节），并补齐异常穿透与静默降级路径
---

# 渲染错误诊断 - 任务规划

## 需求概述

当前 `svg` / `echarts` 块失败时只有一行文案 + 原始源码（`FenceBlock.fail()`），文案多为解析器原文（如 `JSON5: invalid character '，' at 3:15`），不含块内行号与高亮，用户需要自己数行找错。另有部分路径完全静默或脱离错误态：`initChart`、SVG 挂载与调色、`appendChild` 等异常会穿透构造函数，块显示空白或仅源码；` ```svg ` 围栏内容不以 `<svg` 开头时静默降级为普通代码块，无任何提示。目标是让任何一次渲染失败都给出「为什么失败、错在第几行第几列、原始解析器信息」的标准诊断，并让所有失败路径都收敛到错误面板。

## 需求澄清记录

| 问题 | 结论 |
|------|------|
| 错误面板展示到什么程度 | **标准诊断**：本地化原因 + 行列定位（第 N 行 · 第 M 列）+ 源码带行号并高亮错误行 + 原始解析器细节弱化展示。不做修复建议文案 |
| ` ```svg ` 围栏内容不以 `<svg` 开头时如何处理 | **代码块上方加灰色提示条**（「未识别为 SVG 图，按源码显示」），保留代码块展示，兼容把 ` ```svg ` 当示例代码写的笔记；不改为红色错误框，也不维持静默 |

## Requirements

### 1. 错误面板基础（原因 + 定位 + 行号源码 + 细节）

| 属性 | 值 |
|------|-----|
| **目标** | `FenceBlock.fail()` 签名扩展为 `fail(message: string, extra?: { line?: number; column?: number; detail?: string })`，string 首参与旧调用完全兼容。`mf-render-error` 面板结构：① 原因行（`error-message`，保留）；② 有 `line` 时显示定位行「第 N 行 · 第 M 列」（仅行时只显示行）；③ 源码区改为逐行渲染：行号 gutter + 行文本（文本必须走 `createEl({ text })`，禁止 innerHTML），错误行加 `is-error-line` 高亮并滚动到可视区；④ 有 `detail` 时在源码区上方以弱化样式单行展示原始解析器信息；⑤ 无定位信息时与现状视觉一致（整段源码）。`styles.css` 增加行号、错误行高亮、detail 弱化样式，全部使用 Obsidian CSS 变量与 `mf-render-*` 命名。`src/i18n.ts` 补键：`error.atLine`（第 {line} 行）、`error.atPosition`（第 {line} 行 · 第 {column} 列）、`error.renderFailed`（渲染失败：{detail}）、`svg.renderAsCodeHint`（未识别为 SVG 图，按源码显示） |
| **涉及文件** | `src/renderer/fence-block.ts`、`styles.css`、`src/i18n.ts` |
| **验收标准** | `npm run build` 与 `npm run lint` 通过；现有数据源错误（test.md 第 378–408 行三个用例）面板显示原因+整段源码，与改动前视觉一致；手工用临时 `extra.line` 调用验证行号、错误行高亮、detail 行；面板文本全部走 i18n（中英文切换均正确） |
| **依赖** | 无 |

### 2. echarts 错误定位端到端（JSON5 行列 + 高亮）

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/utils/error-position.ts`：从解析器文案抽取行列的公共工具（支持 `at L:C` 与 `error on line L at column C` 两种格式），并提供 `lineOffset(source, trimmed)` 计算 `trim()` 吃掉的前导换行数，保证行号相对围栏内的原始书写位置。`options-parser.ts`：`ParseResult` 失败分支增加 `line?: number; column?: number; detail?: string`——`error` 仍为合成后的本地化完整文案（`detail` 记录解析器原文，`error` 中保留嵌入以便 `dataReport` 与旧消费方不受影响）。`chart-view.ts`：所有解析失败调用点改为 `this.fail(parsed.error, parsed)` 透传定位；`dataError` 继续用 `parsed.error` 字符串。 |
| **涉及文件** | `src/utils/error-position.ts`（新增）、`src/renderer/options-parser.ts`、`src/renderer/chart-view.ts` |
| **验收标准** | build + lint 通过；在 test.md 临时写入漏逗号 / 全角标点的 option：阅读视图与实时预览均显示「JSON5 解析失败…」+ 正确行列（手动核对：与解析器报告的块内行一致，含前导空行场景）+ 源码对应行高亮；修复后重新渲染恢复正常 |
| **依赖** | 1 |

### 3. SVG 错误定位端到端（parsererror 行列 + 高亮）

| 属性 | 值 |
|------|-----|
| **目标** | `prepare-svg.ts`：复用 `error-position.ts`，`PreparedSvg` 错误分支增加 `line?: number; column?: number; detail?: string`（`message` 仍为本地化合成文案，`detail` 为 `describeParserError` 提取的原文）；行号补偿 `trim()` 前导换行偏移。`svg-block.ts`：错误分支改为 `this.fail(this.prepared.message, this.prepared)` 透传定位。 |
| **涉及文件** | `src/svg/prepare-svg.ts`、`src/renderer/svg-block.ts` |
| **验收标准** | build + lint 通过；写一个未闭合标签 / 属性引号不配对的 SVG：阅读视图与实时预览均显示「SVG 无效…」+ 行列 + 源码错误行高亮；空块、非 `<svg` 根节点等无行列场景仍显示原因+源码、不出现空定位行 |
| **依赖** | 1、2 |

### 4. 渲染异常兜底（不再穿透成空白/仅源码）

| 属性 | 值 |
|------|-----|
| **目标** | `fence-block.ts` 新增 `protected safeMount()`：`try { this.mount() } catch (err) { fail(t('error.renderFailed', { detail })) }`；`refreshTheme` / `refreshData` / `applyParams`（needsRemount 分支）的重建路径改走 `safeMount`。`chart-view.ts` 构造函数改调 `this.safeMount()`，且 `renderChart` 中 `initChart` 移入 `try` 块（当前在 try 外，抛错会穿透）。`svg-block.ts` 构造函数改调 `safeMount`，`mount` 内 clone / `namespaceSvgIds` / `appendChild` / `adaptSvgToDark` 的异常统一由 safeMount 兜底。非 Error 抛出对象用 `String(err)` 退化，空消息时显示 `error.renderFailed` 兜底文案。 |
| **涉及文件** | `src/renderer/fence-block.ts`、`src/renderer/chart-view.ts`、`src/renderer/svg-block.ts` |
| **验收标准** | build + lint 通过；临时在 `initChart` 后与 `adaptSvgToDark` 前插入 `throw new Error('test')` 验证：两种块均显示「渲染失败：test」+ 源码面板，不出现空白块或仅源码；移除临时 throw 后恢复正常（验证后必须还原） |
| **依赖** | 1 |

### 5. 非 SVG 内容的提示条

| 属性 | 值 |
|------|-----|
| **目标** | 阅读视图：`reading-view.ts` 的 `renderAsCode` 在代码块上方加一行 `mf-render-svg-hint` 灰色提示（文案 `svg.renderAsCodeHint`），代码块本身保持现状。实时预览：`widget.ts` 新增轻量 `SourceFallbackWidget`（`div.mf-render-fallback`：提示行 + 只读 `<pre>` 源码，`estimatedHeight` 按源码行数估算；光标进入围栏即恢复原生源码显示，行为与 `FenceWidget` 一致）；`extension.ts` 在 `language === 'svg' && !looksLikeSvg(source)` 时从「跳过」改为挂该 widget。样式加到 `styles.css`。 |
| **涉及文件** | `src/renderer/reading-view.ts`、`src/live-preview/widget.ts`、`src/live-preview/extension.ts`、`styles.css` |
| **验收标准** | build + lint 通过；` ```svg ` 写非 SVG 文本时阅读视图与实时预览均在代码块上方显示灰色提示条，代码可见可复制；光标点入围栏恢复原生编辑、移出恢复提示块；合法的 ` ```svg ` 图表块行为不受影响 |
| **依赖** | 1 |

### 6. 文档同步

| 属性 | 值 |
|------|-----|
| **目标** | `README.md` 错误展示段落更新为「原因 + 行列定位 + 高亮错误行 + 原始细节」，补充非 SVG 内容提示条说明（中英文 README 如有双份需同步）；`doc/echarts-render.md`、`doc/svg-render.md` 中错误处理相关描述同步本次行为；本文档由 dev-loop 在 `Complements` 记录结果。 |
| **涉及文件** | `README.md`、`doc/echarts-render.md`、`doc/svg-render.md` |
| **验收标准** | 文档描述与实现一致；build + lint 通过（文档改动不影响构建） |
| **依赖** | 1–5 |

## 约束与非目标

- **不写单元测试**（项目规约）：验收 = `npm run build`、`npm run lint` + 上述手动清单；插件加载的是打包产物 `main.js`，每轮验收前先构建。
- 不新增运行时依赖；行文本渲染必须 `textContent`，不得引入 XSS 面。
- 非目标：导出（PNG/SVG）失败提示、笔记绝对行号、ECharts 不抛异常的空图检测（无可靠信号）、错误面板内的修复建议文案。

## Complements

### 1. 错误面板基础（原因 + 定位 + 行号源码 + 细节）
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/fence-block.ts`（fail 扩展可选 details；定位行、detail 弱化行、逐行行号源码 + 错误行高亮 + rAF 滚动到错误行；重复 fail 先移除旧面板）、`styles.css`（position/detail/行号/错误行样式，`mf-render-source` 加 position: relative）、`src/i18n.ts`（error.atLine / error.atPosition / error.renderFailed / svg.renderAsCodeHint 中英文键）
- **审查结果**：通过（证据：`npm run build` 与 `npm run lint` 通过；审查核对旧调用兼容、XSS（全走 textContent）、行号钳制、offsetTop 定位、i18n 键齐全；error.renderFailed / svg.renderAsCodeHint 由后续变更集消费）
- **完成时间**：2026-12-10 13:53

### 2. echarts 错误定位端到端（JSON5 行列 + 高亮）
- **状态**：✅ 已完成
- **变更文件**：`src/utils/error-position.ts`（新增：extractErrorPosition 支持 `at L:C` 与 `line L at column C`；adjustForTrim 补偿 trim 行/列偏移）、`src/renderer/options-parser.ts`（ParseResult 失败分支携带 detail/line/column；error 改为短原因）、`src/renderer/chart-view.ts`（fail(parsed.error, parsed) 透传定位；dataError 用短原因 · detail 合成）、`src/i18n.ts`（error.invalidJson5 去 {detail}，短文案）
- **审查结果**：通过（证据：build/lint exit 0；审查实测 json5@2.2.3 真实报错 "at 2:7" 命中正则；adjustForTrim 在前导空行/首行前导空格/无变化/混合四种场景行列出数学正确并端到端定位到出错行；ParseResult 与 RenderFailureDetails 结构兼容；dataError 信息无减少；修复后可恢复渲染）
- **完成时间**：2026-12-10 13:56

### 3. SVG 错误定位端到端（parsererror 行列 + 高亮）
- **状态**：✅ 已完成
- **变更文件**：`src/svg/prepare-svg.ts`（PreparedSvg 错误分支携带 detail/line/column；三个错误出口统一 invalidSvg() 并做 trim 偏移补偿）、`src/renderer/svg-block.ts`（fail 透传定位）、`src/i18n.ts`（error.invalidSvg 短文案）
- **审查结果**：通过（证据：build/lint exit 0；审查实测 Chromium parsererror 经 describeParserError 裁剪后仍保留 "line L at column C"、adjustForTrim 前导空行/首行列偏移数学正确、无定位错误分支不渲染空定位行、svg-block 透传与 i18n 双语言核实）
- **完成时间**：2026-12-10 13:57

### 5. 非 SVG 内容的提示条
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/reading-view.ts`（renderAsCode 上方加 mf-render-svg-hint 提示行）、`src/live-preview/widget.ts`（新增 SourceFallbackWidget：提示行 + 只读 pre 源码、estimatedHeight、eq）、`src/live-preview/extension.ts`（!looksLikeSvg 分支由跳过改为挂 fallback widget）、`styles.css`（hint / fallback / fallback-source 样式）
- **审查结果**：通过（证据：build/lint exit 0；审查核对装饰范围与 FenceWidget 一致、RangeSetBuilder 升序安全、光标进入恢复原生编辑、toDOM 走 ownerDocument+textContent、i18n/样式齐备）
- **完成时间**：2026-12-10 14:00

### 4. 渲染异常兜底（不再穿透成空白/仅源码）
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/fence-block.ts`（新增 safeMount：catch 内尽力 unmount 后 fail(error.renderFailed)；refreshTheme/refreshData/applyParams 重建路径改走 safeMount）、`src/renderer/chart-view.ts`（构造与 refreshData 回退改 safeMount 且先 unmount；initChart 移入 try；setOption/in-place catch 统一 renderFailed+errorDetail；mountWithData 的 resolve 增加 try/catch）、`src/renderer/svg-block.ts`（构造改 safeMount）、`src/i18n.ts`（error.dataReadFailed 中英文键）
- **审查结果**：通过（证据：build/lint exit 0；审查核对 fail 面板挂在 blockEl、unmount 只清 contentEl 故先 unmount 再 fail 面板存活；safeMount 重复调用不叠层；token 拦截 stale async、无 canvas 泄漏；initChart 已入 try。审查建议的 refreshData 回退补 unmount 对齐已落实）
- **补充**（审查后加固，build/lint 复跑通过）：`mountWithData` 的 `await access.resolve()` 捕获读取 reject（如文件在 stat 与读取之间被删），显示「数据源读取失败：{detail}」而非永久停在「正在读取数据源…」
- **完成时间**：2026-12-10 14:01

### 6. 文档同步
- **状态**：✅ 已完成
- **变更文件**：`README.md`（第 34 行错误展示改为「原因 + 行列 + 原始细节 + 高亮错误行」；第 113 行非 SVG 代码块补提示条说明；第 117 行坏 SVG 诊断描述）、`doc/echarts-render.md`（补记：渲染错误诊断条目）、`doc/svg-render.md`（新增「变更记录：渲染错误诊断（2026-12-10）」）
- **审查结果**：通过（证据：build/lint exit 0；审查逐项核对 README 描述与 fail/renderFailureSource、extractErrorPosition/adjustForTrim、SourceFallbackWidget 实现一致，两份关联文档记录无夸大）
- **完成时间**：2026-12-10 14:02

## 完成总结

- **变更集 1–6 全部完成并通过审查**。渲染失败统一为「本地化原因 + 行列定位 + 行号源码并高亮错误行 + 原始解析器细节弱化展示」的面板：JSON5 报错提取 `at L:C`，SVG parsererror 提取 `line L at column C`，均补偿 `trim()` 前导偏移；无定位信息的错误保持原因+整段源码。
- **不再静默/穿透**：`safeMount()` 兜底挂载异常（initChart、clone/append、调色等）为「渲染失败：…」面板；数据源读取 reject 显示「数据源读取失败」而非永久 pending；```svg 非 SVG 内容在阅读视图与实时预览显示灰色提示条（保留代码块与原生编辑体验）。
- **验收**：每个变更集 build/lint 均通过并独立审查；`main.js` 已重新构建。遗留：真实 Obsidian 环境下的面板视觉效果与临时 throw 兜底需人工重载插件后确认（建议在 test.md 第 370–410 行错误用例上核对）；规划期曾约定 error 文案保留 detail 内嵌，实现时改为「短原因 + 独立 detail 行」以避免面板原文重复，dataError（数据映射弹窗）仍为合成完整文案。
