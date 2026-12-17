---
date: 2026-12-17
description: 块菜单新增「原地替换为图片」并遵循 Obsidian 附件目录设置，PNG 元数据补全全部围栏参数，并支持右键图片还原为代码块
task_type: feature
risk_level: L1
complete: true
---

# 原地替换为图片与还原为代码块 - 任务规划

## 需求概述

发布文章类插件往往不识别渲染后的代码块，只识别图片。需要给渲染块（echarts / svg / qr）一个选择：把代码块**原地替换**为图片链接 `![[…]]`，图片保存位置跟随 Obsidian 的附件目录配置。当前导出 PNG 已在 `iTXt` 块 `content-extra-render` 中写入源码与部分围栏参数，但缺少 `data=` 与布局开关；本次补全元数据，并给带该元数据的图片提供右键选项「还原为代码块」，把图片链接还原成完整围栏块。

默认取舍（按 2026-12-17 打回意见修订）：① 替换通过现有导出弹窗完成，新增去向「原地替换为图片」，PNG 专属（SVG 无法携带元数据）；② 还原入口为笔记内右键图片（阅读视图 + 实时预览），菜单项**追加到 Obsidian 原生菜单**（实时预览走 `editor-menu` 事件；阅读视图走 `Menu.forEvent` 合并同事件菜单；Obsidian < 1.6.0 才回退独立菜单）；③ 还原成功后删除图片文件（`fileManager.trashFile` 遵循 Obsidian 删除设置，旧版本回退 `vault.trash`），若图片仍被其他位置引用则保留并提示；④ Obsidian ≥ 1.5.7 用 `getAvailablePathForAttachment` 跟随附件目录配置，旧版本回退到笔记同目录；⑤ 既有「保存到附件」同走该 API，消除旧文档遗留的路径写死问题（P9）。

## Requirements

