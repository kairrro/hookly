import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { detailPage } from '#lib/server/entities.js';
import { generateFace, quoteFace } from '#lib/server/faces.js';
import { readFields } from '#lib/server/fields.js';
import { ModelError } from '#lib/server/model-error.js';
import { personFields } from '#lib/server/options.js';
import { testVoice } from '#lib/server/samples.js';

const page = detailPage('people', personFields);
const voiceFields = ['name', 'speech_voice', 'voice_description', 'style', 'speed'];

export const load = page.load;

async function attempt(run) {
	try {
		return await run();
	} catch (caught) {
		if (caught instanceof ModelError) return fail(400, { error: caught.message });
		throw caught;
	}
}

function readJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

export const actions = {
	...page.actions,

	testVoice: async ({ params, request }) => {
		const person = db.prepare('SELECT * FROM people WHERE id = ?').get(Number(params.id));
		if (!person) error(404, 'This person does not exist');

		const data = await request.formData();
		const fields = (await personFields(person)).filter((field) => voiceFields.includes(field.name));
		const { values, error: message } = readFields(data, fields);
		if (message) return fail(400, { error: message });

		return attempt(() => testVoice({ ...person, ...values }, readJson(data.get('voiceApproval'))));
	},

	quoteFace: ({ params }) => attempt(async () => ({ quote: await quoteFace(Number(params.id)) })),

	generateFace: async ({ params, request }) => {
		const confirmed = Number((await request.formData()).get('confirmedCost') ?? NaN);
		return attempt(async () => {
			const quote = await generateFace(Number(params.id), confirmed);
			if (quote) return { quote };
		});
	}
};
