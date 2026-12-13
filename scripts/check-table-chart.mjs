// Validates table locating, block-id planning and the table-to-chart
// generator without a test framework. Requires Node's TypeScript type
// stripping.
import json5 from 'json5';
import {
	findTableAt,
	parseDelimitedBlock,
	planBlockId,
} from '../src/data/table-block.ts';
import {
	buildChartBlock,
	buildFromTable,
	planChartBlockInsertion,
} from '../src/templates/from-table.ts';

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

const tableLines = [
	'前言',
	'| 月份 | 收入 | 成本 |',
	'| --- | --- | --- |',
	'| 1月 | 10 | 5 |',
	'| 2月 | 12 | 6 |',
	'',
];

// Locating a table from any of its lines.
const located = findTableAt(tableLines, 3);
expectTrue('table located', located !== null);
if (located) {
	expect('table range', [located.startLine, located.endLine], [1, 4]);
	expect('table header', located.table.header, ['月份', '收入', '成本']);
	expect('table rows', located.table.rows.length, 2);
	expect('no id yet', located.id, null);
	expect('no id line yet', located.idLine, null);

	const plan = planBlockId(tableLines.join('\n'), located);
	expectTrue('generated id format', /^tbl-[a-z0-9]{6}$/.test(plan.id), plan.id);
	expect('insert line', plan.insertLine, 5);
	expect('insert text', plan.insertText, `^${plan.id}`);
}

// An id line directly below the table counts, from either line.
const withId = [...tableLines];
withId.splice(5, 0, '^tbl-seed');
const fromRow = findTableAt(withId, 3);
expect('id below table', fromRow?.id, 'tbl-seed');
expect('id line index', fromRow?.idLine, 5);
const fromIdLine = findTableAt(withId, 5);
expect('locate from id line', fromIdLine?.endLine, 4);
expect('locate id line index', fromIdLine?.idLine, 5);
expect('reuse existing id', planBlockId(withId.join('\n'), fromRow).insertLine, -1);

// A trailing id on the last row also counts.
const trailing = [...tableLines];
trailing[4] = '| 2月 | 12 | 6 | ^tbl-tail';
const trailingRange = findTableAt(trailing, 3);
expect('trailing id', trailingRange?.id, 'tbl-tail');
expect('trailing id has no id line', trailingRange?.idLine, null);
expect('trailing id rows kept', trailingRange?.table.rows.length, 2);

// Outside a table, and tables inside fenced code, are refused.
expect('outside table', findTableAt(tableLines, 0), null);
const fenced = ['```', '| a | b |', '| --- | --- |', '| 1 | 2 |', '```'];
expect('fenced table refused', findTableAt(fenced, 2), null);

const baseTable = located?.table;

function generate(name, table, kind, assert) {
	checks++;
	const result = buildFromTable(table, kind);
	if (!result.ok) {
		problems.push(`${name}: unexpected failure ${result.reason}`);
		return;
	}
	let option;
	try {
		option = json5.parse(result.source);
	} catch (err) {
		problems.push(`${name}: source is not JSON5 (${err.message})`);
		return;
	}
	assert(option, result.source);
}

if (baseTable) {
	for (const kind of ['bar', 'line', 'area']) {
		generate(`generated ${kind}`, baseTable, kind, (option) => {
			expect(`${kind} axis placeholder`, option.xAxis?.data, '@月份');
			expect(
				`${kind} series names`,
				option.series.map((series) => series.name),
				['收入', '成本'],
			);
			expect(
				`${kind} series placeholders`,
				option.series.map((series) => series.data),
				['@收入', '@成本'],
			);
			if (kind === 'area') {
				expect('area stack', option.series[0]?.stack, 'total');
				expectTrue('area style', option.series[0]?.areaStyle !== undefined);
			} else {
				expect(`${kind} type`, option.series[0]?.type, kind);
			}
		});
	}

	generate('numeric first column becomes the category', {
		header: ['年份', '收入'],
		rows: [
			['2024', '10'],
			['2025', '12'],
		],
	}, 'bar', (option) => {
		expect('numeric category', option.xAxis?.data, '@年份');
		expect('one value series', option.series.length, 1);
		expect('value placeholder', option.series[0]?.data, '@收入');
	});

	generate('single numeric column charts on indices', {
		header: ['收入'],
		rows: [['10'], ['12']],
	}, 'line', (option) => {
		expect('no category data', option.xAxis, { type: 'category' });
		expect('single series', option.series.length, 1);
	});

	generate('empty column name is not referenced', {
		header: ['', '收入'],
		rows: [
			['甲', '10'],
			['乙', '12'],
		],
	}, 'bar', (option) => {
		expect('no placeholder from empty name', option.xAxis, {
			type: 'category',
		});
		expect('numeric column still charted', option.series[0]?.data, '@收入');
	});

	generate('at-prefixed column name is skipped', {
		header: ['@怪名', '收入'],
		rows: [
			['甲', '10'],
			['乙', '12'],
		],
	}, 'bar', (option) => {
		expect('at-prefixed column not charted', option.series.length, 1);
		expect('remaining column charted', option.series[0]?.data, '@收入');
	});

}

