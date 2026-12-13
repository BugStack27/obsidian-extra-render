/**
 * `id`s inside inline SVG are document-global. The same diagram rendered twice
 * (one note open in two panes, or two blocks with the same source) publishes
 * the same ids, and `url(#id)` binds to the first match in the document. When
 * that copy lives in a hidden pane, the visible copy's paint servers resolve
 * into a subtree that never gets painted: gradients and patterns silently turn
 * invisible while solid fills and strokes keep working.
 *
 * Giving every mounted copy its own ids makes each `url(#id)` bind inside its
 * own diagram, so panes can no longer steal each other's resources.
 */

let counter = 0;

/**
 * Renames every id in this diagram and rewrites the references that point at
 * them (`url(#id)`, `href="#id"`, `xlink:href="#id"` and `<style>` `#id`
 * selectors). Ids that are not referenced anywhere are renamed too, so a later
 * mount cannot collide on them.
 */
export function namespaceSvgIds(svg: SVGElement): void {
	const suffix = `mf${++counter}`;
	const map = new Map<string, string>();

	const rootId = svg.getAttribute('id');
	if (rootId) {
		const next = withSuffix(rootId, suffix);
		map.set(rootId, next);
		svg.setAttribute('id', next);
	}

	for (const el of Array.from(svg.querySelectorAll('[id]'))) {
		const current = el.getAttribute('id');
		if (!current) {
			continue;
		}
		const next = withSuffix(current, suffix);
		map.set(current, next);
		el.setAttribute('id', next);
	}

	if (map.size === 0) {
		return;
	}

	const rewrite = (value: string): string =>
		value.replace(/#([\w:.-]+)/g, (whole, id: string) => {
			const next = map.get(id);
			return next === undefined ? whole : `#${next}`;
		});

	for (const el of [svg, ...Array.from(svg.querySelectorAll('*'))]) {
		for (const attr of Array.from(el.attributes)) {
			if (!attr.value.includes('#')) {
				continue;
			}
			const next = rewrite(attr.value);
			if (next !== attr.value) {
				el.setAttribute(attr.name, next);
			}
		}
	}

	// <style> bodies carry `#id` selectors; Obsidian's sanitizer drops them, but
	// a diagram authored with them still needs consistent names.
	for (const style of Array.from(svg.querySelectorAll('style'))) {
		style.textContent = rewrite(style.textContent ?? '');
	}
}

function withSuffix(id: string, suffix: string): string {
	return `${id}-${suffix}`;
}
