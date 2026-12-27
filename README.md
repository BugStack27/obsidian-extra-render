# Content Extra Render

![Content Extra Render](assets/cover.svg)

Render `echarts` fenced code blocks as interactive [ECharts](https://echarts.apache.org/) charts, `svg` fenced blocks as safe SVG diagrams, `csv` blocks as sortable data tables and `qr` blocks as QR codes — in reading view and live preview, with captions, drag-to-resize and export.

## Installation

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/BugStack27/obsidian-extra-render/releases/latest).
2. Copy them into `<Vault>/.obsidian/plugins/content-extra-render/`.
3. Reload Obsidian and enable **Content Extra Render** in **Settings → Community plugins**.

Manual builds: see [Development](#development).

## Usage

Write an `echarts` fenced code block containing only the ECharts option:

````markdown
```echarts
{
  title: { text: 'Weekly sales' },
  tooltip: {},
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  yAxis: {},
  series: [{ type: 'bar', data: [5, 20, 36, 10, 10] }]
}
```
````

The block body is parsed as **JSON5**, so comments and trailing commas are allowed:

````markdown
```echarts
{
  // line chart
  xAxis: { type: 'category', data: ['A', 'B', 'C'] },
  yAxis: {},
  series: [{ type: 'line', data: [1, 2, 3] },],
}
```
````

Invalid options never break the note: the block shows a diagnosis instead of a chart — the localized error, the line and column when the parser reports them, the raw parser output, and the original source with the failing line highlighted.

## Chart templates

Writing an option from scratch is the hard part when you are new to ECharts. While editing a note, **Insert chart template** in the command palette — or in the editor's right-click menu — opens a gallery of ready-to-run charts: pick a chart type on the left, see the real rendered preview on the right, then click **Insert** (or double-click the entry) to drop a complete `echarts` block at the cursor.

| Family | Templates |
|--------|-----------|
| Basic | Bar, line, donut, scatter |
| Combination | Dual-axis bar + line, stacked area, grouped bars |
| Statistical | Candlestick, box plot, heatmap |
| Relational & hierarchy | Sankey, relationship graph, treemap, sunburst |

- Every template carries inline sample data and a short comment explaining its data shape, so it renders as soon as it is inserted.
- The inserted block is a normal `echarts` block: `data=` sources, resize, alignment, captions, export and the split editor all work as usual.
- The preview runs through the same parser and renderer as the note, so a template that failed to parse would show the usual diagnosis instead of a chart.
- Template names, descriptions and the comments inside the inserted source follow Obsidian's language.
- No network requests and no script execution — templates are JSON5 only.

### Personal templates

**⋯ → Copy & export → Save as template…** stores the block's chart source under a name. Saved charts appear in **Insert chart template** under **My templates**, preview and insert like the built-ins, and can be deleted from the list (hover an entry). Templates live in the plugin's `data.json`; up to 100 are kept. Only echarts blocks without a `data=` source can be saved — their placeholders point at a table in this note, which would not travel with the template.

## Charts from tables

Put the cursor inside a Markdown table and run **Create chart from table** from the command palette or the editor's right-click menu. Pick bar, line or area on the left; the right pane previews the chart with the table's own data; **Insert** writes:

- a `^tbl-xxxxxx` block id on the line below the table when it has none,
- an `echarts` block right after it, with `data=#^tbl-xxxxxx` and `@column` placeholders.

The first text column becomes the category axis and every remaining numeric column becomes a series. Without a text column the first numeric column is the category; a single numeric column charts against row indices. Editing the table keeps the chart in sync. Pie charts are not generated on purpose: a pie needs `{name, value}` pairs, while `@column` replaces whole columns — use a template with inline data instead. Columns with duplicate, empty or `@`-prefixed names cannot be referenced safely and are skipped.

## External data

A chart can read its series from a file instead of carrying them inline. Add `data=` to the fence line and reference whole columns with `@name`:

````markdown
```echarts data=sales.csv
{
  title: { text: 'Monthly revenue' },
  xAxis: { type: 'category', data: '@month' },
  series: [
    { type: 'line', name: 'Revenue', data: '@revenue' },
    { type: 'line', name: 'Cost', data: '@cost' }
  ]
}
```
````

`data=` accepts two forms:

| Form | Reads | Example |
|------|-------|---------|
| A file in the vault | CSV, TSV, TXT or JSON, resolved like a wiki link relative to the note | `data=sales.csv` |
| A table in this note | A Markdown table addressed by its block id | `data=#^tbl-a1b2` |

Everything else about the block is unchanged: any ECharts option works, the body is still JSON5, and no script is ever executed.

### Placeholders

- A placeholder is the **whole** string: `"@revenue"` becomes that column's values; `"total: @revenue"` is left as written.
- `"@@revenue"` produces the literal `"@revenue"`, for text that starts with an at sign.
- Placeholders work anywhere a value may appear, including nested arrays (several series derived from one column) and object keys.
- A placeholder that names no column is an error listing the columns that do exist, and the offending `@name` is marked with a red background in the error panel's source. It is never passed through: ECharts would otherwise receive the string `"@revenue"` as data and draw an empty chart that looks like a successful render.
- An option that references placeholders while the fence line declares no `data=` fails with a clear error instead of drawing that blank chart.
- In live preview and source mode, `@name` placeholders inside the block are tinted like variables. **Hover one to see its column card**: type, row count, the first values, the unparseable-cell count, the numeric range and the source. A name that matches no column — or a block whose fence line declares no `data=` — opens the error variant of the card, listing the columns that do exist.
- In the split editor, placeholders are rendered as accent-coloured chips so a mapping is visible before the chart renders.

### How values are read

- Encoding: UTF-8 is tried first, then GB18030 (spreadsheet exports on Chinese Windows are frequently GBK). A UTF-8 BOM is stripped.
- Delimiter: `,`, tab or `;`, chosen by which one splits the first lines consistently. `.tsv` files always use tab.
- Column type: sampled from the first 50 non-empty cells. A column is numeric only when every sampled cell parses as a number.
- Numeric cleaning stays unambiguous: thousands separators and currency marks are dropped, `12%` becomes `12` (the sign is dropped, the value is **not** divided by 100). European decimal commas are left alone rather than guessed at.
- Empty cells and `-`, `N/A`, `null`, `NaN` become `null`, which ECharts renders as a gap — not as zero.
- A cell that cannot be read in a numeric column becomes `null` and is listed in the data mapping dialog; it does not turn the whole column into text.

JSON files accept three shapes, each mapped directly:

| Shape | Columns |
|-------|---------|
| `[{ "month": "Jan", "revenue": 12 }, …]` | the union of every object's keys, in first-seen order |
| `[["month","revenue"], ["Jan", 12], …]` | the first array when it is all text, otherwise `column 1…n` |
| `{ "columns": […], "rows": [[…]] }` | as given |

Anything else is refused with a message rather than guessed at.

### Data mapping dialog

**⋯ → Data mapping…** shows the encoding, the delimiter, every column with its inferred type, which columns the option references, and the cells that could not be read. It is available even when the source failed to load, which is when it matters most.

### Limits and live reload

- Sources are limited to 5 MB and 100 000 rows; larger files are refused with a message rather than stalling the editor.
- Editing a referenced file re-renders the charts that read it.
- Editing a table inside the note updates them too, about half a second after typing pauses. That path reads the editor buffer rather than the saved file, because the file and the metadata cache both lag behind the buffer. The chart is updated in place, so it neither flashes nor loses its zoom state.
- One source per block, and no column slicing: take a subset with `dataZoom`, or trim the file. Referencing another block's *rendered* output is not supported — a block reads source text only, never the DOM.

## SVG blocks

A `svg` fenced block containing an SVG document renders as a diagram:

````markdown
```svg
<svg viewBox="0 0 200 100" role="img" xmlns="http://www.w3.org/2000/svg">
  <title>A simple diagram</title>
  <rect x="10" y="10" width="180" height="80" rx="8" fill="#eef"/>
  <text x="100" y="58" text-anchor="middle" fill="#0C447C">Hello</text>
</svg>
```
````

- The body renders only when, after any `<?xml?>` declaration, doctype or comments, it starts with `<svg`. Otherwise the block stays a normal code block — with a one-line hint above it — so notes that use ```svg to show source keep working.
- Without a `height` param the diagram keeps its `viewBox` ratio: it fills the line width and the height follows. Dragging changes only the width, and `width=` is written back.
- With a `height` param the block becomes a fixed frame; the drawing letterboxes inside it according to `preserveAspectRatio`.
- `<style>` rules are rewritten so they only apply inside the diagram; `@import`, `@font-face`, `@keyframes` and external `url()` are dropped. Presentation attributes and per-element `style="…"` always work.
- Malformed SVG shows a diagnosis instead of a diagram — the localized error, the line and column from the XML parser, the raw parser output, and the source with the failing line highlighted.

## CSV blocks

A `csv` fenced block renders its body as a data table:

````markdown
```csv
month,revenue,cost
2024-01,128,96
2024-02,143,101
```
````

- The first row is the header; empty header cells become `column N`.
- Delimiters are detected (comma, tab or semicolon); quoted fields may contain delimiters and line breaks.
- Numeric columns are right-aligned. Click a header to sort ascending → descending → source order; missing cells show as `—` and sink to the bottom.
- At most 500 rows are drawn; the footer shows the row and column counts and flags truncated views, ragged rows and non-numeric cells.
- `width`, `height`, `caption`, alignment, dragging and the zoom viewer work as for charts. Without `height` the table grows with its content up to 420px; with `height` the body scrolls inside the frame.
- **Create chart…** in the **⋯** menu opens the same bar / line / area picker used by table charts. The block gains a `^tbl-xxxxxx` id when it has none (an existing id is reused), and a chart block with `data=#^tbl-xxxxxx` is inserted right below it.
- A csv table has no image export; copy its source or edit it instead.
- Give the block an id (`^tbl-x` on its own line after the closing fence) and charts can read it with `data=#^tbl-x` and `@column` placeholders. The data-source picker lists csv blocks next to Markdown tables.

## QR blocks

A `qr` fenced block encodes its body as a QR code:

````markdown
```qr
https://example.com/report
```
````

- The body is the text or URL to encode (trimmed); empty or over-capacity text shows a diagnosis instead.
- QR codes stay black on a white card, so they scan in dark mode too.
- Default width is 200px (capped at 320px when the default width setting is larger); dragging changes only the width and the code stays square. With a `height` param the code letterboxes inside a fixed frame.
- Captions, alignment, the zoom viewer, PNG export and SVG export (or **Copy SVG source**) all work.

## Resizing

Hover a block and drag the handle in its bottom-right corner. On release the size is written back to the fence line, so it persists across sessions and devices:

````markdown
```echarts width=600 height=360
{ ... }
````

- Minimum size is 240 × 140.
- Without a `width` param the block fills the line width; without a `height` param the default height from settings applies. SVG, CSV and QR blocks derive their height from their width instead (SVG keeps its ratio, CSV grows up to 420px, QR stays square).
- SVG and QR blocks without a `height` param stay aspect-locked while dragging; with a `height` param they resize freely like charts.
- Other params on the fence line are preserved.

## Layout params

`align` controls how a block sits in the note:

````markdown
```echarts width=600 height=360 align=center
{ ... }
````

- `align=left` (default) / `align=center` / `align=right` — only meaningful when the block is narrower than the line. Changing it from the menu writes the param back to the fence line, and the block updates immediately (no re-render needed).
- `ratio=lock` — dragging keeps the current width-to-height ratio, so a chart is never squashed. Toggle it with **Lock aspect ratio** in the menu.
- `grid=loose` — keeps ECharts' own padding (`bottom: 60`, sides `10%`) instead of fitting the plot closely around the axis labels. Compact is the default because that padding is painted inside the canvas and shows up as a wide gap before a caption. Toggle it per block with **Compact layout** in the menu.
- `legend=off` — hides the legend when the option defines one.
- `labels=on` — turns on data labels for every series (existing label settings are kept).
- `zoom=slider` — adds inside zoom plus a slider below the plot; an option that already defines `dataZoom` keeps its own untouched.

The last three are toggled under **⋯ → Layout & display**. Their defaults (`legend` on, `labels` off, `zoom` off) write no token; only a non-default choice appears on the fence line.

### Captions

A caption is a `caption="…"` param — the block equivalent of an image's alt text — and is drawn under the figure like an image caption:

````markdown
```echarts width=600 caption="图 1　每周销量，按地区拆分"
{ ... }
````

- **Click the caption to edit it in place**: it turns into a text field, `Enter` or clicking away saves, `Esc` discards. **Set caption…** in the **⋯** menu opens the same field when there is no caption yet.
- The caption is muted, centred and wraps with the block; it doubles as the title of the **Zoom in** dialog.
- Values with spaces must be quoted; use `\"` for a quote inside. Clear the text to remove the param.

## Editing behavior

- **Live preview**: a block renders as soon as the cursor is outside it. Move the cursor into the block (or click it) to edit the source; move out to render again. Click the rendered chart's own controls (tooltip, legend, zoom) to interact with it.
- **Source mode**: blocks always stay as plain code.
- **Reading view**: blocks always render. Hover a block and use the **⋯** menu in its top-left corner to edit the source, copy or export it, or enlarge it.

## Block actions

Hover a rendered block and click **⋯** in the top-left corner. The menu acts on that block only. **Layout**, **Size**, **Data** and **Copy & export** open a second level on hover:

- **Edit source** — Opens the split editor (same as double-clicking a block in live preview).
- **Zoom in** — Opens the block in a viewer nearly full screen. In live preview you can also **Alt+click** the block. Inside: **Ctrl/Cmd + wheel** (or pinch) zooms around the pointer, **Alt-drag**, the middle button or a drag on the empty area pans, **double-click** resets to fit.
- **Set caption…** — Turns the caption under the block into a text field. Click the caption itself for the same thing.
- **Create chart…** — csv blocks only. Opens the bar / line / area picker and writes the block id plus a `data=`-bound chart below the table.
- **Layout & display**
  - **Align left / center / right** — Writes `align=` to the fence line; the current choice is ticked.
  - **Compact layout** — echarts only. Ticked = the grid hugs the axis labels; unticked writes `grid=loose` for ECharts' original padding.
  - **Legend / Data labels / Zoom slider** — echarts only. Each toggle writes `legend=off`, `labels=on` or `zoom=slider` and applies immediately.
- **Size**
  - **Width 400 / 600 / 800 px** — One-click width instead of dragging; the current width is ticked.
  - **Lock aspect ratio** — Writes `ratio=lock`; dragging then changes only the width and the height follows.
  - **Reset size** — Deletes `width`/`height` from the fence line, restoring the defaults.
- **Data** (echarts blocks with a `data=` source only)
  - **Data mapping…** — Opens the resolved table: encoding, delimiter, column types, which columns the option uses, and cells that could not be read.
  - **Open data source** — A file opens the way Obsidian opens that type; a `#^block-id` scrolls this note to the table and selects it. Navigation only — it never edits the data.
- **Copy & export**
  - **Copy source** — Puts the block body on the clipboard.
  - **Copy image…** — Renders the block to PNG and puts it on the clipboard. Opens the export dialog so the background can be chosen. Not offered for csv blocks, which have no image.
  - **Export image…** — Opens the export dialog: format (PNG, or SVG for `svg` and `qr` blocks), background, scale (1x/2x/3x) and destination (download, save to attachments, replace block in place, or clipboard).
  - **Copy SVG source** — Copies the sanitized SVG document, ready for Figma or another editor (svg and qr blocks).
  - **Save as template…** — echarts blocks without a `data=` source only; see Personal templates.
- **Replace with image…** — Opens the export dialog with **Replace block in place** selected: saves a PNG (metadata included) and swaps the whole code block for an image link at the same spot. See "Replace with image and restore" below.
- **Cut block** — Puts the whole fenced block (fence line with its params, body and closing fence) on the clipboard and removes it from the note, so the identical block can be pasted anywhere else. If the clipboard refuses the copy, the block stays in place.
- **Delete block…** — Removes the whole fenced block, source included, after a confirmation.

### Exported images and the theme

The export background is chosen per export, and it decides the theme used to render:

- **White** — the block is re-rendered with the light theme and the pristine (pre-adaptation) SVG colors, so charts authored for a white page come out dark-on-white and stay readable in Word or a web page.
- **Transparent** — no background fill; text keeps the colors of the active theme.
- **Match theme** — the note's own background color, i.e. what you see on screen.

Images exported with **Save to attachments** or **Replace block in place** are saved where Obsidian's **Default location for new attachments** setting points (on Obsidian 1.5.7+; older versions save next to the note as `example.png`, `example 1.png`, …). **Save to attachments** inserts a `![[example.png]]` link right below the block; if the note cannot be edited at that moment, the link is copied to the clipboard instead.

Downloaded and saved PNGs also carry the fence language, source and all params (`width`, `height`, `align`, `caption`, `ratio=lock`, `grid`, `legend`, `labels`, `zoom`, `data`) in an `iTXt` chunk (`content-extra-render`), so the image stays self-describing and can be rebuilt into a code block. Viewers ignore the chunk; images copied to the clipboard carry the same metadata too, so a pasted copy can still be restored.

### Replace with image and restore

Publishing plugins often understand images but not rendered code blocks. **Replace with image…** in the **⋯** menu (not offered for csv blocks) opens the export dialog with **Replace block in place** selected:

- Only PNG is offered for this destination, because the PNG text chunk carries the code that makes restoring possible.
- On **Export**, the image is saved according to Obsidian's attachment folder setting and the whole fenced block is replaced in place by `![[path]]`. At 2x/3x the embed gets a width alias (`![[path|600]]`) so the note keeps the block's on-screen size; at 1x the link stays plain.
- In live preview the replacement is an ordinary editor change, so **Ctrl/⌘+Z** undoes it.
- The block's caption, `data=` source and layout switches are not shown next to the image; they live in its metadata and come back on restore.

To turn an image back into a code block, right-click the embedded image in a note (reading view or live preview) and choose **Restore code block**. The item is added to the menu already shown for the image instead of opening a second one: in live preview Obsidian's native editor menu gets the item next to its usual entries (`editor-menu`), and image menus built through Obsidian's link context menu — such as the gogoga-image plugin's image menu — receive it through the `file-menu` event; only in a bare reading view with no other menu handler does the plugin open Obsidian's per-event menu itself (`Menu.forEvent`). It only appears on images that carry block metadata; ordinary images are untouched. The image link is replaced in place by the original fenced block, and the image file is moved to Obsidian's trash according to your **Deleted files** setting. If the same image is still embedded elsewhere in the vault, the file is kept and a notice says so. Images exported before the metadata carried `data=` and layout switches still restore, with those fields at their defaults.

**Copy image…** also embeds the metadata in the clipboard PNG. A block image pasted back into a note can be restored even when another plugin re-encodes the paste (for example gogoga-image compresses pasted images to WebP): the plugin matches the pasted clipboard bytes against the recently copied block, writes the metadata into the new PNG when possible, and keeps a sidecar record in the plugin's `data.json` for formats that cannot carry the PNG text chunk (such as WebP). The sidecar entry follows renames and is removed when the image is deleted.

## Split editor

Iterating on a chart normally means switching between source and rendered state. Hover a rendered block — in live preview or reading view — and choose **Edit source** from the **⋯** menu (in live preview you can also double-click the chart) to open a split editor instead: highlighted source on the left, the live chart on the right.

- Edits are written back to the note after a short pause (about 400 ms), so the undo history stays grouped in batches and the block behind stays in sync.
- The editor only holds the fence **body**, so a strip above the panes repeats the fence line settings — `width`, `height`, `align`, `ratio=lock`, `grid=loose` and `data=`. The `data=` chip is a button: **click it to pick a new source** (a table with a block id in this note, or any data file in the vault), **hover it to preview** what it currently resolves to.
- When the block has a `data=` source, its columns are listed above the source with their inferred types. **Hovering a column shows the same column card; clicking inserts `"@name"` at the cursor** (bare `@name` when the cursor is already inside a quoted string). A mistyped column is the one error a chart cannot show, so the list doubles as the spelling reference.
- In the source, `@column` placeholders are tinted like variables, so the mapping is visible before the chart is rendered. `@@name` and `a@b.com` are left alone.
- In reading view the draft is written straight to the file and the note re-renders in place.
- Two blocks that are completely identical (same source and same surrounding lines) cannot be told apart, so the editor refuses to save them and shows a notice.
- Close with **Esc** or **Ctrl/Cmd + Enter**. The cursor returns to the start of the block body.
- `echarts` source is highlighted as JSON5 (comments, unquoted keys, single quotes); `svg` source as XML.
- `csv` and `qr` blocks open in the same editor: plain text on the left, the live table or QR code on the right.
- Invalid source shows the parse error in the preview pane while you keep editing.
- If the block moves or loses its closing fence while the editor is open, writing stops with a notice instead of editing another block.
- The command **Edit chart source** opens the same editor for the block containing the cursor, including in source mode.
- Block size is still changed by dragging the handle on the rendered block, not in the editor.

## Theme

Charts follow the active theme: the built-in ECharts dark theme is used in dark mode, and the chart background stays transparent so it blends with the note. Two shapes need extra blending: timeline options keep the theme background inside `baseOption`, and calendar day cells receive a theme fill — both are painted transparent unless the option sets its own color, so no stray rectangle appears behind them.

Options commonly hard-code text colors for a white page (e.g. a near-black title). In dark mode the plugin lifts such text colors until they reach a 4.5:1 contrast ratio against the note background — hue and alpha are kept, so `#0F172A` becomes a soft light slate rather than an unreadable dark navy. Only text colors are adjusted: series colors, axis and grid lines, and the `color` palette are left exactly as written. Titles, subtext, legends, axis labels, series labels, gauge text, and tooltips all get the treatment. A chart that sets its own light `backgroundColor` is treated as light-authored and left untouched.

SVG diagrams get the same treatment for text: in dark mode `<text>`/`<tspan>` fills that fail the contrast target against the note background are lifted, while shape fills, strokes, gradients and colors used as data encoding are never touched. Turn it off with **Adapt SVG colors in dark mode**. For full theme control, author with `fill="currentColor"`.

## Supported chart types

Tree-shaken bundle, registered once at load, no CDN:

- Series: bar, line, lines, pie, scatter, effectScatter, gauge, radar, funnel, heatmap, candlestick, boxplot, treemap, sunburst, sankey, graph, tree
- Components: title, tooltip, grid, legend, dataZoom, toolbox, markPoint, markLine, markArea, visualMap, geo, dataset, transform, axisPointer, universalTransition, timeline, calendar, polar, brush, graphic

Timeline options keep their layout in `baseOption`/`options`; the compact grid is not injected there. Not registered: `map` series (needs user-provided GeoJSON registration), 3D/GL charts. Such options show an error message when rendered.

## Settings

**Settings → Community plugins → Content Extra Render**:

- **Default width** — width in pixels when a block has no `width` param. `0` = full width. QR codes use 200px (capped at 320px) when this is `0`.
- **Default height** — height in pixels when a block has no `height` param. Default `360`. SVG, CSV and QR blocks derive their height from their width instead.
- **Adapt SVG colors in dark mode** — lift too-dark SVG text in dark mode. Default on.
- **Take over Obsidian's block chrome** — hides the full-width hover ring and the built-in `</>` "edit block" button around rendered blocks, leaving the plugin's own dashed outline and **⋯** menu. On by default; turn it off for Obsidian's original look. Takes effect immediately.

## Language

Every piece of plugin UI text — the block actions menu, dialogs, notices, setting names and descriptions, and block error messages — follows Obsidian's language (**Settings → About → Language**). English and 简体中文 are shipped; any other language falls back to English. Obsidian applies a language change after a restart.

## Privacy

The plugin works fully offline:

- No network requests of any kind.
- No script execution: the echarts block body is parsed with JSON5, never `eval`/`Function`. This means JavaScript-only features such as `formatter` functions are not supported — use the string form (e.g. `formatter: '{b}: {c}'`) where ECharts allows it.
- `data=` sources are read-only, and only from inside the vault: absolute paths, `..` and remote addresses are refused. CSV/TSV files are read as text and parsed as data; a Markdown table is read from the note source, never from the rendered DOM.
- `svg` blocks are sanitized before rendering: `<script>`, `foreignObject`, SMIL animation, HTML elements smuggled through `title`/`desc`, `on*` event attributes, remote-fetch attributes (`src`, `srcset`, `ping`, …), non-local `href`/`xlink:href` (only `#id` references survive), `xml:base`, `@import`, `image-set` and external `url()` in styles are stripped. Stylesheet rules are scoped to their diagram (`@media`/`@supports` are kept, scoped too); `@font-face`/`@keyframes` are dropped. A diagram cannot execute code or load remote resources.
- The only note edits happen when you drag-resize a block, change its alignment, size or display switches from the **⋯** menu (the fence line of that block is updated), add a caption, insert a chart from a table (the table gains a block id and a chart block follows it), save an exported image (a line is inserted below the block), replace a block with an image (the fenced block becomes an image link), restore an image to a code block (that image link becomes a fenced block again), or edit a block source in the split editor (the fence body of that block is rewritten). Settings, personal templates and sidecar metadata for pasted non-PNG images are saved to the plugin's own `data.json`.
- `csv` blocks are read as data only; sorting never rewrites the source. `qr` codes are generated locally by a bundled library; the encoded text is not sent anywhere.
- Personal templates never leave the vault; they are local entries in `data.json`.
- Clipboard and download actions only run when you pick them from the menu; nothing is written anywhere else.

## CLI / public API (for external agents)

The plugin exposes a **read-only** API through Obsidian's official CLI `obsidian eval`, using the same self-discovery convention as `moyu-mode`. External agents call the plugin's own parsers, registry, data resolver and SVG sanitizer instead of maintaining a separate copy of the authoring rules.

Prerequisites: Obsidian 1.12+ with **Settings → General → Advanced → Command line interface** enabled, and `cd` into the target vault root (`eval` matches the vault by current working directory, not `vault=`).

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
obsidian eval "code=typeof app.plugins.plugins['content-extra-render']?.api?.tools === 'function'"
obsidian eval "code=app.plugins.plugins['content-extra-render'].api.tools()"
```

`tools()` returns 7 descriptors with a fixed 8-field shape (`name`, `description`, `api`, `signature`, `parameters`, `returns`, `async`, `cli`). Tools with parameters use `{{name}}` placeholders in `api` and `cli`; substitute them according to `parameters` before running. In PowerShell keep outer double quotes and JS single quotes inside `code=`, and escape newlines as `\n` and single quotes as `\'` in string arguments.

| Tool | Purpose |
|------|---------|
| `tools` | Self-discovery catalog (including itself) |
| `describeSyntax` | Languages, fence params, registered series/components and limits, derived from plugin constants |
| `validateNote(path?)` | Single validation entry for every `echarts` / `svg` fence in a note; empty `path` uses the active file |
| `resolveDataSource(spec, notePath?)` | Resolve a vault data file or `#^block-id` into column types, notes, warnings and a 20-row preview |
| `listChartTemplates` | Built-in and personal template metadata |
| `getChartTemplate(id, locale?)` | Full template source ready for a fence body |
| `buildChartFromTable(markdown, kind, line?)` | Generate `^tbl-xxx` + `data=#^...` chart block text (pure generation, no write) |

Examples:

```powershell
obsidian eval "code=(async () => await app.plugins.plugins['content-extra-render'].api.validateNote('知识库/文章.md'))()"
obsidian eval "code=app.plugins.plugins['content-extra-render'].api.describeSyntax()"
```

`validateNote` accepts a vault path with or without `.md` (and `[[wikilink]]` form), returning `total` / `failed` / `warned` and one report per block with `FAIL` / `WARN` issues and line numbers. `FAIL` means the block will not render as intended; fix it before publishing. No API method writes notes, settings, templates or files. `eval` itself has no sandbox and carries plugin privileges, so only call trusted expressions.

The API contract and verification entry live in `doc/cli-public-api.md` and `target/review/cli-public-api/verify.mjs`.

## Development

```bash
npm install
npm run dev     # watch mode
npm run build   # production build -> main.js
npm run lint
```

Copy `main.js`, `manifest.json` and `styles.css` to `<Vault>/.obsidian/plugins/content-extra-render/` and enable the plugin in **Settings → Community plugins**.

Releases are published by GitHub Actions: pushing a version tag (for example `0.1.0`) builds the plugin and attaches `main.js`, `manifest.json` and `styles.css` to a GitHub release.
