/** Fence languages this plugin renders instead of showing as code. */
export const BLOCK_LANGUAGES = ['echarts', 'svg', 'csv', 'qr'] as const;

export type BlockLanguage = (typeof BLOCK_LANGUAGES)[number];

/**
 * Returns the language when the fence info string starts with a supported one,
 * e.g. `echarts width=600` or `svg`. Matching is exact and case-sensitive to
 * mirror Obsidian's own code block language matching.
 */
export function fenceLanguage(info: string): BlockLanguage | null {
	const head = info.trim().split(/\s+/, 1)[0] ?? '';
	return (BLOCK_LANGUAGES as readonly string[]).includes(head)
		? (head as BlockLanguage)
		: null;
}
