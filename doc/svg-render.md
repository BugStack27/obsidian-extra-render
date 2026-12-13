---
date: 2026-12-09
description: 为插件增加 ```svg 代码块渲染：安全消毒、锁等比缩放、暗色自动调色，阅读视图与实时预览同构
complete: true
---

# SVG 代码块渲染 - 任务规划

## 需求概述

在现有 `mf-echarts-render` 插件中增加 `svg` 围栏代码块渲染：把块内 `<svg>` 文档渲染为图解，在阅读视图与实时预览中行为与 `echarts` 块同构（实时预览光标在块内看源码、移出即渲染）。两个关键决策已由用户确认：

1. **锁等比**：SVG 未显式写 `height=` 参数时，拖动只改变宽度、高度随 `viewBox` 等比；写 `height=` 的块按固定框自由拖动，写回 `width`/`height`，与既有 echarts 行为一致。
2. **暗色自动调色**：暗色主题下自动提亮对比度不足的**文字**颜色（`<text>`/`<tspan>` 的 fill），浅色填充与描边不动；提供设置开关，默认开启。

安全基线：块内容直接注入 DOM，必须经 `sanitizeHTMLToDom` + 白名单加固（禁脚本、事件属性、`foreignObject`、外部 href、`@import`/外链 `url()`），不发起任何网络请求。

## 需求澄清记录

| 问题 | 结论 |
|------|------|
| 拖动缩放是否锁等比 | 锁等比：未写 `height=` 时只改宽、写回 `width=`；写了 `height=` 时自由框 |
| 暗色模式是否改 SVG 颜色 | 只提亮文字 fill 至 4.5:1，浅色填充不动，带设置开关 |
| 什么情况按代码显示而非渲染 | 正文（跳过 XML 声明/DOCTYPE/注释后）不以 `<svg` 开头时按普通代码块显示 |
| 消毒用哪个实现 | Obsidian 自带 `sanitizeHTMLToDom`（内置 DOMPurify）+ 白名单加固，不新增依赖 |
| 插件名是否更名 | 不改 name（id/name 保持稳定），只更新 description |

## Requirements

### 1. 通用 FenceBlock 基类抽取

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/renderer/fence-block.ts`：承载容器、初始尺寸、拖拽手柄、pointer 事件、错误态展示、`refreshTheme`/`dispose` 生命周期；支持 `autoHeight`（内容按宽度自定高度）与 `lockAspect`（拖拽只改宽、回调携带锁标记）两个开关。`chart-view.ts` 的 `EChartsBlock` 改为继承基类，仅保留 `mount`/`unmount`/`onContentResized` 与 echarts 特有逻辑。styles.css 类名由 `echarts-render-*` 中性化为 `mf-render-*`。**行为与现状完全一致** |
| **涉及文件** | src/renderer/fence-block.ts（新增）、src/renderer/chart-view.ts、styles.css |
| **验收标准** | 构建与 lint 通过；echarts 块的渲染、拖拽、写回 fence、错误展示、主题刷新行为与改动前一致；类名全量替换无残留 |
| **依赖** | 无 |

### 2. 类型名统一为 RenderDefaults

| 属性 | 值 |
|------|-----|
| **目标** | 将 `EChartsBlockDefaults` 统一命名为 `RenderDefaults`（定义于 fence-block.ts）；widget/extension/reading-view/main 的导入改为新来源，删除 chart-view 的临时别名 |
| **涉及文件** | src/live-preview/widget.ts、src/live-preview/extension.ts、src/renderer/reading-view.ts、src/main.ts、src/renderer/chart-view.ts |
| **验收标准** | 构建与 lint 通过；无 `EChartsBlockDefaults` 残留 |
| **依赖** | 1 |

