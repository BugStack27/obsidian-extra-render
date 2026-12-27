import type { FenceParams } from '../utils/fence-params';
import type { ColumnType } from '../data/types';
import {
	detectDelimiter,
	dropBlankRows,
	isNullish,
	parseDelimited,
	toNumber,
} from '../data/csv';
import { inferColumnTypes } from '../data/columns';
import {
	FenceBlock,
	type FenceBlockCallbacks,
	type RenderDefaults,
} from './fence-block';
import { t } from '../i18n';

/** Rows drawn at most; the rest stay in the source and the footer says so. */
export const MAX_RENDER_ROWS = 500;

interface SortState {
	column: number;
	dir: 'asc' | 'desc';
}

/** A sortable, read-only view of a delimited body. */
export class CsvBlock extends FenceBlock {
	private header: string[] = [];
	/** Display cells, padded to the header width; raw text is preserved. */
	private rows: string[][] = [];
	private types: ColumnType[] = [];
	private jagged = false;
	private badCells = 0;
	private sort: SortState | null = null;

	constructor(
		containerEl: HTMLElement,
		source: string,
		params: FenceParams,
		callbacks: FenceBlockCallbacks,
		defaults: RenderDefaults,
	) {
		super(containerEl, {
			source,
			params,
			defaultWidth: defaults.defaultWidth,
			defaultHeight: defaults.defaultHeight,
			autoHeight: params.height === undefined,
			lockAspect: false,
			callbacks,
		});
		this.safeMount();
	}

	/** A table has no canvas to export; the menu hides image export for csv. */
	exportPng(): Promise<Blob | null> {
		return Promise.resolve(null);
	}

	protected autoHeightNow(): boolean {
		return this.params.height === undefined;
	}

	protected mount(): void {
		this.clearFailure();
		this.contentEl.addClass('mf-csv-content');

		const grid = dropBlankRows(
			parseDelimited(this.source, detectDelimiter(this.source)),
		);
		if (grid.length === 0) {
			this.fail(t('error.csvEmpty'));
			return;
		}
		const [headerRow = [], ...dataRows] = grid;
		if (dataRows.length === 0) {
			this.fail(t('error.csvNoRows'));
			return;
		}

		// Ragged rows are widened instead of truncated: a missing cell would
		// otherwise vanish from the table without any trace.
		const width = Math.max(
			headerRow.length,
			...dataRows.map((row) => row.length),
		);
		this.header = Array.from({ length: width }, (_, index) => {
			const name = (headerRow[index] ?? '').trim();
			return name === '' ? `column ${index + 1}` : name;
		});
		this.jagged = dataRows.some((row) => row.length !== headerRow.length);
		this.rows = dataRows.map((row) =>
			this.header.map((_, index) => (row[index] ?? '').trim()),
		);
		this.types = inferColumnTypes(this.header, this.rows);
		this.badCells = 0;
		this.types.forEach((type, column) => {
			if (type !== 'number') {
				return;
			}
			for (const row of this.rows) {
				const raw = row[column] ?? '';
				if (!isNullish(raw) && toNumber(raw) === null) {
					this.badCells++;
				}
			}
		});
		this.render();
	}

	protected unmount(): void {
		this.contentEl.removeClass('mf-csv-content');
		this.contentEl.empty();
	}

	private render(): void {
		this.contentEl.empty();
		const wrap = this.contentEl.createDiv({ cls: 'mf-csv-table-wrap' });
		const table = wrap.createEl('table', { cls: 'mf-csv-table' });
		const head = table.createEl('thead');
		const headRow = head.createEl('tr');
		this.header.forEach((name, index) => {
			const cell = headRow.createEl('th', {
				attr: { scope: 'col', tabindex: '0', title: t('csv.sortHint') },
			});
			cell.createSpan({ text: name });
			if (this.sort?.column === index) {
				cell.createSpan({
					cls: 'mf-csv-sort',
					text: this.sort.dir === 'asc' ? '▲' : '▼',
				});
				cell.addClass('is-sorted');
			}
			if (this.types[index] === 'number') {
				cell.addClass('is-number');
			}
			cell.addEventListener('click', () => this.toggleSort(index));
			cell.addEventListener('keydown', (ev) => {
				if (ev.key === 'Enter' || ev.key === ' ') {
					ev.preventDefault();
					this.toggleSort(index);
				}
			});
		});

		const body = table.createEl('tbody');
		for (const row of this.displayRows()) {
			const tr = body.createEl('tr');
			this.header.forEach((_, index) => {
				const raw = row[index] ?? '';
				const empty = isNullish(raw);
				const cell = tr.createEl('td', { text: empty ? '—' : raw });
				if (this.types[index] === 'number') {
					cell.addClass('is-number');
				}
				if (empty) {
					cell.addClass('is-null');
				}
			});
		}

		const footer = this.contentEl.createDiv({ cls: 'mf-csv-footer' });
		const parts = [
			t('csv.rowsSummary', {
				rows: this.rows.length,
				columns: this.header.length,
			}),
		];
		if (this.jagged) {
			parts.push(t('csv.jagged'));
		}
		if (this.badCells > 0) {
			parts.push(t('csv.badCells', { count: this.badCells }));
		}
		if (this.rows.length > MAX_RENDER_ROWS) {
			parts.push(t('csv.truncated', { shown: MAX_RENDER_ROWS }));
		}
		footer.setText(parts.join(' · '));
	}

	/** Asc → desc → original, so the source order is always recoverable. */
	private toggleSort(column: number): void {
		if (this.sort === null || this.sort.column !== column) {
			this.sort = { column, dir: 'asc' };
		} else if (this.sort.dir === 'asc') {
			this.sort = { column, dir: 'desc' };
		} else {
			this.sort = null;
		}
		this.render();
	}

	private displayRows(): string[][] {
		const sort = this.sort;
		if (sort === null) {
			return this.rows.slice(0, MAX_RENDER_ROWS);
		}
		const factor = sort.dir === 'asc' ? 1 : -1;
		const numeric = this.types[sort.column] === 'number';
		return [...this.rows]
			.sort((left, right) => {
				const a = sortKey(left[sort.column] ?? '', numeric);
				const b = sortKey(right[sort.column] ?? '', numeric);
				// Missing cells sink to the bottom in both directions.
				if (a === null && b === null) {
					return 0;
				}
				if (a === null) {
					return 1;
				}
				if (b === null) {
					return -1;
				}
				if (typeof a === 'number' && typeof b === 'number') {
					return (a - b) * factor;
				}
				return (
					String(a).localeCompare(String(b), undefined, { numeric: true }) *
					factor
				);
			})
			.slice(0, MAX_RENDER_ROWS);
	}
}

function sortKey(raw: string, numeric: boolean): string | number | null {
	if (isNullish(raw)) {
		return null;
	}
	if (!numeric) {
		return raw;
	}
	return toNumber(raw);
}
