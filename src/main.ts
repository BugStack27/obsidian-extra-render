import { Editor, Notice, Plugin, TFile, type TAbstractFile } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import type { FenceBlock, RenderDefaults } from './renderer/fence-block';
import { BLOCK_LANGUAGES } from './renderer/languages';
import { createCodeBlockHandler } from './renderer/reading-view';
import { createLivePreviewExtension } from './live-preview/extension';
import { createDataHoverExtension } from './live-preview/data-hover';
import { createImageRestoreExtension } from './live-preview/image-restore-extension';
import { ImageRestore } from './restore/image-restore';
import {
	bindRestoreMetaStore,
	normalizeRestoreMeta,
	releaseRestoreMetaStore,
} from './restore/restore-meta-store';
import { findFenceAt } from './live-preview/fence-locate';
import { persistParams } from './live-preview/widget';
import { findTableAt, planBlockId, type TableRange } from './data/table-block';
import { FromTableModal, insertChartFromTable } from './ui/from-table-modal';
import { buildFromTable } from './templates/from-table';
import { looksLikeSvg } from './svg/prepare-svg';
import { parseFenceParams } from './utils/fence-params';
import { createOpenChartEditor, type OpenChartEditor } from './ui/open-editor';
import {
	clearEditorText,
	invalidateData,
	releaseDataResolver,
	setEditorText,
	useDataResolver,
} from './data/access';
import {
	DEFAULT_SETTINGS,
	EChartsSettings,
	EChartsSettingTab,
} from './settings';
import { detectLocale, t } from './i18n';
import { TemplateGalleryModal } from './ui/template-gallery';
import { insertTemplateBlock } from './ui/insert-template';
import { normalizeUserTemplates } from './templates/user';
import {
	bindUserTemplateStore,
	releaseUserTemplateStore,
} from './templates/user-store';
import {
	createPublicApi,
	type ExtraRenderPublicApi,
} from './api/public-api';

interface EditorHandle extends Editor {
	cm?: EditorView;
}

/** Body class that hides Obsidian's own hover ring around rendered blocks. */
const HIDE_FRAME_CLASS = 'mf-hide-embed-frame';

export default class EChartsRenderPlugin extends Plugin {
	settings!: EChartsSettings;
	/** 供 Obsidian 官方 CLI eval 调用的只读 API。 */
	api!: ExtraRenderPublicApi;
	private readonly blocks = new Set<FenceBlock>();
	private openChartEditor!: OpenChartEditor;
	/** Debounced refresh of blocks reading the note being typed in. */
	private editTimer: number | null = null;
	private editPath = '';
	private editSource: Editor | null = null;

	async onload() {
		await this.loadSettings();
		this.settings.userTemplates = normalizeUserTemplates(
			this.settings.userTemplates,
		);
		this.settings.restoreMeta = normalizeRestoreMeta(
			this.settings.restoreMeta,
		);
		bindRestoreMetaStore({
			read: () => this.settings.restoreMeta,
			write: async (meta) => {
				this.settings.restoreMeta = meta;
				await this.saveSettings();
			},
		});
		bindUserTemplateStore({
			read: () => this.settings.userTemplates,
			write: async (templates) => {
				this.settings.userTemplates = templates;
				await this.saveSettings();
			},
		});
		this.applyDisplaySettings();
		this.addSettingTab(new EChartsSettingTab(this.app, this));

		useDataResolver(this.app);
		this.api = createPublicApi(this);

		this.openChartEditor = createOpenChartEditor({
			app: this.app,
			getDefaults: this.getDefaults,
			track: this.trackBlock,
		});

		for (const language of BLOCK_LANGUAGES) {
			this.registerMarkdownCodeBlockProcessor(
				language,
				createCodeBlockHandler(
					language,
					this.app,
					this.getDefaults,
					this.trackBlock,
				),
			);
		}

		this.registerEditorExtension(
			createLivePreviewExtension(
				this.app,
				this.getDefaults,
				this.trackBlock,
				this.openChartEditor,
			),
		);

		this.registerEditorExtension(createDataHoverExtension());

		const imageRestore = new ImageRestore(this.app);
		imageRestore.register(this);
		this.registerEditorExtension(createImageRestoreExtension(imageRestore));

		this.addCommand({
			id: 'edit-current-chart',
			name: 'Edit chart source',
			editorCallback: (editor) => this.editChartAtCursor(editor),
		});

		this.addCommand({
			id: 'insert-chart-template',
			name: 'Insert chart template',
			editorCallback: (editor) => this.openTemplateGallery(editor),
		});

		this.addCommand({
			id: 'create-chart-from-table',
			name: t('fromTable.command'),
			editorCallback: (editor) => this.openTableChart(editor),
		});

		this.registerEvent(
			this.app.workspace.on('editor-menu', (menu, editor) => {
				menu.addItem((item) =>
					item
						.setTitle(t('gallery.title'))
						.setIcon('layout-grid')
						.onClick(() => this.openTemplateGallery(editor)),
				);
				if (this.tableAtCursor(editor)) {
					menu.addItem((item) =>
						item
							.setTitle(t('fromTable.command'))
							.setIcon('bar-chart-2')
							.onClick(() => this.openTableChart(editor)),
					);
				}
			}),
		);

		this.registerEvent(
			this.app.workspace.on('css-change', () => {
				for (const block of this.blocks) {
					block.refreshTheme();
				}
			}),
		);

		this.registerEvent(
			this.app.vault.on('modify', (file) => this.onVaultModify(file)),
		);

		// A table reference points at the note being typed in, whose buffer is
		// ahead of both the file and the metadata cache. Without this, editing a
		// referenced table would only reach the chart on the next save.
		this.registerEvent(
			this.app.workspace.on('editor-change', (editor, info) => {
				this.onEditorChange(editor, info.file?.path ?? '');
			}),
		);
	}

