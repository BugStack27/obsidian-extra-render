/**
 * Builds an echarts option bound to a Markdown table. The generated block
 * references the table through `data=` placeholders, so editing the table
 * keeps the chart in sync; only the chart type differs between archetypes.
 *
 * Pure: no i18n or Obsidian imports, so the offline check script can run it.
 */

import { inferColumnTypes } from '../data/columns.ts';
import { generateBlockId, type ParsedTable } from '../data/table-block.ts';

export type TableChartKind = 'bar' | 'line' | 'area';

export type FromTableResult =
	| { ok: true; source: string }
	| { ok: false; reason: 'empty' | 'noNumeric' };

/**
 * Picks the category column and the value columns:
 * - the first text column is the category (months, names, …);
 * - without one, the first numeric column becomes the category (years);
 * - a single numeric column charts on row indices.
 */
export function buildFromTable(
	table: ParsedTable,
	kind: TableChartKind,
): FromTableResult {
	const { header, rows } = table;
	if (rows.length === 0) {
		return { ok: false, reason: 'empty' };
	}
	const types = inferColumnTypes(header, rows);
	// A placeholder is the whole string `@name`, so a column whose name is
	// empty or starts with `@` cannot be referenced at all; duplicate names
	// would make two series read the same column. Skip those instead of
	// emitting a chart that renders but silently shows the wrong data.
	const counts = new Map<string, number>();
	for (const name of header) {
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	const seen = new Set<string>();
	const usable = header
		.map((name, index) => ({ name, index, type: types[index] ?? 'string' }))
		.filter(({ name }) => {
			// Duplicates are ambiguous: injection resolves the name to the last
			// matching column, so referencing it would silently read the wrong
			// values. Skip the name entirely rather than guess.
			if (
				name.trim() === '' ||
				name.startsWith('@') ||
				(counts.get(name) ?? 0) > 1 ||
				seen.has(name)
			) {
				return false;
			}
			seen.add(name);
			return true;
		});
	const numeric = usable.filter((column) => column.type === 'number');
	if (numeric.length === 0) {
		return { ok: false, reason: 'noNumeric' };
	}

	const firstText = usable.find((column) => column.type === 'string');
	let categoryIndex: number | null = firstText?.index ?? null;
	let valueColumns = numeric.filter(({ index }) => index !== categoryIndex);
	if (categoryIndex === null && numeric.length >= 2) {
		categoryIndex = numeric[0]?.index ?? null;
		valueColumns = numeric.slice(1);
	}

	const series = valueColumns.map(({ name }) => ({
		name,
		type: kind === 'bar' ? 'bar' : 'line',
		data: `@${name}`,
		...(kind === 'area' ? { stack: 'total', areaStyle: {} } : {}),
	}));
	const categoryName =
		categoryIndex === null ? null : (header[categoryIndex] ?? '');

	const option: Record<string, unknown> = {
		tooltip: { trigger: 'axis' },
		xAxis:
			categoryName === null
				? { type: 'category' }
				: { type: 'category', data: `@${categoryName}` },
		yAxis: { type: 'value' },
		series,
	};
	if (series.length > 1) {
		option.legend = { bottom: 0 };
	}

	return { ok: true, source: JSON.stringify(option, null, 2) };
}

/** The fenced echarts block that reads the table, or null when it cannot chart. */
export function buildChartBlock(
	table: ParsedTable,
	kind: TableChartKind,
	id: string,
): string | null {
	const built = buildFromTable(table, kind);
	if (!built.ok) {
		return null;
	}
	return `\`\`\`echarts data=#^${id}\n${built.source}\n\`\`\``;
}

export interface CsvChartInsertionPlan {
	id: string;
	/** 0-based line after which the new lines go. */
	anchorLine: number;
	/** Lines to place after `anchorLine`, including the trailing blank. */
	lines: string[];
}

/**
 * Plans the id line (when the fenced block has none) and the chart block that
 * follows it. `closeLine` is the 0-based closing fence of the source block.
 */
export function planChartBlockInsertion(
	lines: readonly string[],
	closeLine: number,
	table: ParsedTable,
	kind: TableChartKind,
	noteText: string,
): CsvChartInsertionPlan | null {
	const existing = /^\s*\^([A-Za-z0-9-]+)\s*$/.exec(lines[closeLine + 1] ?? '');
	const id = existing?.[1] ?? generateBlockId(noteText);
	const chart = buildChartBlock(table, kind, id);
	if (chart === null) {
		return null;
	}
	return {
		id,
		anchorLine: existing !== null ? closeLine + 1 : closeLine,
		lines: [
			...(existing !== null ? [] : [`^${id}`]),
			'',
			...chart.split('\n'),
			'',
		],
	};
}
