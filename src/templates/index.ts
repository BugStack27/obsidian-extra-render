import type { ChartFamily, ChartTemplate, Localized } from './types';
import { BASIC_TEMPLATES } from './basic';
import { COMBO_TEMPLATES } from './combo';
import { STAT_TEMPLATES } from './stat';
import { RELATIONAL_TEMPLATES } from './relational';

export interface ChartFamilyInfo {
	id: ChartFamily;
	name: Localized;
}

/** Display order of the gallery groups. */
export const FAMILIES: readonly ChartFamilyInfo[] = [
	{ id: 'basic', name: { en: 'Basic', zh: '基础' } },
	{ id: 'combo', name: { en: 'Combination', zh: '组合' } },
	{ id: 'stat', name: { en: 'Statistical', zh: '统计' } },
	{ id: 'relational', name: { en: 'Relational & hierarchy', zh: '关系与层级' } },
];

/** Every template, in gallery order. */
export const CHART_TEMPLATES: readonly ChartTemplate[] = [
	...BASIC_TEMPLATES,
	...COMBO_TEMPLATES,
	...STAT_TEMPLATES,
	...RELATIONAL_TEMPLATES,
];

export type { ChartFamily, ChartTemplate, Localized };
