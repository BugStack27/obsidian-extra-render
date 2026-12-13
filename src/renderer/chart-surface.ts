/**
 * Blends chart surfaces with the note while respecting authored colors.
 *
 * Two ECharts shapes paint their own background even when the chart sets
 * `backgroundColor: 'transparent'`:
 * - timeline options keep the theme background inside `baseOption`, so the
 *   top-level key is ignored;
 * - the dark theme gives calendar day cells a `#100C2A` fill, which shows as
 *   a dark rectangle on Obsidian themes with a different background.
 *
 * Pure: the offline check can exercise both transforms.
 */

import type { EChartsOption } from 'echarts';

function asRecord(value: unknown): Record<string, unknown> | null {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

/** Makes the chart canvas transparent unless the option paints its own. */
export function blendChartWithNote(option: EChartsOption): EChartsOption {
	const record = option as Record<string, unknown>;
	let next: Record<string, unknown> = record;
	if (record.backgroundColor === undefined) {
		next = { ...next, backgroundColor: 'transparent' };
	}
	const base = asRecord(record.baseOption);
	if (base !== null && base.backgroundColor === undefined) {
		next = {
			...next,
			baseOption: { ...base, backgroundColor: 'transparent' },
		};
	}
	return next;
}

/**
 * Calendar day cells follow the note background unless the author set their
 * own fill; the theme fill would otherwise read as a stray rectangle.
 */
export function blendCalendarCells(option: EChartsOption): EChartsOption {
	const calendars = option.calendar;
	if (calendars === undefined) {
		return option;
	}
	const items = Array.isArray(calendars) ? calendars : [calendars];
	let changed = false;
	const next = items.map((item) => {
		const record = asRecord(item);
		if (record === null) {
			return item;
		}
		const style = asRecord(record.itemStyle);
		if (style !== null && style.color !== undefined) {
			return item;
		}
		changed = true;
		return {
			...record,
			itemStyle: { ...(style ?? {}), color: 'transparent' },
		};
	});
	if (!changed) {
		return option;
	}
	return {
		...(option as Record<string, unknown>),
		calendar: Array.isArray(calendars) ? next : next[0],
	};
}

/** The two transforms every rendered chart and export goes through. */
export function prepareChartSurface(option: EChartsOption): EChartsOption {
	return blendChartWithNote(blendCalendarCells(option));
}
