import {
	MarkdownView,
	Menu,
	Notice,
	TFile,
	requireApiVersion,
	type App,
	type MarkdownPostProcessorContext,
	type MenuItem,
	type Plugin,
	type TAbstractFile,
} from 'obsidian';
import type { EditorView } from '@codemirror/view';
import { readPngText, writePngText } from '../export/png-meta';
import {
	BLOCK_META_KEYWORD,
	fenceBlockFromMeta,
	parseBlockMeta,
	type BlockMeta,
} from '../export/block-meta';
import {
	findEmbedOccurrences,
	pickNearestOccurrence,
	replaceOccurrence,
} from './embed-locate';
import { matchCopiedImage } from './copied-images';
import {
	deleteRestoreMeta,
	moveRestoreMeta,
	readRestoreMeta,
	setRestoreMeta,
} from './restore-meta-store';
import { t } from '../i18n';

interface ReadingTarget {
	kind: 'reading';
	file: TFile;
	meta: BlockMeta;
	sourcePath: string;
	approxLine: number;
}

interface EditorTarget {
	kind: 'editor';
	file: TFile;
	meta: BlockMeta;
	sourcePath: string;
	view: EditorView;
}

type RestoreTarget = ReadingTarget | EditorTarget;

interface MetaCacheEntry {
	mtime: number;
	meta: BlockMeta | null;
}

interface ContextHit {
	target: RestoreTarget;
	element: Element;
	at: number;
	served: boolean;
}

interface RestoreResult {
	restored: boolean;
	content: string | null;
}

const CONTEXT_HIT_TTL_MS = 5000;
const PASTE_TTL_MS = 5000;
const PASTE_WAIT_MS = 1500;
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|bmp|avif|tiff?)$/i;

/**
 * Offers 「还原为代码块」 on image embeds whose PNG (or sidecar record)
 * carries block metadata. The item is appended to the menu already on screen
 * instead of opening a competing one:
 * - Live Preview / editor: Obsidian's `editor-menu` event.
 * - Image menus built through `handleLinkContextMenu` (for example the
 *   gogoga-image plugin, in reading view and Live Preview): the `file-menu`
 *   event carries that same Menu instance.
 * - Bare reading view with no other handler: Obsidian's per-event menu
 *   (`Menu.forEvent`), with a standalone menu as fallback on older versions.
 */
export class ImageRestore {
	private readonly targets = new WeakMap<Element, RestoreTarget>();
	private readonly metaCache = new Map<string, MetaCacheEntry>();
	private readonly pending = new Map<string, Promise<BlockMeta | null>>();
	private readonly servedMenus = new WeakSet<Menu>();
	private readonly bubbledEvents = new WeakSet<Event>();
	private readonly seenPasteEvents = new WeakSet<Event>();
	private lastHit: ContextHit | null = null;
	private hitTimer: number | null = null;
	private readonly pendingPastes: { payload: string; at: number }[] = [];
	private readonly pasteWaiters: Array<() => void> = [];
	private lastPasteAt = 0;

	constructor(private readonly app: App) {}

	register(plugin: Plugin): void {
		plugin.registerMarkdownPostProcessor((el, ctx) =>
			this.scanReadingSection(el, ctx),
		);
		plugin.registerDomEvent(document, 'contextmenu', this.onContextMenu, true);
		plugin.registerDomEvent(document, 'contextmenu', this.onContextMenuBubble);
		plugin.registerDomEvent(document, 'paste', this.onPaste, true);
		plugin.registerEvent(
			plugin.app.workspace.on('editor-paste', (evt) => this.onPaste(evt)),
		);
		plugin.registerEvent(
			plugin.app.workspace.on('editor-menu', (menu) =>
				this.onEditorMenu(menu),
			),
		);
		plugin.registerEvent(
			plugin.app.workspace.on('file-menu', (menu, file, source) =>
				this.onFileMenu(menu, file, source),
			),
		);
		plugin.registerEvent(
			plugin.app.vault.on('create', (file) => this.onVaultCreate(file)),
		);
		plugin.registerEvent(
			plugin.app.vault.on('rename', (file, oldPath) => {
				if (file instanceof TFile && isImagePath(file.path)) {
					moveRestoreMeta(oldPath, file.path);
				}
			}),
		);
		plugin.registerEvent(
			plugin.app.vault.on('delete', (file) => {
				if (file instanceof TFile) {
					deleteRestoreMeta(file.path);
				}
			}),
		);
	}

