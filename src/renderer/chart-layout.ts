import type { EChartsOption } from 'echarts';

/**
 * ECharts reserves `left/right 10%` and `top/bottom 60px` by default, which
 * leaves a wide empty band between the axis labels and the bottom of the
 * canvas — it reads as a gap before whatever sits under the block (a caption).
 * Most notes are authored without a `grid`, so a tighter default is applied
 * unless the option brings its own.
 */

const PADDING = 8;
/** Room for the default top-left title. */
const TITLE_TOP = 48;
/** Room for a legend pushed to the bottom edge. */
const BOTTOM_LEGEND = 40;
/** Room for a dataZoom slider, which is drawn below the grid. */
const SLIDER_BOTTOM = 52;

/**
 * Returns the option with a compact `grid`, or unchanged when it has one.
 * Timeline options keep their layout in `baseOption`/`options`, so injecting a
 * top-level grid there would not apply to the rendered chart.
 */
export function withDefaultGrid(option: EChartsOption): EChartsOption {
	if (option.grid || option.baseOption) {
		return option;
	}
	const grid: Record<string, number | boolean> = {
		left: 12,
		right: 16,
		top: 12,
		bottom: PADDING,
		containLabel: true,
	};
	if (option.title) {
		grid.top = TITLE_TOP;
	}
	if (hasBottomLegend(option.legend)) {
		grid.bottom = BOTTOM_LEGEND;
	}
	if (hasSlider(option.dataZoom)) {
		grid.bottom = Math.max(Number(grid.bottom), SLIDER_BOTTOM);
	}
	return { ...option, grid };
}

function components(value: unknown): Record<string, unknown>[] {
	if (Array.isArray(value)) {
		return value.filter(
			(item): item is Record<string, unknown> =>
				typeof item === 'object' && item !== null,
		);
	}
	return typeof value === 'object' && value !== null
		? [value as Record<string, unknown>]
		: [];
}

function hasBottomLegend(legend: unknown): boolean {
	return components(legend).some(
		(item) => item.bottom !== undefined && item.show !== false,
	);
}

function hasSlider(dataZoom: unknown): boolean {
	return components(dataZoom).some((item) => item.type === 'slider');
}
