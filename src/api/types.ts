import type { FenceParams } from '../utils/fence-params';

/** 工具参数描述，供外部 Agent 自发现调用约定。 */
export interface ExtraRenderToolParameter {
	name: string;
	type: 'string' | 'number' | 'boolean' | 'object';
	required: boolean;
	description: string;
}

/**
 * 单个可调用能力的自描述信息。字段与 moyu-mode 的 8 字段约定一致；
 * 带参工具的 `api` / `cli` 用 `{{name}}` 占位，调用方按 `parameters` 替换。
 */
export interface ExtraRenderToolDescriptor {
	name: string;
	description: string;
	api: string;
	signature: string;
	parameters: ExtraRenderToolParameter[];
	returns: string;
	async: boolean;
	cli: string;
}

export type IssueSeverity = 'FAIL' | 'WARN';

export interface BlockIssue {
	severity: IssueSeverity;
	/** 稳定机读码，便于 Agent 分支处理。 */
	code: string;
	message: string;
	line?: number;
	column?: number;
}

/** 单个 echarts / svg 围栏块的校验结果。 */
export interface BlockReport {
	ok: boolean;
	language: 'echarts' | 'svg';
	info: string;
	issues: BlockIssue[];
	/** 解析器原始错误输出，便于排错。 */
	detail?: string;
	/** 围栏起始行号（1 基），仅 validateNote 汇总时填写。 */
	line?: number;
	params?: FenceParams;
	series?: string[];
	data?: string;
	columns?: { name: string; type: 'string' | 'number' }[];
	usedColumns?: string[];
	/** svg 专用：块体是否以 `<svg` 开头；false 时按普通代码块显示。 */
	isSvg?: boolean;
	skipped?: boolean;
	aspectRatio?: number | null;
}

/** 一篇笔记内全部受管围栏块的校验汇总。 */
export interface NoteReport {
	path: string;
	total: number;
	failed: number;
	warned: number;
	blocks: BlockReport[];
}

/** 由插件常量派生的写法规格，避免文档中重复维护一份规则。 */
export interface SyntaxSpec {
	languages: readonly string[];
	fenceParams: Record<string, string>;
	size: { minWidth: number; minHeight: number };
	echarts: {
		series: string[];
		components: string[];
		noScript: boolean;
		placeholder: string;
		escape: string;
		dataExtensions: string[];
		maxDataBytes: number;
		maxDataRows: number;
		csvMaxRenderRows: number;
		svgMaxSourceLength: number;
	};
	/** 四类块与图注的关键写法约束，供外部 Agent 直接遵循。 */
	rules: {
		echarts: string;
		svg: string;
		csv: string;
		qr: string;
		caption: string;
	};
}

/** data= 解析结果摘要；行数据截断预览，避免 CLI 输出超大 JSON。 */
export interface DataSourceReport {
	ok: boolean;
	error?: string;
	spec: string;
	notePath: string;
	resolvedPath?: string;
	kind?: 'csv' | 'block';
	columns?: { name: string; type: 'string' | 'number' }[];
	notes?: string[];
	warnings?: { row: number; column: string; value: string }[];
	rowsTotal?: number;
	rowsPreview?: (string | number | null)[][];
	truncated?: boolean;
}

export interface TemplateSummary {
	id: string;
	family: string;
	name: string;
	description: string;
}

export interface TemplateSource extends TemplateSummary {
	/** 可直接作为 ```echarts 围栏体使用的 JSON5 源码。 */
	source: string;
	locale: 'zh' | 'en';
}

export interface TableChartPlan {
	ok: boolean;
	reason?: 'empty' | 'noNumeric' | 'notFound';
	/** 需要补写的块 id 行；已有 id 时为空字符串。 */
	idLine: string;
	/** 可直接插入笔记的完整 Markdown 片段（含 ^id 与围栏块）。 */
	markdown: string;
	id: string;
	kind: 'bar' | 'line' | 'area';
}
