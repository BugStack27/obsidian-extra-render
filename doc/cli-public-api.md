---
date: 2026-12-27
description: 只读 CLI public API 与 tools() 自发现清单，把 skill 的校验与写作能力内化到插件
status: accepted
---

# CLI 公共 API 与 Skill 能力内化 — 决策记录

> 为外部 Agent 提供与渲染同源的只读工具，避免 skill 独立维护一份会漂移的规则清单。
> ✅ 已验收（2026-12-27）

## 1. 约束

- [约束] 对外能力只通过 `app.plugins.plugins['content-extra-render'].api` 暴露，`api.tools()` 返回 7 个 8 字段描述符清单，新增方法必须同步 `TOOL_CATALOG` ｜ 失效条件：公共 API 破坏性改名
- [约束] 块校验只暴露 `validateNote(path?)` 一个入口；`validateEchartsBlock` / `validateSvgBlock` 是 `src/api/validation.ts` 内部函数，不进 public API ｜ 失效条件：Agent 需要校验未落盘的单个块
- [约束] 只读 + 纯文本生成：不写笔记、设置、模板或文件；不引入 HTTP/MCP 服务或新设置开关 ｜ 失效条件：用户明确要求写工具或非 CLI 接入
- [约束] 校验与写法规格必须复用插件现有解析/注册/数据/消毒模块（`parseOptions`、`ECHARTS_SERIES_TYPES`、`DataResolver.resolve`、`prepareSvg`、`buildFromTable`），禁止在 API 层另抄一份常量 ｜ 失效条件：相应模块改名
- [约束] 带参工具在 `api` / `cli` 模板里用 `{{param}}` 占位，调用方按 `parameters` 替换；`cli` 不含 PowerShell 会展开的 `$` ｜ 失效条件：CLI 调用约定变更
- [偏好] 首版只做当前插件项目，`obsidian-note` 的 skill 暂不迁移 ｜ 适用范围：Agent 侧对接

## 2. 入口与锚点

- 启动 / 验证：`npm run build && npm run lint && node target/review/cli-public-api/verify.mjs`
- `createPublicApi` / `ExtraRenderPublicApi` — 构建并挂载只读 API（`src/api/`）
- `TOOL_CATALOG` / `getToolCatalog` — 工具自发现清单与副本返回（`src/api/`）
- `EChartsRenderPlugin.api` — `onload` 挂载入口（`src/`）
- `validateNote` / `describeSyntax` — 唯一校验入口与规格派生（`src/api/`）
- `getDataResolver` / `useDataResolver` — 渲染与 CLI 共享的数据解析器（`src/data/`）
- `README.md` — CLI 调用示例与参数转义说明；`target/review/` — 验证入口与证据包

## 3. 已否决的路

- 在 skill 中继续维护独立的 `check-echarts.mjs` / `check-svg.mjs` 常量清单 — 已出现组件注册漂移（`graphic`/`timeline`/`brush`/`calendar` 误报 FAIL），改为调用插件自身解析路径。
- 提供写笔记/改围栏/存模板的工具 — 与 `moyu-mode` 只读约定和笔记库 `AGENTS.md` 写入限制冲突，首版不做。
- 自建 Local REST API 或 MCP 桥接 — 多一个宿主与端口/鉴权成本，Agent 已在仓库目录内，CLI 更直接。

## 4. 已知边界

- `obsidian eval` 需 Obsidian 1.12+ 且用户开启 CLI；无沙箱、权限等同插件；按当前工作目录匹配 vault，须 `cd` 到目标仓库根目录。
- SVG 内部校验在离线探针中使用轻量 DOM stub，真实 XML/DOMPurify 消毒由 Obsidian 内 `eval` 覆盖。
- `resolveDataSource` 只返回前 20 行预览（`rowsTotal` 标注总量），避免 CLI 输出过大。
