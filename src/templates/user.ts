/**
 * Personal templates saved from a rendered block. Pure data handling so the
 * offline check can validate the stored shape without Obsidian.
 */

import type { ChartTemplate, Localized } from './types';

export interface UserTemplate {
	id: string;
	name: string;
	/** Fence body of the chart, without the fences themselves. */
	source: string;
	createdAt: number;
}

export const MAX_USER_TEMPLATES = 100;
export const MAX_TEMPLATE_NAME = 60;
export const MAX_TEMPLATE_SOURCE = 20_000;

/**
 * Keeps what is still usable from `data.json`. A hand-edited or partially
 * written file must not take the gallery (or plugin load) down with it.
 */
export function normalizeUserTemplates(raw: unknown): UserTemplate[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const seen = new Set<string>();
	const templates: UserTemplate[] = [];
	for (const item of raw) {
		if (item === null || typeof item !== 'object') {
			continue;
		}
		const record = item as Record<string, unknown>;
		const id = typeof record.id === 'string' ? record.id.trim() : '';
		const name = typeof record.name === 'string' ? record.name.trim() : '';
		const source =
			typeof record.source === 'string' ? record.source.trim() : '';
		if (id === '' || name === '' || source === '') {
			continue;
		}
		if (!id.startsWith('user-') || seen.has(id)) {
			continue;
		}
		seen.add(id);
		templates.push({
			id,
			name: name.slice(0, MAX_TEMPLATE_NAME),
			source: source.slice(0, MAX_TEMPLATE_SOURCE),
			createdAt:
				typeof record.createdAt === 'number' &&
				Number.isFinite(record.createdAt)
					? record.createdAt
					: 0,
		});
		if (templates.length >= MAX_USER_TEMPLATES) {
			break;
		}
	}
	return templates;
}

export function createUserTemplate(
	name: string,
	source: string,
	now = Date.now(),
): UserTemplate {
	return {
		id: `user-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
		name: name.trim().slice(0, MAX_TEMPLATE_NAME),
		source: source.trim().slice(0, MAX_TEMPLATE_SOURCE),
		createdAt: now,
	};
}

/** Gallery shape: the stored source is identical in both languages. */
export function toGalleryTemplate(template: UserTemplate): ChartTemplate {
	const name: Localized = { en: template.name, zh: template.name };
	return {
		id: template.id,
		family: 'custom',
		name,
		description: { en: 'My template', zh: '我的模板' },
		source: { en: template.source, zh: template.source },
	};
}