	/** Scans image embeds rendered in a Live Preview editor view. */
	markEditorRoot(view: EditorView, sourcePath: string): void {
		for (const host of embedHosts(view.contentDOM)) {
			void this.markEditor(host, view, sourcePath, 0);
		}
	}

	private scanReadingSection(
		el: HTMLElement,
		ctx: MarkdownPostProcessorContext,
	): void {
		const sourcePath = ctx.sourcePath;
		const section = ctx.getSectionInfo(el);
		const approxLine = section?.lineStart ?? 0;
		const scan = (): void => {
			if (!el.isConnected) {
				return;
			}
			for (const host of embedHosts(el)) {
				void this.markReading(host, sourcePath, approxLine, 0);
			}
		};
		scan();
		// Internal embeds can mount after plugin post-processors run.
		if (sectionTextHasEmbed(section)) {
			window.setTimeout(scan, 80);
			window.setTimeout(scan, 400);
		}
	}

	private async markReading(
		host: HTMLElement,
		sourcePath: string,
		approxLine: number,
		attempt: number,
	): Promise<void> {
		if (this.targets.has(host)) {
			return;
		}
		const file = resolveEmbedFile(this.app, host, sourcePath);
		if (!file || !isImagePath(file.path)) {
			return;
		}
		const meta = await this.loadMeta(file);
		if (!meta) {
			this.retryMark(host, attempt, () =>
				this.markReading(host, sourcePath, approxLine, attempt + 1),
			);
			return;
		}
		if (!host.isConnected || this.targets.has(host)) {
			return;
		}
		this.targets.set(host, {
			kind: 'reading',
			file,
			meta,
			sourcePath,
			approxLine,
		});
	}

	private async markEditor(
		host: HTMLElement,
		view: EditorView,
		sourcePath: string,
		attempt: number,
	): Promise<void> {
		if (this.targets.has(host)) {
			return;
		}
		const file = resolveEmbedFile(this.app, host, sourcePath);
		if (!file || !isImagePath(file.path)) {
			return;
		}
		const meta = await this.loadMeta(file);
		if (!meta) {
			this.retryMark(host, attempt, () =>
				this.markEditor(host, view, sourcePath, attempt + 1),
			);
			return;
		}
		if (!host.isConnected || this.targets.has(host)) {
			return;
		}
		this.targets.set(host, {
			kind: 'editor',
			file,
			meta,
			sourcePath,
			view,
		});
	}

	/** A freshly created pasted image may get its metadata a moment later. */
	private retryMark(
		host: HTMLElement,
		attempt: number,
		retry: () => Promise<void>,
	): void {
		if (attempt >= 2) {
			return;
		}
		window.setTimeout(
			() => {
				if (host.isConnected) {
					void retry();
				}
			},
			attempt === 0 ? 400 : 1200,
		);
	}

	private loadMeta(file: TFile): Promise<BlockMeta | null> {
		const stored = readRestoreMeta(file.path);
		if (stored !== null) {
			const meta = parseBlockMeta(stored);
			if (meta) {
				return Promise.resolve(meta);
			}
		}
		if (!isPngPath(file.path)) {
			return Promise.resolve(null);
		}
		const mtime = file.stat.mtime;
		const cached = this.metaCache.get(file.path);
		if (cached && cached.mtime === mtime) {
			return Promise.resolve(cached.meta);
		}
		const key = `${file.path}@${mtime}`;
		const running = this.pending.get(key);
		if (running) {
			return running;
		}
		const task = (async (): Promise<BlockMeta | null> => {
			try {
				const buffer = await this.app.vault.readBinary(file);
				return parseBlockMeta(readPngText(buffer, BLOCK_META_KEYWORD));
			} catch {
				return null;
			}
		})().then((meta) => {
			this.pending.delete(key);
			this.metaCache.set(file.path, { mtime, meta });
			return meta;
		});
		this.pending.set(key, task);
		return task;
	}

