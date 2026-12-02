import { setTimeout as sleep } from 'node:timers/promises';
import { ModelError } from './model-error.js';

const base = 'https://openrouter.ai/api/v1';
const efforts = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
// Statuses OpenRouter returns before any model has run
const unbilled = [400, 401, 402, 403, 404, 413, 429, 503];
const unsent = ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH'];

const explain = {
	401: 'OpenRouter rejected the API key. Check it in Settings.',
	402: 'Not enough OpenRouter credits for this.',
	429: 'OpenRouter is rate limiting this model. Wait a moment and try again.'
};

function failure(status, data) {
	const detail = data?.error?.message;
	if (!explain[status]) return `OpenRouter error ${status}: ${detail ?? 'no details'}`;
	// A credit refusal says what is missing or which limit was hit, so those words are passed on.
	return status === 402 && detail ? `${explain[status]} OpenRouter said: ${detail}` : explain[status];
}

const cache = new Map();

// Public model and price lists. A failure is remembered briefly, so pages don't keep waiting on it.
async function lookup(path) {
	let entry = cache.get(path);
	if (!entry || Date.now() > entry.until) {
		const body = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) })
			.then((response) => (response.ok ? response.json() : null))
			.catch(() => null);
		entry = { body, until: Date.now() + (body ? 3_600_000 : 15_000) };
		cache.set(path, entry);
	}
	if (!entry.body) throw new ModelError('Could not load prices from OpenRouter. Check your internet connection.');
	return entry.body;
}

// One paid request. A failure says whether it may have been billed, and carries the HTTP status.
async function post(path, key, body, { timeout, free = [] }) {
	let response;
	try {
		response = await fetch(`${base}${path}`, {
			method: 'POST',
			headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(timeout)
		});
	} catch (error) {
		if (unsent.includes(error.cause?.code)) throw new ModelError('Could not reach OpenRouter. Check your internet connection.');
		throw new ModelError('OpenRouter did not answer in time.', { billed: true });
	}

	if (!response.ok) {
		const billed = ![...unbilled, ...free].includes(response.status);
		const error = new ModelError(failure(response.status, await response.json().catch(() => null)), { billed });
		throw Object.assign(error, { status: response.status });
	}
	return response;
}

const paid = async (path, key, body, options) => (await post(path, key, body, options)).json().catch(() => null);

// The most this chat call can cost: a generous input count plus every allowed output token.
export async function priceChat(id, messages) {
	const model = (await lookup('/models')).data.find((item) => item.id === id);
	if (!model) throw new ModelError(`OpenRouter has no model called ${id}. Check the name in Settings.`);

	const maxTokens = model.reasoning?.mandatory ? 4000 : 1500;
	const inputTokens = Math.ceil(JSON.stringify(messages).length / 3) + 600;
	const tier = (model.pricing.overrides ?? []).filter((entry) => inputTokens >= entry.min_prompt_tokens).at(-1) ?? model.pricing;
	const prompt = Number(tier.prompt);
	const completion = Number(tier.completion);
	if (!(prompt >= 0 && completion >= 0)) throw new ModelError(`${id} has no fixed price. Pick another model in Settings.`);

	const usd = inputTokens * prompt + maxTokens * completion + Number(model.pricing.request ?? 0);
	return { model, maxTokens, prompt, completion, usd: Math.ceil(usd * 10_000) / 10_000 };
}

function leastReasoning({ mandatory, supported_efforts: supported }) {
	if (!mandatory) return supported?.includes('none') ? { effort: 'none' } : { enabled: false };
	return { effort: efforts.find((effort) => supported?.includes(effort)) ?? 'low' };
}

const perMillion = (price) => Number((price * 1_000_000).toFixed(6));

export async function chat({ key, quote, messages, schema }) {
	const { model } = quote;
	const supports = (parameter) => model.supported_parameters?.includes(parameter);
	const body = {
		model: model.id,
		messages,
		max_tokens: quote.maxTokens,
		// Only providers at or under the quoted price may serve it, so the estimate holds.
		provider: { max_price: { prompt: perMillion(quote.prompt), completion: perMillion(quote.completion) } }
	};
	if (supports('structured_outputs')) {
		body.response_format = { type: 'json_schema', json_schema: { name: 'ad_scripts', strict: true, schema } };
	}
	if (supports('reasoning') && model.reasoning) body.reasoning = leastReasoning(model.reasoning);

	const data = await paid('/chat/completions', key, body, { timeout: 90_000 });

	const choice = data?.choices?.[0];
	if (!choice || data.error || choice.finish_reason === 'error') {
		const message = `OpenRouter: ${data?.error?.message ?? choice?.error?.message ?? 'no answer came back'}`;
		throw new ModelError(message, { billed: true, cost: data?.usage?.cost });
	}

	return { content: choice.message?.content ?? '', cost: data.usage?.cost };
}

