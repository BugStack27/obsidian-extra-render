import { App, MarkdownView, Notice, TFile } from 'obsidian';
import { t } from '../i18n';

export interface DataSourceTarget {
	/** The `data=` spec as written on the fence line. */
	spec: string;
	/** Note that owns the block, used to resolve relative paths. */
	sourcePath: string;
}

/**
 * Jumps from a chart to whatever its `data=` points at: a file opens the way
 * Obsidian opens that file type, and a `#^block-id` scrolls this note to the
 * table with the block selected.
 *
 * Only navigation — nothing here edits the source. Changing the data stays a
 * deliberate act in the file or the table itself.
 */
export async function openDataSource(
	app: App,
	target: DataSourceTarget,
): Promise<void> {
	const spec = target.spec.trim();
	if (spec === '') {
		return;
	}
	if (spec.startsWith('#^')) {
		await revealBlock(app, spec.slice(2), target.sourcePath);
		return;
	}

	const file = app.metadataCache.getFirstLinkpathDest(spec, target.sourcePath);
	if (!file) {
		new Notice(t('notice.dataSourceMissing', { spec }));
		return;
	}
	// Deliberately not calling a default-app API: Obsidian already routes each
	// file type the right way, and text formats may open in the editor.
	await app.workspace.openLinkText(file.path, target.sourcePath, false);
}

/**
 * Scrolls to a block id in this note and puts the cursor on its first line, so
 * the table that feeds the chart is visibly selected. Falls back to opening the
 * note at that line when an editable editor is not in front.
 */
async function revealBlock(
	app: App,
	id: string,
	sourcePath: string,
): Promise<void> {
	const note = app.vault.getAbstractFileByPath(sourcePath);
	if (!(note instanceof TFile)) {
		new Notice(t('notice.dataSourceMissing', { spec: `#^${id}` }));
		return;
	}

	const block = app.metadataCache.getFileCache(note)?.blocks?.[id];
	if (!block) {
		new Notice(t('notice.dataBlockMissing', { id }));
		return;
	}
	const line = block.position.start.line;

	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (view?.file?.path === note.path && view.getMode() === 'source' && view.editor) {
		const editor = view.editor;
		// Clamp: the cache can be a reload behind the buffer.
		const target = { line: Math.min(line, editor.lineCount() - 1), ch: 0 };
		editor.setCursor(target);
		editor.scrollIntoView({ from: target, to: target }, true);
		return;
	}

	await app.workspace.getLeaf(false).openFile(note, {
		eState: { line, ch: 0 },
	});
}