	private readonly onContextMenu = (ev: MouseEvent): void => {
		this.clearHitTimer();
		const hit = this.findTarget(ev);
		if (!hit) {
			this.lastHit = null;
			return;
		}
		const record: ContextHit = {
			target: hit.target,
			element: hit.element,
			at: Date.now(),
			served: false,
		};
		this.lastHit = record;
		if (hit.target.kind === 'editor') {
			// Obsidian's native editor menu (`editor-menu`) or an image-menu
			// plugin (`file-menu`) adds our item to the menu it opens.
			return;
		}
		// Reading view: another plugin may already own the context menu.
		const claimedBefore = ev.defaultPrevented;
		if (!claimedBefore) {
			// Keep Obsidian's own image handler (lightbox) from reacting, while
			// allowing a plugin loaded later to still build its menu.
			ev.preventDefault();
		}
		window.setTimeout(() => {
			if (this.lastHit !== record || record.served || !record.element.isConnected) {
				return;
			}
			if (!claimedBefore && this.bubbledEvents.has(ev)) {
				this.openStandaloneMenu(ev, record);
				return;
			}
			this.hitTimer = window.setTimeout(() => {
				this.hitTimer = null;
				if (
					this.lastHit === record &&
					!record.served &&
					record.element.isConnected
				) {
					this.openOwnMenu(ev, record);
				}
			}, 900);
		}, 0);
	};

	/** Marks events that were not stopped during capture by another plugin. */
	private readonly onContextMenuBubble = (ev: MouseEvent): void => {
		this.bubbledEvents.add(ev);
	};

	private readonly onEditorMenu = (menu: Menu): void => {
		const hit = this.activeHit('editor');
		if (hit) {
			this.addToMenu(menu, hit);
		}
	};

	private readonly onFileMenu = (
		menu: Menu,
		file: TAbstractFile,
		source: string,
	): void => {
		if (source !== 'link-context-menu' || !(file instanceof TFile)) {
			return;
		}
		const hit = this.lastHit;
		if (!hit || Date.now() - hit.at > CONTEXT_HIT_TTL_MS) {
			return;
		}
		if (!hit.element.isConnected || hit.target.file.path !== file.path) {
			return;
		}
		this.addToMenu(menu, hit);
	};

	private activeHit(kind: RestoreTarget['kind']): ContextHit | null {
		const hit = this.lastHit;
		if (!hit || hit.target.kind !== kind) {
			return null;
		}
		if (Date.now() - hit.at > CONTEXT_HIT_TTL_MS || !hit.element.isConnected) {
			return null;
		}
		return hit;
	}

	private addToMenu(menu: Menu, hit: ContextHit): void {
		hit.served = true;
		this.clearHitTimer();
		this.lastHit = null;
		if (this.servedMenus.has(menu)) {
			return;
		}
		this.servedMenus.add(menu);
		addRestoreItem(menu, () => void this.restore(hit.target, hit.element));
	}

	private openStandaloneMenu(ev: MouseEvent, record: ContextHit): void {
		record.served = true;
		const onPick = (): void => void this.restore(record.target, record.element);
		if (requireApiVersion('1.6.0')) {
			addRestoreItem(Menu.forEvent(ev), onPick);
			return;
		}
		this.showOwnMenu(ev, onPick);
	}

	private openOwnMenu(ev: MouseEvent, record: ContextHit): void {
		record.served = true;
		this.showOwnMenu(ev, () =>
			void this.restore(record.target, record.element),
		);
	}

	private showOwnMenu(ev: MouseEvent, onPick: () => void): void {
		const menu = new Menu();
		menu.setUseNativeMenu(false);
		addRestoreItem(menu, onPick);
		menu.showAtMouseEvent(ev);
	}

	private clearHitTimer(): void {
		if (this.hitTimer !== null) {
			window.clearTimeout(this.hitTimer);
			this.hitTimer = null;
		}
	}

	private findTarget(
		ev: Event,
	): { element: Element; target: RestoreTarget } | null {
		const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
		for (const node of path) {
			if (node instanceof Element) {
				const target = this.targets.get(node);
				if (target) {
					return { element: node, target };
				}
			}
		}
		const targetEl = ev.target instanceof Element ? ev.target : null;
		const img = targetEl?.closest('img');
		if (img) {
			const host = img.closest('.internal-embed') ?? img;
			const target = this.targets.get(host);
			if (target) {
				return { element: host, target };
			}
		}
		return null;
	}

	// --- Pasted copies of a block image --------------------------------------

	private readonly onPaste = (ev: ClipboardEvent): void => {
		if (this.seenPasteEvents.has(ev)) {
			return;
		}
		this.seenPasteEvents.add(ev);
		const files = ev.clipboardData?.files;
		if (!files || files.length === 0) {
			return;
		}
		this.lastPasteAt = Date.now();
		for (let index = 0; index < files.length; index++) {
			const file = files.item(index);
			if (!file || !file.type.toLowerCase().startsWith('image/')) {
				continue;
			}
			void this.capturePastedImage(file);
		}
	};

