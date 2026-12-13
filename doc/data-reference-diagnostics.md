---
date: 2026-12-10
complete: true
description: 数据引用错误的可定位提示：坏 @列名 在源码中红色标注、变量标注增强、未声明 data= 的引用保护
---

# 数据引用错误诊断 - 任务规划

## 需求概述

`echarts` 块引用不存在的数据列（如 `@revenuee`）时，用户需要明确被告知「@xxx 无该项数据列」并能在源码里一眼看到出错的 token，而不是只看到一行错误文案或（在未声明 `data=` 时）一张静默画错的图。现状：`injectColumns` 已返回未知列错误文案，但错误面板只有整段源码，出错的 `@列名` 没有视觉标记；分裂编辑器里的 `@column` 变量标注用 `--background-modifier-hover` 灰底，过于隐晦；实测 ECharts 对字符串 `data: '@revenuee'` 不抛异常（SSR 实测画出一条错误曲线），因此「option 引用了占位符但围栏行没写 `data=`」会静默渲染错误图。

## Requirements

### 1. 数据引用错误：错误面板红色标注坏 token

| 属性 | 值 |
|------|-----|
| **目标** | `inject.ts`：`InjectResult` 失败分支增加 `missing: string[]`（未匹配的列名，无 `@` 前缀，保留插入顺序）。`chart-view.ts`：`injectColumns` 失败时 `this.fail(injected.error, { tokens: injected.missing.map((n) => '@' + n) })`。`fence-block.ts`：`RenderFailureDetails` 增加 `tokens?: string[]`；`renderFailureSource` 在行文本内把命中的 `@列名` 拆分为 `span.mf-render-token-error` 红色背景标注（文本仍走 textContent，构造正则时 escape，长名优先，前后边界防误标：前不能是 `[\p{L}\p{N}_.@-]`，后不能是 `[\p{L}\p{N}_.-]`）；仅 tokens 无行号时也走逐行渲染，含坏 token 的行加 `is-error-line` 并滚动到首个坏 token 行；无 line 无 tokens 时维持整段源码。`styles.css`：`.mf-render-token-error` 用红色背景（`rgba(var(--color-red-rgb, 233, 49, 58), 0.25)`）+ `inset 0 0 0 1px var(--text-error)` + 错误色文字，确保一眼可见 |
| **涉及文件** | `src/data/inject.ts`、`src/renderer/chart-view.ts`、`src/renderer/fence-block.ts`、`styles.css` |
| **验收标准** | build + lint 通过；test.md 第 378–384 行用例：错误面板显示「@revenuee 在 test-sales.csv 中没有匹配的列。可用列：…」且源码区 `@revenuee` 有红色背景，所在行高亮并自动滚动可见；含中文列名的同类用例同样标注；修复列名后恢复正常渲染 |
| **依赖** | 无 |

### 2. 变量标注增强（分裂编辑器）

| 属性 | 值 |
|------|-----|
| **目标** | `styles.css` 的 `.mf-chart-editor-modal .cm-line .cm-mf-var` 由灰底（`--background-modifier-hover` + inset 下划线）改为强调色样式：`color: var(--text-accent)`、`background-color: hsla(var(--interactive-accent-hsl), 0.18)`、`box-shadow: inset 0 0 0 1px hsla(var(--interactive-accent-hsl), 0.45)`、`border-radius: 3px`、`padding: 0 2px`，明暗主题下均清晰可辨 |
| **涉及文件** | `styles.css` |
| **验收标准** | build + lint 通过；分裂编辑器中 `@column` 在浅色/深色主题下均有明显的强调色底与描边，与普通字符串可一眼区分 |
| **依赖** | 无 |

### 3. 未声明 data= 的引用保护

| 属性 | 值 |
|------|-----|
| **目标** | `inject.ts` 新增 `collectPlaceholders(option): string[]`：与注入语义一致的遍历（含对象键），收集「整串以 `@` 开头、长度 ≥2、非 `@@` 转义」的占位符名。`chart-view.ts` 的 `mount()` 在 `params.data === ''` 分支：若收集到占位符，`fail(t('error.dataMissingDecl', { names }))` 并返回（不再交给 ECharts 静默画错图）。`i18n.ts`：`error.dataMissingDecl` EN 'The option references {names} but the fence line declares no data= source.'、ZH 'option 引用了 {names}，但围栏行没有声明 data= 数据源。' |
| **涉及文件** | `src/data/inject.ts`、`src/renderer/chart-view.ts`、`src/i18n.ts` |
| **验收标准** | build + lint 通过；去掉 test.md 某用例的 `data=` 后：块显示上述错误而非空白/错误曲线；`@@name` 字面量转义与普通字符串（含 `a@b`）不误报；声明了 data= 且列匹配的块不受影响 |
| **依赖** | 1（复用 inject.ts 的占位符语义） |

### 4. 文档同步

| 属性 | 值 |
|------|-----|
| **目标** | `README.md` 数据源章节补充：未知列错误会在源码中红色标注坏 `@列名`；未声明 `data=` 却引用 `@列名` 时报错。`doc/echarts-render.md` 补记追加一条。本文档由 dev-loop 记录 Complements |
| **涉及文件** | `README.md`、`doc/echarts-render.md` |
| **验收标准** | 文档与实现一致；build + lint 通过 |
| **依赖** | 1–3 |

## 约束与非目标

