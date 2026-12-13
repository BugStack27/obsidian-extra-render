import type { ChartTemplate } from './types';

/** Templates that combine several series or axes in one chart. */
export const COMBO_TEMPLATES: readonly ChartTemplate[] = [
	{
		id: 'dual-axis',
		family: 'combo',
		name: { en: 'Dual-axis bar + line', zh: '双 Y 轴柱线组合' },
		description: {
			en: 'Money on the left axis, percentages on the right.',
			zh: '左轴金额、右轴百分比，两种量纲同图对比。',
		},
		source: {
			en: `{
  title: { text: 'Revenue and growth' },
  tooltip: { trigger: 'axis' },
  legend: { data: ['Revenue', 'Growth'] },
  // Two y-axes: bars read the left money axis, the line reads the right percent axis
  xAxis: { type: 'category', data: ['Q1', 'Q2', 'Q3', 'Q4'] },
  yAxis: [
    { type: 'value', name: 'Revenue (k)' },
    { type: 'value', name: 'Growth (%)', axisLabel: { formatter: '{value}%' } }
  ],
  series: [
    { name: 'Revenue', type: 'bar', data: [820, 932, 1010, 1290] },
    { name: 'Growth', type: 'line', yAxisIndex: 1, data: [12, 13.6, 8.4, 27.7] }
  ]
}`,
			zh: `{
  title: { text: '营收与增速' },
  tooltip: { trigger: 'axis' },
  legend: { data: ['营收', '增速'] },
  // 双 Y 轴：柱状图看左轴金额，折线看右轴百分比
  xAxis: { type: 'category', data: ['Q1', 'Q2', 'Q3', 'Q4'] },
  yAxis: [
    { type: 'value', name: '营收 (万元)' },
    { type: 'value', name: '增速 (%)', axisLabel: { formatter: '{value}%' } }
  ],
  series: [
    { name: '营收', type: 'bar', data: [820, 932, 1010, 1290] },
    { name: '增速', type: 'line', yAxisIndex: 1, data: [12, 13.6, 8.4, 27.7] }
  ]
}`,
		},
	},
	{
		id: 'stacked-area',
		family: 'combo',
		name: { en: 'Stacked area', zh: '堆叠面积图' },
		description: {
			en: 'Show how parts add up to a total over time.',
			zh: '展示各组成部分随时间累加的总量。',
		},
		source: {
			en: `{
  title: { text: 'Traffic by channel' },
  tooltip: { trigger: 'axis' },
  legend: { data: ['Organic', 'Paid'] },
  // Stacked areas: series sharing a stack name pile up
  xAxis: { type: 'category', boundaryGap: false, data: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'] },
  yAxis: { type: 'value' },
  series: [
    { name: 'Organic', type: 'line', stack: 'total', areaStyle: {}, data: [320, 402, 361, 434, 590, 630] },
    { name: 'Paid', type: 'line', stack: 'total', areaStyle: {}, data: [120, 132, 101, 134, 190, 230] }
  ]
}`,
			zh: `{
  title: { text: '渠道流量构成' },
  tooltip: { trigger: 'axis' },
  legend: { data: ['自然流量', '付费流量'] },
  // 堆叠面积：stack 相同的系列会叠在一起
  xAxis: { type: 'category', boundaryGap: false, data: ['1月', '2月', '3月', '4月', '5月', '6月'] },
  yAxis: { type: 'value' },
  series: [
    { name: '自然流量', type: 'line', stack: 'total', areaStyle: {}, data: [320, 402, 361, 434, 590, 630] },
    { name: '付费流量', type: 'line', stack: 'total', areaStyle: {}, data: [120, 132, 101, 134, 190, 230] }
  ]
}`,
		},
	},
	{
		id: 'grouped-bar',
		family: 'combo',
		name: { en: 'Grouped bars', zh: '多系列柱状图' },
		description: {
			en: 'Compare several series side by side within each category.',
			zh: '同一分类下并排对比多个系列。',
		},
		source: {
			en: `{
  title: { text: 'Quarterly sales by region' },
  tooltip: { trigger: 'axis' },
  legend: { data: ['2024', '2025'] },
  // Grouped bars: one bar per series inside each category
  xAxis: { type: 'category', data: ['East', 'South', 'North', 'West'] },
  yAxis: { type: 'value' },
  series: [
    { name: '2024', type: 'bar', data: [320, 280, 210, 160] },
    { name: '2025', type: 'bar', data: [410, 330, 260, 190] }
  ]
}`,
			zh: `{
  title: { text: '各区域季度对比' },
  tooltip: { trigger: 'axis' },
  legend: { data: ['2024', '2025'] },
  // 多系列柱状图：同一分类下并排显示
  xAxis: { type: 'category', data: ['华东', '华南', '华北', '西部'] },
  yAxis: { type: 'value' },
  series: [
    { name: '2024', type: 'bar', data: [320, 280, 210, 160] },
    { name: '2025', type: 'bar', data: [410, 330, 260, 190] }
  ]
}`,
		},
	},
];