### 3. SVG 解析与安全消毒

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/svg/prepare-svg.ts`：`looksLikeSvg`（跳过 `<?xml?>`/DOCTYPE/注释后以 `<svg` 开头）；`DOMParser('image/svg+xml')` 严格解析并提取首个错误信息；根节点必须为 `svg`；经 `sanitizeHTMLToDom` 清洗；加固：删除 `script`/`foreignObject`、所有 `on*` 属性、非 `#` 的 `href`/`xlink:href`、`@import` 与外部 scheme 的 `url()`（保留 `#id` 引用）；从 `viewBox`（回退 width/height 属性）推导宽高比，无法推导返回 `null`。返回判别联合 `{kind:'svg', template, aspectRatio} \| {kind:'error', message}` |
| **涉及文件** | src/svg/prepare-svg.ts（新增） |
| **验收标准** | `npm run build` 与 `npm run lint` 通过；恶意样例（`<script>`、`onload`、`foreignObject`、`javascript:`/`https:` href、`@import`、外链 `url()`）经消毒后均被剥离；`url(#id)` 与 `xlink:href="#id"` 保留；解析失败返回可读错误 |
| **依赖** | 无 |

### 4. 暗色自动调色与设置项

| 属性 | 值 |
|------|-----|
| **目标** | `theme-adapt.ts` 导出 `liftTextColor`（复用现对比度/HSL 算法，默认对笔记背景调色）；新增 `src/svg/dark-adapt.ts`：非暗色主题直接返回；仅遍历 `text, tspan`，对有效 fill（显式属性、内联 style 或计算样式回退）中对比度不足者提亮，保留色相与 alpha；`currentColor`/`none`/`url(...)`/alpha<0.2 跳过。settings 增加 `adaptSvgColors`（默认 true）设置项与 UI 开关 |
| **涉及文件** | src/svg/dark-adapt.ts（新增）、src/renderer/theme-adapt.ts、src/settings.ts |
| **验收标准** | 构建与 lint 通过；暗色下深色文字被提亮至 ≥4.5:1，浅色填充与描边属性保持不变；浅色主题不改色；开关关闭时不调色；`#0C447C` 类深色在暗色下变为可读浅色 |
| **依赖** | 无 |

### 5. SVG 渲染块与语言表

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/renderer/languages.ts`：`BLOCK_LANGUAGES = ['echarts','svg']`、`fenceLanguage(info)` 精确匹配首个 token；新增 `src/renderer/svg-block.ts`：`SvgBlock extends FenceBlock`，`prepareSvg` 结果驱动错误态/内容渲染，`mount` 每次从消毒模板 `cloneNode` 后调色（避免漂移），无 `height` 参数且有宽高比时 `autoHeight+lockAspect`；styles.css 增加 `.mf-render-content > svg` 尺寸规则（自动高度 / 固定框两种） |
| **涉及文件** | src/renderer/languages.ts（新增）、src/renderer/svg-block.ts（新增）、styles.css |
| **验收标准** | 构建与 lint 通过；有 viewBox 无 height 参数：宽度 100%、高度等比；有 height 参数：固定框并按 preserveAspectRatio 留白；坏 SVG 显示错误 + 源码；连续 `refreshTheme` 颜色不累积漂移 |
| **依赖** | 1、2、3、4 |

### 6. 阅读视图接入

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/renderer/create-block.ts` 工厂（按语言创建 `EChartsBlock`/`SvgBlock`）；`reading-view.ts` 的处理器参数化语言：`svg` 且非 `looksLikeSvg` 时渲染普通 `<pre><code class="language-svg">`；fence 写回按语言匹配，锁等比时只写 `width=`；`main.ts` 注册 `svg` 处理器，`charts` 集合泛化为 `Set<FenceBlock>`，`css-change` 对两类均刷新主题，`getDefaults` 返回含 `adaptSvgColors` |
| **涉及文件** | src/renderer/create-block.ts（新增）、src/renderer/reading-view.ts、src/main.ts |
| **验收标准** | 构建与 lint 通过；阅读视图可渲染 svg 块；非 SVG 内容保持代码显示；拖拽写回仅改本块 fence 行且保留其他 token；echarts 块行为不回归 |
| **依赖** | 5 |

### 7. 实时预览接入

