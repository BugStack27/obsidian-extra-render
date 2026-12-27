import { TFile, type App } from 'obsidian';
import {
	MAX_DATA_BYTES,
	MAX_DATA_ROWS,
	DATA_SOURCE_EXTENSIONS,
	DataResolver,
} from '../data/resolve';
import { collectPlaceholders, injectColumns } from '../data/inject';
import { MAX_RENDER_ROWS } from '../renderer/csv-block';
import {
	ECHARTS_COMPONENT_TYPES,
	ECHARTS_KNOWN_COMPONENT_KEYS,
	ECHARTS_SERIES_TYPES,
} from '../renderer/echarts-registry';
import { BLOCK_LANGUAGES, fenceLanguage } from '../renderer/languages';
import { parseOptions } from '../renderer/options-parser';
import {
	BLOCKED_ELEMENTS,
	MAX_SOURCE_LENGTH,
	REMOTE_ATTRS,
	looksLikeSvg,
	prepareSvg,
} from '../svg/prepare-svg';
import {
	MIN_HEIGHT,
	MIN_WIDTH,
	parseFenceParams,
	type FenceParams,
} from '../utils/fence-params';
import type { BlockIssue, BlockReport, NoteReport, SyntaxSpec } from './types';

const SERIES_TYPES = new Set<string>(ECHARTS_SERIES_TYPES);
const COMPONENT_TYPES = new Set<string>(ECHARTS_COMPONENT_TYPES);
const COMPONENT_KEYS = new Set<string>(ECHARTS_KNOWN_COMPONENT_KEYS);
const AXIS_OWNERS: Record<string, string> = {
	xAxis: 'grid',
	yAxis: 'grid',
	radiusAxis: 'polar',
	angleAxis: 'polar',
};

/** Parses raw width/height tokens so validation catches values the renderer clamps. */
function checkSize(info: string, issues: BlockIssue[]): FenceParams {
	const params = parseFenceParams(info);
	for (const key of ['width', 'height'] as const) {
		const match = info.match(
			new RegExp(`(?:^|\\s)${key}=("([^"]*)"|([^\\s]+))`),
		);
		if (!match) {
			continue;
		}
		const raw = match[2] ?? match[3] ?? '';
		const value = Number.parseInt(raw, 10);
		const min = key === 'width' ? MIN_WIDTH : MIN_HEIGHT;
		if (Number.isNaN(value)) {
			issues.push({
				severity: 'FAIL',
				code: 'invalidSize',
				message: `${key}=${raw} 不是数字`,
			});
		} else if (value < min) {
			issues.push({
				severity: 'FAIL',
				code: 'sizeBelowMin',
				message: `${key}=${value} 低于下限 ${min}`,
			});
		}
	}
	return params;
}

