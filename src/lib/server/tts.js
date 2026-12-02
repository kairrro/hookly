// The voice: an OpenRouter speech model, paid per take.
import fs from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { locate as findFfmpeg } from './ffmpeg.js';
import { resolveData, saveFile } from './files.js';
import { fingerprint } from './hash.js';
import { ModelError } from './model-error.js';
import * as openrouter from './openrouter.js';
import { polish } from './polish.js';
import { getSettings } from './settings.js';
import { readWav } from './speech/audio.js';
import { budget, failedCall, fits, overLimit, reserve, settle } from './spend.js';
import { defaultStyle, defaultVoices, geminiVoices } from '#lib/config.js';

// Takes made at once, and the pause before one that was refused for credit goes again
const together = 3;
const creditWait = 3000;

const woman = /\b(woman|female|girl|lady|mom|mother|grandma|she|her)\b/i;

// The voice used when none is picked: for Gemini, one that suits how the person is described, else the model's first
export const defaultVoice = (model, person) =>
	model.startsWith('google/gemini') ? defaultVoices[woman.test(`${person.voice_description} ${person.description}`) ? 'female' : 'male'] : '';

// The voice description and style instruction, sent with every paid request
const instructionsFor = (person) =>
	[
		person.voice_description.trim() && `Voice: ${person.voice_description.trim().replace(/\.$/, '')}.`,
		`Delivery: ${person.style.trim() || defaultStyle}`
	]
		.filter(Boolean)
		.join(' ');

// How a person's lines are spoken
export function voiceSettings(person) {
	const model = getSettings().speechModel;
	// A Gemini voice picked earlier means nothing to another model, and the other way round.
	const fits = Boolean(geminiVoices[person.speech_voice]) === model.startsWith('google/gemini');
	const voice = (fits && person.speech_voice) || defaultVoice(model, person);
	// 'openrouter' stays in the settings: takes already made are matched by it.
	return { provider: 'openrouter', model, voice, instructions: instructionsFor(person), speed: person.speed };
}

// The voice in a few words, like "Zubenelgenubi (casual)"
export function voiceName({ model, voice }) {
	const character = geminiVoices[voice];
	if (!voice) return model.split('/').pop();
	return character ? `${voice} (${character})` : voice;
}

// With the model's name
export const voiceLabel = (settings) =>
	[settings.voice && settings.model.split('/').pop(), voiceName(settings)].filter(Boolean).join(' · ');

// Changes whenever a take of this line would come out differently.
export const takeKey = (text, { provider, model, voice, instructions, speed }) =>
	fingerprint([text, provider, model, voice, instructions, speed]);

async function speechModel(id) {
	const model = (await openrouter.speechModels()).find((item) => item.id === id);
	if (!model) throw new ModelError(`OpenRouter has no speech model called ${id}. Pick another in Settings.`);
	return { ...model, options: await openrouter.speechOptions(id) };
}

const roundUp = (usd) => Math.max(0, Math.ceil(usd * 10_000 - 1e-6)) / 10_000;

// The most one take can cost: slow speech is assumed, plus half again, because models count in different ways.
export function priceTake(model, text, instructions = '') {
	const prompt = Number(model.pricing?.prompt);
	const completion = Number(model.pricing?.completion);
	if (!(prompt >= 0 && completion >= 0)) return null;

	const characters = text.length + instructions.length;
	const seconds = Math.max(3, text.split(/\s+/).length / 2 + 1);
	let usd;
	// Priced per character, per second of audio, or per token (about 25 audio tokens a second).
	if (!completion) usd = prompt * characters;
	else if (!prompt) usd = completion * seconds;
	else usd = prompt * Math.ceil(characters / 3) + completion * 25 * seconds;
	return roundUp(usd * 1.5);
}

// What these paid takes can cost together. The key ties a confirmation to exactly these takes.
export async function quoteTakes(orders) {
	if (!getSettings().openrouterKey) throw new ModelError('Add your OpenRouter API key in Settings to make voices.');
	const models = new Map();
	let usd = 0;
	for (const { settings, text, count } of orders) {
		if (!models.has(settings.model)) models.set(settings.model, await speechModel(settings.model));
		const model = models.get(settings.model);
		const price = priceTake(model, text, settings.instructions);
		if (price === null) throw new ModelError(`${model.name} has no fixed price. Pick another speech model in Settings.`);
		usd += price * count;
	}

	return {
		usd: roundUp(usd),
		key: fingerprint(orders.map(({ key, count, made }) => [key, count, made])),
		takes: orders.reduce((total, order) => total + order.count, 0),
		model: [...models.values()].map((model) => model.name).join(', '),
		...budget()
	};
}

