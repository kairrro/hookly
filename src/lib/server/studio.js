// What the Create page shows about an ad's voiceover, shots, jobs and video.
import { db } from './db.js';
import { previewState } from './preview.js';
import { jobsFor } from './queue.js';
import { spokenWarnings } from './rewrite.js';
import { fps, isCurrent, materials, resolveShot, serves, shotsOf, timeline } from './shots.js';
import { speechStatus } from './speech/engine.js';
import { needsRewrite, voiceLines, voiceState, writtenLines } from './takes.js';
import { planOf, priceClip } from './talking.js';
import { voiceName } from './tts.js';
import { latestVideo, videoFingerprint } from './video.js';
import { currentVoiceover, latestVoiceover } from './voiceover.js';

// The spoken version's state, every line's takes, and the voiceover made of the picked ones.
export function voiceView(ad) {
	const state = voiceState(ad);
	const voiceover = latestVoiceover(ad.id) ?? null;
	const { script, problem } = voiceLines(ad);
	const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(ad.brand_id);

	return {
		voiceover,
		current: Boolean(voiceover && currentVoiceover(ad, state)),
		problem,
		warnings: ad.spoken_on && !problem ? spokenWarnings(script, writtenLines(ad.spoken), brand?.name) : [],
		lines: (state?.lines ?? []).map(({ position, text, takes, picked }) => ({
			position,
			text,
			picked: picked?.id ?? null,
			takes: takes.map((take) => ({
				id: take.id,
				file: take.file,
				duration: take.duration,
				cost: take.cost,
				note: take.note,
				voice: voiceName(take)
			}))
		}))
	};
}

const busy = (job) => job?.status === 'queued' || job?.status === 'running';

function label(job, jobs, shots, ad) {
	if (job.kind === 'voice') return speechStatus()?.label ?? (needsRewrite(ad) ? 'Writing the spoken version' : 'Making the voiceover');
	if (job.kind === 'video') return 'Putting the video together';
	if (job.kind === 'talking') {
		const left = jobs.filter((item) => item.kind === 'talking' && busy(item)).length;
		return `Waiting for ${left} AI ${left === 1 ? 'clip' : 'clips'}. This can take a few minutes.`;
	}
	const position = shots.findIndex((shot) => shot.id === job.shot_id);
	return `Rendering shot ${position + 1} of ${shots.length}`;
}

// What is happening now, and how far through all the jobs queued with it
function describe(job, jobs, shots, ad) {
	const batch = jobs.filter((item) => item.created_at === job.created_at);
	const done = batch.filter((item) => !busy(item)).length;
	const part = job.kind === 'voice' ? (speechStatus()?.fraction ?? 0) : job.progress;
	return {
		label: label(job, jobs, shots, ad),
		step: Math.min(done + 1, batch.length),
		steps: batch.length,
		fraction: Math.min(1, (done + part) / batch.length)
	};
}

function cardStatus(shot, current, job) {
	if (job?.status === 'running' && job.kind === 'talking') return 'generating';
	// A failed redo shows even when an older clip is still usable.
	if (busy(job) || job?.status === 'failed') return job.status;
	if (current) return 'ready';
	return shot.clip ? 'changed' : 'new';
}

// What an AI video shot that is not ready still needs: a payment, or only free work.
function payment(shot, frames, option) {
	if (shot.waiting) return { state: 'waiting' };
	if (shot.take && (!frames || serves(shot.take, frames))) return { state: 'paid' };
	const seconds = frames ? frames / fps : shot.needs;
	return { state: 'due', price: option ? priceClip(option, seconds, planOf(option, shot)) : null };
}

// `option` is the priced video model AI clips are made with, once the page has looked it up.
export function studioState(ad, option = null) {
	const context = materials(ad);
	const voiceover = currentVoiceover(ad);
	const frames = voiceover ? timeline(voiceover) : null;
	const jobs = jobsFor(ad.id);
	const shots = shotsOf(ad.id).map((shot) => resolveShot(shot, ad, context));
	const current = shots.map((shot) => Boolean(frames) && isCurrent(shot, frames[shot.position]));

	const cards = shots.map((shot, index) => {
		const job = jobs.findLast((item) => item.shot_id === shot.id);
		const status = cardStatus(shot, current[index], job);
		const paid = shot.type !== 'product';
		const count = frames?.[shot.position];
		const seconds = count ? count / fps : null;
		const source = shot.type === 'talking' ? shot.face?.file : shot.photo?.file;

		return {
			id: shot.id,
			text: shot.text,
			// The words as spoken, which the captions will show
			said: context.voice?.lines[shot.position]?.text ?? shot.text,
			type: shot.type,
			status,
			progress: job?.progress ?? 0,
			error: status === 'failed' ? job.error : '',
			seconds,
			// A finished shot shows a frame of its clip, anything else the picture it will use.
			image: current[index] ? shot.thumbnail : (source ?? null),
			photoId: shot.photo?.id ?? null,
			motion: shot.motion,
			faceId: shot.face?.id ?? null,
			prompt: shot.prompt,
			payment: paid && !current[index] ? payment(shot, count, option) : null
		};
	});

	// Where each file the user added goes in the prompt: as Image 4, say, or not at all with this model
	const sample = shots.find((shot) => shot.type !== 'product');
	const plan = option && sample ? planOf(option, sample) : null;
	const files = context.extras.map((extra) => {
		const number = plan ? (extra.kind === 'video' ? plan.videos : plan.images).indexOf(extra.file) : -1;
		return { ...extra, label: number >= 0 ? `${extra.kind === 'video' ? 'Video' : 'Image'} ${number + 1}` : null };
	});

	const video = latestVideo(ad.id);
	const upToDate = Boolean(video && shots.length && current.every(Boolean) && video.fingerprint === videoFingerprint(ad, voiceover, shots));
	const running = jobs.find((job) => job.status === 'running') ?? jobs.find(busy);
	const last = jobs.findLast((job) => job.kind === 'voice' || job.kind === 'video');
	// When the voice failed, its reason says more than the jobs skipped after it.
	const cause = jobs.findLast((job) => job.kind === 'voice' && job.status === 'failed' && job.created_at === last?.created_at) ?? last;

	return {
		shots: cards,
		faces: context.faces,
		files,
		activity: running ? describe(running, jobs, shots, ad) : null,
		error: !running && !upToDate && last?.status === 'failed' ? cause.error : '',
		video: video ? { id: video.id, file: video.file, thumbnail: video.thumbnail, duration: video.duration, upToDate } : null,
		preview: previewState(ad, shots)
	};
}

export const finishedAds = () =>
	db
		.prepare(
			`SELECT a.id, trim(substr(a.script, 1, instr(a.script || char(10), char(10)) - 1)) AS hook,
				v.id AS videoId, v.file, v.thumbnail, v.duration, v.created_at AS createdAt
			FROM ads a JOIN videos v ON v.id = (SELECT MAX(id) FROM videos WHERE ad_id = a.id)
			ORDER BY v.id DESC`
		)
		.all();
