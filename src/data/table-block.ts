/**
 * Reads a Markdown table (GFM pipe table) out of note text.
 *
 * The block is located by its Obsidian block id, and the text is taken from
 * the note source rather than from the rendered DOM: the DOM may not exist
 * yet, may be decorated by another plugin, or may be collapsed.
 */

import { detectDelimiter, dropBlankRows, parseDelimited } from './csv.ts';

export interface ParsedTable {
	header: string[];
	rows: string[][];
}

/** Removes a trailing `^block-id`, which is part of the cached block range. */
function stripBlockId(line: string): string {
	if (/^\s*\^[A-Za-z0-9-]+\s*$/.test(line)) {
		return '';
	}
	return line.replace(/\s+\^[A-Za-z0-9-]+\s*$/, '');
}

/**
 * Splits one table line into cells. Leading and trailing pipes are dropped
 * before splitting, so an intentionally empty last cell (`| a |  |`) survives
 * as an empty cell instead of vanishing.
 */
function splitRow(line: string): string[] {
	let body = line.trim();
	if (body.startsWith('|')) {
		body = body.slice(1);
	}
	if (body.endsWith('|') && !body.endsWith('\\|')) {
		body = body.slice(0, -1);
	}

	const cells: string[] = [];
	let field = '';
	for (let index = 0; index < body.length; index++) {
		const char = body[index];
		if (char === '\\' && body[index + 1] === '|') {
			field += '|';
			index++;
			continue;
		}
		if (char === '|') {
			cells.push(field.trim());
			field = '';
			continue;
		}
		field += char;
	}
	cells.push(field.trim());
	return cells;
}

const DELIMITER_CELL = /^:?-+:?$/;

/**
 * Parses a GFM table. Returns null when the text is not a table, so the caller
 * can report "this block is not a table" instead of rendering an empty chart.
 */
