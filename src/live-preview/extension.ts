import {
	editorInfoField,
	editorLivePreviewField,
	type App,
} from 'obsidian';
import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import {
	Decoration,
	type DecorationSet,
	type EditorView,
	ViewPlugin,
	type ViewUpdate,
} from '@codemirror/view';
import type { RenderDefaults } from '../renderer/fence-block';
import { fenceLanguage } from '../renderer/languages';
import type { TrackChart } from '../renderer/reading-view';
import { looksLikeSvg } from '../svg/prepare-svg';
import { parseFenceParams } from '../utils/fence-params';
import type { OpenChartEditor } from '../ui/open-editor';
import { readFenceSource } from './fence-locate';
import { FenceWidget, SourceFallbackWidget } from './widget';
import { t } from '../i18n';

/**
 * Renders fence blocks as their block in Live Preview. When the cursor is
 * inside a block the raw source is shown; when it moves out the block returns.
 */
export function createLivePreviewExtension(
	app: App,
	getDefaults: () => RenderDefaults,
	track: TrackChart,
	openEditor: OpenChartEditor,
) {
	class FenceDecorator {
		decorations: DecorationSet;

		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}

		update(update: ViewUpdate): void {
			const livePreviewChanged =
				update.startState.field(editorLivePreviewField) !==
				update.state.field(editorLivePreviewField);
			if (
				update.docChanged ||
				update.selectionSet ||
				update.viewportChanged ||
				update.focusChanged ||
				livePreviewChanged
			) {
				this.decorations = buildDecorations(update.view);
			}
		}
	}

	function buildDecorations(view: EditorView): DecorationSet {
		if (!view.state.field(editorLivePreviewField)) {
			return Decoration.none;
		}
		const builder = new RangeSetBuilder<Decoration>();
		const selection = view.state.selection;
		// Read once per pass: every widget in this viewport belongs to this note.
		const sourcePath = view.state.field(editorInfoField, false)?.file?.path ?? '';

		syntaxTree(view.state).iterate({
			from: view.viewport.from,
			to: view.viewport.to,
			enter: (node) => {
				if (node.name !== 'FencedCode') {
					return;
				}
				const firstLine = view.state.doc.lineAt(node.from);
				const lastLine = view.state.doc.lineAt(
					node.to > node.from ? node.to - 1 : node.from,
				);
				for (const range of selection.ranges) {
					if (range.from <= lastLine.to && range.to >= firstLine.from) {
						return;
					}
				}

				const infoNode = node.node.getChild('CodeInfo');
				const info = infoNode
					? view.state.doc.sliceString(infoNode.from, infoNode.to).trim()
					: '';
				const language = fenceLanguage(info);
				if (!language) {
					return;
				}

				const source = readFenceSource(
					view,
					firstLine.number,
					lastLine.number,
				);
				if (language === 'svg' && !looksLikeSvg(source)) {
					// Keep notes that show svg source as an example readable as
					// code, but tell the writer why no diagram appeared.
					const widget = new SourceFallbackWidget(
						source,
						t('svg.renderAsCodeHint'),
					);
					builder.add(
						firstLine.from,
						lastLine.to,
						Decoration.replace({ widget, block: true }),
					);
					return;
				}
				const params = parseFenceParams(info);
				const widget = new FenceWidget(language, source, params, {
					app,
					getDefaults,
					track,
					sourcePath,
					approxPos: node.from,
					openEditor,
				});
				builder.add(
					firstLine.from,
					lastLine.to,
					Decoration.replace({ widget, block: true }),
				);
			},
		});

		return builder.finish();
	}

	return ViewPlugin.fromClass(FenceDecorator, {
		decorations: (value) => value.decorations,
	});
}
