// Validates the note-blending transforms without a test framework. Requires
// Node's TypeScript type stripping.
import {
	blendCalendarCells,
	blendChartWithNote,
	prepareChartSurface,
} from '../src/renderer/chart-surface.ts';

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

// Canvas background.
expect(
	'missing background becomes transparent',
	blendChartWithNote({ xAxis: {}, series: [] }).backgroundColor,
	'transparent',
);
expect(
	'author background kept',
	blendChartWithNote({ backgroundColor: '#ffffff' }).backgroundColor,
	'#ffffff',
);

const timeline = blendChartWithNote({
	baseOption: { timeline: { data: ['2021'] }, series: [] },
	options: [{ series: [] }],
});
expect('timeline base background', timeline.baseOption.backgroundColor, 'transparent');
expect('timeline top background', timeline.backgroundColor, 'transparent');

const authoredTimeline = blendChartWithNote({
	backgroundColor: '#000',
	baseOption: { backgroundColor: '#111', series: [] },
});
expect(
	'author timeline backgrounds kept',
	[authoredTimeline.backgroundColor, authoredTimeline.baseOption.backgroundColor],
	['#000', '#111'],
);

// Calendar day cells.
const calendar = blendCalendarCells({
	calendar: { range: '2024-03', itemStyle: { borderWidth: 2 } },
	series: [],
});
expect('calendar cell fill', calendar.calendar.itemStyle, {
	borderWidth: 2,
	color: 'transparent',
});

const authoredCalendar = blendCalendarCells({
	calendar: { itemStyle: { color: '#123456' } },
});
expect(
	'author calendar fill kept',
	authoredCalendar.calendar.itemStyle.color,
	'#123456',
);

const calendarArray = blendCalendarCells({
	calendar: [{ range: '2024-03' }, { range: '2024-04' }],
});
expect(
	'calendar array handled',
	calendarArray.calendar.map((item) => item.itemStyle?.color),
	['transparent', 'transparent'],
);

const combined = prepareChartSurface({
	baseOption: { series: [] },
	calendar: { itemStyle: {} },
});
expect(
	'combined transforms',
	[combined.backgroundColor, combined.baseOption.backgroundColor, combined.calendar.itemStyle.color],
	['transparent', 'transparent', 'transparent'],
);

if (problems.length > 0) {
	console.error('FAIL');
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}
console.log(`OK: ${checks} chart-surface checks`);