| 属性 | 值 |
|------|-----|
| **目标** | `extension.ts` 用 `fenceLanguage` 查表装饰 `echarts` 与 `svg`，`svg` 且非 `looksLikeSvg` 时不装饰（自然显示源码）；`widget.ts` 泛化为 `FenceWidget`（语言+源码+尺寸判断相等），持久化按语言查找块并写回，锁等比只写 `width=` |
| **涉及文件** | src/live-preview/extension.ts、src/live-preview/widget.ts |
| **验收标准** | 构建与 lint 通过；实时预览中光标移出 svg 块渲染、移入显示源码；写回定位到正确块（同内容多块取最近）；echarts 块行为不回归 |
| **依赖** | 6 |

### 8. 文档、版本与收口

| 属性 | 值 |
|------|-----|
| **目标** | README 增加 SVG 使用/缩放/主题/消毒说明，更新隐私章节与设置说明；`manifest.json`/`package.json`/`versions.json` 升至 1.1.0（versions 追加 `"1.1.0": "1.1.0"`）；需求文档置 `complete: true` 并写完成总结 |
| **涉及文件** | README.md、manifest.json、package.json、versions.json、doc/svg-render.md |
| **验收标准** | `npm run build`、`npm run lint` 通过；版本三处一致；README 覆盖渲染触发条件、锁等比、调色开关、安全边界 |
| **依赖** | 7 |

## Complements

### 1. 通用 FenceBlock 基类抽取
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/fence-block.ts`（新增：容器/尺寸/拖拽/错误态/生命周期基类，含 autoHeight、lockAspect 开关）、`src/renderer/chart-view.ts`（EChartsBlock 改为继承，仅保留 mount/unmount/onContentResized）、`styles.css`（类名统一为 mf-render-*并新增 svg 尺寸规则）、`src/renderer/reading-view.ts`、`src/live-preview/widget.ts`（回调签名适配）
- **审查结果**：通过（审查 Agent：eslint 4 文件 EXIT=0；grep 无 echarts-render- 残留；echarts 行为等价，3 条等价差异已记录，均不影响现行为）
- **完成时间**：2026-12-09 10:05

### 2. 类型名统一为 RenderDefaults
- **状态**：✅ 已完成
- **变更文件**：`src/live-preview/extension.ts`、`src/live-preview/widget.ts`、`src/main.ts`、`src/renderer/reading-view.ts`（导入改为 fence-block 的 RenderDefaults）、`src/renderer/chart-view.ts`（删除临时别名）
- **审查结果**：通过（审查 Agent：grep 无 EChartsBlockDefaults 残留；eslint 五文件零告警；getDefaults 签名一致，仅改名无行为变化）
- **完成时间**：2026-12-09 10:18

### 4. 暗色自动调色与设置项
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/theme-adapt.ts`（导出 liftTextColor 与 Rgba 类型，echarts 路径行为不变）、`src/svg/dark-adapt.ts`（新增：仅 text/tspan fill，属性/内联/计算样式三级取值）、`src/settings.ts`（adaptSvgColors 默认 true + 开关）、`src/renderer/fence-block.ts`（RenderDefaults 新字段）、`src/main.ts`（传递设置）
- **审查结果**：通过（审查 Agent：浅色主题早退、只改 fill、#0C447C→约 #B8CEE4 对比度 10.3:1；eslint 通过）
- **已知行为**：开关变更对已渲染块需下次渲染生效（值随块构造快照）
- **完成时间**：2026-12-09 10:40

### 5. SVG 渲染块与语言表
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/languages.ts`（新增）、`src/renderer/svg-block.ts`（新增；clone 模板 + 调色、三态尺寸、根元素内联 width/height 移除）、`styles.css`（svg 尺寸规则在 CS1 已加）
- **审查结果**：通过（审查 Agent：三态尺寸、错误态、无漂移、CSS 规则均核对；审查后按提示修正根元素内联 style 覆盖问题）
- **完成时间**：2026-12-09 10:44

### 6. 阅读视图接入
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/create-block.ts`（新增工厂）、`src/renderer/reading-view.ts`（多语言处理器、svg 代码回退、锁等比只写 width）、`src/main.ts`（注册两语言、Set<FenceBlock>、trackBlock）
- **审查结果**：通过（审查 Agent：工厂/回退/写回/生命周期逐项核对，eslint 退出码 0）
- **已知局限**：仅识别反引号围栏（`~~~` 既有局限）；编辑器路径按语言校验，行号漂移时理论上可写错同语言块（既有行为）
- **完成时间**：2026-12-09 10:47