### 1. PNG 块元数据补全与读取

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/export/block-meta.ts`：`buildBlockMeta(language, params, source)` 写入全部围栏参数（width/height/align/caption/lockRatio/grid/legend/labels/zoom/data），`parseBlockMeta(text)` 容错解析（兼容旧图缺少新字段，按默认值补齐），`fenceBlockFromMeta(meta)` 重建完整围栏块（含 `ratio=lock` 正确写法；源码含反引号时自动加长围栏）。`src/export/png-meta.ts` 新增 `readPngText(buffer, keyword)` 读取未压缩 `iTXt`。`export-modal.ts` 的 `withSource` 改用 `buildBlockMeta` |
| **涉及文件** | src/export/block-meta.ts（新增）、src/export/png-meta.ts、src/ui/export-modal.ts |
| **可观察行为** | 导出的 PNG `iTXt.content-extra-render` 含语言、全部参数与源码；用 `readPngText` + `parseBlockMeta` + `fenceBlockFromMeta` 能把图片还原为与导出前语义一致的围栏块（含 `data=`、`caption="…"`、`ratio=lock` 等）；旧版只含 5 个参数的 PNG 也能还原（缺省字段回落默认） |
| **验证层级** | A 纯逻辑探针 |
| **验证入口** | `node scripts/check-replace-image.mjs` 首行 `PASS`；`npm run build` 与 `npm run lint` exit 0 |
| **反事实要求** | n/a（新功能） |
| **不够格的情形** | 未断言 `ratio=lock` / `data=` / 带空格与引号的 caption 往返一致；或仅检查 JSON 非空 |
| **依赖** | 无 |

### 2. 原地替换为图片（跟随 Obsidian 附件配置）

| 属性 | 值 |
|------|-----|
| **目标** | 新增 `src/export/attachment-path.ts`：`resolveAttachmentPath(app, filename, sourcePath)` 在 `requireApiVersion('1.5.7')` 下调用 `fileManager.getAvailablePathForAttachment`，否则回退旧的笔记同目录去重逻辑。`ExportDestination` 增加 `replace`；导出弹窗去向新增「原地替换为图片」，选中时强制 PNG（隐藏格式行）；`deliver` 对 `replace` 先保存 PNG（带元数据）再调用宿主 `replaceBlock('![[path]]')`，`pixelRatio>1` 时用 `![[path|显示宽度]]` 保持笔记内显示尺寸。`BlockActionsContext` 增加 `replaceBlock`，菜单新增顶层「原地替换为图片…」（csv 不显示）。实时预览 `widget.ts` 新增 `replaceBlockAt`（`view.dispatch` 替换整个围栏区间，可撤销）；阅读视图 `reading-view.ts` 新增 `replaceBlock`（活动源码编辑器优先 `replaceRange`，否则 `vault.process` 替换行区间）。既有 `attachment` 去向改用 `resolveAttachmentPath`；补充 i18n 中英文案 |
| **涉及文件** | src/export/attachment-path.ts（新增）、src/ui/export-modal.ts、src/ui/block-actions.ts、src/live-preview/widget.ts、src/renderer/reading-view.ts、src/i18n.ts |
| **可观察行为** | 任意非 csv 块的 `⋯ → 原地替换为图片…` 打开导出弹窗并预选该去向；确认后 PNG 按 Obsidian 附件目录设置落盘，笔记原位置变为 `![[…]]` 图片链接，原围栏块消失；实时预览可用 Ctrl/⌘+Z 撤销；块移动/无法定位时提示失败且不写入错误改动 |
| **验证层级** | A 纯逻辑探针（替换区间与还原文本）+ D 用户人工验收（弹窗交互、附件目录落盘、两种视图替换） |
| **验证入口** | `node scripts/check-replace-image.mjs` 覆盖替换区间/链接生成；`npm run build` 与 `npm run lint` exit 0 |
| **反事实要求** | n/a（新功能） |
| **不够格的情形** | 未断言旧块被完整替换（围栏起止行都被覆盖）；或选中 replace 去向时仍可能导出无元数据的 SVG |
| **依赖** | 1 |

### 3. 右键图片还原为代码块

| 属性 | 值 |
|------|-----|
| **目标** | 新增纯逻辑 `src/restore/embed-locate.ts`：`findEmbedOccurrences(text)` 识别 `![[…]]` 与 `![]()` 两种图片嵌入并给出偏移与行号，`pickNearestOccurrence(list, line)` 就近选取；`replaceOccurrence` 拼接还原文本。新增 `src/restore/image-restore.ts`：解析嵌入目标 PNG、带 mtime 缓存读取并解析元数据；阅读视图 post-processor 与实时预览 CM 扩展（`src/live-preview/image-restore-extension.ts`，MutationObserver 扫描 `.internal-embed`）为可还原图片打标；右键菜单**追加到 Obsidian 原生菜单**——实时预览由 capture 阶段 `contextmenu` 仅记录命中元素、在 `workspace` 的 `editor-menu` 事件里 `addItem`，阅读视图在 `requireApiVersion('1.6.0')` 下调用 `Menu.forEvent(ev).addItem` 合并同事件菜单（旧版本回退独立菜单）；点击后用 `fenceBlockFromMeta` 重建围栏块，实时预览按 `posAtDOM/posAtCoords` 定位就近嵌入并 `view.dispatch`，阅读视图优先活动源码编辑器否则 `vault.process`；还原成功后检查笔记剩余嵌入与 `metadataCache.resolvedLinks`，未被其他位置引用则用 `fileManager.trashFile`（≥1.6.6）/ `vault.trash` 删除图片，否则保留并提示。`main.ts` 注册上述能力；补 i18n 文案 |
| **涉及文件** | src/restore/embed-locate.ts（新增）、src/restore/image-restore.ts（新增）、src/live-preview/image-restore-extension.ts（新增）、src/main.ts、src/i18n.ts |
| **可观察行为** | 在笔记中右键带元数据的嵌入 PNG（阅读视图或实时预览）：Obsidian 原生菜单保留原有项并多出「还原为代码块」，点击后该图片链接原地变回完整围栏代码块并重新渲染，未被其他位置引用时图片文件被移入回收站/删除；普通图片右键行为不变；不带元数据的 PNG 不出现该项；实时预览中可撤销 |
| **验证层级** | A 纯逻辑探针（嵌入定位/替换/元数据解析）+ D 用户人工验收（右键菜单、两种视图还原） |
| **验证入口** | `node scripts/check-replace-image.mjs` 覆盖 wiki/markdown 嵌入定位与还原结果；`npm run build` 与 `npm run lint` exit 0 |
| **反事实要求** | n/a（新功能） |
| **不够格的情形** | 未断言普通图片不会被误标/误接管原生菜单；或未断言还原文本与原始围栏参数一致 |
| **依赖** | 1 |

## Complements

### 1. PNG 块元数据补全与读取
- **状态**：✅ 已完成
- **变更文件**：`src/export/block-meta.ts`（新增：`buildBlockMeta`/`parseBlockMeta`/`fenceBlockFromMeta`/`embedLink`）、`src/export/png-meta.ts`（新增 `readPngText` 与 iTXt 解码）、`src/ui/export-modal.ts`（`withSource` 改用 `buildBlockMeta`）
- **验证证据**：`verify-summary.txt` → `LOGIC: PASS (node scripts/check-replace-image.mjs -> PASS / OK: 38 replace-image checks)`；断言覆盖全参数往返（含 `ratio=lock`、`data=`、带引号 caption）、旧版 5 字段元数据回落默认、正文含反引号时加长围栏、PNG iTXt UTF-8 读写
- **反事实对照**：n/a（新功能）
- **审查方式**：主 Agent 自审（L1）
- **已知妥协**：元数据版本仍写 `v: 1`（只追加 `params` 字段，解析端对缺省字段容错）；iTXt 仅写未压缩且源码超 10 万字符时不写入元数据，此类图片不可还原 ｜ 触发条件：用户反馈超大源码导出后无法还原时回头处理
- **完成时间**：2026-12-17 14:22

### 2. 原地替换为图片（跟随 Obsidian 附件配置）
- **状态**：✅ 已完成
- **变更文件**：`src/export/attachment-path.ts`（新增：`requireApiVersion('1.5.7')` 守卫下调用 `getAvailablePathForAttachment`，旧版回退笔记同目录去重）、`src/ui/export-modal.ts`（`replace` 去向、强制 PNG、附件目录解析、宽度别名嵌入链接）、`src/ui/block-actions.ts`（顶层「原地替换为图片…」，csv 不显示）、`src/live-preview/widget.ts`（`replaceBlockAt`）、`src/renderer/reading-view.ts`（`replaceBlock`）、`src/i18n.ts`
- **验证证据**：`verify-summary.txt` → `COMPILE: PASS`、`LINT: PASS`、`LOGIC: PASS`（`embedLink` 1x/高分屏宽度别名与替换区间由探针覆盖）；`REGRESSION: PASS`
- **反事实对照**：n/a（新功能）
- **审查方式**：主 Agent 自审（L1）
- **已知妥协**：弹窗交互、附件目录落盘、两视图替换与撤销需用户在 Obsidian 中人工验收；若块在弹窗确认期间被移动，PNG 已写入附件目录但笔记不改动（提示「块位置已变动」）；Obsidian < 1.5.7 回退到笔记同目录保存 ｜ 触发条件：用户反馈附件位置或替换结果不符时回头排查
- **完成时间**：2026-12-17 14:22

### 3. 右键图片还原为代码块
- **状态**：✅ 已完成
- **变更文件**：`src/restore/embed-locate.ts`（新增：原文嵌入定位、就近选取、替换）、`src/restore/image-restore.ts`（新增：PNG 元数据缓存、两视图打标、捕获阶段 contextmenu 接管、还原写入）、`src/live-preview/image-restore-extension.ts`（新增：CM ViewPlugin + MutationObserver 扫描 `.internal-embed`）、`src/main.ts`（注册 post-processor / 右键监听 / 编辑器扩展）、`src/i18n.ts`
- **验证证据**：`verify-summary.txt` → `LOGIC: PASS`（wiki 嵌入、宽度别名、Markdown 图片、尖括号路径、远程与普通链接忽略、多处嵌入就近替换均由 `check-replace-image.mjs` 断言）；`COMPILE: PASS`、`LINT: PASS`
- **反事实对照**：n/a（新功能）
- **审查方式**：主 Agent 自审（L1）
- **已知妥协**：右键入口依赖阅读视图 / 实时预览的 `.internal-embed` 渲染结构，源码模式不提供右键入口；普通 PNG 在渲染时会被读取一次二进制以判断元数据（按路径 + mtime 缓存）；右键菜单与还原交互需用户人工验收 ｜ 触发条件：用户反馈右键未出现或普通图片菜单被接管时回头排查
- **完成时间**：2026-12-17 14:22

### 收口总结
- 最终构建与综合验证：`npm run build`、`npm run lint` 均 exit 0；`node scripts/check-replace-image.mjs` → `PASS / OK: 38 replace-image checks`；原有 10 个 `scripts/check-*.mjs` 全部 exit 0（`main.js` 已随构建更新）。
- 规则 `pr_mxr5cp94hlx8l`：已更新 `D:\job\obsidian\test-vault\test-plugin\Content Extra Render 测试\11 块操作与导出.md`（11.8/11.10/11.11 更新，新增 11.15/11.16）与 `00 使用说明与测试索引.md` 索引行。
- 未自动验证：Obsidian 运行期交互（导出弹窗新去向、附件目录落盘、两种视图原地替换与撤销、右键还原菜单与原生菜单隔离），需重载插件后人工验收。
- 顺带发现（未夹带修改）：`utils/fence-params.ts` 的 `serializeFenceParams` 对 `lockRatio` 补丁键会写出 `lockRatio=true`，而 `parseFenceParams` 只识别 `ratio=lock`；本次还原路径绕开该键直接写 `ratio=lock`。

### 4. 打回意见处理（追加，2026-12-17 14:30）
- **用户意见**：① 还原为代码块的时候应该删除图片；② 现在的右键是拦截了原本的菜单，有没有办法在原有的菜单上加上呢。
- **处理**：
  - 菜单改为追加而非拦截：实时预览/源码编辑器在 capture 阶段 `contextmenu` 只记录命中的已打标嵌入（不 `preventDefault`、不 `stopPropagation`），随后在 Obsidian 原生 `workspace` `editor-menu` 事件回调里 `menu.addItem(...)`，原生菜单的剪切/复制/粘贴等项完整保留；阅读视图在 `requireApiVersion('1.6.0')` 守卫下调用 `Menu.forEvent(ev).addItem(...)`，进入 Obsidian 按事件共享的菜单（同事件其他处理器添加的菜单项会合并），不再自建菜单接管；仅 Obsidian < 1.6.0 才回退到独立 Menu。
  - 还原成功后删除图片：检查还原后的笔记内容是否仍有该图嵌入，并扫描 `metadataCache.resolvedLinks` 中其他笔记的引用；未被引用则 `fileManager.trashFile(file)`（`requireApiVersion('1.6.6')` 守卫，遵循 Obsidian 回收站设置），旧版本回退 `vault.trash(file, true)`；仍被引用或删除失败则保留图片并给出「仍被引用或无法删除，已保留」提示（避免误删其他笔记在用的附件）。
- **变更文件**：`src/restore/image-restore.ts`（菜单接入方式重写、`pendingEditor` 桥接 `editor-menu`、引用检查与 `removeImageFile`）、`src/i18n.ts`（还原成功/保留提示文案）、`README.md`、测试库 `11 块操作与导出.md`（11.16 重写）、`doc/replace-with-image.md`。
- **验证证据**：`verify-summary.txt` → `COMPILE: PASS`、`LINT: PASS`、`LOGIC: PASS`、`REGRESSION: PASS`（重新执行）；`Menu.forEvent` 为 Obsidian 公开 API（typings `@since 1.6.0`），`editor-menu` `@since 1.1.0`；本机 Obsidian 1.15.1 的 `obsidian.asar` 证实编辑器右键经 `workspace.trigger("editor-menu", menu, ...)` 后 `showAtMouseEvent`，`Menu.forEvent` 按事件缓存同一菜单实例并延迟显示。
- **审查方式**：主 Agent 自审（L1）。
- **已知妥协**：运行期交互（原生菜单合并效果、回收站删除结果）需用户重载插件人工验收；未对「同图片被其他笔记引用」场景做运行期自动化测试，逻辑依赖 `metadataCache.resolvedLinks`。
- **完成时间**：2026-12-17 14:30

### 5. 再次打回处理（追加，2026-12-17 14:45）
- **用户意见**：① 在 11 块操作与导出里从块复制图片并粘贴后，右键没有「还原为代码块」；② 「还原为代码块」菜单覆盖在原有菜单上面。
- **根因**：测试库启用了 `gogoga-image` 插件——它把粘贴图片压缩为 WebP 并按模板改名，原 PNG 的 `iTXt` 元数据被丢弃（且「Copy image…」此前为减小体积未写入元数据）；它的图片右键菜单自带 `contextmenu` 处理并调用 `workspace.handleLinkContextMenu`（触发 `file-menu`），而我们上一版在捕获阶段调用 `Menu.forEvent` 另起了一个菜单，导致两个菜单重叠。
- **处理**：
  - 复制→粘贴链路：`Copy image…` 复制到剪贴板前先写入 `iTXt` 元数据并用 `rememberCopiedImage` 记录字节指纹（`src/restore/copied-images.ts`，FNV-1a + 长度）；`ImageRestore` 监听 DOM `paste` 与 `editor-paste` 事件（同一事件去重），用剪贴板字节指纹匹配最近复制记录；监听 `vault.create`，对新生成的图片（PNG/WebP 等）挂上元数据——所有格式先写入同步可读的侧车索引（`src/restore/restore-meta-store.ts`，持久化在插件 `data.json` 的 `restoreMeta`，随 `vault.rename` 迁移、随 `vault.delete` 清理），PNG 还会异步把元数据写回 `iTXt`；支持 WebP/JPG 等所有常见图片扩展名参与扫描与解析，普通非 PNG 图片无侧车记录时不会出现菜单。
  - 菜单并入原菜单：`editor-menu` 保留（实时预览原生编辑器菜单）；新增 `workspace.on('file-menu')`，仅响应 `source === 'link-context-menu'` 且命中文件等于当前右键图片时把「还原为代码块」追加到该 Menu 实例（`gogoga-image` 的阅读/实时预览图片菜单、Obsidian 链接菜单都经 `handleLinkContextMenu` 走到这里）；阅读视图捕获阶段不再主动 `Menu.forEvent`——若事件已被其他插件的捕获监听器接管（`defaultPrevented`）或传播被停止（由 document 冒泡监听器判定），则等待 `file-menu` 填充原菜单，超时 900ms 才兜底自建菜单；仅当无任何其他处理器接管时才用 `Menu.forEvent` 显示。同一 Menu 用 WeakSet 去重，避免 `file-menu` 与 `editor-menu` 重复加项。
  - 打回后两条旧行为的修正保留：还原成功仍按引用情况 `trashFile` 删除图片；仍被引用则保留并提示。
- **变更文件**：`src/restore/copied-images.ts`（新增）、`src/restore/restore-meta-store.ts`（新增）、`src/restore/image-restore.ts`（菜单并入与粘贴关联、多格式支持、重试扫描）、`src/ui/export-modal.ts`（剪贴板写入元数据与复制记录）、`src/settings.ts`、`src/main.ts`（`restoreMeta` 存储绑定）、`scripts/check-replace-image.mjs`（新增复制匹配与侧车存储断言，共 51 项）、`README.md`、测试库 `11 块操作与导出.md`（11.11/11.16 修订、新增 11.17）。
- **验证证据**：`verify-summary.txt` → `COMPILE: PASS`、`LINT: PASS`、`LOGIC: PASS (node scripts/check-replace-image.mjs -> PASS / OK: 51 replace-image checks)`、`REGRESSION: PASS`。实现依据：本机 Obsidian 1.15.1 `obsidian.asar` 中 `handleLinkContextMenu` 触发 `file-menu`（source `link-context-menu`），`gogoga-image` 的菜单在阅读视图与实时预览都调用它；其粘贴处理把 PNG 经 canvas 转为 WebP 且命名 `<笔记名>-<日期>-<序号>`，故改为剪贴板字节指纹关联。
- **审查方式**：主 Agent 自审（L1）。
- **已知妥协**：剪贴板被系统或他方插件重编码导致字节指纹不一致时无法关联（PNG 自身已带 `iTXt` 仍可还原）；多张图片连续粘贴按 FIFO 关联；非 PNG 侧车索引存于插件 `data.json`，脱离本库分享该图片不会带元数据；运行期交互仍需重载插件人工验收。
- **完成时间**：2026-12-17 14:45
