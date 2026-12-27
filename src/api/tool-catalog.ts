import type { ExtraRenderToolDescriptor, ExtraRenderToolParameter } from './types';

const API = "app.plugins.plugins['content-extra-render'].api";
const cli = (expression: string): string => `obsidian eval "code=${expression}"`;
const asyncCall = (expression: string): string => `(async () => await ${expression})()`;

const BODY_HINT =
	'转义后的 JS 单引号字符串（换行写 \\n，单引号写 \\\'）';

/**
 * 插件对外能力的唯一清单。新增 public API 方法时同步追加一条，
 * `target/review/cli-public-api/verify.mjs` 会断言清单与 api 上的方法一一对应。
 * 带参工具的 `api` / `cli` 含 `{{param}}` 占位符，调用方按 `parameters` 替换。
 */
export const TOOL_CATALOG: readonly ExtraRenderToolDescriptor[] = [
	{
		name: 'tools',
		description: '获取本插件所有可调用工具的名称、简介、API 路径、参数、返回值与 CLI 示例。',
		api: `${API}.tools()`,
		signature: 'tools(): ExtraRenderToolDescriptor[]',
		parameters: [],
		returns: 'ExtraRenderToolDescriptor[]，包含 tools 自身在内的完整工具清单（返回副本）。',
		async: false,
		cli: cli(`${API}.tools()`),
	},
	{
		name: 'describeSyntax',
		description: '从插件真实常量导出四类围栏的写法规格：已注册 series/组件、围栏参数、尺寸下限、数据源与占位符限制。',
		api: `${API}.describeSyntax()`,
		signature: 'describeSyntax(): SyntaxSpec',
		parameters: [],
		returns: 'SyntaxSpec 对象；与渲染器同源，替代手抄的语法规则清单。',
		async: false,
		cli: cli(`${API}.describeSyntax()`),
	},
	{
		name: 'validateNote',
		description: '唯一校验入口：校验一篇笔记内所有 echarts / svg 围栏块，返回逐块 FAIL/WARN 与行列号；path 留空时校验当前激活笔记。',
		api: `${API}.validateNote('{{path}}')`,
		signature: 'validateNote(path?: string): Promise<NoteReport>',
		parameters: [
			{
				name: 'path',
				type: 'string',
				required: false,
				description: '库内笔记路径，如 "知识库/文章.md" 或 "知识库/文章"（也可传 [[双链]]）；传空字符串表示当前激活笔记。',
			},
		],
		returns: 'NoteReport，含 path/total/failed/warned/blocks；不存在笔记时 blocks[0].issues 报 noteNotFound。',
		async: true,
		cli: cli(asyncCall(`${API}.validateNote('{{path}}')`)),
	},
	{
		name: 'resolveDataSource',
		description: '解析 data= 数据源（库内 csv/tsv/txt/json 或本笔记 #^块id），返回列名、推断类型、编码与坏单元格告警。',
		api: `${API}.resolveDataSource('{{spec}}', '{{notePath}}')`,
		signature: 'resolveDataSource(spec: string, notePath?: string): Promise<DataSourceReport>',
		parameters: [
			{
				name: 'spec',
				type: 'string',
				required: true,
				description: 'data= 的值，如 "sales.csv" 或 "#^tbl-sales"。',
			},
			{
				name: 'notePath',
				type: 'string',
				required: false,
				description: '引用该数据源的笔记库内路径；空字符串取当前激活笔记。',
			},
		],
		returns: 'DataSourceReport；ok=true 时含 columns/resolvedPath/kind/notes/warnings/rowsTotal/rowsPreview（最多 20 行），ok=false 时 error 为本地化原因。',
		async: true,
		cli: cli(asyncCall(`${API}.resolveDataSource('{{spec}}', '{{notePath}}')`)),
	},
	{
		name: 'listChartTemplates',
		description: '列出画廊中的内置与个人图表模板元数据（不含源码），用于按 family/名称挑选模板。',
		api: `${API}.listChartTemplates()`,
		signature: 'listChartTemplates(): { families: { id: string; name: string }[]; templates: TemplateSummary[] }',
		parameters: [],
		returns: '含 families 与 templates 的对象；每项模板有 id/family/name/description。',
		async: false,
		cli: cli(`${API}.listChartTemplates()`),
	},
	{
		name: 'getChartTemplate',
		description: '按 id 获取一个内置或个人模板的完整 echarts 源码，可直接放入围栏块。',
		api: `${API}.getChartTemplate('{{id}}', '{{locale}}')`,
		signature: "getChartTemplate(id: string, locale?: 'zh' | 'en'): TemplateSource | null",
		parameters: [
			{ name: 'id', type: 'string', required: true, description: 'listChartTemplates 返回的模板 id，如 "basic-bar"。' },
			{
				name: 'locale',
				type: 'string',
				required: false,
				description: "'zh' 或 'en'，默认取 Obsidian 当前语言；个人模板按存库原文返回。",
			},
		],
		returns: 'TemplateSource（含 source）或 null；id 不存在时返回 null。',
		async: false,
		cli: cli(`${API}.getChartTemplate('{{id}}', '{{locale}}')`),
	},
	{
		name: 'buildChartFromTable',
		description: '从 Markdown 文本中的表格生成「块 id + 表图同源 echarts 围栏」片段，纯文本生成、不写笔记。',
		api: `${API}.buildChartFromTable('{{markdown}}', '{{kind}}', {{line}})`,
		signature: "buildChartFromTable(markdown: string, kind: 'bar' | 'line' | 'area', line?: number): TableChartPlan",
		parameters: [
			{
				name: 'markdown',
				type: 'string',
				required: true,
				description: BODY_HINT,
			},
			{
				name: 'kind',
				type: 'string',
				required: true,
				description: "'bar' / 'line' / 'area' 之一。",
			},
			{
				name: 'line',
				type: 'number',
				required: false,
				description: '表格所在行号（0 基）；省略时查找文本中第一张表。',
			},
		],
		returns: 'TableChartPlan；ok=true 时 markdown 可直接插入，id 为 ^tbl-xxx 中的 id；无表格或无数值列时 ok=false。',
		async: false,
		cli: cli(`${API}.buildChartFromTable('{{markdown}}', '{{kind}}', {{line}})`),
	},
];

/** 返回清单副本，避免外部代码修改内部定义。 */
export function getToolCatalog(): ExtraRenderToolDescriptor[] {
	return TOOL_CATALOG.map((tool) => ({
		...tool,
		parameters: tool.parameters.map((parameter: ExtraRenderToolParameter) => ({ ...parameter })),
	}));
}
