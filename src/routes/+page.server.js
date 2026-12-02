import { fail, redirect } from '@sveltejs/kit';
import { currentDraft, findAd, newAd, saveDraft } from '#lib/server/ads.js';
import { db } from '#lib/server/db.js';
import { addExtras, removeExtra } from '#lib/server/extras.js';
import { fontNames } from '#lib/server/fonts.js';
import { ModelError } from '#lib/server/model-error.js';
import { addPhotos, productName, removePhoto } from '#lib/server/product.js';
import { alreadyRunning, isBusy } from '#lib/server/queue.js';
import { generate } from '#lib/server/render.js';
import { rewriteScript } from '#lib/server/rewrite.js';
import { generateScripts, latestOptions, quoteScripts } from '#lib/server/scripts.js';
import { getSettings, musicTracks, saveSettings } from '#lib/server/settings.js';
import { removeShot, setShotChoice, shotsOf, syncShots } from '#lib/server/shots.js';
import { speechStatus } from '#lib/server/speech/engine.js';
import { studioState, voiceView } from '#lib/server/studio.js';
import { personFields } from '#lib/server/options.js';
import { listModels } from '#lib/server/talking.js';
import { voiceLabel, voiceName, voiceSettings } from '#lib/server/tts.js';
import { chooseTake, makeVoiceover, newTakes } from '#lib/server/voiceover.js';
import { styleFields, videoSizes } from '#lib/config.js';

// People for the picker, with the voice each one speaks in
const people = (draft) =>
	db
		.prepare(
			`SELECT *,
				(SELECT file FROM faces WHERE person_id = people.id ORDER BY id LIMIT 1) AS image,
				(SELECT COUNT(*) FROM faces WHERE person_id = people.id) AS faces
			FROM people ORDER BY name COLLATE NOCASE`
		)
		.all()
		.map((person) => {
			// The voice picked for this ad shows for its person.
			const settings = voiceSettings(person.id === draft.person_id && draft.speech_voice ? { ...person, speech_voice: draft.speech_voice } : person);
			const { id, name, speed, image, faces } = person;
			return { id, name, speed, image, faces, voice: voiceName(settings), voiceLabel: voiceLabel(settings) };
		});

// The voices one ad can speak in: the person's own first, then every voice of the speech model.
async function voiceOptions(draft) {
	const person = db.prepare('SELECT * FROM people WHERE id = ?').get(draft.person_id);
	if (!person) return [];
	const field = (await personFields(person)).find((item) => item.name === 'speech_voice');
	return [{ value: '', label: `${person.name}'s own: ${voiceName(voiceSettings(person))}` }, ...field.options.slice(1)];
}

export async function load({ url }) {
	const draft = currentDraft(Number(url.searchParams.get('ad')) || null);
	// Covers a script that was written before it had shots.
	if (draft.id) syncShots(draft);

	const settings = getSettings();
	// Prices are only looked up once a shot is set to AI video.
	const aiVideo = Boolean(draft.id && shotsOf(draft.id).some((shot) => shot.type !== 'product'));
	const models = aiVideo ? await listModels() : [];
	const model = models.find((item) => item.value === settings.clipModel) ?? null;

	const ollama = settings.scriptProvider === 'ollama';
	const fonts = fontNames();
	const style = Object.fromEntries(styleFields('caption').map(({ name }) => [name, settings[name]]));
	// A font that was removed falls back to the default.
	if (!fonts.includes(style.captionFont)) style.captionFont = 'Arial Black';

	return {
		draft,
		productName: productName(),
		photos: db.prepare('SELECT id, brand_id, file FROM photos ORDER BY id').all(),
		people: people(draft),
		voiceOptions: await voiceOptions(draft),
		options: draft.id ? latestOptions(draft.id) : {},
		voice: draft.id ? voiceView(draft) : null,
		speaking: speechStatus()?.key === 'voiceover',
		studio: draft.id ? studioState(draft, model) : null,
		// The video models AI clips can use, and the one picked
		models: models.map(({ value, label, note, hears, perSecond, resolution }) => ({ value, label, note, hears, perSecond, resolution })),
		clipModel: settings.clipModel,
		clipResolution: settings.clipResolution,
		clipPrompt: settings.clipPrompt,
		tracks: musicTracks(settings.musicFolder) ?? [],
		fonts,
		style,
		generator: {
			paid: !ollama,
			model: ollama ? settings.ollamaModel : settings.openrouterModel,
			// Only whether a key exists, never the key itself
			ready: ollama || Boolean(settings.openrouterKey)
		},
		// The voice is always paid, so it needs the key
		hasKey: Boolean(settings.openrouterKey)
	};
}

function readJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

async function attempt(run) {
	try {
		return await run();
	} catch (error) {
		if (error instanceof ModelError) return fail(400, { error: error.message });
		throw error;
	}
}

// Paid voice takes still to be confirmed, or why some could not be made
const voiceReply = (result) => (result?.confirm ? { voiceConfirm: result.confirm } : result);

export const actions = {
	save: async ({ request }) => {
		saveDraft(await request.formData());
	},

	quote: async ({ request }) => {
		const ad = saveDraft(await request.formData());
		return attempt(async () => ({ quote: await quoteScripts(ad) }));
	},

	generate: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		const confirmed = { usd: Number(data.get('confirmedCost') ?? NaN), model: data.get('confirmedModel') };
		return attempt(() => generateScripts(ad, confirmed));
	},

	rewrite: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		const confirmed = { usd: Number(data.get('rewriteCost') ?? NaN), model: data.get('rewriteModel') };
		return attempt(() => rewriteScript(ad, confirmed));
	},

	voice: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		const approval = readJson(data.get('voiceApproval'));
		return attempt(async () => voiceReply(await makeVoiceover(ad, { approval })));
	},

	takes: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		const approval = readJson(data.get('voiceApproval'));
		const line = Number(approval?.line ?? data.get('line'));
		return attempt(async () => voiceReply(await newTakes(ad, line, { approval })));
	},

	pick: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		return attempt(() => chooseTake(ad, Number(data.get('take'))));
	},

	// "Make video", also with the confirmation of what it costs
	render: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		const approval = readJson(data.get('approval'));
		return attempt(() => generate(ad, { only: approval?.only ?? null, approval }));
	},

	redo: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		return attempt(() => generate(ad, { only: Number(data.get('shot')) }));
	},

	// One choice for a shot, or for every shot with shot=all
	shot: async ({ request }) => {
		const data = await request.formData();
		const ad = findAd(Number(data.get('ad')));
		if (!ad) return;
		const ids = data.get('shot') === 'all' ? shotsOf(ad.id).map((shot) => shot.id) : [Number(data.get('shot'))];
		for (const id of ids) setShotChoice(ad, id, data.get('field'), data.get('value'));
	},

	// The video model every AI clip is made with
	model: async ({ request }) => {
		const value = String((await request.formData()).get('model') ?? '');
		if (!(await listModels()).some((model) => model.value === value)) return fail(400, { error: 'That video model is not available.' });
		saveSettings({ clipModel: value });
	},

	// The size AI videos and the finished ad are made in
	resolution: async ({ request }) => {
		const value = String((await request.formData()).get('resolution') ?? '');
		if (!Object.hasOwn(videoSizes, value)) return fail(400, { error: 'Pick 480p, 720p or 1080p.' });
		saveSettings({ clipResolution: value });
	},

	// The prompt every AI video is made with, the same one Settings shows
	prompt: async ({ request }) => {
		const value = String((await request.formData()).get('prompt') ?? '').trim();
		if (!value || value.length > 8000) return fail(400, { error: 'The prompt needs between 1 and 8000 characters.' });
		saveSettings({ clipPrompt: value });
	},

	// Pictures and videos for the AI clips of an ad
	addFiles: async ({ request }) => {
		const data = await request.formData();
		const ad = findAd(Number(data.get('ad')));
		const uploads = data.getAll('file').filter((file) => file.size);
		if (!ad || !uploads.length) return fail(400, { error: 'Pick a picture or a video.' });
		return attempt(() => addExtras(ad.id, uploads));
	},

	// Product photos, shared by every ad
	addPhotos: async ({ request }) => {
		const uploads = (await request.formData()).getAll('photos').filter((file) => file instanceof File && file.size);
		if (!uploads.length) return fail(400, { error: 'Pick a picture.' });
		return attempt(() => addPhotos(uploads));
	},

	removePhoto: async ({ request }) => {
		await removePhoto(Number((await request.formData()).get('photo')));
	},

	removeFile: async ({ request }) => {
		const data = await request.formData();
		const ad = findAd(Number(data.get('ad')));
		if (ad) await removeExtra(ad.id, Number(data.get('file')));
	},

	remove: async ({ request }) => {
		const data = await request.formData();
		const ad = saveDraft(data);
		return attempt(() => {
			if (isBusy(ad.id)) throw alreadyRunning();
			return { removed: removeShot(ad, Number(data.get('remove'))) };
		});
	},

	newAd: async ({ request }) => {
		const ad = saveDraft(await request.formData());
		redirect(303, `/?ad=${newAd(ad.id)}`);
	}
};
