// One audio job at a time: voice takes, and the caption timing in a worker thread. `/speech` shows its progress.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { dataDir } from '../db.js';
import { ModelError } from '../model-error.js';
import { captionModel } from './models.js';

const cacheDir = path.join(dataDir, 'models');

// Kept on globalThis so a dev reload does not start a second worker and load the model again.
const state = (globalThis.hooklyAudio ??= { worker: null, jobs: new Map(), nextId: 0, busy: false, status: null });

export const speechStatus = () => state.status;

export const speechBusy = () => state.busy;

function stop(worker, reason) {
	if (state.worker !== worker) return;
	state.worker = null;
	for (const job of state.jobs.values()) job.reject(new ModelError(`The speech engine stopped: ${reason}`));
	state.jobs.clear();
}

function start() {
	if (state.worker) return state.worker;
	const worker = new Worker(path.resolve('src/lib/server/speech/worker.js'), { workerData: { cacheDir } });

	worker.on('message', ({ id, progress, result, error }) => {
		const job = state.jobs.get(id);
		if (!job) return;
		if (progress) return job.onprogress(progress);
		state.jobs.delete(id);
		if (error) job.reject(new ModelError(`The caption model failed: ${error}`));
		else job.resolve(result);
	});
	worker.on('error', (error) => stop(worker, error.message));
	worker.on('exit', (code) => stop(worker, `exit code ${code}`));

	return (state.worker = worker);
}

function run(samples, onprogress) {
	return new Promise((resolve, reject) => {
		const id = ++state.nextId;
		const worker = start();
		state.jobs.set(id, { resolve, reject, onprogress });
		worker.postMessage({ id, samples });
	});
}

// `show` and the model download feed the progress bar.
export async function exclusive(key, work) {
	if (state.busy) throw new ModelError('Audio is already being made. Wait for it to finish.');
	state.busy = true;

	let step;
	const show = (label, fraction = null) => (state.status = step = { key, label, fraction });
	const onprogress = ({ ready, loaded, total }) => {
		if (ready) state.status = step;
		// Only the large weight files are worth a progress bar.
		else if (total > 20e6) {
			const cached = fs.existsSync(path.join(cacheDir, captionModel.id, captionModel.weights));
			const label = cached ? 'Loading the caption model' : 'Downloading the caption model, first time only';
			state.status = { key, label, fraction: loaded / total };
		}
	};

	try {
		show('Starting');
		return await work({ show, transcribe: (samples) => run(samples, onprogress) });
	} finally {
		state.busy = false;
		state.status = null;
	}
}