// Duplicate headers are ambiguous (injection maps the name to the last
// column), so the generator refuses them instead of charting wrong values.
const duplicateNames = buildFromTable(
	{
		header: ['月份', '收入', '收入'],
		rows: [
			['1月', '10', '11'],
			['2月', '12', '13'],
		],
	},
	'bar',
);
expect('duplicate names refused', duplicateNames, {
	ok: false,
	reason: 'noNumeric',
});

const emptyNamesOnly = buildFromTable(
	{
		header: ['', ''],
		rows: [['1', '2']],
	},
	'bar',
);
expect('unreferenceable names refused', emptyNamesOnly, {
	ok: false,
	reason: 'noNumeric',
});

const noNumeric = buildFromTable(
	{ header: ['名称', '备注'], rows: [['a', 'b']] },
	'bar',
);
expect('text-only table refused', noNumeric, { ok: false, reason: 'noNumeric' });

const empty = buildFromTable({ header: ['a'], rows: [] }, 'bar');
expect('empty table refused', empty, { ok: false, reason: 'empty' });

// CSV block menu: plan the id line and the chart after the closing fence.
const csvTable = parseDelimitedBlock('月份,收入\n1月,10\n2月,12');
expectTrue('csv body parsed for chart', csvTable !== null);
if (csvTable) {
	const fenceLines = ['```csv', '月份,收入', '1月,10', '2月,12', '```', 'next'];
	const planNoId = planChartBlockInsertion(
		fenceLines,
		4,
		csvTable,
		'bar',
		fenceLines.join('\n'),
	);
	expectTrue('csv plan without id', planNoId !== null);
	if (planNoId) {
		expect('csv plan anchor', planNoId.anchorLine, 4);
		expectTrue('csv plan id format', /^tbl-[a-z0-9]{6}$/.test(planNoId.id));
		expect('csv plan id line', planNoId.lines[0], `^${planNoId.id}`);
		expect('csv plan blank line', planNoId.lines[1], '');
		expect(
			'csv plan chart fence',
			planNoId.lines[2],
			`\`\`\`echarts data=#^${planNoId.id}`,
		);
		const closeIndex = planNoId.lines.lastIndexOf('```');
		const body = planNoId.lines.slice(3, closeIndex).join('\n');
		expectTrue(
			'csv plan chart body parses',
			(() => {
				try {
					return json5.parse(body).series.length === 1;
				} catch {
					return false;
				}
			})(),
		);
	}

	const withIdLines = [
		'```csv',
		'月份,收入',
		'1月,10',
		'2月,12',
		'```',
		'^tbl-csv',
		'next',
	];
	const planWithId = planChartBlockInsertion(
		withIdLines,
		4,
		csvTable,
		'line',
		withIdLines.join('\n'),
	);
	expect('csv plan reuses existing id', planWithId?.id, 'tbl-csv');
	expect('csv plan anchors after id line', planWithId?.anchorLine, 5);
	expect('csv plan adds no id line', planWithId?.lines[0], '');
	expect(
		'csv plan chart fence after id',
		planWithId?.lines[1],
		'```echarts data=#^tbl-csv',
	);

	expect(
		'text-only csv refused',
		planChartBlockInsertion(
			fenceLines,
			4,
			{ header: ['a', 'b'], rows: [['x', 'y']] },
			'bar',
			'',
		),
		null,
	);
}

const builtBlock = buildChartBlock(
	{
		header: ['月份', '收入'],
		rows: [
			['1月', '10'],
			['2月', '12'],
		],
	},
	'area',
	'tbl-abc123',
);
expect('built block fence', builtBlock?.split('\n')[0], '```echarts data=#^tbl-abc123');
const builtBody = builtBlock?.split('\n').slice(1, -1).join('\n');
expectTrue(
	'built block body is a valid area option',
	(() => {
		try {
			return json5.parse(builtBody).series[0]?.areaStyle !== undefined;
		} catch {
			return false;
		}
	})(),
);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} table-chart checks`);
