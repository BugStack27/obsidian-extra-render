import type { ChartTemplate } from './types';

/** Templates for flows, networks and hierarchy. */
export const RELATIONAL_TEMPLATES: readonly ChartTemplate[] = [
	{
		id: 'sankey',
		family: 'relational',
		name: { en: 'Sankey diagram', zh: '桑基图' },
		description: {
			en: 'Trace flows between stages.',
			zh: '追踪流量在各环节之间的去向。',
		},
		source: {
			en: `{
  title: { text: 'Traffic sources to conversion' },
  tooltip: { trigger: 'item' },
  // Data: links connect nodes by name; values set the band width
  series: [{
    type: 'sankey',
    data: [
      { name: 'Search' }, { name: 'Social' }, { name: 'Website' },
      { name: 'Signup' }, { name: 'Product' }, { name: 'Converted' }
    ],
    links: [
      { source: 'Search', target: 'Website', value: 45 },
      { source: 'Social', target: 'Website', value: 25 },
      { source: 'Website', target: 'Signup', value: 40 },
      { source: 'Website', target: 'Product', value: 30 },
      { source: 'Signup', target: 'Converted', value: 18 },
      { source: 'Product', target: 'Converted', value: 22 }
    ]
  }]
}`,
			zh: `{
  title: { text: '流量来源与去向' },
  tooltip: { trigger: 'item' },
  // 数据：links 的 source/target 必须先在 data 的节点里出现
  series: [{
    type: 'sankey',
    data: [
      { name: '搜索' }, { name: '社交媒体' }, { name: '官网' },
      { name: '注册页' }, { name: '产品页' }, { name: '转化' }
    ],
    links: [
      { source: '搜索', target: '官网', value: 45 },
      { source: '社交媒体', target: '官网', value: 25 },
      { source: '官网', target: '注册页', value: 40 },
      { source: '官网', target: '产品页', value: 30 },
      { source: '注册页', target: '转化', value: 18 },
      { source: '产品页', target: '转化', value: 22 }
    ]
  }]
}`,
		},
	},
	{
		id: 'graph',
		family: 'relational',
		name: { en: 'Relationship graph', zh: '关系图' },
		description: {
			en: 'Show how items connect to each other.',
			zh: '展示对象之间的连接关系。',
		},
		source: {
			en: `{
  title: { text: 'Service dependencies' },
  tooltip: {},
  series: [{
    type: 'graph',
    layout: 'force',
    roam: true,
    label: { show: true },
    // Data: links use node names; drag nodes to rearrange the layout
    data: [
      { name: 'Gateway' }, { name: 'Users' }, { name: 'Orders' }, { name: 'Inventory' }, { name: 'Database' }
    ],
    links: [
      { source: 'Gateway', target: 'Users' },
      { source: 'Gateway', target: 'Orders' },
      { source: 'Orders', target: 'Inventory' },
      { source: 'Orders', target: 'Database' },
      { source: 'Users', target: 'Database' }
    ]
  }]
}`,
			zh: `{
  title: { text: '服务依赖关系' },
  tooltip: {},
  series: [{
    type: 'graph',
    layout: 'force',
    roam: true,
    label: { show: true },
    // 数据：links 用节点名称连接，节点可以拖动
    data: [
      { name: '网关' }, { name: '用户服务' }, { name: '订单服务' }, { name: '库存服务' }, { name: '数据库' }
    ],
    links: [
      { source: '网关', target: '用户服务' },
      { source: '网关', target: '订单服务' },
      { source: '订单服务', target: '库存服务' },
      { source: '订单服务', target: '数据库' },
      { source: '用户服务', target: '数据库' }
    ]
  }]
}`,
		},
	},
	{
		id: 'treemap',
		family: 'relational',
		name: { en: 'Treemap', zh: '矩形树图' },
		description: {
			en: 'Nested rectangles sized by value.',
			zh: '用嵌套矩形的面积表示数值大小。',
		},
		source: {
			en: `{
  title: { text: 'Disk usage by folder' },
  tooltip: {},
  series: [{
    type: 'treemap',
    // Data: nested children make levels; value decides the area
    data: [
      { name: 'Video', value: 420, children: [
        { name: 'Footage', value: 300 },
        { name: 'Exports', value: 120 }
      ] },
      { name: 'Images', value: 260 },
      { name: 'Documents', value: 90 }
    ]
  }]
}`,
			zh: `{
  title: { text: '目录占用空间' },
  tooltip: {},
  series: [{
    type: 'treemap',
    // 数据：children 嵌套表示层级，value 决定面积
    data: [
      { name: '视频', value: 420, children: [
        { name: '拍摄素材', value: 300 },
        { name: '成片', value: 120 }
      ] },
      { name: '图片', value: 260 },
      { name: '文档', value: 90 }
    ]
  }]
}`,
		},
	},
	{
		id: 'sunburst',
		family: 'relational',
		name: { en: 'Sunburst', zh: '旭日图' },
		description: {
			en: 'A hierarchy drawn as concentric rings.',
			zh: '用同心圆环展示层级占比。',
		},
		source: {
			en: `{
  title: { text: 'Budget allocation' },
  tooltip: {},
  series: [{
    type: 'sunburst',
    radius: [0, '90%'],
    // Data: levels go from the centre outwards
    data: [
      { name: 'R&D', value: 40, children: [
        { name: 'Frontend', value: 18 },
        { name: 'Backend', value: 22 }
      ] },
      { name: 'Marketing', value: 25, children: [
        { name: 'Ads', value: 15 },
        { name: 'Events', value: 10 }
      ] },
      { name: 'Operations', value: 20 }
    ]
  }]
}`,
			zh: `{
  title: { text: '预算分配' },
  tooltip: {},
  series: [{
    type: 'sunburst',
    radius: [0, '90%'],
    // 数据：从圆心向外的层级结构
    data: [
      { name: '研发', value: 40, children: [
        { name: '前端', value: 18 },
        { name: '后端', value: 22 }
      ] },
      { name: '市场', value: 25, children: [
        { name: '投放', value: 15 },
        { name: '活动', value: 10 }
      ] },
      { name: '运营', value: 20 }
    ]
  }]
}`,
		},
	},
];
