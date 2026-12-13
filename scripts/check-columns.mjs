// Validates the shared column inference/conversion rules without a test
// framework. Requires Node's built-in TypeScript type stripping.
import {
	inferColumnTypes,
	convertRows,
	isJagged,
} from '../src/data/columns.ts';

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

function expectInfer(name, header, rows, expected) {
	expect(name, inferColumnTypes(header, rows), expected);
}

// Basic typing.
expectInfer(
	'numeric + text columns',
	['value', 'label'],
	[
		['1', 'a'],
		['2', 'b'],
	],
	['number', 'string'],
);

expectInfer(
	'one bad cell downgrades the column',
	['value'],
	[['1'], ['2'], ['oops']],
	['string'],
);

expectInfer(
	'all-empty column is text',
	['value'],
	[[''], ['-'], ['N/A']],
	['string'],
);

// Sampling: a bad value beyond the first 50 non-empty cells is not seen.
const longColumn = Array.from({ length: 60 }, (_, index) => [String(index)]);
longColumn.push(['oops']);
expectInfer('sampling stops at 50', ['value'], longColumn, ['number']);

// Conversion of numerics and nullish values.
const header = ['value', 'label'];
const rawRows = [
	['1,234.5', '12%'],
	['12%', ''],
	['¥1,200', 'null'],
	['-', 'x'],
];
const types = inferColumnTypes(header, rawRows);
expect('conversion types', types, ['number', 'string']);
const converted = convertRows(header, rawRows, types);
expect('numeric cleaning and nullish values', converted.rows, [
	[1234.5, '12%'],
	[12, ''],
	[1200, 'null'],
	[null, 'x'],
]);

// A bad cell past the sampling window keeps the column numeric and is
// reported as a warning instead of turning the whole column into text.
const warningRows = Array.from({ length: 50 }, () => ['1']);
warningRows.push(['oops']);
const warningTypes = inferColumnTypes(['value'], warningRows);
expect('warning column stays numeric', warningTypes, ['number']);
const convertedWarning = convertRows(['value'], warningRows, warningTypes);
expect('bad cell becomes null', convertedWarning.rows[50], [null]);
expect('bad cell warning', convertedWarning.warnings, [
	{ row: 51, column: 'value', value: 'oops' },
]);

expect('jagged rows detected', isJagged(header, [['1'], ['2', 'x', 'extra']]), true);
expect('regular rows accepted', isJagged(header, [['1', 'x'], ['2', 'y']]), false);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} column checks`);
