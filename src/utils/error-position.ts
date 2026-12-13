/** A 1-based position inside a source text. */
export interface SourcePosition {
	line: number;
	column?: number;
}

/** JSON5 reports "at 3:5"; the browser XML parser says "line 3 at column 5". */
const COLON_RE = /at (\d+):(\d+)/;
const LINE_COLUMN_RE = /line (\d+) at column (\d+)/i;

/** Pulls the position out of a parser message, or null when it has none. */
export function extractErrorPosition(message: string): SourcePosition | null {
	const match = COLON_RE.exec(message) ?? LINE_COLUMN_RE.exec(message);
	if (!match) {
		return null;
	}
	return { line: Number(match[1]), column: Number(match[2]) };
}

/**
 * Parsers see the trimmed fence body, so their line and column are relative
 * to it. This maps the position back onto the source as written, keeping the
 * reported location matching what the user sees in the block.
 */
export function adjustForTrim(
	position: SourcePosition,
	source: string,
	trimmed: string,
): SourcePosition {
	if (trimmed === '') {
		return position;
	}
	const start = source.indexOf(trimmed);
	if (start <= 0) {
		return position;
	}
	const before = source.slice(0, start);
	const lineOffset = before.split('\n').length - 1;
	const columnOffset = start - (before.lastIndexOf('\n') + 1);
	return {
		line: position.line + lineOffset,
		column:
			position.line === 1
				? (position.column ?? 1) + columnOffset
				: position.column,
	};
}
