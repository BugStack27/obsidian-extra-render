---
date: 2026-12-10
description: 把渲染块左上角的单一编辑按钮换成「⋯」操作菜单，并补齐对齐、图注、复制、导出、放大等块级能力
complete: true
---

# 渲染块操作菜单与块级能力 - 任务规划

## 需求概述

当前每个渲染块（`echarts` / `svg`）左上角只有一个铅笔按钮，直接打开分屏编辑器。用户需要更多块级操作：**对齐方式**（显式设置了 `width=` 的块只能靠左，无法居中或靠右）、**复制源码 / 复制为图片**、**导出图片**、**放大预览**、**设置图注**。本变更把铅笔按钮换成一个「⋯」按钮，点击弹出悬浮菜单承载全部操作，并把这些操作的持久化统一落在 fence 参数上。

三个已确认的决策：① 只保留一个「⋯」按钮，编辑也进菜单；② 图注写成 `caption="…"`，显示在块下方并同时作为 `aria-label`；③ 导出图片的背景在每次导出时可选（白底 / 透明 / 跟随主题）。

约束：所有操作必须是本地的（剪贴板、`<a download>`、vault API），不引入任何网络请求；`main.ts` 保持只做生命周期，新逻辑全部拆到 `src/ui/` 与 `src/export/`。

## 需求澄清记录

| 问题 | 结论 |
|------|------|
| 按钮形态 | 只保留一个「⋯」按钮，点击展开完整菜单（编辑源码也在菜单首项）；实时预览中保留双击进编辑器的快捷方式 |
| 图注写法 | `caption="…"`，显示在块下方、随对齐方式对齐，同时作为 contentEl 的 `aria-label`；不使用 `alt` 参数名 |
| 导出/复制的背景 | 每次操作时选择：白底 / 透明 / 跟随当前主题 |
| 附加功能 | 全部采纳：重置尺寸、导出到附件并插入链接、复制 SVG 源码、Alt+点击放大 |
| 菜单文案语言 | 沿用现状英文（`Edit source`、`Copy image`…），不引入中英混排 |

## 关键实现约束（规划期已确认的坑）

1. **导出背景与主题必须解耦**。暗色主题下 echarts 用 `'dark'` 主题实例化、文字是浅色；若直接 `getDataURL` 后铺白底，浅色文字在白底上不可读。因此导出走**离屏重渲染**：白底 → 用无主题（light）的 `echarts.init` + 原始 option 重绘；透明 / 跟随主题 → 用 `'dark'`（暗色时）+ `adaptOptionToDark` 后的 option 重绘。SVG 块同理：白底导出时从 `prepared.template`（未做暗色提亮的原始副本）序列化，另外两种从当前 DOM 序列化。
2. **图注不能放在被测高的元素里**。拖拽结束用 `containerEl.clientHeight` 回写高度，图注若在同一元素内会被算进高度。因此把结构拆成 `figure > (block + caption)`，测高与拖拽全部针对 `block`。
3. **对齐依赖父级满宽**。实时预览的 widget 根节点默认可能被内容撑缩，必须先给 `.mf-render-widget` / `figure` 设 `display:block; width:100%`，`margin-inline:auto` 才会生效。
4. **`caption` 含空格**。现有 `PARAM_RE` 只认 `\d+`，必须换成引号感知的 tokenizer；写回时空格值一律加引号，清除时整条 token 删掉（而不是写成空串）。
5. **写回参数会重建块**。fence 行改变后 widget `eq()` 不再相等、阅读视图重新后处理，块会 remount —— 这是现有 resize 写回就有的行为，菜单操作沿用它即可，不需要额外做内存态同步。

## Requirements

### 1. fence 参数模型扩展（对齐 / 图注 / 引号值）

