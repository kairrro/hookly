// AI clips, paid and made through OpenRouter's video API. A clip shows the person, and with the models that take
// references also the product and the files the user added, doing what the prompt in Settings describes.
import { setTimeout as sleep } from 'node:timers/promises';
import { cropFace, cutAudio, referenceImage } from './clip.js';
import { db, insert, update } from './db.js';
import { dataUrl, fileExists, saveFile } from './files.js';
import { ModelError } from './model-error.js';
import * as openrouter from './openrouter.js';
import { getSettings } from './settings.js';
import { share } from './share.js';
import { fps } from './shots.js';
import { failedCall, fits, overLimit, release, reserve, settle } from './spend.js';
import { clipMarkups, clipNotes, defaultAction, referenceModels, sizeRank, skippedClipModels } from '#lib/config.js';
import { money } from '#lib/money.js';
import { fillPrompt, isWholePrompt } from '#lib/prompt.js';

const pollEvery = 5000;
const patience = 20 * 60_000;
const finished = ['completed', 'failed', 'cancelled', 'expired', 'lost'];
// A model that takes references takes at most this many pictures and videos.
const mostImages = 9;
const mostVideos = 3;
// Seedance is billed per video token, about width x height x 24 frames / 1024 a second. The margin covers rounding.
const tokenMargin = 1.1;
// Takes down each clip's web links once the clip is finished. Kept across dev reloads.
const links = (globalThis.hooklyLinks ??= new Map());

const findClip = (id) => db.prepare('SELECT * FROM clips WHERE id = ?').get(id);

function apiKey() {
	const { openrouterKey } = getSettings();
	if (!openrouterKey) throw new ModelError('Add your OpenRouter API key in Settings to make AI clips.');
	return openrouterKey;
}

// What one second of a clip costs in dollars, from the price list, and what each picture sent adds. A model has
// a flat price, one per resolution, one with or without sound, cents, or video tokens.
function rateOf(info, resolution, sound) {
	const skus = info.pricing_skus ?? {};
	const size = resolution.toLowerCase();
	const price = (...keys) => keys.map((key) => Number(skus[key])).find((value) => value > 0) ?? null;
	const cents = (...keys) => (price(...keys) ?? 0) / 100 || null;
	const kinds = sound ? ['with', 'without'] : ['without', 'with'];
	const tokens = price(`video_tokens_${size}`, 'video_tokens');
	const side = /^\d+p$/.test(resolution) ? parseInt(resolution, 10) : 0;

	const usd =
		price(`duration_seconds_${size}`, ...kinds.flatMap((kind) => [`duration_seconds_${kind}_audio_${size}`, `duration_seconds_${kind}_audio`]), 'duration_seconds') ??
		cents(`cents_per_video_output_second_${size}`, `cents_per_second_output_${size}`, 'cents_per_second_output') ??
		(tokens && side ? ((tokens * side * Math.round((side * 16) / 9) * 24) / 1024) * tokenMargin : null);
	return usd ? { usd, fee: price('reference_images') ?? cents('cents_per_image_input') ?? 0 } : null;
}

// A model that starts from a picture, takes a vertical video, and is not an editor
const isClipModel = (info) =>
	!skippedClipModels.includes(info.id) &&
	Boolean(info.input_modalities?.some((input) => input.type === 'image')) &&
	(!info.supported_aspect_ratios?.length || info.supported_aspect_ratios.includes('9:16')) &&
	(info.id in referenceModels || Boolean(info.supported_frame_images?.includes('first_frame')));

