import { moment } from 'obsidian';

/** Languages the plugin speaks. Obsidian's locale is folded into one of these. */
export type Locale = 'en' | 'zh';

const EN = {
	'dragResize': 'Drag to resize',
	'blockActions': 'Block actions',

	'editor.titleSvg': 'Edit SVG block',
	'editor.titleEcharts': 'Edit echarts block',
	'editor.titleCsv': 'Edit csv block',
	'editor.titleQr': 'Edit qr block',
	'editor.hint': 'Esc closes · edits save automatically',
	'editor.fenceHint': 'data= and size live on the fence line',
	'editor.fenceHintPlain': 'Size and alignment live on the fence line',
	'editor.dataColumns': 'Columns',
	'editor.dataLoading': 'Reading the data source…',
	'editor.dataFailed': 'Could not read the data source',
	'editor.dataNone': 'No reference',
	'editor.dataPick': 'Choose what this chart reads',
	'editor.dataPickPlaceholder': 'Search tables and data files…',
	'editor.dataPickEmpty': 'No table with a block id here, and no data files in the vault.',
	'editor.dataClear': 'Clear data source',
	'editor.kindTable': 'table in this note',
	'editor.kindCsvBlock': 'CSV block',
	'editor.kindFile': 'data file',
	'editor.previewFailed': 'Could not read this source',

	'gallery.title': 'Insert chart template',
	'gallery.insert': 'Insert',
	'gallery.hint':
		'Select a template to preview · double-click to insert · Esc closes',
	'gallery.delete': 'Delete template',
	'gallery.deleteTitle': 'Delete this template?',
	'gallery.deleteDesc':
		'"{name}" will be removed from the gallery. The note it came from is not changed.',
	'gallery.deleteConfirm': 'Delete',

	'fromTable.command': 'Create chart from table',
	'fromTable.title': 'Create chart from table',
	'fromTable.hint':
		'The chart reads the table through data=, so editing the table keeps it in sync.',
	'fromTable.kindBar': 'Bar',
	'fromTable.kindLine': 'Line',
	'fromTable.kindArea': 'Area',
	'fromTable.insert': 'Insert',
	'fromTable.cancel': 'Cancel',
	'fromTable.notInTable': 'Put the cursor inside a Markdown table first.',
	'fromTable.emptyTable': 'This table has a header but no rows.',
	'fromTable.noNumeric': 'This table has no numeric column to plot.',
	'fromTable.previewFailed': 'Could not build a preview from this table.',
	'fromTable.previewSource': 'table in this note',

	'hover.noData':
		'The fence line declares no data= source; this placeholder is not replaced.',
	'hover.unknownColumn': 'The data source has no column with this name.',
	'hover.available': 'Available columns',
	'hover.range': 'Range {min} – {max}',
	'hover.badCells': '{count} unparseable',
	'hover.moreRows': '+{count} rows',
	'hover.moreColumns': '+{count} columns',
	'hover.columnsSummary': '{count} columns',

	'menu.edit': 'Edit source',
	'menu.alignLeft': 'Align left',
	'menu.alignCenter': 'Align center',
	'menu.alignRight': 'Align right',
	'menu.widthPreset': 'Width {size} px',
	'menu.lockRatio': 'Lock aspect ratio',
	'menu.compactGrid': 'Compact layout',
	'menu.legend': 'Legend',
	'menu.dataLabels': 'Data labels',
	'menu.zoomSlider': 'Zoom slider',
	'menu.setCaption': 'Set caption…',
	'menu.copySource': 'Copy source',
	'menu.copyImage': 'Copy image…',
	'menu.exportImage': 'Export image…',
	'menu.copySvg': 'Copy SVG source',
	'menu.saveTemplate': 'Save as template…',
	'menu.createChart': 'Create chart…',
	'menu.zoomIn': 'Zoom in',
	'menu.resetSize': 'Reset size',
	'menu.dataMapping': 'Data mapping…',
	'menu.openDataSource': 'Open data source',
	'menu.layout': 'Layout & display',
	'menu.size': 'Size',
	'menu.data': 'Data',
	'menu.copyExport': 'Copy & export',
	'menu.delete': 'Delete block…',

	'caption.placeholder': 'Add a caption…',

	'saveTemplate.title': 'Save as template',
	'saveTemplate.hint':
		'Saves the chart source to the template gallery. Size, caption and data= stay with this note.',
	'saveTemplate.name': 'Name',
	'saveTemplate.placeholder': 'e.g. Monthly revenue',
	'saveTemplate.save': 'Save',
	'saveTemplate.cancel': 'Cancel',
	'saveTemplate.emptyName': 'Enter a name for the template.',

	'delete.title': 'Delete this block?',
	'delete.desc':
		'The whole fenced code block, including its source, is removed from the note.',
	'delete.cancel': 'Cancel',
	'delete.confirm': 'Delete',

	'export.title': 'Export image',
	'export.hint': 'Rendered at the size the block has in the note.',
	'export.format': 'Format',
	'export.formatDesc':
		'SVG keeps the diagram as vectors; PNG is ready to paste.',
	'export.background': 'Background',
	'export.bgWhite': 'White',
	'export.bgTransparent': 'Transparent',
	'export.bgTheme': 'Match theme',
	'export.scale': 'Scale',
	'export.scale1': '1x (screen size)',
	'export.scale2': '2x (retina)',
	'export.scale3': '3x (print)',
	'export.destination': 'Destination',
	'export.toDownload': 'Download',
	'export.toAttachment': 'Save to attachments',
	'export.toClipboard': 'Copy to clipboard',
	'export.submit': 'Export',
	'export.exporting': 'Exporting…',

	'lightbox.svgTitle': 'SVG diagram',
	'lightbox.chartTitle': 'Chart',
	'lightbox.csvTitle': 'Data table',
	'lightbox.qrTitle': 'QR code',
	'lightbox.hint':
		'Ctrl/Cmd + wheel to zoom · Alt-drag or middle-drag to pan · double-click to reset',

	'data.loading': 'Loading data…',
	'data.title': 'Data mapping',
	'data.source': 'Source',
	'data.error': 'Could not load the data source',
	'data.columns': 'Columns',
	'data.preview': 'First rows',
	'data.warnings': 'Cells that are not numbers',
	'data.typeNumber': 'number',
	'data.typeString': 'text',
	'data.used': 'used',
	'data.unused': 'not referenced',
	'data.rows': '{count} rows',
	'data.hint':
		'Reference a column in the option with @name. Write @@name for a literal @name.',
	'data.noteEncoding': 'Encoding: {encoding}',
	'data.noteDelimiter': 'Delimiter: {delimiter}',
	'data.noteBlockId': 'Block id: ^{id}',
	'data.noteCsvBlock': 'Read from a csv code block',
	'data.noteJson': 'Read as JSON',
	'data.noteJagged': 'Some rows have a different number of cells than the header.',
	'data.warningItem': 'Row {row} · {column}: {value}',

	'settings.defaultWidth.name': 'Default width',
	'settings.defaultWidth.desc':
		'Chart width in pixels when a block has no width param. Use 0 for full width.',
	'settings.defaultHeight.name': 'Default height',
	'settings.defaultHeight.desc':
		'Chart height in pixels when a block has no height param.',
	'settings.hideFrame.name': "Take over Obsidian's block chrome",
	'settings.hideFrame.desc':
		'Hides the full-width hover ring and the built-in "edit block" button around rendered blocks. The plugin supplies its own outline and ⋯ menu instead. Turn it off for Obsidian\'s original look.',
	'settings.adaptSvg.name': 'Adapt SVG colors in dark mode',
	'settings.adaptSvg.desc':
		'Lift text in SVG blocks that is too dark to read on the dark theme. Pale fills, strokes and color-coded artwork are left unchanged.',

	'notice.couldNotLocateBlock': 'Could not locate the block in this note.',
	'notice.couldNotResolveFile': 'Could not resolve the note file.',
	'notice.blockMoved': 'Block moved; changes not saved.',
	'notice.blockMovedLater': 'Block moved; later edits were not saved.',
	'notice.noClosingFence':
		'Block has no closing fence; edits were not saved.',
	'notice.couldNotSaveBlock': 'Could not save the chart block.',
	'notice.noEditorView': 'Could not access the editor view.',
	'notice.noChartHere': 'No chart block here.',
	'notice.notSvg': 'The block does not contain an SVG document.',
	'notice.sizeReset': 'Block size reset.',
	'notice.blockDeleted': 'Block deleted.',
	'notice.sourceCopied': 'Source copied to the clipboard.',
	'notice.sourceCopyFailed': 'Could not copy the source.',
	'notice.noSvgSource': 'This block has no SVG source.',
	'notice.svgCopied': 'SVG copied to the clipboard.',
	'notice.svgCopyFailed': 'Could not copy the SVG.',
	'notice.renderFailed': 'Could not render the block as an image.',
	'notice.imageCopied': 'Image copied to the clipboard.',
	'notice.clipboardRefused': 'The clipboard refused the image.',
	'notice.downloaded': 'Downloaded {name}.',
	'notice.savedLinked': 'Saved to {path} and linked below the block.',
	'notice.savedLinkCopied': 'Saved to {path}. Link copied to the clipboard.',
	'notice.saved': 'Saved to {path}.',
	'notice.templateSaved': 'Saved template "{name}".',
	'notice.templateSaveFailed': 'Could not save the template.',
	'notice.templateLimit': 'The template limit ({limit}) is reached.',
	'notice.templateDeleteFailed': 'Could not delete the template.',

	'error.emptyEcharts':
		'Empty echarts block. Write an ECharts option object, e.g. { xAxis: {}, yAxis: {}, series: [{ type: "bar", data: [1, 2, 3] }] }',
	'error.invalidJson5': 'Invalid JSON5',
	'error.notObject': 'The echarts block must contain an option object.',
	'error.emptySvg': 'Empty svg block. Write an <svg> element.',
	'error.csvEmpty': 'Empty csv block. Paste delimited data, one row per line.',
	'error.csvNoRows': 'The csv block has a header but no data rows.',
	'error.qrInvalid':
		'Could not build a QR code from this text. It is empty or too long.',
	'error.missingSvg': 'The svg block must contain an <svg> element.',
	'error.svgTooLarge': 'SVG is too large to render (over {limit} characters).',
	'error.invalidSvg': 'Invalid SVG',
	'error.svgSanitized': 'The SVG was removed by the sanitizer.',
	'error.atLine': 'Line {line}',
	'error.atPosition': 'Line {line} · column {column}',
	'error.renderFailed': 'Render failed: {detail}',
	'svg.renderAsCodeHint': 'Not recognized as an SVG diagram; showing source',
	'csv.sortHint': 'Click to sort',
	'csvChart.noRows': 'This CSV block has no data rows to chart.',
	'csv.rowsSummary': '{rows} rows · {columns} columns',
	'csv.truncated': 'showing the first {shown}',
	'csv.jagged': 'some rows have a different cell count',
	'csv.badCells': '{count} cells are not numbers',
	'error.dataUnavailable': 'Data sources are not available in this view.',
	'error.dataReadFailed': 'Could not read the data source: {detail}',
	'error.dataMissingDecl':
		'The option references {names} but the fence line declares no data= source.',
	'error.dataEmpty': 'The data= source is empty.',
	'error.dataRemote': 'Remote addresses are not allowed; point data= at a file in the vault.',
	'error.dataAbsolute': 'Use a path inside the vault, without an absolute path or "..".',
	'error.dataNoNotePath': 'Could not determine which note this block belongs to.',
	'error.dataFileMissing': 'No file in the vault matches data="{spec}".',
	'error.dataUnsupportedType':
		'data= must point at a {list} file, not .{ext}.',
	'error.dataTooLarge': 'The file is {size}; data sources are limited to {limit}.',
	'error.dataNoRows': 'The data source has a header but no rows.',
	'error.dataDelimiterSuspect':
		'The file parsed as a single column. The delimiter or the encoding may be wrong.',
	'error.dataBlockForm': 'Use data=#^block-id to reference a table in this note.',
	'error.dataBlockMissing': 'No block with id ^{id} in this note.',
	'error.dataBlockNotTable': 'Block ^{id} is not a Markdown table.',
	'error.dataBlockNotCsv': 'Block ^{id} is not a CSV data block.',
	'error.dataTooManyRows': 'The data source has {rows} rows; the limit is {limit}.',
	'error.dataUnknownColumn':
		'{names} matched no column in {source}. Available columns: {available}.',
	'error.dataInvalidJson': 'Invalid JSON: {detail}',
	'error.dataJsonShape':
		'Unsupported JSON layout. Use an array of objects, an array of arrays, or { columns: [...], rows: [[...]] }.',

	'notice.dataSourceMissing': 'No file in the vault matches data="{spec}".',
	'notice.dataBlockMissing': 'Could not locate block ^{id} in this note.',
} as const;

