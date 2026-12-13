/** Minimum chart size enforced both when parsing fence params and while dragging. */
export const MIN_WIDTH = 240;
export const MIN_HEIGHT = 140;

export interface FenceSize {
	width?: number;
	height?: number;
}

/** Horizontal placement of a block that has an explicit width. */
export type BlockAlign = 'left' | 'center' | 'right';

/** `off` hides the chart legend; `on` is the default and writes no token. */
export type LegendMode = 'on' | 'off';

/** `on` shows data labels on every series; `off` is the default. */
export type LabelsMode = 'on' | 'off';

/** `slider` adds a zoom slider plus inside zoom; `off` is the default. */
export type ZoomMode = 'off' | 'slider';

/**
 * `compact` fits the ECharts grid closely around the axis labels; `loose`
 * keeps ECharts' own 60px bottom / 10% side padding.
 */
export type ChartGrid = 'compact' | 'loose';

/** Everything an `echarts` / `svg` fence line carries besides its language. */
export interface FenceParams extends FenceSize {
	align: BlockAlign;
	/** Caption shown under the block; editable in place by clicking it. */
	caption: string;
	/** Dragging keeps the current width-to-height ratio. */
	lockRatio: boolean;
	/** Grid spacing inside an echarts block. */
	grid: ChartGrid;
	/** Legend visibility; `on` is the default. */
	legend: LegendMode;
	/** Data labels on every series; `off` is the default. */
	labels: LabelsMode;
	/** Zoom slider plus inside zoom; `off` is the default. */
	zoom: ZoomMode;
	/**
	 * External data source for `@column` placeholders: a vault path
	 * (`sales.csv`) or a table in this note addressed by block id (`#^tbl-1`).
	 * Empty when the option carries its data inline.
	 */
	data: string;
}

/**
 * Params to rewrite on a fence line. `undefined` keeps the current value and
 * `null` (or an empty string) removes the token altogether.
 */
export interface FenceParamsPatch {
	width?: number | null;
	height?: number | null;
	align?: BlockAlign | null;
	caption?: string | null;
	lockRatio?: boolean | null;
	grid?: ChartGrid | null;
	legend?: LegendMode | null;
	labels?: LabelsMode | null;
	zoom?: ZoomMode | null;
	data?: string | null;
}

interface InfoToken {
	key: string;
	value: string;
}

const ALIGNS: readonly string[] = ['left', 'center', 'right'];

const WHITESPACE = /\s/;

/**
 * Splits a fence info string into its language token and `key=value` tokens.
 * Values may be wrapped in double quotes, which allows spaces and escaped
 * quotes: `note="weekly \"net\" sales"`. Bare words after the language are
 * kept as value-less tokens so rewriting the line cannot drop them.
 */
function tokenize(info: string): { language: string; tokens: InfoToken[] } {
	const text = info.trim();
	const tokens: InfoToken[] = [];
	let language = '';
	let index = 0;

	while (index < text.length) {
		while (index < text.length && WHITESPACE.test(text[index] ?? '')) {
			index++;
		}
		if (index >= text.length) {
			break;
		}

		const keyStart = index;
		while (
			index < text.length &&
			!WHITESPACE.test(text[index] ?? '') &&
			text[index] !== '='
		) {
			index++;
		}
		const key = text.slice(keyStart, index);
		if (key === '') {
			index++;
			continue;
		}

		if (text[index] !== '=') {
			if (language === '') {
				language = key;
			} else {
				tokens.push({ key, value: '' });
			}
			continue;
		}

		index++;
		tokens.push({ key, value: readValue(text, index) });
		index = skipValue(text, index);
	}

	return { language, tokens };
}

/** Reads the value starting at `index`, honouring double quotes. */
function readValue(text: string, index: number): string {
	if (text[index] !== '"') {
		let end = index;
		while (end < text.length && !WHITESPACE.test(text[end] ?? '')) {
			end++;
		}
		return text.slice(index, end);
	}

	let value = '';
	let cursor = index + 1;
	while (cursor < text.length) {
		const char = text[cursor] ?? '';
		if (char === '\\' && cursor + 1 < text.length) {
			value += text[cursor + 1] ?? '';
			cursor += 2;
			continue;
		}
		if (char === '"') {
			return value;
		}
		value += char;
		cursor++;
	}
	// Unterminated quote: keep what was read rather than dropping the token.
	return value;
}

