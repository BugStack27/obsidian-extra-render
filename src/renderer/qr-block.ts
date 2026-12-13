import type { FenceParams } from '../utils/fence-params';
import {
	rasterizeSvg,
	serializeSvgDocument,
	type ExportBackground,
} from '../export/image-export';
import {
	FenceBlock,
	type FenceBlockCallbacks,
	type RenderDefaults,
} from './fence-block';
import { buildQrSvg } from './qr-svg';
import { t } from '../i18n';

const DEFAULT_QR_WIDTH = 200;
const MAX_DEFAULT_QR_WIDTH = 320;

/**
 * One QR code inside the shared fence-block shell. The card stays white so
 * the code scans in dark mode; the theme only affects the space around it.
 */
export class QrBlock extends FenceBlock {
	constructor(
		containerEl: HTMLElement,
		source: string,
		params: FenceParams,
		callbacks: FenceBlockCallbacks,
		defaults: RenderDefaults,
	) {
		const width =
			defaults.defaultWidth > 0
				? Math.min(defaults.defaultWidth, MAX_DEFAULT_QR_WIDTH)
				: DEFAULT_QR_WIDTH;
		super(containerEl, {
			source,
			params,
			defaultWidth: width,
			defaultHeight: defaults.defaultHeight,
			autoHeight: params.height === undefined,
			// Without a height the code stays square; a fixed frame letterboxes
			// and resizes freely, like an SVG block with an explicit height.
			lockAspect: params.height === undefined,
			callbacks,
		});
		this.safeMount();
	}

	protected autoHeightNow(): boolean {
		return this.params.height === undefined;
	}

	protected lockAspectNow(): boolean {
		return this.params.height === undefined;
	}

	exportPng(options: {
		background: ExportBackground;
		pixelRatio: number;
	}): Promise<Blob | null> {
		const svg = this.contentEl.querySelector<SVGElement>('svg');
		if (!svg) {
			return Promise.resolve(null);
		}
		const { width, height } = this.frameSize();
		return rasterizeSvg(svg, {
			width,
			height,
			pixelRatio: options.pixelRatio,
			background: options.background,
		});
	}

	exportSvgSource(): string | null {
		const svg = this.contentEl.querySelector<SVGElement>('svg');
		return svg ? serializeSvgDocument(svg) : null;
	}

	protected mount(): void {
		this.clearFailure();
		let markup: string;
		try {
			markup = buildQrSvg(this.source);
		} catch {
			this.fail(t('error.qrInvalid'));
			return;
		}
		const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
		const svg = doc.documentElement;
		if (
			svg.tagName.toLowerCase() !== 'svg' ||
			doc.getElementsByTagName('parsererror').length > 0
		) {
			this.fail(t('error.qrInvalid'));
			return;
		}
		this.contentEl.addClass('mf-qr-content');
		this.contentEl.appendChild(svg);
	}

	protected unmount(): void {
		this.contentEl.removeClass('mf-qr-content');
		this.contentEl.empty();
	}
}
