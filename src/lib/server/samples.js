// Short samples for comparing voices. The same words in the same voice play instantly next time.
import fs from 'node:fs/promises';
import { fileExists, resolveData, saveFile } from './files.js';
import { ModelError } from './model-error.js';
import { exclusive } from './speech/engine.js';
import { makeTakes, saveTake, takeKey, unconfirmed, voiceLabel, voiceSettings } from './tts.js';

const folder = 'voice-test';
const record = (key) => `${folder}/${key}.json`;

export async function findSample(settings, text) {
	const saved = await fs
		.readFile(resolveData(record(takeKey(text, settings))), 'utf8')
		.then(JSON.parse)
		.catch(() => null);
	// Samples the old free voice stood in for don't count.
	return saved && !saved.standIn && (await fileExists(saved.file)) ? saved : null;
}

// Makes the samples that are missing; with `again`, all of them. They are paid, so come back as { confirm } until approved.
export async function makeSamples(wanted, { approval = null, again = false } = {}) {
	const orders = new Map();
	for (const { settings, text } of wanted) {
		const existing = await findSample(settings, text);
		const key = takeKey(text, settings);
		if (again || !existing) orders.set(key, { settings, text, key, count: 1, made: existing ? [existing.file] : [] });
	}
	if (!orders.size) return {};

	const confirm = await unconfirmed([...orders.values()], approval);
	if (confirm) return { confirm };

	const failure = await exclusive('voice-test', (engine) =>
		makeTakes([...orders.values()], {
			confirmed: true,
			engine,
			async keep(order, take) {
				const { file } = await saveTake(`${folder}/${order.key}-${Date.now()}`, take);
				await saveFile(record(order.key), JSON.stringify({ file, label: voiceLabel(take) }));
			}
		})
	);
	if (failure) throw new ModelError(failure);
	return {};
}

// A short sample in a person's voice, with their form as it is, saved or not
export async function testVoice(person, approval) {
	const settings = voiceSettings(person);
	const text = `Okay so, I'm ${person.name}... and honestly, this is how I sound in your ads.`;
	const result = await makeSamples([{ settings, text }], { approval });
	return result.confirm ? result : await findSample(settings, text);
}
