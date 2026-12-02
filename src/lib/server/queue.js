// The job queue: the voice, one job per shot, then the video. AI clips of an ad (jobs of kind "talking") run
// side by side.
import { setTimeout as sleep } from 'node:timers/promises';
import { findAd } from './ads.js';
import { fitClip, renderProductClip } from './clip.js';
import { db, insert, update } from './db.js';
import { fileExists } from './files.js';
import { lateStart } from './lipsync.js';
import { ModelError } from './model-error.js';
import { rewriteScript, spokenWarnings } from './rewrite.js';
import { isCurrent, materials, resolveShot, serves, shotFingerprint, shotsOf, syncShots, timeline } from './shots.js';
import { speechBusy } from './speech/engine.js';
import { needsRewrite, voiceLines, writtenLines } from './takes.js';
import { collectClip, requestClip } from './talking.js';
import { assembleVideo, latestVideo, videoFingerprint } from './video.js';
import { currentVoiceover, makeVoiceover } from './voiceover.js';

// Survives dev reloads, so only one runner ever works through the queue.
const state = (globalThis.hooklyQueue ??= { running: false, recovered: false });

// Jobs left over from before a restart can be retried, but do not start by themselves.
function recover() {
	if (state.recovered) return;
	state.recovered = true;
	db.prepare("UPDATE jobs SET status = 'failed', error = 'Interrupted when the app stopped.' WHERE status IN ('queued', 'running')").run();
	// A clip cut off while being sent may have been paid for, so its estimate stays counted.
	db.prepare("UPDATE clips SET status = 'failed', error = 'The app stopped while sending it.' WHERE status = 'sending'").run();
}

export function jobsFor(adId) {
	recover();
	return db.prepare('SELECT * FROM jobs WHERE ad_id = ? ORDER BY id').all(adId);
}

export const isBusy = (adId) => jobsFor(adId).some((job) => job.status === 'queued' || job.status === 'running');

export const alreadyRunning = () => new ModelError('This ad is already being generated.');

// Adds the jobs: the voice if needed, talking clips, other shots, then the video. Jobs carry what was confirmed.
export function enqueue(ad, { voice, talking, local, redo }) {
	if (isBusy(ad.id)) throw alreadyRunning();
	const add = (kind, values) => insert('jobs', { ad_id: ad.id, kind, redo: redo ? 1 : 0, ...values });

	db.transaction(() => {
		if (voice) add('voice', { approval: JSON.stringify(voice) });
		for (const { shot, approved } of talking) {
			add('talking', {
				shot_id: shot.id,
				approved_usd: approved?.usd ?? null,
				approved_clip: approved?.signature ?? null,
				fresh: approved?.fresh ? 1 : 0
			});
		}
		for (const shot of local) add('shot', { shot_id: shot.id });
		add('video');
	})();

	run();
}

const report = (job) => (fraction) => update('jobs', job.id, { progress: fraction });

function ready(ad) {
	syncShots(ad);
	const voiceover = currentVoiceover(ad);
	if (!voiceover) throw new Error('The script or voice changed while the video was being made. Press Make video again.');
	const context = materials(ad);
	const shots = shotsOf(ad.id).map((shot) => resolveShot(shot, ad, context));
	return { voiceover, shots, frames: timeline(voiceover) };
}

const upToDate = async (shot, frames) => isCurrent(shot, frames) && (await fileExists(shot.clip));

async function useTake(ad, job, shot, take, frames) {
	const base = `ads/${ad.id}/shots/${shot.id}-${Date.now()}`;
	// A clip whose lips come later than the voice loses its first moments, so they meet it.
	const start = await lateStart(take);
	await fitClip({ source: take.file, frames, start, clip: `${base}.mp4`, thumbnail: `${base}.jpg`, onprogress: report(job) });
	update('shots', shot.id, { clip: `${base}.mp4`, thumbnail: `${base}.jpg`, fingerprint: shotFingerprint({ ...shot, take }, frames) });
}

const needsClip = 'This shot needs a new AI clip. Press Make video to see the cost.';
// A paid clip already made that this shot can use
const usable = (shot, frames) => (serves(shot.take, frames) ? shot.take : null);

// The spoken version, if it still has to be written, within the confirmed price. Stops for a look when a
// number or the brand name came out differently.
async function writeSpoken(ad, approved) {
	if (!approved) throw new Error('The script changed. Press Make video again.');
	const result = await rewriteScript(ad, approved);
	if (result.rewriteQuote) throw new Error('The spoken version now costs more than you confirmed. Press Make video again.');

	const written = findAd(ad.id);
	const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(written.brand_id);
	const [warning] = spokenWarnings(voiceLines(written).script, writtenLines(written.spoken), brand?.name);
	if (warning) throw new Error(`${warning} Check it under Voice, then press Make video again.`);
	return written;
}

