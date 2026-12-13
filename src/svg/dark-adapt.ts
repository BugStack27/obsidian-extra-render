import { getIsDark } from '../renderer/echarts-setup';
import {
	liftTextColor,
	resolveNoteBackground,
	type Rgba,
} from '../renderer/theme-adapt';

/**
 * Lifts text ink in an SVG authored against a light page so it stays readable
 * on the dark note background. Shape fills and strokes are untouched, so the
 * diagram's artwork and color coding keep their meaning.
 */
export function adaptSvgToDark(svg: SVGElement): void {
	if (!getIsDark()) {
		return;
	}
	const background = resolveNoteBackground();
	for (const el of Array.from(svg.querySelectorAll<SVGElement>('text, tspan'))) {
		adaptTextElement(el, background);
	}
}

function adaptTextElement(el: SVGElement, background: Rgba): void {
	const inline = el.style.fill;
	if (inline) {
		const lifted = liftTextColor(inline, background);
		if (lifted !== inline) {
			el.style.fill = lifted;
		}
		return;
	}

	const attribute = el.getAttribute('fill');
	if (attribute) {
		const lifted = liftTextColor(attribute, background);
		if (lifted !== attribute) {
			el.setAttribute('fill', lifted);
		}
		return;
	}

	// No explicit fill: the SVG default (black) or an inherited/CSS value.
	// The element is already in the document, so the computed style resolves.
	const computed = getComputedStyle(el).fill;
	const lifted = liftTextColor(computed, background);
	if (lifted !== computed) {
		el.setAttribute('fill', lifted);
	}
}
