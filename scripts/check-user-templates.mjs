// Validates the personal template storage shape without a test framework.
// Requires Node's TypeScript type stripping.
import {
	MAX_TEMPLATE_NAME,
	MAX_TEMPLATE_SOURCE,
	MAX_USER_TEMPLATES,
	createUserTemplate,
	normalizeUserTemplates,
	toGalleryTemplate,
} from '../src/templates/user.ts';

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

// Non-array and malformed entries never take the plugin down.
for (const raw of [undefined, null, 'x', {}, 42]) {
	expect(`non-array ${String(raw)} becomes empty`, normalizeUserTemplates(raw), []);
}

const normalized = normalizeUserTemplates([
	null,
	'text',
	{ id: 'user-a', name: '  Charts  ', source: '  { series: [] }  ', createdAt: 5 },
	{ id: 'bad', name: 'x', source: '{}' },
	{ id: 'user-a', name: 'dupe', source: '{}' },
	{ id: 'user-b', name: '', source: '{}' },
	{ id: 'user-c', name: 'x', source: '' },
	{ id: 'user-d', name: 'no date', source: '{}' },
]);
expect('valid entries kept', normalized.length, 2);
expect('name and source trimmed', [normalized[0].name, normalized[0].source], [
	'Charts',
	'{ series: [] }',
]);
expect('bad prefix dropped, duplicate dropped', normalized[1].id, 'user-d');
expect('missing date becomes 0', normalized[1].createdAt, 0);

const longEntries = Array.from({ length: MAX_USER_TEMPLATES + 5 }, (_, index) => ({
	id: `user-${index}`,
	name: `n${index}`,
	source: '{}',
	createdAt: index,
}));
expect(
	'entry cap enforced',
	normalizeUserTemplates(longEntries).length,
	MAX_USER_TEMPLATES,
);

const clipped = normalizeUserTemplates([
	{
		id: 'user-long',
		name: 'x'.repeat(MAX_TEMPLATE_NAME + 10),
		source: 'y'.repeat(MAX_TEMPLATE_SOURCE + 10),
		createdAt: 1,
	},
]);
expect('name clipped', clipped[0].name.length, MAX_TEMPLATE_NAME);
expect('source clipped', clipped[0].source.length, MAX_TEMPLATE_SOURCE);

// Creation.
const created = createUserTemplate('  My chart  ', '  { series: [] }  ', 123);
expectTrue('created id prefix', created.id.startsWith('user-'), created.id);
expect('created name trimmed', created.name, 'My chart');
expect('created source trimmed', created.source, '{ series: [] }');
expect('created time kept', created.createdAt, 123);
expectTrue(
	'ids differ',
	createUserTemplate('a', '{}', 123).id !== createUserTemplate('a', '{}', 123).id,
);

// Gallery mapping.
const gallery = toGalleryTemplate(created);
expect('gallery family', gallery.family, 'custom');
expect('gallery id kept', gallery.id, created.id);
expect('gallery name both locales', [gallery.name.en, gallery.name.zh], [
	'My chart',
	'My chart',
]);
expect(
	'gallery source both locales',
	[gallery.source.en, gallery.source.zh],
	[created.source, created.source],
);
expectTrue(
	'gallery description present',
	gallery.description.en !== '' && gallery.description.zh !== '',
);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} user-template checks`);
