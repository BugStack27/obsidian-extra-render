import { App, Modal, Notice, Setting } from 'obsidian';
import type { DropdownComponent } from 'obsidian';
import type { FenceBlock } from '../renderer/fence-block';
import type { BlockLanguage } from '../renderer/languages';
import {
	copyPngToClipboard,
	downloadBlob,
	exportFileName,
	type ExportBackground,
} from '../export/image-export';
import { writePngText } from '../export/png-meta';
import {
	BLOCK_META_KEYWORD,
	buildBlockMeta,
	embedLink,
} from '../export/block-meta';
import { resolveAttachmentPath } from '../export/attachment-path';
import { rememberCopiedImage } from '../restore/copied-images';
import { t, type MessageKey } from '../i18n';

/** Where an exported image ends up. */
export type ExportDestination =
	| 'download'
	| 'attachment'
	| 'clipboard'
	| 'replace';

export interface ExportModalOptions {
	app: App;
	language: BlockLanguage;
	block: FenceBlock;
	/** Pre-selected destination, e.g. the clipboard for `Copy image`. */
	destination: ExportDestination;
	/** Inserts the wiki link below the block; resolves false when it failed. */
	insertBelow: (markdown: string) => Promise<boolean>;
	/** Replaces the whole block with the image link; false when it moved. */
	replaceBlock: (markdown: string) => Promise<boolean>;
	/** Note the image belongs to; decides the folder it is saved in. */
	sourcePath?: string;
}

type ExportFormat = 'png' | 'svg';

const BACKGROUND_OPTIONS: { value: ExportBackground; key: MessageKey }[] = [
	{ value: 'white', key: 'export.bgWhite' },
	{ value: 'transparent', key: 'export.bgTransparent' },
	{ value: 'theme', key: 'export.bgTheme' },
];

const RATIOS: { value: string; key: MessageKey }[] = [
	{ value: '1', key: 'export.scale1' },
	{ value: '2', key: 'export.scale2' },
	{ value: '3', key: 'export.scale3' },
];

/** Image export dialog: format, background, scale and destination. */
export class ExportModal extends Modal {
	private format: ExportFormat = 'png';
	private background: ExportBackground = 'white';
	private pixelRatio = 2;
	private destination: ExportDestination;
	private formatSetting: Setting | null = null;
	private formatDropdown: DropdownComponent | null = null;
	private backgroundSetting: Setting | null = null;
	private ratioSetting: Setting | null = null;
	private exportButton: HTMLButtonElement | null = null;

	constructor(
		app: App,
		private readonly options: ExportModalOptions,
	) {
		super(app);
		this.destination = options.destination;
	}

	onOpen(): void {
		this.modalEl.addClass('mf-export-modal');
		this.titleEl.setText(t('export.title'));
		this.contentEl.createEl('p', {
			cls: 'mf-modal-hint',
			text: t('export.hint'),
		});

		if (hasSvgSource(this.options.language)) {
			this.formatSetting = new Setting(this.contentEl)
				.setName(t('export.format'))
				.setDesc(t('export.formatDesc'))
				.addDropdown((dropdown) => {
					this.formatDropdown = dropdown;
					dropdown
						.addOption('png', 'PNG')
						.addOption('svg', 'SVG')
						.setValue(this.format)
						.onChange((value) => {
							this.format = value === 'svg' ? 'svg' : 'png';
							this.syncControls();
						});
				});
		}

		this.backgroundSetting = new Setting(this.contentEl)
			.setName(t('export.background'))
			.addDropdown((dropdown) => {
				for (const option of BACKGROUND_OPTIONS) {
					dropdown.addOption(option.value, t(option.key));
				}
				dropdown.setValue(this.background);
				dropdown.onChange((value) => {
					this.background = normalizeBackground(value);
				});
			});

		this.ratioSetting = new Setting(this.contentEl)
			.setName(t('export.scale'))
			.addDropdown((dropdown) => {
				for (const ratio of RATIOS) {
					dropdown.addOption(ratio.value, t(ratio.key));
				}
				dropdown.setValue(String(this.pixelRatio));
				dropdown.onChange((value) => {
					const parsed = Number.parseInt(value, 10);
					this.pixelRatio = Number.isNaN(parsed) ? 2 : parsed;
				});
			});

		new Setting(this.contentEl)
			.setName(t('export.destination'))
			.addDropdown((dropdown) =>
				dropdown
					.addOption('download', t('export.toDownload'))
					.addOption('attachment', t('export.toAttachment'))
					.addOption('clipboard', t('export.toClipboard'))
					.addOption('replace', t('export.toReplace'))
					.setValue(this.destination)
					.onChange((value) => {
						this.destination = normalizeDestination(value);
						this.syncControls();
					}),
			);

		const actions = this.contentEl.createDiv({ cls: 'mf-modal-actions' });
		this.exportButton = actions.createEl('button', {
			cls: 'mf-modal-button mod-cta',
			text: t('export.submit'),
		});
		this.exportButton.addEventListener('click', () => {
			void this.runExport();
		});

		this.syncControls();
	}

	onClose(): void {
		this.formatSetting = null;
		this.formatDropdown = null;
		this.backgroundSetting = null;
		this.ratioSetting = null;
		this.exportButton = null;
		this.contentEl.empty();
	}

