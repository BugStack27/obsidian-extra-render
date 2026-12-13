// Validates chart templates without a test framework: every template must
// carry both locales, parse as JSON5 and use only series types the plugin
// registers. Run with --strict to also require every family to have at least
// one template. Requires Node's built-in TypeScript type stripping (Node 23.6+).
import json5 from 'json5';
import { BASIC_TEMPLATES } from '../src/templates/basic.ts';
import { COMBO_TEMPLATES } from '../src/templates/combo.ts';
import { STAT_TEMPLATES } from '../src/templates/stat.ts';
import { RELATIONAL_TEMPLATES } from '../src/templates/relational.ts';

const FAMILIES = ['basic', 'combo', 'stat', 'relational'];

/** Series types registered in src/renderer/echarts-setup.ts. */
const SERIES_TYPES = new Set([
	'bar',
	'line',
	'lines',
	'pie',
	'scatter',
	'effectScatter',
	'gauge',
	'radar',
	'funnel',
	'heatmap',
	'candlestick',
	'boxplot',
	'treemap',
	'sunburst',
	'sankey',
	'graph',
	'tree',
]);

const templates = [
	...BASIC_TEMPLATES,
	...COMBO_TEMPLATES,
	...STAT_TEMPLATES,
	...RELATIONAL_TEMPLATES,
];
const strict = process.argv.includes('--strict');
const problems = [];
const ids = new Set();

/**
 * Shape checks for series whose rows carry more than plain values. A wrong
 * shape renders but lies (an impossible candlestick), so it fails the build.
 */
function rowProblems(series) {
	const found = [];
	if (series.type !== 'candlestick' && series.type !== 'boxplot') {
		return found;
	}
	const rows = Array.isArray(series.data) ? series.data : [];
	rows.forEach((row, index) => {
		const numbers =
			Array.isArray(row) && row.every((value) => typeof value === 'number');
		const okay =
			numbers &&
			(series.type === 'candlestick'
				? row.length === 4 &&
					row[2] <= Math.min(row[0], row[1]) &&
					row[3] >= Math.max(row[0], row[1])
				: row.length === 5 &&
					row.every((value, i) => i === 0 || row[i - 1] <= value));
		if (!okay) {
			found.push(
				series.type === 'candlestick'
					? `candlestick row ${index + 1} is not [open, close, low, high]`
					: `boxplot row ${index + 1} is not five ascending numbers`,
			);
		}
	});
	return found;
}

for (const template of templates) {
	if (ids.has(template.id)) {
		problems.push(`duplicate id "${template.id}"`);
	}
	ids.add(template.id);
	if (!FAMILIES.includes(template.family)) {
		problems.push(`${template.id}: unknown family "${template.family}"`);
	}
	for (const locale of ['en', 'zh']) {
		if (!template.name?.[locale]) {
			problems.push(`${template.id}: missing name.${locale}`);
		}
		if (!template.description?.[locale]) {
			problems.push(`${template.id}: missing description.${locale}`);
		}
		const source = template.source?.[locale];
		if (!source) {
			problems.push(`${template.id}: missing source.${locale}`);
			continue;
		}
		if (source.includes('```')) {
			problems.push(`${template.id}/${locale}: source contains a fence`);
		}
		let option;
		try {
			option = json5.parse(source);
		} catch (err) {
			problems.push(`${template.id}/${locale}: ${err.message}`);
			continue;
		}
		if (typeof option !== 'object' || option === null || Array.isArray(option)) {
			problems.push(`${template.id}/${locale}: option is not an object`);
			continue;
		}
		if (!Array.isArray(option.series) || option.series.length === 0) {
			problems.push(`${template.id}/${locale}: no series`);
			continue;
		}
		for (const series of option.series) {
			if (!series || !SERIES_TYPES.has(series.type)) {
				problems.push(
					`${template.id}/${locale}: unregistered series type "${series?.type}"`,
				);
				continue;
			}
			for (const problem of rowProblems(series)) {
				problems.push(`${template.id}/${locale}: ${problem}`);
			}
		}
	}
}

const counts = FAMILIES.map((family) => [
	family,
	templates.filter((template) => template.family === family).length,
]);
if (strict) {
	for (const [family, count] of counts) {
		if (count === 0) {
			problems.push(`family "${family}" has no templates`);
		}
	}
}

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(
	`OK: ${templates.length} templates · ${counts
		.map(([family, count]) => `${family}=${count}`)
		.join(' ')}`,
);
