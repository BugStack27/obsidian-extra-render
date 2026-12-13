/** Background an exported image is composited on. */
export type ExportBackground = 'white' | 'transparent' | 'theme';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const WHITE = '#ffffff';
const FALLBACK_DARK = '#1e1e1e';

/**
 * Resolves the background choice to a color the canvas can paint, or null for
 * a fully transparent result.
 */
export function resolveBackground(
	background: ExportBackground,
): string | null {
	if (background === 'white') {
		return WHITE;
	}
	if (background === 'transparent') {
		return null;
	}
	return noteBackground();
}

/**
 * The note's own background, so "theme" exports match what is on screen. The
 * value is round-tripped through the browser to resolve `var()` chains.
 */
export function noteBackground(): string {
	if (typeof document === 'undefined' || !document.body) {
		return WHITE;
	}
	const raw = getComputedStyle(document.body)
		.getPropertyValue('--background-primary')
		.trim();
	if (raw === '') {
		return document.body.classList.contains('theme-dark')
			? FALLBACK_DARK
			: WHITE;
	}
	const probe = document.body.createDiv({ cls: 'mf-css-probe' });
	probe.style.color = raw;
	const resolved = getComputedStyle(probe).color.trim();
	probe.remove();
	return resolved === '' ? WHITE : resolved;
}

/** Decodes a base64 `data:` URL produced by echarts into a PNG blob. */
export function pngBlobFromDataUrl(dataUrl: string): Blob | null {
	const comma = dataUrl.indexOf(',');
	if (comma < 0 || !dataUrl.slice(0, comma).includes('base64')) {
		return null;
	}
	const binary = atob(dataUrl.slice(comma + 1));
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++) {
		bytes[index] = binary.charCodeAt(index);
	}
	return new Blob([bytes], { type: 'image/png' });
}

/** Hands the blob to the browser's download flow. */
export function downloadBlob(filename: string, blob: Blob): void {
	const url = URL.createObjectURL(blob);
	const link = document.body.createEl('a');
	link.href = url;
	link.download = filename;
	link.hidden = true;
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Puts the PNG on the clipboard; false when the platform refuses. */
export async function copyPngToClipboard(blob: Blob): Promise<boolean> {
	if (
		typeof ClipboardItem === 'undefined' ||
		typeof navigator.clipboard?.write !== 'function'
	) {
		return false;
	}
	try {
		await navigator.clipboard.write([
			new ClipboardItem({ 'image/png': blob }),
		]);
		return true;
	} catch {
		return false;
	}
}

export interface RasterOptions {
	width: number;
	height: number;
	pixelRatio: number;
	background: ExportBackground;
}

/**
 * Draws the SVG onto a canvas and returns a PNG. The image is loaded from a
 * blob URL, so the canvas stays same-origin and can be exported.
 */
export async function rasterizeSvg(
	svg: SVGElement,
	options: RasterOptions,
): Promise<Blob | null> {
	const { width, height, pixelRatio } = options;
	if (width <= 0 || height <= 0) {
		return null;
	}

	const clone = svg.cloneNode(true) as SVGElement;
	clone.setAttribute('xmlns', SVG_NS);
	clone.setAttribute('width', String(width));
	clone.setAttribute('height', String(height));
	clone.style.removeProperty('width');
	clone.style.removeProperty('height');

	const markup = new XMLSerializer().serializeToString(clone);
	const url = URL.createObjectURL(
		new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }),
	);

	try {
		const image = new Image();
		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve();
			image.onerror = () =>
				reject(new Error('Could not rasterize the SVG.'));
			image.src = url;
		});

		const canvas = document.body.createEl('canvas');
		canvas.hidden = true;
		canvas.width = Math.max(1, Math.round(width * pixelRatio));
		canvas.height = Math.max(1, Math.round(height * pixelRatio));
		try {
			const context = canvas.getContext('2d');
			if (!context) {
				return null;
			}
			const background = resolveBackground(options.background);
			if (background !== null) {
				context.fillStyle = background;
				context.fillRect(0, 0, canvas.width, canvas.height);
			}
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			return await canvasToBlob(canvas);
		} finally {
			canvas.remove();
		}
	} catch {
		return null;
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** Serializes an SVG document into a standalone `.svg` file body. */
export function serializeSvgDocument(svg: SVGElement): string {
	const clone = svg.cloneNode(true) as SVGElement;
	clone.setAttribute('xmlns', SVG_NS);
	if (!clone.hasAttribute('xmlns:xlink')) {
		clone.setAttribute('xmlns:xlink', XLINK_NS);
	}
	return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
}

/** `echarts-20261210-101500.png` — sortable and collision-resistant. */
export function exportFileName(prefix: string, extension: string): string {
	const now = new Date();
	const pad = (value: number): string => String(value).padStart(2, '0');
	const stamp =
		`${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
		`-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
	return `${prefix}-${stamp}.${extension}`;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
	return new Promise((resolve) => {
		canvas.toBlob((blob) => resolve(blob), 'image/png');
	});
}
