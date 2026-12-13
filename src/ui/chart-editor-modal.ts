import { App, Modal, setIcon, type EventRef } from 'obsidian';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { createBlock } from '../renderer/create-block';
import type { FenceBlock, RenderDefaults } from '../renderer/fence-block';
import type { BlockLanguage } from '../renderer/languages';
import type { TrackChart } from '../renderer/reading-view';
import type { FenceParams, FenceParamsPatch } from '../utils/fence-params';
import { editorExtensionsFor } from './editor-languages';
import { EditorDataPanel } from './editor-data-panel';
import { DataSourceSuggestModal } from './data-source-suggest';
import { createPlaceholderHover } from '../live-preview/data-hover';
import { attachSourcePreview, type SourcePreviewHandle } from './source-preview';
import { adaptTokenColors } from './token-ink';
import { t } from '../i18n';

function editorTitleKey(
	language: BlockLanguage,
): 'editor.titleSvg' | 'editor.titleEcharts' | 'editor.titleCsv' | 'editor.titleQr' {
	if (language === 'svg') {
		return 'editor.titleSvg';
	}
	if (language === 'csv') {
		return 'editor.titleCsv';
	}
	if (language === 'qr') {
		return 'editor.titleQr';
	}
	return 'editor.titleEcharts';
}

export interface ChartEditorOptions {
	language: BlockLanguage;
	source: string;
	/** Full fence params: size, alignment and the `data=` source. */
	params: FenceParams;
	/** Note path, needed to resolve relative `data=` paths. */
	sourcePath?: string;
	getDefaults: () => RenderDefaults;
	/** Keeps the preview block in the plugin's theme-refresh set. */
	track: TrackChart;
	/** Called on every edit; the caller decides how to persist it. */
	onSourceChange?: (source: string) => void;
	/** Called when the `data=` reference changes; writes it to the fence line. */
	onParamsChange?: (patch: FenceParamsPatch) => void;
	/** Called once when the modal closes, with the final source. */
	onClose?: (source: string) => void;
}

/** Split view: syntax-highlighted source on the left, live chart on the right. */
export class ChartEditorModal extends Modal {
	private editor: EditorView | null = null;
	private previewBlock: FenceBlock | null = null;
	private untrack: (() => void) | null = null;
	private previewTimer: number | null = null;
	private previewHost: HTMLElement | null = null;
	private codePane: HTMLElement | null = null;
	private metaHost: HTMLElement | null = null;
	private metaPreview: SourcePreviewHandle | null = null;
	private dataPanel: EditorDataPanel | null = null;
	private cssChangeRef: EventRef | null = null;