export function parseMarkdownTable(text: string): ParsedTable | null {
	const lines = text
		.split(/\r?\n/)
		.map(stripBlockId)
		.filter((line) => line.trim() !== '');
	if (lines.length < 2) {
		return null;
	}

	const header = splitRow(lines[0] ?? '');
	const delimiter = splitRow(lines[1] ?? '');
	if (header.length === 0 || delimiter.length !== header.length) {
		return null;
	}
	if (!delimiter.every((cell) => DELIMITER_CELL.test(cell))) {
		return null;
	}

	const rows: string[][] = [];
	for (const line of lines.slice(2)) {
		const cells = splitRow(line);
		if (cells.length === 0) {
			continue;
		}
		rows.push(cells);
	}
	return { header, rows };
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds a table by its block id inside live editor text and returns just that
 * table.
 *
 * The cached block positions cannot be used here: while a note is being
 * edited, the cache is a save behind the buffer, so any inserted line shifts
 * every offset. Searching for the id and walking back over table rows derives
 * the range from the text itself, which is always current.
 */
/** One Markdown table located in editor text, with its block id when present. */
export interface TableRange {
	/** 0-based index of the header line. */
	startLine: number;
	/** 0-based index of the last table row. */
	endLine: number;
	/** `^id` attached to the table (own line or end of the last row), if any. */
	id: string | null;
	/** 0-based index of the id-only line below the table; null when absent. */
	idLine: number | null;
	table: ParsedTable;
}

/** What inserting a block id would change, without touching the text. */
export interface BlockIdPlan {
	id: string;
	/** 0-based line to insert at; -1 when the table already has an id. */
	insertLine: number;
	/** Text to place on `insertLine`; empty when the table already has an id. */
	insertText: string;
}

const TABLE_LINE = /^\s*\|/;
const ID_ONLY = /^\s*\^([A-Za-z0-9-]+)\s*$/;
const ID_TRAILING = /\s\^([A-Za-z0-9-]+)\s*$/;

function isTableLine(line: string | undefined): boolean {
	return TABLE_LINE.test(line ?? '');
}

/**
 * Whether `index` sits inside a fenced code block. A pipe table inside a
 * fence is source text, not a rendered table, so acting on it would split the
 * code block instead of adding a chart under a table.
 */
function insideFence(lines: readonly string[], index: number): boolean {
	let open: { char: string; length: number } | null = null;
	for (let cursor = 0; cursor <= index; cursor++) {
		const line = lines[cursor] ?? '';
		const match = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
		if (!match) {
			continue;
		}
		const fence = match[1] ?? '';
		const char = fence[0] ?? '`';
		const rest = (match[2] ?? '').trim();
		if (open === null) {
			open = { char, length: fence.length };
			continue;
		}
		if (char === open.char && fence.length >= open.length && rest === '') {
			open = null;
		}
	}
	return open !== null;
}

function collectBlockIds(text: string): Set<string> {
	const ids = new Set<string>();
	for (const match of text.matchAll(/(^|\s)\^([A-Za-z0-9-]+)\s*$/gm)) {
		const id = match[2];
		if (id) {
			ids.add(id);
		}
	}
	return ids;
}

/**
 * Finds the Markdown table the cursor is on. The cursor may sit on any table
 * line or on the `^id` line directly below it. Returns null for fenced code
 * and for anything that does not parse as a table.
 */
export function findTableAt(
	lines: readonly string[],
	lineIndex: number,
): TableRange | null {
	if (lineIndex < 0 || lineIndex >= lines.length) {
		return null;
	}
	const text = lines.map((line) => line.replace(/\r/g, ''));

	let anchor = lineIndex;
	let id: string | null = null;
	let idLine: number | null = null;
	const idOnly = ID_ONLY.exec(text[anchor] ?? '');
	if (idOnly && !isTableLine(text[anchor])) {
		id = idOnly[1] ?? null;
		idLine = lineIndex;
		anchor--;
	}
	if (anchor < 0 || !isTableLine(text[anchor])) {
		return null;
	}
	if (insideFence(text, anchor) || insideFence(text, lineIndex)) {
		return null;
	}

	let start = anchor;
	while (start > 0 && isTableLine(text[start - 1])) {
		start--;
	}
	let end = anchor;
	while (end + 1 < text.length && isTableLine(text[end + 1])) {
		end++;
	}

	if (id === null) {
		const nextId = ID_ONLY.exec(text[end + 1] ?? '');
		if (nextId && end + 1 < text.length) {
			id = nextId[1] ?? null;
			idLine = end + 1;
		} else {
			const trailing = ID_TRAILING.exec(text[end] ?? '');
			if (trailing) {
				id = trailing[1] ?? null;
			}
		}
	}

	const table = parseMarkdownTable(text.slice(start, end + 1).join('\n'));
	if (!table) {
		return null;
	}
	return { startLine: start, endLine: end, id, idLine, table };
}

/**
 * Plans the block id a chart from this table would reference. An existing id
 * is reused; otherwise a new `tbl-xxxxxx` is chosen away from every id already
 * present in the note, and the caller inserts it on the line right below the
 * table, where Obsidian attaches it to the table block.
 */
export function planBlockId(text: string, range: TableRange): BlockIdPlan {
	if (range.id !== null) {
		return { id: range.id, insertLine: -1, insertText: '' };
	}
	const id = generateBlockId(text);
	return { id, insertLine: range.endLine + 1, insertText: `^${id}` };
}

/** A fresh `tbl-xxxxxx` id that does not collide with any id in `text`. */
export function generateBlockId(text: string): string {
	const used = collectBlockIds(text);
	let id = '';
	do {
		id = `tbl-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
	} while (used.has(id));
	return id;
}

/** A fenced code block's language, body and attached block id. */
export interface FencedBlockText {
	language: string;
	body: string;
	id: string | null;
}

const FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*([^\s`]*)/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;

/**
 * Parses one fenced code block from the start of `text`. The slice handed in
 * by Obsidian's block cache starts at the fence; the id line after the closing
 * fence is included when present.
 */
export function parseFencedBlock(text: string): FencedBlockText | null {
	const lines = text.replace(/\r/g, '').split('\n');
	let start = 0;
	while (start < lines.length && (lines[start] ?? '').trim() === '') {
		start++;
	}
	const open = FENCE_OPEN.exec(lines[start] ?? '');
	if (!open) {
		return null;
	}
	const fence = open[1] ?? '';
	const char = fence[0] ?? '`';
	let end = -1;
	for (let index = start + 1; index < lines.length; index++) {
		const close = FENCE_CLOSE.exec(lines[index] ?? '');
		const closeFence = close?.[1] ?? '';
		if (
			close !== null &&
			(closeFence[0] ?? '') === char &&
			closeFence.length >= fence.length
		) {
			end = index;
			break;
		}
	}
	if (end < 0) {
		return null;
	}
	let id: string | null = null;
	const after = ID_ONLY.exec(lines[end + 1] ?? '');
	if (after) {
		id = after[1] ?? null;
	}
	return {
		language: (open[2] ?? '').toLowerCase(),
		body: lines.slice(start + 1, end).join('\n'),
		id,
	};
}

/**
 * Finds a fenced block by its block id inside note text. Used for live editor
 * buffers, where the metadata cache still points at the last saved version.
 */
export function findFencedBlockById(
	text: string,
	id: string,
): FencedBlockText | null {
	const lines = text.replace(/\r/g, '').split('\n');
	const marker = new RegExp(`^\\s*\\^${escapeRegExp(id)}\\s*$`);
	let idLine = -1;
	for (let index = lines.length - 1; index >= 0; index--) {
		if (marker.test(lines[index] ?? '')) {
			idLine = index;
			break;
		}
	}
	if (idLine < 1) {
		return null;
	}
	const close = FENCE_CLOSE.exec(lines[idLine - 1] ?? '');
	if (!close) {
		return null;
	}
	const fence = close[1] ?? '';
	const char = fence[0] ?? '`';
	for (let index = idLine - 2; index >= 0; index--) {
		const open = /^\s*(`{3,}|~{3,})(.*)$/.exec(lines[index] ?? '');
		if (!open) {
			continue;
		}
		const openFence = open[1] ?? '';
		if ((openFence[0] ?? '') !== char || openFence.length > fence.length) {
			continue;
		}
		return {
			language: (open[2] ?? '').trim().split(/\s+/, 1)[0]?.toLowerCase() ?? '',
			body: lines.slice(index + 1, idLine - 1).join('\n'),
			id,
		};
	}
	return null;
}

/** Parses a csv fenced block body into a table; header-only data is refused. */
export function parseDelimitedBlock(body: string): ParsedTable | null {
	const grid = dropBlankRows(
		parseDelimited(body, detectDelimiter(body)),
	);
	if (grid.length < 2) {
		return null;
	}
	const header = (grid[0] ?? []).map((cell, index) => {
		const name = cell.trim();
		return name === '' ? `column ${index + 1}` : name;
	});
	return { header, rows: grid.slice(1) };
}

export function sliceTableById(text: string, id: string): string | null {
	const lines = text.split(/\r?\n/);
	const marker = new RegExp(`(^|\\s)\\^${escapeRegExp(id)}\\s*$`);

	let end = -1;
	for (let index = lines.length - 1; index >= 0; index--) {
		if (marker.test(lines[index] ?? '')) {
			end = index;
			break;
		}
	}
	if (end < 0) {
		return null;
	}

	// The id may sit on its own line under the table, or at the end of the
	// last row.
	let start = end;
	if (!(lines[start] ?? '').trim().startsWith('|')) {
		start = end - 1;
	}
	if (start < 0 || !(lines[start] ?? '').trim().startsWith('|')) {
		return null;
	}
	while (start > 0 && (lines[start - 1] ?? '').trim().startsWith('|')) {
		start--;
	}

	return lines.slice(start, end + 1).join('\n');
}
