import { fail } from '@sveltejs/kit';
import { ModelError } from '#lib/server/model-error.js';
import { listPictures, makePicture, pictureModels, removePicture } from '#lib/server/pictures.js';
import { getSettings } from '#lib/server/settings.js';
import { budget } from '#lib/server/spend.js';

export const load = async () => ({
	pictures: listPictures(),
	models: await pictureModels(),
	// Only whether a key exists, never the key itself
	hasKey: Boolean(getSettings().openrouterKey),
	budget: budget()
});

export const actions = {
	make: async ({ request }) => {
		const data = await request.formData();
		try {
			await makePicture({
				prompt: String(data.get('prompt') ?? ''),
				modelId: String(data.get('model') ?? ''),
				shape: String(data.get('shape') ?? ''),
				uploads: data.getAll('references').filter((file) => file instanceof File && file.size),
				confirmed: Number(data.get('confirmed') ?? NaN)
			});
		} catch (error) {
			if (error instanceof ModelError) return fail(400, { error: error.message });
			throw error;
		}
	},

	remove: async ({ request }) => {
		await removePicture(Number((await request.formData()).get('picture')));
	}
};
