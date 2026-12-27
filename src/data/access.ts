import type { App } from 'obsidian';
import { DataResolver } from './resolve';
import type { DataAccess } from './types';

/**
 * One resolver per plugin instance, held at module scope so every entry point
 * (reading view, live preview, lightbox, split editor) shares the same cache.
 * Bundled into a single `main.js`, so this is one value per plugin load.
 */
let resolver: DataResolver | null = null;

/** Installs the resolver for the current plugin instance. */
export function useDataResolver(app: App): void {
	resolver = new DataResolver(app);
}

/** Drops the resolver and its cache; called when the plugin unloads. */
export function releaseDataResolver(): void {
	resolver?.clear();
	resolver = null;
}

/** Shared resolver instance, used by both renderers and the read-only CLI API. */
export function getDataResolver(): DataResolver | null {
	return resolver;
}

/** Discards cached parses of one vault path after it changed on disk. */
export function invalidateData(path: string): void {
	resolver?.invalidate(path);
}

/** Hands the resolver the live buffer of a note being edited. */
export function setEditorText(path: string, text: string): void {
	resolver?.setOverlay(path, text);
}

/** Drops the live buffer, so reads fall back to the file on disk. */
export function clearEditorText(path: string): void {
	resolver?.clearOverlay(path);
}

/**
 * Binds a note path to the shared resolver. Returns undefined when the plugin
 * has no resolver yet or the note path is unknown, which makes the block report
 * a clear error instead of reading the wrong file.
 */
export function dataAccessFor(sourcePath: string): DataAccess | undefined {
	const current = resolver;
	if (!current || sourcePath === '') {
		return undefined;
	}
	return {
		sourcePath,
		resolve: (spec) => current.resolve(spec, sourcePath),
	};
}