	constructor(
		app: App,
		private readonly options: ChartEditorOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('mf-chart-editor-modal');
		this.titleEl.setText(t(editorTitleKey(this.options.language)));

		const layout = this.contentEl.createDiv({ cls: 'mf-chart-editor' });
		this.metaHost = layout.createDiv({ cls: 'mf-editor-meta-host' });
		this.renderFenceMeta();

		const panes = layout.createDiv({ cls: 'mf-chart-editor-panes' });
		this.codePane = panes.createDiv({ cls: 'mf-chart-editor-code' });
		this.rebuildDataPanel();
		const codeHost = this.codePane.createDiv({
			cls: 'mf-chart-editor-code-host',
		});
		const previewPane = panes.createDiv({ cls: 'mf-chart-editor-preview' });
		this.previewHost = previewPane.createDiv({
			cls: 'mf-chart-editor-preview-host',
		});
		layout.createDiv({
			cls: 'mf-chart-editor-hint',
			text: t('editor.hint'),
		});

		this.editor = new EditorView({
			state: EditorState.create({
				doc: this.options.source,
				extensions: [
					// `@column` placeholders are marked for every chart: they are
					// the only syntax here that stands for something other than a
					// literal string.
					editorExtensionsFor(this.options.language, true),
					...(this.options.language === 'echarts'
						? [
								createPlaceholderHover({
									getSpec: () => this.options.params.data,
									getSourcePath: () => this.options.sourcePath ?? '',
								}),
							]
						: []),
					lineNumbers(),
					// The bare EditorView has no history or editing keymap of its
					// own; without them Mod-z falls through to the browser's
					// contenteditable undo, which desynchronizes the state.
					history(),
					keymap.of([
						{
							key: 'Mod-Enter',
							run: () => {
								this.close();
								return true;
							},
						},
						indentWithTab,
						...historyKeymap,
						...defaultKeymap,
					]),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) {
							this.onDocChanged();
						}
					}),
				],
			}),
			parent: codeHost,
		});
		this.editor.focus();
		this.renderPreview();
		adaptTokenColors(this.modalEl);
		this.cssChangeRef = this.app.workspace.on('css-change', () => {
			adaptTokenColors(this.modalEl);
		});
	}

	onClose(): void {
		const finalSource = this.currentSource();
		this.cancelPreviewTimer();
		this.disposePreview();
		this.metaPreview?.destroy();
		this.metaPreview = null;
		this.dataPanel?.destroy();
		this.dataPanel = null;
		if (this.cssChangeRef) {
			this.app.workspace.offref(this.cssChangeRef);
			this.cssChangeRef = null;
		}
		this.editor?.destroy();
		this.editor = null;
		this.previewHost = null;
		this.codePane = null;
		this.metaHost = null;
		this.contentEl.empty();
		this.options.onClose?.(finalSource);
	}

	/**
	 * Shows the fence-line settings the editor otherwise loses sight of: size
	 * and alignment for every block, plus the `data=` source for echarts.
	 * svg/csv/qr never read a data source, so they get no chip.
	 */
	private renderFenceMeta(): void {
		const host = this.metaHost;
		if (!host) {
			return;
		}
		host.empty();
		this.metaPreview?.destroy();
		this.metaPreview = null;

		const { params } = this.options;
		const bar = host.createDiv({ cls: 'mf-editor-meta' });

		const tokens: string[] = [];
		if (params.width !== undefined) {
			tokens.push(`width=${params.width}`);
		}
		if (params.height !== undefined) {
			tokens.push(`height=${params.height}`);
		}
		if (params.align !== 'left') {
			tokens.push(`align=${params.align}`);
		}
		if (params.lockRatio) {
			tokens.push('ratio=lock');
		}
		if (params.grid === 'loose') {
			tokens.push('grid=loose');
		}
		if (params.legend === 'off') {
			tokens.push('legend=off');
		}
		if (params.labels === 'on') {
			tokens.push('labels=on');
		}
		if (params.zoom === 'slider') {
			tokens.push('zoom=slider');
		}
		for (const token of tokens) {
			bar.createSpan({ cls: 'mf-editor-meta-item', text: token });
		}

		if (this.options.language !== 'echarts') {
			if (tokens.length === 0) {
				bar.createSpan({
					cls: 'mf-editor-meta-hint',
					text: t('editor.fenceHintPlain'),
				});
			}
			return;
		}

		const hasData = params.data !== '';
		const chip = bar.createEl('button', {
			cls: hasData ? 'mf-editor-meta-data' : 'mf-editor-meta-data is-empty',
			attr: { type: 'button' },
		});
		setIcon(chip.createSpan({ cls: 'mf-editor-meta-icon' }), 'database');
		chip.createSpan({
			text: hasData ? `data=${params.data}` : `data=${t('editor.dataNone')}`,
		});
		chip.addEventListener('click', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			this.chooseDataSource();
		});

		if (hasData) {
			const clear = bar.createEl('button', {
				cls: 'mf-editor-meta-clear',
				attr: { type: 'button', 'aria-label': t('editor.dataClear') },
			});
			setIcon(clear, 'x');
			clear.addEventListener('click', (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				this.applyData('');
			});
			this.metaPreview = attachSourcePreview(
				chip,
				params.data,
				this.options.sourcePath ?? '',
			);
		} else if (tokens.length === 0) {
			bar.createSpan({
				cls: 'mf-editor-meta-hint',
				text: t('editor.fenceHint'),
			});
		}
	}

	private chooseDataSource(): void {
		new DataSourceSuggestModal(
			this.app,
			this.options.sourcePath ?? '',
			(spec) => this.applyData(spec),
		).open();
	}

	/** Adopts a new reference locally, then asks the host to write it back. */
	private applyData(spec: string): void {
		if (this.options.params.data === spec) {
			return;
		}
		this.options.params = { ...this.options.params, data: spec };
		this.options.onParamsChange?.({ data: spec });
		this.renderFenceMeta();
		this.rebuildDataPanel();
		this.renderPreview();
	}

	private rebuildDataPanel(): void {
		this.dataPanel?.destroy();
		this.dataPanel = null;
		const pane = this.codePane;
		if (
			!pane ||
			this.options.language !== 'echarts' ||
			this.options.params.data === ''
		) {
			return;
		}
		this.dataPanel = new EditorDataPanel(pane, {
			sourcePath: this.options.sourcePath ?? '',
			spec: this.options.params.data,
			onInsert: (name) => this.insertPlaceholder(name),
		});
	}

	private onDocChanged(): void {
		this.options.onSourceChange?.(this.currentSource());
		this.cancelPreviewTimer();
		this.previewTimer = window.setTimeout(() => {
			this.previewTimer = null;
			this.renderPreview();
		}, 200);
	}

	/**
	 * Inserts `"@name"` at the cursor, or just `@name` when the cursor already
	 * sits inside a quoted string — double quotes would otherwise break the
	 * JSON5 the block is written in.
	 */
	private insertPlaceholder(name: string): void {
		const editor = this.editor;
		if (!editor) {
			return;
		}
		const range = editor.state.selection.main;
		const before =
			range.from > 0
				? editor.state.sliceDoc(range.from - 1, range.from)
				: '';
		const after =
			range.to < editor.state.doc.length
				? editor.state.sliceDoc(range.to, range.to + 1)
				: '';
		const alreadyQuoted =
			(before === '"' && after === '"') ||
			(before === "'" && after === "'");
		const text = alreadyQuoted ? `@${name}` : `"@${name}"`;

		editor.dispatch({
			changes: { from: range.from, to: range.to, insert: text },
			selection: { anchor: range.from + text.length },
		});
		editor.focus();
	}

	private renderPreview(): void {
		if (!this.previewHost || !this.editor) {
			return;
		}
		this.disposePreview();
		this.previewHost.empty();
		this.previewBlock = createBlock(
			this.options.language,
			this.previewHost,
			this.currentSource(),
			{
				...this.options.params,
				align: 'left',
				caption: '',
				lockRatio: false,
				grid: 'compact',
			},
			{ onResizeEnd: () => undefined, onCaptionCommit: () => undefined },
			this.options.getDefaults(),
			this.options.sourcePath ?? '',
		);
		this.untrack = this.options.track(this.previewBlock);
	}

	private disposePreview(): void {
		this.untrack?.();
		this.untrack = null;
		this.previewBlock?.dispose();
		this.previewBlock = null;
	}

	private cancelPreviewTimer(): void {
		if (this.previewTimer !== null) {
			window.clearTimeout(this.previewTimer);
			this.previewTimer = null;
		}
	}

	private currentSource(): string {
		return this.editor?.state.doc.toString() ?? this.options.source;
	}
}
