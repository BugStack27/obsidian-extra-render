import { sanitizeHTMLToDom } from 'obsidian';
import { t } from '../i18n';
import {
	adjustForTrim,
	extractErrorPosition,
} from '../utils/error-position';

export type PreparedSvg =
	| { kind: 'svg'; template: SVGElement; aspectRatio: number | null }
	| {
			kind: 'error';
			/** Short localized reason, suitable for the error panel. */
			message: string;
			/** Raw parser output, kept for diagnostics. */
			detail?: string;
			line?: number;
			column?: number;
	  };

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Above this the block renders as source to keep the editor responsive. */
export const MAX_SOURCE_LENGTH = 200_000;

/**
 * XML declaration, doctype, processing instructions and comments, in any
 * order, before the root element. Exported files often put a comment before
 * the doctype, so the parts are not ordered.
 */
const PROLOG_RE =
	/^\s*(?:(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\])?[^>]*>)\s*)*/i;

/** Elements removed outright: code, embedded HTML, runtime attribute rewrite. */
export const BLOCKED_ELEMENTS = [
	'script',
	'foreignObject',
	// SMIL can rewrite href / event attributes at runtime.
	'animate',
	'animateTransform',
	'animateMotion',
	'animateColor',
	'set',
	'discard',
];

/** At-rules kept inside <style>; others (@font-face, @keyframes, ...) drop. */
const KEPT_AT_RULES = new Set(['media', 'supports']);

/** Attributes that make the browser fetch something through HTML elements. */
export const REMOTE_ATTRS = new Set([
	'src',
	'srcset',
	'poster',
	'data',
	'action',
	'formaction',
	'background',
	// <a ping> sends a beacon when the link is clicked.
	'ping',
]);

/** Nested @media/@supports deeper than this drop the whole stylesheet. */
const MAX_CSS_DEPTH = 16;

let scopeCounter = 0;

/** Whether the block body looks like an SVG document rather than prose. */
export function looksLikeSvg(source: string): boolean {
	return /^<svg(?:[\s/>:])/i.test(source.replace(PROLOG_RE, ''));
}

/**
 * Parses and sanitizes the body of an `svg` fence block. The returned template
 * is safe to clone into the document: scripts, embedded HTML, event handlers,
 * external references and external CSS loads are stripped, and stylesheet
 * rules are scoped to this diagram.
 */
export function prepareSvg(source: string): PreparedSvg {
	const text = source.trim();
	if (!text) {
		return {
			kind: 'error',
			message: t('error.emptySvg'),
		};
	}
	if (!looksLikeSvg(text)) {
		return {
			kind: 'error',
			message: t('error.missingSvg'),
		};
	}
	if (text.length > MAX_SOURCE_LENGTH) {
		return {
			kind: 'error',
			message: t('error.svgTooLarge', { limit: MAX_SOURCE_LENGTH }),
		};
	}

	const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
	const docEl = parsed.documentElement;
	if (!docEl || docEl.localName.toLowerCase() === 'parsererror') {
		return invalidSvg(describeParserError(docEl), source, text);
	}
	if (
		docEl.namespaceURI !== SVG_NS ||
		docEl.localName.toLowerCase() !== 'svg'
	) {
		return {
			kind: 'error',
			message: t('error.missingSvg'),
		};
	}

	// The workspace sanitizer (DOMPurify) removes the standard XSS vectors;
	// harden() below covers SVG-specific holes it leaves open.
	let fragment: DocumentFragment;
	try {
		const root = plainRoot(docEl);
		fragment = sanitizeHTMLToDom(
			new XMLSerializer().serializeToString(root),
		);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		return invalidSvg(message, source, text);
	}
	const sanitized = fragment.querySelector('svg');
	if (!sanitized) {
		return {
			kind: 'error',
			message: t('error.svgSanitized'),
		};
	}

	try {
		// A per-block attribute keeps <style> rules inside this diagram instead
		// of letting them restyle the whole app.
		const scope = `mf-svg-${++scopeCounter}`;
		harden(sanitized, `svg[data-mf-svg="${scope}"]`);
		sanitized.setAttribute('data-mf-svg', scope);
		return {
			kind: 'svg',
			template: sanitized,
			aspectRatio: readAspectRatio(sanitized),
		};
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		return invalidSvg(message, source, text);
	}
}

