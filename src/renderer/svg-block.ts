import {
	FenceBlock,
	type FenceBlockCallbacks,
	type RenderDefaults,
} from './fence-block';
import type { FenceParams } from '../utils/fence-params';
import {
	rasterizeSvg,
	serializeSvgDocument,
	type ExportBackground,
} from '../export/image-export';
import { adaptSvgToDark } from '../svg/dark-adapt';
import { namespaceSvgIds } from '../svg/namespace-ids';
import { prepareSvg, type PreparedSvg } from '../svg/prepare-svg';

/**
 * One rendered SVG diagram inside the shared fence-block shell. Without a
 * `height` param the block keeps the viewBox aspect ratio: dragging changes
 * only the width and the height follows. An explicit `height` makes it a
 * fixed frame, like an echarts block.
 */
export class SvgBlock extends FenceBlock {
	private readonly prepared: PreparedSvg;
	private readonly adaptColors: boolean;
	/** False while the base constructor runs, before `prepared` is assigned. */
	private preparedReady = false;

	constructor(
		containerEl: HTMLElement,
		source: string,
		params: FenceParams,
		callbacks: FenceBlockCallbacks,
		defaults: RenderDefaults,
	) {
		const prepared = prepareSvg(source);
		const lockAspect =
			params.height === undefined &&
			prepared.kind === 'svg' &&
			prepared.aspectRatio !== null;
		super(containerEl, {
			source,
			params,
			defaultWidth: defaults.defaultWidth,
			defaultHeight: defaults.defaultHeight,
			autoHeight: lockAspect,
			lockAspect,
			callbacks,
		});
		this.prepared = prepared;
		this.preparedReady = true;
		this.adaptColors = defaults.adaptSvgColors;
		this.safeMount();
	}

	protected autoHeightNow(): boolean {
		return this.isAspectLocked();
	}

	protected lockAspectNow(): boolean {
		return this.isAspectLocked();
	}

	/** Re-derived from params so Reset size restores the ratio. */
	private isAspectLocked(): boolean {
		// The base constructor sizes the frame before this subclass has run;
		// fall back to the answer computed from the same prepared SVG there.
		if (!this.preparedReady) {
			return this.options.autoHeight;
		}
		return (
			this.params.height === undefined &&
			this.prepared.kind === 'svg' &&
			this.prepared.aspectRatio !== null
		);
	}

	/**
	 * A white export uses the pristine template so the dark-mode color lift
	 * does not wash the artwork out; the other backgrounds match the screen.
	 */
	exportPng(options: {
		background: ExportBackground;
		pixelRatio: number;
	}): Promise<Blob | null> {
		const { width, height } = this.frameSize();
		const svg =
			options.background === 'white'
				? this.pristineSvg()
				: this.renderedSvg();
		if (!svg) {
			return Promise.resolve(null);
		}
		return rasterizeSvg(svg, {
			width,
			height,
			pixelRatio: options.pixelRatio,
			background: options.background,
		});
	}

	exportSvgSource(): string | null {
		const svg = this.pristineSvg();
		return svg ? serializeSvgDocument(svg) : null;
	}

	/** Detached copy of the sanitized source, before any theme adaptation. */
	private pristineSvg(): SVGElement | null {
		if (this.prepared.kind !== 'svg') {
			return null;
		}
		const svg = this.prepared.template.cloneNode(true) as SVGElement;
		svg.style.removeProperty('width');
		svg.style.removeProperty('height');
		return svg;
	}

	private renderedSvg(): SVGElement | null {
		return this.contentEl.querySelector('svg');
	}

	protected mount(): void {
		this.clearFailure();
		if (this.prepared.kind === 'error') {
			this.fail(this.prepared.message, this.prepared);
			return;
		}
		// Clone so repeated theme refreshes start from the pristine, sanitized
		// template; adapting the template in place would accumulate color lifts.
		const svg = this.prepared.template.cloneNode(true) as SVGElement;
		// Source inline sizing would override the layout rules in styles.css.
		svg.style.removeProperty('width');
		svg.style.removeProperty('height');
		// Two panes can show the same diagram; ids are global, so each copy needs
		// its own (see namespace-ids.ts).
		namespaceSvgIds(svg);
		this.contentEl.appendChild(svg);
		if (this.adaptColors) {
			adaptSvgToDark(svg);
		}
	}

	protected unmount(): void {
		this.contentEl.empty();
	}
}
