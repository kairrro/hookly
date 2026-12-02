import path from 'node:path';
import { fail } from '@sveltejs/kit';
import { readFields } from '#lib/server/fields.js';
import { addFont, addedFonts, removeFont } from '#lib/server/fonts.js';
import { ModelError } from '#lib/server/model-error.js';
import { settingsFields } from '#lib/server/options.js';
import { getSettings, musicTracks, saveSettings } from '#lib/server/settings.js';
import { budget } from '#lib/server/spend.js';

export async function load() {
	const sections = await settingsFields();
	const { openrouterKey, ...values } = getSettings();

	return {
		sections,
		// The saved key never goes back to the browser.
		values: { ...values, openrouterKey: '' },
		keyEnding: openrouterKey.slice(-4),
		spent: budget().spent,
		tracks: musicTracks(values.musicFolder)?.length ?? null,
		fonts: addedFonts()
	};
}

export const actions = {
	save: async ({ request }) => {
		const fields = (await settingsFields()).flatMap((section) => section.fields);
		const { values, error } = readFields(await request.formData(), fields);
		if (error) return fail(400, { error });

		// Windows "Copy as path" wraps the path in quotes.
		const folder = values.musicFolder.replace(/^"(.*)"$/, '$1');
		if (!path.isAbsolute(folder) || musicTracks(folder) === null) {
			return fail(400, { error: 'Music folder not found. Use the full path to an existing folder.' });
		}
		values.musicFolder = path.normalize(folder);

		if (!values.openrouterKey) delete values.openrouterKey;
		saveSettings(values);
	},

	removeKey: () => saveSettings({ openrouterKey: '' }),

	addFont: async ({ request }) => {
		const uploads = (await request.formData()).getAll('font').filter((file) => file.size);
		if (!uploads.length) return fail(400, { error: 'Pick a font file.' });
		try {
			for (const upload of uploads) await addFont(upload);
		} catch (error) {
			if (error instanceof ModelError) return fail(400, { error: error.message });
			throw error;
		}
	},

	removeFont: async ({ request }) => removeFont(String((await request.formData()).get('file') ?? ''))
};
