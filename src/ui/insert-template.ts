import type { Editor } from 'obsidian';

/**
 * Writes a template body as a complete `echarts` block at the cursor.
 *
 * The block always starts its own line, and the caret is left on the line
 * after it: live preview shows the source while the caret is inside the
 * fence, so any other position would hide the chart just inserted.
 */
export function insertTemplateBlock(editor: Editor, source: string): void {
	const from = editor.getCursor('from');
	const to = editor.getCursor('to');
	const before = editor.getLine(from.line).slice(0, from.ch);
	const after = editor.getLine(to.line).slice(to.ch);
	const lead = before.trim() === '' ? '' : '\n';
	const atDocEnd =
		to.line === editor.lineCount() - 1 &&
		to.ch === editor.getLine(to.line).length;
	const trail = after.trim() !== '' || atDocEnd ? '\n' : '';
	const block = `${lead}\`\`\`echarts\n${source}\n\`\`\`${trail}`;
	editor.replaceRange(block, from, to);
	const endOffset = editor.posToOffset(from) + block.length;
	// Without a trailing newline, step past the existing line break so the
	// caret never sits inside the fence range.
	const cursorOffset = trail === '' ? endOffset + 1 : endOffset;
	editor.setCursor(editor.offsetToPos(cursorOffset));
}
