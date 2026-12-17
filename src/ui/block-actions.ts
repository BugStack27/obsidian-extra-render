import { type App, Menu, type MenuItem, Notice, setIcon } from 'obsidian';
import type { FenceBlock } from '../renderer/fence-block';
import type { BlockLanguage } from '../renderer/languages';
import type {
	BlockAlign,
	FenceParams,
	FenceParamsPatch,
} from '../utils/fence-params';
import { t, type MessageKey } from '../i18n';
import { ExportModal, type ExportDestination } from './export-modal';
import { DataReportModal } from './data-report-modal';
import { ConfirmDeleteModal } from './confirm-delete-modal';
import { openDataSource } from './open-datasource';
import { SaveTemplateModal } from './save-template-modal';
import { createUserTemplate, MAX_USER_TEMPLATES } from '../templates/user';
import {
	saveUserTemplate,
	userTemplatesAvailable,
} from '../templates/user-store';

export interface BlockActionsContext {
	app: App;
	language: BlockLanguage;
	source: string;
	/** Reads the params the block currently shows, not the ones it loaded with. */
	getParams: () => FenceParams;
	block: FenceBlock;
	/** Applies the patch locally, then writes it to the fence line. */
	persist: (patch: FenceParamsPatch) => void;
	/** Inserts a wiki link below the block; false when that was not possible. */
	insertBelow: (markdown: string) => Promise<boolean>;
	/** Replaces the whole fenced block with markdown; false when it moved. */
	replaceBlock: (markdown: string) => Promise<boolean>;
	/** Note path, so saved images land next to it. */
	sourcePath?: string;
	openEditor: () => void;
	openLightbox: () => void;
	/** Opens the chart picker for a csv block; absent for other languages. */
	createChart?: () => void;
	/** Removes the whole fenced block; the host reports success or failure. */
	deleteBlock: () => void;
	/** Copies the whole fenced block, then removes it once copied. */
	cutBlock: () => void;
}

const ALIGN_ITEMS: { value: BlockAlign; key: MessageKey; icon: string }[] = [
	{ value: 'left', key: 'menu.alignLeft', icon: 'align-left' },
	{ value: 'center', key: 'menu.alignCenter', icon: 'align-center' },
	{ value: 'right', key: 'menu.alignRight', icon: 'align-right' },
];

/** One-click widths, so a block does not have to be dragged into place. */
const WIDTH_PRESETS = [400, 600, 800];

/**
 * Mounts the 「⋯」 actions button on the block's frame. The button opens a
 * menu with edit, alignment, caption, copy, export and zoom actions.
 */
export function addBlockActions(
	block: FenceBlock,
	ctx: BlockActionsContext,
): HTMLElement {
	const button = block.frameEl.createDiv({
		cls: 'mf-render-actions',
		attr: {
			'aria-label': t('blockActions'),
			title: t('blockActions'),
			role: 'button',
			tabindex: '0',
		},
	});
	setIcon(button, 'more-horizontal');

	// Keep the click from moving the caret in live preview, which would swap the
	// rendered widget back to source before the menu opens.
	button.addEventListener('pointerdown', (ev) => ev.stopPropagation());
	button.addEventListener('mousedown', (ev) => ev.stopPropagation());
	button.addEventListener('click', (ev) => {
		ev.preventDefault();
		ev.stopPropagation();
		const menu = buildMenu(ctx);
		// A real pointer position lets Obsidian flip the menu at screen edges;
		// keyboard activation (synthetic click at 0,0) needs explicit coords.
		if (ev.clientX !== 0 || ev.clientY !== 0) {
			menu.showAtMouseEvent(ev);
			return;
		}
		const rect = button.getBoundingClientRect();
		menu.showAtPosition({
			x: Math.round(rect.left),
			y: Math.round(rect.bottom + 2),
		});
	});
	button.addEventListener('keydown', (ev) => {
		if (ev.key === 'Enter' || ev.key === ' ') {
			ev.preventDefault();
			button.click();
		}
	});

	return button;
}

/** Fallback marker for runtimes that can only open child menus on click. */
const SUBMENU_SUFFIX = ' ▸';

/**
 * Attaches a nested menu to a top-level item. The public typings omit
 * `setSubmenu`, but every shipped runtime provides it — Obsidian's own menus
 * use it — and the menu framework adds the chevron and hover handling.
 * Without it, the item falls back to opening the child menu on click.
 */
function addSubmenuItem(
	item: MenuItem,
	title: string,
	icon: string,
	fill: (menu: Menu) => void,
): void {
	item.setTitle(title).setIcon(icon);
	const withSubmenu = item as MenuItem & { setSubmenu?: () => Menu };
	if (typeof withSubmenu.setSubmenu === 'function') {
		fill(withSubmenu.setSubmenu());
		return;
	}
	item
		.setTitle(title + SUBMENU_SUFFIX)
		.onClick((evt) => openSubmenu(evt, fill));
}

