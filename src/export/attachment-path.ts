import { TFile, requireApiVersion, type App } from 'obsidian';

/**
 * Resolves where an exported image is saved. On Obsidian 1.5.7+ the official
 * attachment API applies the vault's "Default location for new attachments"
 * setting; older versions keep the note-folder fallback.
 */
export async function resolveAttachmentPath(
	app: App,
	filename: string,
	sourcePath?: string,
): Promise<string> {
	if (requireApiVersion('1.5.7')) {
		return app.fileManager.getAvailablePathForAttachment(
			filename,
			sourcePath,
		);
	}
	return resolveNoteFolderPath(app, filename, sourcePath);
}

/** Saves next to the note with a numeric suffix for collisions. */
function resolveNoteFolderPath(
	app: App,
	filename: string,
	sourcePath?: string,
): string {
	const note = sourcePath
		? app.vault.getAbstractFileByPath(sourcePath)
		: app.workspace.getActiveFile();
	const folder =
		note instanceof TFile && note.parent ? note.parent.path : '';
	const prefix = folder === '' || folder === '/' ? '' : `${folder}/`;

	const direct = `${prefix}${filename}`;
	if (!app.vault.getAbstractFileByPath(direct)) {
		return direct;
	}
	const dot = filename.lastIndexOf('.');
	const stem = dot > 0 ? filename.slice(0, dot) : filename;
	const extension = dot > 0 ? filename.slice(dot) : '';
	for (let index = 1; index < 1000; index++) {
		const candidate = `${prefix}${stem} ${index}${extension}`;
		if (!app.vault.getAbstractFileByPath(candidate)) {
			return candidate;
		}
	}
	return direct;
}