| 属性 | 值 |
|------|-----|
| **目标** | 重写 `utils/fence-params.ts`：新增引号感知 tokenizer（`key="a b"` 支持 `\"` 转义），`parseFenceParams(info): FenceParams` 返回 `{ width?, height?, align: 'left'\|'center'\|'right', caption: string }`（缺省 `align='left'`、`caption=''`，宽高仍按 `MIN_*` 夹紧）。`serializeFenceParams(info, patch: FenceParamsPatch)` 改为「tokenize → 覆盖/删除指定键 → 重建 info 串」，保留未知 token；`patch` 中 `null` 表示删除该 token（用于重置尺寸与清除图注）。`FenceSize` 保留为 `{width?, height?}` 供编辑器等只需要尺寸的调用方使用 |
| **涉及文件** | src/utils/fence-params.ts、src/live-preview/extension.ts、src/main.ts（仅类型对齐） |
| **验收标准** | `npm run build` 与 `npm run lint` 通过；笔记中写 ```` ```echarts width=600 align=center caption="每周 销量" ```` 能正常解析出三项；写回后未知参数（如自定义 `foo=bar`）不丢失 |
| **依赖** | 无 |

### 2. FenceBlock 结构调整 + 对齐/图注渲染

| 属性 | 值 |
|------|-----|
| **目标** | `FenceBlock` 内部拆成 `containerEl > figure.mf-render-figure[data-align] > (blockEl.mf-render-block + captionEl.mf-render-caption)`：尺寸、拖拽手柄、`fail()` 错误态、内容全挂在 `blockEl`；拖拽测高改读 `blockEl.clientHeight`，`availableWidth()` 改读 `figure.parentElement`。构造入参由 `size: FenceSize` 改为 `params: FenceParams`，挂载时设置 `figure.dataset.align`、渲染 caption（非空时显示，并设 `contentEl.setAttribute('aria-label', caption)`）。`styles.css` 增加：`.mf-render-figure{display:block;width:100%}`、`[data-align=center]{margin-inline:auto}`、`[data-align=right]{margin-inline:auto;margin-right:0}`、`.mf-render-caption`（小字号、`--text-muted`、`margin-top`、按 align 对齐文字），`.mf-render-widget` 补 `display:block;width:100%`，`.mf-render-block` 的上下 `margin` 迁到 figure |
| **涉及文件** | src/renderer/fence-block.ts、src/renderer/create-block.ts、src/renderer/chart-view.ts、src/renderer/svg-block.ts、src/ui/chart-editor-modal.ts、styles.css |
| **验收标准** | 构建与 lint 通过；阅读视图与实时预览中三种对齐均生效且不超出正文宽度；带 caption 的块在下方显示灰字，拖拽回写的高度不含 caption；无 caption 时布局与改动前一致（element 层级变化不影响渲染、错误态、主题刷新） |
| **依赖** | 1 |

### 3. 参数写回泛化 + 图注编辑弹窗

| 属性 | 值 |
|------|-----|
| **目标** | 把两处只为尺寸服务的写回函数泛化为 `persistParams(patch: FenceParamsPatch)`：`reading-view.ts` 的 `persistSize` / `buildFenceLine` 改为接受 patch（编辑器在视图时走 `editor.setLine`，否则 `vault.process`），`widget.ts` 的 `persistSize`/`rewriteFenceLine` 同样改为接受 patch。新增 `src/ui/caption-modal.ts`：单行文本输入 + `Save` / `Remove` 按钮，返回 `string \| null`（null = 删除），供菜单调用 |
| **涉及文件** | src/renderer/reading-view.ts、src/live-preview/widget.ts、src/ui/caption-modal.ts（新增） |
| **验收标准** | 构建与 lint 通过；拖动缩放仍能正常写回宽高；设置/清除 caption 后 fence 行正确更新（清除后无残留 `caption=` 空值） |
| **依赖** | 1、2 |

### 4. 导出与复制图片能力

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/export/image-export.ts`：`ExportBackground = 'white' \| 'transparent' \| 'theme'`、`resolveBackground()`（theme → 读 `--background-primary` 计算色）、`blobFromDataUrl()`、`downloadBlob(name, blob)`、`copyBlobToClipboard(blob)`、`svgToPngBlob(svg: SVGElement, {width, height, pixelRatio, background})`（序列化时补显式 `width`/`height` 与 `xmlns`，经 `Image` + `canvas.toBlob` 栅格化）。`FenceBlock` 增加 `abstract exportPng(opts): Promise<Blob \| null>` 与 `exportSvgSource(): string \| null`（默认 null）。`EChartsBlock`：按 bg 选主题做**离屏重渲染**（`position:fixed; left:-99999px` 的临时 div，尺寸取 `blockEl.clientWidth/Height`，`getDataURL({type:'png',pixelRatio,backgroundColor})`，用完 `dispose`）。`SvgBlock`：`exportPng` 用共享栅格化（白底取为 `prepared.template` 的 clone，其余取当前 DOM 的 svg），`exportSvgSource` 返回带 `xmlns`/`viewBox` 的序列化串 |
| **涉及文件** | src/export/image-export.ts（新增）、src/renderer/fence-block.ts、src/renderer/chart-view.ts、src/renderer/svg-block.ts |
| **验收标准** | 构建与 lint 通过；暗色主题下白底导出的 echarts 图**文字为深色可读**；透明导出边缘无白框；`svg` 块导出的 PNG 与屏幕一致，`exportSvgSource()` 输出可被浏览器直接打开 |
| **依赖** | 2 |

### 5. 放大预览弹窗

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/ui/lightbox-modal.ts`：`Modal` 内按视口计算尺寸（宽 `min(1280, 92vw)`，高按块原始宽高比推导，无高度信息时 `min(760, 78vh)`）重建一个 block（`createBlock` + `track`，走同一主题刷新集合），底部显示 caption（若有），`modalEl` 用 `mf-lightbox-modal` 类；点击遮罩或 `Esc` 关闭，关闭时 `dispose` 并 `untrack`。echarts 图在弹窗内保持可交互（tooltip / dataZoom） |
| **涉及文件** | src/ui/lightbox-modal.ts（新增）、styles.css |
| **验收标准** | 构建与 lint 通过；echarts 与 svg 块均可放大到近满屏且不变形；弹窗内 tooltip 正常；关闭后无残留实例（切主题不报错） |
| **依赖** | 2 |

### 6. 块操作菜单（替换铅笔按钮）

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/ui/block-actions.ts` 替换 `src/ui/edit-button.ts`（删除后者）：在 `blockEl` 右上角创建 `.mf-render-actions`「⋯」按钮，点击 `new Menu()`（`setUseNativeMenu(false)`）在按钮下方弹出。菜单项依次为：`Edit source`（图标 pencil）、分隔线、`Align` 子菜单（`Left`/`Center`/`Right`，`setChecked` 标当前值）、`Set caption…`、分隔线、`Copy source`、`Copy image` 子菜单（`White background`/`Transparent`/`Theme`，2x，走剪贴板）、`Export image…`（打开变更集 7 的弹窗）、`Copy SVG source`（仅 svg 块）、分隔线、`Zoom in`、`Reset size`（写回 `{width:null, height:null}`）。宿主通过一个 `BlockActionsContext` 注入能力：`app / language / source / params / block / persist(patch) / insertBelow(md) / openEditor() / openLightbox()`。`reading-view.ts` 与 `widget.ts` 改为调用 `addBlockActions(el, ctx)`；实时预览保留双击进编辑器，并新增 `Alt+点击` 进放大（`click` 捕获阶段，`ev.altKey`，命中后 `preventDefault`）。每个操作完成给一条 `Notice` 反馈，失败（剪贴板被拒、无活动视图）也给可读提示 |
| **涉及文件** | src/ui/block-actions.ts（新增）、src/ui/edit-button.ts（删除）、src/renderer/reading-view.ts、src/live-preview/widget.ts、styles.css |
| **验收标准** | 构建与 lint 通过；两种视图下「⋯」悬停淡入、菜单定位正确、对齐项显示当前选中态；`Copy source` / `Copy SVG source` / `Reset size` / `Zoom in` / `Alt+点击` 均生效；菜单在窄屏（<600px）不溢出视口 |
| **依赖** | 3、4、5 |