/** Builds an error result, mapping the parser position onto the source. */
function invalidSvg(
	detail: string,
	source: string,
	trimmed: string,
): PreparedSvg {
	const raw = extractErrorPosition(detail);
	const position = raw ? adjustForTrim(raw, source, trimmed) : null;
	return {
		kind: 'error',
		message: t('error.invalidSvg'),
		detail,
		line: position?.line,
		column: position?.column,
	};
}

/**
 * The HTML parser cannot handle a prefixed root like `<svg:svg>`; rebuild it
 * as a plain `<svg>` so the sanitizer and the DOM see a normal document.
 */
function plainRoot(docEl: Element): Element {
	if (docEl.nodeName.toLowerCase() === 'svg') {
		return docEl;
	}
	const plain = document.createElementNS(SVG_NS, 'svg');
	for (const attr of Array.from(docEl.attributes)) {
		plain.setAttribute(attr.name, attr.value);
	}
	while (docEl.firstChild) {
		plain.appendChild(docEl.firstChild);
	}
	return plain;
}

/**
 * Removes what remains dangerous or foreign in an SVG subtree: scripts,
 * embedded HTML (foreignObject and HTML elements inside title/desc, which
 * parse as HTML), event handler attributes, non-local references and CSS that
 * would load external resources.
 */
function harden(svg: SVGElement, scope: string): void {
	for (const node of Array.from(
		svg.querySelectorAll(BLOCKED_ELEMENTS.join(', ')),
	)) {
		node.remove();
	}
	// <desc>/<title> are HTML integration points: an <img> or <iframe> written
	// inside them becomes a real HTML element. Keep only SVG-namespace nodes.
	for (const el of Array.from(svg.querySelectorAll('*'))) {
		if (el.namespaceURI !== SVG_NS) {
			el.remove();
		}
	}

	for (const el of [svg, ...Array.from(svg.querySelectorAll('*'))]) {
		for (const attr of Array.from(el.attributes)) {
			const name = attr.name.toLowerCase();
			const localName = attr.localName.toLowerCase();
			if (
				name.startsWith('on') ||
				REMOTE_ATTRS.has(name) ||
				name === 'data-mf-svg'
			) {
				el.removeAttribute(attr.name);
				continue;
			}
			// xml:base would change what a local `#id` reference resolves to.
			if (localName === 'base' || name === 'xml:base') {
				el.removeAttribute(attr.name);
				continue;
			}
			// `localName` also catches any prefix bound to the xlink namespace;
			// the suffix check catches prefixes the serializer did not bind.
			if (localName === 'href' || name.endsWith(':href')) {
				if (!attr.value.trim().startsWith('#')) {
					el.removeAttribute(attr.name);
				}
				continue;
			}
			if (localName === 'style') {
				el.setAttribute('style', sanitizeCss(attr.value));
				continue;
			}
			// Presentation attributes can reference paint servers: keep only
			// local `url(#id)` references.
			if (/url\(/i.test(attr.value)) {
				el.setAttribute(attr.name, sanitizeCss(attr.value));
			}
		}
	}

	for (const style of Array.from(svg.querySelectorAll('style'))) {
		const scoped = scopeCss(style.textContent ?? '', scope);
		if (scoped === null) {
			style.remove();
		} else {
			style.textContent = scoped;
		}
	}
}

const CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
const CSS_RISKY_FN_RE = /(?:image-set|cross-fade)\s*\([^)]*\)/gi;

