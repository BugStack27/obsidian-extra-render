/** Chart families shown as groups in the template gallery. */
export type ChartFamily =
	| 'basic'
	| 'combo'
	| 'stat'
	| 'relational'
	| 'custom';

/** A string with one variant per plugin language. */
export interface Localized {
	en: string;
	zh: string;
}

/**
 * One ready-to-run chart. The gallery inserts `source` verbatim as the body
 * of an `echarts` fence, so it must be valid JSON5 on its own.
 */
export interface ChartTemplate {
	id: string;
	family: ChartFamily;
	name: Localized;
	description: Localized;
	source: Localized;
}
