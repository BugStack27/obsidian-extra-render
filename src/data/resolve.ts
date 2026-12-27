import { App, TFile } from 'obsidian';
import { t } from '../i18n';
import { decodeText, detectDelimiter, parseDelimited } from './csv';
import {
	findFencedBlockById,
	parseDelimitedBlock,
	parseMarkdownTable,
	sliceTableById,
	type FencedBlockText,
} from './table-block';
import { convertRows, inferColumnTypes, isJagged } from './columns';
import type { DataColumn, DataResult, DataTable } from './types';

/** Files above this size are refused; parsing them would stall the editor. */
export const MAX_DATA_BYTES = 5 * 1024 * 1024;
/** Rows above this count are refused for the same reason. */
export const MAX_DATA_ROWS = 100_000;
/** Resolved sources kept in memory; entries key off the file's mtime. */
const CACHE_LIMIT = 32;

/** Extensions a `data=` file may have; also used by the source picker. */
export const DATA_SOURCE_EXTENSIONS = new Set([
	'csv',
	'tsv',
	'txt',
	'json',
]);

/**
 * Turns a `data=` fence param into a table of typed columns.
 *
 * Two forms are accepted: a file in the vault (`data=sales.csv`) and a table
 * inside the current note addressed by its block id (`data=#^tbl-a1b2`). Both
 * are read as source text, never as rendered DOM.
 */
export class DataResolver {
	private readonly cache = new Map<string, DataResult>();
	/**
	 * Editor buffer text per note path. Present only while a note is open in an
	 * editor: the file on disk and the metadata cache both lag behind typing,
	 * and a chart that reads a table needs the text the person can actually see.
	 */
	private readonly overlays = new Map<string, string>();

	constructor(private readonly app: App) {}

	/**
	 * Records the live buffer of a note. Invalidates that note's cached tables
	 * so the next render re-reads them from the text just typed.
	 */
	setOverlay(path: string, text: string): void {
		if (this.overlays.get(path) === text) {
			return;
		}
		this.overlays.set(path, text);
		this.invalidate(path);
	}

	/** Drops the buffer, falling back to the file on disk. */
	clearOverlay(path: string): void {
		if (this.overlays.delete(path)) {
			this.invalidate(path);
		}
	}

	/** Drops every cached source; used when a referenced file changes. */
	clear(): void {
		this.cache.clear();
		this.overlays.clear();
	}

	/** Drops cached entries derived from one vault path. */
	invalidate(path: string): void {
		const prefix = `${path}@`;
		for (const key of [...this.cache.keys()]) {
			if (key.startsWith(prefix)) {
				this.cache.delete(key);
			}
		}
	}

	async resolve(spec: string, sourcePath: string): Promise<DataResult> {
		const target = spec.trim();
		if (target === '') {
			return { ok: false, error: t('error.dataEmpty') };
		}
		if (target.startsWith('#')) {
			return this.resolveBlock(target, sourcePath);
		}
		return this.resolveFile(target, sourcePath);
	}

	private async resolveFile(spec: string, sourcePath: string): Promise<DataResult> {
		if (/^[a-z][a-z0-9+.-]*:\/\//i.test(spec) || spec.startsWith('//')) {
			return { ok: false, error: t('error.dataRemote') };
		}
		if (spec.startsWith('/') || /^[A-Za-z]:/.test(spec)) {
			return { ok: false, error: t('error.dataAbsolute') };
		}
		if (spec.split(/[\\/]/).includes('..')) {
			return { ok: false, error: t('error.dataAbsolute') };
		}
		if (sourcePath === '') {
			return { ok: false, error: t('error.dataNoNotePath') };
		}

		const file = this.app.metadataCache.getFirstLinkpathDest(spec, sourcePath);
		if (!file) {
			return { ok: false, error: t('error.dataFileMissing', { spec }) };
		}
		const extension = file.extension.toLowerCase();
		if (!DATA_SOURCE_EXTENSIONS.has(extension)) {
			return {
				ok: false,
				error: t('error.dataUnsupportedType', {
					ext: file.extension,
					list: [...DATA_SOURCE_EXTENSIONS].join(', '),
				}),
			};
		}
		if (file.stat.size > MAX_DATA_BYTES) {
			return {
				ok: false,
				error: t('error.dataTooLarge', {
					size: formatSize(file.stat.size),
					limit: formatSize(MAX_DATA_BYTES),
				}),
			};
		}

		const key = `${file.path}@${file.stat.mtime}`;
		const cached = this.cache.get(key);
		if (cached) {
			return cached;
		}

		const bytes = await this.app.vault.readBinary(file);
		const result =
			extension === 'json'
				? this.buildFromJson(spec, bytes, file.path)
				: this.buildFromDelimited(spec, bytes, file.extension, file.path);
		this.remember(key, result);
		return result;
	}

