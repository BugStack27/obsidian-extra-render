/** One image embed found in note markdown. Offsets are JS string offsets. */
export interface EmbedOccurrence {
	/** Offset of the leading `!`. */
	from: number;
	/** Offset right after the closing `]]` or `)`. */
	to: number;
	/** Link target without alias or subpath, e.g. `assets/chart.png`. */
	linktext: string;
	/** 0-based line index where the embed starts. */
	line: number;
}

const WIKI_EMBED = /!\[\[([^\]\n]+)\]\]/g;
const MARKDOWN_IMAGE = /!\[[^\]\n]*\]\(([^)\n]+)\)/g;
const REMOTE_TARGET = /^(?:https?:|data:|app:|blob:)/i;

/**
 * Finds wiki embeds (`![[a.png]]`, `![[a.png|300]]`) and Markdown image
 * embeds (`![alt](a.png)`) in reading order. Plain links without `!` and
 * remote targets are ignored.
 */
export function findEmbedOccurrences(text: string): EmbedOccurrence[] {
	const occurrences: EmbedOccurrence[] = [];
	const lineAt = (offset: number): number => {
		let line = 0;
		for (let index = 0; index < offset; index++) {
			if (text.charCodeAt(index) === 10) {
				line++;
			}
		}
		return line;
	};

	for (const match of text.matchAll(WIKI_EMBED)) {
		const start = match.index ?? 0;
		const inner = match[1] ?? '';
		const withoutAlias = inner.split('|', 1)[0] ?? '';
		const linktext = (withoutAlias.split('#', 1)[0] ?? '').trim();
		if (linktext === '' || REMOTE_TARGET.test(linktext)) {
			continue;
		}
		occurrences.push({
			from: start,
			to: start + match[0].length,
			linktext,
			line: lineAt(start),
		});
	}

	for (const match of text.matchAll(MARKDOWN_IMAGE)) {
		const start = match.index ?? 0;
		const raw = (match[1] ?? '').trim();
		const target = raw.startsWith('<')
			? extractAngleTarget(raw)
			: (raw.split(/\s+/, 1)[0] ?? '');
		const linktext = (target.split('#', 1)[0] ?? '').trim();
		if (linktext === '' || REMOTE_TARGET.test(linktext)) {
			continue;
		}
		occurrences.push({
			from: start,
			to: start + match[0].length,
			linktext,
			line: lineAt(start),
		});
	}

	occurrences.sort((a, b) => a.from - b.from);
	return occurrences;
}

function extractAngleTarget(raw: string): string {
	const end = raw.indexOf('>');
	return end > 1 ? raw.slice(1, end) : raw.slice(1);
}

/** Picks the embed on `line`, or the closest one when none is exactly there. */
export function pickNearestOccurrence(
	occurrences: readonly EmbedOccurrence[],
	line: number,
): EmbedOccurrence | null {
	let best: EmbedOccurrence | null = null;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const occurrence of occurrences) {
		const distance = Math.abs(occurrence.line - line);
		if (distance < bestDistance) {
			best = occurrence;
			bestDistance = distance;
		}
	}
	return best;
}

/** Replaces one embed with the rebuilt fenced block. */
export function replaceOccurrence(
	text: string,
	occurrence: EmbedOccurrence,
	replacement: string,
): string {
	return (
		text.slice(0, occurrence.from) +
		replacement +
		text.slice(occurrence.to)
	);
}
