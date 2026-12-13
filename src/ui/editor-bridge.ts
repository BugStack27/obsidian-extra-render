import { Notice } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import type { BlockLanguage } from '../renderer/languages';
import {
	captureFenceIdentity,
	countMatchingIdentities,
	findBlockLine,
	findClosingFenceLine,
	matchesFenceIdentity,
	type FenceIdentity,
} from '../live-preview/fence-locate';
import { t } from '../i18n';

const WRITE_DELAY = 400;

/**
 * Persists the modal editor's draft into the fence body of the main editor.
 * Writes are debounced; a block that moved or disappeared stops the bridge so
 * later edits cannot land in an unrelated block.
 */
export class EditorBridge {
	private timer: number | null = null;
	private pending: string | null = null;
	private currentSource: string;
	private approxPos: number;
	private readonly identity: FenceIdentity | null;
	private readonly ambiguous: boolean;
	private stopped = false;

	constructor(
		private readonly view: EditorView,
		private readonly language: BlockLanguage,
		source: string,
		approxPos: number,
	) {
		this.currentSource = normalize(source);
		this.approxPos = approxPos;
		const captured = this.captureIdentity();
		this.identity = captured.identity;
		this.ambiguous = captured.ambiguous;
	}

	schedule(source: string): void {
		if (this.stopped) {
			return;
		}
		this.pending = source;
		if (this.timer !== null) {
			window.clearTimeout(this.timer);
		}
		this.timer = window.setTimeout(() => {
			this.timer = null;
			this.flush();
		}, WRITE_DELAY);
	}

	flush(): void {
		if (this.timer !== null) {
			window.clearTimeout(this.timer);
			this.timer = null;
		}
		const source = this.pending;
		this.pending = null;
		if (source === null || this.stopped) {
			return;
		}
		this.writeBack(normalize(source));
	}

	/** Focuses the main editor with the caret at the start of the block body. */
	restore(): void {
		if (!this.isAlive()) {
			return;
		}
		if (this.stopped) {
			// The block is gone; do not jump to an unrelated equal block.
			this.view.focus();
			return;
		}
		const lineIndex = findBlockLine(
			this.view,
			this.language,
			this.currentSource,
			this.approxPos,
		);
		if (lineIndex !== null) {
			const lineNumber = Math.min(lineIndex + 2, this.view.state.doc.lines);
			this.view.dispatch({
				selection: { anchor: this.view.state.doc.line(lineNumber).from },
			});
			this.approxPos = this.view.state.doc.line(lineIndex + 1).from;
		}
		this.view.focus();
	}

	private writeBack(source: string): void {
		if (!this.isAlive()) {
			return;
		}
		if (this.ambiguous) {
			this.stop(
				'This block is identical to another block; edits were not saved.',
			);
			return;
		}
		const lines = this.view.state.doc.toString().split('\n');
		const lineIndex = findBlockLine(
			this.view,
			this.language,
			this.currentSource,
			this.approxPos,
		);
		if (lineIndex === null) {
			this.stop(t('notice.blockMovedLater'));
			return;
		}

		const anchorPos = Math.min(
			Math.max(this.approxPos, 0),
			this.view.state.doc.length,
		);
		const anchorLine = this.view.state.doc.lineAt(anchorPos).number - 1;
		if (Math.abs(lineIndex - anchorLine) > 1) {
			// A same-content block elsewhere must not swallow this draft.
			this.stop(t('notice.blockMovedLater'));
			return;
		}

		const closing = findClosingFenceLine(lines, lineIndex);
		if (closing === null) {
			this.stop(t('notice.noClosingFence'));
			return;
		}
		if (
			this.identity === null ||
			!matchesFenceIdentity(lines, lineIndex, closing, this.identity)
		) {
			this.stop(t('notice.blockMovedLater'));
			return;
		}

		const existing = lines.slice(lineIndex + 1, closing).join('\n');
		if (existing === source) {
			this.approxPos = this.view.state.doc.line(lineIndex + 1).from;
			return;
		}

		const openLine = this.view.state.doc.line(lineIndex + 1);
		const closingLine = this.view.state.doc.line(closing + 1);
		const from = Math.min(openLine.to + 1, closingLine.from);
		const insert = source.length > 0 ? `${source}\n` : '';
		this.approxPos = openLine.from;
		this.currentSource = source;
		this.view.dispatch({
			changes: { from, to: closingLine.from, insert },
		});
	}

	private stop(message: string): void {
		this.stopped = true;
		this.pending = null;
		new Notice(message);
	}

	private captureIdentity(): {
		identity: FenceIdentity | null;
		ambiguous: boolean;
	} {
		const lines = this.view.state.doc.toString().split('\n');
		const index = findBlockLine(
			this.view,
			this.language,
			this.currentSource,
			this.approxPos,
		);
		if (index === null) {
			return { identity: null, ambiguous: false };
		}
		const closing = findClosingFenceLine(lines, index);
		if (closing === null) {
			return { identity: null, ambiguous: false };
		}
		const identity = captureFenceIdentity(lines, index, closing);
		const count = countMatchingIdentities(
			lines,
			this.language,
			this.currentSource,
			identity,
		);
		return { identity, ambiguous: count > 1 };
	}

	private isAlive(): boolean {
		return this.view.dom.isConnected;
	}
}

function normalize(source: string): string {
	return source.replace(/\n+$/, '');
}