### 7. 实时预览接入
- **状态**：✅ 已完成
- **变更文件**：`src/live-preview/extension.ts`（fenceLanguage 查表、svg 非 SVG 不装饰、类改名）、`src/live-preview/widget.ts`（FenceWidget、按语言定位/写回）、`src/main.ts`（导入改名）
- **审查结果**：通过（审查 Agent：装饰条件、eq 含语言、持久化定位、无旧符号残留，eslint 零告警）
- **已知局限**：svg 自动高度时 estimatedHeight 用 defaultHeight，滚动可能有轻微抖动
- **完成时间**：2026-12-09 10:49

### 3. SVG 解析与安全消毒
- **状态**：✅ 已完成
- **变更文件**：`src/svg/prepare-svg.ts`（新增）：looksLikeSvg（任意顺序 prolog/DOCTYPE 内部子集/`<svg/>`/前缀根）、DOMParser 校验、sanitizeHTMLToDom、harden（blocked 元素、非 SVG 命名空间元素、on*/REMOTE_ATTRS/ping、href 仅 `#`、xml:base、style 与表现属性 url 白名单）、`<style>` 作用域化（注释/字符串感知解析、@media/@supports 递归、@font-face/@keyframes/@import 丢弃、深度上限 16）、宽高比解析、200k 体积上限
- **审查结果**：通过（共 4 轮安全审查）——第 1 轮不通过：desc/title 内嵌 HTML 元素、CSS 黑名单可绕过、`<style>` 全局作用域；第 2 轮通过但指出删除 style 破坏类选择器；改为作用域化后第 3 轮不通过：注释/字符串内 `}` 逃逸、@charset/@import 吞规则、xml:base 检查落空、前缀根失效；第 4 轮确认全部闭合，并补 `ping` 与 CSS 深度上限。本地 node 复跑 7 组逃逸样例：全部限定或整表丢弃
- **已知局限**：`<svg:svg>` 依赖 transplant 重建；`@import` 后会留下空 style 元素（无害）；含反斜杠 CSS 整表丢弃（保守）
- **完成时间**：2026-12-09 11:20

### 8. 文档、版本与收口
- **状态**：✅ 已完成
- **变更文件**：`README.md`（SVG 章节、锁等比、样式作用域、设置项、隐私消毒清单）、`manifest.json`/`package.json`/`versions.json`（1.1.0，三处一致）、`doc/svg-render.md`（本记录）
- **审查结果**：通过（首轮仅 README 隐私清单遗漏 ping 等远程属性；补齐 remote-fetch 属性与 @media/@supports 说明后复审 ✅；版本三处一致、README 与实现逐条相符）
- **完成时间**：2026-12-09 11:22

## 完成总结

- 全部 8 个变更集完成，构建产物 `main.js` 已生成，版本 1.1.0（manifest / package / versions 一致），`npm run build` 与 `npm run lint` 退出码均为 0。
- 新增能力：`svg` 代码块在阅读视图与实时预览渲染；无 `height` 参数时锁等比缩放并只写回 `width=`；有 `height` 时按固定框自由缩放；暗色主题自动提亮 SVG 文字（设置开关 `Adapt SVG colors in dark mode`，默认开）；坏 SVG / 非 SVG 内容分别显示错误卡片与代码块。
- 安全：不经网络、不执行脚本；消毒含命名空间白名单、事件属性、外部引用、SMIL、CSS 外链与全局作用域四层防护，经 4 轮对抗审查闭环。
- 遗留：设置开关对已渲染块在下次渲染生效；`~~~` 围栏不支持尺寸写回（既有局限）；实时预览自动高度时滚动估计用默认高度，可能轻微抖动；消毒器在真实 Obsidian 运行时的行为（`sanitizeHTMLToDom` 对 SVG 树的保留）需人工重载插件验证一次。

## 变更记录：渐变在阅读视图整块不绘制（2026-12-10）

