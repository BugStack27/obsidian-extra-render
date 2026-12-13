import { App, Modal } from 'obsidian';
import { t } from '../i18n';

/** Copy overrides, so the same dialog can confirm other deletions. */
export interface ConfirmDeleteCopy {
	title: string;
	desc: string;
	confirm: string;
}

/**
 * Confirms deleting a rendered block. Reading view removes the block from the
 * file, where the editor's undo stack cannot reach, so this asks first.
 */
export class ConfirmDeleteModal extends Modal {
	constructor(
		app: App,
		private readonly onConfirm: () => void,
		private readonly copy: ConfirmDeleteCopy | null = null,
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(this.copy?.title ?? t('delete.title'));
		this.contentEl.createEl('p', {
			text: this.copy?.desc ?? t('delete.desc'),
		});
		const buttons = this.contentEl.createDiv({
			cls: 'modal-button-container',
		});
		buttons
			.createEl('button', { text: t('delete.cancel') })
			.addEventListener('click', () => this.close());
		buttons
			.createEl('button', {
				cls: 'mod-warning',
				text: this.copy?.confirm ?? t('delete.confirm'),
			})
			.addEventListener('click', () => {
				this.close();
				this.onConfirm();
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
