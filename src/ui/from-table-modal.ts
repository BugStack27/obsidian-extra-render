import { App, Modal, type Editor } from 'obsidian';
import JSON5 from 'json5';
import { createBlock } from '../renderer/create-block';
import type { FenceBlock, RenderDefaults } from '../renderer/fence-block';
import type { TrackChart } from '../renderer/reading-view';
import { parseFenceParams } from '../utils/fence-params';
import { injectColumns } from '../data/inject';
import { convertRows, inferColumnTypes } from '../data/columns';
import type { DataTable } from '../data/types';
import type { BlockIdPlan, ParsedTable, TableRange } from '../data/table-block';
import { buildFromTable, type TableChartKind } from '../templates/from-table';
import { t } from '../i18n';

export interface FromTableModalOptions {
	table: ParsedTable;
	/** Note path, so the preview resolves like the eventual block. */
	sourcePath: string;
	getDefaults: () => RenderDefaults;
	track: TrackChart;
	onInsert: (kind: TableChartKind) => void;
}

const KINDS: { value: TableChartKind; key: 'fromTable.kindBar' | 'fromTable.kindLine' | 'fromTable.kindArea' }[] = [
	{ value: 'bar', key: 'fromTable.kindBar' },
	{ value: 'line', key: 'fromTable.kindLine' },
	{ value: 'area', key: 'fromTable.kindArea' },
];

/** Picks the chart type, previews it with the table's own data, then inserts. */
export class FromTableModal extends Modal {
	private kind: TableChartKind = 'bar';
	private previewBlock: FenceBlock | null = null;
	private untrack: (() => void) | null = null;
	private previewHost: HTMLElement | null = null;
	private readonly kindButtons = new Map<TableChartKind, HTMLElement>();

	constructor(
		app: App,
		private readonly options: FromTableModalOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('mf-from-table-modal');
		this.titleEl.setText(t('fromTable.title'));
		this.contentEl.createEl('p', {
			cls: 'mf-modal-hint',
			text: t('fromTable.hint'),
		});

		const kinds = this.contentEl.createDiv({ cls: 'mf-from-table-kinds' });
		for (const entry of KINDS) {
			const button = kinds.createEl('button', {
				attr: { type: 'button' },
				text: t(entry.key),
			});
			button.addEventListener('click', () => this.select(entry.value));
			this.kindButtons.set(entry.value, button);
		}

		this.previewHost = this.contentEl.createDiv({
			cls: 'mf-from-table-preview',
		});

		const actions = this.contentEl.createDiv({ cls: 'mf-modal-actions' });
		actions
			.createEl('button', { text: t('fromTable.cancel') })
			.addEventListener('click', () => this.close());
		actions
			.createEl('button', {
				cls: 'mod-cta',
				attr: { type: 'button' },
				text: t('fromTable.insert'),
			})
			.addEventListener('click', () => {
				this.close();
				this.options.onInsert(this.kind);
			});

		this.select('bar');
	}

	onClose(): void {
		this.disposePreview();
		this.previewHost = null;
		this.kindButtons.clear();
		this.contentEl.empty();
	}

	private select(kind: TableChartKind): void {
		this.kind = kind;
		for (const [value, button] of this.kindButtons) {
			button.toggleClass('mod-cta', value === kind);
		}
		this.renderPreview();
	}

	/**
	 * The preview carries inline data: the table's block id does not exist in
	 * the file until Insert writes it, so resolving `data=` now would fail.
	 */
	private previewSource(): string | null {
		const built = buildFromTable(this.options.table, this.kind);
		if (!built.ok) {
			return null;
		}
		let parsed: unknown;
		try {
			parsed = JSON5.parse(built.source);
		} catch {
			return null;
		}
		if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
			return null;
		}

		const { header, rows } = this.options.table;
		const types = inferColumnTypes(header, rows);
		const converted = convertRows(header, rows, types);
		const table: DataTable = {
			source: t('fromTable.previewSource'),
			resolvedPath: this.options.sourcePath,
			kind: 'block',
			columns: header.map((name, index) => ({
				name,
				type: types[index] ?? 'string',
			})),
			rows: converted.rows,
			warnings: converted.warnings,
			notes: [],
		};
		const injected = injectColumns(parsed as Record<string, unknown>, table);
		if (!injected.ok) {
			return null;
		}
		return JSON.stringify(injected.option, null, 2);
	}

	private renderPreview(): void {
		this.disposePreview();
		const host = this.previewHost;
		if (!host) {
			return;
		}
		host.empty();
		const source = this.previewSource();
		if (source === null) {
			host.createDiv({
				cls: 'mf-from-table-preview-error',
				text: t('fromTable.previewFailed'),
			});
			return;
		}
		this.previewBlock = createBlock(
			'echarts',
			host,
			source,
			parseFenceParams('echarts'),
			{ onResizeEnd: () => undefined, onCaptionCommit: () => undefined },
			this.options.getDefaults(),
			this.options.sourcePath,
		);
		this.untrack = this.options.track(this.previewBlock);
	}

	private disposePreview(): void {
		this.untrack?.();
		this.untrack = null;
		this.previewBlock?.dispose();
		this.previewBlock = null;
	}
}

/**
 * Writes the table's block id (when it has none) and the chart block below the
 * table in one editor change, so a single undo removes both. The caret lands
 * after the closing fence, where live preview renders the chart.
 */
export function insertChartFromTable(
	editor: Editor,
	range: TableRange,
	plan: BlockIdPlan,
	kind: TableChartKind,
): boolean {
	const built = buildFromTable(range.table, kind);
	if (!built.ok) {
		return false;
	}
	const idPart = range.id === null ? `\n^${plan.id}` : '';
	const block = `${idPart}\n\n\`\`\`echarts data=#^${plan.id}\n${built.source}\n\`\`\`\n`;
	const anchor = range.idLine ?? range.endLine;
	const anchorText = editor.getLine(anchor);
	const from = editor.posToOffset({ line: anchor, ch: anchorText.length });
	editor.replaceRange(block, { line: anchor, ch: anchorText.length });
	editor.setCursor(editor.offsetToPos(from + block.length));
	return true;
}
