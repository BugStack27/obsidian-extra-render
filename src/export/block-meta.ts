import {
	BLOCK_LANGUAGES,
	type BlockLanguage,
} from '../renderer/languages.ts';
import {
	MIN_HEIGHT,
	MIN_WIDTH,
	serializeFenceParams,
	type BlockAlign,
	type ChartGrid,
	type FenceParams,
	type FenceParamsPatch,
	type LabelsMode,
	type LegendMode,
	type ZoomMode,
} from '../utils/fence-params.ts';

/** Keyword and generator id stored in the PNG `iTXt` chunk. */
export const BLOCK_META_KEYWORD = 'content-extra-render';
const BLOCK_META_GENERATOR = 'content-extra-render';

export interface BlockMetaParams {
	width: number | null;
	height: number | null;
	align: BlockAlign;
	caption: string;
	lockRatio: boolean;
	grid: ChartGrid;
	legend: LegendMode;
	labels: LabelsMode;
	zoom: ZoomMode;
	data: string;
}

export interface BlockMeta {
	language: BlockLanguage;
	params: BlockMetaParams;
	source: string;
}

/** JSON payload embedded in an exported PNG so the block can be rebuilt. */
export function buildBlockMeta(
	language: BlockLanguage,
	params: FenceParams,
	source: string,
): string {
	return JSON.stringify({
		v: 1,
		generator: BLOCK_META_GENERATOR,
		language,
		params: {
			width: params.width ?? null,
			height: params.height ?? null,
			align: params.align,
			caption: params.caption,
			lockRatio: params.lockRatio,
			grid: params.grid,
			legend: params.legend,
			labels: params.labels,
			zoom: params.zoom,
			data: params.data,
		},
		source,
	});
}

/**
 * Reads a payload written by `buildBlockMeta`. Older images only carry the
 * first five params; missing fields fall back to their defaults.
 */
export function parseBlockMeta(
	text: string | null | undefined,
): BlockMeta | null {
	if (!text) {
		return null;
	}
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return null;
	}
	if (!raw || typeof raw !== 'object') {
		return null;
	}
	const record = raw as Record<string, unknown>;
	if (record.generator !== BLOCK_META_GENERATOR) {
		return null;
	}
	const language = record.language;
	if (
		typeof language !== 'string' ||
		!(BLOCK_LANGUAGES as readonly string[]).includes(language)
	) {
		return null;
	}
	if (typeof record.source !== 'string') {
		return null;
	}
	const params = parseParams(record.params);
	if (!params) {
		return null;
	}
	return {
		language: language as BlockLanguage,
		params,
		source: record.source,
	};
}

function parseParams(raw: unknown): BlockMetaParams | null {
	if (!raw || typeof raw !== 'object') {
		return null;
	}
	const record = raw as Record<string, unknown>;
	return {
		width: parseSize(record.width, MIN_WIDTH),
		height: parseSize(record.height, MIN_HEIGHT),
		align:
			record.align === 'center' || record.align === 'right'
				? record.align
				: 'left',
		caption: typeof record.caption === 'string' ? record.caption : '',
		lockRatio: record.lockRatio === true,
		grid: record.grid === 'loose' ? 'loose' : 'compact',
		legend: record.legend === 'off' ? 'off' : 'on',
		labels: record.labels === 'on' ? 'on' : 'off',
		zoom: record.zoom === 'slider' ? 'slider' : 'off',
		data: typeof record.data === 'string' ? record.data : '',
	};
}

function parseSize(value: unknown, min: number): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return null;
	}
	return Math.max(min, Math.round(value));
}

/** Rebuilds the full fenced block (fence line, body, closing fence). */
export function fenceBlockFromMeta(meta: BlockMeta): string {
	const { params } = meta;
	const patch: FenceParamsPatch = {
		width: params.width ?? null,
		height: params.height ?? null,
		align: params.align === 'left' ? null : params.align,
		caption: params.caption === '' ? null : params.caption,
		grid: params.grid === 'loose' ? 'loose' : null,
		legend: params.legend === 'off' ? 'off' : null,
		labels: params.labels === 'on' ? 'on' : null,
		zoom: params.zoom === 'slider' ? 'slider' : null,
		data: params.data === '' ? null : params.data,
	};
	let info = serializeFenceParams(meta.language, patch);
	// `ratio=lock` is not a patch key of serializeFenceParams, so add it here.
	if (params.lockRatio) {
		info = `${info} ratio=lock`;
	}
	const fence = '`'.repeat(fenceLength(meta.source));
	return `${fence}${info}\n${meta.source}\n${fence}`;
}

/** Longest backtick run in the body plus one, never shorter than three. */
function fenceLength(source: string): number {
	let longest = 0;
	for (const match of source.matchAll(/`+/g)) {
		longest = Math.max(longest, match[0].length);
	}
	return Math.max(3, longest + 1);
}

/** Wiki embed for a saved image; a width alias keeps hi-dpi images in size. */
export function embedLink(path: string, displayWidth?: number): string {
	if (
		typeof displayWidth === 'number' &&
		Number.isFinite(displayWidth) &&
		displayWidth > 0
	) {
		return `![[${path}|${Math.round(displayWidth)}]]`;
	}
	return `![[${path}]]`;
}
