import { App, Modal, Notice, Setting } from 'obsidian';
import { t } from '../i18n';

/** Asks for a template name; the caller stores and reports the result. */
export class SaveTemplateModal extends Modal {
	private name = '';

	constructor(
		app: App,
		private readonly onSubmit: (name: string) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText(t('saveTemplate.title'));
		this.contentEl.createEl('p', {
			cls: 'mf-modal-hint',
			text: t('saveTemplate.hint'),
		});

		new Setting(this.contentEl)
			.setName(t('saveTemplate.name'))
			.addText((text) => {
				text
					.setPlaceholder(t('saveTemplate.placeholder'))
					.onChange((value) => {
						this.name = value;
					});
				text.inputEl.addEventListener('keydown', (ev) => {
					// Enter while an IME is composing confirms the candidate,
					// not the dialog.
					if (ev.key === 'Enter' && !ev.isComposing) {
						ev.preventDefault();
						this.submit();
					}
				});
				window.setTimeout(() => text.inputEl.focus(), 0);
			});

		const actions = this.contentEl.createDiv({ cls: 'mf-modal-actions' });
		actions
			.createEl('button', { text: t('saveTemplate.cancel') })
			.addEventListener('click', () => this.close());
		actions
			.createEl('button', {
				cls: 'mod-cta',
				attr: { type: 'button' },
				text: t('saveTemplate.save'),
			})
			.addEventListener('click', () => this.submit());
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private submit(): void {
		const name = this.name.trim();
		if (name === '') {
			new Notice(t('saveTemplate.emptyName'));
			return;
		}
		this.close();
		this.onSubmit(name);
	}
}
