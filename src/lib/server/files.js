import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataDir } from './db.js';

const maxBytes = 25 * 1024 * 1024;

const imageTypes = [
	{ ext: '.jpg', test: (bytes) => bytes.toString('hex', 0, 3) === 'ffd8ff' },
	{ ext: '.png', test: (bytes) => bytes.toString('hex', 0, 4) === '89504e47' },
	{ ext: '.webp', test: (bytes) => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' }
];

export const imageType = (bytes) => imageTypes.find((candidate) => candidate.test(bytes));

export function resolveData(relative) {
	const full = path.resolve(dataDir, relative);
	return full.startsWith(dataDir + path.sep) ? full : null;
}

// A saved file inline, for sending to a model.
export const dataUrl = async (relative, type) => `data:${type};base64,${(await fs.readFile(resolveData(relative))).toString('base64')}`;

export async function saveImages(uploads, folder) {
	const images = [];

	for (const upload of uploads) {
		if (upload.size > maxBytes) return { error: `${upload.name} is over 25 MB` };
		const bytes = Buffer.from(await upload.arrayBuffer());
		const type = imageType(bytes);
		if (!type) return { error: `${upload.name} is not a JPG, PNG or WebP image` };
		images.push({ bytes, file: `${folder}/${crypto.randomUUID()}${type.ext}` });
	}

	await fs.mkdir(resolveData(folder), { recursive: true });
	for (const image of images) await fs.writeFile(resolveData(image.file), image.bytes);

	return { files: images.map((image) => image.file) };
}

export async function saveFile(relative, contents) {
	const file = resolveData(relative);
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, contents);
}

export const fileExists = (relative) =>
	fs.access(resolveData(relative)).then(
		() => true,
		() => false
	);

export const removeFile = (relative) => fs.rm(resolveData(relative), { force: true });

export const removeFolder = (relative) => fs.rm(resolveData(relative), { recursive: true, force: true });
