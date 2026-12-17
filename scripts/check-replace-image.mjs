// Validates block metadata, PNG text chunks and image-embed restoration
// without a test framework. Requires Node's TypeScript type stripping.
import {
	buildBlockMeta,
	embedLink,
	fenceBlockFromMeta,
	parseBlockMeta,
} from '../src/export/block-meta.ts';
import { readPngText, writePngText } from '../src/export/png-meta.ts';
import {
	findEmbedOccurrences,
	pickNearestOccurrence,
	replaceOccurrence,
} from '../src/restore/embed-locate.ts';
import {
	clearCopiedImages,
	fingerprintBytes,
	matchCopiedImage,
	rememberCopiedImage,
} from '../src/restore/copied-images.ts';
import {
	bindRestoreMetaStore,
	deleteRestoreMeta,
	moveRestoreMeta,
	normalizeRestoreMeta,
	readRestoreMeta,
	releaseRestoreMetaStore,
	setRestoreMeta,
} from '../src/restore/restore-meta-store.ts';
import {
	parseFenceParams,
	serializeFenceParams,
} from '../src/utils/fence-params.ts';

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

// --- 1. Metadata round trip with every fence param -------------------------
const source = [
	'{',
		"  xAxis: { type: 'category', data: ['A', 'B'] },",
		'  series: [{ type: "bar", data: [1, 2] }]',
	'}',
].join('\n');
const fullParams = {
	width: 620,
	height: 340,
	align: 'center',
	caption: '图 1 "周" 销量',
	lockRatio: true,
	grid: 'loose',
	legend: 'off',
	labels: 'on',
	zoom: 'slider',
	data: '#^tbl-1',
};
const metaJson = buildBlockMeta('echarts', fullParams, source);
const meta = parseBlockMeta(metaJson);
expectTrue('full meta parses', meta !== null);
expect('full meta keeps language and source', [meta.language, meta.source], [
	'echarts',
	source,
]);
expect('full meta keeps every param', meta.params, fullParams);

const rebuilt = fenceBlockFromMeta(meta);
const fenceLine = rebuilt.split('\n')[0];
const rewritten = parseFenceParams(fenceLine);
const roundTripped = {
	width: rewritten.width ?? null,
	height: rewritten.height ?? null,
	align: rewritten.align,
	caption: rewritten.caption,
	lockRatio: rewritten.lockRatio,
	grid: rewritten.grid,
	legend: rewritten.legend,
	labels: rewritten.labels,
	zoom: rewritten.zoom,
	data: rewritten.data,
};
expect('rebuilt fence line parses back to the same params', roundTripped, fullParams);
expectTrue('rebuilt fence uses ratio=lock', fenceLine.includes('ratio=lock'), fenceLine);
expectTrue('rebuilt block keeps the body', rebuilt.includes(`\n${source}\n`));
expectTrue('rebuilt block starts with a fence line', rebuilt.startsWith('```echarts '));
expectTrue('rebuilt block ends with a closing fence', rebuilt.endsWith('\n```'));

// Default params should not emit redundant tokens.
const plainMeta = parseBlockMeta(
	buildBlockMeta('svg', {
		width: undefined,
		height: undefined,
		align: 'left',
		caption: '',
		lockRatio: false,
		grid: 'compact',
		legend: 'on',
		labels: 'off',
		zoom: 'off',
		data: '',
	}, '<svg></svg>'),
);
expect(
	'default params rebuild a bare fence line',
	fenceBlockFromMeta(plainMeta).split('\n')[0],
	'```svg',
);

// A body containing triple backticks needs a longer fence.
const tickSource = 'const fence = "```";';
const tickMeta = parseBlockMeta(buildBlockMeta('qr', plainMeta.params, tickSource));
const tickBlock = fenceBlockFromMeta(tickMeta);
expectTrue('body backticks lengthen the opening fence', tickBlock.startsWith('````qr\n'), tickBlock);
expectTrue('body backticks lengthen the closing fence', tickBlock.endsWith('\n````'), tickBlock);

