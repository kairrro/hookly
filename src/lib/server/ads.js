import { db, insert, update } from './db.js';
import { readFields } from './fields.js';
import { fontNames } from './fonts.js';
import { productId } from './product.js';
import { getSettings, musicTracks, saveSettings } from './settings.js';
import { setShotPrompt, syncShots } from './shots.js';
import { kinds, lengths, styleFields } from '#lib/config.js';
import { spokenLines } from '#lib/spoken.js';

const latest = () => db.prepare('SELECT * FROM ads ORDER BY id DESC LIMIT 1').get();

export const findAd = (id) => db.prepare('SELECT * FROM ads WHERE id = ?').get(id);

const readyPerson = (id) =>
	db
		.prepare('SELECT person_id AS id FROM faces WHERE person_id = COALESCE(?, person_id) GROUP BY person_id HAVING COUNT(*) >= ? LIMIT 1')
		.get(id, kinds.people.images.min)?.id ?? null;

// The ad asked for, else the newest one, else a blank one.
export function currentDraft(id) {
	const saved = (id && findAd(id)) || latest();
	const brandId = saved?.brand_id ?? productId();

	const blank = { length: 15, script: '', music: '', captions_on: 1, spoken_on: 1, spoken: '' };
	const draft = { ...blank, ...saved, brand_id: brandId };
	// Empty picks get a default, e.g. when a photo is added after the script was started.
	draft.photo_id ??= db.prepare('SELECT id FROM photos WHERE brand_id = ? ORDER BY id LIMIT 1').get(brandId)?.id ?? null;
	draft.person_id = (draft.person_id && readyPerson(draft.person_id)) || readyPerson(null);
	return draft;
}

// The user's edits to captions, by key. A caption typed back to its own words has none.
function captionEdits(saved, data) {
	let edits;
	try {
		edits = JSON.parse(saved ?? '{}') ?? {};
	} catch {
		edits = {};
	}
	for (const [name, value] of data) {
		if (!name.startsWith('caption:')) continue;
		const key = name.slice('caption:'.length);
		const text = String(value).replace(/\s+/g, ' ').trim().slice(0, 200);
		if (text === key.slice(0, key.lastIndexOf('#'))) delete edits[key];
		else edits[key] = text;
	}
	return JSON.stringify(edits);
}

// The style of the captions is the same for every ad.
function saveStyles(data) {
	const { values } = readFields(data, styleFields('caption', fontNames()));
	if (values) saveSettings(values);
}

export function saveDraft(data) {
	const id = (name) => Number(data.get(name)) || null;
	const text = (name, max) => String(data.get(name) ?? '').replace(/\r\n/g, '\n').slice(0, max);

	const brandId = productId();
	const photo = db.prepare('SELECT id FROM photos WHERE id = ? AND brand_id = ?').get(id('photo'), brandId);
	const length = Number(data.get('length'));

	const values = {
		brand_id: brandId,
		photo_id: photo?.id ?? null,
		person_id: id('person') && readyPerson(id('person')),
		length: lengths.includes(length) ? length : 15,
		script: text('script', 4500)
	};
	const saved = (id('ad') && findAd(id('ad'))) || latest();
	// The voice follows the person: a new person starts with their own.
	if (data.has('speechVoice')) values.speech_voice = values.person_id === saved?.person_id ? text('speechVoice', 60).trim() : '';

	// The video options only change when the form that shows them is sent.
	if (data.has('videoOptions')) {
		const track = String(data.get('music') ?? '');
		values.music = musicTracks(getSettings().musicFolder)?.includes(track) ? track : '';
		values.captions_on = data.has('captionsOn') ? 1 : 0;
		values.caption_edits = captionEdits(saved?.caption_edits, data);
		saveStyles(data);
	}
	if (data.has('voiceOptions')) {
		values.spoken_on = data.has('spokenOn') ? 1 : 0;
		// Saved only after typing in the box, so a late save can't undo a new rewrite.
		if (data.get('spokenEdited') === '1' && data.has('spoken')) {
			values.spoken = text('spoken', 6000);
			// An edited version counts as written for the script as it is now.
			values.spoken_for = spokenLines(values.script).join('\n');
		}
	}

	const adId = saved ? saved.id : insert('ads', values);
	if (saved) update('ads', saved.id, values);

	const ad = findAd(adId);
	syncShots(ad);
	// What happens in AI video shots, typed on their cards
	for (const [name, value] of data) {
		if (name.startsWith('prompt:')) setShotPrompt(ad.id, Number(name.slice('prompt:'.length)), String(value));
	}
	return ad;
}

// A fresh ad with the same brand, photo and person
export function newAd(from) {
	const { brand_id, photo_id, person_id, length, music, captions_on, spoken_on } = findAd(from) ?? latest() ?? {};
	return insert('ads', { brand_id, photo_id, person_id, length, music, captions_on, spoken_on });
}
