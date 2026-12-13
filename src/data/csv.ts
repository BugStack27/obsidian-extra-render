/**
 * Delimiter-separated text parsing for `data=` sources.
 *
 * Everything here is pure data handling: no evaluation, no network access.
 * The parser follows RFC 4180 closely enough for spreadsheet exports, and
 * deliberately avoids guessing at ambiguous numeric formats (see `parse`).
 */

export interface DecodedText {
	text: string;
	encoding: 'utf-8' | 'gb18030';
}

/**
 * Decodes a file's bytes. UTF-8 is tried strictly first, because silent
 * replacement characters are far worse than one more attempt: spreadsheet
 * exports on Chinese Windows are frequently GBK, which is not valid UTF-8.
 */
export function decodeText(bytes: ArrayBuffer): DecodedText {
	const view = new Uint8Array(bytes);
	// UTF-8 BOM: strip it, otherwise the first header cell keeps a stray glyph.
	if (view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf) {
		return {
			text: new TextDecoder('utf-8').decode(view.subarray(3)),
			encoding: 'utf-8',
		};
	}
	try {
		return {
			text: new TextDecoder('utf-8', { fatal: true }).decode(view),
			encoding: 'utf-8',
		};
	} catch {
		// Not UTF-8; fall through to the legacy Chinese encoding.
	}
	try {
		return {
			text: new TextDecoder('gb18030').decode(view),
			encoding: 'gb18030',
		};
	} catch {
		return { text: new TextDecoder('utf-8').decode(view), encoding: 'utf-8' };
	}
}

const CANDIDATES = [',', '\t', ';'] as const;

/**
 * Picks the delimiter by counting candidates outside quotes on the first few
 * lines and preferring the one that splits every line into the same number of
 * fields. Ties fall back to the comma, which is the common case.
 */
export function detectDelimiter(text: string): string {
	const lines = text
		.split(/\r?\n/)
		.slice(0, 8)
		.filter((line) => line.trim() !== '');
	if (lines.length === 0) {
		return ',';
	}

	let best: string = ',';
	let bestScore = 0;
	for (const candidate of CANDIDATES) {
		const counts = lines.map((line) => countOutsideQuotes(line, candidate));
		const min = Math.min(...counts);
		if (min <= 0) {
			continue;
		}
		// A consistently repeated count is strong evidence; an inconsistent one
		// only wins when nothing better shows up.
		const consistent = counts.every((count) => count === min);
		const score = consistent ? min * 100 : min;
		if (score > bestScore) {
			bestScore = score;
			best = candidate;
		}
	}
	return best;
}

function countOutsideQuotes(line: string, delimiter: string): number {
	let count = 0;
	let inQuotes = false;
	for (let index = 0; index < line.length; index++) {
		const char = line[index];
		if (char === '"') {
			if (inQuotes && line[index + 1] === '"') {
				index++;
				continue;
			}
			inQuotes = !inQuotes;
			continue;
		}
		if (!inQuotes && char === delimiter) {
			count++;
		}
	}
	return count;
}

/** Splits text into rows of raw string fields, honouring quoted fields. */
export function parseDelimited(text: string, delimiter: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let inQuotes = false;
	let index = 0;

	while (index < text.length) {
		const char = text[index] ?? '';

		if (inQuotes) {
			if (char === '"') {
				if (text[index + 1] === '"') {
					field += '"';
					index += 2;
					continue;
				}
				inQuotes = false;
				index++;
				continue;
			}
			field += char;
			index++;
			continue;
		}

		if (char === '"' && field === '') {
			inQuotes = true;
			index++;
			continue;
		}
		if (char === delimiter) {
			row.push(field);
			field = '';
			index++;
			continue;
		}
		if (char === '\r' || char === '\n') {
			// Treat CRLF as one break; a lone CR still ends the row.
			if (char === '\r' && text[index + 1] === '\n') {
				index++;
			}
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
			index++;
			continue;
		}

		field += char;
		index++;
	}

	if (field !== '' || row.length > 0) {
		row.push(field);
		rows.push(row);
	}
	return rows;
}

/**
 * Drops blank lines while keeping delimiter-only rows: `,,` is a valid header
 * with three empty cells, but `''` is just a blank line.
 */
export function dropBlankRows(rows: string[][]): string[][] {
	return rows.filter(
		(row) => row.length > 1 || row.some((cell) => cell.trim() !== ''),
	);
}

/**
 * A number that needs no interpretation: optional sign, digits, optional
 * exponent. Anything else (percent, currency, parenthesis negatives, European
 * decimal commas) is left as written rather than guessed at.
 */
const PLAIN_NUMBER = /^[-+]?(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?$/;

/** `1,234` / `1,234,567.8` — a comma used strictly as a thousands separator. */
const THOUSANDS_NUMBER = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/;

/** Leading currency or unit marks stripped before a numeric retry. */
const LEADING_MARKS = /^[¥$€£₩%]+/;

/** Trailing marks stripped before a numeric retry, e.g. `12%` or `5kg`. */
const TRAILING_PERCENT = /%$/;

/**
 * Converts a raw cell to a number when, and only when, the intent is
 * unambiguous. Percent signs are dropped without dividing by 100: chart axes
 * are usually labelled `%`, so scaling here would double-count the unit.
 */
export function toNumber(raw: string): number | null {
	const text = raw.trim();
	if (text === '') {
		return null;
	}
	if (PLAIN_NUMBER.test(text)) {
		return Number(text);
	}
	if (THOUSANDS_NUMBER.test(text)) {
		return Number(text.replace(/,/g, ''));
	}
	const stripped = text
		.replace(LEADING_MARKS, '')
		.replace(TRAILING_PERCENT, '')
		.trim();
	if (stripped !== text) {
		if (PLAIN_NUMBER.test(stripped)) {
			return Number(stripped);
		}
		if (THOUSANDS_NUMBER.test(stripped)) {
			return Number(stripped.replace(/,/g, ''));
		}
	}
	return null;
}

/** Values that mean "no reading", rendered as a gap rather than as zero. */
const NULLISH = new Set([
	'',
	'-',
	'--',
	'—',
	'n/a',
	'na',
	'null',
	'none',
	'nan',
	'#n/a',
]);

export function isNullish(raw: string): boolean {
	return NULLISH.has(raw.trim().toLowerCase());
}
