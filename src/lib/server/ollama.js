import { ModelError } from './model-error.js';

const url = 'http://127.0.0.1:11434/api/chat';

export async function chat({ model, messages, schema }) {
	let response;
	try {
		response = await fetch(url, {
			method: 'POST',
			body: JSON.stringify({ model, messages, format: schema, stream: false, options: { num_ctx: 8192 } }),
			signal: AbortSignal.timeout(280_000)
		});
	} catch (error) {
		if (error.name === 'TimeoutError') throw new ModelError('Ollama took too long to answer. Try a smaller model.');
		throw new ModelError('Ollama is not running. Install or start it, or choose OpenRouter in Settings.');
	}

	const data = await response.json().catch(() => null);
	if (response.status === 404) throw new ModelError(`Ollama does not have ${model}. Run: ollama pull ${model}`);
	if (!response.ok) throw new ModelError(`Ollama error: ${data?.error ?? response.status}`);

	return { content: data?.message?.content ?? '' };
}
