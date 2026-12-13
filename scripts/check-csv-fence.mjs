// Validates csv fenced-block extraction and resolution helpers without a test
// framework. Requires Node's TypeScript type stripping.
import {
	findFencedBlockById,
	parseDelimitedBlock,
	parseFencedBlock,
} from '../src/data/table-block.ts';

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

const fence = [
	'```csv',
	'month,revenue',
	'Jan,10',
	'Feb,12',
	'```',
	'^tbl-csv',
].join('\n');

const parsed = parseFencedBlock(fence);
expect('language', parsed?.language, 'csv');
expect('body', parsed?.body, 'month,revenue\nJan,10\nFeb,12');
expect('attached id', parsed?.id, 'tbl-csv');

const noId = parseFencedBlock(fence.replace('\n^tbl-csv', ''));
expect('no id when absent', noId?.id, null);

const unclosed = parseFencedBlock('```csv\nmonth,revenue\nJan,10');
expect('unclosed fence refused', unclosed, null);

const other = parseFencedBlock('```echarts\n{}\n```');
expect('other language kept', other?.language, 'echarts');

const tilde = parseFencedBlock('~~~csv\na,b\n1,2\n~~~\n^tbl-tilde');
expect('tilde fence', [tilde?.language, tilde?.id], ['csv', 'tbl-tilde']);

// Live-buffer lookup by id, where surrounding note text is present.
const note = [
	'Intro paragraph',
	'',
	fence,
	'',
	'Outro',
].join('\n');
const byId = findFencedBlockById(note, 'tbl-csv');
expect('id lookup language', byId?.language, 'csv');
expect('id lookup body', byId?.body, 'month,revenue\nJan,10\nFeb,12');
expect(
	'id lookup requires attached closing fence',
	findFencedBlockById('```csv\na,b\n1,2\n```\n\n^tbl-gap', 'tbl-gap'),
	null,
);
expect(
	'pipe tables are not fenced blocks',
	findFencedBlockById('| a | b |\n| --- | --- |\n| 1 | 2 |\n^tbl-pipe', 'tbl-pipe'),
	null,
);

// Body parsing.
const comma = parseDelimitedBlock('month,revenue\nJan,10\nFeb,12');
expect('comma header', comma?.header, ['month', 'revenue']);
expect('comma rows', comma?.rows, [
	['Jan', '10'],
	['Feb', '12'],
]);
const tab = parseDelimitedBlock('a\tb\n1\t2');
expect('tab delimiter', tab?.header, ['a', 'b']);
const blankHeader = parseDelimitedBlock(',b\n1,2');
expect('empty header cell named', blankHeader?.header, ['column 1', 'b']);
const allEmptyHeader = parseDelimitedBlock(',,\n1,2,3\n4,5,6');
expect('delimiter-only header kept', allEmptyHeader?.header, [
	'column 1',
	'column 2',
	'column 3',
]);
expect('delimiter-only header rows', allEmptyHeader?.rows.length, 2);
expect('header-only refused', parseDelimitedBlock('a,b'), null);
expect('empty body refused', parseDelimitedBlock(''), null);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} csv-fence checks`);
