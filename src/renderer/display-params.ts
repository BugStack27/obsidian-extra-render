/**
 * Applies the fence-level display switches (legend / data labels / zoom
 * slider) on top of the authored option. Kept pure so the offline check can
 * exercise the merge rules without a browser.
 */

import type { EChartsOption } from 'echarts';
import type { FenceParams } from '../utils/fence-params';

/** Maps a legend option in object or array form and sets `show`. */
function withShow(value: unknown, show: boolean): unknown {
	const items: unknown[] = Array.isArray(value) ? value : [value];
	const next: unknown[] = items.map((item) =>
		item !== null && typeof item === 'object'
			? { ...(item as Record<string, unknown>), show }
			: item,
	);
	return Array.isArray(value) ? next : next[0];
}

export function applyDisplayParams(
	option: EChartsOption,
	params: FenceParams,
): EChartsOption {
	let result: EChartsOption = option;

	if (params.legend === 'off' && option.legend !== undefined) {
		result = {
			...result,
			legend: withShow(option.legend, false) as EChartsOption['legend'],
		};
	}

	if (params.labels === 'on' && option.series != null) {
		const series = Array.isArray(option.series)
			? option.series
			: [option.series];
		const labelled = series.map((entry) => {
			if (entry === null || typeof entry !== 'object') {
				return entry;
			}
			const item = entry as Record<string, unknown>;
			const label =
				item.label !== null && typeof item.label === 'object'
					? (item.label as Record<string, unknown>)
					: {};
			return { ...item, label: { ...label, show: true } };
		});
		result = {
			...result,
			series: Array.isArray(option.series) ? labelled : labelled[0],
		};
	}

	// An option that already defines its own zoom keeps it untouched; the
	// switch only adds the pair a block would otherwise have to write by hand.
	if (params.zoom === 'slider' && option.dataZoom == null) {
		result = {
			...result,
			dataZoom: [
				{ type: 'inside' },
				{ type: 'slider', start: 0, end: 100 },
			] as EChartsOption['dataZoom'],
		};
	}

	return result;
}
