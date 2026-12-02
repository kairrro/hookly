// Whisper runs in this worker thread, so the app stays responsive while it times captions.
import { parentPort, workerData } from 'node:worker_threads';
import { env, pipeline } from '@huggingface/transformers';
import { captionModel } from './models.js';

env.cacheDir = workerData.cacheDir;

let loading;

async function load(report) {
	const { id, dtype } = captionModel;
	loading ??= pipeline('automatic-speech-recognition', id, {
		dtype,
		progress_callback: ({ status, loaded, total }) => {
			if (status === 'progress') report({ loaded, total });
		}
	}).catch((error) => {
		loading = undefined;
		throw error;
	});
	const whisper = await loading;
	report({ ready: true });
	return whisper;
}

// Word timings of 16 kHz mono samples
async function transcribe(samples, report) {
	const whisper = await load(report);
	const { chunks } = await whisper(samples, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 });
	return chunks.map(({ text, timestamp }) => ({ text, start: timestamp[0], end: timestamp[1] }));
}

parentPort.on('message', async ({ id, samples }) => {
	const report = (progress) => parentPort.postMessage({ id, progress });
	try {
		parentPort.postMessage({ id, result: await transcribe(samples, report) });
	} catch (error) {
		parentPort.postMessage({ id, error: error.message });
	}
});
