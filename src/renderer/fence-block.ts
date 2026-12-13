import {
	MIN_HEIGHT,
	MIN_WIDTH,
	type FenceParams,
} from '../utils/fence-params';
import type { DataAccess, DataReport } from '../data/types';
import { t } from '../i18n';

/** Display defaults shared by every fence block type. */
export interface RenderDefaults {
	/** 0 renders at full width. */
	defaultWidth: number;
	defaultHeight: number;
	/** Lift too-dark text ink in svg blocks when the dark theme is active. */
	adaptSvgColors: boolean;
}

/**
 * Reads a `data=` source. The host binds the note path, so a block only has to
 * pass the spec it was given.
 */

export interface FenceBlockCallbacks {
	onResizeEnd: (
		size: { width: number; height: number },
		lockAspect: boolean,
	) => void;
	/** Fired when the inline caption editor is committed. */
	onCaptionCommit: (caption: string) => void;
}

export interface FenceBlockOptions {
	source: string;
	params: FenceParams;
	defaultWidth: number;
	defaultHeight: number;
	/** Content derives its height from its width instead of a fixed height. */
	autoHeight: boolean;
	/** Dragging changes only the width; reported sizes keep this flag. */
	lockAspect: boolean;
	/** Present when the block may resolve a `data=` source. */
	data?: DataAccess;
	callbacks: FenceBlockCallbacks;
}

/** Optional details that turn a bare failure message into a locatable one. */
export interface RenderFailureDetails {
	/** 1-based line inside the fence body; that source line is highlighted. */
	line?: number;
	/** 1-based column, shown after the line when known. */
	column?: number;
	/** Raw parser output, shown muted above the source. */
	detail?: string;
	/** Tokens (e.g. `@revenuee`) marked with a red background in the source. */
	tokens?: string[];
}

interface DragState {
	pointerId: number;
	startX: number;
	startY: number;
	startW: number;
	startH: number;
	/** Width-to-height ratio at drag start, used while the ratio is locked. */
	aspect: number;
}

/**
 * Shared shell for rendered fence blocks: owns the figure/frame structure,
 * initial size, alignment, resize handle, pointer drag, error display and the
 * theme/dispose lifecycle. Subclasses provide the content via `mount`/`unmount`.
 *
 * The DOM is `containerEl > figure > block`: the figure is the flex container
 * that positions the frame, the block is the only sized element.
 */
export abstract class FenceBlock {
	protected readonly containerEl: HTMLElement;
	/** Aligned wrapper: `data-align` lives here. */
	protected readonly figureEl: HTMLElement;
	/** The sized frame that holds the content and the resize handle. */
	protected readonly blockEl: HTMLElement;
	protected readonly contentEl: HTMLElement;
	protected readonly source: string;
	protected params: FenceParams;
	protected readonly options: FenceBlockOptions;
	private readonly captionEl: HTMLElement;
	private readonly handleEl: HTMLElement;
	private captionInput: HTMLInputElement | null = null;
	private errorEl: HTMLElement | null = null;
	private drag: DragState | null = null;
	private disposed = false;

	constructor(containerEl: HTMLElement, options: FenceBlockOptions) {
		this.containerEl = containerEl;
		this.options = options;
		this.source = options.source;
		this.params = options.params;

		this.containerEl.addClass('mf-render-host');
		this.figureEl = this.containerEl.createDiv({ cls: 'mf-render-figure' });
		this.blockEl = this.figureEl.createDiv({ cls: 'mf-render-block' });
		this.applySize();
		this.contentEl = this.blockEl.createDiv({ cls: 'mf-render-content' });
		this.handleEl = this.blockEl.createDiv({
			cls: 'mf-render-handle',
			attr: { 'aria-label': t('dragResize') },
		});
		this.handleEl.addEventListener('pointerdown', this.onPointerDown);
		this.captionEl = this.figureEl.createDiv({ cls: 'mf-render-caption' });
		// Keep the click away from the editor: in live preview moving the caret
		// into the block would swap the rendered widget back to source.
		for (const type of ['pointerdown', 'mousedown', 'click'] as const) {
			this.captionEl.addEventListener(type, (ev) => ev.stopPropagation());
		}
		this.captionEl.addEventListener('click', () => this.editCaption());
		this.applyAlignment();
		this.renderCaption();
	}

	/** The sized frame, used by the host to mount the actions button. */
	get frameEl(): HTMLElement {
		return this.blockEl;
	}

	/** Re-renders the content; used when the light/ dark theme changes. */
	refreshTheme(): void {
		if (this.disposed) {
			return;
		}
		this.unmount();
		this.safeMount();
	}

