// Pictures made on the Images page: a prompt and up to a few attached pictures, one image back, paid per image.
import crypto from 'node:crypto';
import { referenceImage } from './clip.js';
import { db, insert, update } from './db.js';
import { dataUrl, imageType, removeFile, removeFolder, saveFile, saveImages } from './files.js';
import { ModelError } from './model-error.js';
import * as openrouter from './openrouter.js';
import { getSettings } from './settings.js';
import { failedCall, fits, overLimit, reserve, settle } from './spend.js';
import { imageCost, imageModels, imageShapes, mostReferences } from '#lib/config.js';
import { money } from '#lib/money.js';

export const listPictures = () =>
	db
		.prepare('SELECT * FROM pictures WHERE file IS NOT NULL ORDER BY id DESC LIMIT 60')
		.all()
		// An image from a model no longer offered keeps its short name.
		.map((picture) => ({ ...picture, modelLabel: imageModels.find((model) => model.id === picture.model)?.label ?? picture.model.split('/').pop() }));

// Each model with what it costs right now. A model without a price is left out.
export async function pictureModels() {
	const priced = await Promise.all(
		imageModels.map(async (model) => ({
			id: model.id,
			label: model.label,
			preferred: Boolean(model.preferred),
			// Billed by tokens: only the most it should cost is known beforehand
			atMost: Boolean(model.tokens),
			price: await openrouter.imagePrice(model).catch(() => null)
		}))
	);
	return priced.filter((model) => model.price);
}

// The attached pictures, made small enough to send. They are only needed for this one request.
async function references(uploads) {
	if (!uploads.length) return [];
	const folder = `images/attached/${crypto.randomUUID()}`;
	try {
		const { files, error } = await saveImages(uploads, folder);
		if (error) throw new ModelError(error);
		const sent = [];
		for (const [index, file] of files.entries()) {
			const small = `${folder}/small${index + 1}.jpg`;
			await referenceImage(file, small).catch(() => {
				throw new ModelError(`Could not read ${uploads[index].name}. Try another picture.`);
			});
			sent.push({ type: 'image_url', image_url: { url: await dataUrl(small, 'image/jpeg') } });
		}
		return sent;
	} finally {
		await removeFolder(folder);
	}
}

// Pays for one image. `confirmed` is the price the button showed.
export async function makePicture({ prompt, modelId, shape, uploads, confirmed }) {
	const text = prompt.trim();
	if (!text) throw new ModelError('Write what you want in the picture.');
	if (text.length > 4000) throw new ModelError('Keep the prompt under 4000 characters.');
	const model = imageModels.find((item) => item.id === modelId);
	if (!model || !imageShapes.some((item) => item.value === shape)) throw new ModelError('Pick a model and a shape.');
	if (uploads.length > mostReferences) throw new ModelError(`Attach up to ${mostReferences} pictures.`);
	const key = getSettings().openrouterKey;
	if (!key) throw new ModelError('Add your OpenRouter API key in Settings to make images.');

	const price = await openrouter.imagePrice(model);
	if (!price) throw new ModelError(`OpenRouter has no price for ${model.label} right now.`);
	const usd = imageCost(price, uploads.length);
	if (!(confirmed >= usd - 1e-9)) {
		throw new ModelError(`This image now costs ${model.tokens ? 'up to ' : ''}${money(usd)}. Press Generate again to accept it.`);
	}
	if (!fits(usd)) throw overLimit('This image', usd);

	const attached = await references(uploads);
	const body = {
		model: model.id,
		prompt: text,
		aspect_ratio: shape,
		...model.params,
		...(attached.length && { input_references: attached })
	};

	const booking = reserve(usd, model.id);
	if (booking === null) throw overLimit('This image', usd);
	const id = insert('pictures', { model: model.id, shape, prompt: text });

	let image;
	try {
		image = await openrouter.generateImage(key, body);
	} catch (error) {
		const failed = failedCall(booking, usd, error);
		update('pictures', id, { cost: failed.cost, error: error.message });
		throw failed.error;
	}

	const cost = image.cost ?? usd;
	settle(booking, cost);
	const type = imageType(image.bytes);
	if (!type) {
		const message = 'OpenRouter returned a file that is not an image.';
		update('pictures', id, { cost, error: message });
		throw new ModelError(`${message} ${money(cost)} was charged.`);
	}

	const file = `images/${crypto.randomUUID()}${type.ext}`;
	await saveFile(file, image.bytes);
	update('pictures', id, { file, cost });
}

export async function removePicture(id) {
	const picture = db.prepare('DELETE FROM pictures WHERE id = ? RETURNING file').get(id);
	if (picture?.file) await removeFile(picture.file);
}
