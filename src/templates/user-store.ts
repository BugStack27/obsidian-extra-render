/**
 * Runtime binding between the gallery/save UI and the plugin's settings.
 * Mirrors data/access.ts: the host owns persistence, the UI stays oblivious.
 */

import { MAX_USER_TEMPLATES, type UserTemplate } from './user';

interface UserTemplateStore {
	read: () => UserTemplate[];
	write: (templates: UserTemplate[]) => Promise<void>;
}

let store: UserTemplateStore | null = null;

export function bindUserTemplateStore(next: UserTemplateStore): void {
	store = next;
}

export function releaseUserTemplateStore(): void {
	store = null;
}

export function userTemplatesAvailable(): boolean {
	return store !== null;
}

export function getUserTemplates(): UserTemplate[] {
	return store?.read() ?? [];
}

/** False when the store is unavailable or the template limit is reached. */
export async function saveUserTemplate(
	template: UserTemplate,
): Promise<boolean> {
	if (!store) {
		return false;
	}
	const current = store.read();
	if (current.length >= MAX_USER_TEMPLATES) {
		return false;
	}
	await store.write([...current, template]);
	return true;
}

export async function deleteUserTemplate(id: string): Promise<void> {
	if (!store) {
		return;
	}
	await store.write(store.read().filter((template) => template.id !== id));
}