function buildMenu(ctx: BlockActionsContext): Menu {
	const menu = new Menu();
	menu.setUseNativeMenu(false);

	menu.addItem((item) =>
		item
			.setTitle(t('menu.edit'))
			.setIcon('pencil')
			.onClick(() => ctx.openEditor()),
	);
	menu.addItem((item) =>
		item
			.setTitle(t('menu.zoomIn'))
			.setIcon('maximize')
			.onClick(() => ctx.openLightbox()),
	);
	menu.addItem((item) =>
		item
			.setTitle(t('menu.setCaption'))
			.setIcon('text-cursor-input')
			.onClick(() => ctx.block.editCaption()),
	);
	if (ctx.language === 'csv' && ctx.createChart) {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.createChart'))
				.setIcon('bar-chart-2')
				.onClick(() => ctx.createChart?.()),
		);
	}
	menu.addSeparator();

	menu.addItem((item) =>
		addSubmenuItem(item, t('menu.layout'), 'layout-dashboard', (sub) =>
			addLayoutItems(sub, ctx),
		),
	);

	menu.addItem((item) =>
		addSubmenuItem(item, t('menu.size'), 'move-horizontal', (sub) =>
			addSizeItems(sub, ctx),
		),
	);

	const data = ctx.language === 'echarts' ? ctx.getParams().data : '';
	if (data !== '') {
		menu.addItem((item) =>
			addSubmenuItem(item, t('menu.data'), 'database', (sub) =>
				addDataItems(sub, ctx, data),
			),
		);
	}

	menu.addItem((item) =>
		addSubmenuItem(item, t('menu.copyExport'), 'copy', (sub) =>
			addCopyExportItems(sub, ctx),
		),
	);
	// A table has no image, so replacing it with one is never offered.
	if (ctx.language !== 'csv') {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.replaceWithImage'))
				.setIcon('image')
				.onClick(() => openExportDialog(ctx, 'replace')),
		);
	}
	menu.addItem((item) =>
		item
			.setTitle(t('menu.cutBlock'))
			.setIcon('scissors')
			.onClick(() => ctx.cutBlock()),
	);

	menu.addSeparator();
	menu.addItem((item) =>
		item
			.setTitle(t('menu.delete'))
			.setIcon('trash')
			.setWarning(true)
			.onClick(() =>
				new ConfirmDeleteModal(ctx.app, () => ctx.deleteBlock()).open(),
			),
	);

	return menu;
}

function addLayoutItems(menu: Menu, ctx: BlockActionsContext): void {
	for (const align of ALIGN_ITEMS) {
		menu.addItem((item) =>
			item
				.setTitle(t(align.key))
				.setIcon(align.icon)
				.setChecked(ctx.getParams().align === align.value)
				.onClick(() => ctx.persist({ align: align.value })),
		);
	}
	if (ctx.language !== 'echarts') {
		return;
	}
	menu.addSeparator();
	menu.addItem((item) =>
		item
			.setTitle(t('menu.compactGrid'))
			.setIcon('layout-dashboard')
			.setChecked(ctx.getParams().grid === 'compact')
			.onClick(() => {
				// Compact is the default, so opting back in just drops the token.
				const compact = ctx.getParams().grid === 'compact';
				ctx.persist({ grid: compact ? 'loose' : null });
			}),
	);
	menu.addSeparator();
	menu.addItem((item) =>
		item
			.setTitle(t('menu.legend'))
			.setIcon('list')
			.setChecked(ctx.getParams().legend === 'on')
			.onClick(() => {
				const on = ctx.getParams().legend === 'on';
				ctx.persist({ legend: on ? 'off' : null });
			}),
	);
	menu.addItem((item) =>
		item
			.setTitle(t('menu.dataLabels'))
			.setIcon('type')
			.setChecked(ctx.getParams().labels === 'on')
			.onClick(() => {
				const on = ctx.getParams().labels === 'on';
				ctx.persist({ labels: on ? null : 'on' });
			}),
	);
	menu.addItem((item) =>
		item
			.setTitle(t('menu.zoomSlider'))
			.setIcon('zoom-in')
			.setChecked(ctx.getParams().zoom === 'slider')
			.onClick(() => {
				const on = ctx.getParams().zoom === 'slider';
				ctx.persist({ zoom: on ? null : 'slider' });
			}),
	);
}

function addSizeItems(menu: Menu, ctx: BlockActionsContext): void {
	for (const width of WIDTH_PRESETS) {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.widthPreset', { size: width }))
				.setIcon('move-horizontal')
				.setChecked(ctx.getParams().width === width)
				.onClick(() => ctx.persist({ width })),
		);
	}
	menu.addItem((item) =>
		item
			.setTitle(t('menu.lockRatio'))
			.setIcon('lock')
			.setChecked(ctx.getParams().lockRatio)
			.onClick(() => {
				// Turning it off removes the token instead of writing ratio=free.
				const lock = !ctx.getParams().lockRatio;
				ctx.persist({ lockRatio: lock ? true : null });
			}),
	);
	menu.addSeparator();
	menu.addItem((item) =>
		item
			.setTitle(t('menu.resetSize'))
			.setIcon('rotate-ccw')
			.onClick(() => {
				ctx.persist({ width: null, height: null });
				new Notice(t('notice.sizeReset'));
			}),
	);
}

