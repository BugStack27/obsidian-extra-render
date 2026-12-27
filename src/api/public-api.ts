import type { App } from 'obsidian';
import { getDataResolver } from '../data/access';
import { findTableAt, planBlockId } from '../data/table-block';
import type { DataResult } from '../data/types';
import { detectLocale } from '../i18n';
import { buildChartBlock, buildFromTable, type TableChartKind } from '../templates/from-table';
import { CHART_TEMPLATES, FAMILIES } from '../templates/index';
import { getUserTemplates } from '../templates/user-store';
import { toGalleryTemplate } from '../templates/user';
import type {
	DataSourceReport,
	ExtraRenderToolDescriptor,
	NoteReport,
	SyntaxSpec,
	TableChartPlan,
	TemplateSource,
	TemplateSummary,
} from './types';
import { getToolCatalog } from './tool-catalog';
import { describeSyntax, validateNote as runValidateNote } from './validation';

/** Minimal host shape: only `app` is required, so the API stays testable in isolation. */
export interface CliPluginHost {
	app: App;
}

const PREVIEW_ROWS = 20;

/**
 * 供 Obsidian 官方 CLI `obsidian eval` 访问的稳定只读接口。
 * 调用形式：`app.plugins.plugins['content-extra-render'].api.<method>(...)`
 * 工具清单：`api.tools()`
 */
export interface ExtraRenderPublicApi {
	tools(): ExtraRenderToolDescriptor[];
	describeSyntax(): SyntaxSpec;
	validateNote(path?: string): Promise<NoteReport>;
	resolveDataSource(spec: string, notePath?: string): Promise<DataSourceReport>;
	listChartTemplates(): {
		families: { id: string; name: string }[];
		templates: TemplateSummary[];
	};
	getChartTemplate(id: string, locale?: 'zh' | 'en'): TemplateSource | null;
	buildChartFromTable(
		markdown: string,
		kind: TableChartKind,
		line?: number,
	): TableChartPlan;
}

function activePath(app: App): string {
	return app.workspace.getActiveFile()?.path ?? '';
}

function summarizeData(spec: string, notePath: string, result: DataResult): DataSourceReport {
	if (!result.ok) {
		return { ok: false, error: result.error, spec, notePath };
	}
	const { table } = result;
	return {
		ok: true,
		spec,
		notePath,
		resolvedPath: table.resolvedPath,
		kind: table.kind,
		columns: table.columns.slice(),
		notes: table.notes.slice(),
		warnings: table.warnings.slice(),
		rowsTotal: table.rows.length,
		rowsPreview: table.rows.slice(0, PREVIEW_ROWS),
		truncated: table.rows.length > PREVIEW_ROWS,
	};
}

export function createPublicApi(plugin: CliPluginHost): ExtraRenderPublicApi {
	const { app } = plugin;

	return {
		tools: () => getToolCatalog(),
		describeSyntax,
		validateNote: async (path) => {
			const resolver = getDataResolver();
			if (!resolver) {
				return {
					path: path ?? '',
					total: 0,
					failed: 1,
					warned: 0,
					blocks: [
						{
							ok: false,
							language: 'echarts',
							info: '',
							issues: [{ severity: 'FAIL', code: 'resolverMissing', message: '插件数据解析器未就绪' }],
						},
					],
				};
			}
			return runValidateNote(path, app, resolver);
		},
		resolveDataSource: async (spec, notePath) => {
			const resolver = getDataResolver();
			const path = notePath ?? activePath(app);
			if (!resolver) {
				return { ok: false, error: '插件数据解析器未就绪', spec, notePath: path };
			}
			return summarizeData(spec, path, await resolver.resolve(spec, path));
		},
		listChartTemplates: () => {
			const locale = detectLocale();
			const families = FAMILIES.map((family) => ({
				id: family.id,
				name: family.name[locale],
			}));
			const builtins: TemplateSummary[] = CHART_TEMPLATES.map((template) => ({
				id: template.id,
				family: template.family,
				name: template.name[locale],
				description: template.description[locale],
			}));
			const personal: TemplateSummary[] = getUserTemplates()
				.map(toGalleryTemplate)
				.map((template) => ({
					id: template.id,
					family: template.family,
					name: template.name[locale],
					description: template.description[locale],
				}));
			return { families, templates: [...builtins, ...personal] };
		},
		getChartTemplate: (id, locale) => {
			const language = locale ?? detectLocale();
			const builtin = CHART_TEMPLATES.find((template) => template.id === id);
			if (builtin) {
				return {
					id: builtin.id,
					family: builtin.family,
					name: builtin.name[language],
					description: builtin.description[language],
					source: builtin.source[language],
					locale: language,
				};
			}
			const personal = getUserTemplates()
				.map(toGalleryTemplate)
				.find((template) => template.id === id);
			if (!personal) {
				return null;
			}
			return {
				id: personal.id,
				family: personal.family,
				name: personal.name[language],
				description: personal.description[language],
				source: personal.source[language],
				locale: language,
			};
		},
		buildChartFromTable: (markdown, kind, line) => {
			const lines = markdown.replace(/\r/g, '').split('\n');
			const index =
				typeof line === 'number' && Number.isFinite(line)
					? Math.trunc(line)
					: lines.findIndex((text) => /^\s*\|/.test(text));
			const range = findTableAt(lines, index);
			if (!range) {
				return {
					ok: false,
					reason: 'notFound',
					idLine: '',
					markdown: '',
					id: '',
					kind,
				};
			}
			const probe = buildFromTable(range.table, kind);
			if (!probe.ok) {
				return {
					ok: false,
					reason: probe.reason,
					idLine: '',
					markdown: '',
					id: '',
					kind,
				};
			}
			const plan = planBlockId(markdown, range);
			const block = buildChartBlock(range.table, kind, plan.id);
			return {
				ok: true,
				id: plan.id,
				idLine: plan.insertText,
				markdown: `${plan.insertText ? `${plan.insertText}\n\n` : ''}${block ?? ''}`,
				kind,
			};
		},
	};
}