// --- 2. Legacy payload (v1 with only five params) --------------------------
const legacyJson = JSON.stringify({
	v: 1,
	generator: 'content-extra-render',
	language: 'echarts',
	params: {
		width: 480,
		height: null,
		align: 'right',
		caption: 'old',
		lockRatio: false,
	},
	source: '{ series: [] }',
});
const legacy = parseBlockMeta(legacyJson);
expectTrue('legacy payload parses', legacy !== null);
expect('legacy defaults fill missing params', legacy.params, {
	width: 480,
	height: null,
	align: 'right',
	caption: 'old',
	lockRatio: false,
	grid: 'compact',
	legend: 'on',
	labels: 'off',
	zoom: 'off',
	data: '',
});
const legacyLine = fenceBlockFromMeta(legacy).split('\n')[0];
expect('legacy rebuild keeps size/align/caption', legacyLine, '```echarts width=480 align=right caption=old');

// Reject images that are not ours or are corrupted.
expect('rejects null text', parseBlockMeta(null), null);
expect('rejects invalid json', parseBlockMeta('{oops'), null);
expect('rejects foreign generator', parseBlockMeta(JSON.stringify({
	generator: 'other-plugin', language: 'echarts', params: {}, source: '',
})), null);
expect('rejects unknown language', parseBlockMeta(JSON.stringify({
	generator: 'content-extra-render', language: 'python', params: {}, source: '',
})), null);
expect('rejects missing source', parseBlockMeta(JSON.stringify({
	generator: 'content-extra-render', language: 'echarts', params: {},
})), null);

// --- 3. Embed link helper ---------------------------------------------------
expect('plain embed link', embedLink('assets/chart.png'), '![[assets/chart.png]]');
expect('hi-dpi embed link carries the width', embedLink('assets/chart.png', 600.4), '![[assets/chart.png|600]]');
expect('zero width omitted', embedLink('assets/chart.png', 0), '![[assets/chart.png]]');

// --- 4. PNG iTXt write / read round trip -----------------------------------
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
function fakePng() {
	const iend = new Uint8Array(12);
	iend.set([0, 0, 0, 0, 73, 69, 78, 68, 0, 0, 0, 0]);
	const bytes = new Uint8Array(PNG_SIGNATURE.length + iend.length);
	bytes.set(PNG_SIGNATURE, 0);
	bytes.set(iend, PNG_SIGNATURE.length);
	return bytes.buffer;
}
const tagged = writePngText(fakePng(), 'content-extra-render', metaJson);
expect('iTXt round trip returns the payload', readPngText(tagged, 'content-extra-render'), metaJson);
expect('missing keyword returns null', readPngText(tagged, 'another-key'), null);
expect('non-PNG input returns null', readPngText(new ArrayBuffer(32), 'content-extra-render'), null);
const unicodePayload = JSON.stringify({ note: '中文图注 ✓' });
const unicodeTagged = writePngText(fakePng(), 'content-extra-render', unicodePayload);
expect('iTXt keeps UTF-8 text', readPngText(unicodeTagged, 'content-extra-render'), unicodePayload);
const parsedFromPng = parseBlockMeta(readPngText(tagged, 'content-extra-render'));
expect('payload read from PNG rebuilds the block', fenceBlockFromMeta(parsedFromPng), rebuilt);

// --- 5. Embed location and restoration -------------------------------------
const note = [
	'# Title',
	'',
	'![[assets/chart.png]]',
	'',
	'Inline ![[assets/other.png|300]] and text.',
	'',
	'![alt text](assets/plain%20chart.png "title")',
	'![](<assets/angle chart.png>)',
	'![remote](https://example.com/a.png)',
	'[[assets/link-only.png]]',
	'',
	'![[assets/chart.png]]',
].join('\n');
const occurrences = findEmbedOccurrences(note);
expect('finds wiki, alias, markdown, angle embeds only', occurrences.map((o) => [o.linktext, o.line]), [
	['assets/chart.png', 2],
	['assets/other.png', 4],
	['assets/plain%20chart.png', 6],
	['assets/angle chart.png', 7],
	['assets/chart.png', 11],
]);
const firstChart = occurrences[0];
expect('occurrence spans the whole embed', note.slice(firstChart.from, firstChart.to), '![[assets/chart.png]]');
expect('occurrence on inline line starts at the !', note.slice(occurrences[1].from, occurrences[1].to), '![[assets/other.png|300]]');
expect('markdown embed spans parentheses', note.slice(occurrences[2].from, occurrences[2].to), '![alt text](assets/plain%20chart.png "title")');

