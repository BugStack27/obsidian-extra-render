/**
 * Keeps the editor's token colors readable on the modal's background.
 *
 * Themes pick code colors for their own code-block background; the split
 * editor lives on a different surface, so a palette like One Dark can end up
 * far too light on a white modal. Here each token class keeps its theme hue
 * and only has its lightness moved until it reaches the contrast target.
 */

const TOKEN_CLASSES = [
	'comment',
	'string',
	'number',
	'atom',
	'key',
	'keyword',
	'tag',
	'operator',
	'punctuation',
	'invalid',
] as const;

/** WCAG AA for normal-size text. */
const MIN_CONTRAST = 4.5;

interface Rgb {
	r: number;
	g: number;
	b: number;
}

interface Hsl {
	h: number;
	s: number;
	l: number;
}

export function adaptTokenColors(container: HTMLElement): void {
	const editor = container.querySelector<HTMLElement>('.cm-editor');
	const line = container.querySelector<HTMLElement>('.cm-line');
	const doc = container.ownerDocument;
	if (!editor || !line) {
		return;
	}
	const background = readColor(getComputedStyle(editor).backgroundColor);
	if (!background) {
		return;
	}

	for (const token of TOKEN_CLASSES) {
		const variable = `--mf-hl-${token}-ink`;
		container.style.removeProperty(variable);

		const probe = doc.createElement('span');
		probe.className = `mf-hl-${token}`;
		probe.textContent = '0';
		line.appendChild(probe);
		const ink = readColor(getComputedStyle(probe).color);
		probe.remove();

		if (!ink || contrastRatio(ink, background) >= MIN_CONTRAST) {
			continue;
		}
		container.style.setProperty(
			variable,
			toCss(pushLightness(ink, background)),
		);
	}
}

/** Moves lightness away from the background until the ratio is reached. */
function pushLightness(color: Rgb, background: Rgb): Rgb {
	const { h, s, l } = toHsl(color);
	const darken = relativeLuminance(background) > 0.5;
	const step = darken ? -0.02 : 0.02;
	let lightness = l + step;
	while (lightness > 0.02 && lightness < 0.98) {
		const candidate = fromHsl(h, s, lightness);
		if (contrastRatio(candidate, background) >= MIN_CONTRAST) {
			return candidate;
		}
		lightness += step;
	}
	return fromHsl(h, s, darken ? 0 : 1);
}

function readColor(input: string): Rgb | null {
	const text = input.trim().toLowerCase();

	const rgb = /^rgba?\(([^)]+)\)$/.exec(text);
	if (rgb) {
		const parts = (rgb[1] ?? '')
			.split(/[,\s/]+/)
			.filter((part) => part.length > 0);
		if (parts.length < 3) {
			return null;
		}
		const channel = (part: string | undefined): number =>
			Number.parseFloat(part ?? '');
		const values = [channel(parts[0]), channel(parts[1]), channel(parts[2])];
		if (values.some((value) => Number.isNaN(value))) {
			return null;
		}
		return {
			r: clampByte(values[0] ?? 0),
			g: clampByte(values[1] ?? 0),
			b: clampByte(values[2] ?? 0),
		};
	}

	// Chromium reports modern color functions (color-mix, oklch, ...) this way.
	const srgb = /^color\(srgb ([^)]+)\)$/.exec(text);
	if (srgb) {
		const parts = (srgb[1] ?? '').split(/\s+/);
		if (parts.length < 3) {
			return null;
		}
		const channel = (part: string | undefined): number =>
			clampByte(Number.parseFloat(part ?? '') * 255);
		return {
			r: channel(parts[0]),
			g: channel(parts[1]),
			b: channel(parts[2]),
		};
	}
	return null;
}

function clampByte(value: number): number {
	return Math.min(255, Math.max(0, Math.round(value)));
}

function relativeLuminance(color: Rgb): number {
	const linear = (channel: number): number => {
		const c = channel / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return (
		0.2126 * linear(color.r) +
		0.7152 * linear(color.g) +
		0.0722 * linear(color.b)
	);
}

function contrastRatio(a: Rgb, b: Rgb): number {
	const la = relativeLuminance(a);
	const lb = relativeLuminance(b);
	const light = Math.max(la, lb);
	const dark = Math.min(la, lb);
	return (light + 0.05) / (dark + 0.05);
}

function toHsl({ r, g, b }: Rgb): Hsl {
	const rn = r / 255;
	const gn = g / 255;
	const bn = b / 255;
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const delta = max - min;
	const l = (max + min) / 2;
	if (delta === 0) {
		return { h: 0, s: 0, l };
	}
	const s = delta / (1 - Math.abs(2 * l - 1));
	let h: number;
	if (max === rn) {
		h = ((gn - bn) / delta) % 6;
	} else if (max === gn) {
		h = (bn - rn) / delta + 2;
	} else {
		h = (rn - gn) / delta + 4;
	}
	h *= 60;
	if (h < 0) {
		h += 360;
	}
	return { h, s, l };
}

function fromHsl(h: number, s: number, l: number): Rgb {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const hp = h / 60;
	const x = c * (1 - Math.abs((hp % 2) - 1));
	let rn = 0;
	let gn = 0;
	let bn = 0;
	if (hp < 1) {
		rn = c;
		gn = x;
	} else if (hp < 2) {
		rn = x;
		gn = c;
	} else if (hp < 3) {
		gn = c;
		bn = x;
	} else if (hp < 4) {
		gn = x;
		bn = c;
	} else if (hp < 5) {
		rn = x;
		bn = c;
	} else {
		rn = c;
		bn = x;
	}
	const m = l - c / 2;
	return {
		r: clampByte((rn + m) * 255),
		g: clampByte((gn + m) * 255),
		b: clampByte((bn + m) * 255),
	};
}

function toCss(color: Rgb): string {
	const hex = (n: number): string => n.toString(16).padStart(2, '0');
	return `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
}
