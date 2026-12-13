/**
 * Column typing and cell conversion shared by every data consumer: the
 * `data=` resolver, the csv block and the table-to-chart generator all read
 * their numbers through this exact code path.
 *
 * Pure data handling: no i18n, no Obsidian imports, so it can run in the
 * offline check scripts.
 */

import { isNullish, toNumber } from './csv.ts';
import type { ColumnType, DataWarning } from './types';

/** How many leading non-empty cells decide a column's type. */
const TYPE_SAMPLE = 50;

/**
 * A column is numeric when every sampled non-empty cell parses as a number.
 * A single unparseable cell in the sample downgrades the column to text, so a
 * stray header row cannot silently turn numbers into strings mid-column.
 */
export function inferColumnTypes(
	header: string[],
	rawRows: string[][],
): ColumnType[] {
	return header.map((_, columnIndex) => inferType(rawRows, columnIndex));
}

/** Converts cells according to the inferred types and collects bad numerics. */
export function convertRows(
	header: string[],
	rawRows: string[][],
	types: ColumnType[],
): { rows: (string | number | null)[][]; warnings: DataWarning[] } {
	const warnings: DataWarning[] = [];
	const rows = rawRows.map((cells, rowIndex) =>
		header.map((_, columnIndex) => {
			const raw = (cells[columnIndex] ?? '').trim();
			if (types[columnIndex] === 'string') {
				return raw;
			}
			if (isNullish(raw)) {
				return null;
			}
			const value = toNumber(raw);
			if (value === null) {
				warnings.push({
					row: rowIndex + 1,
					column: header[columnIndex] ?? '',
					value: raw,
				});
				return null;
			}
			return value;
		}),
	);
	return { rows, warnings };
}

/** True when any row does not have one cell per column. */
export function isJagged(header: string[], rawRows: string[][]): boolean {
	return rawRows.some((cells) => cells.length !== header.length);
}

function inferType(rows: string[][], columnIndex: number): ColumnType {
	let sampled = 0;
	for (const cells of rows) {
		const raw = (cells[columnIndex] ?? '').trim();
		if (isNullish(raw)) {
			continue;
		}
		if (toNumber(raw) === null) {
			return 'string';
		}
		sampled++;
		if (sampled >= TYPE_SAMPLE) {
			break;
		}
	}
	// An all-empty column is treated as text: ECharts renders nulls as gaps,
	// which would look like a broken chart rather than an empty one.
	return sampled === 0 ? 'string' : 'number';
}
