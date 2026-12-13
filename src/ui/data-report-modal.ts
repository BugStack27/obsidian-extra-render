import { App, Modal } from 'obsidian';
import type { DataReport } from '../data/types';
import { t } from '../i18n';

const PREVIEW_ROWS = 8;
const PREVIEW_COLUMNS = 6;
const MAX_WARNINGS = 12;

/**
 * Shows what a `data=` source resolved to: encoding, column types, which
 * columns the option references, and the cells that could not be read.
 *
 * The dialog exists because the failure mode of a mis-mapped source is a chart
 * that renders successfully and means the wrong thing. Recent parsing facts
 * beat guessing from the picture.
 */
export class DataReportModal extends Modal {
	constructor(
		app: App,
		private readonly report: DataReport,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('mf-data-modal');
		this.titleEl.setText(t('data.title'));

		const body = this.contentEl.createDiv({ cls: 'mf-data-body' });
		const sourceRow = body.createDiv({ cls: 'mf-data-source' });
		sourceRow.createSpan({ cls: 'mf-data-label', text: t('data.source') });
		sourceRow.createEl('code', { text: `data="${this.report.source}"` });

		if (this.report.error !== '') {
			const error = body.createDiv({ cls: 'mf-data-error' });
			error.createDiv({ cls: 'mf-data-error-title', text: t('data.error') });
			error.createDiv({ cls: 'mf-data-error-text', text: this.report.error });
		}

		const table = this.report.table;
		if (!table) {
			body.createDiv({ cls: 'mf-data-hint', text: t('data.hint') });
			return;
		}

		const facts = body.createDiv({ cls: 'mf-data-notes' });
		for (const note of table.notes) {
			facts.createDiv({ cls: 'mf-data-note', text: note });
		}
		facts.createDiv({
			cls: 'mf-data-note',
			text: t('data.rows', { count: table.rows.length }),
		});

		this.renderColumns(body);
		this.renderPreview(body);
		this.renderWarnings(body);

		body.createDiv({ cls: 'mf-data-hint', text: t('data.hint') });
	}

	private renderColumns(parent: HTMLElement): void {
		const table = this.report.table;
		if (!table) {
			return;
		}
		parent.createDiv({ cls: 'mf-data-section', text: t('data.columns') });
		const list = parent.createDiv({ cls: 'mf-data-columns' });
		for (const column of table.columns) {
			const item = list.createDiv({ cls: 'mf-data-column' });
			item.createSpan({ cls: 'mf-data-column-name', text: column.name });
			item.createSpan({
				cls: 'mf-data-column-type',
				text:
					column.type === 'number'
						? t('data.typeNumber')
						: t('data.typeString'),
			});
			const used = this.report.used.includes(column.name);
			item.createSpan({
				cls: used ? 'mf-data-flag is-used' : 'mf-data-flag',
				text: used ? t('data.used') : t('data.unused'),
			});
		}
	}

	private renderPreview(parent: HTMLElement): void {
		const table = this.report.table;
		if (!table) {
			return;
		}
		parent.createDiv({ cls: 'mf-data-section', text: t('data.preview') });

		const wrap = parent.createDiv({ cls: 'mf-data-preview' });
		const element = wrap.createEl('table');
		const head = element.createEl('thead').createEl('tr');
		for (const column of table.columns.slice(0, PREVIEW_COLUMNS)) {
			head.createEl('th', { text: column.name });
		}
		const bodyEl = element.createEl('tbody');
		for (const row of table.rows.slice(0, PREVIEW_ROWS)) {
			const tr = bodyEl.createEl('tr');
			for (const cell of row.slice(0, PREVIEW_COLUMNS)) {
				// Nulls are drawn as a muted dash: they are the gaps ECharts gets.
				const text = cell === null ? '—' : String(cell);
				const td = tr.createEl('td', { text });
				if (cell === null) {
					td.addClass('is-null');
				} else if (typeof cell === 'number') {
					td.addClass('is-number');
				}
			}
		}
		if (table.columns.length > PREVIEW_COLUMNS) {
			wrap.createDiv({
				cls: 'mf-data-note',
				text: `+${table.columns.length - PREVIEW_COLUMNS}…`,
			});
		}
	}

	private renderWarnings(parent: HTMLElement): void {
		const warnings = this.report.table?.warnings ?? [];
		if (warnings.length === 0) {
			return;
		}
		parent.createDiv({ cls: 'mf-data-section', text: t('data.warnings') });
		const list = parent.createDiv({ cls: 'mf-data-warnings' });
		for (const warning of warnings.slice(0, MAX_WARNINGS)) {
			list.createDiv({
				cls: 'mf-data-warning',
				text: t('data.warningItem', {
					row: warning.row,
					column: warning.column,
					value: warning.value,
				}),
			});
		}
		if (warnings.length > MAX_WARNINGS) {
			list.createDiv({
				cls: 'mf-data-note',
				text: `+${warnings.length - MAX_WARNINGS}…`,
			});
		}
	}
}