- **现象**：同一个 `svg` 块在实时预览正常，阅读视图里 `fill="url(#id)"` 的渐变/图案整块不上色（纯色描边、文字、网格线均正常），拉伸窗口、Ctrl+滚轮缩放、切换视图均无效；像素采样显示该区域恒等于笔记背景色。
- **定位过程（运行时实测，非静态推断）**：① DOM 完整 —— `defs`、`radialGradient#bgGlow`、5 个 `stop`、`fill="url(#bgGlow)"`、`computed fill = url("#bgGlow")` 全部在位，排除消毒/改写/丢 stop；② 把 `rect` 的 fill 换成纯色能立即上色 —— 证明 `rect` 的绘制通路正常，仅 paint server 不产出颜色；③ 克隆渐变换新 id 后能画，把原 id 的元素移出 `<defs>` 仍不能画，换回原 id 又消失 —— 变量锁定为 **id**；④ `document.querySelectorAll('[id="bgGlow"]').length === 2` —— 定案。
- **根因**：SVG 的 `id` 是文档级全局的。同一篇笔记同时在两个窗格打开时，两份块发布同名 id，`url(#id)` 绑定文档中**第一个**同名元素；若那一份位于隐藏窗格（`display:none` 的标签页/叶子），可见窗格的引用就指向一棵不参与绘制的子树，按规范该元素直接不渲染 —— 所以任何重排、缩放都不会恢复。
- **变更文件**：`src/svg/namespace-ids.ts`（新增：给每个挂载实例的全部 id 追加 `-mfN` 后缀，并同步改写 `url(#id)`、`href="#id"`、`xlink:href="#id"` 以及 `<style>` 内的 `#id` 选择器；未结算的 id 也一并改名，避免后续挂载再次撞名）、`src/renderer/svg-block.ts`（`mount()` 中 clone 之后、append 之前调用）。
- **验证**：`tsc -noEmit -skipLibCheck` 退出 0；`esbuild production` 重新生成 `main.js`（959396 → 960089 字节），产物内可检索到 `querySelectorAll("[id]")` 改写循环与 `\w:.-` 引用正则；`eslint` 对两个改动文件退出 0。双窗格场景需重载插件后人工确认。
- **副作用与边界**：块内 id 不再与源码字面一致（外部 CSS 若用 `#bgGlow` 选择器将失效——但块内样式本就按 `data-mf-svg` 作用域化，外部无法命中，属预期）；每次重挂载（主题切换）会换一次后缀，属于刻意为之，避免复用旧 id。
- **设计契约（2026-12-10 明确）**：**一个 `svg` 块只负责它自己，块间不共享定义**。`<use href="#x">` / `fill="url(#x)"` 指向另一块内的元素不再成立，落地方式是实例级 id 命名空间化，而不是文档约定——这样即使后续有人复制粘贴出同源多块、或多窗格并排，也不会退化回串色/掉色。跨块引用被判定为"极难维护"，不列入支持范围。

## 变更记录：渲染错误诊断（2026-12-10）

- **错误面板**：坏的 SVG 不再只有一行原始文案——显示「SVG 无效」+「第 N 行 · 第 M 列」（从 Chromium parsererror 的 `line L at column C` 提取，并补偿 `trim()` 吃掉的前导空行/列偏移）+ 行号源码并高亮错误行 + 解析器原文弱化展示；无定位信息的错误（空块、缺根、超限、被净化）保持原因+整段源码。
- **非 SVG 内容提示**：```svg 围栏内容不以 `<svg` 开头时，阅读视图的代码块上方与实时预览的代码块（新增轻量 `SourceFallbackWidget`，光标进入即恢复原生编辑）上方显示灰色提示「未识别为 SVG 图，按源码显示」，不再静默。
- **异常兜底**：基类 `safeMount()` 捕获挂载过程中的意外异常（clone/append/调色等）并转为「渲染失败：…」面板，不再穿透成空白或仅源码。
- **验证**：`tsc -noEmit -skipLibCheck`、`esbuild production`、`eslint` 均退出 0；详见 `doc/render-error-diagnostics.md`。


