// Validates the QR generation helper without a test framework. Requires
// Node's TypeScript type stripping.
import { buildQrSvg } from '../src/renderer/qr-svg.ts';

const problems = [];
let checks = 0;

function expectTrue(name, actual, detail = '') {
	checks++;
	if (!actual) {
		problems.push(`${name}${detail ? `: ${detail}` : ''}`);
	}
}

function expectThrows(name, fn) {
	checks++;
	try {
		fn();
		problems.push(`${name}: expected a throw, got none`);
	} catch {
		// Expected.
	}
}

const svg = buildQrSvg('https://example.com');
expectTrue('renders an svg', svg.includes('<svg'));
expectTrue('has a viewBox', /viewBox="[\d.\s]+"/.test(svg));
expectTrue('has a white card', svg.includes('fill="#ffffff"'));
expectTrue('has black modules', svg.includes('fill="#000000"') && svg.includes('<path'));
expectTrue('is deterministic', buildQrSvg('https://example.com') === svg);
expectTrue('different text differs', buildQrSvg('https://example.org') !== svg);

const chinese = buildQrSvg('矿山安全监测');
expectTrue('unicode text works', chinese.includes('<svg'));

expectThrows('empty text refused', () => buildQrSvg(''));
expectThrows('whitespace refused', () => buildQrSvg('   \n  '));
expectThrows('over-capacity text refused', () => buildQrSvg('a'.repeat(5000)));

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} qr checks`);
