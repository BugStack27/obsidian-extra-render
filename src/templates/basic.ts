import type { ChartTemplate } from './types';

/**
 * Entry-level templates: one chart, one series, inline sample data. The
 * comments are part of the inserted source, so they are localized too.
 */
export const BASIC_TEMPLATES: readonly ChartTemplate[] = [
	{
		id: 'bar-basic',
		family: 'basic',
		name: { en: 'Bar chart', zh: '柱状图' },
		description: {
			en: 'Compare values across a few categories.',
			zh: '对比各分类的数值大小，最常用的起步图。',
		},
		source: {
			en: `{
  title: { text: 'Weekly sales' },
  tooltip: { trigger: 'axis' },
  // Data: replace the categories and values with your own
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: [120, 200, 150, 80, 170] }]
}`,
			zh: `{
  title: { text: '每周销量' },
  tooltip: { trigger: 'axis' },
  // 数据：把分类和数值替换成你自己的
  xAxis: { type: 'category', data: ['周一', '周二', '周三', '周四', '周五'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: [120, 200, 150, 80, 170] }]
}`,
		},
	},
	{
		id: 'line-basic',
		family: 'basic',
		name: { en: 'Line chart', zh: '折线图' },
		description: {
			en: 'Show how a value changes over time.',
			zh: '展示数值随时间的变化趋势。',
		},
		source: {
			en: `{
  title: { text: 'Monthly trend' },
  tooltip: { trigger: 'axis' },
  // Data: one value per category; add more points as needed
  xAxis: { type: 'category', boundaryGap: false, data: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'] },
  yAxis: { type: 'value' },
  series: [{ type: 'line', smooth: true, areaStyle: {}, data: [820, 932, 901, 934, 1290, 1330] }]
}`,
			zh: `{
  title: { text: '月度趋势' },
  tooltip: { trigger: 'axis' },
  // 数据：每个分类一个数值，点位可以继续加
  xAxis: { type: 'category', boundaryGap: false, data: ['1月', '2月', '3月', '4月', '5月', '6月'] },
  yAxis: { type: 'value' },
  series: [{ type: 'line', smooth: true, areaStyle: {}, data: [820, 932, 901, 934, 1290, 1330] }]
}`,
		},
	},
	{
		id: 'pie-donut',
		family: 'basic',
		name: { en: 'Donut chart', zh: '环形图' },
		description: {
			en: 'Show the share each part takes.',
			zh: '展示各部分在整体中的占比。',
		},
		source: {
			en: `{
  title: { text: 'Spending breakdown' },
  tooltip: { trigger: 'item' },
  legend: { bottom: 0 },
  // Data: name is the slice label, value is its size
  series: [{
    type: 'pie',
    radius: ['45%', '70%'],
    data: [
      { name: 'Rent', value: 3500 },
      { name: 'Food', value: 1800 },
      { name: 'Transport', value: 600 },
      { name: 'Other', value: 900 }
    ]
  }]
}`,
			zh: `{
  title: { text: '支出构成' },
  tooltip: { trigger: 'item' },
  legend: { bottom: 0 },
  // 数据：name 是分类名，value 是数值
  series: [{
    type: 'pie',
    radius: ['45%', '70%'],
    data: [
      { name: '房租', value: 3500 },
      { name: '餐饮', value: 1800 },
      { name: '交通', value: 600 },
      { name: '其他', value: 900 }
    ]
  }]
}`,
		},
	},
	{
		id: 'scatter-basic',
		family: 'basic',
		name: { en: 'Scatter plot', zh: '散点图' },
		description: {
			en: 'Show the relationship between two values.',
			zh: '展示两个数值之间的相关关系。',
		},
		source: {
			en: `{
  title: { text: 'Height vs weight' },
  tooltip: { trigger: 'item' },
  // Data: each point is [x value, y value]
  xAxis: { type: 'value', name: 'Height (cm)' },
  yAxis: { type: 'value', name: 'Weight (kg)' },
  series: [{
    type: 'scatter',
    symbolSize: 10,
    data: [[158, 52], [165, 58], [172, 65], [178, 72], [183, 78], [190, 88]]
  }]
}`,
			zh: `{
  title: { text: '身高与体重' },
  tooltip: { trigger: 'item' },
  // 数据：每个点是 [x 值, y 值]
  xAxis: { type: 'value', name: '身高 (cm)' },
  yAxis: { type: 'value', name: '体重 (kg)' },
  series: [{
    type: 'scatter',
    symbolSize: 10,
    data: [[158, 52], [165, 58], [172, 65], [178, 72], [183, 78], [190, 88]]
  }]
}`,
		},
	},
];