export type MessageKey = keyof typeof EN;

const ZH: Record<MessageKey, string> = {
	'dragResize': '拖动调整大小',
	'blockActions': '块操作',

	'editor.titleSvg': '编辑 SVG 块',
	'editor.titleEcharts': '编辑 echarts 块',
	'editor.titleCsv': '编辑 csv 块',
	'editor.titleQr': '编辑 qr 块',
	'editor.hint': 'Esc 关闭 · 编辑会自动保存',
	'editor.fenceHint': 'data= 与尺寸写在围栏行上',
	'editor.fenceHintPlain': '尺寸与对齐写在围栏行上',
	'editor.dataColumns': '数据列',
	'editor.dataLoading': '正在读取数据源…',
	'editor.dataFailed': '无法读取数据源',
	'editor.dataNone': '未引用',
	'editor.dataPick': '选择这张图读取的数据',
	'editor.dataPickPlaceholder': '搜索表格与数据文件…',
	'editor.dataPickEmpty': '本笔记没有带块 id 的表格，库内也没有数据文件。',
	'editor.dataClear': '清除数据源',
	'editor.kindTable': '本笔记的表格',
	'editor.kindCsvBlock': 'CSV 代码块',
	'editor.kindFile': '数据文件',
	'editor.previewFailed': '无法读取该数据源',

	'gallery.title': '插入图表模板',
	'gallery.insert': '插入',
	'gallery.hint': '选择模板查看预览 · 双击直接插入 · Esc 关闭',
	'gallery.delete': '删除模板',
	'gallery.deleteTitle': '删除这个模板？',
	'gallery.deleteDesc': '「{name}」将从画廊移除；来源笔记不受影响。',
	'gallery.deleteConfirm': '删除',

	'fromTable.command': '从表格创建图表',
	'fromTable.title': '从表格创建图表',
	'fromTable.hint': '图表通过 data= 引用这张表格，修改表格会同步更新。',
	'fromTable.kindBar': '柱状图',
	'fromTable.kindLine': '折线图',
	'fromTable.kindArea': '面积图',
	'fromTable.insert': '插入',
	'fromTable.cancel': '取消',
	'fromTable.notInTable': '请先把光标放在 Markdown 表格内。',
	'fromTable.emptyTable': '这张表只有表头，没有数据行。',
	'fromTable.noNumeric': '这张表没有可绘制的数值列。',
	'fromTable.previewFailed': '无法根据这张表生成预览。',
	'fromTable.previewSource': '本笔记的表格',

	'hover.noData': '围栏行没有声明 data=，这个占位符不会被替换成数据。',
	'hover.unknownColumn': '数据源里没有这一列。',
	'hover.available': '可用列',
	'hover.range': '范围 {min} – {max}',
	'hover.badCells': '{count} 个值无法解析',
	'hover.moreRows': '+{count} 行',
	'hover.moreColumns': '+{count} 列',
	'hover.columnsSummary': '{count} 列',

	'menu.edit': '编辑源码',
	'menu.alignLeft': '左对齐',
	'menu.alignCenter': '居中',
	'menu.alignRight': '右对齐',
	'menu.widthPreset': '宽度 {size} px',
	'menu.lockRatio': '锁定宽高比',
	'menu.compactGrid': '紧凑布局',
	'menu.legend': '图例',
	'menu.dataLabels': '数据标签',
	'menu.zoomSlider': '缩放条',
	'menu.setCaption': '设置图注…',
	'menu.copySource': '复制源码',
	'menu.copyImage': '复制为图片…',
	'menu.exportImage': '导出图片…',
	'menu.copySvg': '复制 SVG 源码',
	'menu.saveTemplate': '存为模板…',
	'menu.createChart': '创建图表…',
	'menu.zoomIn': '放大查看',
	'menu.resetSize': '重置尺寸',
	'menu.dataMapping': '数据映射…',
	'menu.openDataSource': '打开数据源',
	'menu.layout': '布局与显示',
	'menu.size': '尺寸',
	'menu.data': '数据',
	'menu.copyExport': '复制与导出',
	'menu.delete': '删除块…',

	'caption.placeholder': '添加图注…',

	'saveTemplate.title': '存为模板',
	'saveTemplate.hint':
		'把图表源码保存到模板画廊；尺寸、图注与 data= 数据源仍留在本笔记。',
	'saveTemplate.name': '名称',
	'saveTemplate.placeholder': '例如：月度营收',
	'saveTemplate.save': '保存',
	'saveTemplate.cancel': '取消',
	'saveTemplate.emptyName': '请先填写模板名称。',

	'delete.title': '删除这个块？',
	'delete.desc': '整个围栏代码块（含源码）都会从笔记中移除。',
	'delete.cancel': '取消',
	'delete.confirm': '删除',

	'export.title': '导出图片',
	'export.hint': '按块在笔记中的实际尺寸渲染。',
	'export.format': '格式',
	'export.formatDesc': 'SVG 保留矢量图形，PNG 可直接粘贴使用。',
	'export.background': '背景',
	'export.bgWhite': '白色',
	'export.bgTransparent': '透明',
	'export.bgTheme': '跟随主题',
	'export.scale': '倍数',
	'export.scale1': '1x（屏幕尺寸）',
	'export.scale2': '2x（高分屏）',
	'export.scale3': '3x（印刷）',
	'export.destination': '去向',
	'export.toDownload': '下载',
	'export.toAttachment': '保存到附件',
	'export.toClipboard': '复制到剪贴板',
	'export.submit': '导出',
	'export.exporting': '正在导出…',

	'lightbox.svgTitle': 'SVG 图解',
	'lightbox.chartTitle': '图表',
	'lightbox.csvTitle': '数据表',
	'lightbox.qrTitle': '二维码',
	'lightbox.hint':
		'Ctrl/⌘ + 滚轮缩放 · Alt 拖动或中键拖动平移 · 双击复位',

	'data.loading': '正在读取数据…',
	'data.title': '数据映射',
	'data.source': '数据源',
	'data.error': '无法读取数据源',
	'data.columns': '列',
	'data.preview': '前几行',
	'data.warnings': '无法转换为数字的单元格',
	'data.typeNumber': '数值',
	'data.typeString': '文本',
	'data.used': '已引用',
	'data.unused': '未引用',
	'data.rows': '{count} 行',
	'data.hint': '在 option 中用 @列名 引用整列；写 @@列名 得到字面量 @列名。',
	'data.noteEncoding': '编码：{encoding}',
	'data.noteDelimiter': '分隔符：{delimiter}',
	'data.noteBlockId': '块 id：^{id}',
	'data.noteCsvBlock': '来自 csv 代码块',
	'data.noteJson': '按 JSON 读取',
	'data.noteJagged': '部分行的单元格数与表头不一致。',
	'data.warningItem': '第 {row} 行 · {column}：{value}',

	'settings.defaultWidth.name': '默认宽度',
	'settings.defaultWidth.desc':
		'块未写 width 参数时的宽度（像素）。填 0 表示占满行宽。',
	'settings.defaultHeight.name': '默认高度',
	'settings.defaultHeight.desc':
		'块未写 height 参数时的高度（像素）。',
	'settings.hideFrame.name': '接管 Obsidian 自带的块外框',
	'settings.hideFrame.desc':
		'隐藏渲染块周围那圈满宽的 hover 边框，以及 Obsidian 自带的「编辑这个区块」按钮；改由插件自己的虚线框与「⋯」菜单提供。关闭则保留 Obsidian 原样。',
	'settings.adaptSvg.name': '暗色模式下自动调整 SVG 颜色',
	'settings.adaptSvg.desc':
		'暗色主题下把 SVG 中过暗、看不清的文字提亮。浅色填充、描边与用颜色编码的图形不做改动。',

	'notice.couldNotLocateBlock': '未能在当前笔记中定位该块。',
	'notice.couldNotResolveFile': '无法解析笔记文件。',
	'notice.blockMoved': '块位置已变动，改动未保存。',
	'notice.blockMovedLater': '块位置已变动，后续改动未保存。',
	'notice.noClosingFence': '块缺少结束围栏，改动未保存。',
	'notice.couldNotSaveBlock': '保存图表块失败。',
	'notice.noEditorView': '无法访问编辑器视图。',
	'notice.noChartHere': '光标处没有图表块。',
	'notice.notSvg': '该块内不包含 SVG 文档。',
	'notice.sizeReset': '已重置为默认尺寸。',
	'notice.blockDeleted': '块已删除。',
	'notice.sourceCopied': '源码已复制到剪贴板。',
	'notice.sourceCopyFailed': '复制源码失败。',
	'notice.noSvgSource': '该块没有 SVG 源码。',
	'notice.svgCopied': 'SVG 已复制到剪贴板。',
	'notice.svgCopyFailed': '复制 SVG 失败。',
	'notice.renderFailed': '无法将该块渲染为图片。',
	'notice.imageCopied': '图片已复制到剪贴板。',
	'notice.clipboardRefused': '剪贴板拒绝了该图片。',
	'notice.downloaded': '已下载 {name}。',
	'notice.savedLinked': '已保存到 {path}，并在块下方插入链接。',
	'notice.savedLinkCopied': '已保存到 {path}，链接已复制到剪贴板。',
	'notice.saved': '已保存到 {path}。',
	'notice.templateSaved': '已保存模板「{name}」。',
	'notice.templateSaveFailed': '无法保存模板。',
	'notice.templateLimit': '模板数量已达上限（{limit}）。',
	'notice.templateDeleteFailed': '无法删除模板。',

	'error.emptyEcharts':
		'echarts 块为空。请写入一个 ECharts option 对象，例如 { xAxis: {}, yAxis: {}, series: [{ type: "bar", data: [1, 2, 3] }] }',
	'error.invalidJson5': 'JSON5 解析失败',
	'error.notObject': 'echarts 块的内容必须是一个 option 对象。',
	'error.emptySvg': 'svg 块为空。请写入一个 <svg> 元素。',
	'error.csvEmpty': 'csv 块为空。请粘贴分隔符分隔的数据，每行一条记录。',
	'error.csvNoRows': 'csv 块只有表头，没有数据行。',
	'error.qrInvalid': '无法根据这段文本生成二维码：内容为空或过长。',
	'error.missingSvg': 'svg 块内必须包含 <svg> 元素。',
	'error.svgTooLarge': 'SVG 过大，无法渲染（超过 {limit} 个字符）。',
	'error.invalidSvg': 'SVG 无效',
	'error.svgSanitized': '该 SVG 被安全过滤移除。',
	'error.atLine': '第 {line} 行',
	'error.atPosition': '第 {line} 行 · 第 {column} 列',
	'error.renderFailed': '渲染失败：{detail}',
	'svg.renderAsCodeHint': '未识别为 SVG 图，按源码显示',
	'csv.sortHint': '点击排序',
	'csvChart.noRows': '这个 CSV 块没有可绘制的数据行。',
	'csv.rowsSummary': '{rows} 行 · {columns} 列',
	'csv.truncated': '仅显示前 {shown} 行',
	'csv.jagged': '部分行的单元格数不一致',
	'csv.badCells': '{count} 个单元格不是数值',
	'error.dataUnavailable': '当前视图无法访问数据源。',
	'error.dataReadFailed': '数据源读取失败：{detail}',
	'error.dataMissingDecl':
		'option 引用了 {names}，但围栏行没有声明 data= 数据源。',
	'error.dataEmpty': 'data= 数据源为空。',
	'error.dataRemote': '不允许远程地址，请把 data= 指向库内文件。',
	'error.dataAbsolute': '请使用库内相对路径，不能是绝对路径或包含 “..”。',
	'error.dataNoNotePath': '无法确定该块所属的笔记。',
	'error.dataFileMissing': '库内找不到与 data="{spec}" 匹配的文件。',
	'error.dataUnsupportedType': 'data= 只能指向 {list} 文件，而不是 .{ext}。',
	'error.dataTooLarge': '文件为 {size}，数据源上限为 {limit}。',
	'error.dataNoRows': '数据源只有表头，没有数据行。',
	'error.dataDelimiterSuspect': '该文件被解析为单列，分隔符或编码可能有误。',
	'error.dataBlockForm': '请用 data=#^块id 引用本笔记内的表格。',
	'error.dataBlockMissing': '本笔记内没有 id 为 ^{id} 的块。',
	'error.dataBlockNotTable': '块 ^{id} 不是 Markdown 表格。',
	'error.dataBlockNotCsv': '块 ^{id} 不是 CSV 数据块。',
	'error.dataTooManyRows': '数据源有 {rows} 行，上限为 {limit} 行。',
	'error.dataUnknownColumn': '{names} 在 {source} 中没有匹配的列。可用列：{available}。',
	'error.dataInvalidJson': 'JSON 解析失败：{detail}',
	'error.dataJsonShape':
		'无法识别的 JSON 结构。可用：对象数组、数组的数组，或 { columns: [...], rows: [[...]] }。',

	'notice.dataSourceMissing': '库内找不到与 data="{spec}" 匹配的文件。',
	'notice.dataBlockMissing': '当前笔记中无法定位块 ^{id}。',
};

const TABLES: Record<Locale, Record<MessageKey, string>> = { en: EN, zh: ZH };

/**
 * Obsidian reports its UI language through moment (the same value it feeds
 * its own date formatting). Anything starting with `zh` — `zh`, `zh-cn`,
 * `zh-tw` — is served the Chinese table; everything else falls back to
 * English. `getLanguage()` would be the modern API but needs Obsidian 1.8.7,
 * well above this plugin's minimum.
 */
export function detectLocale(): Locale {
	let raw = '';
	try {
		raw = moment.locale() ?? '';
	} catch {
		raw = '';
	}
	return raw.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

const active: Locale = detectLocale();

/** Translates a message key, filling `{name}` placeholders. */
export function t(
	key: MessageKey,
	vars?: Record<string, string | number>,
): string {
	const table = TABLES[active];
	let text: string = table[key] ?? EN[key];
	if (vars) {
		for (const [name, value] of Object.entries(vars)) {
			text = text.split(`{${name}}`).join(String(value));
		}
	}
	return text;
}
