import {
	App,
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
	MarkdownView,
	Notice,
	TFile,
} from 'obsidian';
import { createBlock } from './create-block';
import type { FenceBlock, RenderDefaults } from './fence-block';
import { fenceLanguage, type BlockLanguage } from './languages';
import {
	findClosingFenceLine,
	findFenceLines,
	readFenceBlock,
} from '../live-preview/fence-locate';
import { looksLikeSvg } from '../svg/prepare-svg';
import { addBlockActions } from '../ui/block-actions';
import { LightboxModal } from '../ui/lightbox-modal';
import { openChartEditorForFile } from '../ui/open-editor';
import { openCsvChartModal } from '../ui/csv-chart';
import { setEditorText } from '../data/access';
import type { ParsedTable } from '../data/table-block';
import {
	planChartBlockInsertion,
	type TableChartKind,
} from '../templates/from-table';
import {
	mergeFenceParams,
	parseFenceParams,
	serializeFenceParams,
	type FenceParams,
	type FenceParamsPatch,
} from '../utils/fence-params';
import { t } from '../i18n';

export type TrackChart = (block: FenceBlock) => () => void;

/**
 * Returns the handler for fenced blocks of one language in reading view.
 * The fence line (````echarts width=600 height=360``) carries the block size.
 */
export function createCodeBlockHandler(
	language: BlockLanguage,
	app: App,
	getDefaults: () => RenderDefaults,
	track: TrackChart,
) {
	return (
		source: string,
		el: HTMLElement,
		ctx: MarkdownPostProcessorContext,
	): void => {
		if (language === 'svg' && !looksLikeSvg(source)) {
			renderAsCode(el, language, source);
			return;
		}

		const section = ctx.getSectionInfo(el);
		const fenceLine = section
			? (section.text.split('\n')[section.lineStart] ?? '')
			: '';
		const info = extractFenceInfo(fenceLine);
		const params = parseFenceParams(info ?? '');
		ctx.addChild(
			new FenceBlockChild(
				language,
				app,
				ctx,
				el,
				source,
				params,
				getDefaults,
				track,
			),
		);
	};
}

/** Keeps notes that use a fence to show its source looking like a code block. */
function renderAsCode(
	el: HTMLElement,
	language: BlockLanguage,
	source: string,
): void {
	const cls = `language-${language}`;
	el.createDiv({ cls: 'mf-render-svg-hint', text: t('svg.renderAsCodeHint') });
	el.createEl('pre', { cls }).createEl('code', { cls, text: source });
}

class FenceBlockChild extends MarkdownRenderChild {
	private block: FenceBlock | null = null;
	private untrack: (() => void) | null = null;

	constructor(
		private readonly language: BlockLanguage,
		private readonly app: App,
		private readonly ctx: MarkdownPostProcessorContext,
		containerEl: HTMLElement,
		private readonly source: string,
		private params: FenceParams,
		private readonly getDefaults: () => RenderDefaults,
		private readonly track: TrackChart,
	) {
		super(containerEl);
	}

	onload(): void {
		this.block = createBlock(
			this.language,
			this.containerEl,
			this.source,
			this.params,
			{
				onResizeEnd: (size, lockAspect) => {
					void this.persistParams(
						lockAspect
							? { width: size.width }
							: { width: size.width, height: size.height },
					);
				},
				onCaptionCommit: (caption) => this.persistPatch({ caption }),
			},
			this.getDefaults(),
			this.ctx.sourcePath,
		);
		this.untrack = this.track(this.block);
		this.addActions();
	}

	onunload(): void {
		this.untrack?.();
		this.untrack = null;
		this.block?.dispose();
		this.block = null;
	}

	/** Mounts the actions menu; reading view writes straight to the file. */
	private addActions(): void {
		const block = this.block;
		if (!block) {
			return;
		}
		addBlockActions(block, {
			app: this.app,
			language: this.language,
			source: this.source,
			getParams: () => block.currentParams,
			block,
			persist: (patch) => this.persistPatch(patch),
			insertBelow: (markdown) => this.insertBelow(markdown),
			replaceBlock: (markdown) => this.replaceBlock(markdown),
			sourcePath: this.ctx.sourcePath,
			openEditor: () => this.openEditor(),
			openLightbox: () => this.openLightbox(),
			createChart: () =>
				openCsvChartModal({
					app: this.app,
					source: this.source,
					sourcePath: this.ctx.sourcePath,
					getDefaults: this.getDefaults,
					track: this.track,
					onInsert: (kind, table) => void this.insertCsvChart(kind, table),
				}),
			deleteBlock: () => void this.deleteBlock(),
			cutBlock: () => void this.cutBlock(),
		});
	}

	/** Removes the whole fenced block, preferring the editor when it is live. */
	private async deleteBlock(): Promise<void> {
		if (await this.removeBlock()) {
			new Notice(t('notice.blockDeleted'));
		}
	}

