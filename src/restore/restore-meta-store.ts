/**
 * Persists block metadata for images that cannot carry the PNG text chunk
 * (for example a pasted copy converted to WebP by another plugin). The host
 * owns the settings storage, mirroring the user-template store.
 */

interface RestoreMetaStore {
	read: () => Record<string, string>;
	write: (meta: Record<string, string>) => Promise<void>;
}

let store: RestoreMetaStore | null = null;
let snapshot: Record<string, string> = {};

export function bindRestoreMetaStore(next: RestoreMetaStore): void {
	store = next;
	snapshot = normalizeRestoreMeta(next.read());
}

export function releaseRestoreMetaStore(): void {
	store = null;
	snapshot = {};
}

export function normalizeRestoreMeta(value: unknown): Record<string, string> {
	const result: Record<string, string> = {};
	if (!value || typeof value !== 'object') {
		return result;
	}
	for (const [path, payload] of Object.entries(value)) {
		if (typeof payload === 'string') {
			result[path] = payload;
		}
	}
	return result;
}

export function readRestoreMeta(path: string): string | null {
	return hasOwn(snapshot, path) ? (snapshot[path] ?? null) : null;
}

function persist(next: Record<string, string>): void {
	snapshot = next;
	if (store) {
		void store.write(next).catch(() => undefined);
	}
}

export function setRestoreMeta(path: string, payload: string): void {
	persist({ ...snapshot, [path]: payload });
}

export function moveRestoreMeta(fromPath: string, toPath: string): void {
	if (fromPath === toPath || !hasOwn(snapshot, fromPath)) {
		return;
	}
	const next = { ...snapshot, [toPath]: snapshot[fromPath] ?? '' };
	delete next[fromPath];
	persist(next);
}

export function deleteRestoreMeta(path: string): void {
	if (!hasOwn(snapshot, path)) {
		return;
	}
	const next = { ...snapshot };
	delete next[path];
	persist(next);
}

function hasOwn(map: Record<string, string>, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(map, key);
}