// Speech models with their prices and voices
export const speechModels = async () => (await lookup('/models?output_modalities=speech')).data;

// What a speech model accepts, such as audio formats and speed
export async function speechOptions(id) {
	const info = await lookup(`/audio/speech/models/${id}`);
	return info.output_modalities?.find((output) => output.type === 'speech')?.supported_parameters ?? {};
}

// One take of speech: the audio, its type, and the id for looking up what it cost.
export async function speak(key, body) {
	const response = await post('/audio/speech', key, body, { timeout: 120_000, free: [502] });
	const type = response.headers.get('content-type') ?? '';
	const bytes = Buffer.from(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
	if (!bytes.length || type.includes('json')) throw new ModelError('OpenRouter returned no audio.', { billed: true });
	return { bytes, type, id: response.headers.get('x-generation-id') };
}

// What a finished generation really cost. It takes a few seconds to appear; null if it doesn't.
export async function generationCost(key, id) {
	for (const wait of [1500, 4000, 10_000]) {
		await sleep(wait);
		const response = await fetch(`${base}/generation?id=${encodeURIComponent(id)}`, {
			headers: { authorization: `Bearer ${key}` },
			signal: AbortSignal.timeout(15_000)
		}).catch(() => null);
		const cost = response?.ok ? (await response.json().catch(() => null))?.data?.total_cost : undefined;
		if (typeof cost === 'number') return cost;
	}
	return null;
}

export const videoModels = async () => (await lookup('/videos/models')).data;

// What one generated image costs and what each attached picture adds, taking the dearest provider.
// For a model billed by tokens, its allowance of tokens is priced.
export async function imagePrice({ id, variant, tokens }) {
	const { endpoints } = await lookup(`/images/models/${id}/endpoints`);
	const prices = endpoints.flatMap((endpoint) => endpoint.pricing ?? []).filter((price) => price.unit === (tokens ? 'token' : 'image'));
	const dearest = (list) => (list.length ? Math.max(...list.map((price) => price.cost_usd)) : 0);

	const image = dearest(prices.filter((price) => price.billable === 'output_image' && (tokens || price.variant === variant)));
	if (!image) return null;
	const picture = dearest(prices.filter((price) => price.billable === 'input_image'));
	return tokens ? { image: image * tokens.image, picture: picture * tokens.picture } : { image, picture };
}

// For image and video generation a 502 means the model failed, which OpenRouter does not bill.
export async function generateImage(key, body) {
	const data = await paid('/images', key, body, { timeout: 290_000, free: [502] });
	const image = data?.data?.[0]?.b64_json;
	if (!image) throw new ModelError('OpenRouter returned no image.', { billed: true, cost: data?.usage?.cost });
	return { bytes: Buffer.from(image, 'base64'), cost: data.usage?.cost };
}

// Starts a video job and returns its id.
export async function submitVideo(key, body) {
	const data = await paid('/videos', key, body, { timeout: 120_000, free: [502] });
	if (!data?.id) throw new ModelError('OpenRouter returned no job id.', { billed: true });
	return data.id;
}

// Reading a job is free. Errors carry the HTTP status.
async function jobRequest(key, path, timeout) {
	const response = await fetch(`${base}/videos/${path}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeout) });
	if (response.ok) return response;
	const error = new ModelError(failure(response.status, await response.json().catch(() => null)));
	throw Object.assign(error, { status: response.status });
}

export async function videoJob(key, id) {
	const data = await (await jobRequest(key, encodeURIComponent(id), 30_000)).json();
	if (!data?.status) throw new ModelError('OpenRouter sent no job status.');
	return data;
}

export async function videoContent(key, id) {
	const response = await jobRequest(key, `${encodeURIComponent(id)}/content?index=0`, 300_000);
	return Buffer.from(await response.arrayBuffer());
}