const nearBottom = pickNearestOccurrence([occurrences[0], occurrences[4]], 10);
expect('nearest occurrence picks the closer line', nearBottom, occurrences[4]);
expect('nearest returns null without occurrences', pickNearestOccurrence([], 3), null);

const restoredNote = replaceOccurrence(note, firstChart, rebuilt);
expectTrue('restored note gains the fenced block', restoredNote.includes(rebuilt));
expectTrue('restored note drops the first embed only', restoredNote.includes('![[assets/chart.png]]'), restoredNote);
expect('remaining chart embed count', findEmbedOccurrences(restoredNote).filter(
	(o) => o.linktext === 'assets/chart.png',
).length, 1);

// Restoring an aliased embed from a hi-dpi export keeps the full block.
const aliasedNote = 'before\n![[assets/chart.png|600]]\nafter';
const aliased = findEmbedOccurrences(aliasedNote)[0];
expect(
	'restoring a width-aliased embed drops the alias',
	replaceOccurrence(aliasedNote, aliased, fenceBlockFromMeta(meta)),
	`before\n${rebuilt}\nafter`,
);

// Verify serializeFenceParams is not silently dropping unknown tokens used by
// restore (sanity check for the fence line builder).
expect(
	'serialize keeps data and layout tokens',
	serializeFenceParams('echarts', { data: '#^tbl-1', grid: 'loose' }),
	'echarts data=#^tbl-1 grid=loose',
);

// --- 6. Copied image matching (copy from block -> paste) -------------------
const bytesA = new TextEncoder().encode('fake png bytes A');
const bytesB = new TextEncoder().encode('fake png bytes B');
expectTrue('fingerprint starts with the byte length', fingerprintBytes(bytesA).startsWith(`${bytesA.length}:`));
expect('same bytes share a fingerprint', fingerprintBytes(bytesA), fingerprintBytes(new TextEncoder().encode('fake png bytes A')));
expectTrue('different bytes differ', fingerprintBytes(bytesA) !== fingerprintBytes(bytesB));

clearCopiedImages();
await rememberCopiedImage(metaJson, new Blob([bytesA], { type: 'image/png' }));
expect('pasted bytes match the copied block image', await matchCopiedImage(new Blob([bytesA], { type: 'image/png' })), metaJson);
expect('unrelated pasted bytes do not match', await matchCopiedImage(new Blob([bytesB], { type: 'image/png' })), null);
expect(
	'matched payload rebuilds the block',
	fenceBlockFromMeta(parseBlockMeta(await matchCopiedImage(new Blob([bytesA])))),
	rebuilt,
);
clearCopiedImages();
expect('clearing forgets recent copies', await matchCopiedImage(new Blob([bytesA])), null);

// --- 7. Restore metadata store (pasted non-PNG images) ---------------------
let persisted = { 'old.webp': metaJson };
bindRestoreMetaStore({
	read: () => persisted,
	write: async (next) => {
		persisted = next;
	},
});
expect('store normalizes loaded values', normalizeRestoreMeta({ a: 'x', b: 2, c: 'y' }), { a: 'x', c: 'y' });
expect('store reads a stored payload', readRestoreMeta('old.webp'), metaJson);
setRestoreMeta('assets/pasted.webp', metaJson);
expect('store keeps a new payload', readRestoreMeta('assets/pasted.webp'), metaJson);
expect('store persistence receives the new map', Object.keys(persisted).sort(), ['assets/pasted.webp', 'old.webp']);
moveRestoreMeta('assets/pasted.webp', 'assets/moved.webp');
expect('rename moves the payload', [readRestoreMeta('assets/pasted.webp'), readRestoreMeta('assets/moved.webp')], [null, metaJson]);
deleteRestoreMeta('assets/moved.webp');
expect('delete drops the payload', readRestoreMeta('assets/moved.webp'), null);
releaseRestoreMetaStore();

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log('PASS');
console.log(`OK: ${checks} replace-image checks`);
