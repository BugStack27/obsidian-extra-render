import JSON5 from 'json5';
import type { EChartsOption } from 'echarts';
import { t } from '../i18n';
import {
	adjustForTrim,
	extractErrorPosition,
	type SourcePosition,
} from '../utils/error-position';

export type ParseResult =
	| { ok: true; option: EChartsOption }
	| {
			ok: false;
			/** Short localized reason, suitable for the error panel. */
			error: string;
			/** Raw parser output, kept for diagnostics. */
			detail?: string;
			line?: number;
			column?: number;
	  };

/**
 * Parses the body of an `echarts` fenced code block into an ECharts option.
 * JSON5 is accepted so comments and trailing commas work.
 */
export function parseOptions(source: string): ParseResult {
	const text = source.trim();
	if (!text) {
		return {
			ok: false,
			error: t('error.emptyEcharts'),
		};
	}

	let parsed: unknown;
	try {
		parsed = JSON5.parse(text);
	} catch (err) {
		const detail = err instanceof Error ? err.message : String(err);
		const raw = extractErrorPosition(detail);
		const position: SourcePosition | null = raw
			? adjustForTrim(raw, source, text)
			: null;
		return {
			ok: false,
			error: t('error.invalidJson5'),
			detail,
			line: position?.line,
			column: position?.column,
		};
	}

	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return { ok: false, error: t('error.notObject') };
	}

	return { ok: true, option: parsed as EChartsOption };
}
