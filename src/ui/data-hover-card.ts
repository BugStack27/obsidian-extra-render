import { dataAccessFor } from '../data/access';
import type { ColumnType, DataTable } from '../data/types';
import { t } from '../i18n';

/** Values a column card previews; the rest collapse into an ellipsis row. */
const PREVIEW_VALUES = 6;
/** Grid shown for a whole `data=` source before summarising the rest. */
const PREVIEW_ROWS = 4;
const PREVIEW_COLUMNS = 4;
/** Available column chips an unknown-column card lists. */
const AVAILABLE_CHIPS = 12;
/** Long enough that passing the pointer over a chip does not flash a card. */
const SHOW_DELAY = 260;

export interface HoverCardHandle {
	destroy(): void;
}

/**
 * The card every data hover shares: column values, source grids and data
 * errors all use this chrome so the three entry points look like one feature.
 * `floating` cards position themselves over the page; tooltip hosts (CodeMirror)
 * pass `false` and do the positioning themselves.
 */
export function createHoverCard(floating = false): HTMLElement {
	const card = document.body.createDiv({ cls: 'mf-hover-card' });
	if (floating) {
		card.addClass('is-floating');
	}
	return card;
}

/**
 * A host for CodeMirror to own, wrapping the visual card. CodeMirror exposes
 * the returned element as `.cm-tooltip` and themes it (background, border,
 * shadow) with its own defaults; the `.mf-hover-host` class resets those so
 * only the inner card paints — no stray rim around it.
 */
export function createTooltipCard(): { host: HTMLElement; card: HTMLElement } {
	const host = createDiv({ cls: 'mf-hover-host' });
	const card = host.createDiv({ cls: 'mf-hover-card' });
	return { host, card };
}

/** Paints one column: header, mini value table, range and warning footer. */
export function buildColumnCard(
	card: HTMLElement,
	table: DataTable,
	index: number,
): void {
	const column = table.columns[index];
	if (!column) {
		return;
	}
	resetCard(card);
	setHead(
		card,
		`@${column.name}`,
		`${typeName(column.type)} · ${t('data.rows', { count: table.rows.length })}`,
	);

	const columnBody = card.createDiv({ cls: 'mf-hover-body' });
	// Alignment follows the column, not the cell: a null in a numeric column
	// has to sit on the same right edge as its neighbours.
	const numeric = column.type === 'number';
	const list = columnBody.createDiv({ cls: 'mf-hover-values' });
	for (const [rowIndex, row] of table.rows.slice(0, PREVIEW_VALUES).entries()) {
		const cell = row[index];
		list.createSpan({ cls: 'mf-hover-row-idx', text: String(rowIndex + 1) });
		const value = list.createSpan({
			cls: numeric ? 'mf-hover-value is-number' : 'mf-hover-value',
			text: cell === null || cell === undefined ? '—' : String(cell),
		});
		if (cell === null || cell === undefined) {
			value.addClass('is-null');
		}
	}
	if (table.rows.length > PREVIEW_VALUES) {
		list.createSpan({ cls: 'mf-hover-row-idx' });
		list.createSpan({
			cls: numeric
				? 'mf-hover-value is-more is-number'
				: 'mf-hover-value is-more',
			text: '…',
		});
	}

	const foot = card.createDiv({ cls: 'mf-hover-foot' });
	const range = column.type === 'number' ? numericRange(table, index) : null;
	const bad = table.warnings.filter(
		(warning) => warning.column === column.name,
	).length;
	if (range !== null) {
		foot.createSpan({ text: t('hover.range', { min: range[0], max: range[1] }) });
	}
	if (bad > 0) {
		if (range !== null) {
			foot.createSpan({ text: ' · ' });
		}
		foot.createSpan({
			cls: 'mf-hover-warn',
			text: t('hover.badCells', { count: bad }),
		});
	}
	foot.createSpan({ cls: 'mf-hover-source', text: table.source });
}

