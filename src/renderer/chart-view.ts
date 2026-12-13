import type { EChartsOption } from 'echarts';
import type { EChartsType } from 'echarts/core';
import { getIsDark, initChart, initChartAs } from './echarts-setup';
import { parseOptions } from './options-parser';
import { adaptOptionToDark } from './theme-adapt';
import { withDefaultGrid } from './chart-layout';
import { applyDisplayParams } from './display-params';
import { prepareChartSurface } from './chart-surface';
import {
	type ExportBackground,
	pngBlobFromDataUrl,
	resolveBackground,
} from '../export/image-export';
import {
	FenceBlock,
	type FenceBlockCallbacks,
	type RenderDefaults,
} from './fence-block';
import type { FenceParams } from '../utils/fence-params';
import { injectColumns, collectPlaceholders } from '../data/inject';
import { dataAccessFor } from '../data/access';
import type { DataReport, DataResult, DataTable } from '../data/types';
import { t } from '../i18n';

/** One rendered chart inside the shared fence-block shell. */
export class EChartsBlock extends FenceBlock {
	private option: EChartsOption | null = null;
	private chart: EChartsType | null = null;
	private observer: ResizeObserver | null = null;
	/** Bumped on every mount/unmount so stale async loads can bail out. */
	private loadToken = 0;
	private dataTable: DataTable | null = null;
	private usedColumns: string[] = [];
	private dataError = '';
	/** Resolved source path, kept even when injection failed, for live reload. */
	private dataPath = '';

	constructor(
		containerEl: HTMLElement,
		source: string,
		params: FenceParams,
		callbacks: FenceBlockCallbacks,
		defaults: RenderDefaults,
		sourcePath = '',
	) {
		super(containerEl, {
			source,
			params,
			defaultWidth: defaults.defaultWidth,
			defaultHeight: defaults.defaultHeight,
			autoHeight: false,
			lockAspect: false,
			data: dataAccessFor(sourcePath),
			callbacks,
		});
		this.safeMount();
	}

	/**
	 * Renders a throw-away chart off-screen and reads its pixels back. The
	 * theme follows the requested background, not the active one: a white
	 * export must not paint the light-on-dark text the dark theme produces.
	 */
	exportPng(options: {
		background: ExportBackground;
		pixelRatio: number;
	}): Promise<Blob | null> {
		const option = this.option;
		if (!option) {
			return Promise.resolve(null);
		}
		const { width, height } = this.frameSize();
		if (width <= 0 || height <= 0) {
			return Promise.resolve(null);
		}

		const dark = options.background !== 'white' && getIsDark();
		const holder = document.body.createDiv({
			cls: 'mf-export-holder',
			attr: { 'aria-hidden': 'true' },
		});
		holder.style.cssText =
			`width:${width}px;height:${height}px;` +
			'position:fixed;left:-99999px;top:0;pointer-events:none;';

		let chart: EChartsType | null = null;
		try {
			chart = initChartAs(holder, dark);
			const themed = dark ? adaptOptionToDark(option) : option;
			chart.setOption(
				{ animation: false, ...prepareChartSurface(themed) },
				true,
			);
			const dataUrl = chart.getDataURL({
				type: 'png',
				pixelRatio: options.pixelRatio,
				backgroundColor:
					resolveBackground(options.background) ?? 'transparent',
			});
			return Promise.resolve(pngBlobFromDataUrl(dataUrl));
		} catch {
			return Promise.resolve(null);
		} finally {
			chart?.dispose();
			holder.remove();
		}
	}

	dataReport(): DataReport | null {
		if (this.params.data === '') {
			return null;
		}
		return {
			source: this.params.data,
			table: this.dataTable,
			used: this.usedColumns,
			error: this.dataError,
		};
	}

	dependsOn(path: string): boolean {
		if (this.params.data === '') {
			return false;
		}
		// A block-id reference always points at the note that owns the block,
		// so the answer is known before the source has ever been resolved.
		if (this.params.data.startsWith('#^')) {
			return this.options.data?.sourcePath === path;
		}
		return this.dataPath === path;
	}

	/**
	 * Re-reads the data source and updates the option in place.
	 *
	 * Rebuilding the block would dispose the canvas: the chart would flash and
	 * lose its zoom state every time the referenced table is edited. This path
	 * keeps the instance and only pushes a new option.
	 */
	refreshData(): void {
		if (this.params.data === '' || !this.chart) {
			this.unmount();
			this.safeMount();
			return;
		}
		const parsed = parseOptions(this.source);
		if (!parsed.ok) {
			// Keep what is on screen; the source edit may be mid-typing.
			return;
		}
		const token = ++this.loadToken;
		void this.mountWithData(token, parsed.option, true);
	}