// The video models AI clips can be made with, each with its largest price per second. A model without a price
// can't be quoted, so it isn't offered. Those that hear the voiceover come first.
export async function listModels() {
	const live = await openrouter.videoModels().catch(() => []);
	const wanted = sizeRank[getSettings().clipResolution];
	return live
		.filter(isClipModel)
		.flatMap((info) => {
			const kind = referenceModels[info.id];
			// The size picked, or the nearest one the model makes
			const offered = (info.supported_resolutions ?? []).filter((size) => size in sizeRank).sort((a, b) => sizeRank[a] - sizeRank[b]);
			const resolution = offered.find((size) => sizeRank[size] >= wanted) ?? offered.at(-1);
			// A model that makes its own sound is asked not to, unless it is speaking the voiceover.
			const rate = resolution && rateOf(info, resolution, Boolean(kind?.voice));
			if (!rate) return [];
			return [
				{
					value: info.id,
					label: info.name,
					info,
					resolution,
					hears: Boolean(kind?.voice),
					note: clipNotes[info.id],
					perSecond: rate.usd * (clipMarkups[info.id] ?? 1),
					perImage: rate.fee
				}
			];
		})
		.sort((a, b) => Number(b.hears) - Number(a.hears) || a.label.localeCompare(b.label));
}

export async function clipOption(id) {
	const option = (await listModels()).find((item) => item.value === id);
	if (!option) throw new ModelError(`OpenRouter has no price for ${id} right now. Pick another video model.`);
	return option;
}

// What a clip of this many seconds costs at most, with what `plan` sends. Billed in whole seconds, some models
// only in set lengths. A reference video can be billed by its length too, so its seconds are added at the same rate.
export function priceClip(option, seconds, plan) {
	const whole = Math.ceil(seconds - 0.001);
	const lengths = (option.info?.supported_durations ?? []).filter((length) => length > 0);
	const billed = lengths.length ? lengths.filter((length) => length >= whole).sort((a, b) => a - b)[0] : whole;
	if (!option.perSecond || !billed) return null;
	const usd = option.perSecond * (billed + plan.inputSeconds) + (option.perImage ?? 0) * plan.images.length;
	return { seconds: billed, usd: Math.ceil(usd * 100 - 1e-6) / 100 };
}

// Why a clip has no price
export const unpriced = (option) => `${option.label} can't make a clip this long. Pick another video model or split the line.`;

// What a clip is sent. A model that takes references gets the person's faces, then the product, then the user's
// pictures, numbered in that order, and the user's videos. Any other model starts the clip from the first face.
export function planOf(option, shot) {
	const kind = referenceModels[option.value];
	if (!kind) return { kind, images: shot.face ? [shot.face.file] : [], videos: [], inputSeconds: 0, faces: 1, product: false, voice: false };

	const faces = [shot.face, ...shot.faces.filter((face) => face.id !== shot.face?.id)]
		.filter(Boolean)
		.map((face) => face.file)
		.slice(0, kind.single ? 1 : 3);
	const product = !kind.single && shot.photo ? [shot.photo.file] : [];
	const added = (type) => shot.extras.filter((extra) => extra.kind === type);
	const videos = kind.videos ? added('video').slice(0, kind.single ? 1 : mostVideos) : [];
	return {
		kind,
		images: [...faces, ...product, ...(kind.single ? [] : added('image').map((extra) => extra.file))].slice(0, mostImages),
		videos: videos.map((extra) => extra.file),
		inputSeconds: videos.reduce((total, extra) => total + extra.seconds, 0),
		faces: faces.length,
		product: product.length > 0,
		voice: Boolean(kind.voice)
	};
}

// True when a clip needs a file on a temporary web link: the voice, or a video of the user's
export const needsLink = (option, shot) => {
	const plan = planOf(option, shot);
	return plan.voice || plan.videos.length > 0;
};

