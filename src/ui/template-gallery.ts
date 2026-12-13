import { App, Modal, Notice, setIcon } from 'obsidian';
import { createBlock } from '../renderer/create-block';
import type { FenceBlock, RenderDefaults } from '../renderer/fence-block';
import type { TrackChart } from '../renderer/reading-view';
import { detectLocale, t, type Locale } from '../i18n';
import {
	CHART_TEMPLATES,
	FAMILIES,
	type ChartFamilyInfo,
	type ChartTemplate,
} from '../templates';
import { toGalleryTemplate } from '../templates/user';
import {
	deleteUserTemplate,
	getUserTemplates,
	userTemplatesAvailable,
} from '../templates/user-store';
import { ConfirmDeleteModal } from './confirm-delete-modal';

export interface TemplateGalleryOptions {
	getDefaults: () => RenderDefaults;
	/** Keeps the preview block in the plugin's theme-refresh set. */
	track: TrackChart;
	/** Receives the template to insert; the caller owns the editor side. */
	onPick: (template: ChartTemplate) => void;
}

const CUSTOM_FAMILY: ChartFamilyInfo = {
	id: 'custom',
	name: { en: 'My templates', zh: '我的模板' },
};

/** Two panes: grouped template list on the left, a live preview on the right. */
export class TemplateGalleryModal extends Modal {
	private readonly locale: Locale = detectLocale();
	private selectedId = CHART_TEMPLATES[0]?.id ?? '';
	private selectedItemEl: HTMLElement | null = null;
	private previewBlock: FenceBlock | null = null;
	private untrack: (() => void) | null = null;
	private previewHost: HTMLElement | null = null;
	private listEl: HTMLElement | null = null;
	private detailNameEl: HTMLElement | null = null;
	private detailDescEl: HTMLElement | null = null;

	constructor(
		app: App,
		private readonly options: TemplateGalleryOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('mf-template-gallery-modal');
		this.titleEl.setText(t('gallery.title'));

		const layout = this.contentEl.createDiv({ cls: 'mf-template-gallery' });
		this.listEl = layout.createDiv({ cls: 'mf-gallery-list' });
		this.renderList();

		const detail = layout.createDiv({ cls: 'mf-gallery-detail' });
		const head = detail.createDiv({ cls: 'mf-gallery-detail-head' });
		this.detailNameEl = head.createDiv({ cls: 'mf-gallery-detail-name' });
		this.detailDescEl = head.createDiv({ cls: 'mf-gallery-detail-desc' });
		this.previewHost = detail.createDiv({ cls: 'mf-gallery-preview' });

		const footer = detail.createDiv({ cls: 'mf-gallery-footer' });
		footer.createDiv({ cls: 'mf-gallery-hint', text: t('gallery.hint') });
		const insert = footer.createEl('button', {
			cls: 'mod-cta mf-gallery-insert',
			attr: { type: 'button' },
			text: t('gallery.insert'),
		});
		insert.addEventListener('click', () => this.pickSelected());

		this.renderPreview();
	}

	/** Built-ins plus the user's saved charts, in gallery order. */
	private allTemplates(): ChartTemplate[] {
		const custom = userTemplatesAvailable()
			? getUserTemplates().map(toGalleryTemplate)
			: [];
		return [...CHART_TEMPLATES, ...custom];
	}

	private families(): ChartFamilyInfo[] {
		const families = [...FAMILIES];
		if (userTemplatesAvailable() && getUserTemplates().length > 0) {
			families.push(CUSTOM_FAMILY);
		}
		return families;
	}