	/**
	 * SVG has no background or scale, so both rows hide in that mode. Replacing
	 * the block in place needs the PNG text chunk, so it forces PNG.
	 */
	private syncControls(): void {
		const isReplace = this.destination === 'replace';
		if (isReplace && this.format !== 'png') {
			this.format = 'png';
			this.formatDropdown?.setValue('png');
		}
		const isPng = this.format === 'png';
		if (this.formatSetting) {
			this.formatSetting.settingEl.hidden = isReplace;
		}
		if (this.backgroundSetting) {
			this.backgroundSetting.settingEl.hidden = !isPng;
		}
		if (this.ratioSetting) {
			this.ratioSetting.settingEl.hidden = !isPng;
		}
	}

	private async runExport(): Promise<void> {
		if (this.exportButton) {
			this.exportButton.disabled = true;
			this.exportButton.setText(t('export.exporting'));
		}
		try {
			if (this.format === 'svg') {
				await this.exportSvg();
			} else {
				await this.exportPng();
			}
		} finally {
			this.close();
		}
	}

	private async exportSvg(): Promise<void> {
		const source = this.options.block.exportSvgSource();
		if (!source) {
			new Notice(t('notice.noSvgSource'));
			return;
		}
		const filename = exportFileName(this.options.language, 'svg');
		const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
		if (this.destination === 'clipboard') {
			try {
				await navigator.clipboard.writeText(source);
				new Notice(t('notice.svgCopied'));
			} catch {
				new Notice(t('notice.svgCopyFailed'));
			}
			return;
		}
		await this.deliver(filename, blob);
	}

	private async exportPng(): Promise<void> {
		const blob = await this.options.block.exportPng({
			background: this.background,
			pixelRatio: this.pixelRatio,
		});
		if (!blob) {
			new Notice(t('notice.renderFailed'));
			return;
		}
		const filename = exportFileName(this.options.language, 'png');
		if (this.destination === 'clipboard') {
			const tagged = await this.withSource(blob);
			const copied = await copyPngToClipboard(tagged);
			if (copied) {
				// Lets a pasted copy be restored even when the paste is re-encoded.
				await rememberCopiedImage(this.blockMetaPayload(), tagged);
			}
			new Notice(
				copied ? t('notice.imageCopied') : t('notice.clipboardRefused'),
			);
			return;
		}
		await this.deliver(filename, await this.withSource(blob));
	}

	private blockMetaPayload(): string {
		return buildBlockMeta(
			this.options.language,
			this.options.block.currentParams,
			this.options.block.sourceCode,
		);
	}

	/**
	 * Stores the fence source and all params in the PNG itself, so an exported
	 * chart can be traced back and rebuilt as a code block.
	 */
	private async withSource(blob: Blob): Promise<Blob> {
		try {
			const payload = this.blockMetaPayload();
			const tagged = writePngText(
				await blob.arrayBuffer(),
				BLOCK_META_KEYWORD,
				payload,
			);
			return new Blob([tagged], { type: 'image/png' });
		} catch {
			return blob;
		}
	}

	private async deliver(filename: string, blob: Blob): Promise<void> {
		if (this.destination === 'download') {
			downloadBlob(filename, blob);
			new Notice(t('notice.downloaded', { name: filename }));
			return;
		}

		const { app } = this.options;
		const path = await resolveAttachmentPath(
			app,
			filename,
			this.options.sourcePath,
		);
		const buffer = await blob.arrayBuffer();
		await app.vault.createBinary(path, buffer);

		if (this.destination === 'replace') {
			const embed = this.replaceEmbed(path);
			const replaced = await this.options.replaceBlock(embed);
			new Notice(
				replaced
					? t('notice.replacedWithImage', { path })
					: t('notice.blockMoved'),
			);
			return;
		}

		const linked = await this.options.insertBelow(`![[${path}]]`);
		if (linked) {
			new Notice(t('notice.savedLinked', { path }));
			return;
		}
		try {
			await navigator.clipboard.writeText(`![[${path}]]`);
			new Notice(t('notice.savedLinkCopied', { path }));
		} catch {
			new Notice(t('notice.saved', { path }));
		}
	}

	/**
	 * A higher pixel ratio makes the PNG larger than the block on screen; the
	 * width alias keeps the note layout unchanged. At 1x the natural size
	 * already matches, so the link stays plain for publishing plugins.
	 */
	private replaceEmbed(path: string): string {
		if (this.pixelRatio <= 1) {
			return embedLink(path);
		}
		return embedLink(path, this.options.block.frameEl.clientWidth);
	}
}

/** Block types whose block can hand over a standalone SVG document. */
function hasSvgSource(language: BlockLanguage): boolean {
	return language === 'svg' || language === 'qr';
}

function normalizeBackground(value: string): ExportBackground {
	if (value === 'white' || value === 'transparent' || value === 'theme') {
		return value;
	}
	return 'white';
}

function normalizeDestination(value: string): ExportDestination {
	if (
		value === 'download' ||
		value === 'attachment' ||
		value === 'clipboard' ||
		value === 'replace'
	) {
		return value;
	}
	return 'download';
}