### 7. 导出选项弹窗 + 保存到附件并插入链接

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/ui/export-modal.ts`：选项为 格式（`PNG` / `SVG（仅 svg 块可用）`）、背景（白底/透明/跟随主题）、倍数（1x/2x/3x）、去向（`Download` / `Save to attachments`），底部 `Export` 按钮。`Download` 走 `downloadBlob()`；`Save to attachments` 走 `app.fileManager.getAvailablePathForAttachment(name)` + `vault.createBinary()`，成功后调 `ctx.insertBelow('![[name]]')` 把图片链接插到 fence 块之后一行（`insertBelow` 由宿主实现：阅读视图优先用活动编辑器 `editor.setLine(lineEnd+1, '\n![[..]]' + 原行)`，否则 `vault.process`；实时预览用 `view.dispatch` 在块结束行插入），路径拿不到或插入失败时降级为把 `![[name]]` 复制到剪贴板 + `Notice` |
| **涉及文件** | src/ui/export-modal.ts（新增）、src/ui/block-actions.ts、styles.css |
| **验收标准** | 构建与 lint 通过；PNG/SVG 两种格式、三种背景、三种倍数组合均可导出且文件可正常打开；`Save to attachments` 在附件目录生成长度非零文件并在正文插入可点击的 `![[…]]`；无活动编辑器时仍能插入（直接改文件） |
| **依赖** | 4、6 |

### 8. 文档与版本

| 属性 | 值 |
|------|-----|
| **目标** | `README.md` 增加「Block actions」章节（菜单项清单、`align=` / `caption=` 参数说明、导出背景注意事项、`Alt+点击` 快捷键）；`manifest.json` / `package.json` 版本升到 `1.3.0` 并同步 `versions.json`（仅当用户要发版时执行 bump） |
| **涉及文件** | README.md、manifest.json、package.json、versions.json |
| **验收标准** | README 中的示例 fence 行与实际解析一致；版本号三处一致 |
| **依赖** | 1–7 |

## Complements

### 1. fence 参数模型扩展
- **状态**：✅ 已完成
- **变更文件**：`src/utils/fence-params.ts`（重写：引号感知 tokenizer、`FenceParams`/`BlockAlign`/`FenceParamsPatch`、patch 式 `serializeFenceParams`）
- **审查结果**：通过（证据：`npm run build`、`npm run lint` 均 exit 0；逐个样例跑通解析与写回，未知 token 保留、`caption` 置空删 token、`\"` 转义正常）
- **完成时间**：2026-12-10 10:05