	private renderList(): void {
		const list = this.listEl;
		if (!list) {
			return;
		}
		list.empty();
		this.selectedItemEl = null;

		const templates = this.allTemplates();
		if (!templates.some((template) => template.id === this.selectedId)) {
			this.selectedId = templates[0]?.id ?? '';
		}

		for (const family of this.families()) {
			const group = templates.filter(
				(template) => template.family === family.id,
			);
			if (group.length === 0) {
				continue;
			}
			list.createDiv({
				cls: 'mf-gallery-group',
				text: family.name[this.locale],
			});
			for (const template of group) {
				const item = list.createEl('button', {
					cls: 'mf-gallery-item',
					attr: { type: 'button' },
				});
				item.createDiv({
					cls: 'mf-gallery-item-name',
					text: template.name[this.locale],
				});
				item.createDiv({
					cls: 'mf-gallery-item-desc',
					text: template.description[this.locale],
				});
				if (template.family === 'custom') {
					const remove = item.createSpan({
						cls: 'mf-gallery-item-delete',
						attr: {
							role: 'button',
							tabindex: '0',
							'aria-label': t('gallery.delete'),
							title: t('gallery.delete'),
						},
					});
					setIcon(remove, 'trash');
					remove.addEventListener('click', (ev) => {
						ev.preventDefault();
						ev.stopPropagation();
						this.confirmRemove(template);
					});
					remove.addEventListener('dblclick', (ev) => ev.stopPropagation());
					remove.addEventListener('keydown', (ev) => {
						if (ev.key === 'Enter' || ev.key === ' ') {
							ev.preventDefault();
							ev.stopPropagation();
							this.confirmRemove(template);
						}
					});
				}
				if (template.id === this.selectedId) {
					item.addClass('is-selected');
					this.selectedItemEl = item;
				}
				item.addEventListener('click', () => this.select(template, item));
				item.addEventListener('dblclick', () => this.pick(template));
			}
		}
	}

	private select(template: ChartTemplate, item: HTMLElement): void {
		if (template.id === this.selectedId) {
			return;
		}
		this.selectedId = template.id;
		this.selectedItemEl?.removeClass('is-selected');
		this.selectedItemEl = item;
		item.addClass('is-selected');
		this.renderPreview();
	}

	private confirmRemove(template: ChartTemplate): void {
		new ConfirmDeleteModal(
			this.app,
			() => {
				void deleteUserTemplate(template.id)
					.then(() => {
						this.renderList();
						this.renderPreview();
					})
					.catch(() => new Notice(t('notice.templateDeleteFailed')));
			},
			{
				title: t('gallery.deleteTitle'),
				desc: t('gallery.deleteDesc', { name: template.name[this.locale] }),
				confirm: t('gallery.deleteConfirm'),
			},
		).open();
	}

	private pickSelected(): void {
		const template = this.allTemplates().find(
			(entry) => entry.id === this.selectedId,
		);
		if (template) {
			this.pick(template);
		}
	}

	private pick(template: ChartTemplate): void {
		this.options.onPick(template);
		this.close();
	}

	private renderPreview(): void {
		this.disposePreview();
		const template = this.allTemplates().find(
			(entry) => entry.id === this.selectedId,
		);
		if (!template || !this.previewHost) {
			return;
		}
		this.detailNameEl?.setText(template.name[this.locale]);
		this.detailDescEl?.setText(template.description[this.locale]);
		this.previewHost.empty();
		this.previewBlock = createBlock(
			'echarts',
			this.previewHost,
			template.source[this.locale],
			{
				align: 'left',
				caption: '',
				lockRatio: false,
				grid: 'compact',
				legend: 'on',
				labels: 'off',
				zoom: 'off',
				data: '',
			},
			{ onResizeEnd: () => undefined, onCaptionCommit: () => undefined },
			this.options.getDefaults(),
		);
		this.untrack = this.options.track(this.previewBlock);
	}

	private disposePreview(): void {
		this.untrack?.();
		this.untrack = null;
		this.previewBlock?.dispose();
		this.previewBlock = null;
	}

	onClose(): void {
		this.disposePreview();
		this.previewHost = null;
		this.listEl = null;
		this.detailNameEl = null;
		this.detailDescEl = null;
		this.selectedItemEl = null;
		this.contentEl.empty();
	}
}