- 不写单元测试；验收 = `npm run build` / `npm run lint` + 手动清单；每轮验收前先构建 `main.js`。
- 非目标：分裂编辑器内联实时标红（需要编辑器侧异步列校验，另行评估）；错误面板的修复建议文案。
- 占位符误报防护：仅按注入同款语义（整串匹配）判定，含 `@` 的普通文案不受影响。

## Complements

### 1. 数据引用错误：错误面板红色标注坏 token
- **状态**：✅ 已完成（首轮审查不通过，修复后复审通过）
- **变更文件**：`src/data/inject.ts`（InjectResult 失败分支带 missing）、`src/renderer/chart-view.ts`（inject 失败透传 tokens）、`src/renderer/fence-block.ts`（RenderFailureDetails.tokens；tokenPattern 长名优先+lookaround 防误标；appendTokenMarks 分段标注/无匹配回填整行；line/tokens 独立生效，lineRow 优先滚动）、`styles.css`（.mf-render-token-error 红底+inset 描边）
- **审查结果**：复盘两轮——① 首轮 ❌：tokens 路径下无匹配行未回填文本，源码区除坏 token 行外全空（审查以 esbuild 抽取+DOM stub 实测发现）；② 修复 `appendTokenMarks` 无匹配时 `el.setText(text)` 后复审 ✅（证据：5 行源码逐行文本完整、标记行拼回原文一致、`@rev` 不误咬 `@revenue`、最长优先、滚动优先级与整段 pre 回退、中文列名命中、`build`/`lint` exit 0）
- **完成时间**：2026-12-10 15:10

### 2. 变量标注增强（分裂编辑器）
- **状态**：✅ 已完成
- **变更文件**：`styles.css`（`.cm-mf-var` 灰底改为强调色底 18% + inset 45% 描边 + 强调色文字，圆角 3px、padding 0 2px）
- **审查结果**：通过（证据：build/lint exit 0；审查核对与变更集样式逐项一致、`--text-accent`/`--interactive-accent-hsl` 为 Obsidian 标准变量且项目内已有多处用法、placeholderHighlighter 与模态根类接线正确、明暗主题对比度可接受）
- **完成时间**：2026-12-10 14:58

### 3. 未声明 data= 的引用保护
- **状态**：✅ 已完成
- **变更文件**：`src/data/inject.ts`（新增 placeholderName/collectPlaceholders，值与键同 inject 语义）、`src/renderer/chart-view.ts`（data==='' 分支命中占位符即 fail 并带 tokens，不再交给 ECharts）、`src/i18n.ts`（error.dataMissingDecl 中英文键）
- **审查结果**：通过（证据：build/lint exit 0；审查核对 placeholderName 与 replace 判定逐条一致、guard 位于缺省 data 分支且无旁路、esbuild 实测 7 个占位符用例（@revenuee 命中 / @@ 转义 / a@b.com / 单 @ / 对象键 / 嵌套）全部符合预期、i18n 双语文案与渲染链路核实）
- **完成时间**：2026-12-10 15:00

### 4. 文档同步
- **状态**：✅ 已完成
- **变更文件**：`README.md`（Placeholders 小节：未知列红色标注、未声明 data= 报错、分裂编辑器强调色 chip）、`doc/echarts-render.md`（补记：数据引用错误诊断 2026-12-10）
- **审查结果**：通过（证据：build/lint exit 0；审查逐条对照 inject.ts/chart-view.ts/fence-block.ts/i18n.ts/styles.css 核实三处描述与实现一致、无夸大）
- **完成时间**：2026-12-10 15:05

## 完成总结

- **变更集 1–4 全部完成并通过审查**（其中变更集 1 首轮审查不通过：tokens 路径下无匹配行未回填文本导致源码区变空——已修复 `appendTokenMarks` 无匹配时 `setText(text)`，复审通过）。
- **能力**：引用不存在的列时，错误面板列出可用列并在源码区用红色背景标出坏 `@列名`，所在行高亮并自动滚动；option 引用占位符但未声明 `data=` 时显式报错（ECharts 收到占位符字符串会静默画错图，已实测）；分裂编辑器 `@column` 变量标注改为强调色底+描边。
- **验收**：每集 build/lint 通过并独立审查；`main.js` 已重新构建。人工验收建议：临时把 test.md 某 echarts 块的 `@revenue` 改成 `@revenuee`，核对红色标注与可用列文案；删除围栏行的 `data=` 核对缺失声明报错（验证后还原）。
- **遗留/后续可选**：分裂编辑器内联实时标红坏 token（需编辑器侧异步列校验）；错误面板的修复建议文案。

## 补记

- **2026-12-10 错误面板对比度修正**：红底+红字互相遮盖。改为分层配色：错误面板底色由 `--background-modifier-error` 换为 `--background-primary-alt`、边框用 `--text-error`，消息红字在浅色底上清晰；错误行高亮降为 10% 红色底；坏 token 保持 35% 红底 + 红色描边，但文字改用 `--text-normal`，明暗主题下 token 本身不再被底色吃掉。

- **2026-12-10 行为决策调整：声明 data= 但未引用列 → 正常渲染**（用户反馈）：旧设计把「声明了数据源但 option 没有 @列名」按错误处理，但内联数据图表本身自洽合法。改为：解析成功即渲染，数据源仍可经「数据映射…」查看；只有「引用了不存在的 @列名」（必然带 @ 的真实拼写错误）才报错。`inject.ts` 删除 `used.size === 0` 失败分支，`i18n.ts` 移除 `error.dataNoReference` 键，test.md 用例 6 改为正常渲染预期。
