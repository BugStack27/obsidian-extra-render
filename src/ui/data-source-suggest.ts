import { App, SuggestModal, TFile } from 'obsidian';
import { DATA_SOURCE_EXTENSIONS } from '../data/resolve';
import {
	parseDelimitedBlock,
	parseFencedBlock,
	parseMarkdownTable,
} from '../data/table-block';
import { t } from '../i18n';

export interface DataSourceItem {
	/** What gets written after `data=`. */
	spec: string;
	/** Short name shown in the list. */
	label: string;
	/** Type and location, shown under the name. */
	detail: string;
}

/**
 * Picks the `data=` source for a block: a table in the current note that
 * carries a block id, or a data file anywhere in the vault.
 *
 * Only tables with a block id are listed, because a block id is the only way
 * to address a table that does not move when lines are edited.
 */
export class DataSourceSuggestModal extends SuggestModal<DataSourceItem> {
	private readonly ready: Promise<DataSourceItem[]>;

	constructor(
		app: App,
		sourcePath: string,
		private readonly onChoose: (spec: string) => void,
	) {
		super(app);
		this.setPlaceholder(t('editor.dataPickPlaceholder'));
		this.emptyStateText = t('editor.dataPickEmpty');
		this.ready = collectItems(app, sourcePath);
		// Start reading immediately; the list is usually ready before the first
		// keystroke, and `getSuggestions` awaits it either way.
		void this.ready;
	}

	async getSuggestions(query: string): Promise<DataSourceItem[]> {
		const items = await this.ready;
		const needle = query.trim().toLowerCase();
		if (needle === '') {
			return items;
		}
		return items.filter(
			(item) =>
				item.label.toLowerCase().includes(needle) ||
				item.detail.toLowerCase().includes(needle),
		);
	}

	renderSuggestion(item: DataSourceItem, el: HTMLElement): void {
		el.addClass('mf-data-suggest-item');
		el.createDiv({ cls: 'mf-data-suggest-label', text: item.label });
		el.createDiv({ cls: 'mf-data-suggest-detail', text: item.detail });
	}

	onChooseSuggestion(item: DataSourceItem): void {
		this.onChoose(item.spec);
	}
}

async function collectItems(
	app: App,
	sourcePath: string,
): Promise<DataSourceItem[]> {
	const items: DataSourceItem[] = [];

	const note = sourcePath === ''
		? null
		: app.vault.getAbstractFileByPath(sourcePath);
	if (note instanceof TFile) {
		try {
			items.push(...(await tablesInNote(app, note)));
		} catch {
			// A note that cannot be read just contributes no tables; the files
			// below are still worth listing.
		}
	}

	for (const file of app.vault.getFiles()) {
		if (!DATA_SOURCE_EXTENSIONS.has(file.extension.toLowerCase())) {
			continue;
		}
		items.push({
			spec: file.path,
			label: file.name,
			detail: `${t('editor.kindFile')} · ${file.path}`,
		});
	}

	return items;
}

/**
 * Lists the block ids that actually carry a Markdown table. Reading each block
 * costs one `cachedRead` for the whole note, so the ids are verified against
 * the same text instead of guessed from their names.
 */
async function tablesInNote(app: App, note: TFile): Promise<DataSourceItem[]> {
	const blocks = app.metadataCache.getFileCache(note)?.blocks;
	if (!blocks) {
		return [];
	}
	const text = await app.vault.cachedRead(note);
	const items: DataSourceItem[] = [];

	for (const [id, block] of Object.entries(blocks)) {
		const start = block.position.start.offset;
		const end = Math.max(start, block.position.end.offset);
		const slice = text.slice(start, end);
		const fenced = parseFencedBlock(slice);
		if (fenced !== null) {
			if (fenced.language !== 'csv') {
				continue;
			}
			const csvTable = parseDelimitedBlock(fenced.body);
			if (!csvTable) {
				continue;
			}
			items.push({
				spec: `#^${id}`,
				label: `#^${id}`,
				detail: `${t('editor.kindCsvBlock')} · ${csvTable.header.length} × ${csvTable.rows.length}`,
			});
			continue;
		}
		const table = parseMarkdownTable(slice);
		if (!table) {
			continue;
		}
		items.push({
			spec: `#^${id}`,
			label: `#^${id}`,
			detail: `${t('editor.kindTable')} · ${table.header.length} × ${table.rows.length}`,
		});
	}
	return items;
}