/** Paints the whole `data=` source as a compact grid. */
export function buildSourceCard(card: HTMLElement, table: DataTable): void {
	resetCard(card);
	const kind = table.kind === 'block' ? t('editor.kindTable') : t('editor.kindFile');
	setHead(
		card,
		`data=${table.source}`,
		[
			kind,
			t('data.rows', { count: table.rows.length }),
			t('hover.columnsSummary', { count: table.columns.length }),
		].join(' · '),
	);

	const grid = card.createDiv({ cls: 'mf-hover-body' }).createDiv({
		cls: 'mf-hover-grid',
	});
	const element = grid.createEl('table');
	const columns = table.columns.slice(0, PREVIEW_COLUMNS);
	const headRow = element.createEl('thead').createEl('tr');
	for (const column of columns) {
		headRow.createEl('th', { text: column.name });
	}
	const bodyRows = element.createEl('tbody');
	for (const row of table.rows.slice(0, PREVIEW_ROWS)) {
		const tr = bodyRows.createEl('tr');
		for (let index = 0; index < columns.length; index++) {
			const cell = row[index];
			const td = tr.createEl('td', {
				text: cell === null || cell === undefined ? '—' : String(cell),
			});
			if (cell === null || cell === undefined) {
				td.addClass('is-null');
			} else if (typeof cell === 'number') {
				td.addClass('is-number');
			}
		}
	}

	const more: string[] = [];
	if (table.rows.length > PREVIEW_ROWS) {
		more.push(t('hover.moreRows', { count: table.rows.length - PREVIEW_ROWS }));
	}
	if (table.columns.length > PREVIEW_COLUMNS) {
		more.push(
			t('hover.moreColumns', { count: table.columns.length - PREVIEW_COLUMNS }),
		);
	}
	if (more.length > 0) {
		grid.createDiv({ cls: 'mf-hover-more', text: more.join(' · ') });
	}
}

/**
 * Paints an error state: the reason first, then — when the failure was a bad
 * column name — the names that do exist, so the fix is visible in the card.
 */
export function buildErrorCard(
	card: HTMLElement,
	title: string,
	message: string,
	available: string[] = [],
): void {
	resetCard(card);
	card.addClass('is-error');
	setHead(card, title, '');
	const errorBody = card.createDiv({ cls: 'mf-hover-body' });
	errorBody.createDiv({ cls: 'mf-hover-msg is-error', text: message });
	if (available.length > 0) {
		errorBody.createDiv({ cls: 'mf-hover-available', text: t('hover.available') });
		const chips = errorBody.createDiv({ cls: 'mf-hover-chips' });
		for (const name of available.slice(0, AVAILABLE_CHIPS)) {
			chips.createSpan({ cls: 'mf-hover-chip', text: `@${name}` });
		}
		if (available.length > AVAILABLE_CHIPS) {
			chips.createSpan({ cls: 'mf-hover-chip', text: '…' });
		}
	}
}

export function buildLoadingCard(card: HTMLElement, title: string): void {
	resetCard(card);
	setHead(card, title, '');
	card
		.createDiv({ cls: 'mf-hover-body' })
		.createDiv({ cls: 'mf-hover-msg', text: t('editor.dataLoading') });
}

/**
 * Resolves `spec` and paints the card for one `@name` reference. The loading
 * state is painted synchronously; a slow read may finish after the card was
 * removed, which is harmless because it only touches a detached node.
 */
export async function fillColumnCard(
	card: HTMLElement,
	name: string,
	spec: string,
	sourcePath: string,
): Promise<void> {
	if (spec.trim() === '') {
		buildErrorCard(card, `@${name}`, t('hover.noData'));
		return;
	}
	const access = dataAccessFor(sourcePath);
	if (!access) {
		buildErrorCard(card, `data=${spec}`, t('error.dataUnavailable'));
		return;
	}
	buildLoadingCard(card, `@${name}`);
	try {
		const result = await access.resolve(spec);
		if (!result.ok) {
			buildErrorCard(card, `data=${spec}`, result.error);
			return;
		}
		const index = result.table.columns.findIndex(
			(column) => column.name === name,
		);
		if (index < 0) {
			buildErrorCard(
				card,
				`@${name}`,
				t('hover.unknownColumn'),
				result.table.columns.map((column) => column.name),
			);
			return;
		}
		buildColumnCard(card, result.table, index);
	} catch (err) {
		buildErrorCard(card, `data=${spec}`, readFailure(err));
	}
}

