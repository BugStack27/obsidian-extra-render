/**
 * Every chart and component this plugin registers. Kept in its own module so
 * the SSR smoke check can reuse the exact same list without importing the
 * browser renderer setup.
 */

import {
	BarChart,
	BoxplotChart,
	CandlestickChart,
	EffectScatterChart,
	FunnelChart,
	GaugeChart,
	GraphChart,
	HeatmapChart,
	LineChart,
	LinesChart,
	PieChart,
	RadarChart,
	SankeyChart,
	ScatterChart,
	SunburstChart,
	TreeChart,
	TreemapChart,
} from 'echarts/charts';
import {
	AxisPointerComponent,
	BrushComponent,
	CalendarComponent,
	DataZoomComponent,
	DatasetComponent,
	GeoComponent,
	GraphicComponent,
	GridComponent,
	LegendComponent,
	MarkAreaComponent,
	MarkLineComponent,
	MarkPointComponent,
	PolarComponent,
	TimelineComponent,
	TitleComponent,
	ToolboxComponent,
	TooltipComponent,
	TransformComponent,
	VisualMapComponent,
} from 'echarts/components';

export const ECHARTS_CHARTS = [
	BarChart,
	BoxplotChart,
	CandlestickChart,
	EffectScatterChart,
	FunnelChart,
	GaugeChart,
	GraphChart,
	HeatmapChart,
	LineChart,
	LinesChart,
	PieChart,
	RadarChart,
	SankeyChart,
	ScatterChart,
	SunburstChart,
	TreeChart,
	TreemapChart,
];

export const ECHARTS_COMPONENTS = [
	AxisPointerComponent,
	BrushComponent,
	CalendarComponent,
	DataZoomComponent,
	DatasetComponent,
	GeoComponent,
	GraphicComponent,
	GridComponent,
	LegendComponent,
	MarkAreaComponent,
	MarkLineComponent,
	MarkPointComponent,
	PolarComponent,
	TimelineComponent,
	TitleComponent,
	ToolboxComponent,
	TooltipComponent,
	TransformComponent,
	VisualMapComponent,
];

/**
 * Option type names of the registrations above: `ECHARTS_SERIES_TYPES` and
 * the first 19 entries of `ECHARTS_COMPONENT_TYPES` share their order.
 * `universalTransition` is registered separately in `echarts-setup.ts` via
 * `UniversalTransition`. ECharts exports tree-shaking `install` functions
 * rather than metadata, so these names live beside the registrations as the
 * single source of truth for offline checks and the CLI `describeSyntax` tool.
 */
export const ECHARTS_SERIES_TYPES = [
	'bar', 'boxplot', 'candlestick', 'effectScatter', 'funnel', 'gauge',
	'graph', 'heatmap', 'line', 'lines', 'pie', 'radar', 'sankey', 'scatter',
	'sunburst', 'tree', 'treemap',
] as const;

export const ECHARTS_COMPONENT_TYPES = [
	'axisPointer', 'brush', 'calendar', 'dataZoom', 'dataset', 'geo',
	'graphic', 'grid', 'legend', 'markArea', 'markLine', 'markPoint', 'polar',
	'timeline', 'title', 'toolbox', 'tooltip', 'transform', 'visualMap',
	'universalTransition',
] as const;

/** Component option keys known to ECharts, registered or not. */
export const ECHARTS_KNOWN_COMPONENT_KEYS = [
	...ECHARTS_COMPONENT_TYPES,
	// Provided by GridComponent / PolarComponent.
	'xAxis', 'yAxis', 'radiusAxis', 'angleAxis',
	// Not registered by this plugin.
	'parallel', 'parallelAxis', 'single', 'singleAxis', 'aria',
] as const;