const handlers = {
	async voice(ad, job) {
		// A voice test may be using the engine.
		while (speechBusy()) await sleep(500);
		const approved = JSON.parse(job.approval ?? 'null');
		if (needsRewrite(ad)) ad = await writeSpoken(ad, approved?.rewrite);
		// A job never pays more than was confirmed.
		const result = await makeVoiceover(ad, { approval: { upTo: approved?.upTo ?? 0 } });
		if (result?.confirm) throw new Error('The voice now costs more than you confirmed. Press Make video again.');
	},

	// An AI clip: collects one already paid for, or pays for the one the user confirmed.
	async talking(ad, job) {
		const { voiceover, shots, frames } = ready(ad);
		const shot = shots.find((item) => item.id === job.shot_id);
		if (!shot) return;
		if (shot.type === 'product') return handlers.shot(ad, job);
		const count = frames[shot.position];
		if (!job.redo && (await upToDate(shot, count))) return;

		let clip = shot.waiting;
		// A clip already made of this line, pictures and take is used again, unless a new one was asked for.
		if (!clip && job.approved_usd !== null && (job.fresh || !usable(shot, count))) {
			if (job.approved_clip !== shot.signature) throw new Error('This shot changed after you confirmed. Press Make video again.');
			clip = await requestClip({ ad, shot, voiceover, frames, approved: job.approved_usd });
		}
		const take = clip ? await collectClip(clip) : usable(shot, count);
		if (!take) throw new Error(needsClip);
		await useTake(ad, job, shot, take, count);
	},

	// Everything that costs nothing: product clips, and AI clips that already exist.
	async shot(ad, job) {
		const { shots, frames } = ready(ad);
		const shot = shots.find((item) => item.id === job.shot_id);
		if (!shot) return;
		const count = frames[shot.position];
		if (!job.redo && (await upToDate(shot, count))) return;

		if (shot.type !== 'product') {
			const take = usable(shot, count);
			if (!take) throw new Error(needsClip);
			return useTake(ad, job, shot, take, count);
		}

		if (!shot.photo) throw new Error('Add a product photo first.');
		if (!(await fileExists(shot.photo.file))) throw new Error('The photo file for this shot is missing. Pick another photo.');

		const base = `ads/${ad.id}/shots/${shot.id}-${Date.now()}`;
		await renderProductClip({
			photo: shot.photo.file,
			motion: shot.motion,
			frames: count,
			clip: `${base}.mp4`,
			thumbnail: `${base}.jpg`,
			onprogress: report(job)
		});
		update('shots', shot.id, { clip: `${base}.mp4`, thumbnail: `${base}.jpg`, fingerprint: shotFingerprint(shot, count) });
	},

	async video(ad, job) {
		const { voiceover, shots, frames } = ready(ad);
		if (shots.some((shot) => !isCurrent(shot, frames[shot.position]))) {
			// After redoing one shot, the video waits until the others are up to date too.
			if (job.redo) return void db.prepare('DELETE FROM jobs WHERE id = ?').run(job.id);
			throw new Error('Not every shot is ready. Redo the failed ones, then press Make video.');
		}
		if (latestVideo(ad.id)?.fingerprint === videoFingerprint(ad, voiceover, shots)) return;
		await assembleVideo({ ad, voiceover, shots, frames, onprogress: report(job) });
	}
};

async function work(job) {
	update('jobs', job.id, { status: 'running' });
	try {
		const ad = findAd(job.ad_id);
		if (ad) await handlers[job.kind](ad, job);
		update('jobs', job.id, { status: 'done', progress: 1 });
	} catch (error) {
		update('jobs', job.id, { status: 'failed', error: error.message });
		if (job.kind === 'voice') {
			db.prepare("UPDATE jobs SET status = 'failed', error = 'Skipped because the voiceover failed.' WHERE ad_id = ? AND status = 'queued'").run(
				job.ad_id
			);
		}
	}
}

async function run() {
	if (state.running) return;
	state.running = true;
	try {
		const next = db.prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1");
		const talking = db.prepare("SELECT * FROM jobs WHERE status = 'queued' AND kind = 'talking' AND ad_id = ? ORDER BY id");
		for (let job = next.get(); job; job = next.get()) {
			// Talking clips mostly wait on the video service, so they don't wait for each other.
			await Promise.all((job.kind === 'talking' ? talking.all(job.ad_id) : [job]).map(work));
		}
	} catch (error) {
		console.error('Job queue stopped:', error);
	} finally {
		state.running = false;
	}
}
