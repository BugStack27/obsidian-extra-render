import { Notice, type App } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import { WidgetType } from '@codemirror/view';
import { t } from '../i18n';
import { createBlock } from '../renderer/create-block';
import type { FenceBlock, RenderDefaults } from '../renderer/fence-block';
import { fenceLanguage, type BlockLanguage } from '../renderer/languages';
import type { TrackChart } from '../renderer/reading-view';
import { addBlockActions } from '../ui/block-actions';
import { LightboxModal } from '../ui/lightbox-modal';
import { openCsvChartModal } from '../ui/csv-chart';
import type { OpenChartEditor } from '../ui/open-editor';
import { setEditorText } from '../data/access';
import type { ParsedTable } from '../data/table-block';
import {
	planChartBlockInsertion,
	type TableChartKind,
} from '../templates/from-table';
import {
	mergeFenceParams,
	serializeFenceParams,
	type FenceParams,
	type FenceParamsPatch,
} from '../utils/fence-params';
import {
	findBlockLine,
	findClosingFenceLine,
	readFenceBlock,
} from './fence-locate';

export interface WidgetContext {
	app: App;
	getDefaults: () => RenderDefaults;
	track: TrackChart;
	/** Vault path of the note, so `data=` sources resolve like in the file. */
	sourcePath: string;
	/** Doc offset of the block when the widget was built, used as a tie-breaker. */
	approxPos: number;
	openEditor?: OpenChartEditor;
}

/** Replaces one fenced code block in live preview with its rendered block. */
export class FenceWidget extends WidgetType {
	private readonly cleanups = new WeakMap<HTMLElement, () => void>();

	constructor(
		private readonly language: BlockLanguage,
		private readonly source: string,
		private readonly params: FenceParams,
		private readonly ctx: WidgetContext,
	) {
		super();
	}

	eq(other: FenceWidget): boolean {
		return (
			this.language === other.language &&
			this.source === other.source &&
			this.params.width === other.params.width &&
			this.params.height === other.params.height &&
			this.params.align === other.params.align &&
			this.params.caption === other.params.caption &&
			this.params.grid === other.params.grid &&
			this.params.legend === other.params.legend &&
			this.params.labels === other.params.labels &&
			this.params.zoom === other.params.zoom &&
			this.params.data === other.params.data
		);
	}

	get estimatedHeight(): number {
		const height = this.params.height ?? this.ctx.getDefaults().defaultHeight;
		return height + 16;
	}

	toDOM(view: EditorView): HTMLElement {
		const el = view.dom.ownerDocument.createElement('div');
		el.addClass('mf-render-widget');
		const block = createBlock(
			this.language,
			el,
			this.source,
			this.params,
			{
				onResizeEnd: (size, lockAspect) => {
					persistParams(
						view,
						this.language,
						this.source,
						this.ctx.approxPos,
						lockAspect
							? { width: size.width }
							: { width: size.width, height: size.height },
					);
				},
				onCaptionCommit: (caption) => {
					block.applyParams(mergeFenceParams(block.currentParams, { caption }));
					persistParams(
						view,
						this.language,
						this.source,
						this.ctx.approxPos,
						{ caption },
					);
				},
			},
			this.ctx.getDefaults(),
			this.ctx.sourcePath,
		);
		const untrack = this.ctx.track(block);
		this.cleanups.set(el, () => {
			untrack();
			block.dispose();
		});
		this.addAffordances(el, block, view);
		return el;
	}