/**
 * CSS that may load resources: escapes are rejected outright (they are only
 * used to smuggle schemes), non-local url() targets and @import are removed.
 */
function sanitizeCss(css: string): string {
	if (css.includes('\\')) {
		return '';
	}
	return css
		.replace(CSS_URL_RE, (whole, double, single, bare) => {
			const target = String(double ?? single ?? bare ?? '').trim();
			return target.startsWith('#') ? whole : 'none';
		})
		.replace(/@import[^;]*;?/gi, '')
		.replace(CSS_RISKY_FN_RE, 'none');
}

interface CssRule {
	prelude: string;
	body: string;
}

/**
 * Splits a stylesheet into rules, skipping comments and strings. Statement
 * at-rules (`@charset "…";`, `@import …;`) are dropped. Returns null when a
 * comment or string is unterminated, so the caller can drop the sheet.
 */
function parseCssRules(css: string): CssRule[] | null {
	const rules: CssRule[] = [];
	let index = 0;
	while (index < css.length) {
		const { prelude, next, closed } = readPrelude(css, index);
		if (next === -1) {
			return null;
		}
		index = next;
		if (!closed) {
			break;
		}
		const open = index - 1;
		const close = findBlockEnd(css, open);
		if (close === -1) {
			return null;
		}
		rules.push({ prelude: prelude.trim(), body: css.slice(open + 1, close) });
		index = close + 1;
	}
	return rules;
}

/**
 * Reads up to the next `{`, dropping any statement at-rules (`;`-terminated)
 * on the way. `next` is the index after the stopping point, or -1 on an
 * unterminated comment/string. `closed` is false when the input ended.
 */
function readPrelude(
	css: string,
	start: number,
): { prelude: string; next: number; closed: boolean } {
	let prelude = '';
	let index = start;
	while (index < css.length) {
		const ch = css[index];
		if (ch === '/' && css[index + 1] === '*') {
			const end = css.indexOf('*/', index + 2);
			if (end === -1) {
				return { prelude, next: -1, closed: false };
			}
			index = end + 2;
			continue;
		}
		if (ch === '"' || ch === "'") {
			const end = skipString(css, index);
			if (end === -1) {
				return { prelude, next: -1, closed: false };
			}
			prelude += css.slice(index, end);
			index = end;
			continue;
		}
		if (ch === ';') {
			// Statement at-rule or stray semicolons: drop and restart.
			prelude = '';
			index++;
			continue;
		}
		if (ch === '}') {
			// Stray closing brace at this level: skip it.
			prelude = '';
			index++;
			continue;
		}
		if (ch === '{') {
			return { prelude, next: index + 1, closed: true };
		}
		prelude += ch;
		index++;
	}
	return { prelude, next: css.length, closed: false };
}

/** Index of the `}` matching the `{` at `open`, or -1. */
function findBlockEnd(css: string, open: number): number {
	let depth = 0;
	for (let i = open; i < css.length; i++) {
		const ch = css[i];
		if (ch === '/' && css[i + 1] === '*') {
			const end = css.indexOf('*/', i + 2);
			if (end === -1) {
				return -1;
			}
			i = end + 1;
			continue;
		}
		if (ch === '"' || ch === "'") {
			const end = skipString(css, i);
			if (end === -1) {
				return -1;
			}
			i = end - 1;
			continue;
		}
		if (ch === '{') {
			depth++;
		} else if (ch === '}') {
			depth--;
			if (depth === 0) {
				return i;
			}
		}
	}
	return -1;
}

/** Index just past the closing quote, or -1 when the string is unterminated. */
function skipString(css: string, start: number): number {
	const quote = css[start];
	for (let i = start + 1; i < css.length; i++) {
		if (css[i] === '\\') {
			i++;
			continue;
		}
		if (css[i] === quote) {
			return i + 1;
		}
	}
	return -1;
}

