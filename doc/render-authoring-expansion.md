---
date: 2026-12-11
description: mf-echarts-render 1.4.0：四类块（echarts/svg/csv/qr）、组件解锁、表格成图、显示开关、个人模板
status: accepted
---

# 渲染与创作扩展（1.4.0） — 决策记录

> 为笔记提供「像图片一样渲染并操作」的内容块。
> ✅ 已验收（2026-12-11）

## 1. 约束

- [约束] 块语言固定四类 `echarts` / `svg` / `csv` / `qr`，全部经 `FenceBlock` 提供尺寸、图注、对齐、拖拽、灯箱与导出 ｜ 失效条件：渲染架构更换
- [约束] echarts 正文只解析 JSON5、不执行 JS；`data=` 只读 vault 内文件或本笔记带 id 的 Markdown/CSV 块；全程无网络 ｜ 失效条件：安全策略变化
- [约束] 注册清单包含 timeline / calendar / polar / brush / graphic；map 与 3D/GL 不注册并显示错误 ｜ 失效条件：引入 GeoJSON 注册方案
- [约束] 显示开关 token 固定为 `legend=off` / `labels=on` / `zoom=slider`，默认值不落 token；option 自带 `dataZoom` 时不注入 ｜ 失效条件：参数字段变更
- [约束] 表格成图只生成 bar / line / area；类目取首个文本列（否则首数值列或行下标），其余数值列各一 series ｜ 失效条件：占位符支持 `{name,value}` 行对象

## 2. 偏好

- [偏好] 个人模板只保存无 `data=` 的 echarts 块，存 `data.json`，上限 100，画廊「我的模板」可预览/插入/删除 ｜ 适用范围：模板系统
- [偏好] 块菜单保持紧凑：显示开关并入「Layout & display」二级，不新增顶层项 ｜ 适用范围：块菜单
- [偏好] 降低写作门槛靠模板画廊与「可运行的完整示例」，不另建表单式生成器 ｜ 适用范围：图表创作入口
- [偏好] 数据展示不猜测：CSV 保留原始文本、参差行扩列、重名/空名/`@` 前缀列拒绝引用 ｜ 适用范围：数据块与成图

## 3. 入口与锚点

- 验证：`npm run build`（Obsidian 生效必需）、`npm run lint`、`node scripts/check-*.mjs`、`node scripts/check-templates.mjs --strict`
- 命令：`Create chart from table`（命令面板 + 编辑器右键）、`Insert chart template`；块菜单 ⋯ 的 Layout & display / Copy & export / Save as template
- CSV 块菜单 ⋯ → **Create chart…**：复用表格成图选择器，自动补 `^id` 并写入 `data=#^id` 绑定
- `buildFromTable`、`insertChartFromTable` — 表格定位/ID 计划与三类图表源码生成（`src/templates/`、`src/ui/`）
- `applyDisplayParams`、`parseFenceParams` — 显示开关注入与围栏参数解析（`src/renderer/`、`src/utils/`）
- `TemplateGalleryModal`、`normalizeUserTemplates`、`saveUserTemplate` — 画廊、模板规范化与持久化（`src/ui/`、`src/templates/`）
- `CsvBlock`、`QrBlock`、`buildQrSvg`、`ECHARTS_CHARTS`/`ECHARTS_COMPONENTS` — 新块与注册清单（`src/renderer/`）
- `parseFencedBlock`、`parseDelimitedBlock`、`dropBlankRows` — CSV 围栏与数据源解析（`src/data/`）
- `FenceBlock.autoHeightNow` / `lockAspectNow` — 按当前参数动态判定自适应与锁比（`src/renderer/`）

## 4. 已否决的路

- 地图/GeoJSON、KPI 指标卡、wavedrom 时序图 — 本次明确不做，不要重提。
- 表格成图自动生成饼图 — `@列名` 无法把名称与数值配对；需要饼图时用内联数据模板。
- 列过滤 / 多数据源 — 维持单数据源约束，取子集用 dataZoom 或裁剪源文件。
- 新增 mermaid / plantuml / graphviz / vega 块 — 核心已渲染、需服务端或大依赖，不做。
- CSV 图片导出 — 表格无 canvas，菜单已隐藏该入口。

## 5. 已知边界

- `data=#^id` 按文本查找块，不依赖元数据缓存偏移（缓存滞后会把表格切半）；表格成图首渲染仍依赖插入后写入编辑器 buffer overlay；数据源选择器只列已保存内容。
- blockquote 表格、无前导竖线表格定位不到；空行后的 `^id` 不视为附着（Obsidian 语义）。
- SVG/CSV/QR 无 `height` 时高度随宽度（CSV 最高 420px）；有 `height` 为固定框，CSV 表体滚动、QR letterbox。
- timeline 选项布局在 `baseOption`/`options`，紧凑 grid 不注入；map/3D 显示错误属预期。
- 实机 UI 未自动化：重载 Obsidian 后需手动验收菜单、插入、拖拽、导出与暗色二维码。