// What the shared prompt says for one shot, or the shot's own text when that is a whole prompt
function promptFor(shot, plan, line, seconds) {
	const name = (number, word = 'Image') => (plan.kind?.bracket ? `[${word} ${number}]` : `${word} ${number}`);
	const names = Array.from({ length: plan.faces }, (_, i) => name(i + 1));
	const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
	const who = plan.kind ? `the person in ${list}` : 'the person in the first frame';
	const looks = shot.person?.description?.trim();
	const own = shot.prompt.trim();
	const whole = isWholePrompt(own);

	return fillPrompt(whole ? own : getSettings().clipPrompt, {
		person: looks ? `${who} (${looks})` : who,
		product: plan.product ? `the product in ${name(plan.faces + 1)}` : shot.brand ? `the ${shot.brand} product` : 'the product',
		action: (!whole && own) || defaultAction,
		line,
		seconds,
		voice: plan.voice ? `${name(1, 'Audio')} is their own voice saying the line: use it as the speech, with their lips in sync with it` : ''
	});
}

const imageReference = async (file) => ({ type: 'image_url', image_url: { url: await dataUrl(file, 'image/jpeg') } });

// Pays for one AI clip. What is sent is saved first.
export async function requestClip({ ad, shot, voiceover, frames, approved }) {
	const key = apiKey();
	const option = await clipOption(shot.model);
	const plan = planOf(option, shot);
	if (!plan.images.length) throw new ModelError('This person has no face images. Add some on the People page.');

	const seconds = frames[shot.position] / fps;
	const price = priceClip(option, seconds, plan);
	if (!price) throw new ModelError(unpriced(option));
	if (price.usd > approved) throw new ModelError(`This clip now costs up to ${money(price.usd)}, more than you confirmed. Generate again.`);
	// Checked first, so nothing goes on the web for a clip that can't be paid for.
	if (!fits(price.usd)) throw overLimit('This clip', price.usd);

	for (const source of [...plan.images, ...plan.videos]) {
		if (!(await fileExists(source))) throw new ModelError('A face image, the product photo or a file you added is missing.');
	}

	const base = `ads/${ad.id}/ai/${Date.now()}-${shot.id}`;
	// The first picture is the face cropped to a vertical frame; the others keep their own shape.
	const files = plan.images.map((_, i) => `${base}-image${i + 1}.jpg`);
	for (const [i, source] of plan.images.entries()) await (i === 0 ? cropFace : referenceImage)(source, files[i]);
	const pictures = await Promise.all(files.map(imageReference));

	// OpenRouter takes pictures inline but audio and video only from a web address.
	const uploads = plan.videos.map((video) => ({ file: video, type: 'video/mp4', field: 'video_url' }));
	const { supported_aspect_ratios: ratios, generate_audio: sound } = option.info;
	const lengths = (option.info.supported_durations ?? []).filter((length) => length > 0);
	if (plan.voice) {
		const file = `${base}-voice.wav`;
		await cutAudio({
			source: voiceover.file,
			start: frames.slice(0, shot.position).reduce((total, count) => total + count, 0) / fps,
			seconds,
			// A model with set lengths gets silence up to the one that is billed.
			length: lengths.length ? price.seconds : seconds,
			output: file
		});
		uploads.push({ file, type: 'audio/wav', field: 'audio_url' });
	}

	const opened = [];
	const unlink = () => opened.forEach((entry) => entry.release());
	const web = [];
	try {
		for (const { file, type, field } of uploads) {
			const link = await share(file, type);
			opened.push(link);
			web.push({ type: field, [field]: { url: link.url } });
		}
	} catch (error) {
		unlink();
		throw error;
	}

	const body = {
		model: shot.model,
		prompt: promptFor(shot, plan, voiceover.lines[shot.position].text, price.seconds),
		resolution: option.resolution,
		...(ratios?.includes('9:16') && { aspect_ratio: '9:16' }),
		...(lengths.length && { duration: price.seconds }),
		// The clip's own sound is thrown away, unless it is the voice being spoken.
		...(sound === true && !plan.voice && { generate_audio: false }),
		...(plan.kind
			? { input_references: [...pictures, ...web] }
			: { frame_images: pictures.slice(0, 1).map((picture) => ({ ...picture, frame_type: 'first_frame' })) })
	};

	const booking = reserve(price.usd, shot.model);
	if (booking === null) {
		unlink();
		throw overLimit('This clip', price.usd);
	}
	const sent = plan.kind ? 'input_references' : 'frame_images';
	const id = insert('clips', {
		ad_id: ad.id,
		fingerprint: shot.wanted,
		model: shot.model,
		// The size picked when it was bought: it also serves any smaller size.
		size: getSettings().clipResolution,
		prompt: body.prompt,
		// The same request with file names in place of the files
		request: JSON.stringify({ ...body, [sent]: [...files, ...uploads.map((upload) => upload.file)] }),
		// A clip made for the voice has the voice's length; any other clip is cut to fit, so it remembers its own.
		seconds: plan.voice ? 0 : price.seconds,
		booking,
		cost: price.usd
	});

	try {
		update('clips', id, { remote_id: await openrouter.submitVideo(key, body), status: 'waiting' });
		links.set(id, unlink);
	} catch (error) {
		unlink();
		const failed = failedCall(booking, price.usd, error);
		// OpenRouter's refusal for credits doesn't say how much a model like HeyGen's wants, so its balance note does.
		const balance = error.status === 402 && !failed.cost ? clipNotes[shot.model] : '';
		const message = balance ? `Not enough OpenRouter credits for this model. ${balance} Nothing was charged. Add credits or pick another model.` : error.message;
		update('clips', id, { status: 'failed', cost: failed.cost, error: message });
		throw balance ? new ModelError(message) : failed.error;
	}
	return findClip(id);
}

