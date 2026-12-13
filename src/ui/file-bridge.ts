import { App, Notice, TFile } from 'obsidian';
import {
	captureFenceIdentity,
	countMatchingIdentities,
	findClosingFenceLine,
	findFenceLineIndex,
	matchesFenceIdentity,
	type FenceIdentity,
} from '../live-preview/fence-locate';
import type { BlockLanguage } from '../renderer/languages';
import { t } from '../i18n';

const WRITE_DELAY = 400;

/**
 * Persists drafts from the split editor when the note is shown in reading view,
 * where no CodeMirror view is available. Writes are serialized so overlapping
 * edits always locate the block from the latest saved source.
 */
export class FileEditorBridge {
	private timer: number | null = null;
	private pending: string | null = null;
	private chain: Promise<void> = Promise.resolve();
	private currentSource: string;
	private approxLine: number;
	private readonly identity: FenceIdentity | null;
	private readonly ambiguous: boolean;
	private stopped = false;

	constructor(
		private readonly app: App,
		private readonly file: TFile,
		private readonly language: BlockLanguage,
		source: string,
		/** 0-based line of the opening fence. */
		lineStart: number,
		/** Note text as currently rendered, used to fingerprint the block. */
		documentText: string,
	) {
		this.currentSource = normalize(source);
		this.approxLine = lineStart;
		const lines = documentText.split(/\r?\n/);
		const index = findFenceLineIndex(
			lines,
			language,
			this.currentSource,
			lineStart,
		);
		const closing =
			index === null ? null : findClosingFenceLine(lines, index);
		if (index !== null && closing !== null) {
			this.approxLine = index;
			this.identity = captureFenceIdentity(lines, index, closing);
			this.ambiguous =
				countMatchingIdentities(
					lines,
					language,
					this.currentSource,
					this.identity,
				) > 1;
		} else {
			this.identity = null;
			this.ambiguous = false;
		}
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
		const draft = normalize(source);
		this.chain = this.chain
			.then(() => this.writeBack(draft))
			.catch(() => this.stop(t('notice.couldNotSaveBlock')));
	}

	private async writeBack(source: string): Promise<void> {
		if (this.stopped) {
			return;
		}
		if (this.ambiguous) {
			this.stop(
				'This block is identical to another block; edits were not saved.',
			);
			return;
		}
		await this.app.vault.process(this.file, (content) => {
			if (this.stopped) {
				return content;
			}
			const eol = content.includes('\r\n') ? '\r\n' : '\n';
			const lines = content.split(/\r?\n/);
			const index = findFenceLineIndex(
				lines,
				this.language,
				this.currentSource,
				this.approxLine,
			);
			if (index === null) {
				this.stop(t('notice.blockMovedLater'));
				return content;
			}
			if (Math.abs(index - this.approxLine) > 1) {
				// A same-content block elsewhere must not swallow this draft.
				this.stop(t('notice.blockMovedLater'));
				return content;
			}
			const closing = findClosingFenceLine(lines, index);
			if (closing === null) {
				this.stop(t('notice.noClosingFence'));
				return content;
			}
			if (
				this.identity === null ||
				!matchesFenceIdentity(lines, index, closing, this.identity)
			) {
				this.stop(t('notice.blockMovedLater'));
				return content;
			}
			this.approxLine = index;
			const draft = source.replace(/\r/g, '');
			const existing = lines.slice(index + 1, closing).join('\n');
			if (existing === draft) {
				return content;
			}
			this.currentSource = draft;
			const body = draft.length > 0 ? draft.split('\n') : [];
			return [
				...lines.slice(0, index + 1),
				...body,
				...lines.slice(closing),
			].join(eol);
		});
	}

	private stop(message: string): void {
		if (this.stopped) {
			return;
		}
		this.stopped = true;
		this.pending = null;
		new Notice(message);
	}
}

function normalize(source: string): string {
	return source.replace(/\n+$/, '');
}