### 2. FenceBlock 结构调整 + 对齐/图注渲染
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/fence-block.ts`（figure/frame/caption 三段结构、`data-align`、`applyParams`）、`create-block.ts`、`chart-view.ts`、`svg-block.ts`、`src/ui/chart-editor-modal.ts`（预览块补默认 params）、`styles.css`（flex 列布局 + caption 样式）
- **审查结果**：通过（证据：build/lint exit 0；确认 flex 交叉轴下 inline width 生效、autoHeight 块 clientHeight 仍为 svg 高度、错误态挂在尺寸框内）
- **完成时间**：2026-12-10 10:05

### 3. 参数写回泛化 + 图注编辑弹窗
- **状态**：✅ 已完成
- **变更文件**：`src/renderer/reading-view.ts`（`persistParams(patch)` + `buildFenceLine` 接 patch）、`src/live-preview/widget.ts`（同）、`src/ui/caption-modal.ts`（新增）
- **审查结果**：通过（证据：build/lint exit 0；`lockAspect` 分支仅写 width，editor 与 vault.process 两路同走 `serializeFenceParams`）
- **完成时间**：2026-12-10 10:05

### 4. 导出与复制图片能力
- **状态**：✅ 已完成
- **变更文件**：`src/export/image-export.ts`（新增：背景解析、base64 解码、下载、剪贴板、`rasterizeSvg`、`serializeSvgDocument`、文件名）、`src/renderer/echarts-setup.ts`（`initChartAs`）、`src/renderer/chart-view.ts`（离屏重渲染 + `animation:false` + `getDataURL`）、`src/renderer/svg-block.ts`（白底取 pristine 模板、`exportSvgSource`）、`src/renderer/fence-block.ts`（`exportPng` 抽象、`exportSvgSource` 默认 null、`frameSize()`）
- **审查结果**：通过（自查 + `npm run build`/`npm run lint` exit 0）。白底分支 `dark=false` 时不套 dark 主题、不跑 `adaptOptionToDark`，因此文字为深色；离屏容器用 `visibility:hidden`（保留布局，`clientWidth` 可用）而非 `display:none`；canvas 按 `pixelRatio` 设尺寸后 `drawImage` 铺满，不会出现内容只占左上角
- **完成时间**：2026-12-10 10:22

### 5. 放大预览弹窗
- **状态**：✅ 已完成
- **变更文件**：`src/ui/lightbox-modal.ts`（新增）、`styles.css`（`.mf-lightbox-modal`）
- **审查结果**：通过（自查 + build/lint exit 0）。按块宽高比算尺寸；svg 无 `height` 时只给宽度保持等比；遮罩关闭判定改为 `!modalEl.contains(target)`（Obsidian 的遮罩是 `.modal-bg` 兄弟节点，`target===containerEl` 恒不成立，首版判断已修正）
- **完成时间**：2026-12-10 10:26

### 6. 块操作菜单
- **状态**：✅ 已完成
- **变更文件**：`src/ui/block-actions.ts`（新增，替换并删除 `src/ui/edit-button.ts`）、`src/renderer/reading-view.ts`、`src/live-preview/widget.ts`（Alt+点击、双击保留）、`src/live-preview/extension.ts` 与 `src/main.ts`（透传 `app`）、`styles.css`（`.mf-render-actions`）
- **审查结果**：通过（自查 + build/lint exit 0）。仅使用 minAppVersion 1.1.0 内的 `Menu`/`MenuItem` API（**未使用 `setSubmenu`**，改为扁平菜单）；有真实指针坐标时走 `showAtMouseEvent` 以复用 Obsidian 的边界翻转，键盘激活时回退 `showAtPosition`；`pointerdown` + `mousedown` 双重 `stopPropagation`，避免实时预览里光标进入块导致 widget 先被销毁
- **完成时间**：2026-12-10 10:30

### 7. 导出选项弹窗 + 保存到附件并插入链接
- **状态**：✅ 已完成（实现与规划有偏离，见下）
- **变更文件**：`src/ui/export-modal.ts`（新增：格式/背景/倍数/去向）、`src/ui/block-actions.ts`（`Copy image…` 与 `Export image…` 共用该弹窗）、`src/renderer/reading-view.ts` + `src/live-preview/widget.ts`（`insertBelow`）
- **偏离说明**：原计划用 `app.fileManager.getAvailablePathForAttachment()`，但该 API 要求 Obsidian ≥ 1.5.7，而 `Setting.setDisabled` 要求 ≥ 1.2.3，触发 `obsidianmd/no-unsupported-api`。为**不抬高 `minAppVersion`**，改为：① 用 `settingEl.hidden` 代替 `setDisabled`；② 自己实现 `resolvePath()`，把图片存到**笔记同目录**并做重名编号（`name 1.png`），不依赖用户的附件目录设置
- **审查结果**：通过（自查 + build/lint exit 0）
- **完成时间**：2026-12-10 10:33

### 8. 文档与版本
- **状态**：✅ 已完成（版本号未升，见下）
- **变更文件**：`README.md`（新增 Layout params / Block actions / 导出背景说明，并把「铅笔按钮」表述全部改为「⋯ 菜单」；Privacy 段补充新增的写文件行为）
- **偏离说明**：按任务书条件「仅当用户要发版时执行 bump」，本次**未**改 `manifest.json` / `package.json` / `versions.json`，版本仍为 1.2.0
- **审查结果**：通过（README 示例 fence 行与解析规则一致）
- **完成时间**：2026-12-10 10:35

### 9. 界面文案国际化（追加，用户 2026-12-10 追加需求）

| 属性 | 值 |
|------|-----|
| **目标** | 插件内**所有自有文案**按 Obsidian 当前语言显示。新增 `src/i18n.ts`：`en` / `zh` 两张表（`as const` 的 EN 作为 key 的真值来源，`Record<MessageKey, string>` 约束 ZH 不漏项）、`t(key, vars?)` 支持 `{name}` 占位、`detectLocale()` 用 `moment.locale()` 判定（`zh*` → 中文）。覆盖菜单、四个弹窗、全部 Notice、三个设置项、图表/SVG 解析错误提示，以及拖拽手柄与按钮的 aria-label |
| **涉及文件** | `src/i18n.ts`（新增）、`src/ui/block-actions.ts`、`caption-modal.ts`、`export-modal.ts`、`chart-editor-modal.ts`、`lightbox-modal.ts`、`editor-bridge.ts`、`file-bridge.ts`、`src/renderer/fence-block.ts`、`reading-view.ts`、`options-parser.ts`、`svg/prepare-svg.ts`、`src/settings.ts`、`src/main.ts`、`README.md` |
| **验收标准** | build/lint 通过；中文语言环境下菜单/弹窗/通知/设置/错误提示全为中文；切回英文环境下全为英文 |

- **状态**：✅ 已完成
- **变更文件**：见上
- **审查结果**：通过（`npm run build`、`npm run lint` 均 exit 0；`grep` 复查 src 内已无硬编码的 `Notice('…')` / `setTitle('…')` / `setName('…')` / `text: '…'` 字面量）
- **实现取舍**：`getLanguage()` 是官方 API 但要 Obsidian ≥ 1.8.7，会触发 `obsidianmd/no-unsupported-api`；`localStorage.getItem('language')` 会触发 `obsidianmd/prefer-get-language` 警告。因此只用 `moment.locale()`（Obsidian 启动时按其语言设置喂给 moment，本机 localStorage 中 `language=zh`，`moment.locale()` 返回 `zh-cn`）
- **未做**：繁体中文（`zh-TW` 用户看到简体）；文案切换需重启 Obsidian（语言设置本身要求重启）
- **完成时间**：2026-12-10 10:26

### 10. 试用反馈修正（追加，用户 2026-12-10 10:44）

| 属性 | 值 |
|------|-----|
| **目标** | ① 对齐/尺寸/图注操作**即时可见**，不再依赖写回后重新渲染；② 图注改为**代码块下方的一行普通 markdown**，不再占用 fence 参数；③ 新增设置项决定是否接管 Obsidian 自带的块边框 |
| **涉及文件** | `src/utils/fence-params.ts`（`mergeFenceParams`、移除 `caption`）、`src/renderer/fence-block.ts`（`applyParams` 增加尺寸、移除 caption 元素）、`src/ui/block-actions.ts`（`getParams` 读实时状态、图注改为插入正文）、`src/ui/caption-modal.ts`（重写为「取消 / 插入」）、`src/renderer/reading-view.ts`、`src/live-preview/widget.ts`、`src/settings.ts`、`src/main.ts`、`src/i18n.ts`、`styles.css`、`README.md` |
| **验收标准** | build/lint 通过；点对齐后块立即变化且再开菜单勾选已更新；「在下方添加图注」在代码块下方插入一行正文并把光标移到行尾；设置里关掉「接管 Obsidian 自带的块边框」后 hover 恢复原生满宽阴影 |

- **① 根因（两条都成立）**：a. 菜单里的勾选读的是 `addBlockActions` 创建时捕获的 `params`，块不重建就一直是旧值 → 改为 `getParams: () => block.currentParams`；b. 参数写回只在**源码模式**下经编辑器生效，阅读模式里 `view.editor` 存在但文件并没有落盘，于是既不重渲染也读不到新值 → 写回前先 `mergeFenceParams` + `block.applyParams()` 本地应用，并在编辑器分支加 `view.getMode() === 'source'` 守卫。
- **② 图注**：`caption` 从 `FenceParams` / `FenceParamsPatch` / tokenizer 解析 / `FenceBlock` 渲染中整体移除；菜单项改为「在下方添加图注…」，复用已有的 `insertBelow()` 插入一行正文（并在 `view.dispatch` / `editor.setCursor` 里把光标移到行尾）。
- **③ 边框来源（两次定位）**：第一版猜测宿主是 `.cm-embed-block` 并直接 `box-shadow:none`，**无效**——宿主元素名在实时预览里并不固定。查 `obsidian.asar` 得到真正来源：`.cm-embed-block:hover{box-shadow:var(--embed-block-shadow-hover)}`，而 `--embed-block-shadow-hover: 0 0 0 1px var(--background-modifier-border), inset ...`，即**无模糊的 1px 硬边环**（与截图完全吻合：硬边 + `border-radius` + `overflow:hidden`）。最终做法：不猜宿主元素，改为在 `<body>` 上按 hover 反制变量 —— `body.mf-hide-embed-frame:has(.mf-render-host:hover){--embed-block-shadow-hover:none}`，变量向下继承到宿主即失效，且只在悬停本插件块时生效，不影响表格/图片等其它嵌入块的环。设置项 `hideBlockFrame`（默认开）由 `applyDisplaySettings()` 加/去 body 类，`onunload` 移除。
- **状态**：✅ 已完成
- **审查结果**：通过（`npm run build`、`npm run lint` 均 exit 0）
- **完成时间**：2026-12-10 10:52

### 11. 重置尺寸回到「首次打开时的尺寸」（追加修复）

- **现象**：菜单里「重置尺寸」不是回到设置里的默认值，而是回到笔记本次打开时的尺寸。
- **根因**：`FenceBlock.applySize()` 读的是 `this.options.params`——构造时冻结的那份对象；而菜单操作走 `applyParams()` 只替换 `this.params`。于是重新算尺寸时用的永远是初值。
- **修法**：① `applySize()` 改读 `this.params`；② 拖拽结束（`onPointerUp`）把新宽高同步进 `this.params`，否则拖过尺寸后再点对齐会把块弹回拖拽前的宽度（同一根因的另一个表现）。
- **状态**：✅ 已完成；`npm run build` / `npm run lint` exit 0

### 12. 边框接管改为「非 hover 触发」（追加修复）

- **现象**：正常悬停块上时边框已消失，但把鼠标移到 Obsidian 自带的「编辑这个区块」按钮上，边框又出现。
- **根因**：上一版用 `body:has(.mf-render-host:hover)` 触发变量反制，而那个按钮挂在**同一个 `.cm-embed-block` 内但在插件块之外**，悬停它时本插件块不是 `:hover`，条件失配。
- **修法**：改成**静态**设置变量（不依赖 hover）——`body.mf-hide-embed-frame .cm-embed-block:has(.mf-render-host){--embed-block-shadow-hover:none}`；再加一层面板级兜底 `body.mf-hide-embed-frame .workspace-leaf-content:has(.mf-render-host) .cm-embed-block{...}`，用于宿主关系不成立的情况（代价：同一面板内其它嵌入块的 hover 环也一并不显示）；原 hover 规则保留为最后一层。
- **关于「官方方案」**：Obsidian 没有提供操作嵌入块外框的 API，`--embed-block-shadow-hover` 就是生态里公认的钩子（Minimal 主题直接把它设为 `none`），所以只能走变量覆盖。
- **状态**：✅ 已完成

### 13. 隐藏 Obsidian 自带的块编辑按钮（追加）

| 属性 | 值 |
|------|-----|
| **目标** | 插件已有「⋯」菜单（含 Edit source），Obsidian 那个 `</>` 「编辑这个区块」按钮是重复入口，随「接管」开关一起隐藏 |
| **涉及文件** | `styles.css`（`body.mf-hide-embed-frame .cm-embed-block:has(.mf-render-host) .edit-block-button, .embed-actions { display: none !important }`）、`src/i18n.ts`（设置项改名为「接管 Obsidian 自带的块外框」，描述同时覆盖边框与按钮）、`README.md` |
| **验收标准** | 接管开启时，hover 块只见插件自己的虚线框与左上角「⋯」，右上角无 `</>` 按钮；关闭后两者恢复 |

- **状态**：✅ 已完成（build/lint exit 0）
- **备注**：类名 `edit-block-button` / `embed-actions` 由 `obsidian.asar` 中 `addAction("edit-block-button")` 与 `.cm-embed-block:hover .embed-actions{opacity:1}` 确认；没有单独开关，复用 `hideBlockFrame`
- **完成时间**：2026-12-10 11:02

### 14. 图注改为「块内渲染 + 原地编辑」（参照 gogoga-image）

| 属性 | 值 |
|------|-----|
| **背景** | 用户指出正文式图注不好用，要求参照 `gogoga-image` 的做法 |
| **参照结论** | gogoga 的图注：文本存在块元数据 `meta.cap`（回退到图片 alt），渲染成 `figure` 内的 `div.ggi-cap`（`text-align:center`、`--text-muted`、`--font-smaller`），`cursor: text`，**点一下直接变输入框**（`.ggi-cap-input`）在原地改；无图注时不渲染该元素 |
| **目标** | 恢复 `caption="…"` 参数（相当于图片 alt），渲染在 figure 内块的**下方**居中灰字；点击图注原地变输入框，Enter/失焦保存、Esc 放弃；「⋯」菜单的「设置图注…」直接聚焦该输入框（无图注时也可用）。删除上一版的正文段落插入与 `caption-modal.ts` |
| **涉及文件** | `src/utils/fence-params.ts`（恢复 caption 的解析/写回/合并）、`src/renderer/fence-block.ts`（`captionEl`、`renderCaption`、`editCaption`、`onCaptionCommit` 回调）、`src/renderer/reading-view.ts` 与 `src/live-preview/widget.ts`（统一 `persistPatch` 并接回调）、`src/ui/block-actions.ts`、`src/ui/caption-modal.ts`（删除）、`src/i18n.ts`、`styles.css`、`README.md` |
| **实现要点** | 图注点击必须 `stopPropagation('pointerdown'/'mousedown'/'click')`，否则实时预览会把光标移进块、widget 被换回源码，编辑框当场消失；`applyParams` 在输入框存在时跳过重渲染，避免写回触发的刷新把输入框顶掉 |
| **验收标准** | 点击图注 → 变输入框，Enter/点空白保存并写回 fence；Esc 放弃；无图注时菜单「设置图注…」可唤起；图注居中灰字、跟随块换行；放大弹窗标题用图注 |
| **状态**：✅ 已完成（build/lint exit 0）
- **完成时间**：2026-12-10 11:07

### 15. 借鉴 gogoga-image 的三项增强（用户 2026-12-10 11:13 确认）

| 属性 | 值 |
|------|-----|
| **背景** | 用户要求参考 `gogoga-image` 源码找可借鉴设计；澄清后**不做原生右键菜单**，三项功能全部收进「⋯」菜单 |
| **参照依据** | 拆其 bundle（保留 `// src/*.ts` 边界，63 模块）后确认：`core/image-viewer.ts`（`fitScale`/`clampView`/`wheelFactor`/`toggleView`/`navKey`）、`core/png-meta.ts`（自写 CRC32 + PNG `iTXt`/`tEXt` 读写）、菜单里有 `sizeS/M/L` 与 `ratioOrig/ratioFree` |
| **① 尺寸预设 + 锁比例** | `WIDTH_PRESETS = [400,600,800]` 三个菜单项（当前宽度打勾）+ `Lock aspect ratio` 开关；新参数 `ratio=lock`（`FenceParams.lockRatio`），拖拽时按 `DragState.aspect` 只改宽、高度跟随；关闭时删除 token 而非写 `ratio=free` |
| **② PNG 内嵌图源** | 新增 `src/export/png-meta.ts`（CRC32 + 未压缩 UTF-8 `iTXt`，插在 `IEND` 前，>100k 字符跳过）；`ExportModal.withSource()` 只作用于下载 / 存附件（剪贴板不写以免图变大），payload 为 `{v,generator,language,params,source}` |
| **③ 灯箱缩放平移** | `LightboxModal` 重写为 viewport + stage 变换：`Ctrl/Cmd+滚轮`（含捏合）以指针为锚缩放（1–6x）、`Alt+拖动` / 中键 / 空白处拖动平移、双击在 fit 与 2x 间切换、`clampView` 保证内容不被拖丢；块仍是活 widget，未缩放时图表交互照常 |
| **交互取舍** | 缩放用 `Ctrl/Cmd+滚轮`、平移用 `Alt+拖动`，是为了不抢 echarts 自己的 `dataZoom`（滚轮缩放 + 拖动框选）；普通滚轮与拖动仍归图表 |
| **涉及文件** | `src/utils/fence-params.ts`、`src/renderer/fence-block.ts`、`src/ui/block-actions.ts`、`src/ui/lightbox-modal.ts`、`src/ui/export-modal.ts`、`src/export/png-meta.ts`（新增）、`src/i18n.ts`、`styles.css`、`README.md` |
| **验收标准** | build/lint 通过；三个宽度档与勾选态正确、锁比例后拖拽不变形且写回 `ratio=lock`；下载的 PNG 能被 `pngcheck`/看图软件正常打开且含 `iTXt`；灯箱内缩放锚点正确、平移有边界、双击复位 |
| **状态** | ✅ 已完成（`npm run build` / `npm run lint` exit 0） |
| **完成时间** | 2026-12-10 11:18 |

