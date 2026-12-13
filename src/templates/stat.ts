import type { ChartTemplate } from './types';

/** Templates for statistical and financial series. */
export const STAT_TEMPLATES: readonly ChartTemplate[] = [
	{
		id: 'candlestick',
		family: 'stat',
		name: { en: 'Candlestick (K-line)', zh: 'K 线图' },
		description: {
			en: 'Open, close, low and high for each period.',
			zh: '每个周期展示开盘、收盘、最低、最高。',
		},
		source: {
			en: `{
  title: { text: 'Daily candlestick' },
  tooltip: { trigger: 'axis' },
  // Data: each item is [open, close, low, high]
  xAxis: { type: 'category', data: ['9/1', '9/2', '9/3', '9/4', '9/5', '9/8', '9/9'] },
  yAxis: { type: 'value', scale: true },
  series: [{
    type: 'candlestick',
    data: [
      [20, 34, 10, 38],
      [40, 35, 30, 50],
      [31, 38, 30, 44],
      [38, 15, 5, 42],
      [18, 27, 12, 30],
      [27, 32, 25, 36],
      [32, 36, 28, 40]
    ]
  }]
}`,
			zh: `{
  title: { text: '日 K 线' },
  tooltip: { trigger: 'axis' },
  // 数据：每项为 [开盘, 收盘, 最低, 最高]
  xAxis: { type: 'category', data: ['9/1', '9/2', '9/3', '9/4', '9/5', '9/8', '9/9'] },
  yAxis: { type: 'value', scale: true },
  series: [{
    type: 'candlestick',
    data: [
      [20, 34, 10, 38],
      [40, 35, 30, 50],
      [31, 38, 30, 44],
      [38, 15, 5, 42],
      [18, 27, 12, 30],
      [27, 32, 25, 36],
      [32, 36, 28, 40]
    ]
  }]
}`,
		},
	},
	{
		id: 'boxplot',
		family: 'stat',
		name: { en: 'Box plot', zh: '箱线图' },
		description: {
			en: 'Summarize a distribution with five-number summaries.',
			zh: '用五数概括展示数据分布。',
		},
		source: {
			en: `{
  title: { text: 'Score distribution by group' },
  tooltip: { trigger: 'item' },
  // Data: each item is [min, Q1, median, Q3, max]
  xAxis: { type: 'category', data: ['Group A', 'Group B', 'Group C'] },
  yAxis: { type: 'value' },
  series: [{
    type: 'boxplot',
    data: [
      [65, 70, 78, 85, 92],
      [58, 66, 72, 80, 88],
      [70, 75, 81, 86, 95]
    ]
  }]
}`,
			zh: `{
  title: { text: '各组成绩分布' },
  tooltip: { trigger: 'item' },
  // 数据：每项为 [最小值, 下四分位, 中位数, 上四分位, 最大值]
  xAxis: { type: 'category', data: ['A 组', 'B 组', 'C 组'] },
  yAxis: { type: 'value' },
  series: [{
    type: 'boxplot',
    data: [
      [65, 70, 78, 85, 92],
      [58, 66, 72, 80, 88],
      [70, 75, 81, 86, 95]
    ]
  }]
}`,
		},
	},
	{
		id: 'heatmap',
		family: 'stat',
		name: { en: 'Heatmap', zh: '热力图' },
		description: {
			en: 'Spot hot and cold cells across two dimensions.',
			zh: '在横纵两个维度上定位高低值。',
		},
		source: {
			en: `{
  title: { text: 'Visits by day and time' },
  tooltip: { position: 'top' },
  // Data: each item is [x index, y index, value]
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  yAxis: { type: 'category', data: ['Morning', 'Afternoon', 'Evening'] },
  visualMap: { min: 0, max: 100, calculable: true, orient: 'horizontal', left: 'center', bottom: 0 },
  series: [{
    type: 'heatmap',
    data: [
      [0, 0, 42], [1, 0, 55], [2, 0, 61], [3, 0, 48], [4, 0, 70],
      [0, 1, 68], [1, 1, 74], [2, 1, 82], [3, 1, 66], [4, 1, 90],
      [0, 2, 55], [1, 2, 62], [2, 2, 58], [3, 2, 71], [4, 2, 85]
    ]
  }]
}`,
			zh: `{
  title: { text: '一周各时段访问量' },
  tooltip: { position: 'top' },
  // 数据：每项为 [x 分类下标, y 分类下标, 数值]
  xAxis: { type: 'category', data: ['周一', '周二', '周三', '周四', '周五'] },
  yAxis: { type: 'category', data: ['上午', '下午', '晚间'] },
  visualMap: { min: 0, max: 100, calculable: true, orient: 'horizontal', left: 'center', bottom: 0 },
  series: [{
    type: 'heatmap',
    data: [
      [0, 0, 42], [1, 0, 55], [2, 0, 61], [3, 0, 48], [4, 0, 70],
      [0, 1, 68], [1, 1, 74], [2, 1, 82], [3, 1, 66], [4, 1, 90],
      [0, 2, 55], [1, 2, 62], [2, 2, 58], [3, 2, 71], [4, 2, 85]
    ]
  }]
}`,
		},
	},
];
