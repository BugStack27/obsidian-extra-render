import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
	Decoration,
	type DecorationSet,
	type EditorView,
	hoverTooltip,
	tooltips,
	ViewPlugin,
	type Tooltip,
	type ViewUpdate,
} from '@codemirror/view';
import { fenceLanguage } from '../renderer/languages';
import { createTooltipCard, fillColumnCard } from '../ui/data-hover-card';
import { PLACEHOLDER } from '../ui/editor-languages';
import { parseFenceParams } from '../utils/fence-params';
import { findFenceAt } from './fence-locate';

interface PlaceholderHit {
	name: string;
	from: number;
	to: number;
}

/**
 * A placeholder is the whole string (injection semantics), so the token must
 * be wrapped by quotes: `"@revenue"` counts, `"total: @revenue"` does not.
 */
function isWholeString(line: string, match: RegExpMatchArray): boolean {
	const token = match[0] ?? '';
	const start = match.index ?? 0;
	const end = start + token.length;
	const quote = line[start - 1];
	if (quote !== '"' && quote !== "'") {
		return false;
	}
	return line[end] === quote;
}

/** The quoted `@name` token containing `pos`, if the line has one. */
function placeholderAt(view: EditorView, pos: number): PlaceholderHit | null {
	const line = view.state.doc.lineAt(pos);
	if (!line.text.includes('@')) {
		return null;
	}
	for (const match of line.text.matchAll(PLACEHOLDER)) {
		if (!isWholeString(line.text, match)) {
			continue;
		}
		const token = match[0] ?? '';
		const from = line.from + (match.index ?? 0);
		const to = from + token.length;
		if (pos >= from && pos <= to) {
			return { name: token.slice(1), from, to };
		}
	}
	return null;
}

/**
 * One tooltip implementation for both entry points: the note editor (fence
 * located around the token) and the split editor (whose whole document is the
 * option body). The card paints a loading state and fills asynchronously; the
 * resolver cache makes repeat hovers effectively instant.
 */
function placeholderTooltip(
	hit: PlaceholderHit,
	spec: string,
	sourcePath: string,
): Tooltip {
	return {
		pos: hit.from,
		end: hit.to,
		above: true,
		create(): { dom: HTMLElement } {
			const { host, card } = createTooltipCard();
			void fillColumnCard(card, hit.name, spec, sourcePath);
			return { dom: host };
		},
	};
}

/**
 * Obsidian's CodeMirror fork positions tooltips absolutely inside the editor,
 * where a card near the right edge slides under the neighbouring pane — and
 * inside the split editor under the preview pane. `fixed` puts it above the
 * whole workspace; the fork's own fallback takes over if a transform ancestor
 * makes fixed unreliable.
 */
function fixedTooltips(): Extension {
	return tooltips({ position: 'fixed' });
}

/** Hover over `@name` inside an echarts fence in the note editor. */
const fenceHover = hoverTooltip(
	(view, pos): Tooltip | null => {
		const hit = placeholderAt(view, pos);
		if (hit === null) {
			return null;
		}
		const location = findFenceAt(view, pos);
		if (!location || location.language !== 'echarts') {
			return null;
		}
		// In live preview an unfocused block is replaced by the rendered chart,
		// yet the pointer still maps to the hidden source underneath. Only offer
		// the hover while the source is actually on screen.
		const livePreview = view.state.field(editorLivePreviewField, false);
		if (livePreview === true) {
			const firstLine = view.state.doc.line(location.firstLineNumber);
			const lastLine = view.state.doc.line(location.lastLineNumber);
			const editing = view.state.selection.ranges.some(
				(range) => range.from <= lastLine.to && range.to >= firstLine.from,
			);
			if (!editing) {
				return null;
			}
		}
		const sourcePath =
			view.state.field(editorInfoField, false)?.file?.path ?? '';
		return placeholderTooltip(
			hit,
			parseFenceParams(location.info).data,
			sourcePath,
		);
	},
	{ hoverTime: 250 },
);

/**
 * Marks `@column` tokens inside echarts fences so a placeholder reads as a
 * variable the moment the block is edited; svg blocks never take placeholders.
 */
function fencePlaceholderMarks(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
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
			const infoNode = node.node.getChild('CodeInfo');
			const info = infoNode
				? view.state.doc.sliceString(infoNode.from, infoNode.to).trim()
				: '';
			if (fenceLanguage(info) !== 'echarts') {
				return;
			}

			const fenceLength =
				/^\s*(`{3,})/.exec(firstLine.text)?.[1]?.length ?? 3;
			const closingRe = new RegExp('^\\s*`{' + fenceLength + ',}\\s*$');
			const bodyFrom = firstLine.to + 1;
			const bodyTo = closingRe.test(lastLine.text)
				? lastLine.from
				: lastLine.to;

			for (
				let number = firstLine.number + 1;
				number <= lastLine.number;
				number++
			) {
				const line = view.state.doc.line(number);
				for (const match of line.text.matchAll(PLACEHOLDER)) {
					if (!isWholeString(line.text, match)) {
						continue;
					}
					const start = line.from + (match.index ?? 0);
					const end = start + (match[0]?.length ?? 0);
					if (start >= bodyFrom && end <= bodyTo) {
						builder.add(
							start,
							end,
							Decoration.mark({ class: 'cm-mf-var' }),
						);
					}
				}
			}
		},
	});
	return builder.finish();
}

const placeholderMarker = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;

		constructor(view: EditorView) {
			this.decorations = fencePlaceholderMarks(view);
		}

		update(update: ViewUpdate): void {
			if (update.docChanged || update.viewportChanged) {
				this.decorations = fencePlaceholderMarks(update.view);
			}
		}
	},
	{ decorations: (marker) => marker.decorations },
);

/**
 * Note-editor extension: variable marking plus the `@name` hover, scoped to
 * echarts fences. Works in live preview and in source mode.
 */
export function createDataHoverExtension(): Extension {
	return [placeholderMarker, fenceHover, fixedTooltips()];
}

export interface PlaceholderHoverOptions {
	/** The `data=` spec as currently set on the fence line. */
	getSpec: () => string;
	/** Note path the block belongs to, for resolving relative sources. */
	getSourcePath: () => string;
}

/**
 * Hover for the split editor's code pane, where the whole document is the
 * option body and every `@name` token is a placeholder.
 */
export function createPlaceholderHover(
	options: PlaceholderHoverOptions,
): Extension {
	return [
		hoverTooltip(
			(view, pos): Tooltip | null => {
				const hit = placeholderAt(view, pos);
				if (hit === null) {
					return null;
				}
				return placeholderTooltip(
					hit,
					options.getSpec(),
					options.getSourcePath(),
				);
			},
			{ hoverTime: 250 },
		),
		fixedTooltips(),
	];
}
