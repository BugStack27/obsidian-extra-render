import type { EChartsOption } from 'echarts';

/**
 * Dark-mode readability for charts authored against a light background.
 *
 * Most notes hard-code text colors picked for a white page (e.g. slate
 * `#0F172A` titles). The ECharts dark theme cannot help there, because the
 * option always wins over the theme. So in dark mode we lift only *text*
 * colors that fail the contrast target against the note background, keeping
 * their hue and alpha. Series, axis-line and background colors are untouched.
 */

/** Keys whose subtree holds text styling; a `color` inside them is text ink. */
const TEXT_STYLE_KEYS = new Set([
	'textStyle',
	'subtextStyle',
	'label',
	'upperLabel',
	'axisLabel',
	'axisName',
	'nameTextStyle',
	'handleLabel',
	'pageTextStyle',
	// Gauge name text: series.data[].title.color
	'title',
	// Gauge value text
	'detail',
]);

/** WCAG AA for normal-size text. */
const MIN_CONTRAST = 4.5;
/** Lifted text keeps its hue but not its neon saturation. */
const MAX_TEXT_SATURATION = 0.45;
const FALLBACK_DARK_BG: Rgba = { r: 30, g: 30, b: 30, a: 1 };

export interface Rgba {
	r: number;
	g: number;
	b: number;
	a: number;
}

interface Hsl {
	h: number;
	s: number;
	l: number;
}

/**
 * Returns the option to render in dark mode. Charts that paint their own
 * light background are left alone: they were authored for a light canvas.
 */
export function adaptOptionToDark(
	option: EChartsOption,
	background: Rgba = resolveNoteBackground(),
): EChartsOption {
	const own = option.backgroundColor;
	if (typeof own === 'string') {
		const parsed = parseColor(own);
		if (parsed && parsed.a >= 0.5) {
			if (relativeLuminance(parsed) > 0.5) {
				return option;
			}
			background = parsed;
		}
	}
	return walk(option, false, background) as EChartsOption;
}

/** The note's own background, so contrast follows the active theme. */
export function resolveNoteBackground(): Rgba {
	if (typeof document !== 'undefined' && document.body) {
		const value = getComputedStyle(document.body)
			.getPropertyValue('--background-primary')
			.trim();
		const parsed = parseColor(value);
		if (parsed) {
			return parsed;
		}
	}
	return { ...FALLBACK_DARK_BG };
}

function walk(value: unknown, inText: boolean, bg: Rgba): unknown {
	if (Array.isArray(value)) {
		return value.map((item) => walk(item, inText, bg));
	}
	if (value === null || typeof value !== 'object') {
		return value;
	}

	const source = value as Record<string, unknown>;
	const result: Record<string, unknown> = {};
	for (const [key, child] of Object.entries(source)) {
		const childInText = inText || TEXT_STYLE_KEYS.has(key);
		if (childInText && key === 'color' && typeof child === 'string') {
			result[key] = liftTextColor(child, bg);
		} else {
			result[key] = walk(child, childInText, bg);
		}
	}
	return result;
}

/** Lifts a too-dark text color onto the light half of its own scale. */
export function liftTextColor(
	value: string,
	bg: Rgba = resolveNoteBackground(),
): string {
	const color = parseColor(value);
	if (!color || color.a < 0.2) {
		return value;
	}
	if (contrastRatio(color, bg) >= MIN_CONTRAST) {
		return value;
	}

	const { h, s, l } = toHsl(color);
	const saturation = Math.min(s, MAX_TEXT_SATURATION);
	// Mirror the lightness instead of nudging it: a near-black title should
	// come out near-white, not as a dim gray that merely passes the ratio.
	const start = Math.max(Math.min(0.95, 1 - 0.72 * l), l + 0.02);
	for (let lightness = start; lightness <= 0.98; lightness += 0.02) {
		const candidate = fromHsl(h, saturation, lightness);
		if (contrastRatio(candidate, bg) >= MIN_CONTRAST) {
			return toCss(candidate, color.a);
		}
	}
	return toCss(fromHsl(h, saturation, 0.98), color.a);
}

// ---------------------------------------------------------------------------
// Color math

function parseColor(input: string): Rgba | null {
	const text = input.trim().toLowerCase();

	const hex = /^#([0-9a-f]{3,8})$/.exec(text);
	if (hex) {
		const digits = hex[1] ?? '';
		const expand = (part: string): number =>
			Number.parseInt(part.length === 1 ? part + part : part, 16);
		if (digits.length === 3 || digits.length === 4) {
			return {
				r: expand(digits.slice(0, 1)),
				g: expand(digits.slice(1, 2)),
				b: expand(digits.slice(2, 3)),
				a: digits.length === 4 ? expand(digits.slice(3, 4)) / 255 : 1,
			};
		}
		if (digits.length === 6 || digits.length === 8) {
			return {
				r: expand(digits.slice(0, 2)),
				g: expand(digits.slice(2, 4)),
				b: expand(digits.slice(4, 6)),
				a:
					digits.length === 8
						? expand(digits.slice(6, 8)) / 255
						: 1,
			};
		}
		return null;
	}

	const fn = /^rgba?\(([^)]+)\)$/.exec(text);
	if (fn) {
		const parts = (fn[1] ?? '')
			.split(/[,\s/]+/)
			.filter((part) => part.length > 0);
		if (parts.length < 3) {
			return null;
		}
		const channel = (part: string | undefined): number =>
			part === undefined ? 0 : Number.parseFloat(part);
		const alphaPart = parts[3];
		const r = channel(parts[0]);
		const g = channel(parts[1]);
		const b = channel(parts[2]);
		const a = alphaPart === undefined ? 1 : Number.parseFloat(alphaPart);
		if ([r, g, b, a].some((n) => Number.isNaN(n))) {
			return null;
		}
		return {
			r: clampByte(r),
			g: clampByte(g),
			b: clampByte(b),
			a: Math.min(Math.max(a, 0), 1),
		};
	}
	return null;
}

function clampByte(value: number): number {
	return Math.min(255, Math.max(0, Math.round(value)));
}

function relativeLuminance(color: Rgba): number {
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

function contrastRatio(a: Rgba, b: Rgba): number {
	const la = relativeLuminance(a);
	const lb = relativeLuminance(b);
	const light = Math.max(la, lb);
	const dark = Math.min(la, lb);
	return (light + 0.05) / (dark + 0.05);
}

function toHsl({ r, g, b }: Rgba): Hsl {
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

function fromHsl(h: number, s: number, l: number): Rgba {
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
		a: 1,
	};
}

function toCss(color: Rgba, alpha: number): string {
	const hex = (n: number): string => n.toString(16).padStart(2, '0');
	const base = `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
	if (alpha >= 1) {
		return base;
	}
	return `rgba(${color.r}, ${color.g}, ${color.b}, ${roundAlpha(alpha)})`;
}

function roundAlpha(alpha: number): number {
	return Math.round(alpha * 100) / 100;
}