	/** Params as currently displayed, including not-yet-written changes. */
	get currentParams(): FenceParams {
		return this.params;
	}

	/** The fence body, embedded into exported images as metadata. */
	get sourceCode(): string {
		return this.source;
	}

	/** True once the block was torn down; async work must not touch it. */
	protected get isDisposed(): boolean {
		return this.disposed;
	}

	/**
	 * Replaces the content with a neutral placeholder while async work (such
	 * as reading an external data source) is in flight.
	 */
	protected showPending(label: string): void {
		this.errorEl?.remove();
		this.errorEl = null;
		this.contentEl.hidden = false;
		this.contentEl.empty();
		this.contentEl.createDiv({ cls: 'mf-render-pending', text: label });
	}

	/** Diagnostics for the 「数据映射」 dialog, when the block has any. */
	dataReport(): DataReport | null {
		return null;
	}

	/** True when the block reads the given vault path; used for live reload. */
	dependsOn(_path: string): boolean {
		return false;
	}

	/**
	 * Re-reads the data source in place. Blocks without one, or without a live
	 * canvas to update, fall back to a full rebuild.
	 */
	refreshData(): void {
		this.unmount();
		this.safeMount();
	}

	/**
	 * Applies size and alignment without rebuilding the content, so a menu
	 * action is visible before (or without) the fence-line write landing.
	 */
	applyParams(params: FenceParams): void {
		const previous = this.params;
		this.params = params;
		this.applySize();
		this.applyAlignment();
		if (!this.captionInput) {
			this.renderCaption();
		}
		// Params that change how the content is built cannot be applied to the
		// live DOM, and a reading-view write does not always re-run the
		// post-processor, so such a change rebuilds the content right here.
		if (this.needsRemount(previous, params)) {
			this.unmount();
			this.safeMount();
			return;
		}
		this.onContentResized();
	}

	/** Overridden when a param changes how the content itself is built. */
	protected needsRemount(_prev: FenceParams, _next: FenceParams): boolean {
		return false;
	}

	/**
	 * Derived from the current params, not the constructor snapshot: resetting
	 * the size removes `height=`, and the block must become self-sizing again.
	 */
	protected autoHeightNow(): boolean {
		return this.options.autoHeight;
	}

	/** Whether dragging keeps the current ratio; also derived from params. */
	protected lockAspectNow(): boolean {
		return this.options.lockAspect;
	}

