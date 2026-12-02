import { db, insert, update } from './db.js';
import { fingerprint } from './hash.js';
import { ModelError } from './model-error.js';
import { getSettings } from './settings.js';
import { voiceState, writtenLines } from './takes.js';
import { motions, referenceModels, shotTypes, sizeRank, wordsPerSecond } from '#lib/config.js';
import { spokenLines } from '#lib/spoken.js';

export const fps = 30;
// The pause between two lines, and how long the last frame holds after the voice ends
export const pauseSeconds = 0.15;
export const tailSeconds = 0.4;
// An AI clip this much shorter than its shot still serves: its last frame holds.
const spare = 1;

export const shotsOf = (adId) => db.prepare('SELECT * FROM shots WHERE ad_id = ? ORDER BY position').all(adId);

const photosOf = (brandId) => db.prepare('SELECT id, file FROM photos WHERE brand_id = ? ORDER BY id').all(brandId);

const facesOf = (personId) => db.prepare('SELECT id, file FROM faces WHERE person_id = ? ORDER BY id').all(personId);

// The images and videos the user added to an ad, for its AI clips
export const extrasOf = (adId) => db.prepare('SELECT id, kind, file, name, seconds FROM ad_files WHERE ad_id = ? ORDER BY id').all(adId);

// What an ad's shots are made from
export const materials = (ad) => ({
	photos: photosOf(ad.brand_id),
	person: db.prepare('SELECT * FROM people WHERE id = ?').get(ad.person_id),
	faces: facesOf(ad.person_id),
	extras: extrasOf(ad.id),
	brand: db.prepare('SELECT name FROM brands WHERE id = ?').get(ad.brand_id),
	// The video model of every AI clip
	model: getSettings().clipModel,
	// The take picked for each line, which a clip that hears the voice has to match
	voice: voiceState(ad)
});

// How long a line will probably be spoken, before there is a voiceover
export const guessSeconds = (text, speed = 1) => text.split(/\s+/).length / (wordsPerSecond * speed) + pauseSeconds;

// One shot per spoken line. A shot keeps its settings and clip when the script around it changes.
export function syncShots(ad) {
	const lines = spokenLines(ad.script);
	const old = shotsOf(ad.id);
	if (lines.length === old.length && old.every((shot, i) => shot.text === lines[i] && shot.position === i)) return;

	const free = new Set(old);
	const claim = (wanted) => {
		const shot = [...free].find(wanted);
		free.delete(shot);
		return shot;
	};
	// Unchanged lines keep their shot wherever they moved; an edited line keeps the shot in its place.
	const kept = lines.map((text) => claim((shot) => shot.text === text));
	lines.forEach((_, position) => (kept[position] ??= claim((shot) => shot.position === position)));

	db.transaction(() => {
		lines.forEach((text, position) => {
			const shot = kept[position];
			if (shot && shot.text !== text) forgetFailures(shot.id);
			if (shot) update('shots', shot.id, { position, text });
			else insert('shots', { ad_id: ad.id, position, text });
		});
		for (const shot of free) db.prepare('DELETE FROM shots WHERE id = ?').run(shot.id);
	})();
}

// An earlier error says nothing about a shot once its words or choices change.
const forgetFailures = (shotId) => db.prepare("DELETE FROM jobs WHERE shot_id = ? AND status = 'failed'").run(shotId);

// The newest paid clip showing this, long enough for the shot and at least as sharp as the size picked. A clip made
// for a voice take has no length of its own.
const clipFor = (wanted, status, seconds = 0) => {
	const least = sizeRank[getSettings().clipResolution];
	return db
		.prepare('SELECT * FROM clips WHERE fingerprint = ? AND status = ? AND (seconds = 0 OR seconds >= ?) ORDER BY id DESC')
		.all(wanted, status, seconds - spare)
		.find((clip) => sizeRank[clip.size || '720p'] >= least);
};

// How long a shot will probably last, from its picked take or its words
function expected(shot, { voice, person }) {
	const line = voice?.lines[shot.position];
	const last = shot.position === (voice?.lines.length ?? 0) - 1;
	return line?.picked ? line.picked.duration + (last ? tailSeconds : pauseSeconds) : guessSeconds(line?.text ?? shot.text, person?.speed);
}

