// One sample line read by every person, to compare their voices.
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { ModelError } from '#lib/server/model-error.js';
import { findSample, makeSamples } from '#lib/server/samples.js';
import { getSettings, saveSettings } from '#lib/server/settings.js';
import { speechStatus } from '#lib/server/speech/engine.js';
import { voiceLabel, voiceSettings } from '#lib/server/tts.js';

const people = () =>
	db
		.prepare(
			`SELECT *, (SELECT file FROM faces WHERE person_id = people.id ORDER BY id LIMIT 1) AS image
			FROM people ORDER BY name COLLATE NOCASE`
		)
		.all();

export async function load() {
	const line = getSettings().voiceSample;
	const rows = await Promise.all(
		people().map(async (person) => {
			const settings = voiceSettings(person);
			const { id, name, image } = person;
			return { id, name, image, voice: voiceLabel(settings), sample: await findSample(settings, line) };
		})
	);
	return { line, rows, speaking: speechStatus()?.key === 'voice-test' };
}

function saveLine(data) {
	const line = String(data.get('line') ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
	if (line) saveSettings({ voiceSample: line });
	return getSettings().voiceSample;
}

function readJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

export const actions = {
	// Shows the samples of another line
	line: async ({ request }) => {
		saveLine(await request.formData());
	},

	make: async ({ request }) => {
		const data = await request.formData();
		const text = saveLine(data);
		const approval = readJson(data.get('voiceApproval'));
		// "all", or one person such as "3", with ":again" for a new one
		const which = String(approval?.which ?? data.get('which') ?? 'all');
		const [id, again] = which.split(':');
		const wanted = people()
			.filter((person) => which === 'all' || person.id === Number(id))
			.map((person) => ({ settings: voiceSettings(person), text }));

		try {
			const result = await makeSamples(wanted, { approval, again: Boolean(again) });
			if (result.confirm) return { confirm: { ...result.confirm, which } };
		} catch (error) {
			if (error instanceof ModelError) return fail(400, { error: error.message });
			throw error;
		}
	}
};
