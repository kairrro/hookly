// Face images drawn by a cheap image model, paid per image.
import crypto from 'node:crypto';
import { cropFace } from './clip.js';
import { db, insert, update } from './db.js';
import { dataUrl, imageType, saveFile } from './files.js';
import { ModelError } from './model-error.js';
import * as openrouter from './openrouter.js';
import { getSettings } from './settings.js';
import { budget, failedCall, fits, overLimit, reserve, settle } from './spend.js';
import { faceModel, kinds } from '#lib/config.js';
import { money } from '#lib/money.js';

const look =
	'A casual vertical smartphone selfie of one person, head and shoulders, face centred, looking into the camera, soft natural light, real skin texture, an everyday background. No text or logos.';

async function prepare(personId) {
	const person = db.prepare('SELECT * FROM people WHERE id = ?').get(personId);
	if (!person) throw new ModelError('This person does not exist.');
	const faces = db.prepare('SELECT file FROM faces WHERE person_id = ? ORDER BY id').all(personId);
	const { max } = kinds.people.images;
	if (faces.length >= max) throw new ModelError(`This person already has ${max} images. Remove one first.`);
	if (!person.description.trim()) throw new ModelError('Write a description and save it first. The face is drawn from it.');

	const key = getSettings().openrouterKey;
	if (!key) throw new ModelError('Add your OpenRouter API key in Settings to generate faces.');
	const usd = await openrouter.imagePrice(faceModel.id, faceModel.resolution);
	if (!usd) throw new ModelError(`OpenRouter has no price for ${faceModel.label} right now.`);
	if (!fits(usd)) throw overLimit('This image', usd);

	return { person, faces, key, usd };
}

const summary = (usd) => ({ usd, model: faceModel.label, ...budget() });

export const quoteFace = async (personId) => summary((await prepare(personId)).usd);

// Returns a new quote instead of generating when the confirmed amount does not cover the price.
export async function generateFace(personId, confirmed) {
	const { person, faces, key, usd } = await prepare(personId);
	if (!(confirmed >= usd)) return summary(usd);

	// Later images copy the face in the first one.
	const reference = faces.length ? `people/${person.id}/reference.jpg` : null;
	if (reference) await cropFace(faces[0].file, reference);
	const prompt = [
		reference && 'The same person as in the reference photo, with the same face, hair and outfit, from a slightly different angle with another natural expression.',
		look,
		person.description.trim()
	]
		.filter(Boolean)
		.join('\n');

	const body = {
		model: faceModel.id,
		prompt,
		aspect_ratio: '9:16',
		resolution: faceModel.resolution,
		output_format: 'jpeg',
		...(reference && { input_references: [{ type: 'image_url', image_url: { url: await dataUrl(reference, 'image/jpeg') } }] })
	};

	const booking = reserve(usd, faceModel.id);
	if (booking === null) throw overLimit('This image', usd);
	const id = insert('portraits', { person_id: person.id, model: faceModel.id, prompt });

	let image;
	try {
		image = await openrouter.generateImage(key, body);
	} catch (error) {
		const failed = failedCall(booking, usd, error);
		update('portraits', id, { cost: failed.cost, error: error.message });
		throw failed.error;
	}

	const cost = image.cost ?? usd;
	settle(booking, cost);
	const type = imageType(image.bytes);
	if (!type) {
		const message = 'OpenRouter returned a file that is not an image.';
		update('portraits', id, { cost, error: message });
		throw new ModelError(`${message} ${money(cost)} was charged.`);
	}

	const file = `people/${person.id}/${crypto.randomUUID()}${type.ext}`;
	await saveFile(file, image.bytes);
	update('portraits', id, { file, cost });
	insert('faces', { person_id: person.id, file });
}
