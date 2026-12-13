/** Column kinds an external data source is sampled down to. */
export type ColumnType = 'number' | 'string';

export interface DataColumn {
	name: string;
	type: ColumnType;
}

/** One cell that looked numeric in a numeric column but could not be parsed. */
export interface DataWarning {
	/** 1-based data row, excluding the header. */
	row: number;
	column: string;
	value: string;
}

/** A resolved external data source, ready to be injected into an option. */
export interface DataTable {
	/** What the fence line asked for, echoed back for diagnostics. */
	source: string;
	/** Vault path the source actually resolved to, for change tracking. */
	resolvedPath: string;
	/** `csv` for a file in the vault, `block` for a table inside a note. */
	kind: 'csv' | 'block';
	columns: DataColumn[];
	/** Cell values aligned with `columns`; numbers are already parsed. */
	rows: (string | number | null)[][];
	warnings: DataWarning[];
	/** Extra facts shown in the report: encoding, delimiter, row count… */
	notes: string[];
}

export type DataResult =
	| { ok: true; table: DataTable }
	| { ok: false; error: string };

/** Everything the data-mapping dialog shows for one block. */
export interface DataReport {
	/** The `data=` spec exactly as written on the fence line. */
	source: string;
	/** Null when the source could not be read or injected. */
	table: DataTable | null;
	/** Column names the option actually referenced through `@name`. */
	used: string[];
	/** Why the source or the injection failed, when it did. */
	error: string;
}

/**
 * Reads a `data=` source for one block. The note path is bound by the host, so
 * a block only has to pass the spec it was given.
 */
export interface DataAccess {
	resolve: (spec: string) => Promise<DataResult>;
	/** Vault path of the note that owns the block, for change tracking. */
	sourcePath: string;
}