	/**
	 * JSON sources accept the three shapes a person or an agent actually
	 * writes: an array of objects (keys become columns), an array of arrays
	 * (first row becomes the header when it is all text), and an explicit
	 * `{ columns, rows }`. Anything else is refused rather than guessed at.
	 */
	private buildFromJson(
		spec: string,
		bytes: ArrayBuffer,
		resolvedPath: string,
	): DataResult {
		const { text, encoding } = decodeText(bytes);
		if (text.trim() === '') {
			return { ok: false, error: t('error.dataEmpty') };
		}

		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			return { ok: false, error: t('error.dataInvalidJson', { detail }) };
		}

		const grid = jsonToGrid(parsed);
		if (!grid) {
			return { ok: false, error: t('error.dataJsonShape') };
		}
		if (grid.rows.length === 0) {
			return { ok: false, error: t('error.dataNoRows') };
		}

		return this.buildTable(spec, 'csv', resolvedPath, grid.header, grid.rows, [
			t('data.noteEncoding', { encoding }),
			t('data.noteJson'),
		]);
	}

	private buildFromDelimited(
		spec: string,
		bytes: ArrayBuffer,
		extension: string,
		resolvedPath: string,
	): DataResult {
		const { text, encoding } = decodeText(bytes);
		if (text.trim() === '') {
			return { ok: false, error: t('error.dataEmpty') };
		}

		const delimiter =
			extension.toLowerCase() === 'tsv' ? '\t' : detectDelimiter(text);
		const grid = parseDelimited(text, delimiter);
		if (grid.length === 0) {
			return { ok: false, error: t('error.dataEmpty') };
		}

		const header = (grid[0] ?? []).map((cell, index) =>
			cell.trim() === '' ? `column ${index + 1}` : cell.trim(),
		);
		if (grid.length === 1) {
			return { ok: false, error: t('error.dataNoRows') };
		}

		const notes = [
			t('data.noteEncoding', { encoding }),
			t('data.noteDelimiter', { delimiter: printableDelimiter(delimiter) }),
		];
		// One column from a file that visibly separates values means the
		// delimiter or the encoding is wrong, not that the data is one column.
		if (header.length === 1 && !/[,\t;]/.test(text.slice(0, 4096))) {
			return { ok: false, error: t('error.dataDelimiterSuspect') };
		}

		return this.buildTable(spec, 'csv', resolvedPath, header, grid.slice(1), notes);
	}

	private async resolveBlock(
		spec: string,
		sourcePath: string,
	): Promise<DataResult> {
		if (!spec.startsWith('#^')) {
			return { ok: false, error: t('error.dataBlockForm') };
		}
		if (sourcePath === '') {
			return { ok: false, error: t('error.dataNoNotePath') };
		}
		const note = this.app.vault.getAbstractFileByPath(sourcePath);
		if (!(note instanceof TFile)) {
			return { ok: false, error: t('error.dataNoNotePath') };
		}

		const id = spec.slice(2);
		const key = `${note.path}@${note.stat.mtime}#${id}`;
		const cached = this.cache.get(key);
		if (cached) {
			return cached;
		}

		// Locate the block from the text itself, never from cached offsets: the
		// metadata cache lags behind edits, and a stale range can cut a table in
		// half ("not a Markdown table") while the note itself is fine. The live
		// editor buffer is preferred because it is ahead of even the file.
		const live = this.overlays.get(note.path);
		const text = live ?? (await this.app.vault.read(note));
		let slice: string | null = null;
		const fenced: FencedBlockText | null = findFencedBlockById(text, id);
		if (fenced === null) {
			slice = sliceTableById(text, id);
			if (slice === null) {
				const known = this.app.metadataCache.getFileCache(note)?.blocks?.[id];
				return {
					ok: false,
					error: t(known ? 'error.dataBlockNotTable' : 'error.dataBlockMissing', {
						id,
					}),
				};
			}
		}

		if (fenced !== null) {
			if (fenced.language !== 'csv') {
				return { ok: false, error: t('error.dataBlockNotCsv', { id }) };
			}
			const csvTable = parseDelimitedBlock(fenced.body);
			if (!csvTable) {
				return { ok: false, error: t('error.dataBlockNotCsv', { id }) };
			}
			const result = this.buildTable(
				spec,
				'block',
				note.path,
				csvTable.header,
				csvTable.rows,
				[t('data.noteBlockId', { id }), t('data.noteCsvBlock')],
			);
			this.remember(key, result);
			return result;
		}

		if (slice === null) {
			return { ok: false, error: t('error.dataBlockMissing', { id }) };
		}
		const table = parseMarkdownTable(slice);
		if (!table) {
			return { ok: false, error: t('error.dataBlockNotTable', { id }) };
		}
		if (table.rows.length === 0) {
			return { ok: false, error: t('error.dataNoRows') };
		}

		const result = this.buildTable(
			spec,
			'block',
			note.path,
			table.header,
			table.rows,
			[t('data.noteBlockId', { id })],
		);
		this.remember(key, result);
		return result;
	}

	/** Infers each column's type, converts cells and collects bad ones. */
	private buildTable(
		spec: string,
		kind: 'csv' | 'block',
		resolvedPath: string,
		header: string[],
		rawRows: string[][],
		notes: string[],
	): DataResult {
		if (rawRows.length > MAX_DATA_ROWS) {
			return {
				ok: false,
				error: t('error.dataTooManyRows', {
					rows: rawRows.length,
					limit: MAX_DATA_ROWS,
				}),
			};
		}

		const types = inferColumnTypes(header, rawRows);
		const { rows, warnings } = convertRows(header, rawRows, types);

		if (isJagged(header, rawRows)) {
			notes.push(t('data.noteJagged'));
		}

		const columns: DataColumn[] = header.map((name, index) => ({
			name,
			type: types[index] ?? 'string',
		}));

		const table: DataTable = {
			source: spec,
			resolvedPath,
			kind,
			columns,
			rows,
			warnings,
			notes,
		};
		return { ok: true, table };
	}

	private remember(key: string, result: DataResult): void {
		if (this.cache.size >= CACHE_LIMIT) {
			const oldest = this.cache.keys().next().value;
			if (oldest !== undefined) {
				this.cache.delete(oldest);
			}
		}
		this.cache.set(key, result);
	}
}

