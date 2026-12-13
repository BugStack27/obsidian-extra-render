// Smoke check for the components this plugin registers. Renders one option per
// component through ECharts' SVG server-side renderer and fails when a
// component was not registered (ECharts then logs "not imported") or when its
// output is missing. Requires Node's built-in TypeScript type stripping.
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import {
	ECHARTS_CHARTS,
	ECHARTS_COMPONENTS,
} from '../src/renderer/echarts-registry.ts';

echarts.use([...ECHARTS_CHARTS, ...ECHARTS_COMPONENTS, SVGRenderer]);

const problems = [];
const warnings = [];
const originalError = console.error;
const originalWarn = console.warn;
console.error = (...args) => {
	warnings.push(args.map(String).join(' '));
	originalError(...args);
};
console.warn = (...args) => {
	warnings.push(args.map(String).join(' '));
	originalWarn(...args);
};

function render(option) {
	const chart = echarts.init(null, null, {
		renderer: 'svg',
		ssr: true,
		width: 480,
		height: 320,
	});
	try {
		chart.setOption(option);
		return chart.renderToSVGString();
	} finally {
		chart.dispose();
	}
}

function check(name, option, assert) {
	let svg = '';
	try {
		svg = render(option);
	} catch (err) {
		problems.push(`${name}: threw ${err.message}`);
		return;
	}
	const failure = assert(svg);
	if (failure) {
		problems.push(`${name}: ${failure}`);
		return;
	}
	console.log(`OK: ${name}`);
}

check('baseline bar', {
	xAxis: { type: 'category', data: ['A', 'B'] },
	yAxis: {},
	series: [{ type: 'bar', data: [1, 2] }],
}, (svg) =>
	svg.includes('<svg') ? null : 'no svg output',
);

check('timeline', {
	baseOption: {
		timeline: { data: ['2023', '2024'] },
		xAxis: { type: 'category', data: ['A', 'B'] },
		yAxis: {},
		series: [{ type: 'bar', data: [1, 2] }],
	},
	options: [
		{ series: [{ data: [2, 3] }] },
		{ series: [{ data: [3, 4] }] },
	],
}, (svg) =>
	svg.includes('2023') ? null : 'timeline control text missing',
);

check('calendar', {
	visualMap: { show: false, min: 0, max: 10 },
	calendar: { range: '2024-01' },
	series: [
		{
			type: 'heatmap',
			coordinateSystem: 'calendar',
			data: [
				['2024-01-01', 5],
				['2024-01-02', 8],
				['2024-01-03', 3],
			],
		},
	],
}, (svg) =>
	svg.includes('<rect') ? null : 'calendar cells missing',
);

check('polar', {
	polar: {},
	angleAxis: { type: 'category', data: ['A', 'B', 'C'] },
	radiusAxis: {},
	series: [
		{ type: 'bar', coordinateSystem: 'polar', data: [1, 2, 3] },
	],
}, (svg) =>
	svg.includes('<path') || svg.includes('<rect')
		? null
		: 'polar bars missing',
);

check('graphic', {
	xAxis: { show: false },
	yAxis: { show: false },
	series: [{ type: 'line', data: [1] }],
	graphic: [
		{
			type: 'text',
			left: 10,
			top: 10,
			style: { text: 'graphic-ok', fontSize: 14 },
		},
	],
}, (svg) =>
	svg.includes('graphic-ok') ? null : 'graphic text missing',
);

check('brush', {
	xAxis: { type: 'category', data: ['A', 'B', 'C'] },
	yAxis: {},
	brush: { xAxisIndex: 0, outOfBrush: { colorAlpha: 0.1 } },
	series: [{ type: 'line', data: [1, 2, 3] }],
}, (svg) =>
	svg.includes('<svg') ? null : 'no svg output',
);

console.error = originalError;
console.warn = originalWarn;
const importedWarning = warnings.find((line) => /not imported/i.test(line));
if (importedWarning) {
	problems.push(`registration warning: ${importedWarning}`);
}

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log('OK: timeline calendar polar graphic brush');