	protected mount(): void {
		this.clearFailure();
		this.option = null;
		this.dataTable = null;
		this.usedColumns = [];
		this.dataError = '';
		this.dataPath = '';
		const token = ++this.loadToken;

		const parsed = parseOptions(this.source);
		if (!parsed.ok) {
			if (this.params.data !== '') {
				this.dataError = parsed.detail
					? `${parsed.error} · ${parsed.detail}`
					: parsed.error;
			}
			this.fail(parsed.error, parsed);
			return;
		}

		if (this.params.data === '') {
			// ECharts draws a wrong, quietly empty chart when it receives a
			// placeholder string as data, so catch the missing fence param here.
			const placeholders = collectPlaceholders(parsed.option);
			if (placeholders.length > 0) {
				this.fail(
					t('error.dataMissingDecl', {
						names: placeholders.map((name) => `@${name}`).join(', '),
					}),
					{ tokens: placeholders.map((name) => `@${name}`) },
				);
				return;
			}
			this.renderChart(parsed.option);
			return;
		}
		void this.mountWithData(token, parsed.option);
	}

	/**
	 * Resolves the `data=` source, injects its columns and then renders. The
	 * option is parsed first, so a syntax error surfaces immediately instead of
	 * after a file read.
	 */
	private async mountWithData(
		token: number,
		raw: EChartsOption,
		inPlace = false,
	): Promise<void> {
		const access = this.options.data;
		if (!access) {
			this.dataError = t('error.dataUnavailable');
			this.fail(this.dataError);
			return;
		}
		if (!inPlace) {
			this.showPending(t('data.loading'));
		}

		let resolved: DataResult;
		try {
			resolved = await access.resolve(this.params.data);
		} catch (err) {
			// A rejected read (e.g. the file vanished between stat and open)
			// would otherwise leave the block stuck on its pending label.
			if (token !== this.loadToken || this.isDisposed) {
				return;
			}
			this.dataError = t('error.dataReadFailed', {
				detail: errorDetail(err),
			});
			this.fail(this.dataError);
			return;
		}
		// The block may have been unmounted, or the user may have changed the
		// source, while the read was in flight.
		if (token !== this.loadToken || this.isDisposed) {
			return;
		}
		if (!resolved.ok) {
			this.dataError = resolved.error;
			this.fail(resolved.error);
			return;
		}
		this.dataPath = resolved.table.resolvedPath;
		this.dataTable = resolved.table;

		const injected = injectColumns(raw, resolved.table);
		if (!injected.ok) {
			this.dataError = injected.error;
			this.fail(injected.error, {
				tokens: injected.missing.map((name) => `@${name}`),
			});
			return;
		}

		this.usedColumns = injected.used;
		this.renderChart(injected.option, inPlace);
	}

	private renderChart(raw: EChartsOption, inPlace = false): void {
		// Resolved once: the same option must drive both the canvas and the
		// exported image, otherwise the export would keep the loose grid.
		const displayed = applyDisplayParams(raw, this.params);
		this.option =
			this.params.grid === 'compact'
				? withDefaultGrid(displayed)
				: displayed;

		const themedOption = prepareChartSurface(
			getIsDark() ? adaptOptionToDark(this.option) : this.option,
		);

		// An in-place data refresh reuses the canvas: no flash, and the chart
		// keeps its zoom and hover state while the source is being edited.
		if (inPlace && this.chart) {
			try {
				this.chart.setOption(themedOption, true);
				this.clearFailure();
				return;
			} catch (err) {
				this.fail(t('error.renderFailed', { detail: errorDetail(err) }));
				return;
			}
		}

		this.contentEl.empty();
		this.contentEl.hidden = false;
		let chart: EChartsType | null = null;
		try {
			chart = initChart(this.contentEl);
			this.chart = chart;
			// The built-in dark theme paints a navy background; blend with the
			// note instead. A user option can still override this key.
			// Text colors written for a white page are lifted in dark mode so
			// titles and labels stay readable on the note background.
			chart.setOption(themedOption, true);
		} catch (err) {
			chart?.dispose();
			this.chart = null;
			this.fail(t('error.renderFailed', { detail: errorDetail(err) }));
			return;
		}

		const liveChart = chart;
		this.observer = new ResizeObserver(() => liveChart.resize());
		this.observer.observe(this.contentEl);
	}

	protected unmount(): void {
		// Invalidate any in-flight data load for this instance.
		this.loadToken++;
		this.observer?.disconnect();
		this.observer = null;
		this.chart?.dispose();
		this.chart = null;
		this.contentEl.empty();
	}

	protected onContentResized(): void {
		this.chart?.resize();
	}

	/** The grid, display switches and data source all decide what gets parsed. */
	protected needsRemount(prev: FenceParams, next: FenceParams): boolean {
		return (
			prev.grid !== next.grid ||
			prev.legend !== next.legend ||
			prev.labels !== next.labels ||
			prev.zoom !== next.zoom ||
			prev.data !== next.data
		);
	}
}

/** Readable text for a thrown value, including thrown non-Errors. */
function errorDetail(err: unknown): string {
	return err instanceof Error ? err.message || err.name : String(err);
}