	/**
	 * Turns the caption under the figure into a text field. Mirrors how image
	 * plugins handle captions: the text lives with the block and is edited in
	 * place, so there is no dialog to open.
	 */
	editCaption(): void {
		if (this.captionInput || this.disposed) {
			return;
		}
		const input = this.figureEl.createEl('input', {
			cls: 'mf-render-caption-input',
			attr: { type: 'text', placeholder: t('caption.placeholder') },
		});
		input.value = this.params.caption;
		this.captionInput = input;
		this.captionEl.hidden = true;

		let finished = false;
		const finish = (commit: boolean): void => {
			if (finished) {
				return;
			}
			finished = true;
			const value = input.value.trim();
			input.remove();
			this.captionInput = null;
			this.renderCaption();
			if (commit && value !== this.params.caption) {
				this.options.callbacks.onCaptionCommit(value);
			}
		};

		input.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter') {
				ev.preventDefault();
				finish(true);
			} else if (ev.key === 'Escape') {
				ev.preventDefault();
				finish(false);
			}
		});
		input.addEventListener('blur', () => finish(true));
		// The editor must not steal the click from the chart or move the caret.
		for (const type of ['pointerdown', 'mousedown', 'click'] as const) {
			input.addEventListener(type, (ev) => ev.stopPropagation());
		}
		input.focus();
		input.select();
	}

	private renderCaption(): void {
		const caption = this.params.caption.trim();
		this.captionEl.setText(caption);
		this.captionEl.hidden = caption === '';
	}

	/** The PNG raster of the block, rendered for the given background. */
	abstract exportPng(options: {
		background: 'white' | 'transparent' | 'theme';
		pixelRatio: number;
	}): Promise<Blob | null>;

	/** Vector source of the block, when it has one. */
	exportSvgSource(): string | null {
		return null;
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.handleEl.removeEventListener('pointerdown', this.onPointerDown);
		this.stopDragListeners();
		this.unmount();
		this.containerEl.empty();
	}

	protected abstract mount(): void;

	protected abstract unmount(): void;

	/**
	 * Runs mount() and turns an unexpected throw into the error panel. Without
	 * this the exception would escape into the host renderer and leave the
	 * block blank or as bare source with no explanation.
	 */
	protected safeMount(): void {
		try {
			this.mount();
		} catch (err) {
			try {
				this.unmount();
			} catch {
				// Cleanup is best-effort; the panel below carries the diagnosis.
			}
			const detail =
				err instanceof Error ? err.message || err.name : String(err);
			this.fail(
				t('error.renderFailed', { detail: detail || 'unknown error' }),
			);
		}
	}

	/** Called while dragging after the size changed, e.g. to resize a canvas. */
	protected onContentResized(): void {
		// No-op by default.
	}

	/** Current frame width and height in CSS pixels. */
	protected frameSize(): { width: number; height: number } {
		return {
			width: this.blockEl.clientWidth,
			height: this.blockEl.clientHeight,
		};
	}

	protected clearFailure(): void {
		this.errorEl?.remove();
		this.errorEl = null;
		this.contentEl.hidden = false;
	}

	protected fail(message: string, details?: RenderFailureDetails): void {
		this.contentEl.hidden = true;
		this.errorEl?.remove();
		const errorEl = this.blockEl.createDiv({ cls: 'mf-render-error' });
		this.errorEl = errorEl;
		errorEl.createDiv({ cls: 'mf-render-error-message', text: message });
		const line = details?.line;
		if (line !== undefined) {
			errorEl.createDiv({
				cls: 'mf-render-error-position',
				text:
					details?.column !== undefined
						? t('error.atPosition', { line, column: details.column })
						: t('error.atLine', { line }),
			});
		}
		const detail = details?.detail?.trim();
		if (detail) {
			errorEl.createDiv({ cls: 'mf-render-error-detail', text: detail });
		}
		this.renderFailureSource(errorEl, line, details?.tokens);
	}

	/**
	 * The fence body inside the error panel. With a known line the source gets
	 * line-numbered and the failing line is highlighted and scrolled to; bad
	 * tokens get a red background of their own; without either it stays a
	 * single pre, exactly as before.
	 */
	private renderFailureSource(
		errorEl: HTMLElement,
		line?: number,
		tokens?: string[],
	): void {
		const pattern = tokenPattern(tokens);
		const sourceEl = errorEl.createEl('pre', { cls: 'mf-render-source' });
		if (line === undefined && !pattern) {
			sourceEl.setText(this.source);
			return;
		}
		const lines = this.source.split('\n');
		const errorLine =
			line === undefined
				? null
				: Math.min(Math.max(line, 1), lines.length);
		let lineRow: HTMLElement | null = null;
		let tokenRow: HTMLElement | null = null;
		lines.forEach((text, index) => {
			const row = sourceEl.createDiv({ cls: 'mf-render-line' });
			row.createSpan({
				cls: 'mf-render-line-number',
				text: String(index + 1),
			});
			const textEl = row.createSpan({ cls: 'mf-render-line-text' });
			let marked = false;
			if (pattern) {
				marked = appendTokenMarks(textEl, text, pattern);
			} else {
				textEl.setText(text);
			}
			if (errorLine === index + 1) {
				lineRow = row;
				row.addClass('is-error-line');
			}
			if (marked) {
				tokenRow ??= row;
				row.addClass('is-error-line');
			}
		});
		window.requestAnimationFrame(() => {
			const target = lineRow ?? tokenRow;
			if (!sourceEl.isConnected || !target) {
				return;
			}
			sourceEl.scrollTop = Math.max(
				0,
				target.offsetTop - sourceEl.clientHeight / 3,
			);
		});
	}

	/**
	 * Reads `this.params`, not the params the block was constructed with: a
	 * menu action replaces the params object, and using the frozen copy would
	 * snap the block back to the size it had when the note was opened.
	 */
	private applySize(): void {
		const { defaultWidth, defaultHeight } = this.options;
		const autoHeight = this.autoHeightNow();
		this.blockEl.toggleClass('mf-render-fixed-height', !autoHeight);
		const width =
			this.params.width ?? (defaultWidth > 0 ? defaultWidth : null);
		this.blockEl.style.width = width === null ? '100%' : `${width}px`;
		if (this.params.height !== undefined) {
			this.blockEl.style.height = `${this.params.height}px`;
		} else if (autoHeight) {
			this.blockEl.style.removeProperty('height');
		} else {
			this.blockEl.style.height = `${defaultHeight}px`;
		}
	}

	private applyAlignment(): void {
		this.figureEl.dataset.align = this.params.align;
	}

	private applyDragSize(width: number, height: number | null): void {
		this.blockEl.style.width = `${width}px`;
		if (height !== null) {
			this.blockEl.style.height = `${height}px`;
		}
	}

	private onPointerDown = (ev: PointerEvent): void => {
		ev.preventDefault();
		ev.stopPropagation();
		this.handleEl.setPointerCapture(ev.pointerId);
		const startW = this.blockEl.clientWidth;
		const startH = this.blockEl.clientHeight;
		this.drag = {
			pointerId: ev.pointerId,
			startX: ev.clientX,
			startY: ev.clientY,
			startW,
			startH,
			aspect: startH > 0 ? startW / startH : 1,
		};
		this.handleEl.addEventListener('pointermove', this.onPointerMove);
		this.handleEl.addEventListener('pointerup', this.onPointerUp);
		this.handleEl.addEventListener('pointercancel', this.onPointerUp);
	};

	private onPointerMove = (ev: PointerEvent): void => {
		if (!this.drag || ev.pointerId !== this.drag.pointerId) {
			return;
		}
		// A block that already starts below the global minimum (a QR code's
		// 200px default) keeps its own width as the floor, so the first drag
		// cannot jump it up to 240px.
		const minWidth = Math.min(MIN_WIDTH, this.drag.startW);
		const maxWidth = Math.max(this.availableWidth(), minWidth);
		const width = clamp(
			this.drag.startW + ev.clientX - this.drag.startX,
			minWidth,
			maxWidth,
		);
		const height = this.autoHeightNow()
			? null
			: this.isRatioLocked()
				? Math.max(MIN_HEIGHT, width / this.drag.aspect)
				: Math.max(
						MIN_HEIGHT,
						this.drag.startH + ev.clientY - this.drag.startY,
					);
		this.applyDragSize(width, height);
		this.onContentResized();
	};

	private onPointerUp = (ev: PointerEvent): void => {
		if (!this.drag || ev.pointerId !== this.drag.pointerId) {
			return;
		}
		const width = Math.round(this.blockEl.clientWidth);
		const height = Math.round(this.blockEl.clientHeight);
		this.drag = null;
		this.stopDragListeners();
		// Keep the local params in step with the drag so a following menu action
		// (alignment, reset) starts from the size the user just set.
		const autoHeight = this.autoHeightNow();
		this.params = {
			...this.params,
			width,
			height: autoHeight ? undefined : height,
		};
		// Only self-sizing blocks persist width alone: a ratio-locked fixed
		// frame still needs the height the drag produced.
		this.options.callbacks.onResizeEnd({ width, height }, autoHeight);
	};

	private isRatioLocked(): boolean {
		return this.params.lockRatio || this.lockAspectNow();
	}

	private stopDragListeners(): void {
		this.handleEl.removeEventListener('pointermove', this.onPointerMove);
		this.handleEl.removeEventListener('pointerup', this.onPointerUp);
		this.handleEl.removeEventListener('pointercancel', this.onPointerUp);
	}

	private availableWidth(): number {
		const host = this.containerEl;
		return host.clientWidth > 0 ? host.clientWidth : (this.drag?.startW ?? MIN_WIDTH);
	}
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