function addDataItems(
	menu: Menu,
	ctx: BlockActionsContext,
	data: string,
): void {
	menu.addItem((item) =>
		item
			.setTitle(t('menu.openDataSource'))
			.setIcon('external-link')
			.onClick(() =>
				void openDataSource(ctx.app, {
					spec: data,
					sourcePath: ctx.sourcePath ?? '',
				}),
			),
	);
	// Present whenever the fence line declares a source, including when the
	// source failed: that is exactly when the mapping details are needed.
	const report = ctx.block.dataReport();
	if (report) {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.dataMapping'))
				.setIcon('table')
				.onClick(() => new DataReportModal(ctx.app, report).open()),
		);
	}
}

function addCopyExportItems(menu: Menu, ctx: BlockActionsContext): void {
	menu.addItem((item) =>
		item
			.setTitle(t('menu.copySource'))
			.setIcon('copy')
			.onClick(() => void copySource(ctx)),
	);
	// A table has no canvas to export; offering the item would only fail.
	if (ctx.language !== 'csv') {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.copyImage'))
				.setIcon('image')
				.onClick(() => openExportDialog(ctx, 'clipboard')),
		);
		menu.addItem((item) =>
			item
				.setTitle(t('menu.exportImage'))
				.setIcon('download')
				.onClick(() => openExportDialog(ctx, 'download')),
		);
	}
	if (ctx.language === 'svg' || ctx.language === 'qr') {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.copySvg'))
				.setIcon('code')
				.onClick(() => void copySvgSource(ctx)),
		);
	}
	// A data-bound chart cannot travel: its placeholders point at a table in
	// this note, so saving it as a template would insert a block that errors.
	if (
		ctx.language === 'echarts' &&
		ctx.getParams().data === '' &&
		userTemplatesAvailable()
	) {
		menu.addItem((item) =>
			item
				.setTitle(t('menu.saveTemplate'))
				.setIcon('save')
				.onClick(() => openSaveTemplate(ctx)),
		);
	}
}

function openSaveTemplate(ctx: BlockActionsContext): void {
	new SaveTemplateModal(ctx.app, (name) => {
		const template = createUserTemplate(name, ctx.source);
		void saveUserTemplate(template)
			.then((saved) =>
				new Notice(
					saved
						? t('notice.templateSaved', { name })
						: t('notice.templateLimit', { limit: MAX_USER_TEMPLATES }),
				),
			)
			.catch(() => new Notice(t('notice.templateSaveFailed')));
	}).open();
}

/**
 * Opens a secondary menu anchored where the parent item was activated.
 * Obsidian's public menu API has no submenus, so the child menu is a separate
 * Menu shown from the item's own click handler.
 */
function openSubmenu(
	evt: MouseEvent | KeyboardEvent,
	fill: (menu: Menu) => void,
): void {
	const submenu = new Menu();
	submenu.setUseNativeMenu(false);
	fill(submenu);
	if (evt instanceof MouseEvent) {
		submenu.showAtMouseEvent(evt);
		return;
	}
	// Keyboard activation has no pointer coordinates; anchor under the item.
	const target =
		evt.target instanceof Element ? evt.target : document.activeElement;
	const rect = target instanceof Element ? target.getBoundingClientRect() : null;
	submenu.showAtPosition({
		x: Math.round(rect?.left ?? 0),
		y: Math.round((rect?.bottom ?? 0) + 2),
	});
}

function openExportDialog(
	ctx: BlockActionsContext,
	destination: ExportDestination,
): void {
	new ExportModal(ctx.app, {
		app: ctx.app,
		language: ctx.language,
		block: ctx.block,
		destination,
		insertBelow: ctx.insertBelow,
		replaceBlock: ctx.replaceBlock,
		sourcePath: ctx.sourcePath,
	}).open();
}

async function copySource(ctx: BlockActionsContext): Promise<void> {
	try {
		await navigator.clipboard.writeText(ctx.source);
		new Notice(t('notice.sourceCopied'));
	} catch {
		new Notice(t('notice.sourceCopyFailed'));
	}
}

async function copySvgSource(ctx: BlockActionsContext): Promise<void> {
	const svg = ctx.block.exportSvgSource();
	if (!svg) {
		new Notice(t('notice.noSvgSource'));
		return;
	}
	try {
		await navigator.clipboard.writeText(svg);
		new Notice(t('notice.svgCopied'));
	} catch {
		new Notice(t('notice.svgCopyFailed'));
	}
}