function printableDelimiter(delimiter: string): string {
	if (delimiter === '\t') {
		return 'Tab';
	}
	if (delimiter === ';') {
		return ';';
	}
	return ',';
}

interface Grid {
	header: string[];
	rows: string[][];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Turns one JSON value into the raw cell text the type inference expects. */
function cellToString(value: unknown): string {
	if (value === null || value === undefined) {
		return '';
	}
	if (typeof value === 'string') {
		return value;
	}
	if (typeof value === 'number' || typeof value === 'boolean') {
		return String(value);
	}
	return JSON.stringify(value);
}

/** Maps a parsed JSON document onto a header plus raw rows, or null. */
function jsonToGrid(value: unknown): Grid | null {
	if (isRecord(value) && Array.isArray(value.columns) && Array.isArray(value.rows)) {
		const header = value.columns.map((column) => String(column));
		const rows = value.rows
			.filter((row): row is unknown[] => Array.isArray(row))
			.map((row) => header.map((_, index) => cellToString(row[index])));
		return { header, rows };
	}

	if (!Array.isArray(value) || value.length === 0) {
		return null;
	}

	if (value.every(isRecord)) {
		// Array of objects: the union of keys, in first-seen order.
		const header: string[] = [];
		for (const item of value) {
			for (const key of Object.keys(item)) {
				if (!header.includes(key)) {
					header.push(key);
				}
			}
		}
		if (header.length === 0) {
			return null;
		}
		const rows = value.map((item) => header.map((key) => cellToString(item[key])));
		return { header, rows };
	}

	if (value.every(Array.isArray)) {
		const first = (value[0] ?? []) as unknown[];
		const isHeaderRow =
			first.length > 0 && first.every((cell) => typeof cell === 'string');
		if (isHeaderRow && value.length > 1) {
			const header = first.map((cell) => String(cell));
			const rows = value
				.slice(1)
				.map((row) => header.map((_, index) => cellToString((row as unknown[])[index])));
			return { header, rows };
		}
		// No usable header row: name the columns positionally.
		const width = Math.max(...value.map((row) => (row as unknown[]).length));
		const header = Array.from({ length: width }, (_, index) => `column ${index + 1}`);
		const rows = value.map((row) =>
			(row as unknown[]).map((cell) => cellToString(cell)),
		);
		return { header, rows };
	}

	return null;
}

function formatSize(bytes: number): string {
	if (bytes >= 1024 * 1024) {
		return `${Math.round(bytes / (1024 * 1024))} MB`;
	}
	return `${Math.round(bytes / 1024)} KB`;
}