	private async capturePastedImage(file: File): Promise<void> {
		let payload: string | null = null;
		try {
			payload = await matchCopiedImage(file);
		} catch {
			payload = null;
		}
		if (!payload) {
			return;
		}
		this.pendingPastes.push({ payload, at: Date.now() });
		const waiters = this.pasteWaiters.splice(0);
		for (const notify of waiters) {
			notify();
		}
	}

	private readonly onVaultCreate = (file: TAbstractFile): void => {
		if (!(file instanceof TFile) || !isImagePath(file.path)) {
			return;
		}
		if (Date.now() - this.lastPasteAt > 3000) {
			return;
		}
		void this.attachPastedMeta(file);
	};

	private async attachPastedMeta(file: TFile): Promise<void> {
		const payload =
			this.takePendingPaste() ?? (await this.waitForPendingPaste());
		if (!payload) {
			return;
		}
		this.applyPastedMeta(file, payload);
	}

	private takePendingPaste(): string | null {
		const now = Date.now();
		while (this.pendingPastes.length > 0) {
			const next = this.pendingPastes.shift();
			if (next && now - next.at <= PASTE_TTL_MS) {
				return next.payload;
			}
		}
		return null;
	}

	private waitForPendingPaste(): Promise<string | null> {
		const immediate = this.takePendingPaste();
		if (immediate !== null) {
			return Promise.resolve(immediate);
		}
		return new Promise((resolve) => {
			let settled = false;
			const notify = (): void => {
				const payload = this.takePendingPaste();
				if (settled || payload === null) {
					return;
				}
				settled = true;
				resolve(payload);
			};
			this.pasteWaiters.push(notify);
			window.setTimeout(() => {
				if (settled) {
					return;
				}
				settled = true;
				resolve(null);
			}, PASTE_WAIT_MS);
		});
	}

	private applyPastedMeta(file: TFile, payload: string): void {
		if (!parseBlockMeta(payload)) {
			return;
		}
		// Available synchronously, so any render after this point marks the image.
		setRestoreMeta(file.path, payload);
		if (isPngPath(file.path)) {
			void this.embedPngMeta(file, payload);
		}
	}

	/** PNGs keep a copy inside the file so the image stays self-describing. */
	private async embedPngMeta(file: TFile, payload: string): Promise<void> {
		try {
			const buffer = await this.app.vault.readBinary(file);
			if (readPngText(buffer, BLOCK_META_KEYWORD) !== null) {
				return;
			}
			const tagged = writePngText(buffer, BLOCK_META_KEYWORD, payload);
			if (tagged === buffer) {
				return;
			}
			const live = this.app.vault.getAbstractFileByPath(file.path);
			if (live !== file) {
				return;
			}
			await this.app.vault.modifyBinary(file, tagged);
		} catch {
			// The sidecar entry still keeps the image restorable.
		}
	}

	// --- Restoring ------------------------------------------------------------

	private async restore(
		target: RestoreTarget,
		element: Element,
	): Promise<void> {
		const fence = fenceBlockFromMeta(target.meta);
		let result: RestoreResult;
		if (target.kind === 'editor') {
			const restored = this.restoreInEditor(target, element, fence);
			result = {
				restored,
				content: restored ? target.view.state.doc.toString() : null,
			};
		} else {
			result = await this.restoreInNote(target, fence);
		}
		if (!result.restored) {
			new Notice(t('notice.embedMoved'));
			return;
		}
		const stillUsed = this.isStillReferenced(target, result.content);
		const deleted = stillUsed ? false : await this.removeImageFile(target.file);
		new Notice(
			deleted
				? t('notice.restoredBlock')
				: t('notice.restoredBlockImageKept'),
		);
	}

	private restoreInEditor(
		target: EditorTarget,
		element: Element,
		fence: string,
	): boolean {
		const { view, file, sourcePath } = target;
		const text = view.state.doc.toString();
		const occurrences = findEmbedOccurrences(text).filter((occurrence) =>
			linkMatches(this.app, occurrence.linktext, sourcePath, file.path),
		);
		const line = anchorLine(view, element);
		const chosen = pickNearestOccurrence(occurrences, line);
		if (!chosen) {
			return false;
		}
		view.dispatch({
			changes: { from: chosen.from, to: chosen.to, insert: fence },
			selection: { anchor: chosen.from + fence.length },
		});
		return true;
	}