/** Returns the index right after the value that starts at `index`. */
function skipValue(text: string, index: number): number {
	if (text[index] !== '"') {
		let end = index;
		while (end < text.length && !WHITESPACE.test(text[end] ?? '')) {
			end++;
		}
		return end;
	}
	let cursor = index + 1;
	while (cursor < text.length) {
		const char = text[cursor] ?? '';
		if (char === '\\' && cursor + 1 < text.length) {
			cursor += 2;
			continue;
		}
		if (char === '"') {
			return cursor + 1;
		}
		cursor++;
	}
	return text.length;
}

/**
 * Parses `width=600 height=360 align=center` from a fence info
 * string such as `echarts width=600`. Width and height below the minimum are
 * clamped; unknown tokens are ignored.
 */
export function parseFenceParams(info: string): FenceParams {
	const params: FenceParams = {
		align: 'left',
		caption: '',
		lockRatio: false,
		grid: 'compact',
		legend: 'on',
		labels: 'off',
		zoom: 'off',
		data: '',
	};

	for (const token of tokenize(info).tokens) {
		if (token.key === 'width' || token.key === 'height') {
			const value = Number.parseInt(token.value, 10);
			if (Number.isNaN(value)) {
				continue;
			}
			if (token.key === 'width') {
				params.width = Math.max(MIN_WIDTH, value);
			} else {
				params.height = Math.max(MIN_HEIGHT, value);
			}
		} else if (token.key === 'align') {
			if (ALIGNS.includes(token.value)) {
				params.align = token.value as BlockAlign;
			}
		} else if (token.key === 'caption') {
			params.caption = token.value;
		} else if (token.key === 'ratio') {
			params.lockRatio = token.value === 'lock';
		} else if (token.key === 'grid') {
			if (token.value === 'compact' || token.value === 'loose') {
				params.grid = token.value;
			}
		} else if (token.key === 'legend') {
			if (token.value === 'off') {
				params.legend = 'off';
			}
		} else if (token.key === 'labels') {
			if (token.value === 'on') {
				params.labels = 'on';
			}
		} else if (token.key === 'zoom') {
			if (token.value === 'slider') {
				params.zoom = 'slider';
			}
		} else if (token.key === 'data') {
			params.data = token.value;
		}
	}

	return params;
}

/**
 * Returns the params after applying a patch, without going through the fence
 * line. Used to update a mounted block immediately, before the write lands.
 */
export function mergeFenceParams(
	params: FenceParams,
	patch: FenceParamsPatch,
): FenceParams {
	const next: FenceParams = { ...params };
	if (patch.width !== undefined) {
		next.width = patch.width === null ? undefined : patch.width;
	}
	if (patch.height !== undefined) {
		next.height = patch.height === null ? undefined : patch.height;
	}
	if (patch.align !== undefined) {
		next.align = patch.align ?? 'left';
	}
	if (patch.caption !== undefined) {
		next.caption = patch.caption ?? '';
	}
	if (patch.lockRatio !== undefined) {
		next.lockRatio = patch.lockRatio ?? false;
	}
	if (patch.grid !== undefined) {
		next.grid = patch.grid ?? 'compact';
	}
	if (patch.legend !== undefined) {
		next.legend = patch.legend ?? 'on';
	}
	if (patch.labels !== undefined) {
		next.labels = patch.labels ?? 'off';
	}
	if (patch.zoom !== undefined) {
		next.zoom = patch.zoom ?? 'off';
	}
	if (patch.data !== undefined) {
		next.data = patch.data ?? '';
	}
	return next;
}

/**
 * Rewrites the tokens named in `patch`, keeping the language and every other
 * token untouched. A `null` or empty value deletes the token.
 */
export function serializeFenceParams(
	info: string,
	patch: FenceParamsPatch,
): string {
	const { language, tokens } = tokenize(info);

	for (const [key, raw] of Object.entries(patch)) {
		if (raw === undefined) {
			continue;
		}
		const index = tokens.findIndex((token) => token.key === key);
		const value = raw === null ? '' : String(raw);
		if (value === '') {
			if (index >= 0) {
				tokens.splice(index, 1);
			}
			continue;
		}
		if (index >= 0) {
			tokens[index] = { key, value };
		} else {
			tokens.push({ key, value });
		}
	}

	const parts = [language, ...tokens.map(formatToken)];
	return parts.filter((part) => part !== '').join(' ');
}

function formatToken(token: InfoToken): string {
	if (token.value === '') {
		return token.key;
	}
	if (WHITESPACE.test(token.value) || token.value.includes('"')) {
		// Quoted values are read back with `\\` and `\"` unescaped.
		const escaped = token.value
			.replace(/\\/g, '\\\\')
			.replace(/"/g, '\\"');
		return `${token.key}="${escaped}"`;
	}
	return `${token.key}=${token.value}`;
}
