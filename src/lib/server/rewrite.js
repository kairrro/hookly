// "Make it spoken": the script model turns the script into lines the way people talk.
import { update } from './db.js';
import { ModelError } from './model-error.js';
import { askScriptModel, quoteScriptModel, scriptModelIsFree } from './scripts.js';
import { getSettings } from './settings.js';
import { spokenLines } from '#lib/spoken.js';

const schema = {
	type: 'object',
	additionalProperties: false,
	required: ['lines'],
	properties: { lines: { type: 'array', items: { type: 'string' } } }
};

function buildMessages(ad, lines) {
	const request = [
		`Rewrite these ${lines.length} lines of a video ad the way a real person would say them while casually talking to their phone:
- short sentences and contractions
- commas and "..." where they would take a breath
- light fillers such as "okay so", "honestly" or "like", used sparingly: most lines get none
- never change, translate or drop a product or brand name
- never change, add or strengthen a claim, number, price or promise, and add no new facts or personal experiences
- keep the language, the meaning and about the length of each line
Return exactly ${lines.length} lines, one for each line, in the same order.`,
		JSON.stringify({ lines }, null, 1),
		'Reply with JSON only, shaped like {"lines":["",""]}'
	];

	return [
		{
			role: 'system',
			content: 'You turn written ad copy into natural speech for one real person talking to their phone camera. No emoji, hashtags, stage directions or hype words.'
		},
		{ role: 'user', content: request.filter(Boolean).join('\n\n') }
	];
}

// The rewritten lines, or null unless there is exactly one for each line asked.
export function readLines(content, count) {
	try {
		const { lines } = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1));
		const clean = lines.map((line) => String(line).replace(/\s+/g, ' ').trim()).filter(Boolean);
		return clean.length === count ? clean : null;
	} catch {
		return null;
	}
}

// The most writing the spoken version can cost, and the model that would do it
export async function quoteRewrite(ad) {
	if (scriptModelIsFree()) return { usd: 0, model: getSettings().ollamaModel };
	const { usd, model } = await quoteScriptModel(buildMessages(ad, spokenLines(ad.script)));
	return { usd, model };
}

export async function rewriteScript(ad, confirmed) {
	const lines = spokenLines(ad.script);
	if (!lines.length) throw new ModelError('Write a script first.');
	const reply = await askScriptModel(ad, buildMessages(ad, lines), schema, confirmed);
	if (reply.quote) return { rewriteQuote: reply.quote };

	const spoken = readLines(reply.content, lines.length);
	if (!spoken) {
		const error = `The answer could not be read as ${lines.length} spoken lines.`;
		update('generations', reply.id, { error });
		throw new ModelError(`${error} Try again.`);
	}
	update('ads', ad.id, { spoken: spoken.join('\n'), spoken_for: lines.join('\n') });
	return { spoken: spoken.join('\n') };
}

const numbers = (line) => (line.match(/\d+(?:[.,]\d+)*/g) ?? []).sort().join(' ');

// Points at lines where a number or the product name differs between the script and its spoken version.
export function spokenWarnings(script, spoken, brandName = '') {
	if (script.length !== spoken.length) return [];
	const name = brandName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const named = new RegExp(`(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}])`, 'iu');

	return script.flatMap((line, index) => {
		const warnings = [];
		if (numbers(line) !== numbers(spoken[index])) warnings.push(`Line ${index + 1}: check the numbers, they differ from the script.`);
		if (name && named.test(line) !== named.test(spoken[index])) {
			warnings.push(`Line ${index + 1}: check the product name, it differs from the script.`);
		}
		return warnings;
	});
}
