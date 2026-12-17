// Validates the clipboard text built for cutting a fenced block without a test
// framework. Requires Node's TypeScript type stripping.
import {
	findClosingFenceLine,
	findFenceLines,
	readFenceBlock,
} from '../src/live-preview/fence-locate.ts';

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

// The copy is the whole fenced block: original fence line with params, body
// and closing fence.
const lines = [
	'# Title',
	'',
	'```echarts width=600 height=360 align=center caption="Weekly" data=#^tbl-1',
	'{',
	'  series: []',
	'}',
	'```',
	'',
	'after',
];
expect(
	'whole block keeps fence params',
	readFenceBlock(lines, 2),
	[
		'```echarts width=600 height=360 align=center caption="Weekly" data=#^tbl-1',
		'{',
		'  series: []',
		'}',
		'```',
	].join('\n'),
);
expect('closing line located', findClosingFenceLine(lines, 2), 6);

const unclosed = ['```echarts', '{', '}'];
expect('unclosed fence refused', readFenceBlock(unclosed, 0), null);

// A longer opening fence lets the body contain shorter backtick runs.
const nested = ['````svg', '```', '<svg/>', '```', '````'];
expect(
	'longer fence ignores inner backticks',
	readFenceBlock(nested, 0),
	nested.join('\n'),
);

// CRLF files must not leak carriage returns into the clipboard.
const crlf = ['```csv\r', 'a,b\r', '1,2\r', '```\r'];
expect(
	'CR stripped from clipboard text',
	readFenceBlock(crlf, 0),
	['```csv', 'a,b', '1,2', '```'].join('\n'),
);

// Simulated cut + paste: the copied block is removed at the source and pasted
// at the end of the note, where the fence locator finds it again with params.
const body =
	'{ xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] }';
const note = [
	'# Notes',
	'',
	'intro',
	'',
	'```echarts width=480',
	body,
	'```',
	'',
	'target',
];
const openIndex = findFenceLines(note, 'echarts', body)[0];
expect('source block located', openIndex, 4);
const closing = findClosingFenceLine(note, openIndex);
const clipboard = readFenceBlock(note, openIndex);
expectTrue('clipboard starts with original fence line', clipboard?.startsWith('```echarts width=480\n'));
expectTrue('clipboard ends with closing fence', clipboard?.endsWith('\n```'));

const remaining = note.slice();
remaining.splice(openIndex, closing - openIndex + 1);
expect('cut removes the source block', findFenceLines(remaining, 'echarts', body), []);

const pasted = [...remaining, '', ...clipboard.split('\n')];
const pastedOpen = findFenceLines(pasted, 'echarts', body)[0];
expect('pasted block located', typeof pastedOpen, 'number');
expect('pasted fence keeps params', pasted[pastedOpen], '```echarts width=480');
expect('pasted closing fence lands at the end', readFenceBlock(pasted, pastedOpen), clipboard);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log('PASS');
console.log(`OK: ${checks} cut-block checks`);
