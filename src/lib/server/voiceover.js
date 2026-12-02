// The voiceover: the picked take of every line, joined into one file with captions.
import fs from 'node:fs/promises';
import { findAd } from './ads.js';
import { db, insert } from './db.js';
import { removeFile, resolveData, saveFile } from './files.js';
import { ModelError } from './model-error.js';
import { level } from './polish.js';
import { pauseSeconds } from './shots.js';
import { join, readWav, resample, toWav } from './speech/audio.js';
import { buildCaptions, stacked, toSrt } from './speech/captions.js';
import { exclusive } from './speech/engine.js';
import { makeAdTakes, needsRewrite, pickTake, takeOrders, voiceState } from './takes.js';
import { unconfirmed, voiceLabel } from './tts.js';

export function latestVoiceover(adId) {
	const row = db.prepare('SELECT * FROM voiceovers WHERE ad_id = ? ORDER BY id DESC LIMIT 1').get(adId);
	return row && { ...row, lines: JSON.parse(row.lines), captions: JSON.parse(row.captions) };
}

const complete = (state) => Boolean(state && !state.problem && state.lines.every((line) => line.picked));

const pickedIds = (state) => JSON.stringify(state.lines.map((line) => line.picked.id));

// The latest voiceover, if it is made of the takes picked now. One with captions on top of each other counts
// as out of date, so it can be made again.
export function currentVoiceover(ad, state = voiceState(ad)) {
	const voiceover = latestVoiceover(ad.id);
	const matches = voiceover && complete(state) && voiceover.takes === pickedIds(state);
	return matches && !stacked(voiceover.captions) ? voiceover : null;
}

function speakable(ad) {
	const state = voiceState(ad);
	if (!state) throw new ModelError('Pick a person first. Their voice reads the script.');
	if (needsRewrite(ad)) throw new ModelError('Write the spoken version first, or press Make video, which writes it for you.');
	if (state.problem) throw new ModelError(state.problem);
	return state;
}

async function assemble(ad, state, { show, transcribe }) {
	show('Joining the picked takes');
	const parts = [];
	let rate;
	for (const line of state.lines) {
		const audio = readWav(await fs.readFile(resolveData(line.picked.file)));
		rate = audio.rate;
		parts.push(audio.samples);
	}
	const { samples, windows } = join(parts, rate, { pause: pauseSeconds });

	const folder = `ads/${ad.id}/voiceover-${Date.now()}`;
	const file = `${folder}/voiceover.wav`;
	await saveFile(`${folder}/joined.wav`, toWav(samples, rate));
	await level(resolveData(`${folder}/joined.wav`), resolveData(file));
	await removeFile(`${folder}/joined.wav`);

	const finished = readWav(await fs.readFile(resolveData(file)));
	const duration = finished.samples.length / finished.rate;
	const texts = state.lines.map((line) => line.text);

	// Each line is timed on its own: over the whole voiceover the model can lose its place.
	const heard = [];
	for (const [index, window] of windows.entries()) {
		show(`Timing the captions, line ${index + 1} of ${windows.length}`, index / windows.length);
		const audio = finished.samples.subarray(Math.round(window.start * finished.rate), Math.round(window.end * finished.rate));
		const words = await transcribe(resample(audio, finished.rate, 16000));
		const later = (time) => (time == null ? time : window.start + time);
		heard.push(...words.map(({ text, start, end }) => ({ text, start: later(start), end: later(end) })));
	}
	const captions = buildCaptions(texts, windows, heard, duration);
	await saveFile(`${folder}/captions.srt`, toSrt(captions));

	insert('voiceovers', {
		ad_id: ad.id,
		voice: voiceLabel(state.settings),
		speed: state.settings.speed,
		text: texts.join('\n'),
		file,
		duration,
		lines: JSON.stringify(texts.map((text, index) => ({ text, ...windows[index] }))),
		captions: JSON.stringify(captions),
		takes: pickedIds(state)
	});
}

// Joins the voiceover again when every line has a take and the picks have changed.
async function rejoin(adId, engine) {
	const ad = findAd(adId);
	const state = voiceState(ad);
	if (complete(state) && !currentVoiceover(ad, state)) await assemble(ad, state, engine);
}

// Makes the takes the voiceover still lacks, then joins it. Paid takes come back as { confirm } until approved.
// Returns { notice } when some takes failed but every line still has one.
export async function makeVoiceover(ad, { approval = null } = {}) {
	const state = speakable(ad);
	const orders = takeOrders(state, state.lines.filter((line) => !line.takes.length));
	const confirm = orders.length > 0 && (await unconfirmed(orders, approval));
	if (confirm) return { confirm };

	let failure = '';
	await exclusive('voiceover', async (engine) => {
		failure = await makeAdTakes(ad.id, orders, { engine });
		await rejoin(ad.id, engine);
	});
	if (!currentVoiceover(findAd(ad.id))) {
		throw new ModelError(failure || 'The script or voice changed while the voiceover was made. Make it again.');
	}
	if (failure) return { notice: failure };
}

// More takes of one line to choose from
export async function newTakes(ad, position, { approval = null } = {}) {
	const state = speakable(ad);
	const line = state.lines[position];
	if (!line) throw new ModelError('That line is no longer in the script.');
	const orders = takeOrders(state, [line]);
	const confirm = await unconfirmed(orders, approval);
	if (confirm) return { confirm: { ...confirm, line: position } };

	let failure = '';
	await exclusive('voiceover', async (engine) => {
		failure = await makeAdTakes(ad.id, orders, { engine });
		await rejoin(ad.id, engine);
	});
	if (failure) throw new ModelError(failure);
}

// Picking a take costs nothing; the voiceover is joined again with it.
export async function chooseTake(ad, takeId) {
	pickTake(ad.id, takeId);
	const state = voiceState(ad);
	if (complete(state) && !currentVoiceover(ad, state)) await exclusive('voiceover', (engine) => rejoin(ad.id, engine));
}
