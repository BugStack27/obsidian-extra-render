import {
	attachHoverCard,
	fillSourceCard,
	type HoverCardHandle,
} from './data-hover-card';

export type SourcePreviewHandle = HoverCardHandle;

/**
 * Hovering a `data=` reference shows what it resolves to — the same card the
 * `@name` hovers use, so one visual language covers every data preview in the
 * editor.
 */
export function attachSourcePreview(
	anchor: HTMLElement,
	spec: string,
	sourcePath: string,
): SourcePreviewHandle {
	return attachHoverCard(anchor, (card) =>
		fillSourceCard(card, spec, sourcePath),
	);
}
