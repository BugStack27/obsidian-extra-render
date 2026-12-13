import {
	StreamLanguage,
	syntaxTree,
	type StreamParser,
} from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import type { Tree } from '@lezer/common';
import {
	Decoration,
	EditorView,
	ViewPlugin,
	type DecorationSet,
	type ViewUpdate,
} from '@codemirror/view';
import type { Range } from '@codemirror/state';
import { xml } from '@codemirror/legacy-modes/mode/xml';
import type { BlockLanguage } from '../renderer/languages';

interface Json5State {
	inBlockComment: boolean;
}

/** JSON5-compatible tokenizer: comments, unquoted keys, single quotes. */
const json5: StreamParser<Json5State> = {
	startState: () => ({ inBlockComment: false }),
	copyState: (state) => ({ ...state }),
	token(stream, state) {
		if (state.inBlockComment) {
			if (stream.skipTo('*/')) {
				stream.match('*/');
				state.inBlockComment = false;
			} else {
				stream.skipToEnd();
			}
			return 'comment';
		}
		if (stream.eatSpace()) {
			return null;
		}
		if (stream.match('//')) {
			stream.skipToEnd();
			return 'comment';
		}
		if (stream.match('/*')) {
			state.inBlockComment = true;
			if (stream.skipTo('*/')) {
				stream.match('*/');
				state.inBlockComment = false;
			} else {
				stream.skipToEnd();
			}
			return 'comment';
		}
		if (
			stream.match(/^"(?:[^"\\\n]|\\.)*"/) ||
			stream.match(/^'(?:[^'\\\n]|\\.)*'/)
		) {
			return 'string';
		}
		if (
			stream.match(
				/^-?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/,
			)
		) {
			return 'number';
		}
		if (stream.match(/^(?:true|false|null)\b/)) {
			return 'atom';
		}
		if (stream.match(/^[A-Za-z_$][\w$]*/)) {
			// A bare word followed by a colon is an object key.
			const isKey = stream.match(/^\s*:/, false) !== false;
			return isKey ? 'propertyName' : 'variableName';
		}
		if (stream.match(/^[{}[\]()]/)) {
			return 'bracket';
		}
		if (stream.match(/^\?\./)) {
			return 'operator';
		}
		if (stream.match(/^[+\-*/%<>=!&|^~?:]/)) {
			return 'operator';
		}
		if (stream.match(/^[,;.]/)) {
			return 'punctuation';
		}
		stream.next();
		return null;
	},
};

/**
 * Token name -> class. Both the canonical names our JSON5 parser returns and
 * the legacy names the xmlish mode returns are covered.
 */
const TOKEN_CLASSES: Record<string, string> = {
	comment: 'mf-hl-comment',
	meta: 'mf-hl-comment',
	string: 'mf-hl-string',
	'string-2': 'mf-hl-string',
	'special string': 'mf-hl-string',
	number: 'mf-hl-number',
	atom: 'mf-hl-atom',
	bool: 'mf-hl-atom',
	null: 'mf-hl-atom',
	literal: 'mf-hl-atom',
	propertyName: 'mf-hl-key',
	property: 'mf-hl-key',
	attributeName: 'mf-hl-key',
	attribute: 'mf-hl-key',
	def: 'mf-hl-key',
	variableName: 'mf-hl-key',
	variable: 'mf-hl-key',
	typeName: 'mf-hl-key',
	type: 'mf-hl-key',
	keyword: 'mf-hl-keyword',
	tagName: 'mf-hl-tag',
	tag: 'mf-hl-tag',
	operator: 'mf-hl-operator',
	punctuation: 'mf-hl-punctuation',
	bracket: 'mf-hl-punctuation',
	invalid: 'mf-hl-invalid',
	error: 'mf-hl-invalid',
};

function tokenDecorations(view: EditorView): DecorationSet {
	const tree = syntaxTree(view.state);
	const ranges: Range<Decoration>[] = [];
	for (const { from, to } of view.visibleRanges) {
		tree.iterate({
			from,
			to,
			enter: (ref) => {
				const cls = TOKEN_CLASSES[ref.name];
				if (cls) {
					ranges.push(Decoration.mark({ class: cls }).range(ref.from, ref.to));
				}
			},
		});
	}
	return Decoration.set(ranges, true);
}

/**
 * Obsidian's bundled CodeMirror strips lezer style tags from stream tokens, so
 * `syntaxHighlighting(HighlightStyle)` produces nothing. Decorate the tree
 * directly instead.
 */
const tokenHighlighter = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		private tree: Tree;

		constructor(view: EditorView) {
			this.tree = syntaxTree(view.state);
			this.decorations = tokenDecorations(view);
		}

		update(update: ViewUpdate): void {
			const tree = syntaxTree(update.state);
			if (tree != this.tree || update.docChanged || update.viewportChanged) {
				this.tree = tree;
				this.decorations = tokenDecorations(update.view);
			}
		}
	},
	{ decorations: (plugin) => plugin.decorations },
);

/**
 * Matches `@column`, including Chinese column names. The lookbehind keeps
 * `a@b.com` and the escaped `@@name` from being marked: only a placeholder
 * that starts a token counts. Also used by the editor hover.
 */
export const PLACEHOLDER = /(?<![\p{L}\p{N}_@])@[\p{L}\p{N}_.-]+/gu;

/**
 * Marks `@column` placeholders so they read as variables rather than as plain
 * string content. Without this, a placeholder is just another quoted string in
 * the same colour as its neighbours, and the mapping is invisible until the
 * chart renders.
 */
function placeholderDecorations(view: EditorView): DecorationSet {
	const ranges: Range<Decoration>[] = [];
	for (const { from, to } of view.visibleRanges) {
		const text = view.state.doc.sliceString(from, to);
		for (const match of text.matchAll(PLACEHOLDER)) {
			const start = from + (match.index ?? 0);
			ranges.push(
				Decoration.mark({ class: 'cm-mf-var' }).range(
					start,
					start + match[0].length,
				),
			);
		}
	}
	return Decoration.set(ranges, true);
}

const placeholderHighlighter = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;

		constructor(view: EditorView) {
			this.decorations = placeholderDecorations(view);
		}

		update(update: ViewUpdate): void {
			if (update.docChanged || update.viewportChanged) {
				this.decorations = placeholderDecorations(update.view);
			}
		}
	},
	{ decorations: (plugin) => plugin.decorations },
);

/**
 * Editor extensions for one fence language: tokenizer + token classes.
 * `placeholders` adds the `@column` marking, which only makes sense for a
 * block that actually reads a data source.
 */
export function editorExtensionsFor(
	language: BlockLanguage,
	placeholders = false,
): Extension {
	// csv and qr bodies are plain text; highlighting them as JSON5 would
	// paint most of the content as a broken object.
	const extensions: Extension[] = [];
	if (language === 'svg') {
		extensions.push(StreamLanguage.define(xml), tokenHighlighter);
	} else if (language === 'echarts') {
		extensions.push(StreamLanguage.define(json5), tokenHighlighter);
	}
	if (placeholders && language === 'echarts') {
		extensions.push(placeholderHighlighter);
	}
	return extensions;
}
