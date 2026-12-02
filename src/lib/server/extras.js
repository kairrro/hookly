// The pictures and videos a user adds to an ad, sent with its AI clips to the models that take them.
import crypto from 'node:crypto';
import { db, insert } from './db.js';
import { imageType, removeFile, saveFile } from './files.js';
import { ModelError } from './model-error.js';

const mostFiles = 20;
const mostMegabytes = { image: 25, video: 100 };

// The length of an MP4 in seconds, read from the movie header inside its top-level "moov" box. A model can bill a
// reference video by its length, so the price needs it. 0 when it can't be read.
export function mp4Seconds(bytes) {
	// The box that starts at `at` has its content from `start` to `end`.
	const box = (at, to) => {
		const size = bytes.readUInt32BE(at);
		const wide = size === 1;
		const length = wide ? Number(bytes.readBigUInt64BE(at + 8)) : size || to - at;
		return { type: bytes.toString('latin1', at + 4, at + 8), start: at + (wide ? 16 : 8), end: Math.min(at + length, to), length };
	};
	const find = (type, from, to) => {
		for (let at = from; at + 8 <= to; ) {
			const found = box(at, to);
			if (found.length < 8) return null;
			if (found.type === type) return found;
			at += found.length;
		}
		return null;
	};

	try {
		const moov = find('moov', 0, bytes.length);
		const header = moov && find('mvhd', moov.start, moov.end);
		if (!header) return 0;
		const wide = bytes[header.start] === 1;
		const scale = bytes.readUInt32BE(header.start + (wide ? 20 : 12));
		const length = wide ? Number(bytes.readBigUInt64BE(header.start + 24)) : bytes.readUInt32BE(header.start + 16);
		return scale ? length / scale : 0;
	} catch {
		return 0;
	}
}

async function saveUpload(upload, folder) {
	const megabytes = (bytes) => bytes / (1024 * 1024);
	if (megabytes(upload.size) > mostMegabytes.video) throw new ModelError(`${upload.name} is over ${mostMegabytes.video} MB`);
	const bytes = Buffer.from(await upload.arrayBuffer());
	const image = imageType(bytes);
	// MP4 files have "ftyp" right after their first four bytes.
	if (!image && bytes.toString('ascii', 4, 8) !== 'ftyp') throw new ModelError(`${upload.name} is not a JPG, PNG or WebP image, or an MP4 video`);
	if (image && megabytes(upload.size) > mostMegabytes.image) throw new ModelError(`${upload.name} is over ${mostMegabytes.image} MB`);

	const seconds = image ? 0 : mp4Seconds(bytes);
	if (!image && !seconds) throw new ModelError(`Could not read the length of ${upload.name}. Use an MP4 that plays normally.`);

	const file = `${folder}/${crypto.randomUUID()}${image ? image.ext : '.mp4'}`;
	await saveFile(file, bytes);
	// Rounded up, since a model that bills by length bills part of a second as a whole one.
	return { kind: image ? 'image' : 'video', file, seconds: Math.ceil(seconds) };
}

export async function addExtras(adId, uploads) {
	const count = db.prepare('SELECT COUNT(*) AS n FROM ad_files WHERE ad_id = ?').get(adId).n;
	if (count + uploads.length > mostFiles) throw new ModelError(`An ad can have up to ${mostFiles} files. Remove some first.`);

	for (const upload of uploads) {
		const { kind, file, seconds } = await saveUpload(upload, `ads/${adId}/files`);
		insert('ad_files', { ad_id: adId, kind, file, name: upload.name.slice(0, 120), seconds });
	}
}

export async function removeExtra(adId, id) {
	const extra = db.prepare('SELECT * FROM ad_files WHERE id = ? AND ad_id = ?').get(id, adId);
	if (!extra) return;
	db.prepare('DELETE FROM ad_files WHERE id = ?').run(extra.id);
	await removeFile(extra.file);
}