/**
 * Rewrites every rule so its selectors only match inside this diagram, and
 * drops at-rules that cannot be scoped. Returns null when the stylesheet is
 * malformed, so it can be dropped as a whole.
 */
function scopeCss(css: string, scope: string, depth = 0): string | null {
	if (css.includes('\\') || depth > MAX_CSS_DEPTH) {
		return null;
	}
	const rules = parseCssRules(css);
	if (!rules) {
		return null;
	}
	let output = '';
	for (const rule of rules) {
		const atRule = /^@([\w-]+)/.exec(rule.prelude);
		if (atRule) {
			if (KEPT_AT_RULES.has((atRule[1] ?? '').toLowerCase())) {
				const inner = scopeCss(rule.body, scope, depth + 1);
				if (inner === null) {
					return null;
				}
				output += `${rule.prelude}{${inner}}`;
			}
			continue;
		}
		const selectors = splitTopLevel(rule.prelude)
			.map((selector) => scopeSelector(selector, scope))
			.join(', ');
		if (!selectors) {
			continue;
		}
		output += `${selectors}{${sanitizeCss(rule.body)}}`;
	}
	return output;
}

/** Splits a selector list on commas that are not inside (), [], '' or "". */
function splitTopLevel(selectors: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < selectors.length; i++) {
		const ch = selectors[i];
		if (ch === '"' || ch === "'") {
			const end = skipString(selectors, i);
			i = (end === -1 ? selectors.length : end) - 1;
			continue;
		}
		if (ch === '(' || ch === '[') {
			depth++;
		} else if (ch === ')' || ch === ']') {
			depth = Math.max(0, depth - 1);
		} else if (ch === ',' && depth === 0) {
			parts.push(selectors.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(selectors.slice(start));
	return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

/** Prefixes one selector with the diagram scope; page-level roots map to it. */
function scopeSelector(selector: string, scope: string): string {
	const trimmed = selector.trim();
	const rootSelector = /^(?:svg|:root|html|body)\b/i;
	if (rootSelector.test(trimmed)) {
		return trimmed.replace(rootSelector, scope);
	}
	// Class/id/attribute/pseudo selectors can also target the root svg itself;
	// type selectors cannot be concatenated, so they keep the descendant form.
	if (/^[.#[:]/.test(trimmed)) {
		return `${scope} ${trimmed}, ${scope}${trimmed}`;
	}
	return `${scope} ${trimmed}`;
}

function readAspectRatio(svg: SVGElement): number | null {
	const viewBox = svg.getAttribute('viewBox');
	if (viewBox) {
		const parts = viewBox.trim().split(/[\s,]+/).map(Number);
		const width = parts[2];
		const height = parts[3];
		if (
			parts.length === 4 &&
			width !== undefined &&
			height !== undefined &&
			Number.isFinite(width) &&
			Number.isFinite(height) &&
			width > 0 &&
			height > 0
		) {
			return width / height;
		}
	}
	const width = parsePixelLength(svg.getAttribute('width'));
	const height = parsePixelLength(svg.getAttribute('height'));
	if (width !== null && height !== null && width > 0 && height > 0) {
		return width / height;
	}
	return null;
}

/** Accepts a plain number or a px length; percentages are not a real ratio. */
function parsePixelLength(value: string | null): number | null {
	const match = /^\s*(\d*\.?\d+)(?:px)?\s*$/i.exec(value ?? '');
	return match?.[1] === undefined ? null : Number(match[1]);
}

/** Pulls the readable part out of Chromium's parsererror document. */
function describeParserError(node: Element | null): string {
	const text = (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
	const core = text.split('Below is a rendering')[0]?.trim() ?? text;
	const match =
		/error on line \d+ at column \d+:[^,]*/i.exec(core) ??
		/error[^:]*:.*$/i.exec(core);
	const message = (match?.[0] ?? core).slice(0, 300).trim();
	return message || 'XML parse error';
}
