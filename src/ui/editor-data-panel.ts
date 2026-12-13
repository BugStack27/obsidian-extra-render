import { dataAccessFor } from '../data/access';
import type { DataTable } from '../data/types';
import { t } from '../i18n';
import {
	attachHoverCard,
	fillColumnCard,
	type HoverCardHandle,
} from './data-hover-card';

export interface EditorDataPanelOptions {
	sourcePath: string;
	/** The `data=` spec exactly as written on the fence line. */
	spec: string;
	/** Fired when a column chip is activated. */
	onInsert: (name: string) => void;
}

/**
 * Lists the columns behind a block's `data=` source inside the split editor.
 *
 * The editor only receives the fence *body*, so the reference itself is not on
 * screen. Without this list the person has to leave the dialog to find out
 * which columns exist and how they are spelled — and a mistyped column is
 * exactly the error that a chart cannot show. Hovering a chip previews the
 * column with the shared hover card.
 */
export class EditorDataPanel {
	private readonly el: HTMLElement;
	private readonly bodyEl: HTMLElement;
	private readonly previews: HoverCardHandle[] = [];
	/** Bumped so a slow read cannot paint over a newer one. */
	private token = 0;
	private destroyed = false;

	constructor(
		parent: HTMLElement,
		private readonly options: EditorDataPanelOptions,
	) {
		this.el = parent.createDiv({ cls: 'mf-editor-data' });
		const head = this.el.createDiv({ cls: 'mf-editor-data-head' });
		head.createSpan({
			cls: 'mf-editor-data-title',
			text: t('editor.dataColumns'),
		});
		this.bodyEl = this.el.createDiv({ cls: 'mf-editor-data-body' });
		// Share the top of the code pane, above the source itself.
		parent.prepend(this.el);
		void this.load();
	}

	destroy(): void {
		this.destroyed = true;
		this.token++;
		this.clearPreviews();
		this.el.remove();
	}

	private clearPreviews(): void {
		for (const preview of this.previews.splice(0)) {
			preview.destroy();
		}
	}

	private async load(): Promise<void> {
		const access = dataAccessFor(this.options.sourcePath);
		if (!access) {
			this.message(t('editor.dataFailed'), true);
			return;
		}

		this.message(t('editor.dataLoading'));
		const current = ++this.token;
		const result = await access.resolve(this.options.spec);
		if (current !== this.token || this.destroyed) {
			return;
		}
		if (!result.ok) {
			this.message(result.error, true);
			return;
		}
		this.renderColumns(result.table);
	}

	private renderColumns(table: DataTable): void {
		this.bodyEl.empty();
		this.clearPreviews();
		table.columns.forEach((column, index) => {
			const chip = this.bodyEl.createEl('button', {
				cls: 'mf-editor-data-chip',
				text: `@${column.name}`,
				attr: { type: 'button' },
			});
			// Keep the click away from the editor: it must not move the caret
			// before the insertion lands.
			for (const type of ['pointerdown', 'mousedown'] as const) {
				chip.addEventListener(type, (ev) => ev.stopPropagation());
			}
			chip.addEventListener('click', (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				this.options.onInsert(column.name);
			});
			this.previews.push(
				attachHoverCard(chip, (card) =>
					fillColumnCard(
						card,
						column.name,
						this.options.spec,
						this.options.sourcePath,
					),
				),
			);
		});
	}

	private message(text: string, isError = false): void {
		this.bodyEl.empty();
		this.bodyEl.createDiv({
			cls: isError ? 'mf-editor-data-msg is-error' : 'mf-editor-data-msg',
			text,
		});
	}
}