// The price to confirm, or null when this approval already covers it: either these exact takes ({ key, usd }),
// or any takes up to a price ({ upTo }), as confirmed for a whole video.
export async function unconfirmed(orders, approval) {
	const quote = await quoteTakes(orders);
	if (!fits(quote.usd)) throw overLimit(quote.takes > 1 ? 'These voice takes' : 'This voice take', quote.usd);
	const covered = approval?.upTo >= quote.usd || (approval?.key === quote.key && approval.usd >= quote.usd);
	return covered ? null : quote;
}

// A paid take. The estimate is booked first; the real charge replaces it once OpenRouter reports it.
async function openrouterTake(settings, model, text) {
	const { openrouterKey: key } = getSettings();
	const usd = priceTake(model, text, settings.instructions);
	const formats = model.options.response_format?.values ?? [];
	const format = ['wav', 'mp3', 'pcm'].find((item) => formats.includes(item)) ?? 'pcm';
	// Without a speed control the pace is changed afterwards.
	const range = model.options.speed;
	const native = Boolean(range) && settings.speed >= range.min && settings.speed <= range.max;
	const supported = model.supported_voices ?? [];
	const voice = supported.includes(settings.voice) ? settings.voice : (supported[0] ?? settings.voice);

	const booking = reserve(usd, model.id);
	if (booking === null) throw Object.assign(overLimit('This voice take', usd), { stop: true });

	let reply;
	try {
		reply = await openrouter.speak(key, {
			model: model.id,
			input: text,
			...(voice && { voice }),
			instructions: settings.instructions,
			response_format: format,
			...(native && { speed: settings.speed })
		});
	} catch (error) {
		// A refused key or empty credits will refuse the next take too.
		throw Object.assign(failedCall(booking, usd, error).error, { stop: [401, 402, 403].includes(error.status) });
	}

	const charged = reply.id
		? openrouter
				.generationCost(key, reply.id)
				.then((cost) => {
					if (cost !== null) settle(booking, cost);
					return cost;
				})
				.catch(() => null)
		: Promise.resolve(null);

	return {
		bytes: reply.bytes,
		extension: format,
		rawRate: format === 'pcm' ? Number(reply.type.match(/rate=(\d+)/)?.[1] ?? 24000) : null,
		tempo: native ? 1 : settings.speed,
		provider: 'openrouter',
		model: model.id,
		voice,
		instructions: settings.instructions,
		speed: settings.speed,
		cost: usd,
		charged
	};
}

// Saves a take as made and polished, and returns both files with the polished length.
export async function saveTake(base, take) {
	const raw = `${base}-raw.${take.extension}`;
	const file = `${base}.wav`;
	await saveFile(raw, take.bytes);
	await polish({ source: raw, output: file, tempo: take.tempo, rawRate: take.rawRate });
	const { samples, rate } = readWav(await fs.readFile(resolveData(file)));
	return { raw, file, duration: samples.length / rate };
}

async function inTurn(items, size, work) {
	const queue = [...items];
	const next = async () => {
		for (let item = queue.shift(); item; item = queue.shift()) await work(item);
	};
	await Promise.all(Array.from({ length: size }, next));
}

// Makes every order's takes and hands each one to `keep`. Only for orders the user has confirmed.
// Returns why takes could not be made, or '' when all were.
export async function makeTakes(orders, { confirmed = false, engine: { show }, keep }) {
	const tasks = orders.flatMap((order) => Array.from({ length: order.count }, () => ({ order })));
	if (!tasks.length) return '';
	if (!confirmed) throw new ModelError('Paid voice takes need your OK first.');
	// Checked first: without ffmpeg a paid take would be wasted.
	findFfmpeg();

	let done = 0;
	const progress = () => show(`Making voice take ${Math.min(done + 1, tasks.length)} of ${tasks.length}`, done / tasks.length);
	progress();

	const loading = new Map();
	let stopped = '';
	// False when the take was refused for credit and may be tried again; otherwise it is settled.
	async function buy(task, mayRetry) {
		const { settings, text } = task.order;
		try {
			if (stopped) throw new ModelError(stopped);
			if (!loading.has(settings.model)) loading.set(settings.model, speechModel(settings.model));
			await keep(task.order, await openrouterTake(settings, await loading.get(settings.model), text));
		} catch (error) {
			if (error.status === 402 && mayRetry) return false;
			if (error.stop) stopped = error.message;
			task.failure = error.message;
		}
		done++;
		progress();
		return true;
	}

	// A few at a time. OpenRouter sets credit aside for every request still running, so on a low balance it can
	// refuse a take that fits on its own. After such a refusal the rest go one at a time.
	const waiting = [];
	await inTurn(tasks, together, async (task) => {
		if (waiting.length || !(await buy(task, true))) waiting.push(task);
	});
	for (const task of waiting) {
		if (await buy(task, true)) continue;
		// A moment for the credit held by earlier requests to be freed
		await sleep(creditWait);
		await buy(task, false);
	}

	const failed = tasks.filter((task) => task.failure);
	return failed.length ? `${failed.length} of ${tasks.length} voice takes could not be made. ${failed[0].failure}` : '';
}
