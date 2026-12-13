---
date: 2026-12-11
description: 「插入图表模板」命令与模板画廊：按图表族浏览带实时预览的 echarts 模板，一键插入光标处
status: accepted
---

# 图表模板画廊 — 决策记录

> 让不熟悉 echarts 语法的用户从可运行示例改起，而不是从空白块学起。
> ✅ 已验收（2026-12-11）

## 1. 约束

- [约束] 命令 **Insert chart template** 仅在编辑视图可用，经 `editorCallback` 打开画廊；阅读视图无插入入口 ｜ 失效条件：新增基于文件的写入路径
- [约束] 画廊为左分组列表 + 右单实例实时预览；预览必须经 `createBlock` 走既有解析/主题/错误诊断链路，不得新增第二套渲染 ｜ 失效条件：`createBlock` 被替换或预览改直连 echarts
- [约束] 模板共 14 个、四族（basic=4 combo=3 stat=3 relational=4），en/zh 双语名称/描述/source，内联示例数据，仅 JSON5、禁止函数 ｜ 失效条件：增删模板必须同步 README 与校验脚本预期
- [约束] 插入写入完整 `echarts` 围栏块：有选区则替换；行内前后补换行；光标落在块后一行——live preview 在光标与围栏相交时显示源码 ｜ 失效条件：live preview 的「光标在块内」判定改变
- [约束] `scripts/check-templates.mjs` 是模板内容的确定性门：双语非空、JSON5 可解析、series 已注册、无三连反引号、candlestick OHLC 与 boxplot 五数形状；`--strict` 要求四族非空 ｜ 失效条件：`echarts-setup` 注册表变更而脚本清单未同步

## 2. 入口与锚点

- 验证：`node scripts/check-templates.mjs --strict`、`npm run build`、`npm run lint`（均须 exit 0）
- `insert-chart-template` — 命令注册、编辑器右键菜单与画廊打开（`src/` main.ts）
- `TemplateGalleryModal` — 两栏画廊、选中预览、双击/插入（`src/ui/`）
- `insertTemplateBlock` — 围栏块写入与光标落点（`src/ui/`）
- `CHART_TEMPLATES` / `FAMILIES` — 模板聚合与四族元数据（`src/templates/`）

## 3. 已否决的路

- 表单式生成器 — 只能覆盖表单支持的选项，高级配置仍回源码；不做。
- 编辑器内 option 键名补全 — 要求用户已有结构认知，CodeMirror 补全实现成本最高；不做。
- 空块占位引导 — 本轮只做命令入口，不改 live preview 渲染空块。
- 每张卡片各起一个图表预览 — 避免一次性初始化大量 ECharts 实例，改为左列表右单实例。
- 模板直接写 `data=` + `@列名` — 未选数据源前不渲染；改用内联示例数据，用户可后续手动改接。

## 4. 已知边界

- 阅读视图无插入入口（`editorCallback` 限制），不是 bug。
- 插入点前为纯缩进时沿用它：列表内正确；顶层 4 空格缩进会被 CommonMark 视为缩进代码块。
- 双击未选中项会先建一次预览块再关闭，多一次创建/销毁（已释放，仅开销）。
- `rowProblems` 对非数组 data（如 `{ value: [...] }` 行）跳过不校验。
- 校验脚本的 series 类型与 family 清单是手工副本，注册表变更需手动同步。
