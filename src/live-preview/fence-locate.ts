import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import type { EditorView } from '@codemirror/view';
import { fenceLanguage, type BlockLanguage } from '../renderer/languages.ts';

/** A fenced block located in the editor's syntax tree. */
export interface FenceLocation {
	language: BlockLanguage;
	source: string;
	/** Full info string after the backticks, e.g. `echarts width=600`. */
	info: string;
	/** Doc offset of the opening fence line, used to disambiguate equal blocks. */
	approxPos: number;
	firstLineNumber: number;
	lastLineNumber: number;
}

/**
 * Textual context that identifies one block even when another block shares the
 * same body, e.g. after the target block was deleted externally.
 */
export interface FenceIdentity {
	fenceLine: string;
	before: string | null;
	closingLine: string;
	after: string | null;
}

export function captureFenceIdentity(
	lines: readonly string[],
	openIndex: number,
	closingIndex: number,
): FenceIdentity {
	return {
		fenceLine: stripCr(lines[openIndex] ?? ''),
		before: openIndex > 0 ? stripCr(lines[openIndex - 1] ?? '') : null,
		closingLine: stripCr(lines[closingIndex] ?? ''),
		after:
			closingIndex + 1 < lines.length
				? stripCr(lines[closingIndex + 1] ?? '')
				: null,
	};
}

export function matchesFenceIdentity(
	lines: readonly string[],
	openIndex: number,
	closingIndex: number,
	identity: FenceIdentity,
): boolean {
	const current = captureFenceIdentity(lines, openIndex, closingIndex);
	return (
		current.fenceLine === identity.fenceLine &&
		current.before === identity.before &&
		current.closingLine === identity.closingLine &&
		current.after === identity.after
	);
}

/**
 * Counts blocks whose body and surrounding context all match, i.e. blocks that
 * cannot be told apart when persisting an edit.
 */
export function countMatchingIdentities(
	lines: readonly string[],
	language: BlockLanguage,
	source: string,
	identity: FenceIdentity,
): number {
	let count = 0;
	for (const index of findFenceLines(lines, language, source)) {
		const closing = findClosingFenceLine(lines, index);
		if (
			closing !== null &&
			matchesFenceIdentity(lines, index, closing, identity)
		) {
			count++;
		}
	}
	return count;
}

function stripCr(text: string): string {
	return text.replace(/\r/g, '');
}

/**
 * Returns the code between the opening and closing fence lines. The tree
 * node spans the closing fence too, so its line is dropped when present.
 */
export function readFenceSource(
	view: EditorView,
	firstLineNumber: number,
	lastLineNumber: number,
): string {
	const openLine = view.state.doc.line(firstLineNumber);
	const closeLine = view.state.doc.line(lastLineNumber);
	const fenceLength = /^\s*(`{3,})/.exec(openLine.text)?.[1]?.length ?? 3;
	const closingRe = new RegExp('^\\s*`{' + fenceLength + ',}\\s*\\r?$');
	const endLineNumber =
		lastLineNumber > firstLineNumber && closingRe.test(closeLine.text)
			? lastLineNumber - 1
			: lastLineNumber;
	const parts: string[] = [];
	for (let n = firstLineNumber + 1; n <= endLineNumber; n++) {
		parts.push(view.state.doc.line(n).text);
	}
	return parts.join('\n');
}

/**
 * Locates the fenced block at `pos` (cursor or click) when it is one of the
 * languages this plugin renders. The cursor may be on the fence lines too.
 */
export function findFenceAt(
	view: EditorView,
	pos: number,
): FenceLocation | null {
	const tree = syntaxTree(view.state);
	let node: SyntaxNode | null = tree.resolveInner(pos, 0);
	while (node && node.name !== 'FencedCode') {
		node = node.parent;
	}
	if (!node) {
		return null;
	}

	const firstLine = view.state.doc.lineAt(node.from);
	const lastLine = view.state.doc.lineAt(
		node.to > node.from ? node.to - 1 : node.from,
	);
	const infoNode = node.getChild('CodeInfo');
	const info = infoNode
		? view.state.doc.sliceString(infoNode.from, infoNode.to).trim()
		: '';
	const language = fenceLanguage(info);
	if (!language) {
		return null;
	}

	return {
		language,
		source: readFenceSource(view, firstLine.number, lastLine.number),
		info,
		approxPos: firstLine.from,
		firstLineNumber: firstLine.number,
		lastLineNumber: lastLine.number,
	};
}

/**
 * Returns the closing fence line index for the fence opening at `openIndex`,
 * or null when the block never closes.
 */
export function findClosingFenceLine(
	lines: readonly string[],
	openIndex: number,
): number | null {
	const fence = /^\s*(`{3,})/.exec(lines[openIndex] ?? '')?.[1];
	if (!fence) {
		return null;
	}
	for (let i = openIndex + 1; i < lines.length; i++) {
		const closing = /^\s*(`{3,})\s*\r?$/.exec(lines[i] ?? '');
		if (closing && (closing[1] ?? '').length >= fence.length) {
			return i;
		}
	}
	return null;
}

/**
 * Returns the whole fenced block at `openIndex` — opening fence line through
 * closing fence line — so a cut keeps the fence language and params. Returns
 * null when the fence never closes.
 */
export function readFenceBlock(
	lines: readonly string[],
	openIndex: number,
): string | null {
	const closing = findClosingFenceLine(lines, openIndex);
	if (closing === null) {
		return null;
	}
	return lines
		.slice(openIndex, closing + 1)
		.map(stripCr)
		.join('\n');
}

/**
 * Returns every opening fence line of `language` whose body equals `source`.
 */
export function findFenceLines(
	lines: readonly string[],
	language: BlockLanguage,
	source: string,
): number[] {
	const target = stripCr(source).trim();
	const result: number[] = [];

	for (let index = 0; index < lines.length; index++) {
		const open = /^\s*(`{3,})\s*(.*?)\r?$/.exec(lines[index] ?? '');
		if (!open) {
			continue;
		}
		const info = (open[2] ?? '').trim();
		if (fenceLanguage(info) !== language) {
			continue;
		}
		const closing = findClosingFenceLine(lines, index);
		const end = closing ?? lines.length;
		const content = stripCr(lines.slice(index + 1, end).join('\n')).trim();
		if (content === target) {
			result.push(index);
		}
	}

	return result;
}

/**
 * Finds the opening fence line of the block of `language` whose body equals
 * `source`, preferring the one closest to `approxLine` (0-based).
 */
export function findFenceLineIndex(
	lines: readonly string[],
	language: BlockLanguage,
	source: string,
	approxLine: number,
): number | null {
	let best: { lineIndex: number; distance: number } | null = null;
	for (const index of findFenceLines(lines, language, source)) {
		const distance = Math.abs(index - approxLine);
		if (!best || distance < best.distance) {
			best = { lineIndex: index, distance };
		}
	}
	return best?.lineIndex ?? null;
}

/** Editor-view wrapper of `findFenceLineIndex` for live preview and commands. */
export function findBlockLine(
	view: EditorView,
	language: BlockLanguage,
	source: string,
	approxPos: number,
): number | null {
	const pos = Math.min(Math.max(approxPos, 0), view.state.doc.length);
	const approxLine = view.state.doc.lineAt(pos).number - 1;
	const lines = view.state.doc.toString().split('\n');
	return findFenceLineIndex(lines, language, source, approxLine);
}