// Closes a clip that will never arrive, and says what was counted for it.
function giveUp(clip, reason, cost) {
	if (cost) settle(clip.booking, cost);
	else release(clip.booking);
	update('clips', clip.id, { status: 'failed', cost, error: reason });
	const counted = cost ? `${money(cost)} stays in this month's spend.` : "Nothing was added to this month's spend.";
	return new ModelError(`${reason} ${counted}`);
}

// Waits for a paid clip and downloads it. It never pays, so it is safe to repeat.
export async function collectClip(clip) {
	const key = apiKey();
	const deadline = Date.now() + patience;
	let job;
	for (;;) {
		job = await openrouter.videoJob(key, clip.remote_id).catch((error) => {
			if (error.status === 401 || error.status === 403) throw error;
			// Anything else may be a passing fault, except a job that is gone.
			return error.status === 404 ? { status: 'lost' } : null;
		});
		if (finished.includes(job?.status)) break;
		if (Date.now() > deadline) throw new ModelError('The clip is still not ready. Retry later to collect it at no extra cost.');
		await sleep(pollEvery);
	}
	// The model has had everything it will ask for.
	links.get(clip.id)?.();
	links.delete(clip.id);

	if (job.status === 'lost') throw giveUp(clip, 'OpenRouter no longer has this clip.', clip.cost);
	if (job.status !== 'completed') {
		const detail = job.error?.message ?? job.error ?? 'no details';
		throw giveUp(clip, `The video model reported "${job.status}": ${String(detail).replace(/\.$/, '')}.`, job.usage?.cost ?? 0);
	}
	if (typeof job.usage?.cost === 'number') {
		settle(clip.booking, job.usage.cost);
		update('clips', clip.id, { cost: job.usage.cost });
	}

	// If the download fails the clip stays waiting, and a retry downloads it again.
	const bytes = await openrouter.videoContent(key, clip.remote_id).catch((error) => {
		if (error.status === 404 || error.status === 410) throw giveUp(clip, 'The finished clip can no longer be downloaded.', job.usage?.cost ?? clip.cost);
		throw new ModelError('The clip is ready but the download failed. Retry to collect it at no extra cost.');
	});
	const file = `ads/${clip.ad_id}/clips/${clip.id}.mp4`;
	await saveFile(file, bytes);
	update('clips', clip.id, { status: 'done', file });
	return findClip(clip.id);
}
