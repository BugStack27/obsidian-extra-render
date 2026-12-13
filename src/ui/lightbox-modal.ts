import { App, Modal } from 'obsidian';
import { createBlock } from '../renderer/create-block';
import type { FenceBlock, RenderDefaults } from '../renderer/fence-block';
import type { BlockLanguage } from '../renderer/languages';
import type { TrackChart } from '../renderer/reading-view';
import type { FenceParams } from '../utils/fence-params';
import { t } from '../i18n';

export interface LightboxOptions {
	language: BlockLanguage;
	source: string;
	params: FenceParams;
	getDefaults: () => RenderDefaults;
	/** Keeps the enlarged block in the plugin's theme-refresh set. */
	track: TrackChart;
	/** Note path, so a `data=` source resolves the same way as in the note. */
	sourcePath?: string;
}

const MAX_WIDTH = 1280;
const MAX_HEIGHT = 760;
const MAX_ZOOM = 6;

interface PanState {
	pointerId: number;
	startX: number;
	startY: number;
	originX: number;
	originY: number;
}

/**
 * Shows one block at close to full screen and turns it into a viewer: zoom
 * with Ctrl/Cmd + wheel (pinch on a touchpad), pan with Alt-drag, the middle
 * button or a drag on the surrounding area, double-click to reset. The block
 * stays a live widget, so the chart keeps working when not zooming.
 */
export class LightboxModal extends Modal {
	private block: FenceBlock | null = null;
	private untrack: (() => void) | null = null;
	private viewportEl: HTMLElement | null = null;
	private stageEl: HTMLElement | null = null;
	private view = { k: 1, x: 0, y: 0 };
	private baseWidth = 0;
	private baseHeight = 0;
	private pan: PanState | null = null;

	constructor(
		app: App,
		private readonly options: LightboxOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('mf-lightbox-modal');
		const caption = this.options.params.caption.trim();
		this.titleEl.setText(
			caption !== '' ? caption : t(titleKey(this.options.language)),
		);

		const size = this.computeSize();
		const viewport = this.contentEl.createDiv({
			cls: 'mf-lightbox-viewport',
		});
		const stage = viewport.createDiv({ cls: 'mf-lightbox-stage' });
		this.viewportEl = viewport;
		this.stageEl = stage;

		this.block = createBlock(
			this.options.language,
			stage,
			this.options.source,
			{ ...this.options.params, ...size, align: 'center' },
			{ onResizeEnd: () => undefined, onCaptionCommit: () => undefined },
			this.options.getDefaults(),
			this.options.sourcePath ?? '',
		);
		this.untrack = this.options.track(this.block);

		const rect = stage.getBoundingClientRect();
		this.baseWidth = Math.round(rect.width);
		this.baseHeight = Math.round(rect.height);
		if (this.baseHeight > 0) {
			viewport.style.height = `${this.baseHeight}px`;
			stage.style.height = `${this.baseHeight}px`;
		}

		this.contentEl.createDiv({
			cls: 'mf-lightbox-hint',
			text: t('lightbox.hint'),
		});

		this.bindViewport(viewport);
		this.applyView();

		this.containerEl.addEventListener('click', this.onBackdropClick);
	}

	onClose(): void {
		this.containerEl.removeEventListener('click', this.onBackdropClick);
		this.unbindViewport();
		this.untrack?.();
		this.untrack = null;
		this.block?.dispose();
		this.block = null;
		this.viewportEl = null;
		this.stageEl = null;
		this.contentEl.empty();
	}

	private onBackdropClick = (ev: MouseEvent): void => {
		if (!this.modalEl.contains(ev.target as Node)) {
			this.close();
		}
	};

	private bindViewport(viewport: HTMLElement): void {
		viewport.addEventListener('wheel', this.onWheel, { passive: false });
		viewport.addEventListener('pointerdown', this.onPointerDown);
		viewport.addEventListener('pointermove', this.onPointerMove);
		viewport.addEventListener('pointerup', this.onPointerUp);
		viewport.addEventListener('pointercancel', this.onPointerUp);
		viewport.addEventListener('dblclick', this.onDoubleClick);
	}

	private unbindViewport(): void {
		const viewport = this.viewportEl;
		if (!viewport) {
			return;
		}
		viewport.removeEventListener('wheel', this.onWheel);
		viewport.removeEventListener('pointerdown', this.onPointerDown);
		viewport.removeEventListener('pointermove', this.onPointerMove);
		viewport.removeEventListener('pointerup', this.onPointerUp);
		viewport.removeEventListener('pointercancel', this.onPointerUp);
		viewport.removeEventListener('dblclick', this.onDoubleClick);
	}

