import { editorInfoField } from 'obsidian';
import {
	ViewPlugin,
	type EditorView,
	type PluginValue,
	type ViewUpdate,
} from '@codemirror/view';
import type { ImageRestore } from '../restore/image-restore';

/**
 * Live Preview renders image embeds itself, so this extension watches the
 * editor DOM and hands embeds to the restore controller. Scanning is debounced
 * and only scheduled when embeds appear, the document changes or the viewport
 * moves.
 */
export function createImageRestoreExtension(restore: ImageRestore) {
	return ViewPlugin.fromClass(
		class implements PluginValue {
			private readonly observer: MutationObserver;
			private timer: number | null = null;

			constructor(private readonly view: EditorView) {
				this.observer = new MutationObserver((records) => {
					if (records.some(addsEmbed)) {
						this.schedule();
					}
				});
				this.observer.observe(view.contentDOM, {
					childList: true,
					subtree: true,
				});
				this.schedule();
			}

			update(update: ViewUpdate): void {
				if (update.docChanged || update.viewportChanged) {
					this.schedule();
				}
			}

			destroy(): void {
				this.observer.disconnect();
				if (this.timer !== null) {
					window.clearTimeout(this.timer);
					this.timer = null;
				}
			}

			private schedule(): void {
				if (this.timer !== null) {
					return;
				}
				this.timer = window.setTimeout(() => {
					this.timer = null;
					if (!this.view.dom.isConnected) {
						return;
					}
					const sourcePath =
						this.view.state.field(editorInfoField, false)?.file?.path ?? '';
					restore.markEditorRoot(this.view, sourcePath);
				}, 40);
			}
		},
	);
}

/** True when a DOM mutation added an image or embed wrapper. */
function addsEmbed(record: MutationRecord): boolean {
	for (const node of Array.from(record.addedNodes)) {
		if (!node.instanceOf(Element)) {
			continue;
		}
		if (
			node.matches('img, .internal-embed') ||
			node.querySelector('img, .internal-embed') !== null
		) {
			return true;
		}
	}
	return false;
}
