import { App, Notice } from 'obsidian';
import { parseDelimitedBlock, type ParsedTable } from '../data/table-block';
import type { RenderDefaults } from '../renderer/fence-block';
import type { TrackChart } from '../renderer/reading-view';
import type { TableChartKind } from '../templates/from-table';
import { FromTableModal } from './from-table-modal';
import { t } from '../i18n';

export interface CsvChartOptions {
	app: App;
	/** The csv fence body. */
	source: string;
	sourcePath: string;
	getDefaults: () => RenderDefaults;
	track: TrackChart;
	onInsert: (kind: TableChartKind, table: ParsedTable) => void;
}

/** Opens the shared chart-type picker for a csv block's data. */
export function openCsvChartModal(options: CsvChartOptions): void {
	const table = parseDelimitedBlock(options.source);
	if (table === null) {
		new Notice(t('csvChart.noRows'));
		return;
	}
	new FromTableModal(options.app, {
		table,
		sourcePath: options.sourcePath,
		getDefaults: options.getDefaults,
		track: options.track,
		onInsert: (kind) => options.onInsert(kind, table),
	}).open();
}