	private async restoreInNote(
		target: ReadingTarget,
		fence: string,
	): Promise<RestoreResult> {
		const { file, sourcePath } = target;
		const isTargetEmbed = (linktext: string): boolean =>
			linkMatches(this.app, linktext, sourcePath, file.path);

		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (
			view?.file?.path === sourcePath &&
			view.getMode() === 'source' &&
			view.editor
		) {
			const editor = view.editor;
			const occurrences = findEmbedOccurrences(editor.getValue()).filter(
				(occurrence) => isTargetEmbed(occurrence.linktext),
			);
			const chosen = pickNearestOccurrence(occurrences, target.approxLine);
			if (!chosen) {
				return { restored: false, content: null };
			}
			const from = editor.offsetToPos(chosen.from);
			const to = editor.offsetToPos(chosen.to);
			editor.replaceRange(fence, from, to);
			editor.setCursor(editor.offsetToPos(chosen.from + fence.length));
			return { restored: true, content: editor.getValue() };
		}

		const note = this.app.vault.getAbstractFileByPath(sourcePath);
		if (!(note instanceof TFile)) {
			return { restored: false, content: null };
		}
		let restoredContent: string | null = null;
		await this.app.vault.process(note, (content) => {
			const occurrences = findEmbedOccurrences(content).filter((occurrence) =>
				isTargetEmbed(occurrence.linktext),
			);
			const chosen = pickNearestOccurrence(occurrences, target.approxLine);
			if (!chosen) {
				return content;
			}
			restoredContent = replaceOccurrence(content, chosen, fence);
			return restoredContent;
		});
		return {
			restored: restoredContent !== null,
			content: restoredContent,
		};
	}

	/** True when the image is still embedded elsewhere and must be kept. */
	private isStillReferenced(
		target: RestoreTarget,
		content: string | null,
	): boolean {
		if (content !== null) {
			const remaining = findEmbedOccurrences(content).some((occurrence) =>
				linkMatches(
					this.app,
					occurrence.linktext,
					target.sourcePath,
					target.file.path,
				),
			);
			if (remaining) {
				return true;
			}
		}
		const resolved = this.app.metadataCache.resolvedLinks;
		for (const [notePath, links] of Object.entries(resolved)) {
			if (notePath === target.sourcePath || !links) {
				continue;
			}
			if ((links[target.file.path] ?? 0) > 0) {
				return true;
			}
		}
		return false;
	}

	/** Moves the image to the trash configured in Obsidian; false on failure. */
	private async removeImageFile(file: TFile): Promise<boolean> {
		try {
			if (requireApiVersion('1.6.6')) {
				await this.app.fileManager.trashFile(file);
				return true;
			}
			// FileManager.trashFile needs Obsidian 1.6.6+; older versions use this.
			const legacyVault: {
				trash(target: TFile, system: boolean): Promise<void>;
			} = this.app.vault;
			await legacyVault.trash(file, true);
			return true;
		} catch {
			return false;
		}
	}
}

function addRestoreItem(menu: Menu, onPick: () => void): void {
	menu.addItem((item) => {
		item
			.setTitle(t('menu.restoreCodeBlock'))
			.setIcon('file-code')
			.onClick(onPick);
		const sectioned = item as MenuItem & {
			setSection?: (section: string) => MenuItem;
		};
		if (typeof sectioned.setSection === 'function') {
			sectioned.setSection('action');
		}
	});
}

/** Elements to tag: internal-embed wrappers, or bare images without one. */
function embedHosts(root: ParentNode): HTMLElement[] {
	const hosts = new Set<HTMLElement>();
	const embeds = root.querySelectorAll('.internal-embed');
	for (let index = 0; index < embeds.length; index++) {
		const embed = embeds[index];
		if (embed && embed.instanceOf(HTMLElement)) {
			hosts.add(embed);
		}
	}
	const images = root.querySelectorAll('img');
	for (let index = 0; index < images.length; index++) {
		const img = images[index];
		if (!img || !img.instanceOf(HTMLImageElement)) {
			continue;
		}
		const host = img.closest('.internal-embed');
		hosts.add(host && host.instanceOf(HTMLElement) ? host : img);
	}
	return [...hosts];
}

function sectionTextHasEmbed(
	section: { text: string; lineStart: number; lineEnd: number } | null,
): boolean {
	if (!section) {
		return true;
	}
	const lines = section.text.split('\n');
	const slice = lines.slice(section.lineStart, section.lineEnd + 1).join('\n');
	return slice.includes('![');
}