### 16. 图注离图太远：收紧 ECharts 默认 grid（追加，用户 2026-12-10 11:22）

- **现象**：`echarts` 块的图注与 X 轴标签之间空出一大截；`svg` 块正常。
- **根因**：不是我们的 CSS。ECharts 默认 `grid` 为 `left/right: 10%`、`top/bottom: 60`，这 60px 画在 **canvas 内部**，所以块高虽然正确，画布下方有一段什么都没有的区域，图注（`margin-top: 8px`）接着它就显远。调 margin 无法消除，只能改 `grid`。
- **修法**：新增 `src/renderer/chart-layout.ts` 的 `withDefaultGrid()`——仅当 option **没有自带 `grid`** 时注入 `{left:12,right:16,top:12,bottom:8,containLabel:true}`；有 `title` 时 `top:48`，`legend.bottom` 有值时 `bottom:40`，有 `dataZoom` slider 时 `bottom:52`。解析后立刻落到 `this.option`，渲染与导出共用同一份（否则导出图仍是旧留白）。
- **开关（已改为按块，见变更集 17）**：最初做成全局设置项 `compactGrid`，用户指出「有的图要紧凑、有的不要」，遂改为 fence 参数 `grid=compact\|loose`（默认 compact），菜单勾选项按块切换，全局设置项与 `refreshBlocks()` 一并删除。
- **效果**：轴标签到图注的间距由「60px 画布留白 + 8px margin」变为「8px + 8px」，同时绘图区在同等块高下变大。
- **状态**：✅ 已完成（build/lint exit 0）