/**
 * Matcher for the failing `@name` tokens. Longest first, so `@rev` cannot win
 * over `@revenue`; the lookarounds keep `a@b.com`, `@@name` and a longer
 * identifier that merely contains the token from being marked.
 */
function tokenPattern(tokens?: string[]): RegExp | null {
	if (!tokens || tokens.length === 0) {
		return null;
	}
	const unique = [...new Set(tokens)].sort((a, b) => b.length - a.length);
	const escaped = unique.map((token) =>
		token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
	);
	return new RegExp(
		`(?<![\\p{L}\\p{N}_.@-])(?:${escaped.join('|')})(?![\\p{L}\\p{N}_.-])`,
		'gu',
	);
}

/**
 * Writes one source line into `el`, wrapping token matches in the red marker.
 * Returns whether any token matched; without a match the full line is written
 * unchanged so the rest of the source stays readable.
 */
function appendTokenMarks(
	el: HTMLElement,
	text: string,
	pattern: RegExp,
): boolean {
	const doc = el.ownerDocument;
	let last = 0;
	let marked = false;
	for (const match of text.matchAll(pattern)) {
		const start = match.index ?? 0;
		if (start > last) {
			el.appendChild(doc.createTextNode(text.slice(last, start)));
		}
		el.createSpan({ cls: 'mf-render-token-error', text: match[0] });
		last = start + match[0].length;
		marked = true;
	}
	if (!marked) {
		el.setText(text);
		return false;
	}
	if (last < text.length) {
		el.appendChild(doc.createTextNode(text.slice(last)));
	}
	return true;
}