/** Line of the widget that renders `element`, for nearest-occurrence lookup. */
function anchorLine(view: EditorView, element: Element): number {
	let pos = -1;
	try {
		pos = view.posAtDOM(element);
	} catch {
		pos = -1;
	}
	if (pos < 0) {
		const rect = element.getBoundingClientRect();
		pos = view.posAtCoords({ x: rect.left + 1, y: rect.top + 1 }, false);
	}
	return Math.max(0, view.state.doc.lineAt(Math.max(0, pos)).number - 1);
}

function resolveEmbedFile(
	app: App,
	host: HTMLElement,
	sourcePath: string,
): TFile | null {
	if (!host.instanceOf(HTMLImageElement)) {
		const raw = host.getAttribute('src') ?? '';
		const linktext = cleanLinktext(raw);
		if (linktext !== '') {
			const direct = resolveLinkFile(app, linktext, sourcePath);
			if (direct) {
				return direct;
			}
		}
	}
	const img = host.instanceOf(HTMLImageElement)
		? host
		: host.querySelector('img');
	if (!img) {
		return null;
	}
	return resolveResourceFile(app, img.getAttribute('src') ?? '');
}

function resolveLinkFile(
	app: App,
	linktext: string,
	sourcePath: string,
): TFile | null {
	const candidates = [linktext];
	try {
		const decoded = decodeURIComponent(linktext);
		if (decoded !== linktext) {
			candidates.push(decoded);
		}
	} catch {
		// Keep the raw form only.
	}
	for (const candidate of candidates) {
		const dest = app.metadataCache.getFirstLinkpathDest(
			candidate,
			sourcePath,
		);
		if (dest instanceof TFile) {
			return dest;
		}
		const relative = resolveRelativePath(sourcePath, candidate);
		if (relative !== null) {
			const file = app.vault.getAbstractFileByPath(relative);
			if (file instanceof TFile) {
				return file;
			}
		}
	}
	return null;
}

/** Matches an embed link target against the image file that was clicked. */
function linkMatches(
	app: App,
	linktext: string,
	notePath: string,
	targetPath: string,
): boolean {
	const cleaned = linktext.trim();
	if (cleaned === '') {
		return false;
	}
	const candidates = [cleaned];
	try {
		const decoded = decodeURIComponent(cleaned);
		if (decoded !== cleaned) {
			candidates.push(decoded);
		}
	} catch {
		// Keep the raw form only.
	}
	for (const candidate of candidates) {
		const dest = app.metadataCache.getFirstLinkpathDest(candidate, notePath);
		if (dest instanceof TFile && dest.path === targetPath) {
			return true;
		}
		const relative = resolveRelativePath(notePath, candidate);
		if (relative !== null && relative === targetPath) {
			return true;
		}
	}
	return false;
}

function resolveResourceFile(app: App, src: string): TFile | null {
	const key = stripQuery(src);
	if (key === '' || /^(?:data:|https?:|blob:)/i.test(key)) {
		return null;
	}
	for (const file of app.vault.getFiles()) {
		if (!isImagePath(file.path)) {
			continue;
		}
		const resource = stripQuery(app.vault.adapter.getResourcePath(file.path));
		if (resource === key) {
			return file;
		}
	}
	return null;
}

function stripQuery(value: string): string {
	return value.split('#')[0]?.split('?')[0] ?? '';
}

function cleanLinktext(raw: string): string {
	const withoutAlias = raw.split('|')[0] ?? '';
	return (withoutAlias.split('#')[0] ?? '').trim();
}

function isPngPath(path: string): boolean {
	return path.toLowerCase().endsWith('.png');
}

function isImagePath(path: string): boolean {
	return IMAGE_EXT.test(path);
}

/** Normalizes a vault-relative or note-relative link target; null if remote. */
function resolveRelativePath(notePath: string, linktext: string): string | null {
	const normalized = linktext.replace(/\\/g, '/').replace(/^\.\//, '');
	if (
		normalized === '' ||
		normalized.startsWith('/') ||
		/^[a-z][a-z0-9+.-]*:/i.test(normalized)
	) {
		return null;
	}
	const folder = notePath.includes('/')
		? notePath.slice(0, notePath.lastIndexOf('/'))
		: '';
	const parts = `${folder === '' ? '' : `${folder}/`}${normalized}`.split('/');
	const stack: string[] = [];
	for (const part of parts) {
		if (part === '' || part === '.') {
			continue;
		}
		if (part === '..') {
			stack.pop();
			continue;
		}
		stack.push(part);
	}
	return stack.join('/');
}