	/** Ctrl/Cmd + wheel and pinch zoom around the pointer; plain wheel scrolls. */
	private onWheel = (ev: WheelEvent): void => {
		if (!ev.ctrlKey && !ev.metaKey) {
			return;
		}
		ev.preventDefault();
		const viewport = this.viewportEl;
		if (!viewport) {
			return;
		}
		const box = viewport.getBoundingClientRect();
		// Trackpads report small deltas; line/page modes need scaling.
		const delta =
			ev.deltaMode === 1
				? ev.deltaY * 33
				: ev.deltaMode === 2
					? ev.deltaY * 100
					: ev.deltaY;
		this.zoomTo(
			clamp(this.view.k * Math.exp(-clamp(delta, -100, 100) * 0.0022), 1, MAX_ZOOM),
			ev.clientX - box.left,
			ev.clientY - box.top,
		);
	};

	private onPointerDown = (ev: PointerEvent): void => {
		const viewport = this.viewportEl;
		if (!viewport) {
			return;
		}
		const onBackground = ev.target === viewport || ev.target === this.stageEl;
		if (ev.button !== 1 && !ev.altKey && !onBackground) {
			return;
		}
		ev.preventDefault();
		ev.stopPropagation();
		this.pan = {
			pointerId: ev.pointerId,
			startX: ev.clientX,
			startY: ev.clientY,
			originX: this.view.x,
			originY: this.view.y,
		};
		viewport.addClass('is-panning');
		viewport.setPointerCapture(ev.pointerId);
	};

	private onPointerMove = (ev: PointerEvent): void => {
		if (!this.pan || ev.pointerId !== this.pan.pointerId) {
			return;
		}
		this.view.x = this.pan.originX + ev.clientX - this.pan.startX;
		this.view.y = this.pan.originY + ev.clientY - this.pan.startY;
		this.clampView();
		this.applyView();
	};

	private onPointerUp = (ev: PointerEvent): void => {
		if (!this.pan || ev.pointerId !== this.pan.pointerId) {
			return;
		}
		this.pan = null;
		this.viewportEl?.removeClass('is-panning');
	};

	/** Double-click toggles between "fits the window" and 2x. */
	private onDoubleClick = (ev: MouseEvent): void => {
		const viewport = this.viewportEl;
		if (!viewport) {
			return;
		}
		ev.preventDefault();
		const box = viewport.getBoundingClientRect();
		this.zoomTo(
			this.view.k > 1.01 ? 1 : 2,
			ev.clientX - box.left,
			ev.clientY - box.top,
		);
	};

	/** Zooms so that the point (px, py) stays under the pointer. */
	private zoomTo(k: number, px: number, py: number): void {
		const ratio = k / this.view.k;
		this.view.x = px - (px - this.view.x) * ratio;
		this.view.y = py - (py - this.view.y) * ratio;
		this.view.k = k;
		this.clampView();
		this.applyView();
	}

	/** Keeps the content reachable: centred when it fits, edge-bound otherwise. */
	private clampView(): void {
		const viewport = this.viewportEl;
		if (!viewport) {
			return;
		}
		const width = this.baseWidth * this.view.k;
		const height = this.baseHeight * this.view.k;
		const vw = viewport.clientWidth;
		const vh = viewport.clientHeight;
		this.view.x =
			width <= vw ? (vw - width) / 2 : clamp(this.view.x, vw - width, 0);
		this.view.y =
			height <= vh ? (vh - height) / 2 : clamp(this.view.y, vh - height, 0);
	}

	private applyView(): void {
		const stage = this.stageEl;
		if (!stage) {
			return;
		}
		stage.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.k})`;
	}

	/**
	 * Largest box that fits the viewport while keeping the block's own aspect
	 * ratio. SVG blocks without a `height` param keep their auto height.
	 */
	private computeSize(): { width: number; height?: number } {
		const maxWidth = Math.min(MAX_WIDTH, window.innerWidth * 0.9);
		const maxHeight = Math.min(MAX_HEIGHT, window.innerHeight * 0.76);
		const { width, height } = this.options.params;

		if (autoHeightLanguage(this.options.language) && height === undefined) {
			return { width: Math.round(maxWidth) };
		}
		if (width === undefined || height === undefined) {
			return { width: Math.round(maxWidth), height: Math.round(maxHeight) };
		}

		const aspect = width / height;
		if (maxWidth / aspect <= maxHeight) {
			return {
				width: Math.round(maxWidth),
				height: Math.round(maxWidth / aspect),
			};
		}
		return {
			width: Math.round(maxHeight * aspect),
			height: Math.round(maxHeight),
		};
	}
}

function titleKey(
	language: BlockLanguage,
): 'lightbox.svgTitle' | 'lightbox.qrTitle' | 'lightbox.csvTitle' | 'lightbox.chartTitle' {
	if (language === 'svg') {
		return 'lightbox.svgTitle';
	}
	if (language === 'qr') {
		return 'lightbox.qrTitle';
	}
	if (language === 'csv') {
		return 'lightbox.csvTitle';
	}
	return 'lightbox.chartTitle';
}

/** Languages whose content derives its height from its width. */
function autoHeightLanguage(language: BlockLanguage): boolean {
	return language === 'svg' || language === 'csv' || language === 'qr';
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}
