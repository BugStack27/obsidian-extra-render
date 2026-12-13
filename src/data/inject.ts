import { t } from '../i18n';
import type { DataTable } from './types';

export type InjectResult =
	| { ok: true; option: Record<string, unknown>; used: string[] }
	| {
			ok: false;
			error: string;
			/** Placeholder names (without `@`) that matched no column. */
			missing: string[];
	  };

const PLACEHOLDER = '@';

/**
 * The injection semantics: a placeholder is the whole string and starts with
 * `@`; `@@name` is an escaped literal, not a placeholder.
 */
function placeholderName(text: string): string | null {
	if (!text.startsWith(PLACEHOLDER) || text.length < 2) {
		return null;
	}
	if (text.startsWith('@@')) {
		return null;
	}
	return text.slice(1);
}

/**
 * Every placeholder referenced by the option, with the same walk (values and
 * keys) and whole-string semantics `injectColumns` uses. Lets the caller flag
 * an option that references columns while the fence line declares no `data=`.
 */
export function collectPlaceholders(
	option: Record<string, unknown>,
): string[] {
	const found = new Set<string>();
	const visit = (value: unknown): void => {
		if (typeof value === 'string') {
			const name = placeholderName(value);
			if (name !== null) {
				found.add(name);
			}
			return;
		}
		if (Array.isArray(value)) {
			for (const item of value) {
				visit(item);
			}
			return;
		}
		if (value !== null && typeof value === 'object') {
			for (const [key, inner] of Object.entries(value)) {
				const name = placeholderName(key);
				if (name !== null) {
					found.add(name);
				}
				visit(inner);
			}
		}
	};
	visit(option);
	return [...found];
}

/**
 * Replaces `@column` placeholders with that column's values.
 *
 * A placeholder is the *entire* string, so `"abc@x"` is left alone and `"@@x"`
 * becomes the literal `"@x"`. Anything that looks like a placeholder but names
 * no column is an error rather than a silent pass-through: ECharts would
 * otherwise receive the string `"@x"` as a data array and draw a blank chart
 * that looks like a successful render. An option that references no
 * placeholder at all is fine — inline data with a declared `data=` still
 * renders; the source just goes unused.
 */
export function injectColumns(
	option: Record<string, unknown>,
	table: DataTable,
): InjectResult {
	const index = new Map<string, number>();
	table.columns.forEach((column, position) => {
		index.set(column.name, position);
	});

	const used = new Set<string>();
	const missing = new Set<string>();

	/** Resolves one string, or returns it unchanged when it is not a placeholder. */
	const replace = (text: string): unknown => {
		if (!text.startsWith(PLACEHOLDER) || text.length < 2) {
			return text;
		}
		if (text.startsWith('@@')) {
			return text.slice(1);
		}
		const name = text.slice(1);
		const position = index.get(name);
		if (position === undefined) {
			missing.add(name);
			return text;
		}
		used.add(name);
		return columnValues(table, position);
	};

	const walk = (value: unknown): unknown => {
		if (typeof value === 'string') {
			return replace(value);
		}
		if (Array.isArray(value)) {
			return value.map(walk);
		}
		if (value !== null && typeof value === 'object') {
			const out: Record<string, unknown> = {};
			for (const [key, inner] of Object.entries(value)) {
				// Object keys can be placeholders too: some charts use a column
				// name as a dynamic key.
				out[String(replace(key))] = walk(inner);
			}
			return out;
		}
		return value;
	};

	const next = walk(option) as Record<string, unknown>;

	if (missing.size > 0) {
		return {
			ok: false,
			error: t('error.dataUnknownColumn', {
				names: [...missing].map((name) => `@${name}`).join(', '),
				available: table.columns.map((column) => column.name).join(', '),
				source: table.source,
			}),
			missing: [...missing],
		};
	}

	return { ok: true, option: next, used: [...used] };
}

function columnValues(table: DataTable, position: number): (string | number | null)[] {
	return table.rows.map((row) => row[position] ?? null);
}