### 17. 紧凑布局从全局设置改为按块参数（追加，用户 2026-12-10 11:25）

- **原因**：紧凑与否是单张图的表达选择，不该由全局开关决定。
- **做法**：`FenceParams` 增加 `grid: 'compact' | 'loose'`（默认 `compact`）；解析 `grid=` token，`mergeFenceParams`/`serializeFenceParams` 支持该键；`EChartsBlock.mount()` 按 `this.params.grid` 决定是否套 `withDefaultGrid()`。菜单新增 **紧凑布局** 复选项（仅 echarts 块），取消勾选写 `grid=loose`，重新勾选删除该 token（因为 compact 是默认，不留冗余参数）。
- **连带**：`widget.eq()` 增加 `grid` 比较，否则改这一项后实时预览不会重建块；删除设置项 `compactGrid` 与 `RenderDefaults.compactGrid`、`main.refreshBlocks()`。
- **状态**：✅ 已完成（build/lint exit 0）

### 18. 紧凑布局点了不生效（追加修复）

- **现象**：切换「紧凑布局」后 fence 行已写入 `grid=loose`，但画面不变，必须关闭笔记再打开。
- **根因**：`grid` 决定的是 **option 的构造**（`withDefaultGrid`），而 `applyParams()` 只把尺寸/对齐/图注应用到活着的 DOM 上，碰不到已经建好的 canvas；写回 fence 行之后能否重渲染取决于视图（阅读视图不保证重跑 post-processor），于是只能靠关开笔记。
- **修法**：`FenceBlock` 新增保护钩子 `needsRemount(prev, next)`（默认 false），`applyParams()` 在参数变化命中它时直接 `unmount() + mount()` 就地重建内容；`EChartsBlock` 覆写为 `prev.grid !== next.grid`。这样两种视图都能即时生效，且不依赖外部重渲染。
- **状态**：✅ 已完成（build/lint exit 0）