/** Validates one echarts fence using the plugin's own parser, registry and data resolver. */
async function validateEchartsBlock(
	info: string,
	body: string,
	notePath: string,
	resolver: DataResolver,
): Promise<BlockReport> {
	const issues: BlockIssue[] = [];
	const params = checkSize(info, issues);
	const report: BlockReport = {
		ok: false,
		language: 'echarts',
		info,
		issues,
		params,
	};

	if (/=>|\bfunction\b/.test(body)) {
		issues.push({
			severity: 'FAIL',
			code: 'noScript',
			message: '插件不执行 JS（formatter 只能用字符串模板）',
		});
	}

	const parsed = parseOptions(body);
	if (!parsed.ok) {
		issues.push({
			severity: 'FAIL',
			code: 'invalidJson5',
			message: parsed.error,
			line: parsed.line,
			column: parsed.column,
		});
		if (parsed.detail) {
			report.detail = parsed.detail;
		}
		return report;
	}
	const parsedOption = parsed.option as Record<string, unknown>;
	// Timeline options keep their layout in baseOption; validate that core object.
	const option =
		parsedOption.baseOption !== null &&
		typeof parsedOption.baseOption === 'object' &&
		!Array.isArray(parsedOption.baseOption)
			? (parsedOption.baseOption as Record<string, unknown>)
			: parsedOption;

	const seriesList = Array.isArray(option.series)
		? option.series
		: option.series == null
			? []
			: [option.series];
	if (seriesList.length === 0) {
		issues.push({ severity: 'FAIL', code: 'noSeries', message: '没有 series，图会是空白' });
	}
	report.series = [];
	for (const item of seriesList) {
		if (!item || typeof item !== 'object') {
			issues.push({ severity: 'FAIL', code: 'invalidSeries', message: 'series 项不是对象' });
			continue;
		}
		const type = (item as Record<string, unknown>).type;
		if (typeof type !== 'string' || type === '') {
			issues.push({ severity: 'FAIL', code: 'missingSeriesType', message: 'series 缺 type' });
			continue;
		}
		report.series.push(type);
		if (!SERIES_TYPES.has(type)) {
			issues.push({
				severity: 'FAIL',
				code: 'unregisteredSeries',
				message: `series.type="${type}" 未注册（可用: ${ECHARTS_SERIES_TYPES.join('/')}）`,
			});
		}
	}

	for (const key of Object.keys(option)) {
		if (!COMPONENT_KEYS.has(key)) {
			continue;
		}
		const required = AXIS_OWNERS[key];
		if (required ? COMPONENT_TYPES.has(required) : COMPONENT_TYPES.has(key)) {
			continue;
		}
		issues.push({
			severity: 'FAIL',
			code: 'unregisteredComponent',
			message: `组件 ${key} 未注册`,
		});
	}

	const placeholders = collectPlaceholders(option);
	if (placeholders.length > 0 && !params.data) {
		issues.push({
			severity: 'FAIL',
			code: 'missingDataSource',
			message: `option 引用了 ${placeholders.map((n) => `@${n}`).join(', ')}，但围栏行没有 data= 数据源`,
		});
	}

	if (params.data) {
		report.data = params.data;
		const resolved = await resolver.resolve(params.data, notePath);
		if (!resolved.ok) {
			issues.push({ severity: 'FAIL', code: 'dataResolve', message: resolved.error });
		} else {
			const table = resolved.table;
			report.columns = table.columns;
			for (const note of table.notes) {
				issues.push({ severity: 'WARN', code: 'dataNote', message: note });
			}
			for (const warning of table.warnings) {
				issues.push({
					severity: 'WARN',
					code: 'badCell',
					message: `${warning.column} 第 ${warning.row} 行 "${warning.value}" 不能读作数字，按 null 处理`,
				});
			}
			const injected = injectColumns(option, table);
			if (!injected.ok) {
				issues.push({
					severity: 'FAIL',
					code: 'unknownColumn',
					message: injected.error,
				});
			} else {
				report.usedColumns = injected.used;
			}
		}
	}

	report.ok = !issues.some((issue) => issue.severity === 'FAIL');
	return report;
}