/** Resolves `spec` and paints the compact grid for the whole source. */
export async function fillSourceCard(
	card: HTMLElement,
	spec: string,
	sourcePath: string,
): Promise<void> {
	const access = dataAccessFor(sourcePath);
	if (!access) {
		buildErrorCard(card, `data=${spec}`, t('error.dataUnavailable'));
		return;
	}
	buildLoadingCard(card, `data=${spec}`);
	try {
		const result = await access.resolve(spec);
		if (!result.ok) {
			buildErrorCard(card, `data=${spec}`, result.error);
			return;
		}
		buildSourceCard(card, result.table);
	} catch (err) {
		buildErrorCard(card, `data=${spec}`, readFailure(err));
	}
}

/**
 * Lifecycle for hovering a chip: delayed show, no trapping (the card ignores
 * the pointer and simply hides on leave), and one handle to destroy it all.
 */
export function attachHoverCard(
	anchor: HTMLElement,
	fill: (card: HTMLElement) => void | Promise<void>,
): HoverCardHandle {
	let card: HTMLElement | null = null;
	let timer: number | null = null;
	let destroyed = false;

	const removeCard = (): void => {
		if (timer !== null) {
			window.clearTimeout(timer);
			timer = null;
		}
		card?.remove();
		card = null;
	};

	const show = async (): Promise<void> => {
		if (destroyed) {
			return;
		}
		const host = createHoverCard(true);
		card = host;
		// Rough position first so an async fill never leaves the card at 0,0.
		placeCard(host, anchor);
		try {
			await fill(host);
		} catch {
			// A broken fill must not leave an empty card floating.
			if (card === host) {
				removeCard();
			}
			return;
		}
		if (destroyed || card !== host) {
			host.remove();
			return;
		}
		placeCard(host, anchor);
	};

	const onEnter = (): void => {
		removeCard();
		timer = window.setTimeout(() => {
			timer = null;
			void show();
		}, SHOW_DELAY);
	};
	const onLeave = (): void => removeCard();

	anchor.addEventListener('mouseenter', onEnter);
	anchor.addEventListener('mouseleave', onLeave);
	// Clicking (e.g. inserting a column chip) must not leave the card behind.
	anchor.addEventListener('pointerdown', onLeave);

	return {
		destroy(): void {
			destroyed = true;
			anchor.removeEventListener('mouseenter', onEnter);
			anchor.removeEventListener('mouseleave', onLeave);
			anchor.removeEventListener('pointerdown', onLeave);
			removeCard();
		},
	};
}

/** Anchors a floating card under the chip, flipping side and edge at bounds. */
export function placeCard(card: HTMLElement, anchor: HTMLElement): void {
	const box = anchor.getBoundingClientRect();
	const width = card.offsetWidth;
	const height = card.offsetHeight;

	let left = box.left;
	if (left + width > window.innerWidth - 8) {
		left = Math.max(8, window.innerWidth - width - 8);
	}
	let top = box.bottom + 6;
	if (top + height > window.innerHeight - 8) {
		top = Math.max(8, box.top - height - 6);
	}
	card.style.left = `${Math.round(left)}px`;
	card.style.top = `${Math.round(top)}px`;
}

function resetCard(card: HTMLElement): void {
	card.empty();
	card.removeClass('is-error');
}

function setHead(card: HTMLElement, title: string, meta: string): void {
	const head = card.createDiv({ cls: 'mf-hover-head' });
	head.createSpan({ cls: 'mf-hover-title', text: title });
	if (meta !== '') {
		head.createSpan({ cls: 'mf-hover-meta', text: meta });
	}
}

function typeName(type: ColumnType): string {
	return type === 'number' ? t('data.typeNumber') : t('data.typeString');
}

/** Min/max over the column's numeric cells; null when none parse. */
function numericRange(table: DataTable, index: number): [number, number] | null {
	let min: number | null = null;
	let max: number | null = null;
	for (const row of table.rows) {
		const cell = row[index];
		if (typeof cell !== 'number') {
			continue;
		}
		if (min === null || cell < min) {
			min = cell;
		}
		if (max === null || cell > max) {
			max = cell;
		}
	}
	if (min === null || max === null) {
		return null;
	}
	return [min, max];
}

function readFailure(err: unknown): string {
	return t('error.dataReadFailed', {
		detail: err instanceof Error ? err.message : String(err),
	});
}
