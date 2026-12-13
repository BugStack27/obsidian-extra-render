// Validates the display switch params and their option injection without a
// test framework. Requires Node's TypeScript type stripping.
import {
	mergeFenceParams,
	parseFenceParams,
	serializeFenceParams,
} from '../src/utils/fence-params.ts';
import { applyDisplayParams } from '../src/renderer/display-params.ts';
import { withDefaultGrid } from '../src/renderer/chart-layout.ts';

const problems = [];
let checks = 0;

function expect(name, actual, expected) {
	checks++;
	const got = JSON.stringify(actual);
	const want = JSON.stringify(expected);
	if (got !== want) {
		problems.push(`${name}: expected ${want}, got ${got}`);
	}
}

function expectTrue(name, actual, detail = '') {
	checks++;
	if (!actual) {
		problems.push(`${name}${detail ? `: ${detail}` : ''}`);
	}
}

// Parsing and serializing.
const defaults = parseFenceParams('echarts');
expect('default legend', defaults.legend, 'on');
expect('default labels', defaults.labels, 'off');
expect('default zoom', defaults.zoom, 'off');

const parsed = parseFenceParams('echarts legend=off labels=on zoom=slider');
expect('parsed switches', [parsed.legend, parsed.labels, parsed.zoom], [
	'off',
	'on',
	'slider',
]);

expect(
	'remove a token',
	serializeFenceParams('echarts width=600 legend=off', { legend: null }),
	'echarts width=600',
);
const serialized = serializeFenceParams('echarts', {
	legend: 'off',
	labels: 'on',
	zoom: 'slider',
});
expect('append tokens', serialized, 'echarts legend=off labels=on zoom=slider');
const reparsed = parseFenceParams(serialized);
expect('round trip', [reparsed.legend, reparsed.labels, reparsed.zoom], [
	'off',
	'on',
	'slider',
]);

expect(
	'unknown values are ignored',
	(() => {
		const params = parseFenceParams('echarts legend=on labels=off zoom=on');
		return [params.legend, params.labels, params.zoom];
	})(),
	['on', 'off', 'off'],
);

const merged = mergeFenceParams(parsed, { legend: null, labels: null, zoom: null });
expect('merge back to defaults', [merged.legend, merged.labels, merged.zoom], [
	'on',
	'off',
	'off',
]);

// Injection.
const defaultParams = parseFenceParams('echarts');
const baseOption = {
	legend: { bottom: 0 },
	xAxis: { type: 'category', data: ['a', 'b'] },
	yAxis: {},
	series: [
		{ type: 'bar', data: [1, 2], label: { position: 'top' } },
		{ type: 'line', data: [2, 3] },
	],
};
const before = JSON.stringify(baseOption);
expect(
	'defaults leave the option untouched',
	JSON.stringify(applyDisplayParams(baseOption, defaultParams)),
	before,
);
expect('input is not mutated', JSON.stringify(baseOption), before);

const legendOff = applyDisplayParams(
	baseOption,
	{ ...defaultParams, legend: 'off' },
);
expect('legend object hidden', legendOff.legend.show, false);
expect('legend keeps other keys', legendOff.legend.bottom, 0);

const legendArray = applyDisplayParams(
	{ ...baseOption, legend: [{ top: 0 }, { bottom: 0 }] },
	{ ...defaultParams, legend: 'off' },
);
expect('legend array hidden', legendArray.legend.map((item) => item.show), [
	false,
	false,
]);

const noLegend = applyDisplayParams(
	{ xAxis: {}, yAxis: {}, series: [] },
	{ ...defaultParams, legend: 'off' },
);
expectTrue('no legend is not invented', noLegend.legend === undefined);

const labelsOn = applyDisplayParams(
	baseOption,
	{ ...defaultParams, labels: 'on' },
);
expect('labels shown on every series', labelsOn.series.map((s) => s.label.show), [
	true,
	true,
]);
expect('existing label options kept', labelsOn.series[0].label.position, 'top');

const singleSeries = applyDisplayParams(
	{ series: { type: 'bar', data: [1], label: { color: '#333' } } },
	{ ...defaultParams, labels: 'on' },
);
expect('single-object series labelled', singleSeries.series.label, {
	color: '#333',
	show: true,
});

const nullSeries = applyDisplayParams(
	{ series: [null, { type: 'bar', data: [1] }] },
	{ ...defaultParams, labels: 'on' },
);
expect('null series entries survive', nullSeries.series, [
	null,
	{ type: 'bar', data: [1], label: { show: true } },
]);

const zoomOn = applyDisplayParams(baseOption, {
	...defaultParams,
	zoom: 'slider',
});
expect(
	'zoom pair added',
	zoomOn.dataZoom.map((item) => item.type),
	['inside', 'slider'],
);

const ownZoom = [{ type: 'slider', bottom: 8 }];
const zoomKept = applyDisplayParams(
	{ ...baseOption, dataZoom: ownZoom },
	{ ...defaultParams, zoom: 'slider' },
);
expect('own dataZoom untouched', zoomKept.dataZoom, ownZoom);

// The compact grid follows what is actually visible.
const hiddenLegend = withDefaultGrid({
	legend: { bottom: 0, show: false },
	xAxis: {},
	yAxis: {},
	series: [],
});
expect('hidden legend reserves no space', hiddenLegend.grid.bottom, 8);

const withZoom = withDefaultGrid(zoomOn);
expect('slider reserves bottom space', withZoom.grid.bottom, 52);

const timeline = {
	baseOption: { xAxis: {}, yAxis: {}, series: [] },
	options: [],
};
const timelineGrid = withDefaultGrid(timeline);
expectTrue(
	'timeline layout left alone',
	timelineGrid === timeline && timelineGrid.grid === undefined,
);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} display-param checks`);
