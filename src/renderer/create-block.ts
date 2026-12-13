import { EChartsBlock } from './chart-view';
import { SvgBlock } from './svg-block';
import { CsvBlock } from './csv-block';
import { QrBlock } from './qr-block';
import {
	type FenceBlock,
	type FenceBlockCallbacks,
	type RenderDefaults,
} from './fence-block';
import type { BlockLanguage } from './languages';
import type { FenceParams } from '../utils/fence-params';

/** Creates the block that renders one fence body for the given language. */
export function createBlock(
	language: BlockLanguage,
	containerEl: HTMLElement,
	source: string,
	params: FenceParams,
	callbacks: FenceBlockCallbacks,
	defaults: RenderDefaults,
	sourcePath = '',
): FenceBlock {
	if (language === 'svg') {
		return new SvgBlock(containerEl, source, params, callbacks, defaults);
	}
	if (language === 'csv') {
		return new CsvBlock(containerEl, source, params, callbacks, defaults);
	}
	if (language === 'qr') {
		return new QrBlock(containerEl, source, params, callbacks, defaults);
	}
	return new EChartsBlock(
		containerEl,
		source,
		params,
		callbacks,
		defaults,
		sourcePath,
	);
}