### 19. 菜单整合为二级菜单（2026-12-11 追加）

- **背景**：扁平菜单最多 17 项，用户要求把次要操作收进二级菜单。
- **做法**：优先用运行时的 `MenuItem.setSubmenu()` 生成悬浮子菜单（公开 typings 未声明，但 obsidian.asar 运行时内置、官方菜单同款；内置右箭头与 hover 展开，父菜单保持展开）。运行时缺失该方法的旧/新版本回退为「点击分组项 → 在激活位置弹出独立 `Menu`」（`openSubmenu`）。顶层只留 `Edit source` / `Zoom in` / `Set caption…`；`Layout`（对齐、紧凑布局）、`Size`（宽度预设、锁比例、重置尺寸）、`Data`（仅声明 data= 的 echarts 块：数据映射、打开数据源）、`Copy & export`（复制源码、复制为图片、导出图片、复制 SVG 源码）。新增 i18n 键 `menu.layout` / `menu.size` / `menu.data` / `menu.copyExport`。
- **边界**：正常路径为 hover 展开且父菜单不消失；回退路径才是点击后在点击处展开独立菜单（带 ` ▸` 后缀标记）。
- **状态**：✅ 已完成（`npm run build` / `npm run lint` exit 0；运行期菜单交互需用户重载插件自测）

