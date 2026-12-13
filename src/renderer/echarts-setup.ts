import * as echarts from 'echarts/core';
import type { EChartsType } from 'echarts/core';
import { UniversalTransition } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import { ECHARTS_CHARTS, ECHARTS_COMPONENTS } from './echarts-registry';

echarts.use([
	...ECHARTS_CHARTS,
	...ECHARTS_COMPONENTS,
	UniversalTransition,
	CanvasRenderer,
]);

export function getIsDark(): boolean {
	return document.body.classList.contains('theme-dark');
}

/** Initializes a chart with an explicit theme, independent of the current one. */
export function initChartAs(el: HTMLElement, dark: boolean): EChartsType {
	return echarts.init(el, dark ? 'dark' : undefined);
}

export function initChart(el: HTMLElement): EChartsType {
	return initChartAs(el, getIsDark());
}
