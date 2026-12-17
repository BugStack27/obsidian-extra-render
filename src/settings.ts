import { App, PluginSettingTab, Setting } from 'obsidian';
import EChartsRenderPlugin from './main';
import { MIN_HEIGHT, MIN_WIDTH } from './utils/fence-params';
import { t } from './i18n';
import type { UserTemplate } from './templates/user';

/** The settings this plugin saves. */
export interface EChartsSettings {
	/** Default width in pixels when a block has no width param. 0 means full width. */
	defaultWidth: number;
	/** Default height in pixels when a block has no height param. */
	defaultHeight: number;
	/** Lift too-dark SVG text colors when the dark theme is active. */
	adaptSvgColors: boolean;
	/** Hide Obsidian's own full-width hover ring around rendered blocks. */
	hideBlockFrame: boolean;
	/** Charts saved from blocks; managed from the template gallery. */
	userTemplates: UserTemplate[];
	/** Block metadata for pasted images that cannot carry a PNG text chunk. */
	restoreMeta: Record<string, string>;
}

/** The value of each setting until the user changes it. */
export const DEFAULT_SETTINGS: EChartsSettings = {
	defaultWidth: 0,
	defaultHeight: 360,
	adaptSvgColors: true,
	hideBlockFrame: true,
	userTemplates: [],
	restoreMeta: {},
};

/** The plugin's tab in the Obsidian settings window. */
// Classic display() keeps compatibility down to minAppVersion 1.1.0;
// the declarative settings API only exists in newer Obsidian versions.
export class EChartsSettingTab extends PluginSettingTab {
	plugin: EChartsRenderPlugin;

	constructor(app: App, plugin: EChartsRenderPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName(t('settings.defaultWidth.name'))
			.setDesc(t('settings.defaultWidth.desc'))
			.addText((text) =>
				text
					.setPlaceholder('0')
					.setValue(String(this.plugin.settings.defaultWidth))
					.onChange(async (value) => {
						const parsed = Number.parseInt(value, 10);
						if (Number.isNaN(parsed) || parsed < 0) {
							return;
						}
						this.plugin.settings.defaultWidth =
							parsed === 0 ? 0 : Math.max(MIN_WIDTH, parsed);
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(t('settings.defaultHeight.name'))
			.setDesc(t('settings.defaultHeight.desc'))
			.addText((text) =>
				text
					.setPlaceholder(String(DEFAULT_SETTINGS.defaultHeight))
					.setValue(String(this.plugin.settings.defaultHeight))
					.onChange(async (value) => {
						const parsed = Number.parseInt(value, 10);
						if (Number.isNaN(parsed)) {
							return;
						}
						this.plugin.settings.defaultHeight = Math.max(
							MIN_HEIGHT,
							parsed,
						);
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(t('settings.adaptSvg.name'))
			.setDesc(t('settings.adaptSvg.desc'))
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.adaptSvgColors)
					.onChange(async (value) => {
						this.plugin.settings.adaptSvgColors = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(t('settings.hideFrame.name'))
			.setDesc(t('settings.hideFrame.desc'))
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.hideBlockFrame)
					.onChange(async (value) => {
						this.plugin.settings.hideBlockFrame = value;
						await this.plugin.saveSettings();
						this.plugin.applyDisplaySettings();
					}),
			);
	}
}
