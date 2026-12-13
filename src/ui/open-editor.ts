import { editorInfoField, type App, type TFile } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import type { RenderDefaults } from '../renderer/fence-block';
import type { BlockLanguage } from '../renderer/languages';
import type { TrackChart } from '../renderer/reading-view';
import type { FenceParams, FenceParamsPatch } from '../utils/fence-params';
import { ChartEditorModal, type ChartEditorOptions } from './chart-editor-modal';
import { EditorBridge } from './editor-bridge';
import { FileEditorBridge } from './file-bridge';

export type OpenChartEditor = (
	language: BlockLanguage,
	source: string,
	params: FenceParams,
	view: EditorView,
	approxPos: number,
	/** Writes a fence-line change made inside the editor, e.g. changing `data=`. */
	persist?: (patch: FenceParamsPatch) => void,
) => void;

export interface ChartEditorDeps {
	app: App;
	getDefaults: () => RenderDefaults;
	track: TrackChart;
	/** Writes fence params back; absent when the editor is read-only for them. */
	persist?: (patch: FenceParamsPatch) => void;
}

/** One editor at a time, whichever entry opened it. */
let modalOpen = false;

/** Builds the entry used by the live preview button and the command. */
export function createOpenChartEditor(deps: ChartEditorDeps): OpenChartEditor {
	return (language, source, params, view, approxPos, persist) => {
		if (modalOpen) {
			return;
		}
		modalOpen = true;
		const bridge = new EditorBridge(view, language, source, approxPos);
		present(
			deps,
			language,
			source,
			params,
			{
				onSourceChange: (draft) => bridge.schedule(draft),
				onClose: (draft) => {
					bridge.schedule(draft);
					bridge.flush();
					// The modal restores focus itself; move the caret afterwards.
					window.setTimeout(() => bridge.restore(), 0);
					modalOpen = false;
				},
			},
			notePathOf(view),
			persist ?? deps.persist,
		);
	};
}

/** Entry for reading view, where edits are written straight to the file. */
export function openChartEditorForFile(
	deps: ChartEditorDeps,
	file: TFile,
	language: BlockLanguage,
	source: string,
	params: FenceParams,
	lineStart: number,
	documentText: string,
): void {
	if (modalOpen) {
		return;
	}
	modalOpen = true;
	const bridge = new FileEditorBridge(
		deps.app,
		file,
		language,
		source,
		lineStart,
		documentText,
	);
	present(
		deps,
		language,
		source,
		params,
		{
			onSourceChange: (draft) => bridge.schedule(draft),
			onClose: (draft) => {
				bridge.schedule(draft);
				bridge.flush();
				modalOpen = false;
			},
		},
		file.path,
		deps.persist,
	);
}

/** Vault path of the note behind an editor view, or '' when unknown. */
function notePathOf(view: EditorView): string {
	const info = view.state.field(editorInfoField, false);
	return info?.file?.path ?? '';
}

function present(
	deps: ChartEditorDeps,
	language: BlockLanguage,
	source: string,
	params: FenceParams,
	handlers: Pick<ChartEditorOptions, 'onSourceChange' | 'onClose'>,
	sourcePath: string,
	persist?: (patch: FenceParamsPatch) => void,
): void {
	new ChartEditorModal(deps.app, {
		language,
		source,
		params,
		sourcePath,
		getDefaults: deps.getDefaults,
		track: deps.track,
		onParamsChange: persist,
		...handlers,
	}).open();
}
