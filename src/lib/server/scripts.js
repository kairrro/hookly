import { db, insert, update } from './db.js';
import { ModelError } from './model-error.js';
import * as ollama from './ollama.js';
import * as openrouter from './openrouter.js';
import { getSettings } from './settings.js';
import { budget, failedCall, fits, overLimit, reserve, settle } from './spend.js';
import { angles, wordsPerSecond } from '#lib/config.js';

const text = { type: 'string' };
const schema = {
	type: 'object',
	additionalProperties: false,
	required: ['options'],
	properties: {
		options: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['angle', 'hook', 'script'],
				properties: { angle: { type: 'string', enum: angles }, hook: text, script: text }
			}
		}
	}
};

function buildMessages(ad) {
	const person = db.prepare('SELECT speed FROM people WHERE id = ?').get(ad.person_id);

	const words = Math.round(ad.length * wordsPerSecond * (person?.speed ?? 1));

	const request = [
		'Claims you may use: none. Say nothing about what the product does. Talk about the viewer and invite them to take a look.',
		`Write 3 options for a ${ad.length} second ad. Each option has:
- angle: one of ${angles.join(', ')}. Use a different angle for each option.
- hook: the first spoken line, under 12 words, strong enough to stop someone scrolling.
- script: everything spoken after the hook, one sentence per line, ending with a short call to action. Do not repeat the hook.
Hook and script together should be about ${words} words.`,
		'Do not invent numbers, prices, discounts, time frames, reviews, personal experiences or results. Use only the claims above.',
		'Reply with JSON only, shaped like {"options":[{"angle":"","hook":"","script":""}]}'
	];

	return [
		{
			role: 'system',
			content: 'You write scripts for short vertical video ads in the UGC style: one real-sounding person talking to their phone camera. Plain, specific, spoken English. No emoji, hashtags, stage directions or hype words.'
		},
		{ role: 'user', content: request.filter(Boolean).join('\n\n') }
	];
}

export function readOptions(content) {
	try {
		const json = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1));
		return json.options
			.filter((option) => option?.hook?.trim?.() && option?.script?.trim?.())
			.slice(0, 3)
			.map((option) => ({
				angle: angles.includes(option.angle) ? option.angle : '',
				hook: option.hook.trim(),
				script: option.script.trim()
			}));
	} catch {
		return [];
	}
}

export function latestOptions(adId) {
	const rows = db.prepare("SELECT brand_id, options FROM generations WHERE ad_id = ? AND options != '[]' ORDER BY id").all(adId);
	return Object.fromEntries(rows.map((row) => [row.brand_id, JSON.parse(row.options)]));
}

const blocked = (usd) => overLimit('This call', usd, ', or switch to Ollama, which is free');

async function price(settings, messages) {
	if (!settings.openrouterKey) throw new ModelError('Add your OpenRouter API key in Settings.');
	return openrouter.priceChat(settings.openrouterModel, messages);
}

// What the user is asked to confirm
const summary = (quote) => ({ usd: quote.usd, model: quote.model.id, ...budget() });

export const scriptModelIsFree = () => getSettings().scriptProvider === 'ollama';

// The price of a script model call, to confirm
export async function quoteScriptModel(messages) {
	const quote = await price(getSettings(), messages);
	if (!fits(quote.usd)) throw blocked(quote.usd);
	return summary(quote);
}

export const quoteScripts = (ad) => quoteScriptModel(buildMessages(ad));

function record(ad, provider, model, messages) {
	return insert('generations', { ad_id: ad.id, brand_id: ad.brand_id, provider, model, prompt: JSON.stringify(messages) });
}

// One call to the script model. Ollama runs straight away; OpenRouter only once the user has confirmed
// the price, which otherwise comes back as { quote }.
export async function askScriptModel(ad, messages, schema, confirmed) {
	const settings = getSettings();

	if (settings.scriptProvider === 'ollama') {
		const id = record(ad, 'ollama', settings.ollamaModel, messages);
		const answer = await ollama.chat({ model: settings.ollamaModel, messages, schema }).catch((error) => {
			update('generations', id, { error: error.message });
			throw error;
		});
		update('generations', id, { response: answer.content });
		return { id, content: answer.content };
	}

	const quote = await price(settings, messages);

	// No paid call without a confirmation that covers this model and this price.
	if (confirmed.model !== quote.model.id || !(confirmed.usd >= quote.usd)) {
		return { quote: summary(quote) };
	}

	const booking = reserve(quote.usd, quote.model.id);
	if (booking === null) throw blocked(quote.usd);
	const id = record(ad, 'openrouter', quote.model.id, messages);

	let answer;
	try {
		answer = await openrouter.chat({ key: settings.openrouterKey, quote, messages, schema });
	} catch (error) {
		const failed = failedCall(booking, quote.usd, error);
		update('generations', id, { cost: failed.cost, error: error.message });
		throw failed.error;
	}

	const cost = answer.cost ?? quote.usd;
	settle(booking, cost);
	update('generations', id, { response: answer.content, cost });
	return { id, content: answer.content };
}

export async function generateScripts(ad, confirmed) {
	const reply = await askScriptModel(ad, buildMessages(ad), schema, confirmed);
	if (reply.quote) return reply;

	const options = readOptions(reply.content);
	const error = options.length ? '' : 'The answer could not be read as three scripts.';
	update('generations', reply.id, { options: JSON.stringify(options), error });
	if (error) throw new ModelError(`${error} Try again.`);
}