/** Validates one svg fence through the plugin's real XML parser and sanitizer. */
function validateSvgBlock(info: string, body: string): BlockReport {
	const issues: BlockIssue[] = [];
	const params = checkSize(info, issues);
	const stripped = body.trim();
	const isSvg = looksLikeSvg(stripped);
	const report: BlockReport = {
		ok: false,
		language: 'svg',
		info,
		issues,
		params,
		isSvg,
	};

	if (!isSvg) {
		// The plugin leaves non-SVG fence bodies as ordinary code blocks.
		report.ok = true;
		report.skipped = true;
		return report;
	}
	if (stripped.length > MAX_SOURCE_LENGTH) {
		issues.push({
			severity: 'FAIL',
			code: 'svgTooLarge',
			message: `SVG 源码超过 ${MAX_SOURCE_LENGTH} 字符上限`,
		});
	}

	const blocked = new RegExp(`<(${BLOCKED_ELEMENTS.join('|')})[\\s>/]`, 'i');
	if (blocked.test(stripped)) {
		issues.push({
			severity: 'FAIL',
			code: 'blockedElement',
			message: '含会被剥离的元素（script / foreignObject / SMIL 动画）',
		});
	}
	const tags = stripped.match(/<[^>]*>/g) ?? [];
	for (const tag of tags) {
		const name = /^<\s*([\w:.-]+)/.exec(tag)?.[1] ?? '?';
		if (/(?:^|\s)on[a-z]+\s*=/i.test(tag)) {
			issues.push({
				severity: 'FAIL',
				code: 'eventAttribute',
				message: `<${name}> 上有事件属性（会被剥离）`,
			});
		}
		for (const attr of REMOTE_ATTRS) {
			if (new RegExp(`(?:^|\\s)${attr}\\s*=`, 'i').test(tag)) {
				issues.push({
					severity: 'FAIL',
					code: 'remoteAttribute',
					message: `<${name}> 上有 ${attr}（会被剥离）`,
				});
			}
		}
		if (/\bxml:base\s*=/i.test(tag)) {
			issues.push({
				severity: 'FAIL',
				code: 'xmlBase',
				message: `<${name}> 上有 xml:base（会被剥离）`,
			});
		}
		if (/\b(?:xlink:)?href\s*=\s*["']?(?!#)/i.test(tag)) {
			issues.push({
				severity: 'FAIL',
				code: 'remoteHref',
				message: `<${name}> 的 href 不是 #id 本地引用（会被剥离）`,
			});
		}
	}
	for (const match of stripped.matchAll(/@(import|font-face|keyframes)\b/gi)) {
		issues.push({
			severity: 'FAIL',
			code: 'droppedAtRule',
			message: `样式含 @${match[1]?.toLowerCase()}（会被丢弃）`,
		});
	}
	if (/url\(\s*['"]?(?!#)/i.test(stripped)) {
		issues.push({
			severity: 'FAIL',
			code: 'externalUrl',
			message: '含外部 url() 引用（会被剥离）',
		});
	}

	const prepared = prepareSvg(stripped);
	if (prepared.kind === 'error') {
		issues.push({
			severity: 'FAIL',
			code: 'invalidSvg',
			message: prepared.message,
			line: prepared.line,
			column: prepared.column,
		});
		if (prepared.detail) {
			report.detail = prepared.detail;
		}
	} else {
		report.aspectRatio = prepared.aspectRatio;
		const root = prepared.template;
		if (!root.getAttribute('viewBox')) {
			issues.push({
				severity: 'WARN',
				code: 'noViewBox',
				message: '未写 viewBox，等比缩放不可用（建议改写成 viewBox）',
			});
		}
		const texts = Array.from(root.querySelectorAll('text, tspan'));
		const hardcoded = texts.filter((node) => {
			const fill = node.getAttribute('fill');
			return fill !== null && !/^(currentColor|none|url\(#)/i.test(fill.trim());
		});
		if (hardcoded.length > 0) {
			issues.push({
				severity: 'WARN',
				code: 'hardcodedTextFill',
				message: `${hardcoded.length} 个 <text> 用了硬编码 fill，暗色主题靠插件提亮（建议 currentColor）`,
			});
		}
	}

	report.ok = !issues.some((issue) => issue.severity === 'FAIL');
	return report;
}

interface FenceMatch {
	info: string;
	body: string;
	startLine: number;
}

/** Extracts every fenced code block from note text, honouring backtick/tilde length. */
export function extractFences(text: string): FenceMatch[] {
	const lines = text.replace(/\r/g, '').split('\n');
	const out: FenceMatch[] = [];
	let open: { char: string; length: number; info: string; startLine: number } | null = null;
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index] ?? '';
		if (open === null) {
			const match = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
			if (match) {
				open = {
					char: (match[1] ?? '`')[0] ?? '`',
					length: (match[1] ?? '```').length,
					info: (match[2] ?? '').trim(),
					startLine: index,
				};
			}
			continue;
		}
		const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
		const fence = close?.[1] ?? '';
		if (
			close !== null &&
			(fence[0] ?? '') === open.char &&
			fence.length >= open.length
		) {
			out.push({
				info: open.info,
				body: lines.slice(open.startLine + 1, index).join('\n'),
				startLine: open.startLine,
			});
			open = null;
		}
	}
	return out;
}

/**
 * Accepts a vault path with or without `.md`, and `[[wikilink|alias]]` form,
 * so agents can pass note paths copied from links without guessing extensions.
 */
async function readNote(app: App, path?: string): Promise<TFile | null> {
	let target = (path ?? app.workspace.getActiveFile()?.path ?? '').trim();
	if (target.startsWith('[[') && target.endsWith(']]')) {
		target = (target.slice(2, -2).split('|')[0] ?? '').trim();
	}
	if (target === '') {
		return null;
	}

	const exact = app.vault.getAbstractFileByPath(target);
	if (exact instanceof TFile) {
		return exact;
	}
	const withMd = app.vault.getAbstractFileByPath(`${target}.md`);
	if (withMd instanceof TFile) {
		return withMd;
	}
	const byLink = app.metadataCache.getFirstLinkpathDest(
		target,
		app.workspace.getActiveFile()?.path ?? '',
	);
	return byLink instanceof TFile ? byLink : null;
}

/** Validates every managed fence in a note; `path` defaults to the active file. */
export async function validateNote(
	path: string | undefined,
	app: App,
	resolver: DataResolver,
): Promise<NoteReport> {
	const file = await readNote(app, path);
	if (!file) {
		return {
			path: path ?? '',
			total: 0,
			failed: 1,
			warned: 0,
			blocks: [
				{
					ok: false,
					language: 'echarts',
					info: '',
					issues: [
						{
							severity: 'FAIL',
							code: 'noteNotFound',
							message: `找不到笔记：${path ?? '(当前无激活笔记)'}`,
						},
					],
				},
			],
		};
	}
	const text = await app.vault.read(file);
	const blocks: BlockReport[] = [];
	for (const fence of extractFences(text)) {
		const language = fenceLanguage(fence.info);
		if (language !== 'echarts' && language !== 'svg') {
			continue;
		}
		const report =
			language === 'echarts'
				? await validateEchartsBlock(fence.info, fence.body, file.path, resolver)
				: validateSvgBlock(fence.info, fence.body);
		report.line = fence.startLine + 1;
		for (const issue of report.issues) {
			if (issue.line !== undefined) {
				issue.line += fence.startLine + 1;
			}
		}
		blocks.push(report);
	}
	return {
		path: file.path,
		total: blocks.length,
		failed: blocks.filter((block) => !block.ok).length,
		warned: blocks.filter((block) => block.ok && block.issues.some((i) => i.severity === 'WARN')).length,
		blocks,
	};
}

/** Structured authoring spec derived from the plugin's own constants. */
export function describeSyntax(): SyntaxSpec {
	return {
		languages: [...BLOCK_LANGUAGES],
		fenceParams: {
			width: `像素，最小 ${MIN_WIDTH}；默认铺满行宽`,
			height: `像素，最小 ${MIN_HEIGHT}；svg/csv/qr 按宽度推导`,
			align: 'left / center / right（默认 left）',
			caption: '带引号文本，显示在块下方',
			ratio: 'lock（拖动保持宽高比）',
			grid: 'compact（默认）/ loose',
			legend: 'on（默认）/ off',
			labels: 'off（默认）/ on',
			zoom: 'off（默认）/ slider',
			data: '库内 csv/tsv/txt/json 文件路径，或本笔记 #^块id',
		},
		size: { minWidth: MIN_WIDTH, minHeight: MIN_HEIGHT },
		echarts: {
			series: [...ECHARTS_SERIES_TYPES],
			components: [...ECHARTS_COMPONENT_TYPES],
			noScript: true,
			placeholder: '@列名（必须是整串）',
			escape: '@@列名 表示字面 @列名',
			dataExtensions: [...DATA_SOURCE_EXTENSIONS],
			maxDataBytes: MAX_DATA_BYTES,
			maxDataRows: MAX_DATA_ROWS,
			csvMaxRenderRows: MAX_RENDER_ROWS,
			svgMaxSourceLength: MAX_SOURCE_LENGTH,
		},
		rules: {
			echarts: '块体是 JSON5 option（可注释、可尾逗号），不执行 JS；formatter 只能用字符串模板。data= 用库内相对文件或本笔记 #^块id，占位符 "@列名" 必须是整串，"@@列名" 为字面量。',
			svg: '块体去掉前后空白后须以 <svg 开头（前面可放 xml 声明/doctype/注释），否则按普通代码块显示；禁 <script>/foreignObject/SMIL/事件属性/外链 href/外部 url()/@import，建议写 viewBox。',
			csv: '首行是表头，自动识别逗号/制表符/分号，最多渲染 500 行；排序不改源码。加 ^块id 后可供图表 data=#^块id 引用。',
			qr: '块体就是待编码文本或 URL（自动 trim），超容量会显示诊断；固定黑白配色，深色模式也可扫。',
			caption: 'caption="…" 显示在块下方；含空格的值必须整体用双引号包住，内部引号用 \\" 转义。',
		},
	};
}