	/**
	 * Re-renders blocks that read a file which just changed. Without this a
	 * stale chart survives a CSV edit, and the plugin looks broken rather than
	 * out of date.
	 */
	private onVaultModify(file: TAbstractFile): void {
		if (!(file instanceof TFile)) {
			return;
		}
		invalidateData(file.path);
		// The file now matches the buffer, so the buffer copy is no longer needed.
		clearEditorText(file.path);
		for (const block of [...this.blocks]) {
			if (block.dependsOn(file.path)) {
				block.refreshData();
			}
		}
	}

	/** Collects keystrokes and applies them once the typing pauses. */
	private onEditorChange(editor: Editor, path: string): void {
		if (path === '' || !this.anyBlockDependsOn(path)) {
			return;
		}
		this.editPath = path;
		this.editSource = editor;
		if (this.editTimer !== null) {
			window.clearTimeout(this.editTimer);
		}
		this.editTimer = window.setTimeout(() => {
			this.editTimer = null;
			this.flushEditorRefresh();
		}, 450);
	}

	private flushEditorRefresh(): void {
		const editor = this.editSource;
		const path = this.editPath;
		this.editSource = null;
		this.editPath = '';
		if (!editor || path === '') {
			return;
		}
		// Hand over the buffer text: reading the file here would return the last
		// saved version, which is exactly the stale data being fixed.
		setEditorText(path, editor.getValue());
		this.refreshBlocksReading(path);
	}

	/** Re-renders every mounted block that reads `path`. */
	private refreshBlocksReading(path: string): void {
		for (const block of [...this.blocks]) {
			if (block.dependsOn(path)) {
				block.refreshData();
			}
		}
	}

	private anyBlockDependsOn(path: string): boolean {
		for (const block of this.blocks) {
			if (block.dependsOn(path)) {
				return true;
			}
		}
		return false;
	}

	onunload() {
		if (this.editTimer !== null) {
			window.clearTimeout(this.editTimer);
			this.editTimer = null;
		}
		document.body.removeClass(HIDE_FRAME_CLASS);
		for (const block of [...this.blocks]) {
			block.dispose();
		}
		this.blocks.clear();
		releaseDataResolver();
		releaseUserTemplateStore();
		releaseRestoreMetaStore();
	}

	/** Mirrors layout-related settings into body classes, no reload needed. */
	applyDisplaySettings(): void {
		document.body.toggleClass(
			HIDE_FRAME_CLASS,
			this.settings.hideBlockFrame,
		);
	}

	private getDefaults = (): RenderDefaults => ({
		defaultWidth: this.settings.defaultWidth,
		defaultHeight: this.settings.defaultHeight,
		adaptSvgColors: this.settings.adaptSvgColors,
	});

	private tableAtCursor(editor: Editor): TableRange | null {
		return findTableAt(
			editor.getValue().split('\n'),
			editor.getCursor('from').line,
		);
	}

	private openTableChart(editor: Editor): void {
		const range = this.tableAtCursor(editor);
		if (!range) {
			new Notice(t('fromTable.notInTable'));
			return;
		}
		const probe = buildFromTable(range.table, 'bar');
		if (!probe.ok) {
			new Notice(
				probe.reason === 'empty'
					? t('fromTable.emptyTable')
					: t('fromTable.noNumeric'),
			);
			return;
		}
		const plan = planBlockId(editor.getValue(), range);
		new FromTableModal(this.app, {
			table: range.table,
			sourcePath: this.app.workspace.getActiveFile()?.path ?? '',
			getDefaults: this.getDefaults,
			track: this.trackBlock,
			onInsert: (kind) => {
				if (!insertChartFromTable(editor, range, plan, kind)) {
					return;
				}
				// The new table id is not in the metadata cache yet; hand the
				// resolver the live buffer so the first render can find it.
				const path = this.app.workspace.getActiveFile()?.path ?? '';
				if (path !== '') {
					setEditorText(path, editor.getValue());
					this.refreshBlocksReading(path);
				}
			},
		}).open();
	}

	private openTemplateGallery(editor: Editor): void {
		new TemplateGalleryModal(this.app, {
			getDefaults: this.getDefaults,
			track: this.trackBlock,
			onPick: (template) => {
				insertTemplateBlock(editor, template.source[detectLocale()]);
			},
		}).open();
	}

	private editChartAtCursor(editor: Editor): void {
		const view = (editor as EditorHandle).cm;
		if (!view) {
			new Notice(t('notice.noEditorView'));
			return;
		}
		const location = findFenceAt(view, view.state.selection.main.head);
		if (!location) {
			new Notice(t('notice.noChartHere'));
			return;
		}
		if (location.language === 'svg' && !looksLikeSvg(location.source)) {
			new Notice(t('notice.notSvg'));
			return;
		}
		this.openChartEditor(
			location.language,
			location.source,
			parseFenceParams(location.info),
			view,
			location.approxPos,
			(patch) =>
				persistParams(
					view,
					location.language,
					location.source,
					location.approxPos,
					patch,
				),
		);
	}

	private trackBlock = (block: FenceBlock): (() => void) => {
		this.blocks.add(block);
		return () => {
			this.blocks.delete(block);
		};
	};

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<EChartsSettings>,
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