### 20. 删除块（2026-12-11 追加）

- **背景**：用户要求在块操作菜单增加删除项。
- **做法**：新增 `ConfirmDeleteModal`（`src/ui/`，Obsidian 标准 `modal-button-container`，删除按钮 `mod-warning`）；菜单底部加红色 warning 项 `Delete block…`（trash 图标）。宿主经 `BlockActionsContext.deleteBlock` 注入：实时预览用 `findBlockLine` + `findClosingFenceLine` 定位，一次 CM dispatch 删除整个围栏块并吞掉闭合围栏后的换行（可撤销）；阅读视图优先走同源模式编辑器（可撤销），否则 `vault.process` 删文件行（不可撤销，故所有视图删除前都先确认）。
- **安全校验**：删除前校验目标行仍属于该块（`findFenceLines` / 围栏语言匹配），失配提示 Block moved 且不删除。
- **边界**：阅读视图的文件删除不可撤销（已由确认弹窗兜底）；删除后实时预览由 CM 事务自然移除 widget。
- **状态**：✅ 已完成（`npm run build` / `npm run lint` exit 0；运行期交互需用户重载插件自测）

### 21. 剪切块（2026-12-17 追加）

| 属性 | 值 |
|------|-----|
| **目标** | 在块操作菜单**顶层**（`Copy & export` 与 `Delete block…` 之间）新增 `Cut block`（中文 `剪切块`，剪刀图标）：一键把整个围栏代码块（围栏行含参数、正文、闭合围栏）写入剪贴板，写入成功后再删除原位置的整个围栏块；用户随后直接粘贴（Ctrl/⌘+V）即可在别处还原同样的渲染块。剪贴板写入失败时不删除原块 |
| **涉及文件** | src/ui/block-actions.ts、src/renderer/reading-view.ts、src/live-preview/widget.ts、src/live-preview/fence-locate.ts、src/i18n.ts、scripts/check-cut-block.mjs（新增）、README.md |
| **可观察行为** | 任意渲染块的 ⋯ → 剪切块（一级菜单项）：原围栏块从笔记消失，剪贴板文本为从原围栏行（含 width/align/caption/data= 等参数）到闭合围栏的完整代码块；在别处粘贴后重新渲染为同参数块。剪贴板被拒时提示「复制代码块失败，原内容未删除。」且原块保持不动 |
| **验证层级** | A 纯逻辑探针（`planFenceCut` 剪贴板文本与删除区间、粘贴还原）+ D 用户人工验收（菜单点击、系统剪贴板、两种视图） |
| **验证入口** | `node scripts/check-cut-block.mjs` 输出 PASS；`npm run build` 与 `npm run lint` exit 0 |
| **反事实要求** | n/a（新功能） |
| **不够格的情形** | 未断言剪贴板文本包含带参数的原始围栏行；或剪贴板写入失败时仍删除了原块 |
| **依赖** | 无（复用 `deleteBlock` 的删除路径） |

- **状态**：✅ 已完成（2026-12-17）
- **变更文件**：`src/ui/block-actions.ts`（`BlockActionsContext.cutBlock`、顶层菜单项 `Cut block`）、`src/live-preview/fence-locate.ts`（`readFenceBlock`）、`src/renderer/reading-view.ts`（`cutBlock`，并由 `deleteBlock` 提取 `removeBlock` 复用）、`src/live-preview/widget.ts`（`cutBlockAt`）、`src/i18n.ts`、`scripts/check-cut-block.mjs`（新增）、`README.md`
- **反馈处理**：初版把剪切放在「复制与导出」子菜单，用户打回「剪切隐藏在复制里面，很隐晦，设置为一级菜单」→ 已移到顶层（`Copy & export` 之后、分隔线与 `Delete block…` 之前），同步更新 README、案例笔记与本记录
- **验证证据**：`node scripts/check-cut-block.mjs` → 首行 `PASS`、`OK: 12 cut-block checks`；`npm run build`、`npm run lint` exit 0；项目原有 9 个 `scripts/check-*.mjs` 全部 OK
- **反事实对照**：n/a（新功能）
- **审查方式**：主 Agent 自审（L1，未启动独立审查）
- **已知妥协**：运行期交互（菜单点击、系统剪贴板、两种视图下的删除与撤销）未自动化验证，需用户重载插件人工验收；阅读视图非源码路径的 `vault.process` 删除不可撤销，但剪贴板保留整块可粘贴还原 ｜ 触发条件：用户反馈剪切后无法粘贴还原时回头排查
- **完成时间**：2026-12-17

### 遗留事项1. **未做运行期验证**：交付按惯例停在「build + lint 通过、`main.js` 已更新」，实际交互（菜单定位、导出图片观感、附件插入位置）需用户重载插件后自测。
2. **左上角按钮仍可能压住 echarts 标题**：位置与尺寸沿用了此前定稿的 `top/left: 2px; 24×24`（更早的「角标悬出块外」方案因实时预览的 `contain: paint` 裁切已被否决），本次未改动该决策。
3. ~~**路径写死为笔记同目录**~~：已在 [replace-with-image](replace-with-image.md) 中解决——导出/原地替换在 Obsidian ≥ 1.5.7 用 `requireApiVersion` 守卫调用 `getAvailablePathForAttachment` 跟随附件目录设置，旧版本回退笔记同目录。