// A shot with the user's choices, else defaults. Product shots take turns with the brand's photos and motions,
// starting from the ad's main photo; an AI video shows the main photo too.
export function resolveShot(shot, ad, context) {
	const { photos, faces, extras, voice, model } = context;
	const main = Math.max(0, photos.findIndex((photo) => photo.id === ad.photo_id));
	const product = shot.type === 'product';
	const photo = (product && photos.find((item) => item.id === shot.photo_id)) || photos[(main + (product ? shot.position : 0)) % photos.length];
	const motion = motions.some((item) => item.value === shot.motion) ? shot.motion : motions[shot.position % motions.length].value;
	if (product) return { ...shot, photo, motion };

	const face = faces.find((item) => item.id === shot.face_id) ?? faces[0];
	// How long an AI clip for it should be, before the voiceover says exactly
	const needs = expected(shot, context);
	const reference = model in referenceModels;
	const hears = Boolean(referenceModels[model]?.voice);
	// Everything seen in a clip: if any of it changes, a new clip has to be paid for. Only a model that takes
	// references sees the product and the added files.
	const seen = [model, face?.file, shot.prompt, ...(reference ? [photo?.file, extras.map((extra) => extra.file)] : [])];
	const picked = voice?.lines[shot.position]?.picked;
	// A clip that hears the voice is made for the picked take; its id comes after the shot is confirmed, so the
	// line stands for it until then.
	const wanted = fingerprint(['clip', ...seen, hears ? (picked?.id ?? shot.text) : shot.text]);
	const signature = fingerprint(['clip', ...seen, shot.text]);
	// take: a finished clip that shows this. waiting: one that is paid for and not collected yet.
	const length = hears ? 0 : needs;
	return {
		...shot,
		photo,
		motion,
		face,
		faces,
		extras,
		model,
		hears,
		brand: context.brand?.name ?? '',
		person: context.person,
		needs,
		wanted,
		signature,
		take: clipFor(wanted, 'done', length),
		waiting: clipFor(wanted, 'waiting', length)
	};
}

// Frames per shot, so each shot lasts exactly as long as its line (and the pause after it).
export function timeline(voiceover) {
	const starts = voiceover.lines.map((line, index) => (index ? Math.round(line.start * fps) : 0));
	const end = Math.round((voiceover.duration + tailSeconds) * fps);
	return starts.map((start, index) => Math.max(1, (starts[index + 1] ?? end) - start));
}

// Changes whenever the clip would look different. The 'fitted-2' stands for how an AI clip is fitted: lips that come
// late are moved earlier (lipsync.js), so a clip fitted before that is fitted again, which costs nothing.
export const shotFingerprint = (resolved, frames) =>
	resolved.type === 'product'
		? fingerprint(['product', resolved.photo?.file, resolved.motion, frames])
		: fingerprint([resolved.type, resolved.take?.id, frames, 'fitted-2']);

// True when a paid clip lasts long enough for a shot of this many frames
export const serves = (clip, frames) => Boolean(clip) && (!clip.seconds || clip.seconds + spare >= frames / fps);

export const isCurrent = (resolved, frames) =>
	Boolean(resolved.clip) &&
	(resolved.type === 'product' || serves(resolved.take, frames)) &&
	resolved.fingerprint === shotFingerprint(resolved, frames);

export function setShotChoice(ad, shotId, field, value) {
	const shot = db.prepare('SELECT * FROM shots WHERE id = ? AND ad_id = ?').get(shotId, ad.id);
	if (!shot) return;
	const { photos, faces } = materials(ad);
	const among = (list) => list.some((item) => item.value === value);
	const owns = (list) => list.some((item) => item.id === Number(value));
	const choose = (values) => {
		forgetFailures(shot.id);
		update('shots', shot.id, values);
	};

	if (field === 'motion' && among(motions)) choose({ motion: value });
	if (field === 'photo' && owns(photos)) choose({ photo_id: Number(value) });
	if (field === 'face' && owns(faces)) choose({ face_id: Number(value) });
	// The face is fixed from here on, so adding or removing other images changes nothing.
	if (field === 'type' && among(shotTypes)) choose({ type: value, face_id: shot.face_id ?? faces[0]?.id ?? null });
}

// What happens in an AI video shot
export function setShotPrompt(adId, shotId, text) {
	const shot = db.prepare('SELECT id, prompt FROM shots WHERE id = ? AND ad_id = ?').get(shotId, adId);
	const prompt = text.replace(/\r\n/g, '\n').trim().slice(0, 8000);
	if (!shot || shot.prompt === prompt) return;
	forgetFailures(shot.id);
	update('shots', shot.id, { prompt });
}

// Takes a shot out of the video: its line leaves the script, and the spoken version when the two match line
// for line. Takes and clips already paid for are kept, so putting the line back costs nothing.
export function removeShot(ad, shotId) {
	const shot = db.prepare('SELECT * FROM shots WHERE id = ? AND ad_id = ?').get(shotId, ad.id);
	const lines = spokenLines(ad.script);
	if (!shot || lines[shot.position] !== shot.text) throw new ModelError('That shot is no longer in the script.');

	const without = (list, index) => list.filter((_, i) => i !== index);
	const values = { script: without(lines, shot.position).join('\n') };
	const spoken = writtenLines(ad.spoken);
	if (spoken.length === lines.length && ad.spoken_for === lines.join('\n')) {
		values.spoken = without(spoken, shot.position).join('\n');
		values.spoken_for = spokenLines(values.script).join('\n');
	}

	// The other shots keep the photo and motion they show now, which otherwise follow their position.
	const context = materials(ad);
	db.transaction(() => {
		for (const other of shotsOf(ad.id)) {
			const { photo, motion } = resolveShot(other, ad, context);
			if (other.id !== shot.id && other.type === 'product') update('shots', other.id, { photo_id: photo?.id ?? null, motion });
		}
		db.prepare('DELETE FROM shots WHERE id = ?').run(shot.id);
		update('ads', ad.id, values);
	})();
	const saved = { ...ad, ...values };
	syncShots(saved);
	return { script: saved.script, spoken: saved.spoken };
}