	/**
	 * The 「⋯」 menu, double-click for the editor and Alt+click for the enlarged
	 * view. All three stop the click from reaching the chart underneath.
	 */
	private addAffordances(
		el: HTMLElement,
		block: FenceBlock,
		view: EditorView,
	): void {
		const openEditor = (): void => {
			this.ctx.openEditor?.(
				this.language,
				this.source,
				this.params,
				view,
				this.ctx.approxPos,
				// The split editor may change `data=`; write it to the fence line
				// and apply it locally so the block updates without waiting.
				(patch) => {
					block.applyParams(mergeFenceParams(block.currentParams, patch));
					persistParams(
						view,
						this.language,
						this.source,
						this.ctx.approxPos,
						patch,
					);
				},
			);
		};
		const openLightbox = (): void => {
			new LightboxModal(this.ctx.app, {
				language: this.language,
				source: this.source,
				params: this.params,
				getDefaults: this.ctx.getDefaults,
				track: this.ctx.track,
				sourcePath: this.ctx.sourcePath,
			}).open();
		};

		const button = addBlockActions(block, {
			app: this.ctx.app,
			language: this.language,
			source: this.source,
			getParams: () => block.currentParams,
			block,
			sourcePath: this.ctx.sourcePath,
			persist: (patch) => {
				block.applyParams(mergeFenceParams(block.currentParams, patch));
				persistParams(
					view,
					this.language,
					this.source,
					this.ctx.approxPos,
					patch,
				);
			},
			insertBelow: (markdown) =>
				Promise.resolve(
					insertBelow(
						view,
						this.language,
						this.source,
						this.ctx.approxPos,
						markdown,
					),
				),
			replaceBlock: (markdown) =>
				Promise.resolve(
					replaceBlockAt(
						view,
						this.language,
						this.source,
						this.ctx.approxPos,
						markdown,
					),
				),
			openEditor,
			openLightbox,
			createChart: () =>
				openCsvChartModal({
					app: this.ctx.app,
					source: this.source,
					sourcePath: this.ctx.sourcePath,
					getDefaults: this.ctx.getDefaults,
					track: this.ctx.track,
					onInsert: (kind, table) => {
						const inserted = insertCsvChart(
							view,
							this.language,
							this.source,
							this.ctx.approxPos,
							table,
							kind,
							this.ctx.sourcePath,
						);
						if (!inserted) {
							new Notice(t('notice.couldNotLocateBlock'));
						}
					},
				}),
			deleteBlock: () => {
				const deleted = deleteBlockAt(
					view,
					this.language,
					this.source,
					this.ctx.approxPos,
				);
				new Notice(
					deleted
						? t('notice.blockDeleted')
						: t('notice.couldNotLocateBlock'),
				);
			},
			cutBlock: () => {
				void cutBlockAt(
					view,
					this.language,
					this.source,
					this.ctx.approxPos,
				);
			},
		});

		el.addEventListener('click', (ev) => {
			if (!ev.altKey || button.contains(ev.target as Node)) {
				return;
			}
			ev.preventDefault();
			ev.stopPropagation();
			openLightbox();
		});

		el.addEventListener('dblclick', (ev) => {
			if (button.contains(ev.target as Node)) {
				return;
			}
			ev.preventDefault();
			ev.stopPropagation();
			openEditor();
		});
	}

	destroy(dom: HTMLElement): void {
		this.cleanups.get(dom)?.();
		this.cleanups.delete(dom);
	}
}

/**
 * Shows a fence that did not render as a diagram as its source, with one hint
 * line above it. Editing is unaffected: the widget disappears as soon as the
 * cursor enters the fence, like the rendered blocks.
 */
export class SourceFallbackWidget extends WidgetType {
	constructor(
		private readonly source: string,
		private readonly hint: string,
	) {
		super();
	}

	eq(other: SourceFallbackWidget): boolean {
		return this.source === other.source && this.hint === other.hint;
	}

	get estimatedHeight(): number {
		return Math.min(this.source.split('\n').length, 12) * 18 + 30;
	}

	toDOM(view: EditorView): HTMLElement {
		const el = view.dom.ownerDocument.createElement('div');
		el.addClass('mf-render-fallback');
		el.createDiv({ cls: 'mf-render-svg-hint', text: this.hint });
		el.createEl('pre', { cls: 'mf-render-fallback-source' }).createEl(
			'code',
			{ text: this.source },
		);
		return el;
	}
}

/** Rewrites the block's fence line with the given params. */
export function persistParams(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
	patch: FenceParamsPatch,
): void {
	const lineIndex = findBlockLine(view, language, source, approxPos);
	if (lineIndex === null) {
		return;
	}
	const line = view.state.doc.line(lineIndex + 1);
	const updated = rewriteFenceLine(line.text, language, patch);
	if (updated === null) {
		return;
	}
	view.dispatch({
		changes: { from: line.from, to: line.to, insert: updated },
	});
}

