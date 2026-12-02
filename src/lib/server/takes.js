// The lines the voice says, and the takes made of each.
import crypto from 'node:crypto';
import { db, insert, update } from './db.js';
import { makeTakes, saveTake, takeKey, voiceSettings } from './tts.js';
import { takesPerLine } from '#lib/config.js';
import { spokenLines } from '#lib/spoken.js';

export const writtenLines = (text) => String(text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);

// True when "Make it spoken" is on but the spoken version has to be written (again) before the voice.
export const needsRewrite = (ad) => {
	const script = spokenLines(ad.script ?? '');
	return Boolean(ad.spoken_on && script.length && (!writtenLines(ad.spoken).length || ad.spoken_for !== script.join('\n')));
};

// What gets said, one line per shot: the script, or its spoken version when "Make it spoken" is on.
// `problem` says why there is nothing to say yet.
export function voiceLines(ad) {
	const script = spokenLines(ad.script ?? '');
	if (!script.length) return { script, lines: [], problem: 'Write a script first.' };
	if (!ad.spoken_on) return { script, lines: script, problem: '' };

	const spoken = writtenLines(ad.spoken);
	let problem = '';
	if (!spoken.length) problem = 'The spoken version has not been written yet.';
	else if (ad.spoken_for !== script.join('\n')) problem = 'The script changed after the spoken version was written.';
	else if (spoken.length !== script.length) {
		problem = `The spoken version needs ${script.length} lines, one per shot. It has ${spoken.length}.`;
	}
	return { script, lines: problem ? [] : spoken, problem };
}

// Every line with its takes and the picked one. Null until the ad has a person.
export function voiceState(ad) {
	const person = db.prepare('SELECT * FROM people WHERE id = ?').get(ad.person_id);
	if (!person) return null;

	// A voice picked for this ad replaces the person's own.
	const settings = voiceSettings({ ...person, speech_voice: ad.speech_voice || person.speech_voice });
	const { lines, problem } = voiceLines(ad);
	// Takes from the old free voice stay on disk but are no longer offered.
	const takesOf = db.prepare("SELECT * FROM takes WHERE ad_id = ? AND line = ? AND provider = 'openrouter' ORDER BY id");
	const items = lines.map((text, position) => {
		const key = takeKey(text, settings);
		const takes = takesOf.all(ad.id, key);
		// Until one is picked, the first take counts.
		const picked = takes.find((take) => take.picked) ?? takes[0];
		return { position, text, key, takes, picked };
	});
	return { person, settings, lines: items, problem };
}

// What to make for these lines. Identical lines share their takes, so each is made once.
export const takeOrders = (state, lines) =>
	lines
		.filter((line, index) => lines.findIndex((other) => other.key === line.key) === index)
		.map(({ key, text, takes }) => ({ settings: state.settings, key, text, count: takesPerLine, made: takes.map((take) => take.id) }));

export function pickTake(adId, takeId) {
	const take = db.prepare('SELECT id, line FROM takes WHERE id = ? AND ad_id = ?').get(takeId, adId);
	if (!take) return;
	db.transaction(() => {
		db.prepare('UPDATE takes SET picked = 0 WHERE ad_id = ? AND line = ?').run(adId, take.line);
		update('takes', take.id, { picked: 1 });
	})();
}

// Makes confirmed takes for an ad. Returns why any could not be made.
export const makeAdTakes = (adId, orders, { engine }) =>
	makeTakes(orders, {
		confirmed: true,
		engine,
		async keep(order, take) {
			const files = await saveTake(`ads/${adId}/takes/${crypto.randomUUID()}`, take);
			const id = insert('takes', {
				ad_id: adId,
				line: order.key,
				text: order.text,
				provider: take.provider,
				model: take.model,
				voice: take.voice,
				instructions: take.instructions,
				speed: take.speed,
				...files,
				cost: take.cost
			});
			// The estimate is replaced once the real charge is known.
			take.charged?.then((cost) => cost !== null && update('takes', id, { cost })).catch(() => {});
		}
	});