	/** Replaces the whole fenced block with markdown; false when it moved. */
	private async replaceBlock(markdown: string): Promise<boolean> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			return false;
		}
		const first = section.lineStart;
		const last = section.lineEnd;
		const isThisBlock = (lines: readonly string[]): boolean =>
			findFenceLines(lines, this.language, this.source).includes(first);

		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (
			view?.file?.path === this.ctx.sourcePath &&
			view.getMode() === 'source' &&
			view.editor
		) {
			const editor = view.editor;
			const fence = /^\s*`{3,}\s*(.*)$/.exec(editor.getLine(first));
			if (!fence || fenceLanguage((fence[1] ?? '').trim()) !== this.language) {
				return false;
			}
			const to =
				last + 1 < editor.lineCount()
					? { line: last + 1, ch: 0 }
					: { line: last, ch: editor.getLine(last).length };
			editor.replaceRange(markdown, { line: first, ch: 0 }, to);
			return true;
		}

		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) {
			return false;
		}
		let replaced = false;
		await this.app.vault.process(file, (content) => {
			const lines = content.split('\n');
			if (!isThisBlock(lines)) {
				return content;
			}
			const closing = findClosingFenceLine(lines, first);
			if (closing === null) {
				return content;
			}
			lines.splice(first, closing - first + 1, markdown);
			replaced = true;
			return lines.join('\n');
		});
		return replaced;
	}

	/** Copies the whole fenced block, then removes it once the copy succeeded. */
	private async cutBlock(): Promise<void> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			new Notice(t('notice.couldNotLocateBlock'));
			return;
		}
		const lines = section.text.split('\n');
		const first = section.lineStart;
		if (!findFenceLines(lines, this.language, this.source).includes(first)) {
			new Notice(t('notice.blockMoved'));
			return;
		}
		const block = readFenceBlock(lines, first);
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
		if (await this.removeBlock()) {
			new Notice(t('notice.blockCut'));
		}
	}

	/** Deletes the block and reports whether it was removed. */
	private async removeBlock(): Promise<boolean> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			new Notice(t('notice.couldNotLocateBlock'));
			return false;
		}
		const first = section.lineStart;
		const last = section.lineEnd;
		// Refuse when the lines no longer hold this exact block, so a stale
		// section cannot delete someone else's fence.
		const isThisBlock = (lines: readonly string[]): boolean =>
			findFenceLines(lines, this.language, this.source).includes(first);

		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (
			view?.file?.path === this.ctx.sourcePath &&
			view.getMode() === 'source' &&
			view.editor
		) {
			const editor = view.editor;
			const fence = /^\s*`{3,}\s*(.*)$/.exec(editor.getLine(first));
			if (!fence || fenceLanguage((fence[1] ?? '').trim()) !== this.language) {
				new Notice(t('notice.blockMoved'));
				return false;
			}
			const to =
				last + 1 < editor.lineCount()
					? { line: last + 1, ch: 0 }
					: { line: last, ch: editor.getLine(last).length };
			editor.replaceRange('', { line: first, ch: 0 }, to);
			return true;
		}

		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) {
			new Notice(t('notice.couldNotResolveFile'));
			return false;
		}
		let removed = false;
		await this.app.vault.process(file, (content) => {
			const lines = content.split('\n');
			if (!isThisBlock(lines)) {
				return content;
			}
			removed = true;
			lines.splice(first, Math.min(last, lines.length - 1) - first + 1);
			return lines.join('\n');
		});
		if (!removed) {
			new Notice(t('notice.blockMoved'));
		}
		return removed;
	}

	/**
	 * Writes `^id` (when the block has none) and a chart block after this csv
	 * block. The chart references the block through `data=#^id`.
	 */
	private async insertCsvChart(
		kind: TableChartKind,
		table: ParsedTable,
	): Promise<void> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			new Notice(t('notice.couldNotLocateBlock'));
			return;
		}

		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const editor =
			view?.file?.path === this.ctx.sourcePath &&
			view.getMode() === 'source' &&
			view.editor
				? view.editor
				: null;
		if (editor) {
			const text = editor.getValue();
			const lines = text.split('\n');
			if (
				!findFenceLines(lines, this.language, this.source).includes(
					section.lineStart,
				)
			) {
				new Notice(t('notice.blockMoved'));
				return;
			}
			const close = findClosingFenceLine(lines, section.lineStart);
			if (close === null) {
				new Notice(t('notice.couldNotLocateBlock'));
				return;
			}
			const plan = planChartBlockInsertion(lines, close, table, kind, text);
			if (plan === null) {
				return;
			}
			const insert = `\n${plan.lines.join('\n')}`;
			const ch = editor.getLine(plan.anchorLine).length;
			const from = editor.posToOffset({ line: plan.anchorLine, ch });
			editor.replaceRange(insert, { line: plan.anchorLine, ch });
			editor.setCursor(editor.offsetToPos(from + insert.length));
			setEditorText(this.ctx.sourcePath, editor.getValue());
			return;
		}

		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) {
			new Notice(t('notice.couldNotResolveFile'));
			return;
		}
		let written = false;
		await this.app.vault.process(file, (content) => {
			const lines = content.split('\n');
			if (
				!findFenceLines(lines, this.language, this.source).includes(
					section.lineStart,
				)
			) {
				return content;
			}
			const close = findClosingFenceLine(lines, section.lineStart);
			if (close === null) {
				return content;
			}
			const plan = planChartBlockInsertion(lines, close, table, kind, content);
			if (plan === null) {
				return content;
			}
			lines.splice(plan.anchorLine + 1, 0, ...plan.lines);
			written = true;
			return lines.join('\n');
		});
		if (!written) {
			new Notice(t('notice.blockMoved'));
		}
	}

	private openEditor(): void {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			new Notice(t('notice.couldNotLocateBlock'));
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) {
			new Notice(t('notice.couldNotResolveFile'));
			return;
		}
		openChartEditorForFile(
			{
				app: this.app,
				getDefaults: this.getDefaults,
				track: this.track,
				persist: (patch) => this.persistPatch(patch),
			},
			file,
			this.language,
			this.source,
			this.params,
			section.lineStart,
			section.text,
		);	}

	private openLightbox(): void {
		new LightboxModal(this.app, {
			language: this.language,
			source: this.source,
			params: this.params,
			getDefaults: this.getDefaults,
			track: this.track,
			sourcePath: this.ctx.sourcePath,
		}).open();
	}

	/** Adds a wiki link on the line after the closing fence. */
	private async insertBelow(markdown: string): Promise<boolean> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			return false;
		}
		const insertLine = section.lineEnd + 1;
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (
			view?.file?.path === this.ctx.sourcePath &&
			view.getMode() === 'source' &&
			view.editor
		) {
			const editor = view.editor;
			const target = Math.min(insertLine, editor.lineCount() - 1);
			editor.replaceRange(`\n${markdown}`, {
				line: target,
				ch: editor.getLine(target).length,
			});
			editor.setCursor({ line: target + 1, ch: markdown.length });
			return true;
		}
		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) {
			return false;
		}
		await this.app.vault.process(file, (content) => {
			const lines = content.split('\n');
			lines.splice(Math.min(insertLine, lines.length), 0, markdown);
			return lines.join('\n');
		});
		return true;
	}

	/** Applies the patch to the live block, then writes it to the fence line. */
	private persistPatch(patch: FenceParamsPatch): void {
		const next = mergeFenceParams(this.params, patch);
		this.params = next;
		this.block?.applyParams(next);
		void this.persistParams(patch);
	}

	/** Rewrites the fence line with the given params; unknown tokens survive. */
	private async persistParams(patch: FenceParamsPatch): Promise<void> {
		const section = this.ctx.getSectionInfo(this.containerEl);
		if (!section) {
			return;
		}
		const lineStart = section.lineStart;
		const rewrite = (line: string | undefined): string | null =>
			line === undefined
				? null
				: buildFenceLine(line, this.language, patch);

		// Only the source mode keeps an editor in sync with the file; writing
		// through a preview-mode view silently updates nothing on disk.
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (
			view?.file?.path === this.ctx.sourcePath &&
			view.getMode() === 'source' &&
			view.editor
		) {
			const updated = rewrite(view.editor.getLine(lineStart));
			if (updated === null) {
				new Notice(t('notice.blockMoved'));
				return;
			}
			view.editor.setLine(lineStart, updated);
			return;
		}

		const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		if (!(file instanceof TFile)) {
			return;
		}
		let saved = false;
		await this.app.vault.process(file, (content) => {
			const lines = content.split('\n');
			const updated = rewrite(lines[lineStart]);
			if (updated === null) {
				return content;
			}
			lines[lineStart] = updated;
			saved = true;
			return lines.join('\n');
		});
		if (!saved) {
			new Notice(t('notice.blockMoved'));
		}
	}
}

/** Returns the info string (after the backticks) of a fence line, or null. */
function extractFenceInfo(line: string): string | null {
	const match = /^\s*```+\s*(.*)$/.exec(line);
	return match ? (match[1] ?? '') : null;
}

/**
 * Rewrites a fence line of the given language with the new params, keeping any
 * other params. Returns null when the line is not a fence of that language.
 */
function buildFenceLine(
	line: string,
	language: BlockLanguage,
	patch: FenceParamsPatch,
): string | null {
	const match = /^(\s*```+\s*)(.*)$/.exec(line);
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