/** Inserts markdown on its own line right after the block's closing fence. */
function insertBelow(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
	markdown: string,
): boolean {
	const lineIndex = findBlockLine(view, language, source, approxPos);
	if (lineIndex === null) {
		return false;
	}
	const doc = view.state.doc;
	let closingIndex = lineIndex;
	for (let index = lineIndex + 1; index < doc.lines; index++) {
		if (/^\s*`{3,}\s*$/.test(doc.line(index + 1).text)) {
			closingIndex = index;
			break;
		}
	}
	const anchor = doc.line(closingIndex + 1);
	view.dispatch({
		changes: { from: anchor.to, insert: `\n${markdown}` },
		selection: { anchor: anchor.to + 1 + markdown.length },
	});
	return true;
}

/**
 * Inserts the planned id line and chart block after the csv fence. The live
 * buffer is handed to the data resolver before the dispatch, so the chart's
 * first render can already find the new id.
 */
function insertCsvChart(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
	table: ParsedTable,
	kind: TableChartKind,
	sourcePath: string,
): boolean {
	const open = findBlockLine(view, language, source, approxPos);
	if (open === null) {
		return false;
	}
	const text = view.state.doc.toString();
	const lines = text.split('\n');
	const close = findClosingFenceLine(lines, open);
	if (close === null) {
		return false;
	}
	const plan = planChartBlockInsertion(lines, close, table, kind, text);
	if (plan === null) {
		return false;
	}
	const anchor = view.state.doc.line(plan.anchorLine + 1);
	const insert = `\n${plan.lines.join('\n')}`;
	if (sourcePath !== '') {
		setEditorText(
			sourcePath,
			text.slice(0, anchor.to) + insert + text.slice(anchor.to),
		);
	}
	view.dispatch({
		changes: { from: anchor.to, insert },
		selection: { anchor: anchor.to + insert.length },
	});
	return true;
}

/** Copies the whole fenced block, then removes it once the copy succeeded. */
async function cutBlockAt(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
): Promise<void> {
	const lineIndex = findBlockLine(view, language, source, approxPos);
	const lines = view.state.doc.toString().split('\n');
	const block = lineIndex === null ? null : readFenceBlock(lines, lineIndex);
	if (block === null) {
		new Notice(t('notice.couldNotLocateBlock'));
		return;
	}
	try {
		await navigator.clipboard.writeText(block);
	} catch {
		new Notice(t('notice.cutCopyFailed'));
		return;
	}
	if (!view.dom.isConnected) {
		new Notice(t('notice.blockMoved'));
		return;
	}
	const removed = deleteBlockAt(view, language, source, approxPos);
	new Notice(removed ? t('notice.blockCut') : t('notice.blockMoved'));
}

/** Replaces the whole fenced block (fence lines included) with `markdown`. */
function replaceBlockAt(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
	markdown: string,
): boolean {
	const lineIndex = findBlockLine(view, language, source, approxPos);
	if (lineIndex === null) {
		return false;
	}
	const lines = view.state.doc.toString().split('\n');
	const closingIndex = findClosingFenceLine(lines, lineIndex);
	if (closingIndex === null) {
		return false;
	}
	const doc = view.state.doc;
	const from = doc.line(lineIndex + 1).from;
	const to = doc.line(closingIndex + 1).to;
	if (to <= from) {
		return false;
	}
	view.dispatch({
		changes: { from, to, insert: markdown },
		selection: { anchor: from + markdown.length },
	});
	return true;
}

/** Removes the whole fenced block from the document; false when it moved. */
function deleteBlockAt(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
): boolean {
	const lineIndex = findBlockLine(view, language, source, approxPos);
	if (lineIndex === null) {
		return false;
	}
	const lines = view.state.doc.toString().split('\n');
	const closingIndex = findClosingFenceLine(lines, lineIndex);
	if (closingIndex === null) {
		return false;
	}
	const doc = view.state.doc;
	const from = doc.line(lineIndex + 1).from;
	// Take the line break after the closing fence so no blank line is left.
	const to =
		closingIndex + 1 < doc.lines
			? doc.line(closingIndex + 2).from
			: doc.line(closingIndex + 1).to;
	if (to <= from) {
		return false;
	}
	view.dispatch({
		changes: { from, to },
		selection: { anchor: from },
	});
	return true;
}

/** Rewrites a fence line with the patch; null when it is another block. */
function rewriteFenceLine(
	line: string,
	language: BlockLanguage,
	patch: FenceParamsPatch,
): string | null {
	const match = /^(\s*`{3,}\s*)(.*)$/.exec(line);
	if (!match) {
		return null;
	}
	const prefix = match[1] ?? '';
	const info = match[2] ?? '';
	if (fenceLanguage(info) !== language) {
		return null;
	}
	return `${prefix}${serializeFenceParams(info, patch)}`;
}
